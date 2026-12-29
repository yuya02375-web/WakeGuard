package jp.replift.training;

/** Counts complete side-view movements from confidence-scored 2D landmarks. */
final class PoseRepCounter {
    private static final float MIN_CONFIDENCE = 0.60f;
    private static final long POSITION_HOLD_MS = 90;
    private static final long TRACKING_GAP_MS = 325;
    private static final long CAMERA_FRAME_GAP_MS = 600;
    private static final long MIN_REP_MS = 380;
    private static final int MAX_COUNT = 9999;
    private static final double MAX_CRUNCH_REST_ANGLE = 15;
    private static final double CRUNCH_REST_TOLERANCE = 3.2;
    private static final double CRUNCH_LIFT_ANGLE = 4.4;
    private static final double CRUNCH_RETURN_ANGLE = 2.2;
    private static final double MAX_CRUNCH_SUPPORT_SHIFT = 13;

    private enum Exercise { PUSHUP, KNEE_PUSHUP, SQUAT, CRUNCH, PLANK, REVERSE_LUNGE, BRIDGE }
    enum Position { UNSUITABLE, START, NEAR_START, MIDDLE, TURN }
    private enum Phase { FIND_START, FIND_TURN, RETURN_TO_START }

    static final class Point {
        final float x;
        final float y;
        final float confidence;

        Point(float x, float y, float confidence) {
            this.x = x;
            this.y = y;
            this.confidence = confidence;
        }
    }

    static final class Side {
        final Point shoulder;
        final Point elbow;
        final Point wrist;
        final Point hip;
        final Point knee;
        final Point ankle;

        Side(Point shoulder, Point elbow, Point wrist, Point hip, Point knee, Point ankle) {
            this.shoulder = shoulder;
            this.elbow = elbow;
            this.wrist = wrist;
            this.hip = hip;
            this.knee = knee;
            this.ankle = ankle;
        }
    }

    static final class Update {
        final int count;
        final boolean tracking;
        final boolean ready;
        final boolean atStart;
        final Position position;
        final boolean alternativeTurn;
        final int leftCount;
        final int rightCount;

        Update(int count, boolean tracking, boolean ready, boolean atStart) {
            this(count, tracking, ready, atStart, Position.UNSUITABLE, false);
        }

        Update(int count, boolean tracking, boolean ready, boolean atStart,
               Position position, boolean alternativeTurn) {
            this(count, tracking, ready, atStart, position, alternativeTurn, 0, 0);
        }

        Update(int count, boolean tracking, boolean ready, boolean atStart,
               Position position, boolean alternativeTurn, int leftCount, int rightCount) {
            this.count = count;
            this.tracking = tracking;
            this.ready = ready;
            this.atStart = atStart;
            this.position = position;
            this.alternativeTurn = alternativeTurn;
            this.leftCount = leftCount;
            this.rightCount = rightCount;
        }
    }

    /** Keeps a first set countdown and pose reacquisition independent of camera frame rate. */
    static final class StartGate {
        private static final long STABLE_POSE_MS = 600;
        private static final long COUNTDOWN_MS = 3_000;
        private boolean started;
        private boolean counting;
        private long stableSince = -1;
        private long lastFrame = -1;
        private long lastTracked = -1;

        StartGate(boolean started) { this.started = started; }

        boolean hasStarted() { return started; }
        boolean isCounting() { return counting; }

        void suspend() {
            counting = false;
            stableSince = -1;
            lastTracked = -1;
            lastFrame = -1;
        }

