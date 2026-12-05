package jp.replift.training;

public final class VerifyCameraSetupFeedback {
    public static void main(String[] args) {
        PoseRepCounter.Side left = body(0);
        PoseRepCounter.Side frontal = body(40);
        PoseRepCounter.Side sideways = body(7);
        PoseRepCounter.Side clipped = new PoseRepCounter.Side(point(0, 0), null, null, point(0, 40), null, null);
        expect(CameraSetupFeedback.Stage.WAITING, null, null, false, false);
        expect(CameraSetupFeedback.Stage.FRAME, clipped, null, false, false);
        expect(CameraSetupFeedback.Stage.SIDE, left, frontal, true, false);
        expect(CameraSetupFeedback.Stage.START, left, sideways, true, false);
        expect(CameraSetupFeedback.Stage.READY, left, sideways, true, true);
        System.out.println("Verified empty, clipped, front-facing, waiting and ready camera setup feedback.");
    }

    private static PoseRepCounter.Side body(int x) {
        return new PoseRepCounter.Side(point(x, 0), point(x, 20), point(x, 36), point(x, 40), point(x, 70), point(x, 93));
    }

    private static PoseRepCounter.Point point(int x, int y) {
        return new PoseRepCounter.Point(x, y, .95f);
    }

    private static void expect(CameraSetupFeedback.Stage expected, PoseRepCounter.Side left, PoseRepCounter.Side right,
                               boolean tracking, boolean ready) {
        CameraSetupFeedback.Stage observed = CameraSetupFeedback.observe(left, right, tracking, ready);
        if (observed != expected) throw new AssertionError(expected + " != " + observed);
    }
}
