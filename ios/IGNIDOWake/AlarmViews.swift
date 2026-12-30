import SwiftUI

private func ignidoAutoStopText(_ seconds: Int) -> String {
    if seconds <= 0 { return AppText.localized("オフ") }
    if seconds % 60 == 0 { return AppText.format("%d分", seconds / 60) }
    return AppText.format("%d秒", seconds)
}

import UniformTypeIdentifiers
import AlarmKit

private struct WeeklyAlarmStrip: View {
    let alarms: [WakeAlarm]
    private func summary(day: Date, now: Date) -> [Date] {
        let cal = Calendar.current
        let start = max(now, cal.startOfDay(for: day).addingTimeInterval(-1))
        return alarms.compactMap { alarm -> Date? in
            guard alarm.enabled, let at = alarm.nextFireDate(after: alarm.weekdays.isEmpty ? now : start),
                  cal.isDate(at, inSameDayAs: day) else { return nil }
            return at
        }.sorted()
    }
    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { tick in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(0..<7, id: \.self) { offset in
                        if let day = Calendar.current.date(byAdding: .day, value: offset, to: tick.date) {
                            let times = summary(day: day, now: tick.date)
                            NavigationLink {
                                AlarmAgendaView(selected: day)
                            } label: {
                                VStack(spacing: 6) {
                                    Text(offset == 0 ? "今日" : day.formatted(.dateTime.day().weekday())).font(.caption)
                                    Text(times.first?.formatted(.dateTime.hour().minute()) ?? "—").font(.subheadline.monospacedDigit().bold())
                                }
                                .frame(minWidth: 62, minHeight: 60)
                                .background(IgnidoTheme.ember.opacity(offset == 0 ? 0.20 : 0.07), in: RoundedRectangle(cornerRadius: 12))
                            }
                            .buttonStyle(.plain)
                            .accessibilityValue("\(times.count)件")
                        }
                    }
                }
            }
        }
    }
}

struct AlarmListView: View {
    @EnvironmentObject private var store: AlarmStore
    @EnvironmentObject private var streakStore: StreakStore
    @EnvironmentObject private var streakParityStore: StreakParityStore
    @State private var showingAdd = false
    @State private var showingSettings = false
    @State private var cancelTargets: [WakeAlarm] = []
    @State private var pendingRemoval: WakeAlarm?
    @State private var alarmQuery = ""
    @State private var filter: Filter = .all

    private enum Filter: String, CaseIterable {
        case all = "すべて", enabled = "オン", disabled = "オフ", fixed = "日付指定"
        case repeatDays = "繰り返し", once = "日付なしの1回", challenge = "ミッションあり", snoozing = "スヌーズ中"
    }