        /** Returns -1 while waiting, 1–3 during countdown, and 0 when counting. */
        int observe(long now, Update pose) {
            boolean continuous = lastFrame < 0 || now - lastFrame <= CAMERA_FRAME_GAP_MS;
            lastFrame = now;
            if (counting) {
                if (continuous && pose.ready) {
                    lastTracked = now;
                    return 0;
                }
                if (continuous && now - lastTracked <= TRACKING_GAP_MS) return -1;
                counting = false;
                stableSince = -1;
            }
            // Once the strict top has begun the hold, small elbow-angle variation
            // can continue it. A lowered or untracked pose still resets the hold.
            boolean maintainingStart = stableSince >= 0 && pose.ready && pose.position == Position.NEAR_START;
            if (!continuous || (!pose.atStart && !maintainingStart)) {
                stableSince = -1;
                return -1;
            }
            if (stableSince < 0) stableSince = now;
            long held = now - stableSince;
            if (held < STABLE_POSE_MS) return -1;
            long left = (started ? 0 : COUNTDOWN_MS) + STABLE_POSE_MS - held;
            if (left > 0) return (int) ((left + 999) / 1_000);
            started = true;
            counting = true;
            lastTracked = now;
            return 0;
        }
    }

    private final Exercise exercise;
    private int count;
    private int trackedSide = -1;
    private long lastFrame = -1;
    private long lastPosition = -1;
    private long lastAtStart = -1;
    private long candidateSince = -1;
    private double crunchRestLift = Double.NaN;
    private double crunchSupportAngle;
    private double crunchRestCandidate;
    private double bridgeBaseHip;
    private double bridgeBaseShoulder;
    private double bridgeBaseSpan;
    private double bridgeBaseTorso;
    private double lungeLeftFoot;
    private double lungeRightFoot;
    private double lungeBaseHip;
    private double lungeTorso;
    private int lungeRear;
    private int candidateRear;
    private int leftCount;
    private int rightCount;
    private long plankMillis;
    private long plankLastFrame = -1;
    private Phase phase = Phase.FIND_START;
    private Update latest;

    PoseRepCounter(String exerciseId) {
        this(exerciseId, 0);
    }

    PoseRepCounter(String exerciseId, int initialCount) {
        this(exerciseId, initialCount, 0);
    }

    PoseRepCounter(String exerciseId, int initialCount, int plankRemainderMillis) {
        this(exerciseId, initialCount, plankRemainderMillis, 0, 0);
    }

    PoseRepCounter(String exerciseId, int initialCount, int plankRemainderMillis, int initialLeft, int initialRight) {
        exercise = exerciseFor(exerciseId);
        if (exercise == null) throw new IllegalArgumentException("Unsupported exercise");
        count = Math.max(0, Math.min(MAX_COUNT, initialCount));
        if (exercise == Exercise.REVERSE_LUNGE) {
            leftCount = Math.max(0, Math.min(MAX_COUNT, initialLeft));
            rightCount = Math.max(0, Math.min(MAX_COUNT - leftCount, initialRight));
            count = leftCount + rightCount;
        }
        if (exercise == Exercise.PLANK) {
            plankMillis = Math.min(MAX_COUNT * 1000L, count * 1000L
                    + Math.max(0, Math.min(999, plankRemainderMillis)));
        }
        latest = new Update(count, false, false, false, Position.UNSUITABLE, false, leftCount, rightCount);
    }

    static boolean supports(String exerciseId) {
        return exerciseFor(exerciseId) != null;
    }

    private static Exercise exerciseFor(String id) {
        if ("pushup".equals(id) || "closePushup".equals(id)) return Exercise.PUSHUP;
        if ("kneePushup".equals(id)) return Exercise.KNEE_PUSHUP;
        if ("squat".equals(id) || "dumbbellSquat".equals(id)) return Exercise.SQUAT;
        if ("crunch".equals(id)) return Exercise.CRUNCH;
        if ("plank".equals(id)) return Exercise.PLANK;
        if ("reverseLunge".equals(id)) return Exercise.REVERSE_LUNGE;
        if ("bridge".equals(id)) return Exercise.BRIDGE;
        return null;
    }

    static boolean countsSides(String exerciseId) { return exerciseFor(exerciseId) == Exercise.REVERSE_LUNGE; }
    boolean measuresTime() { return exercise == Exercise.PLANK; }
    boolean countsSides() { return exercise == Exercise.REVERSE_LUNGE; }
    int plankRemainderMillis() { return (int) (plankMillis % 1000); }
    String phaseName() { return phase.name(); }

