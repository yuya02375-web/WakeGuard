package jp.replift.training;

import java.util.ArrayList;
import java.util.List;

final class GpsRunMetrics {
    private static final double EARTH_RADIUS_METERS = 6_371_000;
    private static final double LAP_METERS = 1000;
    private static final long MAX_FIX_AGE_MS = 20_000;
    private static final long MAX_FIX_GAP_MS = 30_000;
    private static final double MAX_SPEED_METERS_PER_SECOND = 12;
    private static final long STATIONARY_CONFIRM_MS = 5_000;
    private static final double STATIONARY_RADIUS_METERS = 1.5;
    static final int MAX_EVIDENCE_SEGMENTS = 30_000;

    enum Quality { GOOD, WEAK, STALE }

    private record Fix(double latitude, double longitude, double accuracy,
                       long time, long activeMillis) { }
    record Segment(double fromLat, double fromLon, double toLat, double toLon,
                   long fromActive, long toActive, long fixSpan, double meters) { }
    record Evidence(long from, long to, long fromMillimeters, long toMillimeters, int span) { }
    record Gap(long from, long to, long millimeters) { }

    private Fix baseline;
    private Segment segment;
    private double distanceMeters;
    private double lapDistanceMeters;
    private long lapStartedAtActiveMillis;
    private final List<Integer> laps = new ArrayList<>();
    private final List<Evidence> evidence = new ArrayList<>();
    private long trustedMillis;
    private long movingMillis;
    private long stationaryThroughActiveMillis;
    private long lastTrustedFix = -1L;
    private long lastTrustedActive = -1L;
    private final List<Gap> gaps = new ArrayList<>();
    private long gapStarted = 0;
    private long gapDistance;
    private boolean everTrusted;
    private int span;
    private boolean evidenceTruncated;

    GpsRunMetrics() { }

    GpsRunMetrics(double distanceMeters, double lapDistanceMeters,
                  long lapStartedAtActiveMillis, List<Integer> laps) {
        this.distanceMeters = distanceMeters;
        this.lapDistanceMeters = lapDistanceMeters;
        this.lapStartedAtActiveMillis = lapStartedAtActiveMillis;
        this.laps.addAll(laps);
    }

    Quality addFix(double latitude, double longitude, double accuracy, long fixTime,
                   long now, long startedAt, long activeMillis) {
        segment = null;
        if (fixTime < now - MAX_FIX_AGE_MS || fixTime > now + 1000 || fixTime < startedAt) {
            return Quality.STALE;
        }
        if (!Double.isFinite(latitude) || Math.abs(latitude) > 90
                || !Double.isFinite(longitude) || Math.abs(longitude) > 180
                || !Double.isFinite(accuracy) || accuracy < 0 || accuracy > 45) {
            return Quality.WEAK;
        }

        Fix current = new Fix(latitude, longitude, accuracy, fixTime, activeMillis);
        if (lastTrustedFix >= 0 && fixTime - lastTrustedFix >= MAX_FIX_GAP_MS) resetBaseline();
        if (baseline == null || current.time() - baseline.time() >= MAX_FIX_GAP_MS) {
            observeTrust(fixTime, activeMillis);
            stationaryThroughActiveMillis = current.activeMillis();
            baseline = current;
            return Quality.GOOD;
        }

        long interval = current.time() - baseline.time();
        if (interval <= 0) return Quality.STALE;
        double meters = distanceBetween(baseline, current);
        if (meters / (interval / 1000.0) > MAX_SPEED_METERS_PER_SECOND) return Quality.WEAK;
        observeTrust(fixTime, activeMillis);
        if (meters < Math.max(5, (baseline.accuracy() + current.accuracy()) * 0.55)) {
            // Keep the same distance baseline so small, consecutive steps can accumulate.
            if (interval >= STATIONARY_CONFIRM_MS && meters <= STATIONARY_RADIUS_METERS) {
                stationaryThroughActiveMillis = current.activeMillis();
            }
            return Quality.GOOD;
        }

        segment = new Segment(baseline.latitude(), baseline.longitude(), current.latitude(), current.longitude(),
                baseline.activeMillis(), current.activeMillis(), interval, meters);
        long fromMillimeters = Math.round(distanceMeters * 1000.0);
        movingMillis += Math.max(0, segment.toActive() - stationaryThroughActiveMillis);
        distanceMeters += meters;
        if (evidence.size() < MAX_EVIDENCE_SEGMENTS && segment.toActive() > segment.fromActive()) {
            evidence.add(new Evidence(segment.fromActive(), segment.toActive(), fromMillimeters,
                    Math.round(distanceMeters * 1000.0), span));
        } else if (evidence.size() >= MAX_EVIDENCE_SEGMENTS) {
            evidenceTruncated = true;
        }
        double remaining = LAP_METERS - lapDistanceMeters;
        if (meters >= remaining) {
            long boundaryTime = baseline.activeMillis() + Math.round(
                    (current.activeMillis() - baseline.activeMillis()) * remaining / meters);
            laps.add(Math.max(1, (int) Math.round((boundaryTime - lapStartedAtActiveMillis) / 1000.0)));
            lapStartedAtActiveMillis = boundaryTime;
            lapDistanceMeters = meters - remaining;
        } else {
            lapDistanceMeters += meters;
        }
        baseline = current;
        stationaryThroughActiveMillis = current.activeMillis();
        return Quality.GOOD;
    }

