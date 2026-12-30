import SwiftUI
import Combine
import UniformTypeIdentifiers
import UIKit
import WebKit
import MapKit

struct TimerView: View {
    @EnvironmentObject private var store: TimerStore
    @State private var hours = 0
    @State private var minutes = 5
    @State private var seconds = 0
    @State private var displayMode = 0
    @State private var fullScreen = false
    @State private var importingMedia = false
    @State private var showMedia = false
    @State private var importError: String?
    private let ticker = Timer.publish(every: 0.2, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 24) {
                    Group {
                        if displayMode == 0 {
                            Text(formatDuration(store.remaining))
                                .font(.system(size: 58, weight: .light, design: .rounded)).monospacedDigit()
                        } else {
                            IgnidoProgressFace(remaining: store.remaining, total: max(store.originalDuration, store.remaining, 1))
                                .frame(width: 240, height: 240)
                        }
                    }
                    .contentShape(Rectangle())
                    .onTapGesture { displayMode = displayMode == 0 ? 1 : 0 }
                    .onLongPressGesture { fullScreen = true }

                    if !store.running && !store.paused {
                        HStack(spacing: 8) {
                            NumberField(title: "時", value: $hours, range: 0...99)
                            NumberField(title: "分", value: $minutes, range: 0...59)
                            NumberField(title: "秒", value: $seconds, range: 0...59)
                        }
                        HStack {
                            ForEach([1,3,5,10], id: \.self) { n in
                                Button(AppText.format("%d分", n)) { hours = 0; minutes = n; seconds = 0 }.buttonStyle(.bordered)
                            }
                        }
                    }

                    if store.running, let end = store.endDate {
                        Text(AppText.format("終了予定 %@", end.formatted(date: .omitted, time: .shortened))).foregroundStyle(.secondary)
                    }

                    HStack(spacing: 16) {
                        if store.running {
                            Button("一時停止") { store.pause() }.buttonStyle(.borderedProminent)
                        } else if store.paused {
                            Button("再開") { Task { await store.resume() } }.buttonStyle(.borderedProminent)
                        } else {
                            Button("開始") { Task { await start() } }.buttonStyle(.borderedProminent)
                        }
                        Button("リセット") { store.reset() }.buttonStyle(.bordered)
                    }

                    Divider()
                    VStack(alignment: .leading, spacing: 12) {
                        Text("終了時の動画 / 音声").font(.headline)
                        HStack {
                            Text(store.mediaFileName == nil ? "標準アラーム" : "カスタムメディア")
                            Spacer()
                            Button("選択") { importingMedia = true }
                        }
                        if store.mediaFileName != nil {
                            Button("選択を解除", role: .destructive) { store.mediaFileName = nil }
                        }
                        Text("埋め込み字幕トラックがある動画はAVKitの字幕機能で表示します。")
                            .font(.caption).foregroundStyle(.secondary)
                        if let importError { Text(importError).font(.caption).foregroundStyle(.red) }
                        if let error = store.lastError { Text(error).font(.caption).foregroundStyle(.red) }
                    }
                    Spacer(minLength: 30)
                }.padding()
            }
            .navigationTitle("タイマー")
        }
        .fileImporter(isPresented: $importingMedia, allowedContentTypes: [.movie,.audio], allowsMultipleSelection: false) { result in
            do {
                guard let url = try result.get().first else { return }
                store.mediaFileName = try MediaLibrary.importFile(from: url); importError = nil
            } catch { importError = error.localizedDescription }
        }
        .fullScreenCover(isPresented: $fullScreen) {
            FullTimerView(displayMode: $displayMode)
        }
        .onReceive(ticker) { _ in
            _ = store.remaining
        }
    }

    private func start() async {
        let total = TimeInterval(hours * 3600 + minutes * 60 + seconds)
        await store.start(seconds: total)
    }
}

private struct NumberField: View {
    let title: String
    @Binding var value: Int
    let range: ClosedRange<Int>
    var body: some View {
        VStack {
            TextField("0", value: $value, format: .number).keyboardType(.numberPad).multilineTextAlignment(.center)
                .font(.title2.monospacedDigit()).padding(10).background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12))
            Text(title).font(.caption).foregroundStyle(.secondary)
        }
        .onChange(of: value) { _, newValue in value = min(max(newValue, range.lowerBound), range.upperBound) }
    }
}

private struct FullTimerView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: TimerStore
    @Binding var displayMode: Int
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 30) {
                Group {
                    if displayMode == 0 {
                        TimelineView(.periodic(from: .now, by: 0.1)) { _ in
                            Text(formatDuration(store.remaining)).font(.system(size: 78, weight: .light, design: .rounded)).monospacedDigit().foregroundStyle(.white)
                        }
                    } else {
                        TimelineView(.periodic(from: .now, by: 0.1)) { _ in
                            IgnidoProgressFace(remaining: store.remaining, total: max(store.originalDuration, 1)).frame(width: 320, height: 320)
                        }
                    }
                }.onTapGesture { displayMode = displayMode == 0 ? 1 : 0 }
                Button("閉じる") { dismiss() }.buttonStyle(.borderedProminent)
            }
        }
    }
}

