import SwiftUI

struct TimeLogFolder: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var name: String
    var createdAt: Date = Date()
}

struct TimeLogEntry: Identifiable, Codable, Hashable {
    var id: UUID = UUID()
    var folderID: UUID
    var start: Date
    var end: Date
}

final class TimeLogStore: ObservableObject {
    @Published var folders: [TimeLogFolder] = [] { didSet { save() } }
    @Published var entries: [TimeLogEntry] = [] { didSet { save() } }
    @Published private(set) var activeFolderID: UUID?
    @Published private(set) var activeStart: Date?
    private let key = "ignido.timeLog.v1"
    private let activeFolderKey = "ignido.timeLog.activeFolder"
    private let activeStartKey = "ignido.timeLog.activeStart"
    private var loading = true

    init() { load(); loadActiveSession(); loading = false }

    private struct Payload: Codable { var folders: [TimeLogFolder]; var entries: [TimeLogEntry] }
    private func load() {
        guard let data = UserDefaults.standard.data(forKey: key), let value = try? JSONDecoder().decode(Payload.self, from: data) else { return }
        folders = value.folders; entries = value.entries.filter { $0.end > $0.start }
    }
    private func save() {
        guard !loading, let data = try? JSONEncoder().encode(Payload(folders: folders, entries: entries)) else { return }
        UserDefaults.standard.set(data, forKey: key)
        IgnidoBackupVault.persistNow()
    }

    func addFolder(_ name: String) { folders.append(TimeLogFolder(name: name)) }
    func renameFolder(_ id: UUID, _ name: String) { guard let i = folders.firstIndex(where: { $0.id == id }) else { return }; folders[i].name = name }
    func deleteFolder(_ id: UUID) { if activeFolderID == id { cancelSession(id) }; folders.removeAll { $0.id == id }; entries.removeAll { $0.folderID == id } }
    func addEntry(folderID: UUID, start: Date, end: Date) { entries.append(TimeLogEntry(folderID: folderID, start: start, end: end)) }
    func startSession(_ folderID: UUID) -> Bool {
        if let activeFolderID, activeFolderID != folderID { return false }
        self.activeFolderID = folderID; self.activeStart = Date(); persistActiveSession(); return true
    }
    @discardableResult func stopSession(_ folderID: UUID) -> TimeLogEntry? {
        guard activeFolderID == folderID, let start = activeStart else { return nil }
        let end = Date(); activeFolderID = nil; activeStart = nil; persistActiveSession()
        guard end > start else { return nil }
        let e = TimeLogEntry(folderID: folderID, start: start, end: end); entries.append(e); return e
    }
    func cancelSession(_ folderID: UUID) { guard activeFolderID == folderID else { return }; activeFolderID = nil; activeStart = nil; persistActiveSession() }
    func activeElapsed(_ folderID: UUID, now: Date = Date()) -> TimeInterval { guard activeFolderID == folderID, let start = activeStart else { return 0 }; return max(0, now.timeIntervalSince(start)) }
    private func loadActiveSession() { if let raw = UserDefaults.standard.string(forKey: activeFolderKey), let id = UUID(uuidString: raw), let start = UserDefaults.standard.object(forKey: activeStartKey) as? Date { activeFolderID = id; activeStart = start } }
    private func persistActiveSession() { if let id = activeFolderID, let start = activeStart { UserDefaults.standard.set(id.uuidString, forKey: activeFolderKey); UserDefaults.standard.set(start, forKey: activeStartKey) } else { UserDefaults.standard.removeObject(forKey: activeFolderKey); UserDefaults.standard.removeObject(forKey: activeStartKey) } }
    func updateEntry(_ entry: TimeLogEntry) { guard let i = entries.firstIndex(where: { $0.id == entry.id }) else { return }; entries[i] = entry }
    func deleteEntry(_ id: UUID) { entries.removeAll { $0.id == id } }
    func entries(for folderID: UUID) -> [TimeLogEntry] { entries.filter { $0.folderID == folderID }.sorted { $0.start > $1.start } }

