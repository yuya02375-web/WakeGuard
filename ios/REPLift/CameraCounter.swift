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

    private func measure(_ points: [VNHumanBodyPoseObservation.JointName: VNRecognizedPoint]) -> Double? {
        typealias Joint = VNHumanBodyPoseObservation.JointName
        let left: [Joint]
        let right: [Joint]
        switch exercise {
        case .pushup, .kneePushup, .closePushup:
            left = [.leftWrist, .leftElbow, .leftShoulder, .leftHip]
            right = [.rightWrist, .rightElbow, .rightShoulder, .rightHip]
        case .squat, .dumbbellSquat, .bridge, .crunch:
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
    private let exercise: PoseExercise
    private let target: Int
    private let sound: Bool
    private let onDone: (Int, Int) -> Void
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
    private let minus = UIButton(type: .system)
    private let plus = UIButton(type: .system)
    private let lens = UIButton(type: .system)

    init(exercise: PoseExercise, target: Int, sound: Bool, onDone: @escaping (Int, Int) -> Void) {
        self.exercise = exercise
        self.target = target
        self.sound = sound
        self.onDone = onDone
        cycle = PoseCycle(exercise: exercise)
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { nil }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(white: 0.07, alpha: 1)
        let title = UILabel()
        title.text = exercise.title
        title.textColor = .white
        title.font = .preferredFont(forTextStyle: .title2)
        title.textAlignment = .center
        countLabel.textColor = .white
        countLabel.font = .monospacedDigitSystemFont(ofSize: 36, weight: .bold)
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
        let cancel = UIButton(type: .system)
        cancel.setTitle("手動入力に戻る", for: .normal)
        cancel.tintColor = .white
        cancel.addAction(UIAction { [weak self] _ in self?.dismiss(animated: true) }, for: .touchUpInside)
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
        let stack = UIStackView(arrangedSubviews: [title, countLabel, progress, cameraContainer, status, controls, useButton, cancel])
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
        UIApplication.shared.isIdleTimerDisabled = true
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
        UIApplication.shared.isIdleTimerDisabled = false
        super.viewWillDisappear(animated)
    }

    private func stopClock() {
        if let started { measured += max(0,ProcessInfo.processInfo.systemUptime - started) }
        started = nil
    }

    private func changeCount(_ by: Int) {
        cycle.correct(by)
        displayCount()
        if !paused { status.text = cycle.instruction }
    }

    private func togglePause() {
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
        front.toggle()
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
                guard let self, token == self.generation, !self.paused, !self.returning else { return }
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
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        if sound { AudioServicesPlaySystemSound(1104) }
    }

    private func displayCount() {
        countLabel.text = target > 0 ? "\(cycle.count) / \(target)回" : "\(cycle.count)回"
        let met = target > 0 && cycle.count >= target
        countLabel.textColor = met ? .systemOrange : .white
        progress.setProgress(min(1,Float(cycle.count)/Float(max(1,target))), animated: !UIAccessibility.isReduceMotionEnabled)
        minus.isEnabled = cycle.count > 0
        plus.isEnabled = cycle.count < 9999
        useButton.isEnabled = cycle.count > 0
        useButton.setTitle(met ? "目標達成 · この回数を入力" : "この回数を入力", for: .normal)
    }

    private func finish() {
        guard cycle.count > 0, !returning else { return }
        returning = true
        stopClock()
        onDone(cycle.count, Int(measured * 1_000))
        dismiss(animated: true)
    }
}