private struct LapStatsView: View {
    let laps: [StopwatchLap]
    @State private var copied = false

    var body: some View {
        let average = laps.reduce(0.0) { $0 + $1.lap } / Double(max(1,laps.count))
        let fastest = laps.min { $0.lap < $1.lap }
        VStack(alignment: .leading,spacing: 6) {
            Text("平均　"+formatStopwatch(average)).monospacedDigit()
            if let fastest {
                Text("最速　"+formatStopwatch(fastest.lap)+"  ·  #"+String(fastest.index))
                    .monospacedDigit().foregroundStyle(IgnidoTheme.ember)
            }
            Button {
                let rows = laps.map { lap in
                    String(lap.index)+"\t"+formatStopwatch(lap.lap)+"\t"+formatStopwatch(lap.total)
                }
                UIPasteboard.general.string = (["ラップ\t区間\t合計"] + rows).joined(separator:"\n")
                copied = true
            } label: {
                Label(copied ? "コピーしました" : "ラップ一覧をコピー", systemImage: copied ? "checkmark" : "doc.on.doc")
            }.buttonStyle(.bordered)
        }.onChange(of: laps.count) { _,_ in copied = false }
    }
}

struct StopwatchView: View {
    @State private var resetPrompt = false
    @EnvironmentObject private var store: StopwatchStore
    @State private var displayMode = 0
    @State private var fullScreen = false
    @State private var showTimeLog = false
    @State private var importRequest: TimeLogImportRequest?

    var body: some View {
        NavigationStack {
            VStack(spacing: 20) {
                Group {
                    if displayMode == 0 {
                        TimelineView(.periodic(from: .now, by: 0.02)) { _ in
                            Text(formatStopwatch(store.elapsed)).font(.system(size: 54, weight: .light, design: .rounded)).monospacedDigit()
                        }
                    } else {
                        TimelineView(.periodic(from: .now, by: 0.02)) { _ in
                            IgnidoStopwatchFace(elapsed: store.elapsed).frame(width: 250, height: 250)
                        }
                    }
                }
                .contentShape(Rectangle()).onTapGesture { displayMode = displayMode == 0 ? 1 : 0 }.onLongPressGesture { fullScreen = true }

                HStack(spacing: 14) {
                    Button(store.running ? "停止" : (store.accumulated > 0 ? "再開" : "開始")) { store.toggle() }.buttonStyle(.borderedProminent)
                    Button("ラップ") { store.lap() }.buttonStyle(.bordered).disabled(!store.running)
                    Button("リセット") {
                        if store.running || !store.laps.isEmpty { resetPrompt = true } else { store.reset() }
                    }.buttonStyle(.bordered)
                    .confirmationDialog("計測とラップをリセットしますか？",isPresented:$resetPrompt,titleVisibility:.visible) {
                        Button("リセット",role:.destructive) { store.reset() }
                        Button("取消",role:.cancel) {}
                    }
                }

                HStack(spacing: 10) {
                    Button {
                        let duration = store.elapsed
                        guard !store.running, duration > 0 else { return }
                        importRequest = TimeLogImportRequest(title: "ストップウォッチ", duration: duration, end: store.importEnd())
                    } label: {
                        Label("時間記録に追加", systemImage: "plus.circle")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(store.running || store.elapsed <= 0)

                    Button { showTimeLog = true } label: { Image(systemName: "folder") }
                        .buttonStyle(.bordered)
                        .accessibilityLabel("時間記録を開く")
                }

                List {
                    if !store.laps.isEmpty { LapStatsView(laps: store.laps) }
                    ForEach(store.laps.reversed()) { lap in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(AppText.format("ラップ %d", lap.index))
                                Text(formatStopwatch(lap.lap)).monospacedDigit()
                                if lap.index >= 2, store.laps.indices.contains(lap.index-2) {
                                    let delta = lap.lap - store.laps[lap.index-2].lap
                                    Text("前周差 " + (delta<0 ? "−" : delta>0 ? "+" : "±") + formatStopwatch(abs(delta)))
                                        .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Text(formatStopwatch(lap.total)).monospacedDigit().foregroundStyle(.secondary)
                            Button {
                                importRequest = TimeLogImportRequest(title: AppText.format("ラップ %d", lap.index), duration: lap.lap, end: store.importEnd(for: lap))
                            } label: { Image(systemName: "plus.circle") }
                                .buttonStyle(.plain)
                                .accessibilityLabel("このラップを時間記録に追加")
                        }
                    }
                }.listStyle(.plain)
            }
            .padding(.top, 24)
            .navigationTitle("ストップウォッチ")
        }
        .fullScreenCover(isPresented: $fullScreen) { FullStopwatchView(displayMode: $displayMode) }
        .fullScreenCover(isPresented: $showTimeLog) { TimeLogView() }
        .sheet(item: $importRequest) { TimeLogImportSheet(request: $0) }
    }
}

private struct FullStopwatchView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: StopwatchStore
    @Binding var displayMode: Int
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            VStack(spacing: 30) {
                Group {
                    if displayMode == 0 {
                        TimelineView(.periodic(from: .now, by: 0.02)) { _ in Text(formatStopwatch(store.elapsed)).font(.system(size: 76, weight: .light, design: .rounded)).monospacedDigit().foregroundStyle(.white) }
                    } else {
                        TimelineView(.periodic(from: .now, by: 0.02)) { _ in IgnidoStopwatchFace(elapsed: store.elapsed).frame(width: 330, height: 330) }
                    }
                }.onTapGesture { displayMode = displayMode == 0 ? 1 : 0 }
                Button("閉じる") { dismiss() }.buttonStyle(.borderedProminent)
            }
        }
    }
}

