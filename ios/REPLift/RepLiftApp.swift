import SwiftUI
import WebKit
import CoreLocation
import UniformTypeIdentifiers

@main
struct RepLiftApp: App {
    var body: some Scene {
        WindowGroup {
            TrainingWebView()
                .background(Color(red: 0.10, green: 0.06, blue: 0.08))
        }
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
        view.navigationDelegate = context.coordinator
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.load(URLRequest(url: URL(string: "replift://app/index.html")!))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        if scenePhase == .active { context.coordinator.resumeNativeServices() }
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: TrainingBridge) {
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
    func resumeNativeServices() { running.refresh() }

    private var cameraResult: [String: Any]? {
        get { UserDefaults.standard.dictionary(forKey: "replift.camera.pending") }
        set { UserDefaults.standard.set(newValue, forKey: "replift.camera.pending") }
    }

    private func openCamera(_ request: [String: Any]) throws {
        guard let name = request["exercise"] as? String, let exercise = PoseExercise(rawValue: name),
              let key = request["setKey"] as? String, !key.isEmpty,
              let presenter = view?.window?.rootViewController, presenter.presentedViewController == nil else {
            throw CocoaError(.featureUnsupported)
        }
        let target = request["target"] as? Int ?? 0
        let controller = CameraCounter(exercise: exercise, target: target, sound: request["sound"] as? Bool ?? false) { [weak self] count, milliseconds in
            guard let self else { return }
            let result: [String: Any] = ["id": UUID().uuidString, "setKey": key,
                                        "count": count, "activeMilliseconds": milliseconds]
            self.cameraResult = result
            self.emit("camera", result)
        }
        presenter.present(controller, animated: true)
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
                running.refresh()
                if let cameraResult { emit("camera", cameraResult) }
                replyHandler(true, nil)
            case "runStart":
                guard let options = request["options"] as? [String: Any] else { replyHandler(nil, "Missing run options"); return }
                running.start(options)
                replyHandler(true, nil)
            case "runPause", "runResume", "runFinish", "runClear", "runLap", "runIndoor":
                if let id = request["id"] as? String { running.action(action, id: id) }
                replyHandler(true, nil)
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
                      ["json", "csv"].contains(URL(fileURLWithPath: name).pathExtension),
                      let presenter = view?.window?.rootViewController else {
                    replyHandler(nil, "Export unavailable"); return
                }
                let file = FileManager.default.temporaryDirectory.appendingPathComponent(URL(fileURLWithPath: name).lastPathComponent)
                try Data(contents.utf8).write(to: file, options: .atomic)
                let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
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
