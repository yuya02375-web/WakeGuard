package jp.replift.training;

import android.content.Context;
import android.content.SharedPreferences;
import android.location.Location;
import android.os.SystemClock;

import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Main-thread run state shared by the service and the Activity in this process. */
final class GpsRunSession {
    private static final String CHECKPOINT = "checkpoint";
    private static final long FIX_TIMEOUT_MS = 15_000;
    private static GpsRunSession instance;

    static synchronized GpsRunSession get(Context context) {
        if (instance == null) instance = new GpsRunSession(context.getApplicationContext());
        return instance;
    }

    private final SharedPreferences preferences;
    private final Set<Consumer<String>> listeners = new HashSet<>();

    private String id;
    private String date;
    private String activityDay;
    private String phase = "idle";
    private String gps = "off";
    private String failedStartId = "";
    private long accumulatedMillis;
    private long startedAt = -1L;
    private long lastGoodFixAt = -1L;
    private int accuracyMeters = -1;
    private int goalSeconds;
    private int goalMeters;
    private int goalPaceSeconds;
    private boolean trackGps = true;
    private boolean saveRoute;
    private boolean sound;
    private boolean vibration;
    private String paceCue = "off";
    private boolean paceCueSound;
    private boolean paceCueVibration;
    private long lastPaceCueBucket;
    private long paceDriftSince = -1L;
    private boolean paceDriftNotified;
    private long wallStarted;
    private long wallFinished;
    private long pausedSince;
    private long manualPausedMillis;
    private int legacyLapCount;
    private JSONArray recordedEvidence = new JSONArray();
    private String mode = "outdoor";
    private String fallback = "off";
    private String practice = "";
    private String courseSlotId = "";
    private final List<Lap> manualLaps = new ArrayList<>();
    private RunGuidance guidance = new RunGuidance();
    private GpsRunMetrics.Segment lastRouteSegment;
    private long lastRouteFixTime;
    private RunIntervals intervals;
    private boolean goalNotified;
    private boolean recovered;
    private boolean foreground;
    private GpsRunMetrics metrics = new GpsRunMetrics();
    private volatile String snapshot;
    private volatile FinishedRoute finishedRoute;

    private record Lap(long seconds, long meters) { }
    private record FinishedRoute(String runId, String json) { }

    private GpsRunSession(Context app) {
        preferences = app.getSharedPreferences("gps_run", Context.MODE_PRIVATE);
        restoreCheckpoint();
        publish();
    }

    String snapshot() { return snapshot; }
    String id() { return id; }
    boolean isIdle() { return "idle".equals(phase); }
    boolean isRunning() { return "running".equals(phase); }
    boolean isPaused() { return "paused".equals(phase); }
    boolean isFinished() { return "finished".equals(phase); }
    boolean matches(String candidate) { return id != null && id.equals(candidate); }
    boolean hasForegroundService() { return foreground; }
    void setForegroundService(boolean foreground) { this.foreground = foreground; }
    long seconds() { return elapsedMillis(SystemClock.elapsedRealtime()) / 1000L; }
    double distanceKm() { return Math.round(metrics.distanceMeters()) / 1000.0; }
    int goalSeconds() { return goalSeconds; }
    int goalMeters() { return goalMeters; }
    boolean tracksGps() { return trackGps; }
    boolean sound() { return sound; }
    boolean vibration() { return vibration; }
    boolean hasPaceGoal() { return goalPaceSeconds > 0; }
    Integer recentPaceSeconds() {
        return isRunning() && "active".equals(gps) ? guidance.recentPaceSeconds(paceStep(seconds())) : null;
    }
    String finishedRoute(String id) {
        FinishedRoute route = finishedRoute;
        return route != null && route.runId().equals(id) ? route.json() : null;
    }
    RunIntervals.Status interval() { return intervals == null ? null : intervals.at(seconds()); }
    boolean goalReached() {
        return goalSeconds > 0 && seconds() >= goalSeconds
                || goalMeters > 0 && metrics.distanceMeters() >= goalMeters;
    }

    void observe(Consumer<String> listener) {
        if (listeners.add(listener)) listener.accept(snapshot);
    }

    void removeObserver(Consumer<String> listener) { listeners.remove(listener); }

