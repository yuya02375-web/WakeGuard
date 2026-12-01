package jp.replift.training;

/** Exercises the counter with side-view landmark trajectories without Android or ML Kit. */
public final class VerifyPoseRepCounter {
    private static final PoseRepCounter.Side PUSH_START = side(
            145, 106, 145, 155, 145, 209, 230, 142, 308, 173, 385, 204);
    private static final PoseRepCounter.Side PUSH_TURN = side(
            110, 159, 155, 162, 145, 209, 214, 177, 300, 190, 385, 204);
    private static final PoseRepCounter.Side SQUAT_START = side(
            235, 70, 0, 0, 0, 0, 240, 166, 244, 248, 245, 338);
    private static final PoseRepCounter.Side SQUAT_TURN = side(
            195, 139, 0, 0, 0, 0, 167, 247, 257, 255, 245, 338);
    private static final PoseRepCounter.Side CRUNCH_START = side(
            144, 285, 0, 0, 0, 0, 237, 289, 282, 223, 330, 286);
    private static final PoseRepCounter.Side CRUNCH_TURN = side(
            156, 239, 0, 0, 0, 0, 237, 289, 282, 223, 330, 286);
    private static final PoseRepCounter.Side KNEELING_PUSH_TURN = side(
            110, 159, 155, 162, 145, 209, 214, 177, 277, 229, 365, 190);
    private static final PoseRepCounter.Side KNEE_PUSH_START = side(
            431, 221, 439, 307, 468, 385, 277, 245, 205, 306, 170, 222);
    private static final PoseRepCounter.Side KNEE_PUSH_TURN = side(
            475, 286, 437, 320, 469, 358, 314, 255, 210, 282, 169, 192);
    private static final PoseRepCounter.Side PLANK = side(
            105, 104, 111, 161, 74, 161, 200, 113, 277, 125, 355, 136);
    private static final PoseRepCounter.Side BRIDGE_START = side(
            40, 110, 54, 109, 76, 111, 88, 109, 135, 62, 158, 113);
    private static final PoseRepCounter.Side BRIDGE_TURN = side(
            40, 110, 54, 109, 76, 111, 87, 88, 135, 62, 158, 113);
    private static final PoseRepCounter.Side LUNGE_LEFT_START = side(
            100, 35, 100, 54, 100, 80, 100, 80, 100, 125, 100, 170);
    private static final PoseRepCounter.Side LUNGE_RIGHT_START = side(
            106, 35, 106, 54, 106, 80, 106, 80, 106, 125, 106, 170);

    public static void main(String[] args) {
        check(PoseRepCounter.supports("pushup") && PoseRepCounter.supports("squat")
                && PoseRepCounter.supports("crunch") && PoseRepCounter.supports("kneePushup")
                && PoseRepCounter.supports("plank") && PoseRepCounter.supports("bridge")
                && PoseRepCounter.supports("reverseLunge") && !PoseRepCounter.supports("unknown"),
                "catalog exercise IDs");
        verifyExercise("pushup", PUSH_START, PUSH_TURN);
        verifyExercise("squat", SQUAT_START, SQUAT_TURN);
        verifyExercise("crunch", CRUNCH_START, CRUNCH_TURN);
        verifyExercise("kneePushup", KNEE_PUSH_START, KNEE_PUSH_TURN);
        verifyContinuousMovement("pushup", PUSH_START, PUSH_TURN);
        verifyContinuousMovement("squat", SQUAT_START, SQUAT_TURN);
        verifyContinuousMovement("crunch", CRUNCH_START, CRUNCH_TURN);
        verifyMirrored();
        verifyLossAndReacquisition();
        verifyShallowAndLowConfidence();
        verifyInvalidPushupAndTooFast();
        verifySmallCrunch();
        verifySlowCamera();
        verifyKneeSupport();
        verifyStartGate();
        verifyPushupStartHysteresis("pushup", PUSH_START, PUSH_TURN, 14);
        verifyPushupStartHysteresis("kneePushup", KNEE_PUSH_START, KNEE_PUSH_TURN, 34);
        verifyPlank();
        verifyStillness();
        verifyBridge();
        verifyLunge(false);
        verifyLunge(true);
        System.out.println("Verified seven exercise trajectories, including two-sided lunges and hip lifts, start countdown, "
                + "shallow motions, jitter, occlusion, side change, mirrored input, restored counts, "
                + "push-up countdown hysteresis, plank timing and five seconds of stillness for hands-free recording");
    }

