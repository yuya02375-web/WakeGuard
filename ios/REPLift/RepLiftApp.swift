import SwiftUI
import WebKit
import AudioToolbox
import UserNotifications
import CoreLocation
import UniformTypeIdentifiers

@main
struct RepLiftApp: App {
    @UIApplicationDelegateAdaptor(TrainingNotifications.self) private var notifications
    var body: some Scene {
        WindowGroup {
            TrainingWebView()
                .background(Color(red: 0.10, green: 0.06, blue: 0.08))
        }
    }
}

final class TrainingNotifications: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey:Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard let destination = response.notification.request.content.userInfo["destination"] as? String else { return }
        await TrainingShortcutRoute.open(destination)
    }
}

struct TrainingWebView: UIViewRepresentable {
    @Environment(\.scenePhase) private var scenePhase
    func makeCoordinator() -> TrainingBridge { TrainingBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(TrainingAssets(), forURLScheme: "replift")
        configuration.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "replift")
        if let url = Bundle.main.url(forResource: "TrainingPlatform", withExtension: "js"),
           let script = try? String(contentsOf: url, encoding: .utf8) {
            configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let view = WKWebView(frame: .zero, configuration: configuration)
        context.coordinator.view = view
        NotificationCenter.default.addObserver(context.coordinator,selector:#selector(TrainingBridge.shortcutChanged(_:)),
            name:TrainingShortcutRoute.changed,object:nil)
        view.navigationDelegate = context.coordinator
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.load(URLRequest(url: URL(string: "replift://app/index.html")!))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        if scenePhase == .active { context.coordinator.resumeNativeServices() }
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: TrainingBridge) {
        NotificationCenter.default.removeObserver(coordinator)
        coordinator.endTracking()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "replift", contentWorld: .page)
    }
}

final class TrainingAssets: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let remote = task.request.url, remote.host == "app",
              let root = Bundle.main.resourceURL?.appendingPathComponent("rep-lift", isDirectory: true) else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let file = root.appendingPathComponent(String(remote.path.dropFirst())).standardizedFileURL
        let mimeTypes = ["html": "text/html", "css": "text/css", "js": "application/javascript",
                         "woff2": "font/woff2", "webp": "image/webp", "svg": "image/svg+xml"]
        guard file.path.hasPrefix(root.standardizedFileURL.path + "/"),
              let bytes = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let mime = mimeTypes[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType
        task.didReceive(URLResponse(url: remote, mimeType: mime, expectedContentLength: bytes.count, textEncodingName: nil))
        task.didReceive(bytes)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}
}

@MainActor
final class TrainingBridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, @preconcurrency CLLocationManagerDelegate {
    weak var view: WKWebView?
    private lazy var location: CLLocationManager = {
        let manager = CLLocationManager()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.activityType = .fitness
        return manager
    }()
    private var tracking = false
    private lazy var running: BackgroundRun = {
        let engine = BackgroundRun()
        engine.onState = { [weak self] state, route in
            self?.emit("run", ["state": state, "route": route])
        }
        return engine
    }()
    private var pageReady = false
    @objc func shortcutChanged(_ notification: Notification) { consumeShortcut() }
    private func consumeShortcut() {
        guard pageReady, let dest = TrainingShortcutRoute.pending, cameraScreen?.viewIfLoaded?.window == nil else { return }
        TrainingShortcutRoute.pending = nil
        emit("surface",["destination":dest])
    }

    func resumeNativeServices() { running.refresh(); consumeShortcut() }

    private var cameraResult: [String: Any]? {
        get { UserDefaults.standard.dictionary(forKey: "replift.camera.pending") }
        set { UserDefaults.standard.set(newValue, forKey: "replift.camera.pending") }
    }

    private weak var cameraScreen: CameraCounter?
    private func openCamera(_ request: [String: Any]) throws {
        let sources = request["sets"] as? [[String:Any]] ?? [request]
        let items = sources.compactMap { CameraCounter.Item($0) }
        let practice = request["practice"] as? Bool == true
        guard !items.isEmpty, items.count <= 120, items.count == sources.count,
              practice || cameraResult == nil,
              let presenter = view?.window?.rootViewController, presenter.presentedViewController == nil else {
            throw CocoaError(.featureUnsupported)
        }
        let controller = CameraCounter(queue:items,
            sound:request["sounds"] as? Bool ?? request["sound"] as? Bool ?? false,
            vibrate:request["vibration"] as? Bool ?? false,
            automatic:request["handsFree"] as? Bool ?? false,practice:practice) { [weak self] value, final in
            guard let self else { return }
            self.cameraResult = value.isEmpty ? nil : value
            if final && !value.isEmpty { self.emit("camera",value) }
        }
        cameraScreen = controller
        presenter.present(controller, animated:true)
    }

    private var latestSummary: [String:Any] = [:]
    private var restNotice: [String:Any] = [:]
    private let notificationCenter = UNUserNotificationCenter.current()
    private let reminderIDs = (0..<40).map { "training.day.\($0)" }

