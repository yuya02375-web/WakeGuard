package jp.replift.training;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/** Validated GPS segments feed the live pace and the explicitly enabled route. */
final class RunGuidance {
    static final int MAX_POINTS = 16_000;
    private static final double PACE_WINDOW_METERS = 300;
    private static final double POINT_SPACING = 12;

    record RoutePoint(double lat, double lon, long wallTime, boolean startsSegment) {
        boolean valid() {
            return Double.isFinite(lat) && Math.abs(lat) <= 90
                    && Double.isFinite(lon) && Math.abs(lon) <= 180 && wallTime > 0;
        }
    }

    private record Leg(double meters, double millis) { }
    private final ArrayDeque<Leg> legs = new ArrayDeque<>();
    private final List<RoutePoint> route = new ArrayList<>();
    private double windowDistance;
    private double windowTime;
    private int paceStep = Integer.MIN_VALUE;
    private boolean nextRouteStart = true;
    private boolean truncated;
    private double distanceSincePoint;

    void paceFor(GpsRunMetrics.Segment segment, int stepAtStart, int stepAtEnd) {
        if (stepAtStart < 0 || stepAtStart != stepAtEnd || segment.toActive() <= segment.fromActive()) {
            clearPace();
            return;
        }
        if (paceStep != stepAtEnd) {
            clearPace();
            paceStep = stepAtEnd;
        }
        legs.addLast(new Leg(segment.meters(), segment.toActive() - segment.fromActive()));
        windowDistance += segment.meters();
        windowTime += segment.toActive() - segment.fromActive();
        while (windowDistance > PACE_WINDOW_METERS && !legs.isEmpty()) {
            double excess = windowDistance - PACE_WINDOW_METERS;
            Leg oldest = legs.removeFirst();
            double discard = Math.min(excess, oldest.meters());
            double discardTime = oldest.millis() * discard / oldest.meters();
            windowDistance -= discard;
            windowTime -= discardTime;
            if (discard < oldest.meters()) {
                legs.addFirst(new Leg(oldest.meters() - discard, oldest.millis() - discardTime));
                break;
            }
        }
    }

    Integer recentPaceSeconds(int currentStep) {
        if (paceStep != currentStep || currentStep < 0 || windowDistance < PACE_WINDOW_METERS - 0.001) return null;
        return (int) Math.max(1, Math.round(windowTime / windowDistance));
    }

    void appendRoute(GpsRunMetrics.Segment segment, long fixWallTime) {
        if (nextRouteStart) {
            append(new RoutePoint(segment.fromLat(), segment.fromLon(), Math.max(1, fixWallTime - segment.fixSpan()), true));
            nextRouteStart = false;
        }
        distanceSincePoint += segment.meters();
        if (distanceSincePoint >= POINT_SPACING || !route.isEmpty()
                && fixWallTime - route.get(route.size() - 1).wallTime() >= 15_000) {
            append(new RoutePoint(segment.toLat(), segment.toLon(), fixWallTime, false));
            distanceSincePoint = 0;
        }
    }

    void endRouteSegment(GpsRunMetrics.Segment last, long fixWallTime) {
        if (!nextRouteStart && last != null && distanceSincePoint > 0) {
            append(new RoutePoint(last.toLat(), last.toLon(), fixWallTime, false));
        }
        nextRouteStart = true;
        distanceSincePoint = 0;
        clearPace();
    }

    void restorePoint(RoutePoint point) {
        append(point);
    }

    void markTruncated() { truncated = true; }

    List<RoutePoint> route() { return List.copyOf(route); }
    int pointCount() { return route.size(); }
    boolean truncated() { return truncated; }

    private void append(RoutePoint point) {
        if (!point.valid()) return;
        if (route.size() >= MAX_POINTS) {
            truncated = true;
            return;
        }
        route.add(point);
    }

    private void clearPace() {
        legs.clear();
        windowDistance = 0;
        windowTime = 0;
        paceStep = Integer.MIN_VALUE;
    }
}
