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
    private long accumulatedMillis;
    private long startedAt = -1L;
    private long lastGoodFixAt = -1L;
    private int accuracyMeters = -1;
    private int goalSeconds;
    private int goalMeters;
    private RunIntervals intervals;
    private boolean goalNotified;
    private boolean recovered;
    private boolean foreground;
    private GpsRunMetrics metrics = new GpsRunMetrics();
    private volatile String snapshot;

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
        readSetup(decodeSetup(options));
        beginTracking();
    }

    boolean consumeGoalReached() {
        if (goalNotified || !goalReached()) return false;
        goalNotified = true;
        checkpoint();
        return true;
    }

    void resume() {
        if (isPaused()) beginTracking();
    }

    private void beginTracking() {
        phase = "running";
        gps = "searching";
        recovered = false;
        startedAt = SystemClock.elapsedRealtime();
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        metrics.resetBaseline();
        checkpoint();
        publish();
    }

    void pause(boolean unexpectedStop) {
        if (!isRunning()) return;
        stopClock();
        phase = "paused";
        gps = "off";
        recovered = unexpectedStop;
        checkpoint();
        publish();
    }

    void finish() {
        if (!isRunning() && !isPaused()) return;
        stopClock();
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
        metrics.resetBaseline();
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
        accumulatedMillis = 0L;
        startedAt = -1L;
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        goalSeconds = 0;
        goalMeters = 0;
        intervals = null;
        goalNotified = false;
        recovered = false;
        metrics = new GpsRunMetrics();
    }

    void reportStartFailure(String reason) {
        if (isIdle() || isPaused()) {
            gps = reason;
            publish();
        }
    }

    void onFix(Location location) {
        if (!isRunning()) return;
        long now = SystemClock.elapsedRealtime();
        long fixTime = location.getElapsedRealtimeNanos() / 1_000_000L;
        double accuracy = location.hasAccuracy() ? location.getAccuracy() : -1;
        GpsRunMetrics.Quality quality = metrics.addFix(location.getLatitude(), location.getLongitude(),
                accuracy, fixTime, now, startedAt, elapsedMillis(fixTime));
        if (quality == GpsRunMetrics.Quality.STALE) return;
        if (quality == GpsRunMetrics.Quality.WEAK) {
            gps = "weak";
            accuracyMeters = -1;
        } else {
            gps = "active";
            lastGoodFixAt = now;
            accuracyMeters = (int) Math.round(accuracy);
        }
        publish();
    }

    void onProviderStatus(String status) {
        if (!isRunning()) return;
        gps = status;
        lastGoodFixAt = -1L;
        accuracyMeters = -1;
        metrics.resetBaseline();
        publish();
    }

    void tick() {
        if (!isRunning()) return;
        if ("active".equals(gps) && SystemClock.elapsedRealtime() - lastGoodFixAt > FIX_TIMEOUT_MS) {
            gps = "searching";
            accuracyMeters = -1;
        }
        publish();
    }

    private long elapsedMillis(long now) {
        return accumulatedMillis + (startedAt < 0 ? 0L : Math.max(0L, now - startedAt));
    }

    void checkpoint() {
        if (id == null) return;
        JSONObject record = baseJson();
        put(record, "elapsedMillis", elapsedMillis(SystemClock.elapsedRealtime()));
        put(record, "distanceMeters", metrics.distanceMeters());
        put(record, "lapDistanceMeters", metrics.lapDistanceMeters());
        put(record, "lapStartedAtActiveMillis", metrics.lapStartedAtActiveMillis());
        put(record, "lapSeconds", new JSONArray(metrics.lapSeconds()));
        put(record, "goalNotified", goalNotified);
        preferences.edit().putString(CHECKPOINT, record.toString()).apply();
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
            recovered = record.optBoolean("recovered");
            if (isRunning()) {
                phase = "paused";
                recovered = true;
                checkpoint();
            }
        } catch (JSONException invalid) {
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

    private static JSONObject decodeSetup(String options) {
        if (options != null) {
            try {
                return new JSONObject(options);
            } catch (JSONException ignored) { }
        }
        return new JSONObject();
    }

    private void readSetup(JSONObject record) {
        goalSeconds = validGoalSeconds(record.optInt("goalSeconds"));
        goalMeters = goalSeconds == 0 ? validGoalMeters(record.optInt("goalMeters")) : 0;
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
        return switch (seconds) {
            case 600, 1200, 1800 -> seconds;
            default -> 0;
        };
    }

    private static int validGoalMeters(int meters) {
        return meters == 3000 || meters == 5000 ? meters : 0;
    }

    private void publish() {
        JSONObject state = baseJson();
        long seconds = seconds();
        double distance = distanceKm();
        put(state, "source", id == null ? "manual" : "gps");
        put(state, "gps", gps);
        put(state, "seconds", seconds);
        put(state, "distanceKm", distance);
        put(state, "distanceMeters", (long) Math.floor(metrics.distanceMeters()));
        put(state, "paceSeconds", distance > 0 && seconds > 0 ? Math.round(seconds / distance) : null);
        put(state, "splitPaceSeconds", metrics.lastLapSeconds() > 0 ? metrics.lastLapSeconds() : null);
        put(state, "lapSeconds", new JSONArray(metrics.lapSeconds()));
        put(state, "accuracyMeters", accuracyMeters >= 0 ? accuracyMeters : null);
        put(state, "canGps", true);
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
        snapshot = state.toString();
        for (Consumer<String> listener : listeners) listener.accept(snapshot);
    }

    private static void put(JSONObject object, String name, Object value) {
        try {
            object.put(name, value == null ? JSONObject.NULL : value);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
