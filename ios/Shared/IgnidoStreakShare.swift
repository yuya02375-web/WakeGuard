import Foundation

enum IgnidoStreakShare {
    enum App: String { case wake, training }

    struct Snapshot: Codable, Equatable {
        let enabled: Bool
        let linked: Bool
        let wake: Int
        let training: Int
        let current: Int
        let best: Int
        let level: Int
        let stage: String
        let currentStart: String?
        let currentEnd: String?
        let bestStart: String?
        let bestEnd: String?
        let weekEnd: String
        let weekSources: [Int]
        let historySources: [Int]
        let uniqueDays: Int
        let trainingDates: Set<String>
    }

    private static let group = "group.jp.ignido.activity"
    private static let key = "ignido.activity-sharing.enabled"

    static var enabled: Bool { UserDefaults.standard.bool(forKey: key) }

    static func day(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .autoupdatingCurrent
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    static func update(_ app: App, days: [String], consent: Bool? = nil) throws -> Snapshot {
        let proposed = consent ?? enabled
        guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
            if consent == true { throw CocoaError(.fileNoSuchFile) }
            return makeSnapshot(enabled: false, own: app, wake: [], training: [], peerPresent: false)
        }
        let ownFile = folder.appendingPathComponent("activity-\(app.rawValue).json")
        if proposed {
            let valid = clean(days)
            let encoded = try JSONEncoder().encode(valid)
            if (try? Data(contentsOf: ownFile)) != encoded {
                try encoded.write(to: ownFile, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            }
        } else if FileManager.default.fileExists(atPath: ownFile.path) {
            try FileManager.default.removeItem(at: ownFile)
        }
        if let consent { UserDefaults.standard.set(consent, forKey: key) }
        guard proposed else { return makeSnapshot(enabled: false, own: app, wake: [], training: [], peerPresent: false) }

        let peer: App = app == .wake ? .training : .wake
        let peerFile = folder.appendingPathComponent("activity-\(peer.rawValue).json")
        let peerDays = (try? Data(contentsOf: peerFile)).flatMap { try? JSONDecoder().decode([String].self, from: $0) }
        let ownDays = clean(days)
        return makeSnapshot(enabled: true, own: app, wake: app == .wake ? ownDays : clean(peerDays ?? []),
                            training: app == .training ? ownDays : clean(peerDays ?? []), peerPresent: peerDays != nil)
    }

    private static func clean(_ days: [String]) -> [String] {
        let today = day(Date())
        return Set(days).filter { value in
            value <= today && value.count == 10 && parse(value) != nil
        }.sorted()
    }

    private static func parse(_ value: String) -> Date? {
        let fields = value.split(separator: "-", omittingEmptySubsequences: false)
        guard fields.count == 3, fields[0].count == 4, fields[1].count == 2, fields[2].count == 2,
              let year = Int(fields[0]), year >= 1900, let month = Int(fields[1]), let day = Int(fields[2]) else { return nil }
        let calendar = utc
        guard let result = calendar.date(from: DateComponents(year: year, month: month, day: day)) else { return nil }
        let parts = calendar.dateComponents([.year, .month, .day], from: result)
        return parts.year == year && parts.month == month && parts.day == day ? result : nil
    }

    private static var utc: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        return calendar
    }

    static func makeSnapshot(enabled: Bool = true, own: App = .wake, wake: [String], training: [String],
                             peerPresent: Bool = true, today: String = day(Date())) -> Snapshot {
        let linked = enabled && peerPresent
        let wakes = Set((enabled && (linked || own == .wake) ? wake : []).filter { $0 <= today && parse($0) != nil })
        let workouts = Set((enabled && (linked || own == .training) ? training : []).filter { $0 <= today && parse($0) != nil })
        let days = wakes.union(workouts).sorted()
        var streak = 0
        var best = 0
        var start: String?
        var bestStart: String?
        var bestEnd: String?
        var previous: Date?
        var lastDay: String?
        for value in days {
            guard value <= today, let date = parse(value) else { continue }
            if let previous, utc.dateComponents([.day], from: previous, to: date).day == 1 {
                streak += 1
            } else {
                streak = 1
                start = value
            }
            if streak >= best { best = streak; bestStart = start; bestEnd = value }
            previous = date
            lastDay = value
        }
        let current: Int
        if let previous, let now = parse(today), let difference = utc.dateComponents([.day], from: previous, to: now).day,
           difference <= 1 {
            current = streak
        } else { current = 0 }

        let accepted = days.filter { $0 <= today && parse($0) != nil }
        let level = max(1, accepted.count + 1)
        let stage: String
        switch level {
        case ..<7: stage = "egg"
        case ..<14: stage = "ember"
        case ..<30: stage = "flame"
        case ..<60: stage = "hatchling"
        case ..<180: stage = "adult"
        case ..<600: stage = "stellar"
        default: stage = "infinite"
        }
        var week: [Int] = []
        if linked, let end = parse(today) {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.calendar = utc
            formatter.timeZone = utc.timeZone
            formatter.dateFormat = "yyyy-MM-dd"
            for offset in -83...0 {
                guard let date = utc.date(byAdding: .day, value: offset, to: end) else { continue }
                let value = formatter.string(from: date)
                week.append((wakes.contains(value) ? 1 : 0) + (workouts.contains(value) ? 2 : 0))
            }
        }
        return Snapshot(enabled: enabled, linked: linked,
                        wake: wakes.count, training: workouts.count,
                        current: current, best: best, level: level, stage: stage,
                        currentStart: current > 0 ? start : nil, currentEnd: current > 0 ? lastDay : nil,
                        bestStart: bestStart, bestEnd: bestEnd, weekEnd: today, weekSources: Array(week.suffix(7)),
                        historySources: week, uniqueDays: linked ? days.count : 0,
                        trainingDates: linked && own == .wake ? workouts : [])
    }
}