    void start(String options) {
        if (!isIdle()) return;
        ZonedDateTime now = ZonedDateTime.now();
        id = UUID.randomUUID().toString();
        date = now.toInstant().toString();
        activityDay = now.toLocalDate().toString();
        wallStarted = now.toInstant().toEpochMilli();
        readSetup(decodeSetup(options));
        beginTracking();
    }

    boolean consumeGoalReached() {
        if (goalNotified || !goalReached()) return false;
        goalNotified = true;
        checkpoint();
        return true;
    }

    boolean paceCueSound() { return paceCueSound; }
    boolean paceCueVibration() { return paceCueVibration; }
    boolean paceCuesEnabled() { return !"off".equals(paceCue) && (paceCueSound || paceCueVibration); }

    String consumePaceCue() {
        if (!isRunning() || !paceCuesEnabled() || !trackGps || !"active".equals(gps)) {
            paceDriftSince = -1L;
            return null;
        }
        Integer recent = recentPaceSeconds();
        if ("target".equals(paceCue)) {
            if (recent == null || goalPaceSeconds == 0) {
                paceDriftSince = -1L;
                return null;
            }
            if (Math.abs(recent - goalPaceSeconds) <= 15) {
                paceDriftSince = -1L;
                if (paceDriftNotified) {
                    paceDriftNotified = false;
                    checkpoint(true);
                }
                return null;
            }
            if (paceDriftNotified) return null;
            long now = seconds();
            if (paceDriftSince < 0) paceDriftSince = now;
            if (now - paceDriftSince < 30) return null;
            paceDriftNotified = true;
            checkpoint(true);
            return recent > goalPaceSeconds ? "目標ペースよりゆっくりです" : "目標ペースより速いです";
        }
        int every = "500m".equals(paceCue) ? 500 : 1000;
        long bucket = (long) (metrics.distanceMeters() / every);
        if (bucket <= lastPaceCueBucket) return null;
        lastPaceCueBucket = bucket;
        checkpoint(true);
        long meters = bucket * every;
        String distance = meters % 1000 == 0 ? (meters / 1000) + "キロ" : meters + "メートル";
        return recent == null ? distance : distance + "、1キロあたり" + recent / 60 + "分" + recent % 60 + "秒";
    }

    void resume() {
        if (isPaused()) beginTracking();
    }

    void switchToTimer(String reason) {
        if (!isPaused() && !isRunning()) return;
        trackGps = false;
        fallback = validFallback(reason);
        gps = fallback;
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        breakGpsSegment();
        checkpoint(true);
        publish();
    }

    boolean switchToIndoor() {
        if ((!isRunning() && !isPaused()) || !"outdoor".equals(mode) || metrics.distanceMeters() > 0) return false;
        mode = "treadmill";
        saveRoute = false;
        switchToTimer("off");
        return true;
    }

    void markLap() {
        if (!isRunning() || manualLaps.size() >= 500) return;
        long seconds = seconds();
        if (seconds < 1 || !manualLaps.isEmpty() && manualLaps.get(manualLaps.size() - 1).seconds() >= seconds) return;
        manualLaps.add(new Lap(seconds, Math.round(metrics.distanceMeters())));
        checkpoint();
        publish();
    }

    private void beginTracking() {
        closeManualPause();
        phase = "running";
        gps = trackGps ? "searching" : fallback;
        failedStartId = "";
        recovered = false;
        startedAt = SystemClock.elapsedRealtime();
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        breakGpsSegment();
        checkpoint();
        publish();
    }

    void pause(boolean unexpectedStop) {
        if (!isRunning()) return;
        stopClock();
        phase = "paused";
        gps = "off";
        recovered = unexpectedStop;
        if (!unexpectedStop) pausedSince = System.currentTimeMillis();
        checkpoint();
        publish();
    }

    void finish() {
        if (!isRunning() && !isPaused()) return;
        stopClock();
        closeManualPause();
        wallFinished = System.currentTimeMillis();
        phase = "finished";
        gps = "off";
        checkpoint();
        publish();
    }

    private void stopClock() {
        accumulatedMillis = elapsedMillis(SystemClock.elapsedRealtime());
        startedAt = -1L;
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        breakGpsSegment();
        paceDriftSince = -1L;
    }

