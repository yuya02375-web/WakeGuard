import Foundation
import SwiftUI
import AlarmKit
import UserNotifications
import AppIntents

private struct IgnidoEscapeGuardRecord: Codable, Hashable {
    let alarmID: UUID
    let guardID: UUID
    let expiresAt: Date
}

@MainActor
final class AlarmStore: ObservableObject {
    @Published private(set) var alarms: [WakeAlarm] = []
    @Published var authorizationState: AlarmManager.AuthorizationState = AlarmManager.shared.authorizationState
    @Published var lastError: String?
    @Published private(set) var systemAlarmStates: [UUID: Alarm.State] = [:]

    private let storageKey = "ignido.ios.alarms.v1"
    private let center = UNUserNotificationCenter.current()
    private let testAlarmID = UUID(uuidString: "42DE9142-42A1-4E31-9A12-190200000021")!
    private let v193MigrationKey = "ignido.alarm.coreMigration.193"
    private let testExpiryKey = "ignido.alarm.testExpiresAt.v194"
    private let escapeGuardKey = "ignido.alarm.escapeGuards.v196"
    private var testGeneration = 0

    init() { load() }

    func bootstrap() async {
        authorizationState = AlarmManager.shared.authorizationState
        WakeIntentState.clearExpiredAlarmRequests()
        purgeLegacyEscapeGuards()
        Task { [weak self] in
            guard let self else { return }
            for await state in AlarmManager.shared.authorizationUpdates {
                await MainActor.run { self.authorizationState = state }
            }
        }
        Task { [weak self] in
            guard let self else { return }
            for await incoming in AlarmManager.shared.alarmUpdates {
                await MainActor.run { self.applySystemAlarms(incoming) }
            }
        }
        await performV193MigrationIfNeeded()
        refreshSystemState()
        await restoreMissingEnabledAlarms()
    }

    func requestAuthorization() async -> Bool {
        do {
            let state = try await AlarmManager.shared.requestAuthorization()
            authorizationState = state
            return state == .authorized
        } catch {
            lastError = error.localizedDescription
            return false
        }
    }

    @discardableResult
    func add(_ item: WakeAlarm) async -> Bool {
        if alarm(id:item.id) != nil { return await update(item) }
        alarms.append(item)
        save()
        if await schedule(item, replacingExisting: false) { return true }
        if alarms.first(where: { $0.id == item.id }) == item {
            alarms.removeAll { $0.id == item.id }
            save()
            await cancelScheduling(for:item.id)
        }
        return false
    }

    func add(hour: Int, minute: Int, label: String, weekdays: Set<Int>) async {
        await add(WakeAlarm(hour: hour, minute: minute, label: label.isEmpty ? "アラーム" : label, weekdays: weekdays))
    }

    @discardableResult
    func update(_ item: WakeAlarm) async -> Bool {
        guard let index = alarms.firstIndex(where: { $0.id == item.id }) else { return false }
        let previous = alarms[index]
        alarms[index] = item
        save()
        if !item.enabled {
            await cancelScheduling(for: item.id)
        } else if !previous.enabled || requiresAlarmKitReplacement(previous, item) || systemAlarmStates[item.id] == nil {
            refreshSystemState()
            let replacing = previous.enabled && systemAlarmStates[item.id] != nil
            if await schedule(item,replacingExisting:replacing) { return true }
            let failure = lastError ?? "アラームの権限を確認してください。"
            guard let current = alarms.firstIndex(where:{ $0.id == item.id }), alarms[current] == item else { return false }
            alarms[current] = previous
            save()
            refreshSystemState()
            if replacing && systemAlarmStates[item.id] == nil && previous.nextFireDate() != nil {
                let recovered = await schedule(previous,replacingExisting:false)
                lastError = failure + (recovered ? " 変更前の予約に戻しました。" : " 変更前の予約も未登録です。")
            } else { lastError = failure }
            return false
        } else {
            // Presentation/schedule is unchanged. Only refresh the passive pre-alert;
            // do not churn the AlarmKit daemon for volume, vibration, mission target, etc.
            await schedulePreAlert(for: item)
        }
        return true
    }

