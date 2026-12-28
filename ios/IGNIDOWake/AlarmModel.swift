import Foundation

enum AlarmMission: String, Codable, CaseIterable, Identifiable {
    case none, steps, math, taps, code, shake, memory, sentence, hold, swipe, order, reverse, random
    var id: String { rawValue }
    var title: String {
        switch self {
        case .none: return AppText.localized("なし")
        case .steps: return AppText.localized("歩数")
        case .math: return AppText.localized("計算")
        case .taps: return AppText.localized("連打")
        case .code: return AppText.localized("コード入力")
        case .shake: return AppText.localized("シェイク")
        case .memory: return AppText.localized("記憶")
        case .sentence: return AppText.localized("文章入力")
        case .hold: return AppText.localized("長押し")
        case .swipe: return AppText.localized("スワイプ")
        case .order: return AppText.localized("順番タップ")
        case .reverse: return AppText.localized("逆順入力")
        case .random: return AppText.localized("ランダム")
        }
    }
    var defaultTarget: Int {
        switch self {
        case .none: return 0
        case .steps: return 20
        case .math: return 3
        case .taps: return 30
        case .code: return 1
        case .shake: return 20
        case .memory: return 1
        case .sentence: return 1
        case .hold: return 5
        case .swipe: return 5
        case .order: return 1
        case .reverse: return 1
        case .random: return 1
        }
    }
    static var randomCandidates: [AlarmMission] {
        allCases.filter { $0 != .none && $0 != .random }
    }
}

enum VibrationMode: String, Codable, CaseIterable, Identifiable {
    case off, irregular, strong
    var id: String { rawValue }
    var title: String {
        switch self {
        case .off: return AppText.localized("オフ")
        case .irregular: return AppText.localized("不規則")
        case .strong: return AppText.localized("強い連続パルス")
        }
    }
}

struct WakeAlarm: Identifiable, Codable, Hashable {
    var id: UUID
    var hour: Int
    var minute: Int
    var label: String
    var enabled: Bool
    var weekdays: Set<Int>
    var mission: AlarmMission
    var missionTarget: Int
    var unlockCode: String
    var unlockSentence: String
    var soundName: String
    var mediaFileName: String?
    var volume: Double
    var vibration: VibrationMode
    var preAlertMinutes: Int
    var snoozeMinutes: Int
    var ringDurationSec: Int
    var fullStopDurationSec: Int
    var fixedDate: Date?
    var createdAt: Date

    init(
        id: UUID = UUID(), hour: Int, minute: Int, label: String = "",
        enabled: Bool = true, weekdays: Set<Int> = [], mission: AlarmMission = .none,
        missionTarget: Int? = nil, unlockCode: String = "1234",
        unlockSentence: String = AppText.localized("起きました"), soundName: String = "default",
        mediaFileName: String? = nil, volume: Double = 1.0,
        vibration: VibrationMode = .strong, preAlertMinutes: Int = 30,
        snoozeMinutes: Int = 5, ringDurationSec: Int = 0, fullStopDurationSec: Int = 0, fixedDate: Date? = nil, createdAt: Date = Date()
    ) {
        self.id = id
        self.hour = hour
        self.minute = minute
        self.label = label
        self.enabled = enabled
        self.weekdays = weekdays
        self.mission = mission
        self.missionTarget = missionTarget ?? mission.defaultTarget
        self.unlockCode = unlockCode
        self.unlockSentence = unlockSentence
        self.soundName = soundName
        self.mediaFileName = mediaFileName
        self.volume = volume
        self.vibration = vibration
        self.preAlertMinutes = preAlertMinutes
        self.snoozeMinutes = max(1, min(60, snoozeMinutes))
        self.ringDurationSec = max(0, min(86400, ringDurationSec))
        self.fullStopDurationSec = max(0, min(86400, fullStopDurationSec))
        self.fixedDate = fixedDate
        self.createdAt = createdAt
    }