    private static void verifyBridge() {
        verifyExercise("bridge", BRIDGE_START, BRIDGE_TURN);
        verifyExercise("bridge", mirrored(BRIDGE_START), mirrored(BRIDGE_TURN));
        PoseRepCounter.Side movingShoulders = side(
                35, 89, 54, 109, 76, 111, 88, 101, 135, 62, 158, 113);
        Track track = new Track("bridge");
        track.frames(BRIDGE_START, null, 9);
        track.frames(movingShoulders, null, 10);
        track.frames(BRIDGE_START, null, 10);
        check(track.update.count == 0, "lifting the shoulders cannot register a hip bridge");
        track.frames(BRIDGE_TURN, null, 12);
        track.frames(null, null, 12);
        track.frames(BRIDGE_START, null, 12);
        check(track.update.count == 0, "an unobserved bridge return cannot count");
    }

    private static void verifyLunge(boolean mirror) {
        PoseRepCounter.Side leftStart = LUNGE_LEFT_START;
        PoseRepCounter.Side rightStart = LUNGE_RIGHT_START;
        PoseRepCounter.Side leftRear = side(78, 55, 78, 74, 78, 100, 78, 100, 75, 149, 34, 170);
        PoseRepCounter.Side rightFront = side(84, 55, 84, 74, 84, 100, 84, 100, 108, 116, 106, 170);
        PoseRepCounter.Side rightRear = side(82, 55, 82, 74, 82, 100, 82, 100, 79, 149, 40, 170);
        PoseRepCounter.Side leftFront = side(77, 55, 77, 74, 77, 100, 77, 100, 105, 116, 100, 170);
        if (mirror) {
            leftStart = mirrored(leftStart);
            rightStart = mirrored(rightStart);
            leftRear = mirrored(leftRear);
            rightFront = mirrored(rightFront);
            rightRear = mirrored(rightRear);
            leftFront = mirrored(leftFront);
        }
        Track track = new Track("reverseLunge");
        track.frames(leftRear, rightFront, 10);
        check(!track.update.ready, "reverse lunge must calibrate when standing");
        track.frames(leftStart, rightStart, 10);
        track.frames(leftRear, rightFront, 10);
        check(track.update.count == 0, "reverse lunge requires return to standing");
        track.frames(leftStart, rightStart, 10);
        check(track.update.count == 1 && track.update.leftCount == 1 && track.update.rightCount == 0,
                "left identifies the anatomical rear leg, including a mirrored view");
        track.frames(leftFront, rightRear, 10);
        track.frames(leftStart, rightStart, 12);
        check(track.update.count == 2 && track.update.leftCount == 1 && track.update.rightCount == 1,
                "alternate sides and count each complete repetition once");
        track.frames(leftRear, rightFront, 10);
        track.frames(leftRear, null, 12);
        track.frames(leftStart, rightStart, 12);
        check(track.update.count == 2, "an occluded rear step cannot count upon return");
        track.frames(mirror ? mirrored(SQUAT_TURN) : SQUAT_TURN,
                mirror ? mirrored(SQUAT_TURN) : SQUAT_TURN, 12);
        track.frames(leftStart, rightStart, 12);
        check(track.update.count == 2, "a squat cannot register as a reverse lunge");
        PoseRepCounter resumed = new PoseRepCounter("reverseLunge", 0, 0, 7, 4);
        PoseRepCounter.Update saved = resumed.update(0, leftStart, rightStart);
        check(saved.count == 11 && saved.leftCount == 7 && saved.rightCount == 4, "resume preserves edited side totals");
    }