private struct WorldTimePlanner: View {
    @EnvironmentObject private var store: WorldClockStore
    @Environment(\.dismiss) private var dismiss
    @State private var instant = Date()
    @State private var reference = TimeZone.current.identifier
    private var zone: TimeZone { TimeZone(identifier: reference) ?? .current }

    private func formatted(_ target: TimeZone) -> String {
        let f = DateFormatter()
        f.timeZone = target
        f.dateFormat = store.use24Hour ? "M/d EEE  HH:mm" : "M/d EEE  h:mm a"
        return f.string(from:instant)
    }
    private func line(_ name:String, _ target:TimeZone) -> some View {
        let diff = (target.secondsFromGMT(for:instant) - zone.secondsFromGMT(for:instant))/60
        return Button {
            reference = target.identifier
        } label: {
            VStack(alignment:.leading,spacing:5) {
                HStack {
                    Text(name).font(.headline)
                    Spacer()
                    if reference == target.identifier { Image(systemName:"checkmark.circle.fill") }
                }
                Text(formatted(target)).font(.title3.monospacedDigit().weight(.semibold))
                if diff != 0 {
                    Text(String(format:"%@%d:%02d",diff < 0 ? "−" : "+",abs(diff)/60,abs(diff)%60)).foregroundStyle(.secondary).font(.caption.monospacedDigit())
                }
            }.foregroundStyle(.primary)
        }
    }

    private var shareText: String {
        (["現在地  " + formatted(.current)] + store.items.compactMap { item -> String? in
            guard let zone = TimeZone(identifier:item.timeZoneIdentifier) else { return nil }
            return item.displayName + "  " + formatted(zone)
        }).joined(separator:"\n")
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    DatePicker("基準日時",selection:$instant,displayedComponents:[.date,.hourAndMinute]).environment(\.timeZone,zone)
                    HStack {
                        Button("−1時間") { instant = instant.addingTimeInterval(-3600) }
                        Spacer()
                        Button("今") { instant = Date() }
                        Spacer()
                        Button("＋1時間") { instant = instant.addingTimeInterval(3600) }
                    }.buttonStyle(.borderless)
                } header: { Text(zone.identifier) } footer: { Text("都市を選ぶと、その都市の現地時間で日時を指定できます。") }
                Section {
                    line("現在地",.current)
                    ForEach(store.items) { item in
                        if let target = TimeZone(identifier:item.timeZoneIdentifier) { line(item.displayName,target) }
                    }
                }
            }.navigationTitle("時差を調べる").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) { Button("閉じる") { dismiss() } }
                    ToolbarItem(placement:.primaryAction) { ShareLink(item:shareText) }
                }
        }
    }
}

struct WorldClockView: View {
    @State private var planning = false
    @EnvironmentObject private var store: WorldClockStore
    @State private var showAdd = false
    @State private var enlarged: WorldClockItem?
    @State private var showClockSettings = false
    @AppStorage("ignido.worldclock.overview.v201") private var overviewMode = true

