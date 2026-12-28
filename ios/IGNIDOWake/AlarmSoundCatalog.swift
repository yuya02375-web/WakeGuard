import Foundation
import ActivityKit
import AVFoundation

struct IgnidoAlarmSoundOption: Identifiable, Hashable {
    let id: String
    let titleKey: String
    let detailKey: String
    let fileName: String?
}

enum IgnidoAlarmSoundCatalog {
    static let systemDefaultID = "system.default"
    static let emberID = "ignido.ember"
    static let blazeID = "ignido.blaze"
    static let pulseID = "ignido.pulse"
    static let sirenID = "ignido.siren"
    static let dawnID = "ignido.dawn"
    static let deepID = "ignido.deep"
    static let customPrefix = "custom:"

    static let options: [IgnidoAlarmSoundOption] = [
        .init(id: systemDefaultID, titleKey: "sound.system", detailKey: "sound.system.detail", fileName: nil),
        .init(id: emberID, titleKey: "sound.ember", detailKey: "sound.ember.detail", fileName: "ignido_ember.wav"),
        .init(id: blazeID, titleKey: "sound.blaze", detailKey: "sound.blaze.detail", fileName: "ignido_blaze.wav"),
        .init(id: pulseID, titleKey: "sound.pulse", detailKey: "sound.pulse.detail", fileName: "ignido_pulse.wav"),
        .init(id: sirenID, titleKey: "sound.siren", detailKey: "sound.siren.detail", fileName: "ignido_siren.wav"),
        .init(id: dawnID, titleKey: "sound.dawn", detailKey: "sound.dawn.detail", fileName: "ignido_dawn.wav"),
        .init(id: deepID, titleKey: "sound.deep", detailKey: "sound.deep.detail", fileName: "ignido_deep.wav")
    ]

    static func isCustom(_ raw: String) -> Bool { raw.hasPrefix(customPrefix) }

    static func customFileName(from raw: String) -> String? {
        guard isCustom(raw) else { return nil }
        let name = String(raw.dropFirst(customPrefix.count))
        return name.isEmpty ? nil : name
    }

    static func normalizedSelection(_ raw: String) -> String {
        if options.contains(where: { $0.id == raw }) { return raw }
        if let file = customFileName(from: raw), IgnidoAlarmSoundLibrary.soundExists(file) { return raw }
        return systemDefaultID
    }

    static func option(for raw: String) -> IgnidoAlarmSoundOption {
        let id = normalizedSelection(raw)
        if let file = customFileName(from: id) {
            return .init(id: id, titleKey: "sound.custom", detailKey: "sound.custom.detail", fileName: file)
        }
        return options.first(where: { $0.id == id }) ?? options[0]
    }

    static func alertSound(for raw: String) -> AlertConfiguration.AlertSound {
        IgnidoAlarmSoundLibrary.installBundledSounds()
        let option = option(for: raw)
        guard let fileName = option.fileName, IgnidoAlarmSoundLibrary.soundExists(fileName) else { return .default }
        return .named(fileName)
    }

    static func displayName(for raw: String) -> String {
        if let file = customFileName(from: normalizedSelection(raw)) {
            return String(format: NSLocalizedString("sound.custom.named", comment: "custom alarm sound filename"), file)
        }
        return NSLocalizedString(option(for: raw).titleKey, comment: "alarm sound name")
    }
}

enum IgnidoAlarmSoundLibrary {
    private static let bundled = [
        "ignido_ember.wav", "ignido_blaze.wav", "ignido_pulse.wav",
        "ignido_siren.wav", "ignido_dawn.wav", "ignido_deep.wav"
    ]

