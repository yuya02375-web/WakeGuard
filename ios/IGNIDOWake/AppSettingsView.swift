import SwiftUI
import AlarmKit
import UserNotifications
import UIKit
import UniformTypeIdentifiers

@MainActor
final class AppLanguageStore: ObservableObject {
    @Published var language: String {
        didSet { UserDefaults.standard.set(language, forKey: "ignido.app.language"); IgnidoBackupVault.persistNow() }
    }
    init() { language = UserDefaults.standard.string(forKey: "ignido.app.language") ?? "system" }
    var locale: Locale {
        switch language {
        case "ja": return Locale(identifier: "ja_JP")
        case "en": return Locale(identifier: "en_US")
        case "ko": return Locale(identifier: "ko_KR")
        default: return .autoupdatingCurrent
        }
    }
    var label: String {
        switch language { case "ja": return "日本語"; case "en": return "English"; case "ko": return "한국어"; default: return AppText.localized("システムに合わせる") }
    }
}

struct AppSettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var languageStore: AppLanguageStore
    @EnvironmentObject private var alarmStore: AlarmStore
    @EnvironmentObject private var streakStore: StreakStore
    @EnvironmentObject private var streakParityStore: StreakParityStore
    @State private var notificationStatusKey = "確認中"
    @State private var backupDocument: IgnidoBackupDocument?
    @State private var showingBackupExporter = false
    @State private var showingBackupImporter = false
    @State private var backupMessage = ""
    @State private var showingBackupMessage = false

    var body: some View {
        NavigationStack {
            Form {
                Section("アプリ設定") {
                    Picker("アプリの言語", selection: $languageStore.language) {
                        Text("システムに合わせる").tag("system")
                        Text("日本語").tag("ja")
                        Text("English").tag("en")
                        Text("한국어").tag("ko")
                    }
                    NavigationLink("時計の詳細設定") { ClockSettingsView() }
                }
                Section("アラーム") {
                    HStack { Text("AlarmKit"); Spacer(); Text(AppText.localized(alarmKitStatusKey)).foregroundStyle(statusColor(alarmKitStatusKey)) }
                    HStack { Text("通知"); Spacer(); Text(AppText.localized(notificationStatusKey)).foregroundStyle(statusColor(notificationStatusKey)) }
                    Button("アラーム権限を確認 / 許可") { Task { _ = await alarmStore.requestAuthorization() } }
                    Button("iPhoneのIGNIDO Wake設定を開く") { openAppSettings() }
                }
                Section("バックアップ") {
                    Text("アラーム・時間記録・ストリークを自動保存します。アプリ削除に備えて、手動バックアップをファイルにも保存できます。")
                        .font(.caption)
                        .foregroundStyle(IgnidoTheme.secondaryText)
                    Button("バックアップを書き出す") { prepareBackupExport() }
                    Button("バックアップを読み込む") { showingBackupImporter = true }
                }
                Section("iOSでAndroidと異なる部分") {
                    Text("iOSのシステムアラーム画面・ロック画面表示・システム振動はAlarmKitが管理します。アプリを開いた後の動画・音声・解除ミッション・強い/不規則の振動はIGNIDO Wake側で制御します。")
                        .font(.caption).foregroundStyle(IgnidoTheme.secondaryText)
                }
            }
            .scrollContentBackground(.hidden)
            .background(IgnidoTheme.background)
            .foregroundStyle(IgnidoTheme.text)
            .tint(IgnidoTheme.ember)
            .navigationTitle("設定")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完了") { dismiss() } } }
        }
        .task { await refreshNotificationStatus() }
        .fileExporter(
            isPresented: $showingBackupExporter,
            document: backupDocument,
            contentType: IgnidoBackupDocument.readableContentTypes[0],
            defaultFilename: "IGNIDO-Wake-backup.ignidobackup"
        ) { result in
            if case .failure(let error) = result { showBackupMessage(error.localizedDescription) }
            else { showBackupMessage("バックアップを書き出しました") }
        }
        .fileImporter(
            isPresented: $showingBackupImporter,
            allowedContentTypes: IgnidoBackupDocument.readableContentTypes,
            allowsMultipleSelection: false
        ) { result in
            switch result {
            case .success(let urls):
                guard let url = urls.first else { return }
                restoreBackup(from: url)
            case .failure(let error): showBackupMessage(error.localizedDescription)
            }
        }
        .alert("バックアップ", isPresented: $showingBackupMessage) {
            Button("OK", role: .cancel) { }
        } message: {
            Text(backupMessage)
        }
    }

    private func prepareBackupExport() {
        do {
            backupDocument = IgnidoBackupDocument(data: try IgnidoBackupVault.snapshotData())
            IgnidoBackupVault.persistNow()
            showingBackupExporter = true
        } catch { showBackupMessage(error.localizedDescription) }
    }

    private func restoreBackup(from url: URL) {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        do {
            let data = try Data(contentsOf: url)
            let count = try IgnidoBackupVault.apply(data)
            languageStore.language = UserDefaults.standard.string(forKey: "ignido.app.language") ?? "system"
            Task { @MainActor in
                await alarmStore.reloadFromBackupAndReschedule()
                streakStore.reload()
                streakParityStore.reload()
                showBackupMessage("バックアップを復元しました（\(count)項目）")
            }
        } catch { showBackupMessage(error.localizedDescription) }
    }

    private func showBackupMessage(_ message: String) {
        backupMessage = message
        showingBackupMessage = true
    }

    private var alarmKitStatusKey: String {
        switch alarmStore.authorizationState { case .authorized: return "設定済み"; case .denied: return "許可されていません"; default: return "確認が必要です" }
    }
    private func statusColor(_ s:String)->Color { s=="設定済み" ? .green : IgnidoTheme.hot }
    private func refreshNotificationStatus() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        notificationStatusKey = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional ? "設定済み" : "確認が必要です"
    }
    private func openAppSettings() {
        guard let url=URL(string:UIApplication.openSettingsURLString) else{return}
        UIApplication.shared.open(url)
    }
}