    private long currentManualPause() {
        return pausedSince == 0 ? 0 : Math.max(0, System.currentTimeMillis() - pausedSince);
    }

    private void closeManualPause() {
        manualPausedMillis += currentManualPause();
        pausedSince = 0;
    }

    void discard() {
        clear();
        preferences.edit().remove(CHECKPOINT).apply();
        publish();
    }

    private void clear() {
        id = null;
        date = null;
        activityDay = null;
        phase = "idle";
        gps = "off";
        failedStartId = "";
        accumulatedMillis = 0L;
        startedAt = -1L;
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        goalSeconds = 0;
        goalMeters = 0;
        goalPaceSeconds = 0;
        trackGps = true;
        saveRoute = false;
        sound = false;
        vibration = false;
        paceCue = "off";
        paceCueSound = false;
        paceCueVibration = false;
        lastPaceCueBucket = 0;
        paceDriftSince = -1L;
        paceDriftNotified = false;
        wallStarted = 0;
        wallFinished = 0;
        pausedSince = 0;
        manualPausedMillis = 0;
        legacyLapCount = 0;
        recordedEvidence = new JSONArray();
        mode = "outdoor";
        fallback = "off";
        practice = "";
        courseSlotId = "";
        manualLaps.clear();
        guidance = new RunGuidance();
        lastRouteSegment = null;
        lastRouteFixTime = 0;
        finishedRoute = null;
        intervals = null;
        goalNotified = false;
        recovered = false;
        metrics = new GpsRunMetrics();
    }

    void reportStartFailure(String reason, String options) {
        if (isIdle() || isPaused()) {
            gps = reason;
            failedStartId = boundedString(decodeSetup(options).optString("startRequestId"), 96);
            publish();
        }
    }

    void onFix(Location location) {
        if (!isRunning() || !trackGps) return;
        long now = SystemClock.elapsedRealtime();
        long fixTime = location.getElapsedRealtimeNanos() / 1_000_000L;
        double accuracy = location.hasAccuracy() ? location.getAccuracy() : -1;
        GpsRunMetrics.Quality quality = metrics.addFix(location.getLatitude(), location.getLongitude(),
                accuracy, fixTime, now, startedAt, elapsedMillis(Math.min(fixTime, now)));
        if (quality == GpsRunMetrics.Quality.STALE) return;
        if (quality == GpsRunMetrics.Quality.WEAK) {
            gps = "weak";
            accuracyMeters = -1;
            breakGpsSegment();
        } else {
            gps = "active";
            lastGoodFixAt = now;
            accuracyMeters = (int) Math.round(accuracy);
            GpsRunMetrics.Segment segment = metrics.segment();
            if (segment != null) {
                if (lastRouteSegment != null && segment.fromActive() != lastRouteSegment.toActive()) {
                    guidance.endRouteSegment(lastRouteSegment, lastRouteFixTime);
                }
                guidance.paceFor(segment, paceStep(segment.fromActive() / 1000L), paceStep(segment.toActive() / 1000L));
                lastRouteSegment = segment;
                if (saveRoute) {
                    lastRouteFixTime = System.currentTimeMillis() - (now - fixTime);
                    guidance.appendRoute(segment, lastRouteFixTime);
                }
            }
        }
        publish();
    }

    void onProviderStatus(String status) {
        if (!isRunning()) return;
        gps = status;
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        breakGpsSegment();
        publish();
    }

    void tick() {
        if (!isRunning()) return;
        if ("active".equals(gps) && SystemClock.elapsedRealtime() - lastGoodFixAt > FIX_TIMEOUT_MS) {
            gps = "searching";
            accuracyMeters = -1;
            breakGpsSegment();
        }
        publish();
    }

    private long elapsedMillis(long now) {
        return accumulatedMillis + (startedAt < 0 ? 0L : Math.max(0L, now - startedAt));
    }

    private int paceStep(long seconds) {
        RunIntervals.Status step = intervals == null ? null : intervals.at(seconds);
        if (step == null || step.complete()) return 0;
        return "run".equals(step.type()) ? step.index() : -1;
    }