    private var visibleAlarms: [WakeAlarm] {
        let words = alarmQuery.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        let now = Date()
        return store.alarms.filter { alarm in
            switch filter {
            case .all: break
            case .enabled: if !alarm.enabled { return false }
            case .disabled: if alarm.enabled { return false }
            case .fixed: if alarm.fixedDate == nil { return false }
            case .repeatDays: if alarm.weekdays.isEmpty { return false }
            case .once: if !alarm.weekdays.isEmpty || alarm.fixedDate != nil { return false }
            case .challenge: if alarm.mission == .none { return false }
            case .snoozing: if !store.isSystemAlarmSnoozing(id: alarm.id) { return false }
            }
            let text = [alarm.label, alarm.timeText, alarm.timeText.replacingOccurrences(of: ":", with: ""),alarm.repeatText].joined(separator: " ")
            return words.allSatisfy { text.localizedCaseInsensitiveContains($0) }
        }.sorted { left, right in
            let a = left.enabled ? left.nextFireDate(after: now) ?? .distantFuture : .distantFuture
            let b = right.enabled ? right.nextFireDate(after: now) ?? .distantFuture : .distantFuture
            return a == b ? left.timeText < right.timeText : a < b
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                IgnidoScreenBackground()
                List {
                    Section {
                        if !store.registrationSnapshotReady && store.authorizationState == .authorized && store.alarms.contains(where: { $0.enabled }) {
                            Button { store.refreshSystemState() } label: {
                                Label("本体の予約状況を再確認",systemImage:"arrow.clockwise")
                            }
                        }
                        if let next = store.nextRegisteredAlarm {
                            NavigationLink {
                                AlarmEditorView(existing: next.0)
                            } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(store.snoozingAlarms.isEmpty ? "次のアラーム" : "次の通常アラーム").font(.caption.weight(.semibold))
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
                        WeeklyAlarmStrip(alarms: store.alarms)
                        NavigationLink { WakeWeekReview() } label: {
                            Label("7日間の起床・就寝目安", systemImage: "moon.stars")
                        }
                        NavigationLink("日付別の予定") { AlarmAgendaView() }
                        NavigationLink("明日のアラーム") { AlarmAgendaView(tomorrow: true) }
                    }
                    .listRowBackground(IgnidoTheme.surface)
                    if !store.missingRegistrations.isEmpty {
                        Section {
                            ForEach(store.missingRegistrations) { item in
                                Text(item.timeText + "　" + item.displayLabel).monospacedDigit()
                            }
                            Button(store.restoringRegistrations ? "登録中…" : "未登録のアラームを再登録") {
                                Task { await store.restoreMissingEnabledAlarms() }
                            }.disabled(store.restoringRegistrations)
                        } header: { Text("本体に未登録のアラーム") } footer: {
                            Text("アプリ内の設定と本体の予約に差があります。日時を確認してください。")
                        }
                    }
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
                                Button("すべて取消") { cancelTargets = store.snoozingAlarms }
                                    .buttonStyle(.borderless)
                                    .foregroundStyle(IgnidoTheme.ember)
                            }
                        }
                        .listRowBackground(IgnidoTheme.surface)
                    }
                    Section {
                        let shown = visibleAlarms
                        if store.alarms.count > 1 || !alarmQuery.isEmpty || filter != .all {
                            HStack {
                                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                                TextField("名前・時刻で検索",text: $alarmQuery)
                                    .autocorrectionDisabled()
                                if !alarmQuery.isEmpty {
                                    Button { alarmQuery = "" } label: { Image(systemName: "xmark.circle.fill") }
                                        .buttonStyle(.borderless).accessibilityLabel("検索をクリア")
                                }
                            }
                            Picker("表示するアラーム （\(shown.count)件）",selection: $filter) {
                                ForEach(Filter.allCases, id: \.self) { type in Text(type.rawValue).tag(type) }
                            }
                            if shown.isEmpty {
                                Button("絞り込みを解除") { filter = .all; alarmQuery = "" }
                            }
                        }
                        ForEach(shown) { alarm in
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
                                        Button("取消") { cancelTargets = [alarm] }
                                            .buttonStyle(.borderless)
                                            .foregroundStyle(IgnidoTheme.ember)
                                    }
                                    .padding(.vertical, 9)
                                }
                            }
                            .listRowBackground(IgnidoTheme.background)
                            .listRowSeparator(.visible)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(role: .destructive) {
                                    pendingRemoval = alarm
                                } label: {
                                    Label("削除", systemImage: "trash")
                                }
                            }
                            .contextMenu {
                                Button(role: .destructive) {
                                    pendingRemoval = alarm
                                } label: {
                                    Label("削除", systemImage: "trash")
                                }
                            }
                            .accessibilityAction(named: "削除") {
                                pendingRemoval = alarm
                            }
                        }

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
            .onAppear { store.refreshSystemState() }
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
            .alert("スヌーズを取り消しますか？", isPresented: Binding(
                get: { !cancelTargets.isEmpty }, set: { if !$0 { cancelTargets = [] } }
            ), presenting:cancelTargets) { targets in
                Button("取り消す",role:.destructive) {
                    Task { for alarm in targets { await store.cancelSnooze(alarm) } }
                }
                Button("戻る",role:.cancel) {}
            } message: { targets in
                Text(targets.map { $0.timeText }.joined(separator:" / ") + " のスヌーズを取り消します。起床記録はつきません。")
            }
            .confirmationDialog("アラームを削除しますか？", isPresented: Binding(
                get: { pendingRemoval != nil }, set: { if !$0 { pendingRemoval = nil } }
            ), titleVisibility: .visible, presenting: pendingRemoval) { target in
                Button("削除", role: .destructive) { store.delete(target) }
                Button("取消", role: .cancel) {}
            } message: { target in
                Text(String(format: "%02d:%02d   %@",target.hour,target.minute,target.label))
            }
        }
    }
}