    /** For an interruption such as pausing or switching cameras. Completed reps remain. */
    void resetTracking() {
        clearCycle();
        lastFrame = -1;
        latest = new Update(count, false, false, false, Position.UNSUITABLE, false, leftCount, rightCount);
    }

    private void clearCycle() {
        trackedSide = -1;
        lastPosition = -1;
        lastAtStart = -1;
        candidateSince = -1;
        crunchRestLift = Double.NaN;
        bridgeBaseTorso = 0;
        lungeTorso = 0;
        lungeRear = candidateRear = 0;
        plankLastFrame = -1;
        phase = Phase.FIND_START;
    }

    /** Uses upright image coordinates (x right, y down) and monotonic milliseconds. */
    Update update(long elapsedMillis, Side left, Side right) {
        return update(elapsedMillis, left, right, true);
    }

    Update update(long elapsedMillis, Side left, Side right, boolean allowCounting) {
        if (elapsedMillis <= lastFrame) return latest;
        if (lastPosition >= 0 && (elapsedMillis - lastFrame > CAMERA_FRAME_GAP_MS
                || (lastPosition != lastFrame && elapsedMillis - lastPosition > TRACKING_GAP_MS))) {
            clearCycle();
        }
        lastFrame = elapsedMillis;

        float leftConfidence = sideConfidence(left);
        float rightConfidence = sideConfidence(right);
        if (exercise == Exercise.REVERSE_LUNGE) {
            return updateLunge(elapsedMillis, left, right, allowCounting,
                    Math.min(leftConfidence, rightConfidence) >= MIN_CONFIDENCE);
        }
        Position leftPosition = leftConfidence >= MIN_CONFIDENCE ? positionOf(left, trackedSide == 0) : Position.UNSUITABLE;
        Position rightPosition = rightConfidence >= MIN_CONFIDENCE ? positionOf(right, trackedSide == 1) : Position.UNSUITABLE;

        if (trackedSide == -1) {
            if (leftPosition != Position.UNSUITABLE
                    && (rightPosition == Position.UNSUITABLE || leftConfidence >= rightConfidence)) {
                trackedSide = 0;
            } else if (rightPosition != Position.UNSUITABLE) {
                trackedSide = 1;
            }
        }

        Position position = trackedSide == 0 ? leftPosition : rightPosition;
        boolean alternativeTurn = (trackedSide == 0 ? rightPosition : leftPosition) == Position.TURN;
        boolean tracking = Math.max(leftConfidence, rightConfidence) >= MIN_CONFIDENCE;
        if (trackedSide == -1 || position == Position.UNSUITABLE) {
            if (lastPosition >= 0 && elapsedMillis - lastPosition > TRACKING_GAP_MS) clearCycle();
            candidateSince = -1;
            plankLastFrame = -1;
            latest = new Update(count, tracking, false, false, Position.UNSUITABLE, alternativeTurn);
            return latest;
        }

        lastPosition = elapsedMillis;
        if (exercise == Exercise.PLANK) {
            if (allowCounting && plankLastFrame >= 0 && elapsedMillis - plankLastFrame <= CAMERA_FRAME_GAP_MS) {
                plankMillis = Math.min(MAX_COUNT * 1000L, plankMillis + elapsedMillis - plankLastFrame);
                count = (int) (plankMillis / 1000);
            }
            plankLastFrame = allowCounting ? elapsedMillis : -1;
            latest = new Update(count, true, true, true, position, alternativeTurn);
            return latest;
        }
        advance(position, elapsedMillis, trackedSide == 0 ? left : right, allowCounting);
        latest = new Update(count, true, phase != Phase.FIND_START,
                phase == Phase.FIND_TURN && position == Position.START, position, alternativeTurn);
        return latest;
    }

