package jp.replift.training;

/** Reports observable setup conditions without changing the repetition detector. */
final class CameraSetupFeedback {
    enum Stage { WAITING, FRAME, SIDE, START, READY }

    private CameraSetupFeedback() { }

    static Stage observe(PoseRepCounter.Side left, PoseRepCounter.Side right, boolean tracking, boolean ready) {
        if (ready && tracking) return Stage.READY;
        if (!landmarkSeen(left) && !landmarkSeen(right)) return Stage.WAITING;
        if (!bodyVisible(left) && !bodyVisible(right)) return Stage.FRAME;
        if (bodyVisible(left) && bodyVisible(right)) {
            double torso = (distance(left.shoulder, left.hip) + distance(right.shoulder, right.hip)) / 2;
            if (torso > 0 && distance(left.shoulder, right.shoulder) > torso * .82 &&
                    distance(left.hip, right.hip) > torso * .56) return Stage.SIDE;
        }
        return Stage.START;
    }

    private static boolean landmarkSeen(PoseRepCounter.Side side) {
        return side != null && (visible(side.shoulder) || visible(side.hip) || visible(side.knee) || visible(side.ankle));
    }

    private static boolean bodyVisible(PoseRepCounter.Side side) {
        return side != null && visible(side.shoulder) && visible(side.hip) && visible(side.knee) && visible(side.ankle);
    }

    private static boolean visible(PoseRepCounter.Point point) {
        return point != null && point.confidence >= .60f;
    }

    private static double distance(PoseRepCounter.Point a, PoseRepCounter.Point b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }
}
