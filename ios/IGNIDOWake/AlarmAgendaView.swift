import SwiftUI

struct AlarmAgendaView: View {
    @EnvironmentObject private var store: AlarmStore
    @State private var day: Date
    private let calendar = Calendar.autoupdatingCurrent

    init(tomorrow: Bool = false, selected: Date? = nil) {
        let calendar = Calendar.autoupdatingCurrent
        let today = calendar.startOfDay(for: Date())
        _day = State(initialValue: selected.map { max(today, calendar.startOfDay(for: $0)) } ?? calendar.date(byAdding: .day, value: tomorrow ? 1 : 0, to: today) ?? today)
    }

    var body: some View {
        let today = calendar.startOfDay(for: Date())
        let now = Date()
        let rows = appointments(on: day, after: now)
        List {
            Section {
                DatePicker("日付", selection: $day, in: today..., displayedComponents: .date)
                HStack {
                    Button("前日") { move(-1) }
                        .disabled(calendar.isDate(day, inSameDayAs: today))
                    Spacer()
                    Button("今日") { day = today }.disabled(calendar.isDateInToday(day))
                    Spacer()
                    Button("翌日") { move(1) }
                }
                .buttonStyle(.borderless)
                monthGrid(today: today, now: now)
            }
            Section("設定されているアラーム") {
                if let first = rows.first, let last = rows.last {
                    HStack {
                        Text(first.date.formatted(.dateTime.hour().minute()))
                        if first.date != last.date {
                            Text("–")
                            Text(last.date.formatted(.dateTime.hour().minute()))
                        }
                        Spacer()
                        Text("\(rows.count)件")
                    }.font(.headline.monospacedDigit())
                }
                if Set(rows.map { $0.date }).count < rows.count {
                    Label("同じ時刻に複数のアラームがあります", systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
                }
                if rows.isEmpty {
                    Text("この日の予定はありません").foregroundStyle(.secondary)
                }
                ForEach(rows, id: \.alarm.id) { appointment in
                    NavigationLink {
                        AlarmEditorView(existing: appointment.alarm)
                    } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(appointment.date.formatted(.dateTime.hour().minute())).font(.title3.monospacedDigit().bold())
                            if !appointment.alarm.label.isEmpty { Text(appointment.alarm.label) }
                            if let earlier = rows.last(where: { $0.date < appointment.date }) {
                                let minutes = Int(appointment.date.timeIntervalSince(earlier.date) / 60)
                                if minutes > 0 && minutes <= 10 {
                                    Text("前の予約から\(minutes)分後").font(.caption).foregroundStyle(.orange)
                                }
                            }
                        }
                    }
                }
                NavigationLink("この日に追加") { AlarmEditorView(existing: nil, day: day) }
                if !store.alarms.isEmpty {
                    DisclosureGroup("既存の設定から追加") {
                        ForEach(store.alarms) { source in
                            NavigationLink {
                                AlarmEditorView(existing: nil, day: day, template: source)
                            } label: {
                                HStack {
                                    Image(systemName: "doc.on.doc")
                                    Text(String(format: "%02d:%02d",source.hour,source.minute)).monospacedDigit()
                                    Text(source.label).lineLimit(1)
                                }
                            }
                        }
                    }
                }
            }
            Section("7日間の予定") {
                let start = max(today, calendar.date(byAdding: .day, value: -2, to: calendar.startOfDay(for: day)) ?? day)
                ForEach(0..<7) { offset in
                    if let date = calendar.date(byAdding: .day, value: offset, to: start) {
                        Button {
                            day = date
                        } label: {
                            HStack {
                                Text(date.formatted(.dateTime.month().day().weekday()))
                                Spacer()
                                let items = appointments(on: date, after: now)
                                if let first = items.first { Text(first.date.formatted(.dateTime.hour().minute())).monospacedDigit() }
                                Text("\(items.count)件").monospacedDigit()
                                if calendar.isDate(day, inSameDayAs: date) { Image(systemName: "checkmark") }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("日付別の予定")
        .tint(IgnidoTheme.ember)
    }

    @ViewBuilder
    private func monthGrid(today: Date, now: Date) -> some View {
        if let first = calendar.dateInterval(of: .month, for: day)?.start,
           let range = calendar.range(of: .day, in: .month, for: day) {
            let offset = (calendar.component(.weekday, from: first) + 5) % 7
            VStack(spacing: 8) {
                HStack {
                    Button { moveMonth(-1, today) } label: { Image(systemName: "chevron.left").frame(width: 44,height: 40) }
                        .accessibilityLabel("前月").disabled(first <= today)
                    Spacer()
                    Text(first.formatted(.dateTime.year().month())).font(.headline)
                    Spacer()
                    Button { moveMonth(1, today) } label: { Image(systemName: "chevron.right").frame(width: 44,height: 40) }
                        .accessibilityLabel("翌月")
                }
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 2), count: 7), spacing: 3) {
                    ForEach(0..<7, id: \.self) { index in
                        Text(calendar.veryShortWeekdaySymbols[(index + 1) % 7]).foregroundStyle(.secondary).font(.caption)
                    }
                    ForEach(0..<(offset + range.count), id: \.self) { index in
                        if index < offset {
                            Color.clear.frame(height: 40)
                        } else if let date = calendar.date(byAdding: .day, value: index-offset, to: first) {
                            calendarCell(date, today: today, now: now)
                        }
                    }
                }
                Text("• 予約あり     ! 同じ時刻に重複").font(.caption).foregroundStyle(.secondary)
            }.buttonStyle(.borderless)
        }
    }

    private func calendarCell(_ date: Date, today: Date, now: Date) -> some View {
        let rows = appointments(on: date, after: now)
        let conflict = Set(rows.map { $0.date }).count < rows.count
        let active = calendar.isDate(day, inSameDayAs: date)
        return Button { day = date } label: {
            VStack(spacing: 0) {
                Text(String(calendar.component(.day, from: date))).font(.subheadline.monospacedDigit())
                Text(conflict ? "!" : rows.isEmpty ? " " : "•").font(.caption.bold())
                    .foregroundStyle(conflict ? Color.red : IgnidoTheme.ember)
            }
            .frame(maxWidth: .infinity, minHeight: 40)
            .background(IgnidoTheme.ember.opacity(active ? 0.2 : 0), in: RoundedRectangle(cornerRadius: 9))
            .contentShape(Rectangle())
        }.disabled(date < today)
        .accessibilityLabel(date.formatted(.dateTime.month().day().weekday()))
        .accessibilityValue(conflict ? "同時刻の重複あり" : "\(rows.count)件")
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func moveMonth(_ offset: Int, _ today: Date) {
        if let date = calendar.date(byAdding: .month, value: offset, to: day) {
            day = max(today, date)
        }
    }

    private func move(_ offset: Int) {
        if let date = calendar.date(byAdding: .day, value: offset, to: day) { day = date }
    }

    private struct Appointment {
        let alarm: WakeAlarm
        let date: Date
    }

    private func appointments(on day: Date, after now: Date) -> [Appointment] {
        store.alarms.compactMap { alarm -> Appointment? in
            guard alarm.enabled else { return nil }
            let date: Date?
            if alarm.weekdays.isEmpty {
                date = alarm.nextFireDate(after: now)
            } else {
                let userDay = ((calendar.component(.weekday, from: day) + 5) % 7) + 1
                guard alarm.weekdays.contains(userDay) else { return nil }
                date = calendar.date(bySettingHour: alarm.hour, minute: alarm.minute, second: 0, of: day)
            }
            guard let date, date > now, calendar.isDate(date, inSameDayAs: day) else { return nil }
            return Appointment(alarm: alarm, date: date)
        }.sorted { $0.date < $1.date }
    }
}