    private static void verifyPlank() {
        PoseRepCounter counter = new PoseRepCounter("plank");
        for (int time = 0; time <= 4_000; time += 100) {
            check(counter.update(time, PLANK, null, false).count == 0, "plank ignores time before the start gate");
        }
        for (int time = 4_100; time <= 6_350; time += 50) counter.update(time, PLANK, null);
        for (int time = 6_400; time <= 8_000; time += 100) {
            check(counter.update(time, null, null).count == 2, "plank timer holds after confidence is lost");
        }
        for (int time = 8_100; time <= 9_100; time += 100) counter.update(time, PUSH_START, null);
        check(counter.update(9_200, PLANK, null).count == 2, "non-plank exercise cannot advance plank timer");
        check(counter.update(10_000, PLANK, null).count == 2, "late frame cannot bridge a tracking gap");
        for (int time = 10_100; time <= 10_800; time += 100) counter.update(time, PLANK, null);
        check(counter.update(10_900, PLANK, null).count == 3, "reacquired plank resumes the accumulated seconds");
        counter.resetTracking();
        check(counter.update(20_000, PLANK, null).count == 3, "lifecycle pause preserves count without advancing time");
        check(counter.measuresTime() && counter.plankRemainderMillis() == 150, "preserve fractional plank time on recreation");
        PoseRepCounter restored = new PoseRepCounter("plank", 3, counter.plankRemainderMillis());
        check(restored.update(10, PLANK, null).count == 3, "restored plank uses seconds");
    }

    private static void verifyStillness() {
        CameraStillness gate = new CameraStillness();
        check(gate.observe(0, PUSH_START, true) == 5, "target rep starts five-second hold");
        for (int time = 100; time < 5_000; time += 100) {
            check(gate.observe(time, PUSH_START, false) > 0, "hands-free requires a full five seconds");
        }
        check(gate.observe(5_000, PUSH_START, false) == 0, "steady pose allows auto-record");
        check(gate.observe(5_100, PUSH_START, true) == 5, "extra repetition restarts hold");
        check(gate.observe(5_200, PUSH_TURN, false) == 5, "new movement restarts hold");
        check(gate.observe(5_300, null, false) == -1, "lost subject cannot trigger auto-record");
        check(gate.observe(11_000, PUSH_START, false) == 5, "fresh full hold required after loss");
        check(gate.observe(12_000, PUSH_START, false) == 5, "long camera frame gap requires a fresh hold");
        for (int time = 12_100; time <= 17_000; time += 100) {
            check(gate.observe(time, PUSH_START, false) == (17_000 - time + 999) / 1000,
                    "continuous reacquisition enables recording");
        }
    }

    private static void verifyExercise(String id, PoseRepCounter.Side start, PoseRepCounter.Side turn) {
        Track track = new Track(id);
        track.frames(turn, null, 12);
        check(!track.update.ready && track.update.tracking, id + " must start at the initial pose");
        track.frames(start, null, 6);
        check(track.update.ready && track.update.count == 0, id + " ready after stable starting pose");
        track.move(start, turn);
        track.frames(turn, null, 9);
        check(track.update.count == 0, id + " partial cycle must not count");
        track.move(turn, start);
        track.frames(start, null, 20);
        check(track.update.count == 1, id + " completed cycle counts once despite holding");
        track.rep(start, turn);
        check(track.update.count == 2, id + " continuous second rep");
    }

    private static void verifyMirrored() {
        Track track = new Track("squat");
        track.rep(mirrored(SQUAT_START), mirrored(SQUAT_TURN));
        check(track.update.count == 1, "opposite camera-facing direction and scale");
    }

    private static void verifyContinuousMovement(String id, PoseRepCounter.Side start,
                                                  PoseRepCounter.Side turn) {
        PoseRepCounter counter = new PoseRepCounter(id);
        PoseRepCounter.Update update = null;
        for (long time = 0; time <= 3360; time += 80) {
            float amount = (float) ((1 - Math.cos(2 * Math.PI * time / 1600)) / 2);
            update = counter.update(time, interpolate(start, turn, amount), null);
        }
        check(update.count == 2, id + " must count smooth reps without stopping at either endpoint");
    }