    private void breakGpsSegment() {
        metrics.resetBaseline();
        guidance.endRouteSegment(lastRouteSegment, lastRouteFixTime);
        lastRouteSegment = null;
        lastRouteFixTime = 0;
    }

    void checkpoint() { checkpoint(false); }

    private void checkpoint(boolean durable) {
        if (id == null) return;
        JSONObject record = baseJson();
        put(record, "elapsedMillis", elapsedMillis(SystemClock.elapsedRealtime()));
        put(record, "distanceMeters", metrics.distanceMeters());
        put(record, "lapDistanceMeters", metrics.lapDistanceMeters());
        put(record, "lapStartedAtActiveMillis", metrics.lapStartedAtActiveMillis());
        put(record, "lapSeconds", new JSONArray(metrics.lapSeconds()));
        put(record, "manualLaps", lapJson());
        put(record, "goalNotified", goalNotified);
        put(record, "runEvidence", runEvidence());
        put(record, "wallStarted", wallStarted);
        put(record, "wallFinished", wallFinished);
        put(record, "pausedSince", pausedSince);
        put(record, "manualPausedMillis", manualPausedMillis);
        put(record, "lastPaceCueBucket", lastPaceCueBucket);
        put(record, "paceDriftNotified", paceDriftNotified);
        if (saveRoute) {
            put(record, "route", routeJson());
            put(record, "routeTruncated", guidance.truncated());
        }
        SharedPreferences.Editor editor = preferences.edit().putString(CHECKPOINT, record.toString());
        if (durable) editor.commit();
        else editor.apply();
    }

    private void restoreCheckpoint() {
        String saved = preferences.getString(CHECKPOINT, null);
        if (saved == null) return;
        try {
            JSONObject record = new JSONObject(saved);
            id = record.getString("id");
            date = record.getString("date");
            activityDay = record.getString("activityDay");
            phase = record.getString("phase");
            accumulatedMillis = record.getLong("elapsedMillis");
            readSetup(record);
            goalNotified = (goalSeconds != 0 || goalMeters != 0) && record.optBoolean("goalNotified");
            double distance = record.getDouble("distanceMeters");
            double lapDistance = record.getDouble("lapDistanceMeters");
            long lapStarted = record.getLong("lapStartedAtActiveMillis");
            JSONArray lapData = record.getJSONArray("lapSeconds");
            List<Integer> lapSeconds = new ArrayList<>(lapData.length());
            for (int i = 0; i < lapData.length(); i++) {
                int seconds = lapData.getInt(i);
                if (seconds <= 0) throw new JSONException("Invalid GPS lap");
                lapSeconds.add(seconds);
            }
            if (id.isEmpty() || date.isEmpty() || activityDay.isEmpty()
                    || !isRunning() && !isPaused() && !isFinished() || accumulatedMillis < 0
                    || !Double.isFinite(distance) || !Double.isFinite(lapDistance) || distance < 0
                    || lapDistance < 0 || lapDistance >= 1000 || lapStarted < 0
                    || lapStarted > accumulatedMillis) {
                throw new JSONException("Invalid GPS checkpoint");
            }
            metrics = new GpsRunMetrics(distance, lapDistance, lapStarted, lapSeconds);
            JSONObject evidence = record.optJSONObject("runEvidence");
            restoreEvidence(evidence);
            legacyLapCount = Math.max(0, Math.min(lapSeconds.size(),
                    evidence == null ? lapSeconds.size() : evidence.optInt("legacyLapCount", 0)));
            wallStarted = record.optLong("wallStarted", java.time.Instant.parse(date).toEpochMilli());
            wallFinished = record.optLong("wallFinished", isFinished() ? wallStarted + accumulatedMillis : 0L);
            pausedSince = Math.max(0, record.optLong("pausedSince"));
            manualPausedMillis = Math.max(0, record.optLong("manualPausedMillis"));
            lastPaceCueBucket = Math.max(0, record.optLong("lastPaceCueBucket"));
            paceDriftNotified = record.optBoolean("paceDriftNotified");
            restoreExtras(record, accumulatedMillis / 1000L);
            recovered = record.optBoolean("recovered");
            if (isRunning()) {
                phase = "paused";
                recovered = true;
                checkpoint();
            }
        } catch (JSONException | java.time.DateTimeException invalid) {
            clear();
            preferences.edit().remove(CHECKPOINT).apply();
        }
    }