    private static double distanceBetween(Fix from, Fix to) {
        double lat = Math.toRadians(to.latitude() - from.latitude());
        double lon = Math.toRadians(to.longitude() - from.longitude());
        double sinLat = Math.sin(lat / 2);
        double sinLon = Math.sin(lon / 2);
        double square = sinLat * sinLat + Math.cos(Math.toRadians(from.latitude()))
                * Math.cos(Math.toRadians(to.latitude())) * sinLon * sinLon;
        return EARTH_RADIUS_METERS * 2 * Math.asin(Math.sqrt(Math.min(1, square)));
    }

    private void observeTrust(long fixTime, long activeMillis) {
        if (lastTrustedFix >= 0 && fixTime > lastTrustedFix) {
            trustedMillis += Math.max(0, activeMillis - lastTrustedActive);
        } else if (lastTrustedFix < 0 && (everTrusted || activeMillis >= 15_000) &&
                activeMillis > gapStarted && gaps.size() < 30000) {
            gaps.add(new Gap(gapStarted, activeMillis, gapDistance));
        }
        lastTrustedFix = fixTime;
        lastTrustedActive = activeMillis;
        everTrusted = true;
    }

    void resetBaseline() {
        baseline = null;
        if (lastTrustedFix >= 0) {
            span++;
            gapStarted = lastTrustedActive;
            gapDistance = Math.round(distanceMeters * 1000.0);
        }
        lastTrustedFix = -1L;
        lastTrustedActive = -1L;
    }

    void restoreEvidence(List<Evidence> saved, long trusted, long moving, boolean truncated) {
        evidence.addAll(saved);
        trustedMillis = trusted;
        movingMillis = moving;
        if (!saved.isEmpty()) span = saved.get(saved.size() - 1).span() + 1;
        evidenceTruncated = truncated;
    }

    void restoreGaps(List<Gap> saved, long active) {
        gaps.addAll(saved);
        gapStarted = active;
        gapDistance = Math.round(distanceMeters * 1000.0);
        everTrusted = trustedMillis > 0 || distanceMeters > 0;
    }

    List<Gap> gaps(long active) {
        long tail = lastTrustedFix >= 0 ? lastTrustedActive : gapStarted;
        if (active - tail <= 15_000 || gaps.size() >= 30000) return gaps;
        List<Gap> result = new ArrayList<>(gaps);
        result.add(new Gap(tail, active, Math.round(distanceMeters * 1000.0)));
        return result;
    }

    long trustedMillis() { return trustedMillis; }
    long movingMillis() { return movingMillis; }
    boolean evidenceTruncated() { return evidenceTruncated; }
    List<Evidence> evidence() { return evidence; }
    Segment segment() { return segment; }
    double distanceMeters() { return distanceMeters; }
    double lapDistanceMeters() { return lapDistanceMeters; }
    long lapStartedAtActiveMillis() { return lapStartedAtActiveMillis; }
    List<Integer> lapSeconds() { return laps; }
    int lastLapSeconds() { return laps.isEmpty() ? 0 : laps.get(laps.size() - 1); }
}
