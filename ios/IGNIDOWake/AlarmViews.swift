import SwiftUI

private func ignidoAutoStopText(_ seconds: Int) -> String {
    if seconds <= 0 { return AppText.localized("オフ") }
    if seconds % 60 == 0 { return AppText.format("%d分", seconds / 60) }
    return AppText.format("%d秒", seconds)
}

import UniformTypeIdentifiers
import AlarmKit

struct AlarmListView: View {
    @EnvironmentObject private var store: AlarmStore
    @EnvironmentObject private var streakStore: StreakStore
    @EnvironmentObject private var streakParityStore: StreakParityStore
    @State private var showingAdd = false
    @State private var showingSettings = false

    var body: some View {
        NavigationStack {
            ZStack {
                IgnidoScreenBackground()
                List {
                    Section {
                        if let next = store.alarms.filter({ $0.enabled }).compactMap({ alarm in
                            alarm.nextFireDate().map { (alarm, $0) }
                        }).min(by: { $0.1 < $1.1 }) {
                            NavigationLink {
                                AlarmEditorView(existing: next.0)
                            } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text("次のアラーム").font(.caption.weight(.semibold))
                                    Text(next.1.formatted(.dateTime.hour().minute())).font(.largeTitle.monospacedDigit().bold())
                                    Text(next.1.formatted(.dateTime.month().day().weekday()))
                                    TimelineView(.periodic(from: .now, by: 30)) { tick in
                                        let minutes = Int(ceil(next.1.timeIntervalSince(tick.date) / 60))
                                        if minutes > 0 {
                                            Text(minutes >= 60 ? "あと \(minutes / 60)時間\(minutes % 60)分" : "あと \(minutes)分")
                                                .font(.subheadline.monospacedDigit()).foregroundStyle(IgnidoTheme.ember)
                                        }
                                    }
                                    if !next.0.label.isEmpty {
                                        Text(next.0.label).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                                    }
                                }
                            }
                        }
                        if store.alarms.isEmpty {
                            Button { showingAdd = true } label: {
                                Label("最初のアラームを追加", systemImage: "plus.circle")
                                    .frame(minHeight: 44, alignment: .leading)
                            }
                        }
                        NavigationLink("日付別の予定") { AlarmAgendaView() }
                        NavigationLink("明日のアラーム") { AlarmAgendaView(tomorrow: true) }
                    }
                    .listRowBackground(IgnidoTheme.surface)
                    if store.authorizationState != .authorized {
                        Section {
                            Button("アラーム権限を許可") { Task { _ = await store.requestAuthorization() } }
                                .tint(IgnidoTheme.ember)
                        } footer: {
                            Text("システムアラームとして鳴らすために必要です。")
                                .foregroundStyle(IgnidoTheme.secondaryText)
                        }
                        .listRowBackground(IgnidoTheme.surface)
                    }
                    if store.snoozingAlarms.count > 1 {
                        Section {
                            HStack {
                                Label("スヌーズ中  \(store.snoozingAlarms.count)件", systemImage: "repeat.circle")
                                Spacer()
                                Button("すべて取消") { Task { await store.cancelAllSnoozes() } }
                                    .buttonStyle(.borderless)
                                    .foregroundStyle(IgnidoTheme.ember)
                            }
                        }
                        .listRowBackground(IgnidoTheme.surface)
                    }
                    Section {
                        ForEach(store.alarms) { alarm in
                            VStack(spacing: 0) {
                                NavigationLink {
                                    AlarmEditorView(existing: alarm)
                                } label: {
                                    AlarmRow(alarm: alarm)
                                }
                                if store.isSystemAlarmSnoozing(id: alarm.id) {
                                    Divider().opacity(0.55)
                                    HStack(spacing: 12) {
                                        Label("スヌーズ中", systemImage: "repeat.circle.fill")
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(IgnidoTheme.ember)
                                        Spacer()
                                        Button("起きた") {
                                            streakParityStore.recordWake(alarms: store.alarms)
                                            streakStore.reload()
                                            Task { await store.cancelSnooze(alarm) }
                                        }
                                        .buttonStyle(.borderless)
                                        .foregroundStyle(.green)
                                        Button("取消") { Task { await store.cancelSnooze(alarm) } }
                                            .buttonStyle(.borderless)
                                            .foregroundStyle(IgnidoTheme.ember)
                                    }
                                    .padding(.vertical, 9)
                                }
                            }
                            .listRowBackground(IgnidoTheme.background)
                            .listRowSeparator(.visible)
                            .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                                Button(role: .destructive) {
                                    store.delete(alarm)
                                } label: {
                                    Label("削除", systemImage: "trash")
                                }
                            }
                            .contextMenu {
                                Button(role: .destructive) {
                                    store.delete(alarm)
                                } label: {
                                    Label("削除", systemImage: "trash")
                                }
                            }
                            .accessibilityAction(named: "削除") {
                                store.delete(alarm)
                            }
                        }
                        .onDelete(perform: store.delete)
                    }
                    if let error = store.lastError {
                        Section("エラー") {
                            Text(error)
                                .foregroundStyle(Color(red: 1.0, green: 0.50, blue: 0.43))
                        }
                        .listRowBackground(IgnidoTheme.surface)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
            }
            .navigationTitle("アラーム")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button { showingSettings = true } label: { Image(systemName: "gearshape") }
                        .accessibilityLabel("設定")
                        .tint(IgnidoTheme.ember)
                    Button { showingAdd = true } label: { Image(systemName: "plus").fontWeight(.semibold) }
                        .accessibilityLabel("アラームを追加")
                        .tint(IgnidoTheme.ember)
                }
            }
            .sheet(isPresented: $showingAdd) {
                NavigationStack {
                    AlarmEditorView(existing: nil)
                }
            }
            .sheet(isPresented: $showingSettings) { AppSettingsView() }
        }
    }
}

