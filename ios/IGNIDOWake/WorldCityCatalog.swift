import Foundation

struct IOSWorldCityEntry: Identifiable, Hashable, Sendable {
    let name: String
    let asciiName: String
    let countryCode: String
    let zoneId: String
    let population: Int64
    let search: String
    let nameNorm: String
    let asciiNorm: String
    var id: String { zoneId + "\u{1F}" + name }
}

final class IOSWorldCityCatalog: @unchecked Sendable {
    static let shared = IOSWorldCityCatalog()
    private let lock = NSLock()
    private var entries: [IOSWorldCityEntry]?
    private var queryCache: [String: [IOSWorldCityEntry]] = [:]
    private var cacheOrder: [String] = []
    private var cachedCountryIndex: [String: [String]]?
    private init() {}

    func preload() { _ = allEntries() }

    func normalize(_ raw: String) -> String {
        let compatibility = raw.precomposedStringWithCompatibilityMapping
        var kanaScalars = String.UnicodeScalarView()
        kanaScalars.reserveCapacity(compatibility.unicodeScalars.count)
        for scalar in compatibility.unicodeScalars {
            let v = scalar.value
            if v >= 0x3041 && v <= 0x3096, let mapped = UnicodeScalar(v + 0x60) {
                kanaScalars.append(mapped)
            } else {
                kanaScalars.append(scalar)
            }
        }
        let folded = String(kanaScalars).folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: Locale(identifier: "en_US_POSIX"))
        var out = String.UnicodeScalarView()
        out.reserveCapacity(folded.unicodeScalars.count)
        var lastWasSpace = true
        for scalar in folded.unicodeScalars {
            if CharacterSet.alphanumerics.contains(scalar) {
                out.append(scalar)
                lastWasSpace = false
            } else if !lastWasSpace {
                out.append(" ")
                lastWasSpace = true
            }
        }
        return String(out).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func search(_ raw: String, limit: Int = 80) -> [IOSWorldCityEntry] {
        let q = normalize(raw)
        let cacheKey = q + "\u{1E}" + String(limit)
        lock.lock()
        if let cached = queryCache[cacheKey] { lock.unlock(); return cached }
        lock.unlock()

        if q.isEmpty {
            let popular = Array(allEntries().prefix(limit))
            remember(popular, for: cacheKey)
            return popular
        }

        let countryMatches = matchedCountries(for: q)
        var scored: [(IOSWorldCityEntry, Int)] = []
        scored.reserveCapacity(max(256, limit * 4))

        for e in allEntries() {
            var best: Int? = nil
            if let countryScore = countryMatches[e.countryCode] {
                best = countryScore
            }
            let cityScore: Int?
            if e.nameNorm == q || e.asciiNorm == q { cityScore = 10 }
            else if e.nameNorm.hasPrefix(q) || e.asciiNorm.hasPrefix(q) { cityScore = 11 }
            else if e.search.contains(q) { cityScore = 12 }
            else { cityScore = nil }
            if let cityScore {
                best = min(best ?? cityScore, cityScore)
            }
            if let best { scored.append((e, best)) }
        }

        scored.sort {
            if $0.1 != $1.1 { return $0.1 < $1.1 }
            if $0.0.population != $1.0.population { return $0.0.population > $1.0.population }
            return $0.0.name.localizedCaseInsensitiveCompare($1.0.name) == .orderedAscending
        }

        var out: [IOSWorldCityEntry] = []
        var seen = Set<String>()
        for pair in scored {
            if seen.insert(pair.0.id).inserted { out.append(pair.0) }
            if out.count >= limit { break }
        }

        // Keep raw IANA identifiers searchable too.
        if out.count < limit {
            for id in TimeZone.knownTimeZoneIdentifiers {
                let label = id.split(separator: "/").last.map(String.init)?.replacingOccurrences(of: "_", with: " ") ?? id
                let searchable = normalize(id + " " + label)
                guard searchable.contains(q) else { continue }
                let item = IOSWorldCityEntry(name: label, asciiName: label, countryCode: "", zoneId: id, population: -1, search: searchable, nameNorm: normalize(label), asciiNorm: normalize(label))
                if seen.insert(item.id).inserted { out.append(item) }
                if out.count >= limit { break }
            }
        }

        remember(out, for: cacheKey)
        return out
    }