    static func soundsDirectory() throws -> URL {
        let library = try FileManager.default.url(for: .libraryDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let dir = library.appendingPathComponent("Sounds", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func soundExists(_ fileName: String) -> Bool {
        if let dir = try? soundsDirectory(), FileManager.default.fileExists(atPath: dir.appendingPathComponent(fileName).path) { return true }
        let base = (fileName as NSString).deletingPathExtension
        let ext = (fileName as NSString).pathExtension
        return Bundle.main.url(forResource: base, withExtension: ext)?.isFileURL == true
    }

    static func installBundledSounds() {
        guard let dir = try? soundsDirectory() else { return }
        for file in bundled {
            let dst = dir.appendingPathComponent(file)
            if FileManager.default.fileExists(atPath: dst.path) { continue }
            let base = (file as NSString).deletingPathExtension
            let ext = (file as NSString).pathExtension
            guard let src = Bundle.main.url(forResource: base, withExtension: ext) else { continue }
            try? FileManager.default.copyItem(at: src, to: dst)
        }
    }

    /// Convert any AVAudioFile-readable input (including MP3/M4A on iOS) into
    /// a linear-PCM CAF that AlarmKit can load from Library/Sounds.
    /// We cap it at 25 seconds, safely below Apple's 30-second custom-alert limit.
    static func importAsAlarmSound(from sourceURL: URL) throws -> String {
        let scoped = sourceURL.startAccessingSecurityScopedResource()
        defer { if scoped { sourceURL.stopAccessingSecurityScopedResource() } }

        let input = try AVAudioFile(forReading: sourceURL)
        let format = input.processingFormat
        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw NSError(domain: "IGNIDOAlarmSound", code: 1, userInfo: [NSLocalizedDescriptionKey: "この音声形式を読み込めません"])
        }

        let dir = try soundsDirectory()
        let fileName = "ignido_user_\(UUID().uuidString.lowercased()).caf"
        let outputURL = dir.appendingPathComponent(fileName)
        let output = try AVAudioFile(forWriting: outputURL, settings: format.settings, commonFormat: format.commonFormat, interleaved: format.isInterleaved)

        let maxFrames = AVAudioFramePosition(format.sampleRate * 25.0)
        var remaining = min(input.length, maxFrames)
        let chunk: AVAudioFrameCount = 16384
        while remaining > 0 {
            let count = AVAudioFrameCount(min(AVAudioFramePosition(chunk), remaining))
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count) else { break }
            try input.read(into: buffer, frameCount: count)
            if buffer.frameLength == 0 { break }
            try output.write(from: buffer)
            remaining -= AVAudioFramePosition(buffer.frameLength)
        }

        let attrs = try FileManager.default.attributesOfItem(atPath: outputURL.path)
        let size = (attrs[.size] as? NSNumber)?.intValue ?? 0
        if size <= 44 {
            try? FileManager.default.removeItem(at: outputURL)
            throw NSError(domain: "IGNIDOAlarmSound", code: 2, userInfo: [NSLocalizedDescriptionKey: "アラーム音への変換に失敗しました"])
        }
        return fileName
    }
}

@MainActor
final class IgnidoAlarmSoundPreview: NSObject, ObservableObject, AVAudioPlayerDelegate {
    static let shared = IgnidoAlarmSoundPreview()

    @Published private(set) var playingSelection: String?
    private var player: AVAudioPlayer?

    var isPlaying: Bool { player?.isPlaying == true }

    func isPlaying(_ selection: String) -> Bool {
        isPlaying && playingSelection == IgnidoAlarmSoundCatalog.normalizedSelection(selection)
    }

    func toggle(selection raw: String) {
        let normalized = IgnidoAlarmSoundCatalog.normalizedSelection(raw)
        if isPlaying(normalized) {
            stop()
        } else {
            play(selection: normalized)
        }
    }

