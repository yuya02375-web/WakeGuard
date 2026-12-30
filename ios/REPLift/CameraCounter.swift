@preconcurrency import AVFoundation
import AudioToolbox
import UIKit
import Vision

private final class CameraFrames: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable {
    // All capture and Vision state is confined to this serial queue.
    let queue = DispatchQueue(label: "jp.ignido.replift.camera")
    let session = AVCaptureSession()
    private let exercise: PoseExercise
    private let front: Bool
    private let onMetric: @Sendable (Double?) -> Void
    private let request = VNDetectHumanBodyPoseRequest()
    private var lastFrame: TimeInterval = 0

    init(exercise: PoseExercise, front: Bool, onMetric: @escaping @Sendable (Double?) -> Void) {
        self.exercise = exercise
        self.front = front
        self.onMetric = onMetric
    }

    func start(onFailure: @escaping @Sendable () -> Void) {
        queue.async { [self] in
            if session.inputs.isEmpty {
                guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: front ? .front : .back),
                      let input = try? AVCaptureDeviceInput(device: camera) else { onFailure(); return }
                let output = AVCaptureVideoDataOutput()
                output.alwaysDiscardsLateVideoFrames = true
                session.beginConfiguration()
                session.sessionPreset = .medium
                guard session.canAddInput(input), session.canAddOutput(output) else {
                    session.commitConfiguration()
                    onFailure()
                    return
                }
                session.addInput(input)
                session.addOutput(output)
                output.setSampleBufferDelegate(self, queue: queue)
                session.commitConfiguration()
            }
            if !session.isRunning { session.startRunning() }
            if !session.isRunning { onFailure() }
        }
    }

    func stop() { queue.async { [self] in if session.isRunning { session.stopRunning() } } }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastFrame >= 0.075 else { return }
        lastFrame = now
        do {
            try VNImageRequestHandler(cmSampleBuffer: sampleBuffer, orientation: front ? .leftMirrored : .right).perform([request])
            let people = request.results ?? []
            guard people.count == 1, let person = people.first else { onMetric(nil); return }
            onMetric(measure(try person.recognizedPoints(.all)))
        } catch { onMetric(nil) }
    }

    private var standing: (left:CGFloat,right:CGFloat,hip:CGFloat,torso:CGFloat)?
    private func measure(_ points: [VNHumanBodyPoseObservation.JointName: VNRecognizedPoint]) -> Double? {
        typealias Joint = VNHumanBodyPoseObservation.JointName
        let left: [Joint]
        let right: [Joint]
        if exercise == .reverseLunge {
            let joints:[Joint] = [.leftShoulder,.leftHip,.leftKnee,.leftAnkle,.rightShoulder,.rightHip,.rightKnee,.rightAnkle]
            let p = joints.compactMap { name -> CGPoint? in
                guard let joint = points[name], joint.confidence >= 0.38 else { return nil }
                return CGPoint(x:joint.location.x*0.75,y:joint.location.y)
            }
            guard p.count == 8, let a = angle(p[1],p[2],p[3]), let b = angle(p[5],p[6],p[7]) else { return nil }
            let hip = (p[1].y+p[5].y)/2
            let torso = (p[0].y+p[4].y)/2 - hip
            guard torso > 0.08, hip > max(p[3].y,p[7].y) else { return nil }
            let gap = abs(p[3].x-p[7].x)
            if min(a,b) >= 150 && gap < torso*0.55 {
                standing = (p[3].x,p[7].x,hip,torso)
                return 0
            }
            guard let base = standing else { return nil }
            let l = abs(p[3].x-base.left), r = abs(p[7].x-base.right)
            guard gap > base.torso*0.95, base.hip-hip >= base.torso*0.15,
                (64...133).contains(a), (64...133).contains(b), abs(l-r) > base.torso*0.30 else { return 2 }
            return l > r ? -1 : 1
        }
        switch exercise {
        case .reverseLunge: return nil
        case .pushup, .kneePushup, .closePushup:
            left = [.leftWrist, .leftElbow, .leftShoulder, .leftHip]
            right = [.rightWrist, .rightElbow, .rightShoulder, .rightHip]
        case .squat, .dumbbellSquat, .bridge, .crunch, .plank:
            left = [.leftShoulder, .leftHip, .leftKnee, .leftAnkle]
            right = [.rightShoulder, .rightHip, .rightKnee, .rightAnkle]
        }
        let side = [left, right].compactMap { joints -> [VNRecognizedPoint]? in
            let values = joints.compactMap { points[$0] }
            guard values.count == joints.count, values.allSatisfy({ $0.confidence >= 0.38 }) else { return nil }
            return values
        }.max { a, b in a.reduce(0) { $0 + $1.confidence } < b.reduce(0) { $0 + $1.confidence } }
        guard let side else { return nil }
        // The portrait Vision image is 3:4. Normalize both axes to image height.
        let p = side.map { CGPoint(x: $0.location.x * 0.75, y: $0.location.y) }
        switch exercise {
        case .pushup, .kneePushup, .closePushup:
            guard abs(p[2].x - p[3].x) > 0.06, abs(p[2].y - p[3].y) < 0.19 else { return nil }
            return angle(p[0], p[1], p[2])
        case .reverseLunge: return nil
        case .plank:
            guard let hip = angle(p[0],p[1],p[3]), let knee = angle(p[1],p[2],p[3]) else { return nil }
            let width = abs(p[0].x-p[3].x)
            return width > 0.21 && abs(p[0].y-p[3].y) < width*0.48 && hip >= 158 && knee >= 152 ? 1 : 0
        case .squat, .dumbbellSquat:
            guard p[0].y > p[1].y, p[1].y > p[3].y else { return nil }
            return angle(p[1], p[2], p[3])
        case .bridge:
            guard p[2].y > p[3].y, abs(p[0].y - p[1].y) < 0.22 else { return nil }
            return angle(p[0], p[1], p[2]).map { -$0 }
        case .crunch:
            guard p[2].y > p[3].y, abs(p[0].x - p[1].x) > 0.04 else { return nil }
            return -atan2(max(0, p[0].y - p[1].y), abs(p[0].x - p[1].x)) * 180 / .pi
        }
    }

    private func angle(_ first: CGPoint, _ vertex: CGPoint, _ last: CGPoint) -> Double? {
        let a = CGVector(dx: first.x - vertex.x, dy: first.y - vertex.y)
        let b = CGVector(dx: last.x - vertex.x, dy: last.y - vertex.y)
        let length = hypot(a.dx, a.dy) * hypot(b.dx, b.dy)
        guard length > 0.0009 else { return nil }
        let cosine = Double((a.dx * b.dx + a.dy * b.dy) / length)
        return acos(max(-1.0, min(1.0, cosine))) * 180.0 / Double.pi
    }
}