    private var cal: Calendar { var c = Calendar.autoupdatingCurrent; c.firstWeekday = 2; return c }
    func duration(folderID: UUID, from start: Date, to end: Date) -> TimeInterval {
        entries.reduce(0) { sum, e in
            guard e.folderID == folderID else { return sum }
            let lo = max(e.start, start), hi = min(e.end, end)
            return sum + max(0, hi.timeIntervalSince(lo))
        }
    }
    func total(_ id: UUID) -> TimeInterval { entries.filter { $0.folderID == id }.reduce(0) { $0 + max(0, $1.end.timeIntervalSince($1.start)) } }
    func today(_ id: UUID, now: Date = Date()) -> TimeInterval { let a = cal.startOfDay(for: now); return duration(folderID: id, from: a, to: cal.date(byAdding: .day, value: 1, to: a)!) }
    func week(_ id: UUID, now: Date = Date()) -> TimeInterval {
        let day = cal.startOfDay(for: now); let weekday = cal.component(.weekday, from: day); let delta = (weekday - 2 + 7) % 7
        let a = cal.date(byAdding: .day, value: -delta, to: day)!; return duration(folderID: id, from: a, to: cal.date(byAdding: .day, value: 7, to: a)!)
    }
    func day(_ id: UUID, _ date: Date) -> TimeInterval { let a = cal.startOfDay(for: date); return duration(folderID: id, from: a, to: cal.date(byAdding: .day, value: 1, to: a)!) }
    func averageDay(_ id: UUID) -> TimeInterval {
        let list = entries(for: id); guard !list.isEmpty else { return 0 }
        var days = Set<Date>()
        for e in list {
            var d = cal.startOfDay(for: e.start); let last = cal.startOfDay(for: e.end.addingTimeInterval(-0.001))
            while d <= last { if day(id, d) > 0 { days.insert(d) }; d = cal.date(byAdding: .day, value: 1, to: d)! }
        }
        return days.isEmpty ? 0 : total(id) / Double(days.count)
    }
}

struct TimeLogImportRequest: Identifiable {
    let id = UUID()
    let title: String
    let duration: TimeInterval
    let end: Date
}

struct TimeLogImportSheet: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var store = TimeLogStore()
    @State private var createFolder = false
    let request: TimeLogImportRequest

    var body: some View {
        NavigationStack {
            List {
                Section("追加する時間") {
                    HStack { Text(request.title); Spacer(); Text(timeLogDuration(request.duration)).monospacedDigit() }
                }
                Section("追加先") {
                    if store.folders.isEmpty {
                        ContentUnavailableView("フォルダーがありません", systemImage: "folder")
                        Button("フォルダーを作成") { createFolder = true }
                    } else {
                        ForEach(store.folders.sorted { $0.createdAt > $1.createdAt }) { folder in
                            Button {
                                store.addEntry(folderID: folder.id, start: request.end.addingTimeInterval(-request.duration), end: request.end)
                                dismiss()
                            } label: {
                                HStack { Label(folder.name, systemImage: "folder"); Spacer(); Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary) }
                            }
                            .foregroundStyle(.primary)
                        }
                        Button { createFolder = true } label: { Label("新しいフォルダー", systemImage: "folder.badge.plus") }
                    }
                }
            }
            .navigationTitle("時間記録に追加")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("キャンセル") { dismiss() } } }
        }
        .sheet(isPresented: $createFolder) {
            FolderEditorSheet(initialName: "") { name in
                store.addFolder(name)
                if let folder = store.folders.last {
                    store.addEntry(folderID: folder.id, start: request.end.addingTimeInterval(-request.duration), end: request.end)
                    dismiss()
                }
            }
        }
    }
}