private struct WakeWeekReview: View {
    @EnvironmentObject private var store: AlarmStore
    @AppStorage("ignido.wake.rest.minutes") private var minutes = 480
    @AppStorage("ignido.wake.rest.prep") private var prep = 20
    @State private var offset = 0
    private var calendar: Calendar { .autoupdatingCurrent }

    private func upcoming(_ day: Date, now: Date) -> [Date] {
        let start = max(now, calendar.startOfDay(for:day).addingTimeInterval(-1))
        return store.alarms.filter(\.enabled).compactMap { alarm -> Date? in
            guard let date = alarm.nextFireDate(after: alarm.weekdays.isEmpty ? now : start),
                  date > now, calendar.isDate(date, inSameDayAs:day) else { return nil }
            return date
        }.sorted()
    }

    private func entry(_ day: Date, now: Date) -> some View {
        let dates = upcoming(day, now:now)
        let close = zip(dates, dates.dropFirst()).filter { pair in pair.1.timeIntervalSince(pair.0) < 600 }.count
        return NavigationLink { AlarmAgendaView(selected:day) } label: {
            VStack(alignment:.leading,spacing:6) {
                HStack {
                    Text(day.formatted(.dateTime.month().day().weekday())).font(.headline)
                    Spacer()
                    if let first = dates.first {
                        Text(first.formatted(.dateTime.hour().minute())).font(.title2.bold().monospacedDigit())
                    } else { Text("予定なし").foregroundStyle(.secondary) }
                }
                if let first = dates.first {
                    let bed = first.addingTimeInterval(-Double(minutes)*60)
                    let prepare = bed.addingTimeInterval(-Double(prep)*60)
                    Text("準備 \(short(prepare, day))　就寝 \(short(bed, day))").font(.subheadline.monospacedDigit())
                    if dates.count > 1 { Text("全\(dates.count)件　" + dates.dropFirst().prefix(4).map { $0.formatted(.dateTime.hour().minute()) }.joined(separator:" · ")).font(.caption).foregroundStyle(.secondary) }
                    if close > 0 { Label("10分未満の間隔が\(close)か所",systemImage:"exclamationmark.circle").font(.caption).foregroundStyle(.orange) }
                    if prepare <= now { Text(bed <= now ? "就寝目安を過ぎています" : "就寝準備の時間です").font(.caption).foregroundStyle(IgnidoTheme.ember) }
                }
            }.padding(.vertical,4)
        }
    }

    private func short(_ date:Date, _ day:Date) -> String {
        (calendar.isDate(date,inSameDayAs:day) ? "" : "前日") + date.formatted(.dateTime.hour().minute())
    }