private struct AlarmRow: View {
    @EnvironmentObject private var store: AlarmStore
    let alarm: WakeAlarm
    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(alarm.timeText)
                    .font(.system(size: 40, weight: .regular, design: .default))
                    .monospacedDigit()
                    .foregroundStyle(alarm.enabled ? IgnidoTheme.text : IgnidoTheme.secondaryText)
                HStack(spacing: 8) {
                    Text(alarm.displayLabel)
                        .font(.subheadline.weight(.medium))
                    Text(alarm.repeatText)
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        if let remaining = alarm.remainingText(at: context.date) {
                            Text(remaining)
                                .foregroundStyle(alarm.enabled ? IgnidoTheme.ember : IgnidoTheme.secondaryText)
                        }
                    }
                }
                .font(.caption)
                .foregroundStyle(IgnidoTheme.secondaryText)
            }
            Spacer(minLength: 8)
            Toggle("", isOn: Binding(
                get: { alarm.enabled },
                set: { value in Task { await store.setEnabled(alarm, enabled: value) } }
            ))
            .labelsHidden()
            .tint(IgnidoTheme.ember)
        }
        .contentShape(Rectangle())
        .padding(.vertical, 8)
    }
}

struct AlarmEditorView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: AlarmStore
    private let isNew: Bool
    @State private var draft: WakeAlarm
    @State private var time: Date
    @State private var scheduledDay: Date
    @State private var usesScheduledDay: Bool
    @State private var dateError = false
    @State private var importingMedia = false
    @State private var showMissionTest = false
    @State private var showMediaTest = false
    @State private var importError: String?

    init(existing: WakeAlarm?, day: Date? = nil, template: WakeAlarm? = nil) {
        var alarm = existing ?? template ?? WakeAlarm(hour: 7, minute: 0, label: AppText.localized("起床"), unlockSentence: AppText.localized("起きました"))
        if existing == nil, template != nil {
            alarm.id = UUID()
            alarm.createdAt = Date()
            alarm.enabled = true
            alarm.fixedDate = nil
            alarm.weekdays.removeAll()
        }
        if ["起床","Wake Up","기상"].contains(alarm.label) { alarm.label = AppText.localized("起床") }
        if ["起きました","I'm awake","일어났습니다"].contains(alarm.unlockSentence) { alarm.unlockSentence = AppText.localized("起きました") }
        isNew = existing == nil
        _draft = State(initialValue: alarm)
        _scheduledDay = State(initialValue: day ?? alarm.fixedDate ?? Date())
        _usesScheduledDay = State(initialValue: day != nil || alarm.fixedDate != nil)
        var c = DateComponents(); c.hour = alarm.hour; c.minute = alarm.minute
        _time = State(initialValue: Calendar.current.date(from: c) ?? Date())
    }

    var body: some View {
        Form {
            Section {
                DatePicker("時刻", selection: $time, displayedComponents: .hourAndMinute)
                    .datePickerStyle(.wheel)
                    .labelsHidden()
                    .frame(maxWidth: .infinity)
                    .tint(IgnidoTheme.ember)
                TextField("名前", text: $draft.label)
            }

            Section("日付") {
                Toggle("指定日に一度だけ", isOn: $usesScheduledDay)
                    .onChange(of: usesScheduledDay) { _, enabled in
                        if enabled { draft.weekdays.removeAll() }
                    }
                if usesScheduledDay {
                    let firstDay = min(Calendar.current.startOfDay(for: Date()), scheduledDay)
                    DatePicker("日付", selection: $scheduledDay, in: firstDay..., displayedComponents: .date)
                    Button("明日にする") {
                        if let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Date()) {
                            scheduledDay = tomorrow
                        }
                    }
                }
            }

            if !usesScheduledDay {
            Section("繰り返し") {
                HStack {
                    ForEach(Array(zip(1...7, ["月","火","水","木","金","土","日"])), id: \.0) { day, name in
                        Button(name) {
                            if draft.weekdays.contains(day) { draft.weekdays.remove(day) } else { draft.weekdays.insert(day) }
                        }
                        .buttonStyle(.bordered)
                        .tint(draft.weekdays.contains(day) ? IgnidoTheme.ember : IgnidoTheme.secondaryText)
                    }
                }
            }

            }

            Section("解除方法") {
                Picker("ミッション", selection: $draft.mission) {
                    ForEach(AlarmMission.allCases) { mission in Text(mission.title).tag(mission) }
                }
                if needsTarget(draft.mission) {
                    Stepper(targetLabel, value: $draft.missionTarget, in: 1...300)
                }
                if draft.mission == .code {
                    TextField("解除コード", text: $draft.unlockCode).textInputAutocapitalization(.never).autocorrectionDisabled()
                }
                if draft.mission == .sentence {
                    TextField("入力する文章", text: $draft.unlockSentence)
                }
                Button("解除方法を今すぐテスト") { showMissionTest = true }
                    .tint(IgnidoTheme.amber)
            }

            Section(NSLocalizedString("sound.section", comment: "alarm sound section")) {
                NavigationLink {
                    AlarmSoundSelectionView(selection: $draft.soundName)
                } label: {
                    HStack {
                        Text(NSLocalizedString("sound.picker", comment: "alarm sound picker"))
                        Spacer()
                        Text(IgnidoAlarmSoundCatalog.displayName(for: draft.soundName))
                            .foregroundStyle(IgnidoTheme.secondaryText)
                            .lineLimit(1)
                    }
                }

                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(IgnidoAlarmSoundCatalog.displayName(for: draft.soundName))
                            .font(.headline)
                        Text(NSLocalizedString(IgnidoAlarmSoundCatalog.option(for: draft.soundName).detailKey, comment: "alarm sound detail"))
                            .font(.caption)
                            .foregroundStyle(IgnidoTheme.secondaryText)
                    }
                    Spacer()
                    if IgnidoAlarmSoundCatalog.option(for: draft.soundName).fileName != nil {
                        SoundPreviewButton(selection: draft.soundName)
                    }
                }

                Text(NSLocalizedString("sound.test.help", comment: "alarm sound test help"))
                    .font(.caption)
                    .foregroundStyle(IgnidoTheme.secondaryText)
            }

            Section("音・動画") {
                HStack {
                    Text("選択中")
                    Spacer()
                    Text(draft.mediaFileName == nil ? "標準アラーム音" : (draft.soundName.isEmpty ? "カスタムメディア" : draft.soundName))
                        .foregroundStyle(IgnidoTheme.secondaryText)
                }
                Button("音声 / 動画ファイルを選ぶ") { importingMedia = true }
                    .tint(IgnidoTheme.ember)
                Text(NSLocalizedString("sound.import.help", comment: "imported audio AlarmKit behavior"))
                    .font(.caption)
                    .foregroundStyle(IgnidoTheme.secondaryText)
                if draft.mediaFileName != nil {
                    Button("選択を解除", role: .destructive) { draft.mediaFileName = nil }
                    Button("メディアをテスト") { showMediaTest = true }
                        .tint(IgnidoTheme.amber)
                }
                Text("システムアラーム音はiOS標準音を使用します。選択した音声・動画はIGNIDO Wakeを開いた後に再生します。")
                    .font(.caption).foregroundStyle(IgnidoTheme.secondaryText)
                HStack {
                    Text("音量")
                    Slider(value: $draft.volume, in: 0...1).tint(IgnidoTheme.ember)
                    Text("\(Int(draft.volume * 100))%").monospacedDigit()
                }
                Picker("振動", selection: $draft.vibration) {
                    ForEach(VibrationMode.allCases) { mode in Text(mode.title).tag(mode) }
                }
                if let importError {
                    Text(importError)
                        .foregroundStyle(Color(red: 1.0, green: 0.50, blue: 0.43))
                        .font(.caption)
                }
            }

            Section("事前通知") {
                Picker("何分前", selection: $draft.preAlertMinutes) {
                    Text("オフ").tag(0)
                    ForEach([5,10,15,30,60,120], id: \.self) { n in Text(AppText.format("%d分前", n)).tag(n) }
                    if ![0,5,10,15,30,60,120].contains(draft.preAlertMinutes) { Text(AppText.format("%d分前", draft.preAlertMinutes)).tag(draft.preAlertMinutes) }
                }
                Stepper(AppText.format("カスタム: %d分前", draft.preAlertMinutes), value: $draft.preAlertMinutes, in: 0...1440)
                Text("事前通知は音・振動なしで表示します。")
                    .font(.caption)
                    .foregroundStyle(IgnidoTheme.secondaryText)
            }

            Section("スヌーズ") {
                Stepper(AppText.format("%d分", draft.snoozeMinutes), value: $draft.snoozeMinutes, in: 1...60)
                if let next = Calendar.current.date(byAdding: .minute, value: draft.snoozeMinutes, to: time) {
                    let prefix = Calendar.current.isDate(next, inSameDayAs: time) ? "" : "翌日 "
                    Label("すぐにスヌーズすると " + prefix + next.formatted(.dateTime.hour().minute()), systemImage: "clock.arrow.circlepath")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }

            Section("自動停止") {
                Stepper("音・振動だけ自動停止: \(ignidoAutoStopText(draft.ringDurationSec))", value: $draft.ringDurationSec, in: 0...3600, step: 30)
                Stepper("アラームを完全自動停止: \(ignidoAutoStopText(draft.fullStopDurationSec))", value: $draft.fullStopDurationSec, in: 0...3600, step: 30)
                Text("iPhoneではIGNIDO Wakeの解除画面が前面にある間に適用します。ロック画面のAlarmKit表示はiOSが管理します。").font(.caption).foregroundStyle(IgnidoTheme.secondaryText)
            }

            Section {
                Button(NSLocalizedString("sound.test5", comment: "test selected alarm sound")) { Task { await store.scheduleTest(draft) } }
                    .tint(IgnidoTheme.amber)
                Button("5秒テストを停止・消去") { store.cancelTestAlarm() }
                    .tint(IgnidoTheme.secondaryText)
                Text("5秒テストは毎回同じテストIDを使い、終了後に自動消去します。")
                    .font(.caption).foregroundStyle(IgnidoTheme.secondaryText)
            }

            if !isNew {
                Section {
                    Button("このアラームを削除", role: .destructive) {
                        store.delete(draft)
                        dismiss()
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(IgnidoTheme.background)
        .foregroundStyle(IgnidoTheme.text)
        .tint(IgnidoTheme.ember)
        .navigationTitle(isNew ? "アラームを追加" : "アラーム設定")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(true)
        .alert("現在より後の有効な日時を選んでください", isPresented: $dateError) { Button("OK", role: .cancel) {} }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    dismiss()
                } label: {
                    if isNew {
                        Text("キャンセル")
                    } else {
                        Label("戻る", systemImage: "chevron.left")
                    }
                }
                .tint(IgnidoTheme.hot)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("保存") { save() }
                    .fontWeight(.semibold)
                    .tint(IgnidoTheme.hot)
            }
        }
        .fileImporter(isPresented: $importingMedia, allowedContentTypes: [.movie, .audio], allowsMultipleSelection: false) { result in
            do {
                guard let url = try result.get().first else { return }
                if let type = UTType(filenameExtension: url.pathExtension), type.conforms(to: .audio) {
                    let alarmFile = try IgnidoAlarmSoundLibrary.importAsAlarmSound(from: url)
                    draft.soundName = IgnidoAlarmSoundCatalog.customPrefix + alarmFile
                    draft.mediaFileName = nil
                } else {
                    draft.mediaFileName = try MediaLibrary.importFile(from: url)
                }
                importError = nil
            } catch { importError = error.localizedDescription }
        }
        .onDisappear { IgnidoAlarmSoundPreview.shared.stop() }
        .fullScreenCover(isPresented: $showMissionTest) {
            MissionView(alarm: draft) { showMissionTest = false }
        }
        .fullScreenCover(isPresented: $showMediaTest) {
            if let url = MediaLibrary.url(for: draft.mediaFileName) {
                MediaAlarmScreen(alarm: draft, url: url) { showMediaTest = false }
            } else {
                Button("閉じる") { showMediaTest = false }
            }
        }
    }

    private var targetLabel: String {
        switch draft.mission {
        case .steps: return AppText.format("歩数: %d歩", draft.missionTarget)
        case .math: return AppText.format("問題数: %d問", draft.missionTarget)
        case .taps: return AppText.format("連打: %d回", draft.missionTarget)
        case .shake: return AppText.format("シェイク: %d回", draft.missionTarget)
        case .hold: return AppText.format("長押し: %d秒", draft.missionTarget)
        case .swipe: return AppText.format("スワイプ: %d回", draft.missionTarget)
        default: return AppText.format("回数: %d", draft.missionTarget)
        }
    }

    private func needsTarget(_ mission: AlarmMission) -> Bool {
        [.steps,.math,.taps,.shake,.hold,.swipe].contains(mission)
    }

    private func save() {
        let c = Calendar.current.dateComponents([.hour,.minute], from: time)
        draft.hour = c.hour ?? 7
        draft.minute = c.minute ?? 0
        if usesScheduledDay {
            let calendar = Calendar.autoupdatingCurrent
            guard let date = calendar.date(bySettingHour: draft.hour, minute: draft.minute, second: 0, of: scheduledDay, matchingPolicy: .strict),
                  calendar.isDate(date, inSameDayAs: scheduledDay), date > Date().addingTimeInterval(1) else {
                dateError = true
                return
            }
            draft.weekdays.removeAll()
            draft.fixedDate = date
        } else {
            draft.fixedDate = nil
        }
        if draft.label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { draft.label = "" }
        if draft.missionTarget <= 0 { draft.missionTarget = max(1, draft.mission.defaultTarget) }
        Task {
            if isNew { await store.add(draft) } else { await store.update(draft) }
            dismiss()
        }
    }
}