struct TimeLogView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var store = TimeLogStore()
    @State private var folderEditor: FolderEditorState?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if store.folders.isEmpty {
                        ContentUnavailableView("フォルダーがありません", systemImage: "folder")
                    } else {
                        ForEach(store.folders.sorted { $0.createdAt > $1.createdAt }) { folder in
                            NavigationLink { TimeLogFolderDetail(store: store, folderID: folder.id) } label: { FolderSummaryRow(store: store, folder: folder) }
                        }
                        .onDelete { offsets in
                            let sorted = store.folders.sorted { $0.createdAt > $1.createdAt }
                            for i in offsets { store.deleteFolder(sorted[i].id) }
                        }
                    }
                } header: { Text("フォルダー") }
            }
            .navigationTitle("時間記録")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("閉じる") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) { Button { folderEditor = FolderEditorState(folderID: nil, name: "") } label: { Image(systemName: "plus") } }
            }
        }
        .sheet(item: $folderEditor) { state in FolderEditorSheet(initialName: state.name) { name in store.addFolder(name) } }
    }
}

private struct FolderSummaryRow: View {
    @ObservedObject var store: TimeLogStore
    let folder: TimeLogFolder
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack { Label(folder.name, systemImage: "folder.fill").font(.headline); Spacer(); Text("\(store.entries(for: folder.id).count)件").font(.caption).foregroundStyle(.secondary) }
            HStack(spacing: 14) {
                mini("今日", store.today(folder.id)); mini("今週", store.week(folder.id)); mini("合計", store.total(folder.id))
            }
        }.padding(.vertical, 5)
    }
    @ViewBuilder private func mini(_ label: String, _ t: TimeInterval) -> some View { VStack(alignment: .leading, spacing: 2) { Text(label).font(.caption2).foregroundStyle(.secondary); Text(timeLogDuration(t)).font(.caption).monospacedDigit() } }
}

private struct FolderEditorState: Identifiable { let id = UUID(); var folderID: UUID?; var name: String }

private struct FolderEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State var name: String
    let onSave: (String) -> Void
    init(initialName: String, onSave: @escaping (String) -> Void) { _name = State(initialValue: initialName); self.onSave = onSave }
    var body: some View {
        NavigationStack {
            Form { TextField("例：勉強、バイト、運動", text: $name) }
                .navigationTitle(name.isEmpty ? "フォルダーを作成" : "フォルダー名")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("キャンセル") { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) { Button("保存") { let n = name.trimmingCharacters(in: .whitespacesAndNewlines); guard !n.isEmpty else { return }; onSave(n); dismiss() }.disabled(name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
                }
        }
    }
}