    var body: some View {
        List {
            Section {
                Stepper("睡眠 \(minutes/60)時間\(minutes%60)分",value:$minutes,in:60...900,step:15)
                Stepper("就寝準備 \(prep)分",value:$prep,in:0...180,step:5)
            } footer: { Text("各日の最初の予定から逆算します。アラームは変更されません。") }
            Section {
                Picker("期間",selection:$offset) {
                    Text("今日から").tag(0)
                    Text("7日後から").tag(7)
                }.pickerStyle(.segmented)
                TimelineView(.periodic(from:.now,by:60)) { context in
                    VStack(spacing:12) {
                        ForEach(0..<7,id:\.self) { i in
                            if let date = calendar.date(byAdding:.day,value:offset+i,to:context.date) {
                                entry(date,now:context.date).buttonStyle(.plain)
                                if i < 6 { Divider() }
                            }
                        }
                    }
                }
            }
        }.navigationTitle("起床と就寝").navigationBarTitleDisplayMode(.inline)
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
    @State private var savedSnooze = 5
    @State private var planningArrival = false
    @State private var relativeSheet = false
    @AppStorage("ignido.wake.relative.delay") private var relativeDelay = 20
    private var relativeTarget: Date {
        Calendar.current.dateInterval(of:.minute,for:Date())!.start.addingTimeInterval(TimeInterval(max(1,min(720,relativeDelay))*60))
    }
    private var relativeEditor: some View {
        NavigationStack {
            VStack(spacing:16) {
                TimelineView(.periodic(from:.now,by:15)) { _ in
                    Text(relativeTarget.formatted(.dateTime.month().day().weekday().hour().minute()))
                        .font(.title.bold().monospacedDigit())
                }
                Picker("今から",selection:$relativeDelay) {
                    ForEach(1...720,id:\.self) { value in Text("\(value)分後").tag(value) }
                }.pickerStyle(.wheel)
                HStack {
                    ForEach([10,20,30,60,90],id:\.self) { n in
                        Button("\(n)") { relativeDelay = n }.buttonStyle(.bordered)
                    }
                }
                Text("1分単位で指定します。時刻を確認して保存してください。").font(.footnote).foregroundStyle(.secondary)
            }.padding().navigationTitle("今からの時間").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button("閉じる") { relativeSheet = false } }
                ToolbarItem(placement:.confirmationAction) {
                    Button("時刻を反映") {
                        let target = relativeTarget
                        scheduledDay = target
                        time = target
                        draft.weekdays.removeAll()
                        draft.enabled = true
                        usesScheduledDay = true
                        relativeSheet = false
                    }
                }
            }
        }
    }
    @State private var confirmRemoval = false
    @State private var scheduledDay: Date
    @State private var usesScheduledDay: Bool
    @State private var dateError = false
    @State private var savingAlarm = false
    @State private var registrationProblem: String?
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
        _savedSnooze = State(initialValue:alarm.snoozeMinutes > 0 ? alarm.snoozeMinutes : 5)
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
                Button { planningArrival = true } label: {
                    Label("到着時刻から逆算", systemImage: "arrow.uturn.backward.circle")
                }
                if isNew {
                    Button { relativeSheet = true } label: { Label("今から何分後に鳴らす",systemImage:"clock.badge") }
                        .sheet(isPresented:$relativeSheet) { relativeEditor }
                }
                if let warning = nearbyAlarm {
                    Label(warning, systemImage: "exclamationmark.triangle").font(.footnote).foregroundStyle(.orange)
                }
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
                Toggle("スヌーズを使う",isOn:Binding(get:{ draft.snoozeMinutes > 0 },set:{ enabled in
                    if !enabled { savedSnooze = max(1,draft.snoozeMinutes) }
                    draft.snoozeMinutes = enabled ? savedSnooze : 0
                }))
                if draft.snoozeMinutes > 0 {
                    Stepper(AppText.format("%d分", draft.snoozeMinutes), value: $draft.snoozeMinutes, in: 1...60)
                    HStack {
                        ForEach([3,5,10,15],id:\.self) { minutes in
                            Button("\(minutes)分") { draft.snoozeMinutes = minutes }
                                .buttonStyle(.bordered).tint(minutes == draft.snoozeMinutes ? IgnidoTheme.ember : Color.secondary)
                        }
                    }
                }
                if draft.snoozeMinutes > 0, let next = Calendar.current.date(byAdding: .minute, value: draft.snoozeMinutes, to: time) {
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
                        confirmRemoval = true
                    }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(IgnidoTheme.background)
        .foregroundStyle(IgnidoTheme.text)
        .tint(IgnidoTheme.ember)
        .navigationTitle(isNew ? "アラームを追加" : "アラーム設定")
        .disabled(savingAlarm)
        .interactiveDismissDisabled(savingAlarm)
        .alert("予約を確認してください", isPresented:Binding(get:{registrationProblem != nil},set:{ if !$0 {registrationProblem=nil} })) {
            Button("編集に戻る",role:.cancel) {}
        } message: { Text(registrationProblem ?? "") }
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(true)
        .confirmationDialog("このアラームを削除しますか？", isPresented: $confirmRemoval, titleVisibility: .visible) {
            Button("削除", role: .destructive) { store.delete(draft); dismiss() }
            Button("取消", role: .cancel) {}
        }
        .sheet(isPresented: $planningArrival) {
            ArrivalPlanner(day: usesScheduledDay ? scheduledDay : nil) { result in
                draft.weekdays.removeAll()
                draft.enabled = true
                time = result
                scheduledDay = result
                usesScheduledDay = true
            }
        }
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
                Button(savingAlarm ? "登録中…" : "保存") { save() }.disabled(savingAlarm)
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

    private var nearbyAlarm: String? {
        guard draft.enabled else { return nil }
        let calendar = Calendar.autoupdatingCurrent
        let now = Date()
        var candidate = draft
        candidate.hour = calendar.component(.hour, from: time)
        candidate.minute = calendar.component(.minute, from: time)
        candidate.fixedDate = nil
        if usesScheduledDay {
            candidate.weekdays.removeAll()
            guard let at = calendar.date(bySettingHour: candidate.hour, minute: candidate.minute, second: 0, of: scheduledDay, matchingPolicy: .strict),
                  calendar.isDate(at, inSameDayAs: scheduledDay) else { return nil }
            candidate.fixedDate = at
        }
        guard let at = candidate.nextFireDate(after: now) else { return nil }
        let start = max(now, at.addingTimeInterval(-601))
        var nearest: Date?
        for other in store.alarms where other.id != draft.id && other.enabled {
            let next = other.nextFireDate(after: other.weekdays.isEmpty ? now : start)
            guard let next, abs(next.timeIntervalSince(at)) <= 600 else { continue }
            if next == at { return "同じ時刻に別の予約があります" }
            if abs(next.timeIntervalSince(at)) < abs((nearest ?? .distantFuture).timeIntervalSince(at)) { nearest = next }
        }
        return nearest.map { "近い時刻に別の予約  " + $0.formatted(.dateTime.hour().minute()) }
    }

    private func save() {
        guard !savingAlarm else { return }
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
        savingAlarm = true
        Task {
            let registered: Bool
            if isNew { registered = await store.add(draft) } else { registered = await store.update(draft) }
            savingAlarm = false
            if registered { dismiss() }
            else { registrationProblem = store.lastError ?? "予約されていません。もう一度保存してください。" }
        }
    }
}


