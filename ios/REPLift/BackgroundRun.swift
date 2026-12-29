import CoreLocation
import Foundation
import UIKit

@MainActor
final class BackgroundRun: NSObject, @preconcurrency CLLocationManagerDelegate {
    var onState: (([String: Any], [[Any]]) -> Void)?
    private var state: [String: Any] = [:]
    private var route: [[Any]] = []
    private var pending: [String: Any]?
    private var clockStart: ContinuousClock.Instant?
    private var accumulated: Double = 0
    private var lastFix: CLLocation?
    private var lastFixElapsed: Double = 0
    private var ticker: Timer?
    private var ticks = 0
    private var distance: Double = 0
    private var phase: String { state["phase"] as? String ?? "idle" }
    private var needsGPS: Bool { state["source"] as? String == "gps" }
    private var elapsed: Double {
        guard let clockStart else { return accumulated }
        let duration = clockStart.duration(to: .now).components
        return accumulated + Double(duration.seconds) + Double(duration.attoseconds) / 1e18
    }
    private lazy var manager: CLLocationManager = {
        let manager = CLLocationManager()
        manager.delegate = self
        manager.activityType = .fitness
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = 3
        manager.pausesLocationUpdatesAutomatically = false
        return manager
    }()
    private let file: URL?

    override init() {
        file = (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                             appropriateFor: nil, create: true))?.appendingPathComponent("live-run.json")
        super.init()
        if let file, let data = try? Data(contentsOf: file),
           let saved = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
           let restored = saved["state"] as? [String: Any], restored["id"] is String {
            state = restored
            route = saved["route"] as? [[Any]] ?? []
            accumulated = (state["elapsedMillis"] as? Double ?? 0) / 1000
            distance = saved["distance"] as? Double ?? 0
            if phase == "running" {
                state["phase"] = "paused"
                state["recovered"] = true
                state["gps"] = needsGPS ? "searching" : "off"
            }
        }
    }

    func start(_ options: [String: Any]) {
        guard phase == "idle", pending == nil else { publish(); return }
        if options["trackGps"] as? Bool == true {
            pending = options
            authorize()
        } else { begin(options, usingGPS: false) }
    }

    private func authorize() {
        guard let options = pending else { return }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            guard UIApplication.shared.applicationState == .active else { return }
            pending = nil
            guard manager.accuracyAuthorization == .fullAccuracy else {
                fail(options, reason: "unavailable")
                return
            }
            begin(options, usingGPS: true)
        default:
            pending = nil
            fail(options, reason: "denied")
        }
    }

    private func fail(_ options: [String: Any], reason: String) {
        var result: [String: Any] = ["phase": "idle", "gps": reason]
        if let request = options["startRequestId"] as? String { result["failedStartId"] = request }
        onState?(result, [])
    }

    private func begin(_ options: [String: Any], usingGPS: Bool) {
        let now = Date()
        state = ["id": UUID().uuidString, "date": ISO8601DateFormatter().string(from: now),
                 "activityDay": IgnidoStreakShare.day(now), "phase": "running", "canGps": true,
                 "source": usingGPS ? "gps" : "manual", "gps": usingGPS ? "searching" : options["fallback"] as? String ?? "off",
                 "mode": options["mode"] as? String ?? "outdoor", "manualLaps": [[Int]]()]
        for key in ["goalSeconds", "goalMeters", "goalPaceSeconds", "intervalPlan", "practice", "courseSlotId"] {
            if let value = options[key], !(value is NSNull) { state[key] = value }
        }
        state["saveRoute"] = usingGPS && options["saveRoute"] as? Bool == true
        startClock()
        checkpoint()
    }

    func action(_ action: String, id: String) {
        guard state["id"] as? String == id else { publish(); return }
        switch action {
        case "runPause" where phase == "running":
            stopClock()
            state["phase"] = "paused"
        case "runResume" where phase == "paused":
            state["phase"] = "running"
            state["recovered"] = false
            startClock()
        case "runFinish" where phase == "running" || phase == "paused":
            stopClock()
            state["phase"] = "finished"
        case "runClear":
            stopClock()
            accumulated = 0
            distance = 0
            route = []
            state = [:]
        case "runLap" where phase == "running":
            let seconds = Int(elapsed)
            var laps = state["manualLaps"] as? [[Int]] ?? []
            if seconds > (laps.last?.first ?? 0), laps.count < 500 {
                laps.append([seconds, Int(distance.rounded())])
                state["manualLaps"] = laps
            }
        case "runIndoor" where distance == 0 && (phase == "running" || phase == "paused"):
            stopGPS()
            state["source"] = "manual"
            state["gps"] = "off"
            state["mode"] = "treadmill"
            state["saveRoute"] = false
            route = []
        default: break
        }
        checkpoint()
    }

    private func startClock() {
        clockStart = .now
        if needsGPS {
            if [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus),
               manager.accuracyAuthorization == .fullAccuracy {
                state["gps"] = "searching"
                manager.allowsBackgroundLocationUpdates = true
                manager.showsBackgroundLocationIndicator = true
                manager.startUpdatingLocation()
            } else { state["gps"] = "denied" }
        }
        ticker?.invalidate()
        ticker = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                self.ticks += 1
                if let fix = self.lastFix, Date().timeIntervalSince(fix.timestamp) > 15, self.needsGPS {
                    self.state["gps"] = "searching"
                    self.lastFix = nil
                }
                if self.ticks.isMultiple(of: 5) { self.checkpoint() }
                else { self.publish() }
            }
        }
    }

    private func stopGPS() {
        if needsGPS {
            manager.stopUpdatingLocation()
            manager.allowsBackgroundLocationUpdates = false
        }
        lastFix = nil
    }

    private func stopClock() {
        accumulated = elapsed
        clockStart = nil
        ticker?.invalidate()
        ticker = nil
        stopGPS()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if pending != nil { authorize(); return }
        guard phase == "running", needsGPS else { return }
        if ![.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus) ||
            manager.accuracyAuthorization != .fullAccuracy {
            stopGPS()
            state["gps"] = "denied"
            checkpoint()
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard phase == "running", needsGPS else { return }
        state["gps"] = (error as? CLError)?.code == .denied ? "denied" : "searching"
        checkpoint()
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations fixes: [CLLocation]) {
        guard phase == "running", needsGPS, (state["gps"] as? String) != "denied" else { return }
        for fix in fixes.sorted(by: { $0.timestamp < $1.timestamp }) {
            guard (0...35).contains(fix.horizontalAccuracy), abs(fix.timestamp.timeIntervalSinceNow) < 45,
                  CLLocationCoordinate2DIsValid(fix.coordinate) else { continue }
            state["accuracyMeters"] = fix.horizontalAccuracy
            state["gps"] = "active"
            var segmentStart = true
            if let previous = lastFix {
                let interval = fix.timestamp.timeIntervalSince(previous.timestamp)
                guard interval > 0 else { continue }
                if interval <= 30 {
                    let delta = fix.distance(from: previous)
                    let floor = max(3, min(12, (fix.horizontalAccuracy + previous.horizontalAccuracy) / 3))
                    guard delta >= floor else { continue }
                    guard delta / interval <= 12 else { continue }
                    let boundary = (Int(distance / 1000) + 1) * 1000
                    if Int(distance + delta) >= boundary {
                        var laps = state["lapSeconds"] as? [Int] ?? []
                        let fraction = (Double(boundary) - distance) / delta
                        let current = max(lastFixElapsed, elapsed + min(0, fix.timestamp.timeIntervalSinceNow))
                        let split = Int((lastFixElapsed + fraction * (current - lastFixElapsed)).rounded())
                        if laps.count == boundary / 1000 - 1 {
                            let seconds = max(1, split - laps.reduce(0, +))
                            laps.append(seconds)
                            state["lapSeconds"] = laps
                            state["splitPaceSeconds"] = seconds
                        }
                    }
                    distance += delta
                    segmentStart = false
                }
            }
            lastFixElapsed = max(0, elapsed + min(0, fix.timestamp.timeIntervalSinceNow))
            lastFix = fix
            if state["saveRoute"] as? Bool == true {
                if route.count < 16_000 {
                    route.append([fix.coordinate.latitude, fix.coordinate.longitude,
                                  Int(fix.timestamp.timeIntervalSince1970 * 1000), segmentStart])
                } else { state["routeTruncated"] = true }
            }
        }
        checkpoint()
    }

    private func snapshot() -> [String: Any] {
        guard !state.isEmpty else { return ["phase": "idle"] }
        var result = state
        let seconds = Int(elapsed)
        result["elapsedMillis"] = Int(elapsed * 1_000)
        result["seconds"] = seconds
        result["distanceMeters"] = Int(distance.rounded())
        result["distanceKm"] = distance / 1_000
        if distance >= 20 { result["paceSeconds"] = Double(seconds) * 1_000 / distance }
        result["foreground"] = UIApplication.shared.applicationState == .active
        return result
    }

    func refresh() {
        if pending != nil { authorize() }
        publish()
    }

    private func publish() { onState?(snapshot(), phase == "finished" ? route : []) }

    private func checkpoint() {
        if let file {
            do {
                if state.isEmpty {
                    if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
                } else {
                    let data = try JSONSerialization.data(withJSONObject: ["state": snapshot(), "route": route, "distance": distance])
                    try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                }
            } catch {
                NSLog("REP LIFT live run checkpoint: %@", error.localizedDescription)
            }
        }
        publish()
    }
}