    private void advance(Position position, long now, Side side, boolean allowCounting) {
        if (!allowCounting && phase == Phase.RETURN_TO_START) phase = Phase.FIND_TURN;
        if (phase == Phase.FIND_TURN && position == Position.START) {
            lastAtStart = now;
            if (exercise == Exercise.CRUNCH) {
                // Settle to a lower rest pose gradually so a single noisy frame cannot shift it.
                double lowerRest = Math.min(0, (crunchLift(side) - crunchRestLift) / 4);
                crunchRestLift += Math.max(-0.35, lowerRest);
            }
        }
        Position expected = phase == Phase.FIND_TURN ? Position.TURN : Position.START;
        if ((!allowCounting && phase == Phase.FIND_TURN) || position != expected) {
            candidateSince = -1;
            return;
        }
        boolean calibratingCrunch = exercise == Exercise.CRUNCH && phase == Phase.FIND_START;
        if (calibratingCrunch) {
            double lift = crunchLift(side);
            if (candidateSince < 0 || Math.abs(crunchRestCandidate - lift) > CRUNCH_REST_TOLERANCE) {
                candidateSince = now;
                crunchRestCandidate = lift;
            } else {
                crunchRestCandidate = (crunchRestCandidate + lift) / 2;
            }
        } else if (candidateSince < 0) {
            candidateSince = now;
        }
        if (now - candidateSince < POSITION_HOLD_MS) return;

        if (phase == Phase.FIND_TURN) {
            phase = Phase.RETURN_TO_START;
        } else {
            if (calibratingCrunch) {
                crunchRestLift = crunchRestCandidate;
                crunchSupportAngle = crunchSupport(side);
            }
            if (exercise == Exercise.BRIDGE && phase == Phase.FIND_START) {
                bridgeBaseHip = side.ankle.y - side.hip.y;
                bridgeBaseShoulder = side.ankle.y - side.shoulder.y;
                bridgeBaseSpan = Math.abs(side.ankle.x - side.shoulder.x);
                bridgeBaseTorso = distance(side.hip, side.shoulder);
            }
            if (phase == Phase.RETURN_TO_START && candidateSince - lastAtStart >= MIN_REP_MS) {
                count = Math.min(MAX_COUNT, count + 1);
            }
            phase = Phase.FIND_TURN;
            lastAtStart = now;
        }
        candidateSince = -1;
    }

    private float sideConfidence(Side side) {
        if (side == null) return 0;
        float confidence = Math.min(Math.min(confidenceOf(side.shoulder), confidenceOf(side.hip)),
                Math.min(confidenceOf(side.knee), confidenceOf(side.ankle)));
        if (exercise == Exercise.PUSHUP || exercise == Exercise.KNEE_PUSHUP || exercise == Exercise.PLANK) {
            confidence = Math.min(confidence, Math.min(confidenceOf(side.elbow), confidenceOf(side.wrist)));
        }
        return confidence;
    }

    Side stillnessSide(Side left, Side right) {
        if (exercise == Exercise.REVERSE_LUNGE) {
            if (Math.min(sideConfidence(left), sideConfidence(right)) < MIN_CONFIDENCE) return null;
            return left;
        }
        Side current = trackedSide == 0 ? left : right;
        if (sideConfidence(current) >= MIN_CONFIDENCE) return current;
        float leftConfidence = sideConfidence(left);
        float rightConfidence = sideConfidence(right);
        if (Math.max(leftConfidence, rightConfidence) < MIN_CONFIDENCE) return null;
        return leftConfidence >= rightConfidence ? left : right;
    }

    private static float confidenceOf(Point point) {
        return point != null && Float.isFinite(point.x) && Float.isFinite(point.y)
                && Float.isFinite(point.confidence) ? point.confidence : 0;
    }