    func play(selection raw: String) {
        stop()
        let normalized = IgnidoAlarmSoundCatalog.normalizedSelection(raw)
        let option = IgnidoAlarmSoundCatalog.option(for: normalized)
        guard let fileName = option.fileName else { return }

        let url: URL?
        if let dir = try? IgnidoAlarmSoundLibrary.soundsDirectory(),
           FileManager.default.fileExists(atPath: dir.appendingPathComponent(fileName).path) {
            url = dir.appendingPathComponent(fileName)
        } else {
            url = Bundle.main.url(
                forResource: (fileName as NSString).deletingPathExtension,
                withExtension: (fileName as NSString).pathExtension
            )
        }
        guard let url else { return }

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.duckOthers])
            try session.setActive(true)
            let p = try AVAudioPlayer(contentsOf: url)
            p.delegate = self
            p.numberOfLoops = 0
            p.volume = 1.0
            p.prepareToPlay()
            guard p.play() else {
                try? session.setActive(false, options: [.notifyOthersOnDeactivation])
                return
            }
            player = p
            playingSelection = normalized
        } catch {
            player = nil
            playingSelection = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        }
    }

    func stop() {
        player?.stop()
        player?.delegate = nil
        player = nil
        playingSelection = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor [weak self] in
            self?.finishPlayback()
        }
    }

    private func finishPlayback() {
        player?.delegate = nil
        player = nil
        playingSelection = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }
}


@MainActor
final class IgnidoAlarmForegroundSoundGuardian: NSObject, ObservableObject, AVAudioPlayerDelegate {
    static let shared = IgnidoAlarmForegroundSoundGuardian()
    @Published private(set) var activeAlarmID: UUID?
    private var player: AVAudioPlayer?
    private var watchdog: Timer?
    private var desiredURL: URL?
    private var desiredVolume: Float = 1

    func start(alarm: WakeAlarm) {
        if activeAlarmID == alarm.id, player?.isPlaying == true { return }
        stop(deactivateSession: false)
        guard let url = playbackURL(for: alarm) else { return }
        desiredURL = url
        desiredVolume = Float(min(max(alarm.volume, 0), 1))
        activeAlarmID = alarm.id
        startPlayer()
        watchdog = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.activeAlarmID != nil else { return }
                if self.player?.isPlaying != true { self.startPlayer() }
            }
        }
    }

    func stop() { stop(deactivateSession: true) }

    private func stop(deactivateSession: Bool) {
        watchdog?.invalidate(); watchdog=nil
        player?.stop(); player?.delegate=nil; player=nil
        desiredURL=nil; activeAlarmID=nil
        if deactivateSession { try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation]) }
    }

    private func startPlayer() {
        guard let url=desiredURL, activeAlarmID != nil else { return }
        do {
            let session=AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.duckOthers])
            try session.setActive(true)
            let p=try AVAudioPlayer(contentsOf: url)
            p.delegate=self; p.numberOfLoops = -1; p.volume=desiredVolume; p.prepareToPlay()
            guard p.play() else { return }
            player=p
        } catch { player=nil }
    }

    private func playbackURL(for alarm: WakeAlarm) -> URL? {
        let option=IgnidoAlarmSoundCatalog.option(for: IgnidoAlarmSoundCatalog.normalizedSelection(alarm.soundName))
        if let file=option.fileName {
            if let dir=try? IgnidoAlarmSoundLibrary.soundsDirectory() {
                let u=dir.appendingPathComponent(file)
                if FileManager.default.fileExists(atPath: u.path) { return u }
            }
            let base=(file as NSString).deletingPathExtension, ext=(file as NSString).pathExtension
            if let u=Bundle.main.url(forResource: base, withExtension: ext) { return u }
        }
        if let dir=try? IgnidoAlarmSoundLibrary.soundsDirectory() {
            let u=dir.appendingPathComponent("ignido_ember.wav")
            if FileManager.default.fileExists(atPath:u.path) { return u }
        }
        return Bundle.main.url(forResource:"ignido_ember",withExtension:"wav")
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor [weak self] in guard let self, self.activeAlarmID != nil else { return }; self.startPlayer() }
    }
    nonisolated func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: (any Error)?) {
        Task { @MainActor [weak self] in guard let self, self.activeAlarmID != nil else { return }; self.startPlayer() }
    }
}
