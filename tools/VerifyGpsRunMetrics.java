package jp.replift.training;

/** Deterministic distance/lap checks without Android location hardware. */
public final class VerifyGpsRunMetrics {
    private static GpsRunMetrics.Quality fix(GpsRunMetrics metrics, double meters, double accuracy, long time) {
        double lat = Math.toDegrees(meters / 6_371_000.0);
        return metrics.addFix(lat, 0, accuracy, time, time, 0, time);
    }

    private static void require(boolean condition, String detail) {
        if (!condition) throw new AssertionError(detail);
    }

    private static void verifyIntervals() {
        RunIntervals plan = new RunIntervals(java.util.List.of(
                new RunIntervals.Step("walk", 15),
                new RunIntervals.Step("run", 20),
                new RunIntervals.Step("walk", 10)), 2);
        require(plan.at(0).equals(new RunIntervals.Status(1, 6, "walk", "run", 15, false)), "Wrong first interval");
        require(plan.at(14).remainingSeconds() == 1, "Wrong seconds remaining before a transition");
        require(plan.at(15).equals(new RunIntervals.Status(2, 6, "run", "walk", 20, false)), "Wrong boundary transition");
        require(plan.at(45).equals(new RunIntervals.Status(4, 6, "walk", "run", 15, false)), "Wrong round transition");
        require(plan.at(89).equals(new RunIntervals.Status(6, 6, "walk", null, 1, false)), "Wrong final interval");
        require(plan.at(90).equals(new RunIntervals.Status(6, 6, null, null, 0, true)), "Wrong completion");
        require(plan.at(400).complete(), "Interval program resumed after completion");
    }

    private static GpsRunMetrics.Segment leg(long start, long duration, double meters) {
        return new GpsRunMetrics.Segment(35, 139, 35.001, 139, start, start + duration, duration, meters);
    }

    private static void verifyRunGuidance() {
        RunGuidance guidance = new RunGuidance();
        guidance.paceFor(leg(0, 60_000, 150), 1, 1);
        require(guidance.recentPaceSeconds(1) == null, "Pace shown before 300 m");
        guidance.paceFor(leg(60_000, 40_000, 200), 1, 1);
        require(guidance.recentPaceSeconds(1) == 267, "Pace must use exactly the last 300 m");
        require(guidance.recentPaceSeconds(2) == null, "Pace crossed into another run interval");
        guidance.paceFor(leg(100_000, 30_000, 60), 1, -1);
        require(guidance.recentPaceSeconds(1) == null, "A segment crossing into a walk did not clear pace");
        guidance.paceFor(leg(130_000, 90_000, 300), 3, 3);
        require(guidance.recentPaceSeconds(3) == 300, "New running interval did not build fresh pace");
        guidance.endRouteSegment(null, 0);
        require(guidance.recentPaceSeconds(3) == null, "Weak GPS did not suspend pace");

        GpsRunMetrics.Segment first = leg(0, 5000, 25);
        GpsRunMetrics.Segment afterGap = leg(50_000, 4000, 22);
        guidance.appendRoute(first, 100_000);
        guidance.endRouteSegment(first, 100_000);
        guidance.appendRoute(afterGap, 150_000);
        require(guidance.route().size() == 4, "Two route segments must have separate endpoints");
        require(guidance.route().get(0).startsSegment() && guidance.route().get(2).startsSegment(),
                "Route gap was not marked");
        require(!guidance.route().get(3).startsSegment(), "Route endpoint was incorrectly split");
    }

