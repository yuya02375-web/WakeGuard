import Foundation

@main
enum ParityChecks {
    static func main() {
        for exercise in PoseExercise.allCases {
            var counter = PoseCycle(exercise: exercise)
            let up = exercise.neutral + 4
            let down = exercise.effort - 4
            var time = 0.0
            func feed(_ metric: Double?, frames: Int = 4) {
                for _ in 0..<frames {
                    time += 0.1
                    counter.sample(metric, at: time)
                }
            }
            feed(down)
            feed(up)
            precondition(counter.count == 0, "Starts in a known position")
            feed(down)
            feed(up)
            precondition(counter.count == 1, "Full cycle counts once")
            feed(up, frames: 10)
            feed(down)
            feed(nil, frames: 12)
            feed(up)
            precondition(counter.count == 1, "Occluded motion does not count")
            feed(down)
            feed(up)
            precondition(counter.count == 2, "Counting recovers after finding the start position")
        }

        let shared = IgnidoStreakShare.makeSnapshot(wake: ["2026-11-24", "2026-11-25", "2026-11-27"],
                                               training: ["2026-11-25", "2026-11-26"], today: "2026-11-28")
        precondition(shared.current == 4 && shared.best == 4 && shared.level == 5)
        precondition(shared.wake == 3 && shared.training == 2)
        precondition(shared.currentStart == "2026-11-24" && shared.currentEnd == "2026-11-27")
        let expired = IgnidoStreakShare.makeSnapshot(wake: ["2026-03-28", "2026-03-29", "2026-03-30"],
                                                    training: ["2026-04-02"], today: "2026-04-04")
        precondition(expired.current == 0 && expired.best == 3)
        let leap = IgnidoStreakShare.makeSnapshot(wake: ["2024-02-28"], training: ["2024-02-29", "2024-03-01"],
                                                 today: "2024-03-01")
        precondition(leap.current == 3 && leap.best == 3)
        print("Pose cycles and shared dates passed.")
    }
}