    private JSONObject baseJson() {
        JSONObject state = new JSONObject();
        put(state, "id", id);
        put(state, "date", date);
        put(state, "activityDay", activityDay);
        put(state, "phase", phase);
        put(state, "recovered", recovered);
        if (goalSeconds != 0) put(state, "goalSeconds", goalSeconds);
        if (goalMeters != 0) put(state, "goalMeters", goalMeters);
        if (goalPaceSeconds != 0) put(state, "goalPaceSeconds", goalPaceSeconds);
        put(state, "mode", mode);
        put(state, "trackGps", trackGps);
        put(state, "fallback", fallback);
        put(state, "saveRoute", saveRoute);
        put(state, "sound", sound);
        put(state, "vibration", vibration);
        put(state, "paceCue", paceCue);
        put(state, "paceCueSound", paceCueSound);
        put(state, "paceCueVibration", paceCueVibration);
        if (!practice.isEmpty()) put(state, "practice", practice);
        if (!courseSlotId.isEmpty()) put(state, "courseSlotId", courseSlotId);
        if (intervals != null) {
            JSONObject plan = new JSONObject();
            JSONArray steps = new JSONArray();
            for (RunIntervals.Step step : intervals.steps()) {
                JSONObject encoded = new JSONObject();
                put(encoded, "type", step.type());
                put(encoded, "seconds", step.seconds());
                steps.put(encoded);
            }
            put(plan, "steps", steps);
            put(plan, "rounds", intervals.rounds());
            put(state, "intervalPlan", plan);
        }
        return state;
    }

    static JSONObject decodeSetup(String options) {
        if (options != null) {
            try {
                return new JSONObject(options);
            } catch (JSONException ignored) { }
        }
        return new JSONObject();
    }

    static boolean wantsGps(String options) {
        JSONObject config = decodeSetup(options);
        return !"treadmill".equals(config.optString("mode")) && config.optBoolean("trackGps", true);
    }

    private void readSetup(JSONObject record) {
        goalSeconds = validGoalSeconds(record.optInt("goalSeconds"));
        goalMeters = goalSeconds == 0 ? validGoalMeters(record.optInt("goalMeters")) : 0;
        int proposedPace = record.optInt("goalPaceSeconds");
        goalPaceSeconds = proposedPace >= 60 && proposedPace <= 3600 ? proposedPace : 0;
        mode = "treadmill".equals(record.optString("mode")) ? "treadmill" : "outdoor";
        trackGps = "outdoor".equals(mode) && record.optBoolean("trackGps", true);
        fallback = trackGps ? "off" : validFallback(record.optString("fallback"));
        saveRoute = "outdoor".equals(mode) && record.optBoolean("saveRoute") && (trackGps || record.has("id"));
        sound = record.optBoolean("sound");
        vibration = record.optBoolean("vibration");
        paceCue = switch (record.optString("paceCue")) {
            case "500m", "1km", "target" -> record.optString("paceCue");
            default -> "off";
        };
        paceCueSound = record.optBoolean("paceCueSound");
        paceCueVibration = record.optBoolean("paceCueVibration");
        practice = boundedString(record.optString("practice"), 60);
        courseSlotId = boundedString(record.optString("courseSlotId"), 128);
        intervals = null;
        JSONObject plan = record.optJSONObject("intervalPlan");
        if (plan == null) return;
        try {
            JSONArray steps = plan.getJSONArray("steps");
            if (steps.length() > RunIntervals.MAX_STEPS) return;
            List<RunIntervals.Step> parsed = new ArrayList<>(steps.length());
            for (int index = 0; index < steps.length(); index++) {
                JSONObject step = steps.getJSONObject(index);
                parsed.add(new RunIntervals.Step(step.getString("type"), step.getInt("seconds")));
            }
            intervals = new RunIntervals(parsed, plan.getInt("rounds"));
        } catch (JSONException | IllegalArgumentException ignored) {
            // A malformed optional plan must not invalidate already measured time or distance.
        }
    }

    private static int validGoalSeconds(int seconds) {
        return seconds >= 1 && seconds <= 60 * 24 * 60 ? seconds : 0;
    }