    private func requiresAlarmKitReplacement(_ old: WakeAlarm, _ new: WakeAlarm) -> Bool {
        old.hour != new.hour ||
        old.minute != new.minute ||
        old.weekdays != new.weekdays ||
        old.fixedDate != new.fixedDate ||
        old.snoozeMinutes != new.snoozeMinutes ||
        old.displayLabel != new.displayLabel ||
        old.mission != new.mission ||
        old.soundName != new.soundName ||
        old.mediaFileName != new.mediaFileName
    }

    func alarm(id: UUID) -> WakeAlarm? { alarms.first { $0.id == id } }

    func delete(at offsets: IndexSet) {
        let targets = offsets.compactMap { alarms.indices.contains($0) ? alarms[$0] : nil }
        alarms.remove(atOffsets: offsets)
        save()
        Task {
            for item in targets { await cancelScheduling(for: item.id) }
        }
    }

    func delete(_ item: WakeAlarm) {
        guard let index = alarms.firstIndex(where: { $0.id == item.id }) else { return }
        alarms.remove(at: index)
        save()
        Task { await cancelScheduling(for: item.id) }
    }

    func setEnabled(_ item: WakeAlarm, enabled: Bool) async {
        guard let index = alarms.firstIndex(where: { $0.id == item.id }) else { return }
        alarms[index].enabled = enabled
        let updated = alarms[index]
        save()
        if enabled {
            await schedule(updated, replacingExisting: false)
        } else {
            await cancelScheduling(for: updated.id)
        }
    }

    @discardableResult
    func schedule(_ item: WakeAlarm, replacingExisting: Bool = true) async -> Bool {
        guard item.enabled else { return true }
        if authorizationState != .authorized {
            guard await requestAuthorization() else {
                lastError = "設定でIGNIDO Wakeのアラームを許可してください。"
                return false
            }
        }

        let alarmSchedule: Alarm.Schedule
        if item.weekdays.isEmpty, let fixedDate = item.fixedDate {
            guard fixedDate > Date().addingTimeInterval(1) else { lastError = AppText.localized("指定した時間はすでに過ぎています"); return false }
            alarmSchedule = .fixed(fixedDate)
        } else {
            let time = Alarm.Schedule.Relative.Time(hour: item.hour, minute: item.minute)
            let recurrence: Alarm.Schedule.Relative.Recurrence = item.weekdays.isEmpty ? .never : .weekly(localeWeekdays(item.weekdays))
            alarmSchedule = .relative(.init(time: time, repeats: recurrence))
        }

        do {
            if replacingExisting { try? AlarmManager.shared.cancel(id: item.id); systemAlarmStates[item.id] = nil }
            let scheduled = try await register(item, schedule: alarmSchedule, defaultSound: false)
            try await verifySystemRegistration(id: item.id, initial: scheduled)
            await schedulePreAlert(for: item)
            lastError = nil
            return true
        } catch {
            if IgnidoAlarmSoundCatalog.normalizedSelection(item.soundName) != IgnidoAlarmSoundCatalog.systemDefaultID {
                do {
                    try? AlarmManager.shared.cancel(id: item.id)
                    let fallback = try await register(item, schedule: alarmSchedule, defaultSound: true)
                    try await verifySystemRegistration(id: item.id, initial: fallback)
                    await schedulePreAlert(for: item)
                    lastError = AppText.localized("選択した音を登録できなかったため、標準音でアラームを確保しました")
                    return true
                } catch { }
            }
            refreshSystemState()
            lastError = error.localizedDescription
            return false
        }
    }