private struct ArrivalPlanner: View {
    @Environment(\.dismiss) private var dismiss
    @State private var arrival: Date
    @State private var ready: Int
    @State private var travel: Int
    @State private var extra: Int
    let apply: (Date) -> Void

    init(day: Date?, apply: @escaping (Date) -> Void) {
        let defaults = UserDefaults.standard
        let calendar = Calendar.current
        let base = day ?? calendar.date(byAdding: .day, value: 1, to: Date()) ?? Date()
        let minutes = defaults.object(forKey: "arrival.minutes") as? Int ?? 540
        _arrival = State(initialValue: calendar.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: base) ?? base)
        _ready = State(initialValue: defaults.object(forKey: "arrival.ready") as? Int ?? 30)
        _travel = State(initialValue: defaults.object(forKey: "arrival.travel") as? Int ?? 30)
        _extra = State(initialValue: defaults.object(forKey: "arrival.extra") as? Int ?? 10)
        self.apply = apply
    }

    var body: some View {
        let leave = arrival.addingTimeInterval(-Double(travel + extra) * 60)
        let wake = leave.addingTimeInterval(-Double(ready) * 60)
        let calendar = Calendar.autoupdatingCurrent
        let projected = calendar.date(bySettingHour: calendar.component(.hour, from: wake), minute: calendar.component(.minute, from: wake), second: 0, of: wake)
        let ambiguous = projected.map { abs($0.timeIntervalSince(wake)) >= 60 } ?? true
        NavigationStack {
            Form {
                Section("到着予定") {
                    DatePicker("到着", selection: $arrival, displayedComponents: [.date, .hourAndMinute])
                    Stepper("支度  \(ready)分", value: $ready, in: 0...1440)
                    Stepper("移動  \(travel)分", value: $travel, in: 0...1440)
                    Stepper("余裕  \(extra)分", value: $extra, in: 0...1440)
                }
                Section {
                    LabeledContent("起床", value: wake.formatted(.dateTime.month().day().hour().minute())).foregroundStyle(IgnidoTheme.ember)
                    LabeledContent("出発", value: leave.formatted(.dateTime.month().day().hour().minute()))
                    if ambiguous { Text("時刻変更に重なるため、別の時刻を選んでください").foregroundStyle(.red) }
                    else if wake <= Date() { Text("起床時刻が過ぎています").foregroundStyle(.red) }
                } footer: {
                    Text("指定日の1回だけに変更します。アラーム画面で保存するまで予約は変わりません。")
                }
            }
            .navigationTitle("到着時刻から逆算")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("反映") {
                        guard wake > Date(), !ambiguous else { return }
                        let defaults = UserDefaults.standard
                        defaults.set(calendar.component(.hour, from: arrival)*60 + calendar.component(.minute, from: arrival), forKey: "arrival.minutes")
                        defaults.set(ready, forKey: "arrival.ready")
                        defaults.set(travel, forKey: "arrival.travel")
                        defaults.set(extra, forKey: "arrival.extra")
                        apply(wake)
                        dismiss()
                    }.disabled(wake <= Date() || ambiguous)
                }
            }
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