private struct TimeLogFolderDetail: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var store: TimeLogStore
    let folderID: UUID
    @State private var editEntry: EntryEditorState?
    @State private var rename = false
    @State private var deleteFolderConfirm = false
    @State private var deleteEntryConfirm: TimeLogEntry?

    private var folder: TimeLogFolder? { store.folders.first { $0.id == folderID } }
    private var entries: [TimeLogEntry] { store.entries(for: folderID) }
    private var groups: [(Date, [TimeLogEntry])] {
        let cal = Calendar.autoupdatingCurrent
        var days = Set<Date>()
        for entry in entries where entry.end > entry.start {
            var day = cal.startOfDay(for: entry.start)
            let last = cal.startOfDay(for: entry.end.addingTimeInterval(-0.001))
            while day <= last { days.insert(day); day = cal.date(byAdding: .day, value: 1, to: day) ?? day.addingTimeInterval(86400) }
        }
        return days.sorted(by: >).map { day in
            let next = cal.date(byAdding: .day, value: 1, to: day) ?? day.addingTimeInterval(86400)
            return (day, entries.filter { $0.end > day && $0.start < next }.sorted { $0.start > $1.start })
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                trackingCard
                statsGrid
                if entries.isEmpty { ContentUnavailableView("まだ記録がありません", systemImage: "clock.badge.plus") .padding(.top, 40) }
                else {
                    ForEach(groups.indices, id: \.self) { index in
                        let day = groups[index].0
                        let rows = groups[index].1
                        VStack(alignment: .leading, spacing: 8) {
                            HStack { Text(day.formatted(.dateTime.year().month().day().weekday(.abbreviated))).font(.headline); Spacer(); Text("合計 \(timeLogDuration(store.day(folderID, day)))").font(.subheadline).foregroundStyle(IgnidoTheme.flame) }
                            ForEach(rows) { e in
                                TimeLogEntryActionRow(entry: e, day: day) {
                                    editEntry = EntryEditorState(entry: e)
                                } onDelete: {
                                    deleteEntryConfirm = e
                                }
                            }
                        }
                    }
                }
            }.padding()
        }
        .background(IgnidoTheme.background)
        .navigationTitle(folder?.name ?? "時間記録")
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { editEntry = EntryEditorState(entry: nil) } label: { Image(systemName: "plus") }
                Menu {
                    Button("名称変更") { rename = true }
                    Button("フォルダーを削除", role: .destructive) { deleteFolderConfirm = true }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .sheet(item: $editEntry) { state in EntryEditorSheet(existing: state.entry) { start, end in if var e = state.entry { e.start = start; e.end = end; store.updateEntry(e) } else { store.addEntry(folderID: folderID, start: start, end: end) } } onDelete: { id in store.deleteEntry(id) } }
        .sheet(isPresented: $rename) { FolderEditorSheet(initialName: folder?.name ?? "") { store.renameFolder(folderID, $0) } }
        .confirmationDialog("フォルダーを削除しますか？", isPresented: $deleteFolderConfirm, titleVisibility: .visible) { Button("削除", role: .destructive) { store.deleteFolder(folderID); dismiss() } }
        .confirmationDialog("この時間記録を削除しますか？", isPresented: Binding(
            get: { deleteEntryConfirm != nil },
            set: { if !$0 { deleteEntryConfirm = nil } }
        ), titleVisibility: .visible) {
            Button("削除", role: .destructive) {
                if let entry = deleteEntryConfirm { store.deleteEntry(entry.id) }
                deleteEntryConfirm = nil
            }
            Button("キャンセル", role: .cancel) { deleteEntryConfirm = nil }
        }
    }

    private var trackingCard: some View {
        let mine = store.activeFolderID == folderID && store.activeStart != nil
        let other = store.activeFolderID != nil && store.activeFolderID != folderID
        return VStack(spacing: 10) {
            HStack { Label("計測", systemImage: "stopwatch").font(.subheadline.weight(.semibold)); Spacer() }
            TimelineView(.periodic(from: .now, by: 1)) { context in
                Text(formatStopwatch(store.activeElapsed(folderID, now: context.date)))
                    .font(.system(size: 34, weight: .medium, design: .monospaced))
                    .minimumScaleFactor(0.7).lineLimit(1)
            }
            if other { Text("別のフォルダーで計測中です。停止してから開始してください。").font(.caption).foregroundStyle(.secondary) }
            HStack {
                Button(mine ? "停止して登録" : "計測開始") { if mine { _ = store.stopSession(folderID) } else { _ = store.startSession(folderID) } }
                    .buttonStyle(.borderedProminent).tint(IgnidoTheme.ember).disabled(other)
                if mine { Button("キャンセル", role: .destructive) { store.cancelSession(folderID) }.buttonStyle(.bordered) }
            }
        }
        .padding(14)
        .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius: 10))
    }

    private var statsGrid: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 9) {
            StatCard(label: "合計", value: store.total(folderID)); StatCard(label: "今日", value: store.today(folderID)); StatCard(label: "今週", value: store.week(folderID)); StatCard(label: "1日平均", value: store.averageDay(folderID))
        }
    }
}

private struct StatCard: View {
    let label: String; let value: TimeInterval
    var body: some View { VStack(alignment: .leading, spacing: 5) { Text(label).font(.caption).foregroundStyle(.secondary); Text(timeLogDuration(value)).font(.title3.weight(.semibold)).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1) }.frame(maxWidth: .infinity, alignment: .leading).padding(12).background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius: 10)) }
}

private struct TimeLogEntryActionRow: View {
    let entry: TimeLogEntry
    let day: Date
    let onEdit: () -> Void
    let onDelete: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            EntryRow(entry: entry, day: day)
                .contentShape(Rectangle())
                .onTapGesture(perform: onEdit)
            Button(action: onDelete) {
                Image(systemName: "trash")
                    .frame(width: 36, height: 36)
            }
            .buttonStyle(.plain)
            .foregroundStyle(.red)
            .accessibilityLabel("時間記録を削除")
        }
    }
}