    private func register(_ item: WakeAlarm, schedule: Alarm.Schedule, defaultSound: Bool) async throws -> Alarm {
        let stopButton = AlarmButton(text: LocalizedStringResource(stringLiteral: AppText.localized("解除")), textColor: .white, systemImageName: "xmark.circle.fill")
        let snoozeButton = AlarmButton(text: LocalizedStringResource(stringLiteral: AppText.localized("スヌーズ")), textColor: .white, systemImageName: "repeat.circle.fill")
        let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: "\(item.timeText)  \(item.displayLabel)"), stopButton: stopButton, secondaryButton: item.snoozeMinutes > 0 ? snoozeButton : nil, secondaryButtonBehavior: item.snoozeMinutes > 0 ? .countdown : nil)
        let countdown = AlarmPresentation.Countdown(title: LocalizedStringResource(stringLiteral: AppText.localized("スヌーズ中")))
        let attrs = AlarmAttributes<EmptyWakeMetadata>(presentation: AlarmPresentation(alert: alert, countdown: item.snoozeMinutes > 0 ? countdown : nil, paused: nil), metadata: EmptyWakeMetadata(), tintColor: IgnidoTheme.ember)
        let mask = weekdaysMask(item.weekdays)
        let stopIntent = StopWakeIntent(alarmID: item.id.uuidString, hour: item.hour, minute: item.minute, weekdaysMask: mask, systemAlarmID: item.id.uuidString)
        let duration = Alarm.CountdownDuration(preAlert: 0, postAlert: TimeInterval(max(1, min(60, item.snoozeMinutes)) * 60))
        let config = AlarmManager.AlarmConfiguration<EmptyWakeMetadata>(countdownDuration: item.snoozeMinutes > 0 ? duration : nil, schedule: schedule, attributes: attrs, stopIntent: stopIntent, secondaryIntent: nil, sound: defaultSound ? .default : IgnidoAlarmSoundCatalog.alertSound(for: item.soundName))
        return try await AlarmManager.shared.schedule(id: item.id, configuration: config)
    }

    private func verifySystemRegistration(id: UUID, initial: Alarm) async throws {
        systemAlarmStates[id] = initial.state
        if initial.state == .scheduled { return }
        try? await Task.sleep(for: .milliseconds(220))
        refreshSystemState()
        guard systemAlarmStates[id] == .scheduled else {
            throw NSError(domain: "IGNIDOAlarm", code: 193, userInfo: [NSLocalizedDescriptionKey: AppText.localized("システムにアラームを登録できませんでした")])
        }
    }

    private func isVideoMedia(_ fileName: String?) -> Bool {
        guard let fileName, let url = MediaLibrary.url(for: fileName) else { return false }
        return ["mp4", "mov", "m4v", "avi", "webm"].contains(url.pathExtension.lowercased())
    }

    private func weekdaysMask(_ days: Set<Int>) -> Int {
        days.reduce(0) { partial, day in
            guard (1...7).contains(day) else { return partial }
            return partial | (1 << (day - 1))
        }
    }

    func scheduleTest(_ item: WakeAlarm, after seconds: TimeInterval = 5) async {
        if authorizationState != .authorized { guard await requestAuthorization() else { return } }
        let duration=max(2,seconds); testGeneration += 1; let generation=testGeneration
        try? AlarmManager.shared.cancel(id:testAlarmID); UserDefaults.standard.removeObject(forKey:testExpiryKey)
        let alert=AlarmPresentation.Alert(title:LocalizedStringResource(stringLiteral:"TEST  \(item.displayLabel)"))
        let countdown=AlarmPresentation.Countdown(title:LocalizedStringResource(stringLiteral:"TEST"))
        let attrs=AlarmAttributes<EmptyWakeMetadata>(presentation:AlarmPresentation(alert:alert,countdown:countdown,paused:nil),metadata:EmptyWakeMetadata(),tintColor:IgnidoTheme.ember)
        UserDefaults.standard.set(Date().addingTimeInterval(duration+20),forKey:testExpiryKey)
        do {
            let cfg=AlarmManager.AlarmConfiguration<EmptyWakeMetadata>.timer(duration:duration,attributes:attrs,stopIntent:nil,secondaryIntent:nil,sound:IgnidoAlarmSoundCatalog.alertSound(for:item.soundName))
            let a=try await AlarmManager.shared.schedule(id:testAlarmID,configuration:cfg)
            guard a.state == .countdown || a.state == .scheduled else { throw NSError(domain:"IGNIDOAlarm",code:196,userInfo:[NSLocalizedDescriptionKey:"テストを登録できませんでした"]) }
            lastError=nil
        } catch {
            do { try? AlarmManager.shared.cancel(id:testAlarmID); let cfg=AlarmManager.AlarmConfiguration<EmptyWakeMetadata>.timer(duration:duration,attributes:attrs,stopIntent:nil,secondaryIntent:nil,sound:.default); _=try await AlarmManager.shared.schedule(id:testAlarmID,configuration:cfg); lastError=AppText.localized("カスタム音に失敗したためテストは標準音にしました") }
            catch { lastError=error.localizedDescription }
        }
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64((duration+20)*1_000_000_000))
            guard let self, self.testGeneration == generation else { return }
            self.cancelTestAlarm()
        }
    }

    func cancelTestAlarm() {
        testGeneration += 1
        try? AlarmManager.shared.cancel(id:testAlarmID)
        UserDefaults.standard.removeObject(forKey:testExpiryKey)
        refreshSystemState()
    }

    func rescheduleAll() async { refreshSystemState() }
    func reconcileWithSystem() async { refreshSystemState() }

    func refreshSystemState() {
        if let x = try? AlarmManager.shared.alarms { applySystemAlarms(x) }
        else { registrationSnapshotReady = false }
    }
    func beginForegroundAlarmSession(_ item: WakeAlarm, sourceSystemID: UUID, sourceAlreadyStopped: Bool) async {
        purgeLegacyEscapeGuards()
        if sourceSystemID != item.id {
            try? AlarmManager.shared.cancel(id: sourceSystemID)
            systemAlarmStates[sourceSystemID] = nil
        }
        refreshSystemState()
    }

    func disarmEscapeGuard(for item: WakeAlarm) {
        removeEscapeGuardRecord(for:item.id,cancelSystemAlarm:true)
        refreshSystemState()
    }
    func cancelSystemAlarm(id: UUID) { try? AlarmManager.shared.cancel(id:id); systemAlarmStates[id]=nil }
    private func escapeGuardID(for id: UUID) -> UUID { var u=id.uuid; withUnsafeMutableBytes(of:&u){ $0[0]^=0xA7; $0[15]^=0x5C }; return UUID(uuid:u) }
    private func escapeGuardRecords() -> [IgnidoEscapeGuardRecord] { guard let d=UserDefaults.standard.data(forKey:escapeGuardKey), let x=try? JSONDecoder().decode([IgnidoEscapeGuardRecord].self,from:d) else { return [] }; return x }
    private func saveEscapeGuardRecords(_ x:[IgnidoEscapeGuardRecord]) { if x.isEmpty { UserDefaults.standard.removeObject(forKey:escapeGuardKey) } else if let d=try? JSONEncoder().encode(x) { UserDefaults.standard.set(d,forKey:escapeGuardKey) } }
    private func removeEscapeGuardRecord(for alarmID:UUID,cancelSystemAlarm:Bool) { let x=escapeGuardRecords(), targets=x.filter{$0.alarmID==alarmID}; if cancelSystemAlarm { for v in targets { try? AlarmManager.shared.cancel(id:v.guardID) }; try? AlarmManager.shared.cancel(id:escapeGuardID(for:alarmID)) }; saveEscapeGuardRecords(x.filter{$0.alarmID != alarmID}) }
    private func purgeLegacyEscapeGuards() { for v in escapeGuardRecords() { try? AlarmManager.shared.cancel(id:v.guardID) }; for a in alarms { try? AlarmManager.shared.cancel(id:escapeGuardID(for:a.id)) }; saveEscapeGuardRecords([]) }

    func snoozeSystemAlarm(_ item: WakeAlarm) -> Bool { refreshSystemState(); guard item.snoozeMinutes > 0, systemAlarmStates[item.id] == .alerting else { return false }; do { try AlarmManager.shared.countdown(id: item.id); refreshSystemState(); return true } catch { lastError = error.localizedDescription; return false } }

    func isSystemAlarmSnoozing(id: UUID) -> Bool {
        let state = systemAlarmStates[id]
        return state == .countdown || state == .paused
    }

    var snoozingAlarms: [WakeAlarm] { alarms.filter { isSystemAlarmSnoozing(id: $0.id) } }

    /// Cancels only the snooze/countdown. Repeating schedules are immediately registered again.
    func cancelSnooze(_ item: WakeAlarm) async {
        refreshSystemState()
        guard isSystemAlarmSnoozing(id: item.id) else { return }
        try? AlarmManager.shared.cancel(id: item.id)
        systemAlarmStates[item.id] = nil
        if item.weekdays.isEmpty {
            if let index = alarms.firstIndex(where: { $0.id == item.id }) { alarms[index].enabled = false; save() }
            center.removePendingNotificationRequests(withIdentifiers: preAlertIdentifiers(for: item.id))
            center.removeDeliveredNotifications(withIdentifiers: preAlertIdentifiers(for: item.id))
        } else if item.enabled {
            await schedule(item, replacingExisting: false)
        }
        refreshSystemState()
    }

    func cancelAllSnoozes() async {
        let targets = snoozingAlarms
        for item in targets { await cancelSnooze(item) }
    }

    func isSystemAlarmAlerting(id: UUID) -> Bool {
        refreshSystemState()
        return systemAlarmStates[id] == .alerting
    }

    func firstExpectedAlertingAlarm() -> WakeAlarm? {
        alarms.first { systemAlarmStates[$0.id] == .alerting && isWithinExpectedAlertWindow($0) }
    }

    func isWithinExpectedAlertWindow(_ item: WakeAlarm, now: Date = Date(), maxLate: TimeInterval = 1800) -> Bool {
        if item.weekdays.isEmpty, let fixedDate = item.fixedDate {
            let delta = now.timeIntervalSince(fixedDate)
            return delta >= -60 && delta <= maxLate
        }
        let c = Calendar.current
        for dayOffset in [0, -1] {
            guard let day = c.date(byAdding: .day, value: dayOffset, to: now),
                  let fire = c.date(bySettingHour: item.hour, minute: item.minute, second: 0, of: day) else { continue }
            let delta = now.timeIntervalSince(fire)
            guard delta >= -60 && delta <= maxLate else { continue }
            if item.weekdays.isEmpty { return true }
            let sw = c.component(.weekday, from: fire)
            let userDay = sw == 1 ? 7 : sw - 1
            if item.weekdays.contains(userDay) { return true }
        }
        return false
    }

    func dismissStaleAlertingAlarm(_ item: WakeAlarm) async {
        refreshSystemState()
        guard systemAlarmStates[item.id] == .alerting, !isWithinExpectedAlertWindow(item) else { return }
        try? AlarmManager.shared.stop(id: item.id)
        systemAlarmStates[item.id] = nil
        if item.weekdays.isEmpty {
            if let index = alarms.firstIndex(where: { $0.id == item.id }) { alarms[index].enabled = false; save() }
        } else {
            await schedule(item)
        }
    }

    func clearStaleAlertingAlarms() async {
        refreshSystemState()
        for item in alarms where systemAlarmStates[item.id] == .alerting && !isWithinExpectedAlertWindow(item) {
            await dismissStaleAlertingAlarm(item)
        }
    }

    func completeSystemAlarm(_ item: WakeAlarm) async {
        disarmEscapeGuard(for:item)
        try? AlarmManager.shared.stop(id:item.id)
        refreshSystemState()
        if item.weekdays.isEmpty {
            try? AlarmManager.shared.cancel(id:item.id); systemAlarmStates[item.id]=nil
            if let index=alarms.firstIndex(where:{$0.id==item.id}) { alarms[index].enabled=false; save() }
        } else if systemAlarmStates[item.id] != .scheduled { await schedule(item,replacingExisting:true) }
    }

    private func performV193MigrationIfNeeded() async {
        let defaults = UserDefaults.standard
        guard defaults.bool(forKey: v193MigrationKey) == false else { return }
        for item in alarms { try? AlarmManager.shared.cancel(id: item.id) }
        WakeIntentState.clearExpiredAlarmRequests()
        for index in alarms.indices {
            if !isVideoMedia(alarms[index].mediaFileName), alarms[index].mediaFileName != nil, IgnidoAlarmSoundCatalog.isCustom(alarms[index].soundName) {
                alarms[index].mediaFileName = nil
            }
        }
        save()
        for item in alarms where item.enabled { await schedule(item, replacingExisting: false) }
        defaults.set(true, forKey: v193MigrationKey)
    }

    @Published private(set) var restoringRegistrations = false
    @Published private(set) var registrationSnapshotReady = false

    var nextRegisteredAlarm: (WakeAlarm,Date)? {
        guard authorizationState == .authorized, registrationSnapshotReady else { return nil }
        let now = Date()
        return alarms.compactMap { alarm -> (WakeAlarm,Date)? in
            guard alarm.enabled, systemAlarmStates[alarm.id] == .scheduled,
                  let date = alarm.nextFireDate(after:now) else { return nil }
            return (alarm,date)
        }.min { $0.1 < $1.1 }
    }

    var missingRegistrations: [WakeAlarm] {
        guard authorizationState == .authorized, registrationSnapshotReady else { return [] }
        let now = Date()
        return alarms.filter { alarm in
            alarm.enabled && systemAlarmStates[alarm.id] == nil && alarm.nextFireDate(after: now) != nil
        }
    }

    func restoreMissingEnabledAlarms() async {
        guard authorizationState == .authorized, !restoringRegistrations else { return }
        restoringRegistrations = true
        defer { restoringRegistrations = false }
        do {
            applySystemAlarms(try AlarmManager.shared.alarms)
            let missing = missingRegistrations.map(\.id)
            for id in missing {
                guard let current = alarm(id: id), current.enabled, current.nextFireDate() != nil else { continue }
                let registered = try AlarmManager.shared.alarms
                guard !registered.contains(where: { $0.id == id }) else { continue }
                await schedule(current, replacingExisting: false)
            }
            applySystemAlarms(try AlarmManager.shared.alarms)
        } catch {
            registrationSnapshotReady = false
            lastError = error.localizedDescription
        }
    }

    func reloadFromBackupAndReschedule() async {
        let oldIDs = alarms.map(\.id)
        for id in oldIDs {
            try? AlarmManager.shared.cancel(id: id)
            center.removePendingNotificationRequests(withIdentifiers: preAlertIdentifiers(for: id))
            center.removeDeliveredNotifications(withIdentifiers: preAlertIdentifiers(for: id))
        }
        load()
        if authorizationState == .authorized {
            for item in alarms where item.enabled {
                try? AlarmManager.shared.cancel(id: item.id)
                await schedule(item, replacingExisting: false)
            }
        }
        refreshSystemState()
    }

    func reconcileDaemonOwnership(knownTimerIDs: Set<UUID>) async {
        guard authorizationState == .authorized else { return }
        do {
            let daemon = try AlarmManager.shared.alarms
            let allAlarmIDs = Set(alarms.map(\.id))
            let enabledAlarmIDs = Set(alarms.filter(\.enabled).map(\.id))
            purgeLegacyEscapeGuards()
            var allowed = enabledAlarmIDs.union(knownTimerIDs)
            if let expiry = UserDefaults.standard.object(forKey: testExpiryKey) as? Date, expiry > Date() { allowed.insert(testAlarmID) }
            else { try? AlarmManager.shared.cancel(id:testAlarmID); UserDefaults.standard.removeObject(forKey:testExpiryKey) }

            for alarm in daemon {
                let isDisabledPersistedAlarm = allAlarmIDs.contains(alarm.id) && !enabledAlarmIDs.contains(alarm.id)
                if isDisabledPersistedAlarm || !allowed.contains(alarm.id) {
                    try? AlarmManager.shared.cancel(id: alarm.id)
                }
            }
            refreshSystemState()
        } catch {
            lastError = error.localizedDescription
        }
    }

    private func applySystemAlarms(_ incoming: [Alarm]) {
        systemAlarmStates = Dictionary(uniqueKeysWithValues: incoming.map { ($0.id, $0.state) })
        registrationSnapshotReady = true
    }

    private func cancelScheduling(for id: UUID) async {
        removeEscapeGuardRecord(for:id,cancelSystemAlarm:true)
        try? AlarmManager.shared.cancel(id: id)
        center.removePendingNotificationRequests(withIdentifiers: preAlertIdentifiers(for: id))
        center.removeDeliveredNotifications(withIdentifiers: preAlertIdentifiers(for: id))
    }

    private func schedulePreAlert(for item: WakeAlarm) async {
        let ids = preAlertIdentifiers(for: item.id)
        center.removePendingNotificationRequests(withIdentifiers: ids)
        center.removeDeliveredNotifications(withIdentifiers: ids)
        guard item.preAlertMinutes > 0 else { return }
        do {
            _ = try await center.requestAuthorization(options: [.alert, .badge])
            if item.weekdays.isEmpty {
                let alarmDate: Date
                if let fixedDate = item.fixedDate { alarmDate = fixedDate }
                else { guard let next = nextAlarmDate(hour: item.hour, minute: item.minute) else { return }; alarmDate = next }
                let preDate = alarmDate.addingTimeInterval(TimeInterval(-item.preAlertMinutes * 60))
                guard preDate > Date() else { return }
                let content = preAlertContent(item: item, alarmDate: alarmDate)
                let trigger = UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year,.month,.day,.hour,.minute], from: preDate), repeats: false)
                try await center.add(UNNotificationRequest(identifier: "pre-\(item.id.uuidString)-one", content: content, trigger: trigger))
            } else {
                for userDay in item.weekdays.sorted() {
                    guard let alarmDate = nextDate(forUserWeekday: userDay, hour: item.hour, minute: item.minute) else { continue }
                    let preDate = alarmDate.addingTimeInterval(TimeInterval(-item.preAlertMinutes * 60))
                    let comps = Calendar.current.dateComponents([.weekday,.hour,.minute], from: preDate)
                    let content = preAlertContent(item: item, alarmDate: alarmDate)
                    let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: true)
                    try await center.add(UNNotificationRequest(identifier: "pre-\(item.id.uuidString)-\(userDay)", content: content, trigger: trigger))
                }
            }
        } catch {
            lastError = error.localizedDescription
        }
    }

    private func preAlertContent(item: WakeAlarm, alarmDate: Date) -> UNMutableNotificationContent {
        let c = UNMutableNotificationContent()
        c.title = "IGNIDO Wake"
        let label = item.displayLabel
        c.body = AppText.format("%d分後に %@  %@", item.preAlertMinutes, item.timeText, label)
        c.sound = nil
        c.interruptionLevel = .passive
        c.userInfo = ["alarmID": item.id.uuidString]
        return c
    }

    private func preAlertIdentifiers(for id: UUID) -> [String] {
        ["pre-\(id.uuidString)-one"] + (1...7).map { "pre-\(id.uuidString)-\($0)" }
    }

    private func nextAlarmDate(hour: Int, minute: Int) -> Date? {
        Calendar.current.nextDate(after: Date(), matching: DateComponents(hour: hour, minute: minute), matchingPolicy: .nextTime, direction: .forward)
    }

    private func nextDate(forUserWeekday userDay: Int, hour: Int, minute: Int) -> Date? {
        let calendarWeekday = userDay == 7 ? 1 : userDay + 1
        return Calendar.current.nextDate(after: Date(), matching: DateComponents(hour: hour, minute: minute, weekday: calendarWeekday), matchingPolicy: .nextTime, direction: .forward)
    }

    private func localeWeekdays(_ days: Set<Int>) -> [Locale.Weekday] {
        days.sorted().compactMap {
            switch $0 {
            case 1: return .monday
            case 2: return .tuesday
            case 3: return .wednesday
            case 4: return .thursday
            case 5: return .friday
            case 6: return .saturday
            case 7: return .sunday
            default: return nil
            }
        }
    }

    private func save() {
        if let data = try? JSONEncoder().encode(alarms) { UserDefaults.standard.set(data, forKey: storageKey) }
        IgnidoBackupVault.persistNow()
    }

    private func load() {
        guard let data = UserDefaults.standard.data(forKey: storageKey),
              let decoded = try? JSONDecoder().decode([WakeAlarm].self, from: data) else { return }
        alarms = decoded
    }
}

struct EmptyWakeMetadata: AlarmMetadata {}
