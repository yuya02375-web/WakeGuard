import CoreLocation
import Foundation
import UIKit
import AVFoundation
import AudioToolbox

@MainActor
final class BackgroundRun: NSObject, @preconcurrency CLLocationManagerDelegate {
    var onState: (([String: Any], [[Any]]) -> Void)?
    private var state: [String: Any] = [:]
    private let speaker = AVSpeechSynthesizer()
    private var earliestFix = Date.distantPast
    private var segments: [[Int]] = []
    private var gaps: [[Int]] = []
    private var span = 0
    private var pausedAt: Date?
    private var pausedMillis = 0
    private var movingMillis = 0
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
            segments = saved["segments"] as? [[Int]] ?? []
            gaps = saved["gaps"] as? [[Int]] ?? []
            movingMillis = saved["moving"] as? Int ?? 0
            pausedMillis = saved["paused"] as? Int ?? 0
            span = segments.last?.last ?? 0
            if let stamp = saved["pausedAt"] as? Double, stamp > 0 { pausedAt = Date(timeIntervalSince1970:stamp) }
            route = saved["route"] as? [[Any]] ?? []
            accumulated = (state["elapsedMillis"] as? Double ?? 0) / 1000
            distance = saved["distance"] as? Double ?? 0
            lastFixElapsed = accumulated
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
        segments = []
        gaps = []
        pausedAt = nil
        pausedMillis = 0
        movingMillis = 0
        span = 0
        lastFixElapsed = 0
        state = ["id": UUID().uuidString, "date": ISO8601DateFormatter().string(from: now),
                 "activityDay": IgnidoStreakShare.day(now), "phase": "running", "canGps": true,
                 "source": usingGPS ? "gps" : "manual", "gps": usingGPS ? "searching" : options["fallback"] as? String ?? "off",
                 "mode": options["mode"] as? String ?? "outdoor", "manualLaps": [[Int]]()]
        for key in ["goalSeconds", "goalMeters", "goalPaceSeconds", "intervalPlan", "practice", "courseSlotId", "sound", "vibration", "paceCue", "paceCueSound", "paceCueVibration"] {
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
            pausedAt = Date()
        case "runResume" where phase == "paused":
            state["phase"] = "running"
            state["recovered"] = false
            startClock()
        case "runFinish" where phase == "running" || phase == "paused":
            stopClock()
            closePause()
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
        closePause()
        earliestFix = Date()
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
                self.guide()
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
        speaker.stopSpeaking(at: .immediate)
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
            guard fix.timestamp >= earliestFix, (0...35).contains(fix.horizontalAccuracy), abs(fix.timestamp.timeIntervalSinceNow) < 45,
                  CLLocationCoordinate2DIsValid(fix.coordinate) else { continue }
            state["accuracyMeters"] = fix.horizontalAccuracy
            state["gps"] = "active"
            let instant = max(lastFixElapsed, elapsed + min(0, fix.timestamp.timeIntervalSinceNow))
            var segmentStart = true
            if let previous = lastFix {
                let interval = fix.timestamp.timeIntervalSince(previous.timestamp)
                guard interval > 0 else { continue }
                if interval <= 15 {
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
                    let from = Int(lastFixElapsed * 1000)
                    let to = Int(instant * 1000)
                    if to > from {
                        movingMillis += to - from
                        if segments.count < 30000 {
                            segments.append([from, to, Int((distance*1000).rounded()), Int(((distance+delta)*1000).rounded()), span])
                        } else { state["proofTruncated"] = true }
                    }
                    distance += delta
                    segmentStart = false
                }
            }
            if segmentStart {
                span += 1
                if instant - lastFixElapsed > 15 && gaps.count < 30000 {
                    gaps.append([Int(lastFixElapsed * 1000), Int(instant * 1000), Int((distance*1000).rounded())])
                }
            }
            lastFixElapsed = instant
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

    private func closePause() {
        if let pausedAt { pausedMillis += Int(max(0,Date().timeIntervalSince(pausedAt))*1000) }
        pausedAt = nil
    }

    private func cue(_ message: String, pace: Bool = false) {
        if state[pace ? "paceCueVibration" : "vibration"] as? Bool == true { AudioServicesPlaySystemSound(kSystemSoundID_Vibrate) }
        guard state[pace ? "paceCueSound" : "sound"] as? Bool == true else { return }
        let phrase = AVSpeechUtterance(string:message)
        phrase.voice = AVSpeechSynthesisVoice(language:"ja-JP")
        speaker.speak(phrase)
    }

    private var recentPace: Int? {
        guard phase == "running", state["gps"] as? String == "active", let last = segments.last,
              last[4] == span, Int(elapsed * 1000) - last[1] < 15000 else { return nil }
        let threshold = last[3] - 300000
        let start = state["stepStart"] as? Int ?? 0
        for row in segments.reversed() {
            if row[4] != span || row[0] < start { return nil }
            if row[2] <= threshold && row[3] > row[2] {
                let fraction = Double(threshold - row[2]) / Double(row[3] - row[2])
                let duration = Double(last[1] - row[0]) - Double(row[1] - row[0]) * fraction
                return max(1,Int((duration/300).rounded()))
            }
        }
        return nil
    }

    private func guide() {
        guard phase == "running" else { return }
        let seconds = Int(elapsed)
        if let plan = state["intervalPlan"] as? [String:Any], let steps = plan["steps"] as? [[String:Any]],
           let rounds = plan["rounds"] as? Int, !steps.isEmpty, (1...1000).contains(rounds) {
            let length = steps.reduce(0) { $0 + max(1,min(3600,$1["seconds"] as? Int ?? 1)) }
            let round = min(rounds,seconds / length)
            var offset = seconds % length
            var index = round * steps.count
            var message = "インターバル終了"
            if round < rounds {
                for step in steps {
                    let duration = max(1,min(3600,step["seconds"] as? Int ?? 1))
                    if offset < duration {
                        message = step["type"] as? String == "walk" ? "歩きましょう" : "走りましょう"
                        break
                    }
                    offset -= duration
                    index += 1
                }
            }
            if index != (state["lastStep"] as? Int ?? 0) {
                state["lastStep"] = index
                state["stepStart"] = Int(elapsed * 1000)
                cue(message)
            }
        }
        let timeGoal = state["goalSeconds"] as? Int ?? 0
        let distanceGoal = state["goalMeters"] as? Double ?? 0
        if state["goalAnnounced"] as? Bool != true &&
            ((timeGoal > 0 && seconds >= timeGoal) || (distanceGoal > 0 && distance >= distanceGoal)) {
            state["goalAnnounced"] = true
            cue("目標を達成しました")
            return
        }
        guard needsGPS, state["gps"] as? String == "active", let mode = state["paceCue"] as? String,
              ["500m","1km","target"].contains(mode), distance >= 100 else { return }
        let pace = Int((elapsed * 1000 / distance).rounded())
        if mode == "target" {
            guard let recent = recentPace, let target = state["goalPaceSeconds"] as? Int, target > 0,
                  seconds - (state["lastPaceTip"] as? Int ?? 0) >= 60 else { return }
            state["lastPaceTip"] = seconds
            let diff = recent - target
            if abs(diff) >= 10 { cue("直近300メートルは目標より1キロあたり\(abs(diff))秒" + (diff > 0 ? "遅めです" : "速めです"),pace:true) }
        } else {
            let unit = mode == "500m" ? 500 : 1000
            let marker = Int(distance) / unit
            if marker > (state["lastMarker"] as? Int ?? 0) {
                state["lastMarker"] = marker
                cue("\(marker * unit)メートル。平均ペース、\(pace/60)分\(pace%60)秒",pace:true)
            }
        }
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
        if phase == "finished" && needsGPS {
            let active = Int(elapsed * 1000)
            var allGaps = gaps
            if active - Int(lastFixElapsed * 1000) > 15000 && gaps.count < 30000 {
                allGaps.append([Int(lastFixElapsed * 1000),active,Int((distance*1000).rounded())])
            }
            let trusted = max(0,active - allGaps.reduce(0) { $0 + $1[1] - $1[0] })
            let proof: [String:Any] = ["version":1, "elapsedMillis":active+pausedMillis, "activeMillis":active,
                "manualPausedMillis":pausedMillis, "trustedMillis":trusted, "movingMillis":min(trusted,movingMillis),
                "segments":segments, "gaps":allGaps, "truncated":state["proofTruncated"] as? Bool ?? false]
            result["runEvidence"] = proof
        }
        if let recent = recentPace { result["recentPaceSeconds"] = recent }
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
                    let data = try JSONSerialization.data(withJSONObject: ["state": snapshot(), "route": route, "distance": distance, "segments":segments, "gaps":gaps, "moving":movingMillis, "paused":pausedMillis, "pausedAt":pausedAt?.timeIntervalSince1970 ?? 0])
                    try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                }
            } catch {
                NSLog("REP LIFT live run checkpoint: %@", error.localizedDescription)
            }
        }
        publish()
    }
}
