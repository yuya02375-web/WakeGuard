import SwiftUI

struct AlarmAgendaView: View {
    @EnvironmentObject private var store: AlarmStore
    @State private var day: Date
    private let calendar = Calendar.autoupdatingCurrent

    init(tomorrow: Bool = false) {
        let calendar = Calendar.autoupdatingCurrent
        let today = calendar.startOfDay(for: Date())
        _day = State(initialValue: calendar.date(byAdding: .day, value: tomorrow ? 1 : 0, to: today) ?? today)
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
            }
            Section("設定されているアラーム") {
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
                        }
                    }
                }
                NavigationLink("この日に追加") { AlarmEditorView(existing: nil, day: day) }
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