    var body: some View {
        NavigationStack {
            Group {
                if overviewMode {
                    WorldClockOverviewGrid(enlarged: $enlarged)
                } else {
                    List {
                        Section {
                            Picker("表示", selection: $store.displayMode) {
                                Text("デジタル").tag(0); Text("アナログ").tag(1); Text("両方").tag(2)
                            }.pickerStyle(.segmented)
                            Toggle("24時間表示", isOn: $store.use24Hour)
                        }
                        Section {
                            ForEach(store.items) { item in
                                WorldClockRow(item: item)
                                    .contentShape(Rectangle())
                                    .onTapGesture { store.displayMode = (store.displayMode + 1) % 3 }
                                    .onLongPressGesture { enlarged = item }
                            }.onDelete(perform: store.remove)
                        }
                    }
                }
            }
            .navigationTitle("世界時計")
            .sheet(isPresented:$planning) { WorldTimePlanner() }
            .toolbar {
                ToolbarItem(placement:.topBarLeading) {
                    Button("時差") { planning = true }.accessibilityLabel("時差を調べる")
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        overviewMode.toggle()
                    } label: {
                        Image(systemName: overviewMode ? "list.bullet" : "rectangle.grid.2x2.fill")
                    }
                    .accessibilityLabel(overviewMode ? "詳細表示に切り替え" : "一覧表示に切り替え")
                    Button { showClockSettings = true } label: { Image(systemName: "gearshape.fill") }
                    Button { showAdd = true } label: { Image(systemName: "plus") }
                }
            }
        }
        .sheet(isPresented: $showAdd) { AddTimeZoneView() }
        .sheet(isPresented: $showClockSettings) { ClockSettingsView() }
        .fullScreenCover(item: $enlarged) { item in FullWorldClockView(item: item) }
    }
}

private struct WorldClockOverviewGrid: View {
    @EnvironmentObject private var store: WorldClockStore
    @Binding var enlarged: WorldClockItem?

    var body: some View {
        GeometryReader { geo in
            let count = max(store.items.count, 1)
            let columns = columnCount(for: count)
            let rows = max(1, Int(ceil(Double(count) / Double(columns))))
            let spacing: CGFloat = rows >= 6 ? 4 : 7
            let horizontalPadding: CGFloat = columns >= 4 ? 6 : 10
            let verticalPadding: CGFloat = rows >= 6 ? 5 : 9
            let availableHeight = max(1, geo.size.height - verticalPadding * 2 - spacing * CGFloat(max(0, rows - 1)))
            let cellHeight = max(24, availableHeight / CGFloat(rows))
            let gridColumns = Array(repeating: GridItem(.flexible(minimum: 1), spacing: spacing), count: columns)

            LazyVGrid(columns: gridColumns, alignment: .center, spacing: spacing) {
                ForEach(store.items) { item in
                    WorldClockOverviewCell(item: item, columns: columns, cellHeight: cellHeight)
                        .frame(height: cellHeight)
                        .contentShape(Rectangle())
                        .onTapGesture { store.displayMode = (store.displayMode + 1) % 3 }
                        .onLongPressGesture { enlarged = item }
                }
            }
            .padding(.horizontal, horizontalPadding)
            .padding(.vertical, verticalPadding)
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
        }
        .background(IgnidoTheme.background)
    }

    private func columnCount(for count: Int) -> Int {
        if count <= 4 { return 2 }
        if count <= 9 { return 3 }
        if count <= 16 { return 4 }
        return 5
    }
}

private struct WorldClockOverviewCell: View {
    @EnvironmentObject private var store: WorldClockStore
    let item: WorldClockItem
    let columns: Int
    let cellHeight: CGFloat

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            VStack(spacing: max(1, min(5, cellHeight * 0.05))) {
                Text(item.displayName)
                    .font(.system(size: cityFontSize, weight: .semibold, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.68)
                    .allowsTightening(true)
                Group {
                    if store.displayMode == 0 {
                        Text(time(context.date))
                            .font(.system(size: timeFontSize, weight: .medium, design: .rounded))
                            .monospacedDigit()
                            .lineLimit(1)
                            .minimumScaleFactor(0.72)
                            .allowsTightening(true)
                    } else if store.displayMode == 1 {
                        IgnidoAnalogClockFace(date: context.date, timeZone: TimeZone(identifier: item.timeZoneIdentifier) ?? .current)
                            .frame(width: analogSize, height: analogSize)
                    } else {
                        VStack(spacing: 2) {
                            IgnidoAnalogClockFace(date: context.date, timeZone: TimeZone(identifier: item.timeZoneIdentifier) ?? .current)
                                .frame(width: analogSize * 0.72, height: analogSize * 0.72)
                            Text(time(context.date))
                                .font(.system(size: max(16, timeFontSize * 0.72), weight: .medium, design: .rounded))
                                .monospacedDigit()
                                .lineLimit(1)
                                .minimumScaleFactor(0.75)
                                .allowsTightening(true)
                        }
                    }
                }
                Text(dayLabel(context.date))
                    .font(.system(size: detailFontSize, weight: .medium, design: .rounded))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.72)
                    .allowsTightening(true)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .padding(.horizontal, columns >= 4 ? 3 : 6)
            .padding(.vertical, 2)
            .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius: columns >= 4 ? 10 : 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: columns >= 4 ? 10 : 14, style: .continuous).stroke(IgnidoTheme.border.opacity(0.75), lineWidth: 1))
        }
    }

    private var cityFontSize: CGFloat { min(columns <= 2 ? 18 : columns == 3 ? 15 : columns == 4 ? 13 : 11, max(9, cellHeight * 0.18)) }
    private var timeFontSize: CGFloat { min(columns <= 2 ? 36 : columns == 3 ? 30 : columns == 4 ? 24 : 20, max(12, cellHeight * 0.34)) }
    private var detailFontSize: CGFloat { min(columns <= 2 ? 13 : columns == 3 ? 11 : columns == 4 ? 10 : 9, max(8, cellHeight * 0.12)) }
    private var analogSize: CGFloat { min(columns <= 2 ? 108 : columns == 3 ? 88 : columns == 4 ? 70 : 58, max(42, cellHeight * 0.42)) }

    private func time(_ date: Date) -> String {
        let f = DateFormatter(); f.timeZone = TimeZone(identifier: item.timeZoneIdentifier); f.dateFormat = store.use24Hour ? "HH:mm" : "h:mm a"; return f.string(from: date)
    }

    private func dayLabel(_ date: Date) -> String {
        let zone = TimeZone(identifier: item.timeZoneIdentifier) ?? .current
        let delta = TimeInterval(zone.secondsFromGMT(for: date) - TimeZone.current.secondsFromGMT(for: date))
        let shifted = date.addingTimeInterval(delta)
        let cal = Calendar.current
        let d = cal.dateComponents([.day], from: cal.startOfDay(for: date), to: cal.startOfDay(for: shifted)).day ?? 0
        let day: String
        if d == 0 { day = AppText.localized("今日") }
        else if d == 1 { day = AppText.localized("明日") }
        else if d == -1 { day = AppText.localized("昨日") }
        else { let f = DateFormatter(); f.timeZone = zone; f.dateFormat = "M/d"; day = f.string(from: date) }
        let offset = zone.secondsFromGMT(for: date); let h = offset / 3600; let m = abs(offset % 3600) / 60
        return "\(day) · UTC\(h >= 0 ? "+" : "")\(h):\(String(format: "%02d", m))"
    }
}