    private func scheduleBreak() {
        let key = "training.rest"
        notificationCenter.removePendingNotificationRequests(withIdentifiers: [key])
        guard let deadline = restNotice["until"] as? Double else { return }
        let seconds = deadline / 1000 - Date().timeIntervalSince1970
        guard seconds > 0 else { return }
        let content = UNMutableNotificationContent()
        content.title = "休憩終了"
        if let id = restNotice["id"] as? String { content.userInfo = ["destination":"rest-"+id] }
        let count = restNotice["count"] as? Int ?? 0
        content.body = count > 0 ? "\(count)セット完了。次のセットを始めましょう。" : "次のセットを始めましょう。"
        content.sound = .default
        notificationCenter.add(UNNotificationRequest(identifier:key, content:content,
            trigger:UNTimeIntervalNotificationTrigger(timeInterval:max(1,seconds), repeats:false)), withCompletionHandler:nil)
    }

    private func scheduleDays() {
        notificationCenter.removePendingNotificationRequests(withIdentifiers: reminderIDs)
        func minutes(_ value: Any?) -> Int? {
            guard let value = value as? String else { return nil }
            let parts = value.split(separator:":").compactMap { Int($0) }
            guard parts.count == 2, (0..<24).contains(parts[0]), (0..<60).contains(parts[1]) else { return nil }
            return parts[0]*60 + parts[1]
        }
        guard let settings = latestSummary["reminders"] as? [String:Any], settings["enabled"] as? Bool == true,
              let time = minutes(settings["time"]), let start = minutes(settings["quietStart"]),
              let end = minutes(settings["quietEnd"]), let days = latestSummary["days"] as? [String] else { return }
        if start <= end ? (start..<end).contains(time) : (time >= start || time < end) { return }
        let calendar = Calendar(identifier:.gregorian)
        var index = 0
        for day in Set(days).sorted() {
            if index == reminderIDs.count { break }
            if latestSummary["runInProgress"] as? Bool == true && day == latestSummary["day"] as? String { continue }
            let parts = day.split(separator:"-").compactMap { Int($0) }
            guard parts.count == 3 else { continue }
            let date = DateComponents(calendar:calendar, year:parts[0], month:parts[1], day:parts[2], hour:time/60, minute:time%60)
            guard date.isValidDate, let instant = date.date, instant > Date() else { continue }
            let content = UNMutableNotificationContent()
            content.title = "今日のトレーニング"
            content.userInfo = ["destination":"home-workout"]
            content.body = "予定したメニューを確認しましょう。"
            content.sound = .default
            notificationCenter.add(UNNotificationRequest(identifier:reminderIDs[index], content:content,
                trigger:UNCalendarNotificationTrigger(dateMatching:date,repeats:false)), withCompletionHandler:nil)
            index += 1
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "replift",
              message.frameInfo.request.url?.host == "app",
              let request = message.body as? [String: Any], let action = request["op"] as? String else {
            replyHandler(nil, "Invalid request")
            return
        }
        do {
            switch action {
            case "load":
                let file = try databaseURL()
                if !FileManager.default.fileExists(atPath: file.path) { replyHandler(NSNull(), nil) }
                else { replyHandler(try String(contentsOf: file, encoding: .utf8), nil) }
            case "save":
                guard let json = request["json"] as? String else { replyHandler(nil, "Missing training data"); return }
                try Data(json.utf8).write(to: databaseURL(), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                replyHandler(true, nil)
            case "nativeRestore":
                pageReady = true
                running.refresh()
                consumeShortcut()
                if cameraScreen?.viewIfLoaded?.window == nil, let cameraResult { emit("camera", cameraResult) }
                replyHandler(true, nil)
            case "runStart":
                guard let options = request["options"] as? [String: Any] else { replyHandler(nil, "Missing run options"); return }
                running.start(options)
                replyHandler(true, nil)
            case "runPause", "runResume", "runFinish", "runClear", "runLap", "runIndoor":
                if let id = request["id"] as? String { running.action(action, id: id) }
                replyHandler(true, nil)
            case "notificationPermission":
                Task { @MainActor in
                    let allowed = (try? await self.notificationCenter.requestAuthorization(options:[.alert,.sound])) ?? false
                    if allowed { self.scheduleDays(); self.scheduleBreak() }
                    replyHandler(allowed,nil)
                }
            case "scheduleTraining":
                latestSummary = request
                scheduleDays()
                replyHandler(true,nil)
            case "restNotice":
                restNotice = request
                scheduleBreak()
                replyHandler(true,nil)
            case "setCue":
                if request["vibration"] as? Bool == true { UINotificationFeedbackGenerator().notificationOccurred(.success) }
                if request["sound"] as? Bool == true { AudioServicesPlaySystemSound(1104) }
                replyHandler(true,nil)
            case "cameraOpen":
                try openCamera(request)
                replyHandler(true, nil)
            case "cameraAcknowledge":
                if request["id"] as? String == cameraResult?["id"] as? String { cameraResult = nil }
                replyHandler(true, nil)
            case "activityShare":
                let days = request["days"] as? [String] ?? []
                let snapshot = try IgnidoStreakShare.update(.training, days: days, consent: request["enabled"] as? Bool)
                replyHandler(String(decoding: try JSONEncoder().encode(snapshot), as: UTF8.self), nil)
            case "watch":
                tracking = true
                updateLocationAuthorization()
                replyHandler(true, nil)
            case "stop":
                endTracking()
                replyHandler(true, nil)
            case "awake":
                UIApplication.shared.isIdleTimerDisabled = request["enabled"] as? Bool ?? false
                replyHandler(true, nil)
            case "export":
                guard let contents = request["text"] as? String, let name = request["name"] as? String,
                      ["json", "csv", "gpx"].contains(URL(fileURLWithPath: name).pathExtension),
                      let presenter = view?.window?.rootViewController, presenter.presentedViewController == nil else {
                    replyHandler(nil, "Export unavailable"); return
                }
                let folder = FileManager.default.temporaryDirectory.appendingPathComponent("replift-export-"+UUID().uuidString,isDirectory:true)
                try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
                let file = folder.appendingPathComponent(URL(fileURLWithPath:name).lastPathComponent)
                try Data(contents.utf8).write(to:file,options:[.atomic,.completeFileProtection])
                let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                sheet.completionWithItemsHandler = { _,_,_,_ in
                    try? FileManager.default.removeItem(at:folder)
                }
                if let popover = sheet.popoverPresentationController, let view {
                    popover.sourceView = view
                    popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                }
                presenter.present(sheet, animated: true)
                replyHandler(true, nil)
            default:
                replyHandler(nil, "Unsupported operation")
            }
        } catch {
            replyHandler(nil, error.localizedDescription)
        }
    }

    private func databaseURL() throws -> URL {
        let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        return directory.appendingPathComponent("training.json")
    }

    func endTracking() {
        if tracking { location.stopUpdatingLocation() }
        tracking = false
        UIApplication.shared.isIdleTimerDisabled = false
    }

    private func updateLocationAuthorization() {
        guard tracking else { return }
        switch location.authorizationStatus {
        case .notDetermined:
            location.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            location.startUpdatingLocation()
        default:
            endTracking()
            emit("error", ["code": 1, "message": "位置情報の許可が必要です"])
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { updateLocationAuthorization() }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard tracking else { return }
        for location in locations where location.horizontalAccuracy >= 0 {
            emit("position", ["coords": ["latitude": location.coordinate.latitude, "longitude": location.coordinate.longitude,
                                         "accuracy": location.horizontalAccuracy],
                              "timestamp": location.timestamp.timeIntervalSince1970 * 1000])
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard tracking, (error as? CLError)?.code != .locationUnknown else { return }
        endTracking()
        let code = (error as? CLError)?.code == .denied ? 1 : 2
        emit("error", ["code": code, "message": error.localizedDescription])
    }

    private func emit(_ type: String, _ value: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: value),
              let json = String(data: data, encoding: .utf8) else { return }
        view?.evaluateJavaScript("globalThis.RepLiftIOS?.receive('\(type)', \(json))", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, url.scheme == "replift", url.host == "app" else { return .cancel }
        return .allow
    }
}

import AppIntents
@MainActor
enum TrainingShortcutRoute {
    static let changed = Notification.Name("ignido.Training.shortcut")
    static var pending: String?
    static func open(_ destination:String) {
        pending = destination
        NotificationCenter.default.post(name:changed,object:nil)
    }
}

struct ContinueTrainingShortcut: AppIntent {
    static let title: LocalizedStringResource = "今日の運動を開く"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        TrainingShortcutRoute.open("home-workout")
        return .result()
    }
}

struct StartJogShortcut: AppIntent {
    static let title: LocalizedStringResource = "ランを開く"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        TrainingShortcutRoute.open("run")
        return .result()
    }
}

struct OpenStretchShortcut: AppIntent {
    static let title: LocalizedStringResource = "ストレッチを開く"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        TrainingShortcutRoute.open("mobility")
        return .result()
    }
}

struct TrainingRecordShortcut: AppIntent {
    static let title: LocalizedStringResource = "運動記録を開く"
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult {
        TrainingShortcutRoute.open("history")
        return .result()
    }
}

struct TrainingCommands: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent:ContinueTrainingShortcut(),phrases:["\(.applicationName)で今日の運動を開く"],shortTitle:"今日の運動を開く",systemImageName:"figure.strengthtraining.traditional")
        AppShortcut(intent:StartJogShortcut(),phrases:["\(.applicationName)でランを開く"],shortTitle:"ランを開く",systemImageName:"figure.run")
        AppShortcut(intent:OpenStretchShortcut(),phrases:["\(.applicationName)でストレッチを開く"],shortTitle:"ストレッチを開く",systemImageName:"figure.flexibility")
        AppShortcut(intent:TrainingRecordShortcut(),phrases:["\(.applicationName)で運動記録を開く"],shortTitle:"運動記録を開く",systemImageName:"chart.bar")
    }
}