    enum CodingKeys: String, CodingKey {
        case id, hour, minute, label, enabled, weekdays, mission, missionTarget, unlockCode,
             unlockSentence, soundName, mediaFileName, volume, vibration, preAlertMinutes,
             snoozeMinutes, ringDurationSec, fullStopDurationSec, fixedDate, createdAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(UUID.self, forKey: .id) ?? UUID()
        hour = try c.decodeIfPresent(Int.self, forKey: .hour) ?? 7
        minute = try c.decodeIfPresent(Int.self, forKey: .minute) ?? 0
        label = try c.decodeIfPresent(String.self, forKey: .label) ?? ""
        enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? true
        weekdays = try c.decodeIfPresent(Set<Int>.self, forKey: .weekdays) ?? []
        mission = try c.decodeIfPresent(AlarmMission.self, forKey: .mission) ?? .none
        missionTarget = try c.decodeIfPresent(Int.self, forKey: .missionTarget) ?? mission.defaultTarget
        unlockCode = try c.decodeIfPresent(String.self, forKey: .unlockCode) ?? "1234"
        unlockSentence = try c.decodeIfPresent(String.self, forKey: .unlockSentence) ?? AppText.localized("起きました")
        soundName = try c.decodeIfPresent(String.self, forKey: .soundName) ?? "default"
        mediaFileName = try c.decodeIfPresent(String.self, forKey: .mediaFileName)
        volume = try c.decodeIfPresent(Double.self, forKey: .volume) ?? 1.0
        vibration = try c.decodeIfPresent(VibrationMode.self, forKey: .vibration) ?? .strong
        preAlertMinutes = try c.decodeIfPresent(Int.self, forKey: .preAlertMinutes) ?? 30
        snoozeMinutes = max(1, min(60, try c.decodeIfPresent(Int.self, forKey: .snoozeMinutes) ?? 5))
        ringDurationSec = max(0, min(86400, try c.decodeIfPresent(Int.self, forKey: .ringDurationSec) ?? 0))
        fullStopDurationSec = max(0, min(86400, try c.decodeIfPresent(Int.self, forKey: .fullStopDurationSec) ?? 0))
        fixedDate = try c.decodeIfPresent(Date.self, forKey: .fixedDate)
        createdAt = try c.decodeIfPresent(Date.self, forKey: .createdAt) ?? Date()
    }

    var displayLabel: String {
        let t = label.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty || ["アラーム","Alarm","알람"].contains(t) { return AppText.localized("アラーム") }
        if ["起床","Wake Up","기상"].contains(t) { return AppText.localized("起床") }
        return t
    }

    var localizedUnlockSentence: String {
        let t = unlockSentence.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty || ["起きました","I'm awake","일어났습니다"].contains(t) { return AppText.localized("起きました") }
        return t
    }

    var timeText: String { String(format: "%02d:%02d", hour, minute) }

    var repeatText: String {
        guard !weekdays.isEmpty else { return AppText.localized("1回") }
        let names = [1:"月", 2:"火", 3:"水", 4:"木", 5:"金", 6:"土", 7:"日"]
        return weekdays.sorted().compactMap { names[$0].map(AppText.localized) }.joined(separator: " ")
    }

    func nextFireDate(after now: Date = Date()) -> Date? {
        if weekdays.isEmpty, let fixedDate { return fixedDate > now ? fixedDate : nil }
        let cal = Calendar.autoupdatingCurrent
        if weekdays.isEmpty {
            let start = cal.startOfDay(for: now)
            if let today = cal.date(bySettingHour: hour, minute: minute, second: 0, of: start), today > now { return today }
            guard let tomorrow = cal.date(byAdding: .day, value: 1, to: start) else { return nil }
            return cal.date(bySettingHour: hour, minute: minute, second: 0, of: tomorrow)
        }
        let start = cal.startOfDay(for: now)
        for offset in 0...7 {
            guard let day = cal.date(byAdding: .day, value: offset, to: start) else { continue }
            let appleWeekday = cal.component(.weekday, from: day)
            let userDay = ((appleWeekday + 5) % 7) + 1
            guard weekdays.contains(userDay), let candidate = cal.date(bySettingHour: hour, minute: minute, second: 0, of: day), candidate > now else { continue }
            return candidate
        }
        return nil
    }

    func remainingText(at now: Date = Date()) -> String? {
        guard let next = nextFireDate(after: now) else { return nil }
        let minutes = max(1, Int(ceil(next.timeIntervalSince(now) / 60)))
        let h = minutes / 60, m = minutes % 60
        if h == 0 { return AppText.format("あと %d分", m) }
        if m == 0 { return AppText.format("あと %d時間", h) }
        return AppText.format("あと %d時間%d分", h, m)
    }
}

struct WorldClockItem: Identifiable, Codable, Hashable {
    var id = UUID()
    var timeZoneIdentifier: String
    var displayName: String
    init(timeZoneIdentifier: String, displayName: String? = nil) {
        self.timeZoneIdentifier = timeZoneIdentifier
        self.displayName = displayName ?? timeZoneIdentifier.split(separator: "/").last.map(String.init)?.replacingOccurrences(of: "_", with: " ") ?? timeZoneIdentifier
    }
}

struct StopwatchLap: Identifiable, Codable, Hashable {
    var id = UUID()
    var index: Int
    var lap: TimeInterval
    var total: TimeInterval
    var capturedAt: Date? = nil
}