private struct WorldClockRow: View {
    @EnvironmentObject private var store: WorldClockStore
    let item: WorldClockItem
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.displayName).font(.headline)
                    Text(detail(context.date)).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
                Spacer()
                if store.displayMode == 0 || store.displayMode == 2 {
                    Text(time(context.date)).font(.title2.monospacedDigit())
                }
                if store.displayMode == 1 || store.displayMode == 2 {
                    IgnidoAnalogClockFace(date: context.date, timeZone: TimeZone(identifier: item.timeZoneIdentifier) ?? .current).frame(width: 70, height: 70)
                }
            }.padding(.vertical, 5)
        }
    }
    private func time(_ date: Date) -> String {
        let f = DateFormatter(); f.timeZone = TimeZone(identifier: item.timeZoneIdentifier); f.dateFormat = store.use24Hour ? "HH:mm:ss" : "h:mm:ss a"; return f.string(from: date)
    }
    private func detail(_ date: Date) -> String {
        let zone = TimeZone(identifier: item.timeZoneIdentifier) ?? .current
        let f = DateFormatter(); f.timeZone = zone; f.locale = Locale(identifier: "ja_JP"); f.dateFormat = "M/d(E)"
        let offset = zone.secondsFromGMT(for: date); let h = offset / 3600; let m = abs(offset % 3600) / 60
        let currentOffset = TimeZone.current.secondsFromGMT(for: date)
        let diff = Double(offset - currentOffset) / 3600.0
        let dst = zone.isDaylightSavingTime(for: date) ? " DST" : ""
        return "\(f.string(from: date))  UTC\(h >= 0 ? "+" : "")\(h):\(String(format: "%02d", m))  \(AppText.localized("現在地"))\(diff >= 0 ? "+" : "")\(String(format: "%.1f", diff))h\(dst)"
    }
}