    private static void verifyLossAndReacquisition() {
        Track track = new Track("pushup");
        track.rep(PUSH_START, PUSH_TURN);
        track.move(PUSH_START, PUSH_TURN);
        track.frames(PUSH_TURN, null, 6);
        track.frames(null, null, 7);
        check(!track.update.ready && !track.update.tracking && track.update.count == 1,
                "tracking loss must keep the completed count");
        track.frames(null, PUSH_START, 6);
        check(track.update.ready && track.update.count == 1,
                "opposite side cannot complete a cycle started before loss");
        track.frames(null, PUSH_TURN, 7);
        track.frames(null, PUSH_START, 5);
        check(track.update.count == 2, "reacquired side counts complete cycle");
        track.counter.resetTracking();
        track.frames(null, PUSH_START, 5);
        check(track.update.count == 2 && track.update.ready, "camera switch must preserve count");

        PoseRepCounter restored = new PoseRepCounter("pushup", 7);
        check(restored.update(0, null, null).count == 7, "restored result before camera starts");
        check(restored.update(0, PUSH_TURN, null).count == 7, "ignore duplicate timestamps");
    }

    private static void verifyShallowAndLowConfidence() {
        Track track = new Track("squat");
        PoseRepCounter.Side middle = interpolate(SQUAT_START, SQUAT_TURN, 0.50f);
        track.rep(SQUAT_START, middle);
        check(track.update.count == 0, "a shallow squat must not count");
        for (int tick = 0; tick < 8; tick++) {
            track.frames(SQUAT_TURN, null, 1);
            track.frames(middle, null, 1);
        }
        track.frames(SQUAT_START, null, 6);
        check(track.update.count == 0, "threshold jitter must not count");
        PoseRepCounter.Side occluded = new PoseRepCounter.Side(
                SQUAT_TURN.shoulder, null, null, SQUAT_TURN.hip, SQUAT_TURN.knee,
                new PoseRepCounter.Point(245, 338, 0.2f));
        track.frames(occluded, null, 8);
        check(!track.update.tracking, "low ankle confidence must be reported");
        track.frames(SQUAT_START, null, 5);
        check(track.update.count == 0, "low-confidence movement must not count");
    }

    private static void verifyInvalidPushupAndTooFast() {
        Track track = new Track("pushup");
        track.rep(PUSH_START, KNEELING_PUSH_TURN);
        check(track.update.count == 0, "a bent-knee movement cannot trigger standard push-up");
        track.frames(PUSH_TURN, null, 3);
        track.frames(PUSH_START, null, 4);
        check(track.update.count == 0, "improbable instant position changes must not count");
    }

    private static void verifySmallCrunch() {
        PoseRepCounter.Side raisedRest = side(140, 271, 0, 0, 0, 0, 237, 289, 282, 223, 330, 286);
        PoseRepCounter.Side raisedSlightly = side(140, 262, 0, 0, 0, 0, 237, 289, 282, 223, 330, 286);
        PoseRepCounter.Side movedLegs = side(140, 262, 0, 0, 0, 0, 237, 289, 282, 223, 310, 330);
        Track track = new Track("crunch");
        track.rep(raisedRest, interpolate(raisedRest, raisedSlightly, 0.65f));
        check(track.update.count == 0, "minor shifts at a raised resting angle must not count");
        track.rep(raisedRest, movedLegs);
        check(track.update.count == 0, "a lift with the lower-body support moving must not count");
        track.rep(raisedRest, raisedSlightly);
        check(track.update.count == 1, "a small shoulder lift counts relative to the beginning posture");
    }

    private static void verifySlowCamera() {
        PoseRepCounter counter = new PoseRepCounter("squat");
        counter.update(0, SQUAT_START, null);
        counter.update(400, SQUAT_START, null);
        counter.update(800, SQUAT_TURN, null);
        counter.update(1200, SQUAT_TURN, null);
        counter.update(1600, SQUAT_START, null);
        check(counter.update(2000, SQUAT_START, null).count == 1,
                "sparse but consistently tracked frames must not reset the cycle");
        counter.update(2400, SQUAT_TURN, null);
        counter.update(2800, SQUAT_TURN, null);
        counter.update(2900, null, null);
        counter.update(3200, SQUAT_START, null);
        check(counter.update(3600, SQUAT_START, null).count == 1,
                "known pose loss must still discard the incomplete cycle");
    }

