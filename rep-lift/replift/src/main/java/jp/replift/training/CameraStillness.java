package jp.replift.training;

/** Measures a steady, visible pose before the camera may record a set automatically. */
final class CameraStillness {
    private static final long HOLD_MS = 5000;
    private static final long FRAME_GAP_MS = 600;
    private static final float LIMB_CONFIDENCE = .60f;
    private PoseRepCounter.Side anchor;
    private PoseRepCounter.Side previous;
    private long since = -1;
    private long lastFrame = -1;

    /** -1 while waiting, 1–5 during the hold, and 0 when the set can be recorded. */
    int observe(long now, PoseRepCounter.Side pose, boolean newRepetition) {
        if (pose == null) {
            reset();
            return -1;
        }
        if (lastFrame >= now) return -1;
        if (anchor == null || now - lastFrame > FRAME_GAP_MS || newRepetition
                || moved(anchor, pose, .13) || moved(previous, pose, .10)) {
            anchor = pose;
            since = now;
        }
        previous = pose;
        lastFrame = now;
        long remaining = Math.max(0, HOLD_MS - (now - since));
        return (int) ((remaining + 999) / 1000);
    }

    void reset() {
        anchor = null;
        previous = null;
        since = -1;
        lastFrame = -1;
    }

    private static boolean moved(PoseRepCounter.Side before, PoseRepCounter.Side after, double fraction) {
        double threshold = distance(before.shoulder, before.hip) * fraction;
        return threshold <= 0 || distance(before.shoulder, after.shoulder) > threshold
                || distance(before.hip, after.hip) > threshold || distance(before.knee, after.knee) > threshold
                || distance(before.ankle, after.ankle) > threshold
                || limbMoved(before.elbow, after.elbow, threshold) || limbMoved(before.wrist, after.wrist, threshold);
    }

    private static boolean limbMoved(PoseRepCounter.Point before, PoseRepCounter.Point after, double threshold) {
        return before != null && after != null && before.confidence >= LIMB_CONFIDENCE
                && after.confidence >= LIMB_CONFIDENCE && distance(before, after) > threshold;
    }

    private static double distance(PoseRepCounter.Point first, PoseRepCounter.Point second) {
        return Math.hypot((double) first.x - second.x, (double) first.y - second.y);
    }
}