private struct AddTimeZoneView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: WorldClockStore
    @State private var query = ""
    @State private var results: [IOSWorldCityEntry] = []
    @State private var searching = false
    @State private var onlineSearching = false
    @State private var generation = 0
    @State private var showGoogle = false
    @FocusState private var searchFocused: Bool

    var body: some View {
        NavigationStack {
            ZStack {
                IgnidoScreenBackground()
                VStack(spacing: 0) {
                    searchHeader
                    Divider().overlay(IgnidoTheme.border)
                    resultList
                }
            }
            .navigationTitle("都市 / タイムゾーンを追加")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("閉じる") { searchFocused = false; dismiss() }
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("完了") { searchFocused = false }
                }
            }
            .task { runSearch(immediate: true) }
            .onChange(of: query) { _, _ in runSearch(immediate: false) }
            .sheet(isPresented: $showGoogle) {
                IOSGoogleSearchPanel(initialQuery: query) { text in
                    query = text
                    searchFocused = true
                    runSearch(immediate: true)
                }
                .presentationDetents([.fraction(0.78), .large])
                .presentationDragIndicator(.visible)
            }
        }
    }

    private var searchHeader: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass")
                    .font(.headline)
                    .foregroundStyle(IgnidoTheme.secondaryText)

                TextField("日本語・English・한국어で都市 / 国 / タイムゾーンを検索", text: $query)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled(true)
                    .submitLabel(.search)
                    .focused($searchFocused)
                    .foregroundStyle(IgnidoTheme.text)
                    .onSubmit { runSearch(immediate: true) }

                if !query.isEmpty {
                    Button {
                        query = ""
                        searchFocused = true
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(IgnidoTheme.secondaryText)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 50)
            .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(IgnidoTheme.border, lineWidth: 1))

            HStack(spacing: 8) {
                Text(query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "主要都市" : "検索結果")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(IgnidoTheme.secondaryText)
                if searching { ProgressView().controlSize(.small) }
                if onlineSearching {
                    Label("オンライン補助", systemImage: "network")
                        .font(.caption2)
                        .foregroundStyle(IgnidoTheme.secondaryText)
                }
                Spacer()
                Text("オフライン + オンライン")
                    .font(.caption2)
                    .foregroundStyle(IgnidoTheme.secondaryText)
            }

            if !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                HStack(spacing: 10) {
                    Button {
                        searchFocused = false
                        showGoogle = true
                    } label: {
                        Label("Googleで確認", systemImage: "globe")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .tint(IgnidoTheme.ember)

                    Button {
                        useClipboardText()
                    } label: {
                        Label("コピーした文字を使う", systemImage: "doc.on.clipboard")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 10)
        .background(IgnidoTheme.background.opacity(0.98))
    }

    private var resultList: some View {
        ScrollView {
            LazyVStack(spacing: 10) {
                if !searching && !onlineSearching && results.isEmpty {
                    VStack(spacing: 12) {
                        Image(systemName: "magnifyingglass")
                            .font(.system(size: 32))
                            .foregroundStyle(IgnidoTheme.secondaryText)
                        Text("見つかりません")
                            .font(.headline)
                            .foregroundStyle(IgnidoTheme.text)
                        Text("候補がない場合は「Googleで確認」で調べ、名前をコピーしてWakeGuardへ戻せます。")
                            .font(.caption)
                            .multilineTextAlignment(.center)
                            .foregroundStyle(IgnidoTheme.secondaryText)
                    }
                    .padding(.vertical, 48)
                    .padding(.horizontal, 28)
                } else {
                    ForEach(results) { entry in
                        searchResultRow(entry)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        }
        .scrollDismissesKeyboard(.interactively)
    }

    private func searchResultRow(_ entry: IOSWorldCityEntry) -> some View {
        let alreadyAdded = store.items.contains(where: { $0.timeZoneIdentifier == entry.zoneId })
        return Button {
            if alreadyAdded { return }
            store.add(entry.zoneId, displayName: entry.name)
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 7) {
                        Text(entry.name)
                            .font(.headline)
                            .foregroundStyle(IgnidoTheme.text)
                            .lineLimit(1)
                        if !entry.countryCode.isEmpty {
                            Text(countryLabel(entry.countryCode))
                                .font(.caption)
                                .foregroundStyle(IgnidoTheme.secondaryText)
                                .lineLimit(1)
                        }
                    }
                    Text(entry.zoneId)
                        .font(.caption.monospaced())
                        .foregroundStyle(IgnidoTheme.secondaryText)
                        .lineLimit(1)
                    Text(zoneDetail(entry.zoneId))
                        .font(.caption2)
                        .foregroundStyle(IgnidoTheme.secondaryText)
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 6) {
                    Text(localTime(entry.zoneId))
                        .font(.title3.monospacedDigit().weight(.medium))
                        .foregroundStyle(IgnidoTheme.text)
                    Image(systemName: alreadyAdded ? "checkmark.circle.fill" : "plus.circle.fill")
                        .font(.title2)
                        .foregroundStyle(alreadyAdded ? Color.green : IgnidoTheme.ember)
                }
            }
            .padding(14)
            .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(alreadyAdded ? Color.green.opacity(0.45) : IgnidoTheme.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(alreadyAdded)
        .accessibilityLabel(alreadyAdded ? "\(entry.name)、追加済み" : "\(entry.name)を追加")
    }

    private func runSearch(immediate: Bool) {
        generation += 1
        let currentGeneration = generation
        let currentQuery = query
        searching = true
        onlineSearching = false

        Task {
            if !immediate && !currentQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                try? await Task.sleep(for: .milliseconds(18))
            }
            guard currentGeneration == generation else { return }

            let local = await Task.detached(priority: .userInitiated) {
                IOSWorldCityCatalog.shared.search(currentQuery, limit: 80)
            }.value
            guard currentGeneration == generation, currentQuery == query else { return }
            results = local
            searching = false

            let trimmed = currentQuery.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            onlineSearching = true
            try? await Task.sleep(for: .milliseconds(350))
            guard currentGeneration == generation, currentQuery == query else { return }

            let remote = await IOSOnlineWorldClockSearch.search(trimmed)
            guard currentGeneration == generation, currentQuery == query else { return }
            results = merge(local: results, remote: remote, limit: 80)
            onlineSearching = false
        }
    }

    private func merge(local: [IOSWorldCityEntry], remote: [IOSWorldCityEntry], limit: Int) -> [IOSWorldCityEntry] {
        var out: [IOSWorldCityEntry] = []
        var seen = Set<String>()
        for item in local + remote {
            if seen.insert(item.id).inserted { out.append(item) }
            if out.count >= limit { break }
        }
        return out
    }

    private func useClipboardText() {
        guard let text = UIPasteboard.general.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return }
        query = text
        searchFocused = true
        runSearch(immediate: true)
    }

    private func countryLabel(_ code: String) -> String {
        Locale.current.localizedString(forRegionCode: code) ?? code
    }

    private func localTime(_ identifier: String) -> String {
        guard let zone = TimeZone(identifier: identifier) else { return "--:--" }
        let f = DateFormatter()
        f.timeZone = zone
        f.dateFormat = "HH:mm"
        return f.string(from: Date())
    }

    private func zoneDetail(_ identifier: String) -> String {
        guard let zone = TimeZone(identifier: identifier) else { return identifier }
        let now = Date()
        let offset = zone.secondsFromGMT(for: now)
        let sign = offset >= 0 ? "+" : "-"
        let absolute = abs(offset)
        let h = absolute / 3600
        let m = (absolute % 3600) / 60
        let dst = zone.isDaylightSavingTime(for: now) ? "  DST" : ""
        return String(format: "UTC%@%02d:%02d%@", sign, h, m, dst)
    }
}