    private func matchedCountries(for q: String) -> [String: Int] {
        let index = countryIndex()
        var direct: [String: Int] = [:]
        for (code, terms) in index {
            var best: Int? = nil
            for term in terms where !term.isEmpty {
                let score: Int?
                if term == q { score = 0 }
                else if term.hasPrefix(q) || q.hasPrefix(term) { score = 1 }
                else if term.contains(q) || q.contains(term) { score = 2 }
                else { score = nil }
                if let score { best = min(best ?? score, score) }
            }
            if let best { direct[code] = best }
        }
        if !direct.isEmpty { return direct }

        // Conservative typo repair for country names only. This intentionally
        // does not fuzzy-match every city in the 30k+ city catalog.
        let qCount = q.unicodeScalars.count
        guard qCount >= 4 else { return [:] }
        let threshold = qCount >= 7 ? 2 : 1
        var fuzzy: [String: Int] = [:]
        var globalBest = Int.max
        for (code, terms) in index {
            var codeBest = Int.max
            for term in terms {
                let n = term.unicodeScalars.count
                guard abs(n - qCount) <= threshold else { continue }
                let d = editDistance(q, term, cutoff: threshold)
                codeBest = min(codeBest, d)
            }
            if codeBest <= threshold {
                globalBest = min(globalBest, codeBest)
                fuzzy[code] = codeBest
            }
        }
        return fuzzy.filter { $0.value == globalBest }.mapValues { _ in 3 }
    }

    private func countryIndex() -> [String: [String]] {
        lock.lock()
        if let cachedCountryIndex { lock.unlock(); return cachedCountryIndex }
        lock.unlock()

        let codes = Set(allEntries().map(\.countryCode).filter { !$0.isEmpty })
        let locales = [Locale(identifier: "ja_JP"), Locale(identifier: "en_US"), Locale(identifier: "ko_KR"), Locale.current]
        let manual: [String: [String]] = [
            "US": ["US", "USA", "America", "United States", "United States of America", "アメリカ", "アメリカ合衆国", "米国", "미국", "아메리카"],
            "GB": ["UK", "U.K.", "Britain", "Great Britain", "United Kingdom", "イギリス", "英国", "영국"],
            "KR": ["Korea", "South Korea", "Republic of Korea", "韓国", "大韓民国", "한국", "대한민국"],
            "JP": ["Japan", "日本", "にほん", "にっぽん", "일본"],
            "AU": ["Australia", "オーストラリア", "豪州", "호주", "오스트레일리아"],
            "CA": ["Canada", "カナダ", "캐나다"]
        ]
        var built: [String: [String]] = [:]
        for code in codes {
            var terms = [normalize(code)]
            for locale in locales {
                if let name = locale.localizedString(forRegionCode: code) { terms.append(normalize(name)) }
            }
            if let aliases = manual[code] { terms.append(contentsOf: aliases.map(normalize)) }
            built[code] = Array(Set(terms.filter { !$0.isEmpty }))
        }
        lock.lock()
        if cachedCountryIndex == nil { cachedCountryIndex = built }
        let result = cachedCountryIndex ?? built
        lock.unlock()
        return result
    }

    private func editDistance(_ a: String, _ b: String, cutoff: Int) -> Int {
        let aa = Array(a.unicodeScalars)
        let bb = Array(b.unicodeScalars)
        if abs(aa.count - bb.count) > cutoff { return cutoff + 1 }
        if aa.isEmpty { return min(bb.count, cutoff + 1) }
        var previous = Array(0...bb.count)
        for i in 1...aa.count {
            var current = Array(repeating: 0, count: bb.count + 1)
            current[0] = i
            var rowBest = current[0]
            for j in 1...bb.count {
                let cost = aa[i - 1] == bb[j - 1] ? 0 : 1
                current[j] = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
                rowBest = min(rowBest, current[j])
            }
            if rowBest > cutoff { return cutoff + 1 }
            previous = current
        }
        return previous[bb.count]
    }

    private func remember(_ value: [IOSWorldCityEntry], for key: String) {
        lock.lock(); defer { lock.unlock() }
        queryCache[key] = value
        cacheOrder.removeAll { $0 == key }
        cacheOrder.append(key)
        while cacheOrder.count > 48 {
            let old = cacheOrder.removeFirst()
            queryCache.removeValue(forKey: old)
        }
    }

    private func allEntries() -> [IOSWorldCityEntry] {
        lock.lock()
        if let entries { lock.unlock(); return entries }
        lock.unlock()

        var built: [IOSWorldCityEntry] = []
        if let url = Bundle.main.url(forResource: "world_cities", withExtension: "tsv"),
           let text = try? String(contentsOf: url, encoding: .utf8) {
            built.reserveCapacity(36_000)
            for line in text.split(whereSeparator: \.isNewline) {
                let p = line.split(separator: "\t", maxSplits: 5, omittingEmptySubsequences: false)
                guard p.count >= 5 else { continue }
                let name = String(p[0]), ascii = String(p[1]), cc = String(p[2]), zone = String(p[3])
                let pop = Int64(p[4]) ?? 0
                let alts = p.count > 5 ? String(p[5]) : ""
                let nameNorm = normalize(name), asciiNorm = normalize(ascii)
                let search = normalize(name + " " + ascii + " " + alts + " " + cc + " " + zone)
                built.append(IOSWorldCityEntry(name: name, asciiName: ascii, countryCode: cc, zoneId: zone, population: pop, search: search, nameNorm: nameNorm, asciiNorm: asciiNorm))
            }
        }
        lock.lock()
        if entries == nil { entries = built }
        let result = entries ?? built
        lock.unlock()
        return result
    }
}