    private Position positionOf(Side side, boolean calibratedSide) {
        double torso = distance(side.shoulder, side.hip);
        double thigh = distance(side.hip, side.knee);
        double shin = distance(side.knee, side.ankle);
        if (torso <= 0 || thigh < torso * 0.20 || shin < torso * 0.20) return Position.UNSUITABLE;

        double knee = angle(side.hip, side.knee, side.ankle);
        double hip = angle(side.shoulder, side.hip, side.knee);
        switch (exercise) {
            case PUSHUP: return pushup(side, torso, knee);
            case KNEE_PUSHUP: return kneePushup(side, torso, knee, hip);
            case SQUAT: return squat(side, torso, thigh, shin, knee, hip);
            case CRUNCH: return crunch(side, torso, thigh, knee);
            case PLANK: return plank(side, torso, knee);
            case BRIDGE: return bridge(side, torso, knee, hip, calibratedSide);
            default: throw new AssertionError(exercise);
        }
    }

    private Position bridge(Side side, double torso, double knee, double hip, boolean calibratedSide) {
        double footSpan = Math.abs(side.ankle.x - side.shoulder.x);
        double shoulderHeight = side.ankle.y - side.shoulder.y;
        double hipHeight = side.ankle.y - side.hip.y;
        double kneesAboveFeet = side.ankle.y - side.knee.y;
        if (footSpan < torso * 1.4 || Math.abs(shoulderHeight) > torso * 0.50
                || kneesAboveFeet < torso * 0.32 || knee < 48 || knee > 145
                || (side.hip.x - side.shoulder.x) * (side.knee.x - side.hip.x) <= 0) {
            return Position.UNSUITABLE;
        }
        if (!calibratedSide || bridgeBaseTorso <= 0) {
            return hip <= 150 && hipHeight - shoulderHeight <= torso * 0.15 ? Position.START : Position.MIDDLE;
        }
        if (Math.abs(shoulderHeight - bridgeBaseShoulder) > bridgeBaseTorso * 0.24
                || Math.abs(footSpan - bridgeBaseSpan) > bridgeBaseTorso * 0.30) return Position.UNSUITABLE;
        double lift = hipHeight - bridgeBaseHip;
        if (hip <= 153 && lift <= bridgeBaseTorso * 0.12) return Position.START;
        if (hip >= 160 && lift >= bridgeBaseTorso * 0.26) return Position.TURN;
        return Position.MIDDLE;
    }

