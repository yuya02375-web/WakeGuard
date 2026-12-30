import Foundation
import Security
import SwiftUI
import UniformTypeIdentifiers

/// Durable backup for user-owned state. Runtime alarm sessions, snooze bridges, and active timer
/// sessions are excluded so a reinstall cannot resurrect stale ringing state.
enum IgnidoBackupVault {
    static let formatVersion = 1
    static let markerKey = "ignido.backup.initialized.v1"
    static let cloudKey = "ignido.backup.state.v1"
    private static let keychainService = "jp.ignido.wake.backup"
    private static let keychainAccount = "full-state-v1"

    private static let excludedExact: Set<String> = [
        "ignido.activity-sharing.enabled",
        "ignido.alarm.testExpiresAt.v194",
        "ignido.alarm.escapeGuards.v196",
        "ignido.timeLog.activeFolder",
        "ignido.timeLog.activeStart",
        "ignido.stopwatch.v2",
        "ignido.timer.v2",
        "ignido.multiTimers.v1"
    ]

    private static func shouldBackUp(_ key: String) -> Bool {
        guard key.hasPrefix("ignido.") else { return false }
        if excludedExact.contains(key) { return false }
        if key.hasPrefix("ignido.intent.") { return false }
        return true
    }

    static func restoreIfNeeded() {
        let defaults = UserDefaults.standard
        guard defaults.bool(forKey: markerKey) == false else { return }

        var candidate = readKeychain()
        if candidate == nil {
            let cloud = NSUbiquitousKeyValueStore.default
            _ = cloud.synchronize()
            candidate = cloud.data(forKey: cloudKey)
        }
        if let candidate { _ = try? apply(candidate) }
        defaults.set(true, forKey: markerKey)
    }

    static func persistNow() {
        UserDefaults.standard.set(true, forKey: markerKey)
        guard let data = try? snapshotData() else { return }
        writeKeychain(data)
        // Opportunistic second copy when the signed app has iCloud KVS capability.
        if data.count < 900_000 {
            let cloud = NSUbiquitousKeyValueStore.default
            cloud.set(data, forKey: cloudKey)
            _ = cloud.synchronize()
        }
    }

    static func snapshotData() throws -> Data {
        var saved: [String: Any] = [:]
        for (key, value) in UserDefaults.standard.dictionaryRepresentation() where shouldBackUp(key) {
            let probe = [key: value]
            if PropertyListSerialization.propertyList(probe, isValidFor: .binary) { saved[key] = value }
        }
        let root: [String: Any] = [
            "format": formatVersion,
            "createdAt": Date(),
            "defaults": saved
        ]
        return try PropertyListSerialization.data(fromPropertyList: root, format: .xml, options: 0)
    }

    @discardableResult
    static func apply(_ data: Data) throws -> Int {
        guard let root = try PropertyListSerialization.propertyList(from: data, options: [], format: nil) as? [String: Any],
              let format = root["format"] as? Int,
              format == formatVersion,
              let saved = root["defaults"] as? [String: Any] else {
            throw BackupError.invalidFormat
        }

        let defaults = UserDefaults.standard
        for key in defaults.dictionaryRepresentation().keys where shouldBackUp(key) { defaults.removeObject(forKey: key) }
        var count = 0
        for (key, value) in saved where shouldBackUp(key) {
            defaults.set(value, forKey: key)
            count += 1
        }
        defaults.set(true, forKey: markerKey)
        persistNow()
        return count
    }

    private static func readKeychain() -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess else { return nil }
        return item as? Data
    }

    private static func writeKeychain(_ data: Data) {
        let lookup: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount
        ]
        let update: [String: Any] = [kSecValueData as String: data]
        let status = SecItemUpdate(lookup as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            var add = lookup
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    enum BackupError: LocalizedError {
        case invalidFormat
        var errorDescription: String? { "IGNIDO Wakeのバックアップファイルではありません" }
    }
}

struct IgnidoBackupDocument: FileDocument {
    static var readableContentTypes: [UTType] { [UTType(filenameExtension: "ignidobackup") ?? .data] }
    var data: Data

    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        self.data = data
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}
