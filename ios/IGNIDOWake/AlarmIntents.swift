import Foundation
import AppIntents

struct WakePendingAlarmRequest: Codable, Hashable {
    let alarmID: String
    let systemAlarmID: String?
    let allowStoppedSource: Bool?
    let createdAt: Date
}

private enum WakeIntentBridge {
    static let legacyPendingAlarmQueueKey = "ignido.intent.pendingAlarmQueue"
    static let oldRequestKey = "ignido.intent.pendingAlarmRequests.v2"
    static let requestKey = "ignido.intent.pendingAlarmRequests.v3"
    static let pendingTimerKey = "ignido.intent.pendingTimer"
    static let pendingTimerQueueKey = "ignido.intent.pendingTimerQueue"
    static let streakKey = "ignido.streak.dates.v2"

    static func clearLegacyAlarmRequests() {
        let d = UserDefaults.standard
        d.removeObject(forKey: legacyPendingAlarmQueueKey)
        d.removeObject(forKey: oldRequestKey)
    }

    static func enqueueAlarm(_ alarmID: String, systemAlarmID: String? = nil, allowStoppedSource: Bool = false) {
        guard !alarmID.isEmpty else { return }
        clearLegacyAlarmRequests()
        var q = alarmRequests().filter { Date().timeIntervalSince($0.createdAt) <= 120 }
        q.removeAll { $0.alarmID == alarmID }
        q.append(.init(alarmID: alarmID, systemAlarmID: systemAlarmID ?? alarmID, allowStoppedSource: allowStoppedSource, createdAt: Date()))
        save(q)
    }

    static func dequeueAlarm() -> WakePendingAlarmRequest? {
        clearLegacyAlarmRequests()
        var q = alarmRequests().filter { Date().timeIntervalSince($0.createdAt) <= 120 }
        guard !q.isEmpty else { save([]); return nil }
        let x = q.removeFirst(); save(q); return x
    }

    static func clearExpiredAlarmRequests() {
        clearLegacyAlarmRequests()
        save(alarmRequests().filter { Date().timeIntervalSince($0.createdAt) <= 120 })
    }

    static func wallClockIsNear(hour: Int, minute: Int, weekdaysMask: Int, now: Date = Date(), maxLate: TimeInterval = 1800) -> Bool {
        let c = Calendar.current
        for dayOffset in [0, -1] {
            guard let day = c.date(byAdding: .day, value: dayOffset, to: now),
                  let fire = c.date(bySettingHour: hour, minute: minute, second: 0, of: day) else { continue }
            let delta = now.timeIntervalSince(fire)
            guard delta >= -60 && delta <= maxLate else { continue }
            if weekdaysMask == 0 { return true }
            let sw = c.component(.weekday, from: fire)
            let userDay = sw == 1 ? 7 : sw - 1
            let bit = 1 << (userDay - 1)
            if weekdaysMask & bit != 0 { return true }
        }
        return false
    }

    private static func alarmRequests() -> [WakePendingAlarmRequest] {
        guard let data = UserDefaults.standard.data(forKey: requestKey),
              let q = try? JSONDecoder().decode([WakePendingAlarmRequest].self, from: data) else { return [] }
        return q
    }
    private static func save(_ q: [WakePendingAlarmRequest]) {
        if q.isEmpty { UserDefaults.standard.removeObject(forKey: requestKey) }
        else if let data = try? JSONEncoder().encode(q) { UserDefaults.standard.set(data, forKey: requestKey) }
    }

    static func enqueueTimer(_ timerID: String) {
        guard !timerID.isEmpty else { UserDefaults.standard.set(true, forKey: pendingTimerKey); return }
        let d = UserDefaults.standard
        var q = d.stringArray(forKey: pendingTimerQueueKey) ?? []
        if !q.contains(timerID) { q.append(timerID) }
        d.set(q, forKey: pendingTimerQueueKey)
    }
    static func dequeueTimer() -> String? {
        let d = UserDefaults.standard
        var q = d.stringArray(forKey: pendingTimerQueueKey) ?? []
        guard !q.isEmpty else { return nil }
        let x = q.removeFirst(); d.set(q, forKey: pendingTimerQueueKey); return x
    }
    static func markWakeCompleted() {
        let d = UserDefaults.standard
        var dates: [Date] = []
        if let data = d.data(forKey: streakKey), let x = try? JSONDecoder().decode([Date].self, from: data) { dates = x }
        let c = Calendar.current, today = c.startOfDay(for: Date())
        if !dates.contains(where: { c.isDate($0, inSameDayAs: today) }) {
            dates.append(today)
            if let data = try? JSONEncoder().encode(dates) { d.set(data, forKey: streakKey) }
        }
    }
}

public struct OpenAlarmIntent: LiveActivityIntent {
    public static let title: LocalizedStringResource = "IGNIDO Wakeを開く"
    public static let description = IntentDescription("アラームの解除画面を開きます")
    public static let openAppWhenRun = true

    @Parameter(title: "alarmID") public var alarmID: String
    @Parameter(title: "hour") public var hour: Int
    @Parameter(title: "minute") public var minute: Int
    @Parameter(title: "weekdaysMask") public var weekdaysMask: Int
    @Parameter(title: "systemAlarmID") public var systemAlarmID: String