    private static int validGoalMeters(int meters) {
        return meters >= 1 && meters <= 500_000 ? meters : 0;
    }

    private static String validFallback(String value) {
        return switch (value) {
            case "denied", "unavailable", "error" -> value;
            default -> "off";
        };
    }

    private static String boundedString(String value, int length) {
        return value.length() <= length ? value : value.substring(0, length);
    }

    private JSONArray lapJson() {
        JSONArray result = new JSONArray();
        for (Lap lap : manualLaps) result.put(new JSONArray().put(lap.seconds()).put(lap.meters()));
        return result;
    }

    private JSONArray routeJson() {
        JSONArray result = new JSONArray();
        for (RunGuidance.RoutePoint point : guidance.route()) {
            JSONArray coordinates = new JSONArray();
            try {
                coordinates.put(point.lat());
                coordinates.put(point.lon());
                coordinates.put(point.wallTime());
                coordinates.put(point.startsSegment());
            } catch (JSONException invalid) {
                throw new IllegalStateException(invalid);
            }
            result.put(coordinates);
        }
        return result;
    }

    private void restoreExtras(JSONObject record, long elapsedSeconds) {
        JSONArray laps = record.optJSONArray("manualLaps");
        if (laps != null) {
            long previous = 0;
            for (int index = 0; index < Math.min(500, laps.length()); index++) {
                JSONArray pair = laps.optJSONArray(index);
                if (pair == null) continue;
                long seconds = pair.optLong(0, -1), meters = pair.optLong(1, -1);
                if (seconds <= previous || seconds > elapsedSeconds || meters < 0
                        || meters > Math.round(metrics.distanceMeters())) continue;
                manualLaps.add(new Lap(seconds, meters));
                previous = seconds;
            }
        }
        JSONArray route = saveRoute ? record.optJSONArray("route") : null;
        if (route != null) {
            for (int index = 0; index < Math.min(RunGuidance.MAX_POINTS, route.length()); index++) {
                JSONArray point = route.optJSONArray(index);
                if (point == null) continue;
                guidance.restorePoint(new RunGuidance.RoutePoint(point.optDouble(0), point.optDouble(1),
                        point.optLong(2), point.optBoolean(3) || guidance.pointCount() == 0));
            }
            if (record.optBoolean("routeTruncated") || route.length() > RunGuidance.MAX_POINTS) guidance.markTruncated();
        }
    }

    private void publish() {
        JSONObject state = baseJson();
        long seconds = seconds();
        double distance = distanceKm();
        put(state, "source", id != null && (trackGps || metrics.distanceMeters() > 0) ? "gps" : "manual");
        put(state, "gps", gps);
        if (!failedStartId.isEmpty()) put(state, "failedStartId", failedStartId);
        put(state, "seconds", seconds);
        put(state, "distanceKm", distance);
        put(state, "distanceMeters", (long) Math.floor(metrics.distanceMeters()));
        put(state, "paceSeconds", distance > 0 && seconds > 0 ? Math.round(seconds / distance) : null);
        put(state, "splitPaceSeconds", metrics.lastLapSeconds() > 0 ? metrics.lastLapSeconds() : null);
        put(state, "lapSeconds", new JSONArray(metrics.lapSeconds()));
        put(state, "manualLaps", lapJson());
        put(state, "recentPaceSeconds", recentPaceSeconds());
        put(state, "routePointCount", guidance.pointCount());
        put(state, "routeTruncated", guidance.truncated());
        put(state, "accuracyMeters", accuracyMeters >= 0 ? accuracyMeters : null);
        put(state, "canGps", true);
        if (isFinished()) put(state, "runEvidence", runEvidence());
        if (intervals != null) {
            RunIntervals.Status step = intervals.at(seconds);
            JSONObject status = new JSONObject();
            put(status, "index", step.index());
            put(status, "total", step.total());
            put(status, "type", step.type());
            put(status, "nextType", step.nextType());
            put(status, "remainingSeconds", step.remainingSeconds());
            put(status, "complete", step.complete());
            put(state, "interval", status);
        }
        if (isFinished() && saveRoute && guidance.pointCount() > 1) {
            finishedRoute = new FinishedRoute(id, routeJson().toString());
        }
        snapshot = state.toString();
        for (Consumer<String> listener : listeners) listener.accept(snapshot);
    }