    private Update updateLunge(long now, Side left, Side right, boolean allowCounting, boolean tracking) {
        if (!tracking) {
            candidateSince = -1;
            if (lastPosition >= 0 && now - lastPosition > TRACKING_GAP_MS) clearCycle();
            return latest = lungeUpdate(false, Position.UNSUITABLE);
        }
        double pelvisY = (left.hip.y + right.hip.y) / 2.0;
        double shouldersY = (left.shoulder.y + right.shoulder.y) / 2.0;
        double torso = (distance(left.shoulder, left.hip) + distance(right.shoulder, right.hip)) / 2;
        double leftKnee = angle(left.hip, left.knee, left.ankle);
        double rightKnee = angle(right.hip, right.knee, right.ankle);
        double feetGap = Math.abs(left.ankle.x - right.ankle.x);
        if (torso <= 0 || pelvisY - shouldersY < torso * 0.64
                || Math.abs(left.ankle.y - right.ankle.y) > torso * 0.55
                || Math.min(left.ankle.y, right.ankle.y) - pelvisY < torso * 0.58) {
            candidateSince = -1;
            if (lastPosition >= 0 && now - lastPosition > TRACKING_GAP_MS) clearCycle();
            return latest = lungeUpdate(true, Position.UNSUITABLE);
        }
        lastPosition = now;
        if (!allowCounting && phase == Phase.RETURN_TO_START) {
            phase = Phase.FIND_TURN;
            candidateSince = -1;
        }
        boolean standing = feetGap < torso * 0.50 && leftKnee >= 153 && rightKnee >= 153;
        if (standing && phase == Phase.FIND_TURN) {
            lungeStand(left, right, pelvisY, torso, now);
            candidateSince = -1;
            return latest = lungeUpdate(true, Position.START);
        }
        double leftTravel = Math.abs(left.ankle.x - lungeLeftFoot);
        double rightTravel = Math.abs(right.ankle.x - lungeRightFoot);
        boolean returnToFeet = Math.max(leftTravel, rightTravel) < lungeTorso * 0.48;
        int rear = outlinedLungeSide(leftTravel, rightTravel);
        boolean lowered = lungeTorso > 0 && rear != 0 && feetGap >= lungeTorso * 0.95
                && pelvisY - lungeBaseHip >= lungeTorso * 0.15
                && leftKnee >= 64 && leftKnee <= 133 && rightKnee >= 64 && rightKnee <= 133;
        Position position = standing ? Position.START : lowered ? Position.TURN : Position.MIDDLE;

        boolean accepting = switch (phase) {
            case FIND_START -> standing;
            case FIND_TURN -> allowCounting && lowered;
            case RETURN_TO_START -> allowCounting && standing && returnToFeet;
        };
        if (!accepting) {
            candidateSince = -1;
            return latest = lungeUpdate(true, position);
        }
        if (candidateSince < 0 || (phase == Phase.FIND_TURN && candidateRear != rear)) {
            candidateSince = now;
            candidateRear = rear;
        }
        if (now - candidateSince >= POSITION_HOLD_MS) {
            if (phase == Phase.FIND_TURN) {
                phase = Phase.RETURN_TO_START;
                lungeRear = rear;
            } else {
                if (phase == Phase.RETURN_TO_START && candidateSince - lastAtStart >= MIN_REP_MS && count < MAX_COUNT) {
                    if (lungeRear == 1) leftCount++;
                    else rightCount++;
                    count = leftCount + rightCount;
                }
                phase = Phase.FIND_TURN;
                lungeStand(left, right, pelvisY, torso, now);
            }
            candidateSince = -1;
        }
        return latest = lungeUpdate(true, position);
    }

    private int outlinedLungeSide(double leftTravel, double rightTravel) {
        if (leftTravel >= lungeTorso * 0.70 && rightTravel <= lungeTorso * 0.32) return 1;
        if (rightTravel >= lungeTorso * 0.70 && leftTravel <= lungeTorso * 0.32) return 2;
        return 0;
    }

    private void lungeStand(Side left, Side right, double pelvisY, double torso, long now) {
        lungeLeftFoot = left.ankle.x;
        lungeRightFoot = right.ankle.x;
        lungeBaseHip = pelvisY;
        lungeTorso = torso;
        lastAtStart = now;
    }

    private Update lungeUpdate(boolean tracking, Position position) {
        boolean ready = position != Position.UNSUITABLE && phase != Phase.FIND_START;
        return new Update(count, tracking, ready, ready && phase == Phase.FIND_TURN && position == Position.START,
                position, false, leftCount, rightCount);
    }

    private static Position plank(Side s, double torso, double knee) {
        double span = Math.abs(s.ankle.x - s.shoulder.x);
        double elbow = angle(s.shoulder, s.elbow, s.wrist);
        if (span < torso * 1.45 || Math.abs(s.ankle.y - s.shoulder.y) > span * 0.40
                || angle(s.shoulder, s.hip, s.ankle) < 150 || knee < 148
                || s.elbow.y - s.shoulder.y < torso * 0.16 || Math.abs(s.elbow.x - s.shoulder.x) > torso * 0.52
                || Math.abs(s.wrist.x - s.elbow.x) < torso * 0.13 || elbow < 48 || elbow > 125
                || Math.abs(s.wrist.y - s.elbow.y) > torso * 0.30) {
            return Position.UNSUITABLE;
        }
        return Position.START;
    }

