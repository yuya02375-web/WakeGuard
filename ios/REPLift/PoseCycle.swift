import Foundation

enum PoseExercise: String, CaseIterable {
    case pushup, kneePushup, closePushup, squat, dumbbellSquat, crunch, bridge

    var title: String {
        switch self {
        case .pushup: "腕立て伏せ"
        case .kneePushup: "膝つき腕立て伏せ"
        case .closePushup: "ナロー腕立て伏せ"
        case .squat: "スクワット"
        case .dumbbellSquat: "ゴブレットスクワット"
        case .crunch: "クランチ"
        case .bridge: "ヒップリフト"
        }
    }

    // Each metric increases on the way back to the starting position.
    var neutral: Double {
        switch self {
        case .squat, .dumbbellSquat, .pushup, .kneePushup, .closePushup: 150
        case .crunch: -12
        case .bridge: -132
        }
    }
    var effort: Double {
        switch self {
        case .squat, .dumbbellSquat: 112
        case .pushup, .kneePushup, .closePushup: 106
        case .crunch: -27
        case .bridge: -159
        }
    }
}

struct PoseCycle {
    let exercise: PoseExercise
    private(set) var count = 0
    private var frames = 0
    private var phase = Phase.findStart
    private var effortAt: TimeInterval = 0
    private var lastValid: TimeInterval?

    private enum Phase { case findStart, lower, returnToStart }

    init(exercise: PoseExercise) { self.exercise = exercise }

    mutating func sample(_ metric: Double?, at time: TimeInterval) {
        if let lastValid, time - lastValid > 0.7 { invalidate() }
        guard let metric else { frames = 0; return }
        lastValid = time
        if phase == .returnToStart, time - effortAt > 12 { invalidate() }
        let reached = phase == .lower ? metric <= exercise.effort : metric >= exercise.neutral
        frames = reached ? frames + 1 : 0
        guard frames >= 3 else { return }
        frames = 0
        switch phase {
        case .findStart: phase = .lower
        case .lower: effortAt = time; phase = .returnToStart
        case .returnToStart:
            guard time - effortAt >= 0.18 else { return }
            count = min(9_999, count + 1)
            phase = .lower
        }
    }

    var instruction: String {
        switch phase {
        case .findStart:
            switch exercise {
            case .pushup, .kneePushup, .closePushup: return "腕を伸ばした姿勢で少し静止"
            case .squat, .dumbbellSquat: return "立った状態で少し静止"
            case .crunch: return "肩を床に戻した姿勢で少し静止"
            case .bridge: return "腰を下ろして少し静止"
            }
        case .lower:
            switch exercise {
            case .pushup, .kneePushup, .closePushup: return "肘を曲げて体を下ろす"
            case .squat, .dumbbellSquat: return "ゆっくりしゃがむ"
            case .crunch: return "肩を床から浮かせる"
            case .bridge: return "腰を上げる"
            }
        case .returnToStart: return "開始姿勢に戻ると1回です"
        }
    }

    mutating func correct(_ amount: Int) {
        count = min(9999,max(0,count + amount))
        invalidate()
    }

    mutating func invalidate() {
        frames = 0
        phase = .findStart
        lastValid = nil
    }
}