private struct SoundPreviewButton: View {
    @ObservedObject private var preview = IgnidoAlarmSoundPreview.shared
    let selection: String

    var body: some View {
        let active = preview.isPlaying(selection)
        Button(active ? NSLocalizedString("sound.stopPreview", comment: "stop preview") : NSLocalizedString("sound.preview", comment: "preview sound")) {
            preview.toggle(selection: selection)
        }
        .buttonStyle(.bordered)
        .tint(active ? .red : IgnidoTheme.ember)
    }
}

private struct AlarmSoundSelectionView: View {
    @Binding var selection: String
    @ObservedObject private var preview = IgnidoAlarmSoundPreview.shared

    var body: some View {
        List {
            Section {
                ForEach(IgnidoAlarmSoundCatalog.options) { option in
                    soundRow(id: option.id)
                }
                if IgnidoAlarmSoundCatalog.isCustom(selection) {
                    soundRow(id: selection)
                }
            } footer: {
                Text(NSLocalizedString("sound.selection.help", comment: "sound selection help"))
                    .foregroundStyle(IgnidoTheme.secondaryText)
            }
        }
        .scrollContentBackground(.hidden)
        .background(IgnidoTheme.background)
        .navigationTitle(NSLocalizedString("sound.section", comment: "alarm sound section"))
        .navigationBarTitleDisplayMode(.inline)
        .onDisappear { preview.stop() }
    }