    public init(alarmID: String, hour: Int, minute: Int, weekdaysMask: Int, systemAlarmID: String? = nil) {
        self.alarmID = alarmID; self.hour = hour; self.minute = minute; self.weekdaysMask = weekdaysMask
        self.systemAlarmID = systemAlarmID ?? alarmID
    }
    public init() { alarmID = ""; hour = 0; minute = 0; weekdaysMask = 0; systemAlarmID = "" }

    public func perform() async throws -> some IntentResult {
        guard WakeIntentBridge.wallClockIsNear(hour: hour, minute: minute, weekdaysMask: weekdaysMask) else { return .result() }
        WakeIntentBridge.enqueueAlarm(alarmID, systemAlarmID: systemAlarmID, allowStoppedSource: false)
        return .result()
    }
}

public struct StopWakeIntent: LiveActivityIntent {
    public static let title: LocalizedStringResource = "IGNIDO Wakeで解除"
    public static let description = IntentDescription("システム音を止めてもIGNIDO Wakeの解除画面を開きます")
    public static let openAppWhenRun = true
    @Parameter(title: "alarmID") public var alarmID: String
    @Parameter(title: "hour") public var hour: Int
    @Parameter(title: "minute") public var minute: Int
    @Parameter(title: "weekdaysMask") public var weekdaysMask: Int
    @Parameter(title: "systemAlarmID") public var systemAlarmID: String
    public init(alarmID: String, hour: Int, minute: Int, weekdaysMask: Int, systemAlarmID: String? = nil) {
        self.alarmID=alarmID; self.hour=hour; self.minute=minute; self.weekdaysMask=weekdaysMask; self.systemAlarmID=systemAlarmID ?? alarmID
    }
    public init() { alarmID=""; hour=0; minute=0; weekdaysMask=0; systemAlarmID="" }
    public func perform() async throws -> some IntentResult {
        guard WakeIntentBridge.wallClockIsNear(hour: hour, minute: minute, weekdaysMask: weekdaysMask) else { return .result() }
        WakeIntentBridge.enqueueAlarm(alarmID, systemAlarmID: systemAlarmID, allowStoppedSource: true)
        return .result()
    }
}

public struct OpenTimerIntent: LiveActivityIntent {
    public static let title: LocalizedStringResource = "IGNIDO Wakeを開く"
    public static let description = IntentDescription("タイマー終了画面を開きます")
    public static let openAppWhenRun = true
    @Parameter(title: "timerID") public var timerID: String
    public init(timerID: String = "") { self.timerID = timerID }
    public init() { timerID = "" }
    public func perform() async throws -> some IntentResult { WakeIntentBridge.enqueueTimer(timerID); return .result() }
}

enum WakeIntentState {
    static func consumeAlarmRequest() -> WakePendingAlarmRequest? { WakeIntentBridge.dequeueAlarm() }
    static func clearExpiredAlarmRequests() { WakeIntentBridge.clearExpiredAlarmRequests() }
    static func consumeTimerID() -> UUID? { guard let raw = WakeIntentBridge.dequeueTimer() else { return nil }; return UUID(uuidString: raw) }
    static func consumeTimer() -> Bool {
        let d = UserDefaults.standard, pending = d.bool(forKey: WakeIntentBridge.pendingTimerKey)
        if pending { d.removeObject(forKey: WakeIntentBridge.pendingTimerKey) }
        return pending
    }
}


@MainActor
enum WakeShortcutRoute {
    static let changed = Notification.Name("ignido.Wake.shortcut")
    static var pending: String?
    static func open(_ destination:String) {
        pending = destination
        NotificationCenter.default.post(name:changed,object:nil)
    }
}

struct AddWakeShortcut: AppIntent {
    static let title: LocalizedStringResource = "アラームを追加"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        WakeShortcutRoute.open("add")
        return .result()
    }
}

struct TomorrowWakeShortcut: AppIntent {
    static let title: LocalizedStringResource = "明日のアラームを確認"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        WakeShortcutRoute.open("tomorrow")
        return .result()
    }
}

struct ShowWakeTimerShortcut: AppIntent {
    static let title: LocalizedStringResource = "タイマーを開く"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        WakeShortcutRoute.open("timer")
        return .result()
    }
}

struct ShowWakeHistoryShortcut: AppIntent {
    static let title: LocalizedStringResource = "起床記録を開く"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        WakeShortcutRoute.open("records")
        return .result()
    }
}

struct WakeCommands: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent:AddWakeShortcut(),phrases:["\(.applicationName)でアラームを追加"],shortTitle:"アラームを追加",systemImageName:"alarm")
        AppShortcut(intent:TomorrowWakeShortcut(),phrases:["\(.applicationName)で明日のアラームを確認"],shortTitle:"明日のアラームを確認",systemImageName:"calendar")
        AppShortcut(intent:ShowWakeTimerShortcut(),phrases:["\(.applicationName)でタイマーを開く"],shortTitle:"タイマーを開く",systemImageName:"timer")
        AppShortcut(intent:ShowWakeHistoryShortcut(),phrases:["\(.applicationName)で起床記録を開く"],shortTitle:"起床記録を開く",systemImageName:"flame")
    }
}