@MainActor
private enum IOSOnlineWorldClockSearch {
    static func search(_ raw: String) async -> [IOSWorldCityEntry] {
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = raw
        let search = MKLocalSearch(request: request)
        return await withCheckedContinuation { continuation in
            search.start { response, _ in
                guard let response else {
                    continuation.resume(returning: [])
                    return
                }

                var out: [IOSWorldCityEntry] = []
                var seen = Set<String>()
                for item in response.mapItems {
                    let placemark = item.placemark
                    guard let zone = placemark.timeZone?.identifier else { continue }
                    let name = placemark.locality ?? placemark.subAdministrativeArea ?? placemark.administrativeArea ?? item.name ?? raw
                    let code = placemark.isoCountryCode ?? ""
                    let normalized = IOSWorldCityCatalog.shared.normalize(name + " " + code + " " + zone)
                    let entry = IOSWorldCityEntry(
                        name: name,
                        asciiName: name,
                        countryCode: code,
                        zoneId: zone,
                        population: -2,
                        search: normalized,
                        nameNorm: IOSWorldCityCatalog.shared.normalize(name),
                        asciiNorm: IOSWorldCityCatalog.shared.normalize(name)
                    )
                    if seen.insert(entry.id).inserted { out.append(entry) }
                    if out.count >= 24 { break }
                }
                continuation.resume(returning: out)
            }
        }
    }
}

private struct IOSGoogleSearchPanel: View {
    @Environment(\.dismiss) private var dismiss
    @State private var webQuery: String
    @State private var loadedQuery: String
    let onUseText: (String) -> Void

    init(initialQuery: String, onUseText: @escaping (String) -> Void) {
        _webQuery = State(initialValue: initialQuery)
        _loadedQuery = State(initialValue: initialQuery)
        self.onUseText = onUseText
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                HStack(spacing: 8) {
                    TextField("Google検索", text: $webQuery)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled(true)
                        .submitLabel(.search)
                        .onSubmit { submitGoogleSearch() }
                    Button("検索") { submitGoogleSearch() }
                        .buttonStyle(.borderedProminent)
                        .tint(IgnidoTheme.ember)
                }
                .padding(12)
                .background(IgnidoTheme.background)

                IOSGoogleWebView(query: loadedQuery)
                    .id(loadedQuery)
            }
            .navigationTitle("Googleで確認")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("閉じる") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("コピーした文字を使う") {
                        guard let text = UIPasteboard.general.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return }
                        onUseText(text)
                        dismiss()
                    }
                }
            }
        }
    }

    private func submitGoogleSearch() {
        let trimmed = webQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        loadedQuery = trimmed
    }
}

