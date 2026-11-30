package jp.replift.training;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Maps active run time to the current step, independent of wall time or timer callbacks. */
final class RunIntervals {
    static final int MAX_STEPS = 12;
    static final int MAX_ROUNDS = 20;

    record Step(String type, int seconds) {
        Step {
            if (!("run".equals(type) || "walk".equals(type)) || seconds < 5 || seconds > 3600) {
                throw new IllegalArgumentException("Invalid run interval");
            }
        }
    }

    record Status(int index, int total, String type, String nextType, int remainingSeconds, boolean complete) { }

    private final List<Step> steps;
    private final int rounds;
    private final int roundSeconds;

    RunIntervals(List<Step> steps, int rounds) {
        if (steps.isEmpty() || steps.size() > MAX_STEPS || rounds < 1 || rounds > MAX_ROUNDS) {
            throw new IllegalArgumentException("Invalid run interval plan");
        }
        this.steps = Collections.unmodifiableList(new ArrayList<>(steps));
        this.rounds = rounds;
        this.roundSeconds = steps.stream().mapToInt(Step::seconds).sum();
    }

    List<Step> steps() { return steps; }
    int rounds() { return rounds; }

    Status at(long elapsedSeconds) {
        int total = steps.size() * rounds;
        long elapsed = Math.max(0, elapsedSeconds);
        if (elapsed >= (long) roundSeconds * rounds) {
            return new Status(total, total, null, null, 0, true);
        }
        int round = (int) (elapsed / roundSeconds);
        int elapsedInRound = (int) (elapsed % roundSeconds);
        for (int stepIndex = 0; stepIndex < steps.size(); stepIndex++) {
            Step step = steps.get(stepIndex);
            if (elapsedInRound < step.seconds()) {
                int index = round * steps.size() + stepIndex + 1;
                String nextType = index < total ? steps.get((stepIndex + 1) % steps.size()).type() : null;
                return new Status(index, total, step.type(), nextType, step.seconds() - elapsedInRound, false);
            }
            elapsedInRound -= step.seconds();
        }
        throw new IllegalStateException("Active run time is outside the interval plan");
    }
}