    private static Position pushup(Side s, double torso, double knee) {
        if (Math.abs(s.shoulder.x - s.ankle.x) < torso * 1.25
                || Math.abs(s.shoulder.y - s.ankle.y) > Math.abs(s.shoulder.x - s.ankle.x) * 0.70
                || angle(s.shoulder, s.hip, s.ankle) < 140 || knee < 145) {
            return Position.UNSUITABLE;
        }
        return pushupElbow(s, torso);
    }

    private static Position kneePushup(Side s, double torso, double knee, double hip) {
        double span = Math.abs(s.shoulder.x - s.knee.x);
        double contactHeight = s.wrist.y - s.knee.y;
        if (knee < 55 || knee > 125 || hip < 133 || span < torso * 1.20
                || Math.abs(s.shoulder.y - s.knee.y) > span * 0.65
                || contactHeight < -torso * 0.35 || contactHeight > torso * 0.86) {
            return Position.UNSUITABLE;
        }
        return pushupElbow(s, torso);
    }

    private static Position pushupElbow(Side s, double torso) {
        if (s.wrist.y - s.shoulder.y < -torso * 0.08
                || distance(s.shoulder, s.elbow) < torso * 0.12
                || distance(s.wrist, s.elbow) < torso * 0.12) {
            return Position.UNSUITABLE;
        }
        double elbow = angle(s.shoulder, s.elbow, s.wrist);
        if (elbow >= 155) return Position.START;
        if (elbow >= 145) return Position.NEAR_START;
        if (elbow <= 100) return Position.TURN;
        return Position.MIDDLE;
    }

    private static Position squat(Side s, double torso, double thigh, double shin, double knee, double hip) {
        if (s.hip.y - s.shoulder.y < torso * 0.24 || s.ankle.y - s.knee.y < shin * 0.36) {
            return Position.UNSUITABLE;
        }
        if (knee >= 155 && hip >= 150 && s.hip.y - s.shoulder.y >= torso * 0.60) return Position.START;
        if (knee <= 112 && hip <= 125 && s.hip.y >= s.knee.y - thigh * 0.37) return Position.TURN;
        return Position.MIDDLE;
    }

    private Position crunch(Side s, double torso, double thigh, double knee) {
        double shoulderX = s.shoulder.x - s.hip.x;
        double kneeX = s.knee.x - s.hip.x;
        if (shoulderX * kneeX >= 0 || s.hip.y - s.knee.y < thigh * 0.12
                || Math.abs(s.hip.y - s.ankle.y) > torso * 0.82 || knee < 48 || knee > 146) {
            return Position.UNSUITABLE;
        }
        double lift = crunchLift(s);
        if (Double.isNaN(crunchRestLift)) return lift <= MAX_CRUNCH_REST_ANGLE ? Position.START : Position.MIDDLE;
        if (Math.abs(crunchSupport(s) - crunchSupportAngle) > MAX_CRUNCH_SUPPORT_SHIFT) {
            return Position.UNSUITABLE;
        }
        if (lift <= crunchRestLift + CRUNCH_RETURN_ANGLE) return Position.START;
        if (lift >= crunchRestLift + CRUNCH_LIFT_ANGLE) return Position.TURN;
        return Position.MIDDLE;
    }

    private static double crunchLift(Side s) {
        return Math.toDegrees(Math.atan2(s.hip.y - s.shoulder.y, Math.abs(s.shoulder.x - s.hip.x)));
    }

    private static double crunchSupport(Side s) {
        return Math.toDegrees(Math.atan2(s.ankle.y - s.hip.y, Math.abs(s.ankle.x - s.hip.x)));
    }

    private static double distance(Point first, Point second) {
        return Math.hypot((double) first.x - second.x, (double) first.y - second.y);
    }

    private static double angle(Point first, Point center, Point third) {
        double ax = (double) first.x - center.x;
        double ay = (double) first.y - center.y;
        double bx = (double) third.x - center.x;
        double by = (double) third.y - center.y;
        double dot = ax * bx + ay * by;
        double cross = ax * by - ay * bx;
        return Math.toDegrees(Math.atan2(Math.abs(cross), dot));
    }
}
