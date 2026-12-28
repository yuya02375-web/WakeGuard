import Foundation

enum AppText {
    static let key = "ignido.app.language"

    static var languageCode: String {
        let selected = UserDefaults.standard.string(forKey: key) ?? "system"
        if selected == "ja" || selected == "en" || selected == "ko" { return selected }
        for preferred in Locale.preferredLanguages {
            let p = preferred.lowercased()
            if p.hasPrefix("ja") { return "ja" }
            if p.hasPrefix("en") { return "en" }
            if p.hasPrefix("ko") { return "ko" }
        }
        return "ja"
    }

    static var locale: Locale {
        switch languageCode {
        case "en": return Locale(identifier: "en_US")
        case "ko": return Locale(identifier: "ko_KR")
        default: return Locale(identifier: "ja_JP")
        }
    }

    static func localized(_ key: String) -> String {
        let code = languageCode
        guard let path = Bundle.main.path(forResource: code, ofType: "lproj"),
              let bundle = Bundle(path: path) else { return key }
        return bundle.localizedString(forKey: key, value: key, table: nil)
    }

    static func format(_ key: String, _ args: CVarArg...) -> String {
        String(format: localized(key), locale: locale, arguments: args)
    }
}