    private static void verifyKneeSupport() {
        Track track = new Track("kneePushup");
        track.rep(PUSH_START, PUSH_TURN);
        check(track.update.count == 0, "straight-leg push-ups cannot trigger knee push-up");
        PoseRepCounter.Side allFours = side(431, 221, 439, 307, 468, 385, 322, 221, 317, 365, 206, 364);
        track.rep(KNEE_PUSH_START, allFours);
        check(track.update.count == 0, "kneeling with flexed hips cannot trigger knee push-up");
        track.rep(KNEE_PUSH_START, interpolate(KNEE_PUSH_START, KNEE_PUSH_TURN, 0.42f));
        check(track.update.count == 0, "a knee push-up needs a full elbow cycle");
        track.rep(mirrored(KNEE_PUSH_START), mirrored(KNEE_PUSH_TURN));
        check(track.update.count == 1, "mirrored knee push-up counts");
    }

    private static void verifyStartGate() {
        PoseRepCounter counter = new PoseRepCounter("pushup");
        PoseRepCounter.StartGate gate = new PoseRepCounter.StartGate(false);
        long now = 0;
        for (; now <= 900; now += 100) gate.observe(now, counter.update(now, PUSH_START, null, gate.isCounting()));
        check(!gate.isCounting() && !gate.hasStarted(), "the stable pose starts a countdown without arming");
        for (; now <= 1600; now += 100) gate.observe(now, counter.update(now, PUSH_TURN, null, gate.isCounting()));
        for (; now <= 2500; now += 100) {
            PoseRepCounter.Update update = counter.update(now, PUSH_START, null, gate.isCounting());
            gate.observe(now, update);
            check(update.count == 0 && !gate.isCounting(), "moving before the countdown ends must not count or arm");
        }
        for (; now <= 5500; now += 100) gate.observe(now, counter.update(now, PUSH_START, null, gate.isCounting()));
        check(gate.isCounting() && gate.hasStarted(), "the complete stable countdown arms counting");
        for (; now <= 6100; now += 100) gate.observe(now, counter.update(now, PUSH_TURN, null, gate.isCounting()));
        for (; now <= 6500; now += 100) gate.observe(now, counter.update(now, PUSH_START, null, gate.isCounting()));
        for (; now <= 7100; now += 100) gate.observe(now, counter.update(now, PUSH_TURN, null, gate.isCounting()));
        for (; now <= 7700; now += 100) gate.observe(now, counter.update(now, null, null, gate.isCounting()));
        check(!gate.isCounting(), "tracking loss suspends counting");
        PoseRepCounter.Update recovered = null;
        for (; now <= 8700; now += 100) {
            recovered = counter.update(now, PUSH_START, null, gate.isCounting());
            check(gate.observe(now, recovered) <= 0, "reacquisition after a started set avoids a new countdown");
        }
        check(gate.isCounting() && recovered.count == 1, "reacquisition preserves completed reps only");
        gate.suspend();
        check(gate.hasStarted() && !gate.isCounting(), "camera pause preserves set start status");
    }