    private JSONObject runEvidence() {
        long active = elapsedMillis(SystemClock.elapsedRealtime());
        long manual = manualPausedMillis + currentManualPause();
        long end = wallFinished == 0 ? System.currentTimeMillis() : wallFinished;
        long elapsed = Math.max(active + manual, wallStarted == 0 ? active + manual : end - wallStarted);
        JSONObject proof = new JSONObject();
        put(proof, "version", 1);
        put(proof, "activeMillis", active);
        put(proof, "elapsedMillis", elapsed);
        put(proof, "manualPausedMillis", manual);
        put(proof, "trustedMillis", Math.min(active, metrics.trustedMillis()));
        put(proof, "movingMillis", Math.min(metrics.movingMillis(), Math.min(active, metrics.trustedMillis())));
        put(proof, "truncated", metrics.evidenceTruncated());
        put(proof, "legacyLapCount", legacyLapCount);
        List<GpsRunMetrics.Evidence> segments = metrics.evidence();
        for (int index = recordedEvidence.length(); index < segments.size(); index++) {
            GpsRunMetrics.Evidence row = segments.get(index);
            recordedEvidence.put(new JSONArray().put(row.from()).put(row.to()).put(row.fromMillimeters())
                    .put(row.toMillimeters()).put(row.span()));
        }
        put(proof, "segments", recordedEvidence);
        JSONArray gaps = new JSONArray();
        if (trackGps || metrics.distanceMeters() > 0) {
            for (GpsRunMetrics.Gap gap : metrics.gaps(active)) {
                gaps.put(new JSONArray().put(gap.from()).put(gap.to()).put(gap.millimeters()));
            }
        }
        put(proof, "gaps", gaps);
        return proof;
    }

    private void restoreEvidence(JSONObject proof) {
        JSONArray values = proof == null ? null : proof.optJSONArray("segments");
        if (proof == null || proof.optInt("version") != 1 || values == null ||
                values.length() > GpsRunMetrics.MAX_EVIDENCE_SEGMENTS) return;
        long trusted = proof.optLong("trustedMillis", -1);
        long moving = proof.optLong("movingMillis", -1);
        if (moving < 0 || trusted < moving || trusted > accumulatedMillis) return;
        List<GpsRunMetrics.Evidence> saved = new ArrayList<>();
        long time = 0;
        long distance = 0;
        int span = 0;
        for (int index = 0; index < values.length(); index++) {
            JSONArray row = values.optJSONArray(index);
            if (row == null || row.length() != 5) return;
            long from = row.optLong(0, -1), to = row.optLong(1, -1);
            long fromMillimeters = row.optLong(2, -1), toMillimeters = row.optLong(3, -1);
            int nextSpan = row.optInt(4, -1);
            if (from < time || to <= from || to > accumulatedMillis || fromMillimeters < distance ||
                    toMillimeters <= fromMillimeters || nextSpan < span) return;
            saved.add(new GpsRunMetrics.Evidence(from, to, fromMillimeters, toMillimeters, nextSpan));
            time = to;
            distance = toMillimeters;
            span = nextSpan;
        }
        metrics.restoreEvidence(saved, trusted, moving, proof.optBoolean("truncated"));
        List<GpsRunMetrics.Gap> gaps = new ArrayList<>();
        JSONArray recordedGaps = proof.optJSONArray("gaps");
        if (recordedGaps != null && recordedGaps.length() <= 30000) {
            long lastGap = 0;
            for (int index = 0; index < recordedGaps.length(); index++) {
                JSONArray row = recordedGaps.optJSONArray(index);
                if (row == null || row.length() != 3) break;
                long from = row.optLong(0, -1), to = row.optLong(1, -1), meters = row.optLong(2, -1);
                if (from < lastGap || to <= from || to > accumulatedMillis || meters < 0) break;
                gaps.add(new GpsRunMetrics.Gap(from, to, meters));
                lastGap = to;
            }
        }
        metrics.restoreGaps(gaps, accumulatedMillis);
    }

    private static void put(JSONObject object, String name, Object value) {
        try {
            object.put(name, value == null ? JSONObject.NULL : value);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