final class CameraCounter: UIViewController {
    struct Item {
        let key: String
        let exercise: PoseExercise
        let target: Int
        let rest: Int
        let initialCount: Int
        let initialLeft: Int
        let initialRight: Int

        init?(_ source: [String: Any]) {
            guard let raw = source["exercise"] as? String, let ex = PoseExercise(rawValue: raw),
                  let id = source["setKey"] as? String, !id.isEmpty else { return nil }
            key = id
            exercise = ex
            target = min(9999,max(0,source["target"] as? Int ?? 0))
            rest = min(3600,max(0,source["restSeconds"] as? Int ?? 0))
            initialLeft = min(9999,max(0,source["initialLeft"] as? Int ?? 0))
            initialRight = min(9999,max(0,source["initialRight"] as? Int ?? 0))
            initialCount = min(9999,max(0,source["initialCount"] as? Int ?? 0))
        }
    }
    private let queue: [Item]
    private var position = 0
    private var exercise: PoseExercise { queue[position].exercise }
    private var target: Int { queue[position].target }
    private let sound: Bool
    private let vibrate: Bool
    private let automatic: Bool
    private let practice: Bool
    private let onResult: ([String:Any], Bool) -> Void
    private var completed: [[String:Any]] = []
    private let sessionID = UUID().uuidString
    private let heading = UILabel()
    private let cancel = UIButton(type: .system)
    private var restDeadline: TimeInterval?
    private var restTask: Task<Void,Never>?
    private var autoTask: Task<Void,Never>?
    private var lastSavedCount = 0
    private var restoringIdle = false
    private let countLabel = UILabel()
    private let status = UILabel()
    private let cameraContainer = UIView()
    private let useButton = UIButton(type: .system)
    private var worker: CameraFrames?
    private var preview: AVCaptureVideoPreviewLayer?
    private var cycle: PoseCycle
    private var started: TimeInterval?
    private var measured: TimeInterval = 0
    private var front = false
    private var paused = false
    private var receivedAt: TimeInterval?
    private var generation = 0
    private var returning = false
    private let progress = UIProgressView(progressViewStyle: .default)
    private let pause = UIButton(type: .system)
    private let sideControl = UISegmentedControl(items:["左を修正","右を修正"])
    private let minus = UIButton(type: .system)
    private let plus = UIButton(type: .system)
    private let lens = UIButton(type: .system)