    @ViewBuilder
    private func soundRow(id: String) -> some View {
        let normalized = IgnidoAlarmSoundCatalog.normalizedSelection(id)
        let option = IgnidoAlarmSoundCatalog.option(for: normalized)
        let selected = IgnidoAlarmSoundCatalog.normalizedSelection(selection) == normalized

        HStack(spacing: 12) {
            Button {
                preview.stop()
                selection = normalized
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(selected ? IgnidoTheme.ember : IgnidoTheme.secondaryText)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(IgnidoAlarmSoundCatalog.displayName(for: normalized))
                            .foregroundStyle(IgnidoTheme.text)
                        Text(NSLocalizedString(option.detailKey, comment: "alarm sound detail"))
                            .font(.caption)
                            .foregroundStyle(IgnidoTheme.secondaryText)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if option.fileName != nil {
                Button {
                    if !selected {
                        selection = normalized
                    }
                    preview.toggle(selection: normalized)
                } label: {
                    Image(systemName: preview.isPlaying(normalized) ? "stop.fill" : "play.fill")
                        .frame(width: 32, height: 32)
                }
                .buttonStyle(.bordered)
                .tint(preview.isPlaying(normalized) ? .red : IgnidoTheme.ember)
                .accessibilityLabel(preview.isPlaying(normalized) ? NSLocalizedString("sound.stopPreview", comment: "stop preview") : NSLocalizedString("sound.preview", comment: "preview sound"))
            }
        }
        .padding(.vertical, 4)
    }
}