    private static void verifyDistanceEvidence() {
        GpsRunMetrics restarted = new GpsRunMetrics();
        fix(restarted, 0, 3, 0);
        fix(restarted, 50, 3, 10_000);
        fix(restarted, 50, 3, 15_000);
        fix(restarted, 50, 3, 20_000);
        fix(restarted, 65, 3, 25_000);
        require(restarted.trustedMillis() == 25_000 && restarted.movingMillis() == 15_000,
                "Resumed movement included time already observed at a stop");
        require(Math.abs(restarted.distanceMeters() - 65) < 0.001 && restarted.gaps(25_000).isEmpty(),
                "A credible stop changed measured distance or introduced a GPS gap");

        GpsRunMetrics metrics = new GpsRunMetrics();
        fix(metrics, 0, 3, 0);
        fix(metrics, 50, 3, 10_000);
        for (int seconds = 15; seconds <= 45; seconds += 5) fix(metrics, 50, 3, seconds * 1000L);
        require(metrics.trustedMillis() == 45_000 && metrics.movingMillis() == 10_000,
                "Stationary trusted time was not kept separate from movement");
        require(metrics.gaps(45_000).isEmpty(), "A stationary runner was incorrectly marked as GPS loss");
        metrics.resetBaseline();
        fix(metrics, 180, 3, 65_000);
        fix(metrics, 240, 3, 75_000);
        require(Math.abs(metrics.distanceMeters() - 110) < 0.001, "An unknown gap added distance");
        require(metrics.evidence().size() == 2, "Expected two independent distance evidence fragments");
        GpsRunMetrics.Evidence first = metrics.evidence().get(0);
        GpsRunMetrics.Evidence second = metrics.evidence().get(1);
        require(first.span() != second.span() && first.toMillimeters() == second.fromMillimeters(),
                "An unknown interval joined two independent measured ranges");
        require(metrics.gaps(75_000).equals(java.util.List.of(new GpsRunMetrics.Gap(45_000, 65_000, 50_000))),
                "The GPS gap must follow the last reliable fix, including stationary time");
        require(metrics.gaps(100_000).get(1).equals(new GpsRunMetrics.Gap(75_000, 100_000, 110_000)),
                "The tail after the last trusted fix must be marked as unknown");

        GpsRunMetrics recovered = new GpsRunMetrics(metrics.distanceMeters(), 110, 0, metrics.lapSeconds());
        recovered.restoreEvidence(metrics.evidence(), metrics.trustedMillis(), metrics.movingMillis(), false);
        recovered.restoreGaps(metrics.gaps(75_000), 75_000);
        fix(recovered, 270, 3, 80_000);
        fix(recovered, 310, 3, 90_000);
        require(recovered.evidence().get(2).span() > second.span(), "Recovery joined two trusted ranges");
        require(recovered.gaps(90_000).get(0).from() == 45_000, "Recovery lost original GPS gaps");
    }

    public static void main(String[] args) {
        GpsRunMetrics metrics = new GpsRunMetrics();
        fix(metrics, 0, 5, 0);
        require(fix(metrics, 400, 5, 1000) == GpsRunMetrics.Quality.WEAK, "GPS jump was accepted");
        require(fix(metrics, 30, 60, 10_000) == GpsRunMetrics.Quality.WEAK, "Weak accuracy was accepted");
        require(fix(metrics, 3, 5, 1000) == GpsRunMetrics.Quality.GOOD, "A good stationary fix was rejected");
        require(metrics.distanceMeters() == 0, "Stationary drift was added");
        for (int i = 1; i <= 11; i++) {
            require(fix(metrics, i * 100, 5, i * 10_000L) == GpsRunMetrics.Quality.GOOD, "Regular fix was rejected");
        }
        require(Math.abs(metrics.distanceMeters() - 1100) < .1, "Wrong measured distance");
        require(metrics.lapSeconds().equals(java.util.List.of(100)), "Wrong interpolated 1 km lap");
        fix(metrics, 1650, 5, 150_000);
        require(Math.abs(metrics.distanceMeters() - 1100) < .1, "Counted an unobserved interval");
        metrics.resetBaseline();
        fix(metrics, 1690, 5, 160_000);
        fix(metrics, 1750, 5, 166_000);
        require(Math.abs(metrics.distanceMeters() - 1160) < .1, "Pause or restart added the wrong distance");
        System.out.println("GPS noise, gaps, pause/rebase, distance, and 1 km lap verified");
        verifyIntervals();
        System.out.println("Guided GPS interval boundaries, rounds, countdown, and free running after completion verified");
        verifyRunGuidance();
        System.out.println("Exact 300 m pace, walk/weak-signal suspension and disconnected route segments verified");
        verifyDistanceEvidence();
        System.out.println("Coordinate-free GPS proof, stationary time, exact gap boundaries and recovery verified");
    }
}