    init(queue: [Item], sound: Bool, vibrate: Bool, automatic: Bool, practice: Bool,
         onResult: @escaping ([String:Any], Bool) -> Void) {
        self.queue = queue
        self.sound = sound
        self.vibrate = vibrate
        self.practice = practice
        self.automatic = automatic && !practice
        self.onResult = onResult
        cycle = PoseCycle(exercise: queue[0].exercise)
        super.init(nibName: nil, bundle: nil)
        if queue[0].exercise == .reverseLunge {
            cycle.correct(queue[0].initialLeft)
            cycle.correct(queue[0].initialRight,leftSide:false)
        } else { cycle.correct(queue[0].initialCount) }
        lastSavedCount = cycle.count
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { nil }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(white: 0.07, alpha: 1)
        let title = heading
        title.adjustsFontSizeToFitWidth = true
        title.minimumScaleFactor = 0.6
        title.text = exercise.title
        title.textColor = .white
        title.font = .preferredFont(forTextStyle: .title2)
        title.textAlignment = .center
        countLabel.textColor = .white
        countLabel.font = .monospacedDigitSystemFont(ofSize: 36, weight: .bold)
        countLabel.adjustsFontSizeToFitWidth = true
        countLabel.minimumScaleFactor = 0.45
        countLabel.textAlignment = .center
        countLabel.text = target > 0 ? "0 / \(target)回" : "0回"
        countLabel.accessibilityIdentifier = "camera-rep-count"
        status.textColor = .white
        status.font = .preferredFont(forTextStyle: .body)
        status.textAlignment = .center
        status.numberOfLines = 0
        status.text = "カメラの準備中"
        cameraContainer.backgroundColor = UIColor(white: 0.15, alpha: 1)
        cameraContainer.clipsToBounds = true
        cameraContainer.layer.cornerRadius = 14
        cancel.setTitle(practice ? "練習を終了" : "手動入力に戻る", for: .normal)
        cancel.tintColor = .white
        cancel.addAction(UIAction { [weak self] _ in self?.exitCamera() }, for: .touchUpInside)
        useButton.setTitle("この回数を入力", for: .normal)
        useButton.tintColor = .systemOrange
        useButton.isEnabled = false
        useButton.addAction(UIAction { [weak self] _ in self?.finish() }, for: .touchUpInside)

        progress.progressTintColor = .systemOrange
        progress.trackTintColor = UIColor.white.withAlphaComponent(0.18)
        progress.isHidden = target <= 0
        minus.setTitle("−1", for: .normal)
        minus.accessibilityLabel = "1回減らす"
        minus.isEnabled = false
        plus.setTitle("＋1", for: .normal)
        plus.accessibilityLabel = "1回増やす"
        pause.setTitle("一時停止", for: .normal)
        lens.setTitle("前面へ", for: .normal)
        lens.isEnabled = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) != nil
        minus.addAction(UIAction { [weak self] _ in self?.changeCount(-1) }, for: .touchUpInside)
        plus.addAction(UIAction { [weak self] _ in self?.changeCount(1) }, for: .touchUpInside)
        pause.addAction(UIAction { [weak self] _ in self?.togglePause() }, for: .touchUpInside)
        lens.addAction(UIAction { [weak self] _ in self?.changeLens() }, for: .touchUpInside)
        let controls = UIStackView(arrangedSubviews: [minus, pause, plus, lens])
        controls.distribution = .fillEqually
        controls.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        controls.tintColor = .white
        for control in [minus, plus, lens, pause] { control.titleLabel?.adjustsFontSizeToFitWidth = true }
        countLabel.adjustsFontSizeToFitWidth = true
        countLabel.minimumScaleFactor = 0.55
        status.numberOfLines = 3
        status.adjustsFontSizeToFitWidth = true
        status.minimumScaleFactor = 0.7
        sideControl.selectedSegmentIndex = 0
        sideControl.addAction(UIAction { [weak self] _ in self?.displayCount() },for:.valueChanged)
        let stack = UIStackView(arrangedSubviews: [title, countLabel, progress, cameraContainer, status, sideControl, controls, useButton, cancel])
        stack.axis = .vertical
        stack.spacing = 7
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: safe.topAnchor, constant: 12),
            stack.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -12),
            stack.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 18),
            stack.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -18),
            cancel.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            useButton.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        restoringIdle = UIApplication.shared.isIdleTimerDisabled
        UIApplication.shared.isIdleTimerDisabled = true
        displayCount()
        NotificationCenter.default.addObserver(self, selector: #selector(backgroundPause), name: UIApplication.willResignActiveNotification, object: nil)
        Task { await requestCamera() }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = cameraContainer.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        generation += 1
        stopClock()
        worker?.stop()
        autoTask?.cancel(); autoTask = nil
        restTask?.cancel()
        NotificationCenter.default.removeObserver(self, name: UIApplication.willResignActiveNotification, object: nil)
        UIApplication.shared.isIdleTimerDisabled = restoringIdle
        super.viewWillDisappear(animated)
    }

    private func stopClock() {
        if let started { measured += max(0,ProcessInfo.processInfo.systemUptime - started) }
        started = nil
    }

    private func changeCount(_ by: Int) {
        guard restDeadline == nil else { return }
        autoTask?.cancel(); autoTask = nil
        cycle.correct(by,leftSide:sideControl.selectedSegmentIndex == 0)
        displayCount()
        persistProgress()
        if !paused { status.text = cycle.instruction }
    }

    private func togglePause() {
        guard restDeadline == nil else { return }
        autoTask?.cancel(); autoTask = nil
        paused.toggle()
        cycle.invalidate()
        receivedAt = nil
        pause.setTitle(paused ? "再開" : "一時停止", for: .normal)
        status.text = paused ? "計測を一時停止中" : cycle.instruction
        if paused { stopClock() }
    }

    private func changeLens() {
        generation += 1
        stopClock()
        cycle.invalidate()
        receivedAt = nil
        autoTask?.cancel(); autoTask = nil
        front.toggle()
        restartLens()
    }

    private func restartLens() {
        lens.setTitle(front ? "背面へ" : "前面へ", for: .normal)
        let old = worker
        worker = nil
        preview?.removeFromSuperlayer()
        preview = nil
        status.text = "カメラ切り替え中"
        let token = generation
        Task { [weak self] in
            if let old {
                old.stop()
                await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                    old.queue.async { continuation.resume() }
                }
            }
            guard let self, token == self.generation, self.viewIfLoaded?.window != nil else { return }
            await self.requestCamera()
        }
    }

    private func requestCamera() async {
        generation += 1
        let token = generation
        guard AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: front ? .front : .back) != nil else {
            status.text = "この端末でカメラを使えません。手動で入力できます。"
            return
        }
        let permission = AVCaptureDevice.authorizationStatus(for: .video)
        let allowed = if permission == .notDetermined {
            await AVCaptureDevice.requestAccess(for: .video)
        } else { permission == .authorized }
        guard token == generation, viewIfLoaded?.window != nil, !isBeingDismissed else { return }
        guard allowed else {
            status.text = "カメラの使用が許可されていません。設定で許可するか、手動で入力してください。"
            return
        }
        let worker = CameraFrames(exercise: exercise, front: front) { [weak self] metric in
            Task { @MainActor [weak self] in
                guard let self, token == self.generation, self.autoTask == nil, !self.paused, !self.returning, self.restDeadline == nil, UIApplication.shared.applicationState == .active else { return }
                self.receive(metric)
            }
        }
        self.worker = worker
        preview?.removeFromSuperlayer()
        let layer = AVCaptureVideoPreviewLayer(session: worker.session)
        layer.videoGravity = .resizeAspect
        layer.frame = cameraContainer.bounds
        if layer.connection?.isVideoRotationAngleSupported(90) == true { layer.connection?.videoRotationAngle = 90 }
        cameraContainer.layer.addSublayer(layer)
        preview = layer
        status.text = "iPhoneを縦に固定し、真横から全身が映る位置に移動してください。"
        worker.start { [weak self] in
            Task { @MainActor [weak self] in if self?.generation == token { self?.status.text = "カメラを開始できませんでした。手動で入力できます。" } }
        }
    }

    private func receive(_ metric: Double?) {
        if preview?.connection?.isVideoRotationAngleSupported(90) == true { preview?.connection?.videoRotationAngle = 90 }
        let now = ProcessInfo.processInfo.systemUptime
        let before = achieved
        let previous = cycle.count
        cycle.sample(metric, at: now)
        if metric != nil {
            if started == nil { started = now }
            receivedAt = now
            status.text = cycle.instruction
        } else if now - (receivedAt ?? 0) > 0.7 {
            stopClock()
            status.text = "体が見つかりません。真横から全身が映るように調整してください。"
        }
        guard cycle.count != previous else { return }
        displayCount()
        persistProgress()
        if vibrate && (exercise != .plank || cycle.count.isMultiple(of:5) || achieved == target) { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
        if automatic && target > 0 && before < target && achieved >= target {
            status.text = "目標達成。2秒後に記録します"
            autoTask?.cancel(); autoTask = nil
            autoTask = Task { [weak self] in
                try? await Task.sleep(for: .seconds(2))
                guard !Task.isCancelled, let self, !self.paused, self.restDeadline == nil,
                      self.achieved >= self.target, self.viewIfLoaded?.window != nil else { return }
                self.finish()
            }
        }
        if sound && (exercise != .plank || cycle.count.isMultiple(of:5) || achieved == target) { AudioServicesPlaySystemSound(1104) }
    }

    private var achieved: Int { exercise == .reverseLunge ? min(cycle.left,cycle.right) : cycle.count }
    private var unit: String { exercise == .plank ? "秒" : "回" }
    private var measurement: [String:Any] {
        var value: [String:Any] = ["setKey":queue[position].key,"count":cycle.count]
        if exercise == .reverseLunge { value["left"] = cycle.left; value["right"] = cycle.right }
        return value
    }
    private func displayCount() {
        let sides = exercise == .reverseLunge
        sideControl.isHidden = !sides
        let labelValue = sides ? "左 \(cycle.left)　右 \(cycle.right)" : "\(cycle.count)"
        countLabel.text = labelValue + (target > 0 ? (sides ? " / 各" : " / ") + "\(target)" : "") + unit
        minus.accessibilityLabel = "1" + unit + "減らす"
        plus.accessibilityLabel = "1" + unit + "増やす"
        heading.text = (practice ? "練習 · " : queue.count > 1 ? "\(position+1) / \(queue.count)　" : "") + exercise.title
        let met = target > 0 && achieved >= target
        countLabel.textColor = met ? .systemOrange : .white
        progress.setProgress(min(1,Float(achieved)/Float(max(1,target))), animated: !UIAccessibility.isReduceMotionEnabled)
        minus.isEnabled = sides ? (sideControl.selectedSegmentIndex == 0 ? cycle.left : cycle.right) > 0 : cycle.count > 0
        plus.isEnabled = cycle.count < 9999
        useButton.isEnabled = cycle.count > 0
        let label = practice ? "計測をリセット" : queue.count == 1 ? "この記録を入力" :
            position+1 == queue.count ? "記録して確認へ" : "記録して次のセットへ"
        useButton.setTitle((met ? "達成 · " : "") + label, for: .normal)
    }

    private func persistProgress(final: Bool = false) {
        guard !practice else { return }
        let live = started.map { ProcessInfo.processInfo.systemUptime - $0 } ?? 0
        var value: [String:Any] = ["id":sessionID,"activeMilliseconds":Int((measured + max(0,live))*1000)]
        let current = measurement
        if queue.count == 1 && !automatic && exercise != .reverseLunge && exercise != .plank {
            guard cycle.count > 0 else { onResult([:],false); return }
            value["setKey"] = queue[position].key
            value["count"] = cycle.count
        } else {
            value["sets"] = completed
            if completed.count == position && cycle.count > 0 { value["partial"] = current }
            if completed.isEmpty && cycle.count == 0 { onResult([:],false); return }
        }
        onResult(value,final)
    }

    @objc private func backgroundPause() {
        guard !returning, viewIfLoaded?.window != nil else { return }
        if restDeadline == nil && !paused && (started != nil || cycle.count > 0) { togglePause() }
        persistProgress()
    }

    private func exitCamera() {
        guard !returning else { return }
        returning = true
        stopClock()
        restTask?.cancel()
        autoTask?.cancel(); autoTask = nil
        if !practice && (!completed.isEmpty || cycle.count != lastSavedCount || (exercise == .reverseLunge && cycle.left != queue[position].initialLeft)) { persistProgress(final:true) }
        else if !practice { onResult([:],false) }
        dismiss(animated:true)
    }

    private func finish() {
        guard !returning else { return }
        autoTask?.cancel(); autoTask = nil
        if restDeadline != nil { startNext(); return }
        guard cycle.count > 0 else { return }
        stopClock()
        if practice {
            cycle = PoseCycle(exercise: exercise)
            displayCount()
            status.text = cycle.instruction
            return
        }
        if queue.count > 1 || automatic {
            completed.append(measurement)
        }
        if position+1 == queue.count {
            returning = true
            persistProgress(final:true)
            dismiss(animated:true)
            return
        }
        let delay = queue[position].rest
        position += 1
        paused = false
        cycle = PoseCycle(exercise:exercise)
        lastSavedCount = 0
        receivedAt = nil
        pause.setTitle("一時停止",for:.normal)
        generation += 1
        worker?.stop()
        preview?.removeFromSuperlayer()
        preview = nil
        persistProgress()
        cancel.setTitle("記録済みのセットを引き継いで終了",for:.normal)
        restDeadline = ProcessInfo.processInfo.systemUptime + Double(delay)
        sideControl.isHidden = true
        for button in [minus,plus,pause,lens] { button.isEnabled = false }
        useButton.isEnabled = true
        useButton.setTitle("休憩を終えて次へ",for:.normal)
        heading.text = "次は " + exercise.title
        status.text = "\(position)セット記録済み　次の目標 \(exercise == .reverseLunge ? "各" : "")\(target)\(unit)"
        countLabel.textColor = .white
        restTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self, let deadline = self.restDeadline, !self.returning else { return }
                let left = max(0,Int(ceil(deadline - ProcessInfo.processInfo.systemUptime)))
                if left == 0 && UIApplication.shared.applicationState == .active { self.startNext(); return }
                self.countLabel.text = String(format:"休憩 %02d:%02d",left/60,left%60)
                self.progress.progress = Float(left) / Float(max(1,delay))
                try? await Task.sleep(for:.milliseconds(250))
            }
        }
    }

    private func startNext() {
        guard restDeadline != nil, !returning else { return }
        restDeadline = nil
        restTask?.cancel()
        pause.isEnabled = true
        lens.isEnabled = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) != nil
        displayCount()
        if sound { AudioServicesPlaySystemSound(1057) }
        if vibrate { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        restartLens()
    }
}