private struct IOSGoogleWebView: UIViewRepresentable {
    let query: String

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.allowsBackForwardNavigationGestures = true
        load(query, in: webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    private func load(_ query: String, in webView: WKWebView) {
        var components = URLComponents(string: "https://www.google.com/search")!
        components.queryItems = [URLQueryItem(name: "q", value: query)]
        guard let url = components.url else { return }
        webView.load(URLRequest(url: url))
    }
}

private struct FullWorldClockView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: WorldClockStore
    let item: WorldClockItem
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            TimelineView(.periodic(from: .now, by: 1)) { context in
                VStack(spacing: 30) {
                    Text(item.displayName).font(.largeTitle.bold()).foregroundStyle(.white)
                    IgnidoAnalogClockFace(date: context.date, timeZone: TimeZone(identifier: item.timeZoneIdentifier) ?? .current).frame(width: 310, height: 310)
                    Text(clockTime(context.date)).font(.system(size: 58, weight: .light, design: .rounded)).monospacedDigit().foregroundStyle(.white)
                    Button("閉じる") { dismiss() }.buttonStyle(.borderedProminent)
                }
            }
        }
    }
    private func clockTime(_ date: Date) -> String { let f = DateFormatter(); f.timeZone = TimeZone(identifier: item.timeZoneIdentifier); f.dateFormat = store.use24Hour ? "HH:mm:ss" : "h:mm:ss a"; return f.string(from: date) }
}

struct AnalogClockFace: View {
    let date: Date
    let timeZone: TimeZone
    var body: some View {
        GeometryReader { geo in
            let s = geo.size.width
            let cal = Calendar(identifier: .gregorian)
            let comps = cal.dateComponents(in: timeZone, from: date)
            let sec = Double(comps.second ?? 0); let min = Double(comps.minute ?? 0) + sec/60; let hour = Double(comps.hour ?? 0) + min/60
            ZStack {
                Circle().fill(.thinMaterial).overlay(Circle().stroke(Color.secondary.opacity(0.35), lineWidth: 1))
                ForEach(0..<12, id: \.self) { i in Capsule().fill(i % 3 == 0 ? Color.primary : Color.secondary).frame(width: i % 3 == 0 ? 3 : 2, height: i % 3 == 0 ? s*0.08 : s*0.05).offset(y: -s*0.41).rotationEffect(.degrees(Double(i)*30)) }
                hand(length: s*0.23, width: max(2,s*0.035), angle: hour*30)
                hand(length: s*0.33, width: max(1.5,s*0.025), angle: min*6)
                hand(length: s*0.37, width: max(1,s*0.012), angle: sec*6).foregroundStyle(.red)
                Circle().fill(.red).frame(width: s*0.06, height: s*0.06)
            }
        }.aspectRatio(1, contentMode: .fit)
    }
    private func hand(length: CGFloat, width: CGFloat, angle: Double) -> some View { Capsule().frame(width: width, height: length).offset(y: -length/2).rotationEffect(.degrees(angle)) }
}

struct AnalogStopwatchFace: View {
    let elapsed: TimeInterval
    var body: some View {
        ZStack {
            Circle().fill(.thinMaterial).overlay(Circle().stroke(Color.secondary.opacity(0.35)))
            ForEach(0..<60, id: \.self) { i in Capsule().fill(i % 5 == 0 ? Color.primary : Color.secondary.opacity(0.6)).frame(width: i % 5 == 0 ? 3 : 1, height: i % 5 == 0 ? 14 : 7).offset(y: -108).rotationEffect(.degrees(Double(i)*6)) }
            Capsule().fill(.red).frame(width: 3, height: 92).offset(y: -46).rotationEffect(.degrees((elapsed.truncatingRemainder(dividingBy: 60))*6))
            Circle().fill(.red).frame(width: 12, height: 12)
        }
    }
}

struct AnalogProgressFace: View {
    let remaining: TimeInterval
    let total: TimeInterval
    var body: some View {
        ZStack {
            Circle().fill(.thinMaterial).overlay(Circle().stroke(Color.secondary.opacity(0.35)))
            Circle().trim(from: 0, to: CGFloat(min(max(remaining / max(total,1),0),1))).stroke(Color.red, style: StrokeStyle(lineWidth: 10, lineCap: .round)).rotationEffect(.degrees(-90))
            Capsule().fill(.red).frame(width: 3, height: 86).offset(y: -43).rotationEffect(.degrees((1 - min(max(remaining / max(total,1),0),1))*360))
            Circle().fill(.red).frame(width: 12, height: 12)
        }.padding(8)
    }
}

func formatDuration(_ t: TimeInterval) -> String {
    let value = max(0, Int(t.rounded(.up))); let h = value / 3600, m = (value % 3600) / 60, s = value % 60
    return h > 0 ? String(format: "%02d:%02d:%02d", h,m,s) : String(format: "%02d:%02d", m,s)
}

func formatStopwatch(_ t: TimeInterval) -> String {
    let cs = Int(max(0,t) * 100) % 100, sec = Int(max(0,t)) % 60, min = (Int(max(0,t)) / 60) % 60, hour = Int(max(0,t)) / 3600
    return hour > 0 ? String(format: "%02d:%02d:%02d.%02d", hour,min,sec,cs) : String(format: "%02d:%02d.%02d", min,sec,cs)
}