private struct EntryRow: View {
    let entry: TimeLogEntry
    let day: Date
    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) { Text(range).font(.headline).monospacedDigit(); Text(durationLabel).font(.subheadline).foregroundStyle(.secondary) }
            Spacer(); Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
        }
        .padding(.vertical, 10)
        .padding(.horizontal, 2)
    }
    private var segment: (Date, Date, Date) { let c=Calendar.autoupdatingCurrent; let a=c.startOfDay(for: day); let b=c.date(byAdding:.day,value:1,to:a) ?? a.addingTimeInterval(86400); return (max(entry.start,a),min(entry.end,b),b) }
    private var isSplit: Bool { let s=segment; return entry.start < s.0 || entry.end > s.1 }
    private var range: String { let s=segment; return "\(time24(s.0)) – \(abs(s.1.timeIntervalSince(s.2)) < 0.5 ? "24:00" : time24(s.1))" }
    private var durationLabel: String { let s=segment; let d=timeLogDuration(s.1.timeIntervalSince(s.0)); return isSplit ? "この日 \(d)  ・  記録全体 \(timeLogDuration(entry.end.timeIntervalSince(entry.start)))" : d }
    private func time24(_ date: Date) -> String { let f=DateFormatter(); f.locale=Locale(identifier:"ja_JP"); f.dateFormat="HH:mm"; return f.string(from:date) }
}

private struct EntryEditorState: Identifiable { let id = UUID(); var entry: TimeLogEntry? }

private struct EntryEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    let existing: TimeLogEntry?
    let onSave: (Date, Date) -> Void
    let onDelete: (UUID) -> Void
    @State private var day: Date
    @State private var startTime: Date
    @State private var endTime: Date

    init(existing: TimeLogEntry?, onSave: @escaping (Date, Date) -> Void, onDelete: @escaping (UUID) -> Void) {
        self.existing = existing; self.onSave = onSave; self.onDelete = onDelete
        let base = existing?.start ?? Date(); let end = existing?.end ?? base.addingTimeInterval(3600)
        _day = State(initialValue: base); _startTime = State(initialValue: base); _endTime = State(initialValue: end)
    }

    var body: some View {
        NavigationStack {
            Form {
                DatePicker("日付", selection: $day, displayedComponents: .date)
                DatePicker("開始", selection: $startTime, displayedComponents: .hourAndMinute)
                DatePicker("終了", selection: $endTime, displayedComponents: .hourAndMinute)
                if !Calendar.autoupdatingCurrent.isDate(resolvedStart, inSameDayAs: resolvedEnd) { Text("終了は翌日として記録されます").foregroundStyle(.secondary) }
                if let e = existing { Button("この記録を削除", role: .destructive) { onDelete(e.id); dismiss() } }
            }
            .navigationTitle(existing == nil ? "時間を追加" : "時間を編集")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("キャンセル") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("保存") { onSave(resolvedStart, resolvedEnd); dismiss() } }
            }
        }
    }

    private var resolvedStart: Date { combine(day: day, time: startTime) }
    private var resolvedEnd: Date { let s = resolvedStart, e0 = combine(day: day, time: endTime); return e0 > s ? e0 : Calendar.autoupdatingCurrent.date(byAdding: .day, value: 1, to: e0)! }
    private func combine(day: Date, time: Date) -> Date { let c = Calendar.autoupdatingCurrent; let d = c.dateComponents([.year,.month,.day], from: day), t = c.dateComponents([.hour,.minute], from: time); var x = DateComponents(); x.year=d.year;x.month=d.month;x.day=d.day;x.hour=t.hour;x.minute=t.minute;return c.date(from:x) ?? day }
}

private func timeLogDuration(_ seconds: TimeInterval) -> String {
    let minutes = max(0, Int((seconds / 60).rounded()))
    let h = minutes / 60, m = minutes % 60
    if h == 0 { return "\(m)分" }; if m == 0 { return "\(h)時間" }; return "\(h)時間\(m)分"
}
