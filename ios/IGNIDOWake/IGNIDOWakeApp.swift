import SwiftUI

@main
@MainActor
struct IGNIDOWakeApp: App {
    @StateObject private var alarmStore: AlarmStore
    @StateObject private var timerStore: TimerStore
    @StateObject private var multiTimerStore: MultiTimerStore
    @StateObject private var stopwatchStore: StopwatchStore
    @StateObject private var worldClockStore: WorldClockStore
    @StateObject private var streakStore: StreakStore
    @StateObject private var streakParityStore: StreakParityStore
    @StateObject private var languageStore: AppLanguageStore

    init() {
        // Restore before any store reads UserDefaults so reinstall starts with recovered state.
        IgnidoBackupVault.restoreIfNeeded()
        InitialState.migrate()
        IgnidoAppearance.configure()
        IgnidoAlarmSoundLibrary.installBundledSounds()

        _alarmStore = StateObject(wrappedValue: AlarmStore())
        _timerStore = StateObject(wrappedValue: TimerStore())
        _multiTimerStore = StateObject(wrappedValue: MultiTimerStore())
        _stopwatchStore = StateObject(wrappedValue: StopwatchStore())
        _worldClockStore = StateObject(wrappedValue: WorldClockStore())
        _streakStore = StateObject(wrappedValue: StreakStore())
        _streakParityStore = StateObject(wrappedValue: StreakParityStore())
        _languageStore = StateObject(wrappedValue: AppLanguageStore())
        IgnidoBackupVault.persistNow()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(alarmStore)
                .environmentObject(timerStore)
                .environmentObject(multiTimerStore)
                .environmentObject(stopwatchStore)
                .environmentObject(worldClockStore)
                .environmentObject(streakStore)
                .environmentObject(streakParityStore)
                .environmentObject(languageStore)
                .environment(\.locale, languageStore.locale)
                .tint(IgnidoTheme.ember)
                .preferredColorScheme(.dark)
                .task {
                    await alarmStore.bootstrap()
                    var ids = multiTimerStore.alarmKitIdentifiers
                    ids.formUnion(timerStore.alarmKitIdentifiers)
                    await alarmStore.reconcileDaemonOwnership(knownTimerIDs: ids)
                    IgnidoBackupVault.persistNow()
                }
        }
    }
}