    private static void verifyPushupStartHysteresis(String exercise, PoseRepCounter.Side start,
                                                     PoseRepCounter.Side turn, int elbowShift) {
        PoseRepCounter.Point elbow = new PoseRepCounter.Point(start.elbow.x + elbowShift,
                start.elbow.y, start.elbow.confidence);
        PoseRepCounter.Side near = new PoseRepCounter.Side(start.shoulder, elbow, start.wrist,
                start.hip, start.knee, start.ankle);
        PoseRepCounter.Side lowered = interpolate(start, turn, 0.54f);
        PoseRepCounter.Point obscured = new PoseRepCounter.Point(elbow.x, elbow.y, 0.20f);
        PoseRepCounter.Side lowConfidence = new PoseRepCounter.Side(start.shoulder, obscured, start.wrist,
                start.hip, start.knee, start.ankle);

        PoseRepCounter counter = new PoseRepCounter(exercise);
        PoseRepCounter.StartGate gate = new PoseRepCounter.StartGate(false);
        long now = 0;
        for (int frame = 0; frame < 40; frame++, now += 100) {
            var update = counter.update(now, near, null, gate.isCounting());
            check(update.position == PoseRepCounter.Position.NEAR_START && gate.observe(now, update) == -1,
                    exercise + " near-top geometry alone cannot start a countdown");
        }

        boolean sawCountdown = false;
        for (PoseRepCounter.Side interruption : new PoseRepCounter.Side[]{lowered, turn, lowConfidence, null}) {
            for (int frame = 0; frame < 24; frame++, now += 100) {
                var update = counter.update(now, frame < 2 || frame % 3 == 2 ? start : near, null, gate.isCounting());
                sawCountdown |= gate.observe(now, update) > 0;
                check(!gate.isCounting(), exercise + " previous hold cannot survive a real interruption");
            }
            var update = counter.update(now, interruption, null, gate.isCounting());
            check(gate.observe(now, update) == -1, exercise + " lowering or losing confidence resets the hold");
            now += 100;
        }
        check(sawCountdown, exercise + " near-top variation keeps the hold through the readiness window");
        for (int frame = 0; frame < 42; frame++, now += 100) {
            var update = counter.update(now, frame < 2 || frame % 3 == 2 ? start : near, null, gate.isCounting());
            gate.observe(now, update);
        }
        check(gate.isCounting(), exercise + " alternating strict and near-top frames arm counting");
        for (int frame = 0; frame < 6; frame++, now += 100) {
            gate.observe(now, counter.update(now, turn, null, gate.isCounting()));
        }
        for (int frame = 0; frame < 6; frame++, now += 100) {
            var update = counter.update(now, near, null, gate.isCounting());
            gate.observe(now, update);
            check(update.count == 0, exercise + " near-top frames do not complete a repetition");
        }
        PoseRepCounter.Update result = null;
        for (int frame = 0; frame < 6; frame++, now += 100) {
            result = counter.update(now, start, null, gate.isCounting());
            gate.observe(now, result);
        }
        check(result.count == 1, exercise + " a complete strict return after the deep turn counts exactly once");
    }

    private static final class Track {
        final PoseRepCounter counter;
        long time;
        PoseRepCounter.Update update;

        Track(String id) {
            counter = new PoseRepCounter(id);
        }

        void frames(PoseRepCounter.Side left, PoseRepCounter.Side right, int length) {
            for (int tick = 0; tick < length; tick++) {
                update = counter.update(time, left, right);
                time += 60;
            }
        }

        void move(PoseRepCounter.Side from, PoseRepCounter.Side to) {
            for (int tick = 1; tick < 5; tick++) {
                frames(interpolate(from, to, tick / 5f), null, 1);
            }
        }

        void rep(PoseRepCounter.Side start, PoseRepCounter.Side turn) {
            frames(start, null, 5);
            move(start, turn);
            frames(turn, null, 5);
            move(turn, start);
            frames(start, null, 5);
        }
    }

    private static PoseRepCounter.Side side(float... coordinates) {
        return new PoseRepCounter.Side(point(coordinates, 0), point(coordinates, 2),
                point(coordinates, 4), point(coordinates, 6), point(coordinates, 8), point(coordinates, 10));
    }

    private static PoseRepCounter.Point point(float[] coordinates, int offset) {
        return new PoseRepCounter.Point(coordinates[offset], coordinates[offset + 1], 0.95f);
    }

    private static PoseRepCounter.Side interpolate(PoseRepCounter.Side a, PoseRepCounter.Side b, float amount) {
        return new PoseRepCounter.Side(lerp(a.shoulder, b.shoulder, amount), lerp(a.elbow, b.elbow, amount),
                lerp(a.wrist, b.wrist, amount), lerp(a.hip, b.hip, amount), lerp(a.knee, b.knee, amount),
                lerp(a.ankle, b.ankle, amount));
    }

    private static PoseRepCounter.Point lerp(PoseRepCounter.Point a, PoseRepCounter.Point b, float amount) {
        return new PoseRepCounter.Point(a.x + (b.x - a.x) * amount, a.y + (b.y - a.y) * amount, 0.95f);
    }

    private static PoseRepCounter.Side mirrored(PoseRepCounter.Side s) {
        return new PoseRepCounter.Side(mirror(s.shoulder), mirror(s.elbow), mirror(s.wrist),
                mirror(s.hip), mirror(s.knee), mirror(s.ankle));
    }

    private static PoseRepCounter.Point mirror(PoseRepCounter.Point point) {
        return new PoseRepCounter.Point(840 - 1.7f * point.x, 30 + 1.7f * point.y, point.confidence);
    }

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
