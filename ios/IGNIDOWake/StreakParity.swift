import SwiftUI
import SceneKit
import UIKit

@MainActor
final class StreakParityStore: ObservableObject {
    static let maxProtection = 3
    static let monthlyGrant = 2

    @Published private(set) var balance = 0
    @Published var autoProtection = true { didSet { if !loading { save() } } }
    @Published private(set) var protectedDates: Set<String> = []
    @Published private(set) var growthLevel: Int = 1
    @Published private(set) var storedStreak: Int = 0
    @Published private(set) var bestStreak: Int = 0
    @Published private(set) var totalWakeups: Int = 0
    @Published private(set) var sharedActivity: IgnidoStreakShare.Snapshot?
    @Published private(set) var sharingError = false

    private let defaults = UserDefaults.standard
    private let prefix = "ignido.streak.parity.v1."
    private let legacyDatesKey = "ignido.streak.dates.v2"
    private var loading = false

    init() { reload() }

    var growthDescriptor: String {
        switch growthLevel {
        case ..<4: return AppText.localized("火種")
        case 4..<12: return AppText.localized("小さな炎")
        case 12..<30: return AppText.localized("炎竜の兆し")
        case 30..<80: return AppText.localized("幼炎竜")
        case 80..<180: return AppText.localized("炎竜")
        case 180..<400: return AppText.localized("天炎竜")
        case 400..<1000: return AppText.localized("恒星炎竜")
        default: return AppText.localized("無限炎竜")
        }
    }

    var visualPower: Double { log1p(Double(max(1, growthLevel))) / log(2.0) }

    func reload() {
        loadAndRefresh()
        refreshSharedActivity()
    }

    func refreshSharedActivity(consent: Bool? = nil) {
        do {
            sharedActivity = try IgnidoStreakShare.update(.wake, days: wakeDates().map(IgnidoStreakShare.day), consent: consent)
            sharingError = false
        } catch { sharingError = true }
    }

    func recordWake(alarms: [WakeAlarm]) {
        refreshMonthly()
        var dates = wakeDates()
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: Date())
        if dates.contains(where: { calendar.isDate($0, inSameDayAs: today) }) { return }

        let last = dates.max()
        var continues = false
        if let last {
            let missed = scheduledMissedDays(after: last, before: today, alarms: alarms, successes: dates)
            if missed.isEmpty { continues = true }
            else if autoProtection && balance >= missed.count {
                for d in missed { protectedDates.insert(dayKey(d)) }
                balance -= missed.count
                continues = true
            }
        }

        dates.append(today)
        writeWakeDates(dates)
        refreshSharedActivity()
        storedStreak = continues ? max(1, storedStreak) + 1 : 1
        bestStreak = max(bestStreak, storedStreak)
        totalWakeups += 1
        growthLevel = min(Int.max - 1, max(1, growthLevel) + 1)

        let milestone = storedStreak / 30
        let awarded = defaults.integer(forKey: prefix + "bonusMilestone")
        if milestone > awarded {
            balance = min(Self.maxProtection, balance + 1)
            defaults.set(milestone, forKey: prefix + "bonusMilestone")
        }
        save()
    }

    func displayCurrent(alarms: [WakeAlarm]) -> Int {
        refreshMonthly()
        guard storedStreak > 0, let last = wakeDates().max() else { return 0 }
        let today = Calendar.current.startOfDay(for: Date())
        let missed = scheduledMissedDays(after: last, through: today, alarms: alarms, successes: wakeDates())
        guard !missed.isEmpty else { return storedStreak }
        if autoProtection && balance >= missed.count {
            for d in missed { protectedDates.insert(dayKey(d)) }
            balance -= missed.count
            save()
            return storedStreak
        }
        return 0
    }

    func isProtected(_ date: Date) -> Bool { protectedDates.contains(dayKey(date)) }
    func wakeCount(daysAgo: Range<Int>, now: Date = Date()) -> Int {
        let calendar = Calendar.current
        let days = Set(wakeDates().map { calendar.startOfDay(for: $0) })
        return daysAgo.reduce(0) { result, offset in
            guard let date = calendar.date(byAdding: .day, value: -offset, to: now) else { return result }
            return result + (days.contains(calendar.startOfDay(for: date)) ? 1 : 0)
        }
    }

    func isSuccessful(_ date: Date) -> Bool { wakeDates().contains { Calendar.current.isDate($0, inSameDayAs: date) } }

    func monthStats(monthDate: Date, alarms: [WakeAlarm]) -> (wins: Int, losses: Int, pending: Int, protected: Int) {
        let cal = Calendar.current
        guard let interval = cal.dateInterval(of: .month, for: monthDate) else { return (0,0,0,0) }
        let now = Date()
        var wins=0, losses=0, pending=0, protected=0
        var day = interval.start
        while day < interval.end {
            if isSuccessful(day) { wins += 1 }
            else if isProtected(day) { protected += 1 }
            else if isScheduled(day, alarms: alarms) {
                let due = earliestDue(on: day, alarms: alarms) ?? cal.date(bySettingHour: 7, minute: 0, second: 0, of: day)!
                if due < now { losses += 1 } else { pending += 1 }
            }
            guard let next = cal.date(byAdding: .day, value: 1, to: day) else { break }
            day = next
        }
        return (wins,losses,pending,protected)
    }

    func resetProtectionForDebug() {
        balance=0; protectedDates=[]; defaults.set(0,forKey:prefix+"bonusMilestone"); save()
    }

    private func loadAndRefresh() {
        loading=true
        if !defaults.bool(forKey: prefix+"initialized") {
            defaults.set(true,forKey:prefix+"initialized")
            defaults.set(0,forKey:prefix+"balance")
            defaults.set(true,forKey:prefix+"auto")
            defaults.set(monthKey(Date()),forKey:prefix+"month")
            defaults.set(Date().timeIntervalSince1970,forKey:prefix+"start")
            let legacyCount = wakeDates().count
            defaults.set(max(1,legacyCount+1),forKey:prefix+"growth")
            defaults.set(legacyCount,forKey:prefix+"total")
            defaults.set(legacyContiguousStreak(),forKey:prefix+"streak")
            defaults.set(legacyContiguousStreak(),forKey:prefix+"best")
        }
        balance=min(Self.maxProtection,max(0,defaults.integer(forKey:prefix+"balance")))
        autoProtection=defaults.object(forKey:prefix+"auto") as? Bool ?? true
        protectedDates=Set(defaults.stringArray(forKey:prefix+"protected") ?? [])
        growthLevel=max(wakeDates().count + 1,defaults.integer(forKey:prefix+"growth"))
        storedStreak=max(0,defaults.integer(forKey:prefix+"streak"))
        bestStreak=max(storedStreak,defaults.integer(forKey:prefix+"best"))
        totalWakeups=max(wakeDates().count,defaults.integer(forKey:prefix+"total"))
        loading=false
        refreshMonthly()
    }

    private func save() {
        defaults.set(balance,forKey:prefix+"balance")
        defaults.set(autoProtection,forKey:prefix+"auto")
        defaults.set(Array(protectedDates).sorted(),forKey:prefix+"protected")
        defaults.set(growthLevel,forKey:prefix+"growth")
        defaults.set(storedStreak,forKey:prefix+"streak")
        defaults.set(bestStreak,forKey:prefix+"best")
        defaults.set(totalWakeups,forKey:prefix+"total")
        IgnidoBackupVault.persistNow()
    }

    private func refreshMonthly() {
        let current=monthKey(Date())
        let old=defaults.string(forKey:prefix+"month") ?? current
        guard old != current else { return }
        let f=DateFormatter(); f.dateFormat="yyyy-MM"; f.locale=Locale(identifier:"en_US_POSIX"); f.timeZone = .current
        if let oldDate=f.date(from:old), let newDate=f.date(from:current) {
            let months=max(0,Calendar.current.dateComponents([.month],from:oldDate,to:newDate).month ?? 0)
            if months>0 { balance=min(Self.maxProtection,balance+months*Self.monthlyGrant) }
        }
        defaults.set(current,forKey:prefix+"month")
        save()
    }

    private func wakeDates() -> [Date] {
        guard let data=defaults.data(forKey:legacyDatesKey), let dates=try? JSONDecoder().decode([Date].self,from:data) else{return []}
        return dates.map{Calendar.current.startOfDay(for:$0)}
    }
    private func writeWakeDates(_ dates:[Date]) { if let data=try? JSONEncoder().encode(dates){defaults.set(data,forKey:legacyDatesKey)} }
    private func dayKey(_ d:Date)->String { let f=DateFormatter();f.calendar=Calendar(identifier:.gregorian);f.locale=Locale(identifier:"en_US_POSIX");f.timeZone = .current;f.dateFormat="yyyy-MM-dd";return f.string(from:d) }
    private func monthKey(_ d:Date)->String { let f=DateFormatter();f.locale=Locale(identifier:"en_US_POSIX");f.timeZone = .current;f.dateFormat="yyyy-MM";return f.string(from:d) }

    private func legacyContiguousStreak()->Int {
        let cal=Calendar.current;let set=Set(wakeDates().map{cal.startOfDay(for:$0)});var cursor=cal.startOfDay(for:Date());if !set.contains(cursor),let y=cal.date(byAdding:.day,value:-1,to:cursor),set.contains(y){cursor=y};var count=0;while set.contains(cursor){count+=1;guard let p=cal.date(byAdding:.day,value:-1,to:cursor)else{break};cursor=p};return count
    }

    private func userWeekday(_ date: Date) -> Int {
        let apple=Calendar.current.component(.weekday,from:date)
        return apple==1 ? 7 : apple-1
    }

    private func isScheduled(_ date: Date, alarms: [WakeAlarm]) -> Bool {
        let day=userWeekday(date)
        return alarms.contains { a in a.enabled && !a.weekdays.isEmpty && a.weekdays.contains(day) }
    }

    private func earliestDue(on date:Date, alarms:[WakeAlarm])->Date? {
        let day=userWeekday(date);let cal=Calendar.current
        return alarms.filter{$0.enabled && !$0.weekdays.isEmpty && $0.weekdays.contains(day)}.compactMap{cal.date(bySettingHour:$0.hour,minute:$0.minute,second:0,of:date)}.min()
    }

    private func scheduledMissedDays(after last: Date, before current: Date, alarms:[WakeAlarm], successes:[Date])->[Date] {
        let cal=Calendar.current;var result:[Date]=[];var d=cal.date(byAdding:.day,value:1,to:cal.startOfDay(for:last))!
        let end=cal.startOfDay(for:current)
        while d < end {
            if isScheduled(d,alarms:alarms) && !successes.contains(where:{cal.isDate($0,inSameDayAs:d)}) && !isProtected(d){result.append(d)}
            d=cal.date(byAdding:.day,value:1,to:d)!
        }
        return result
    }

    private func scheduledMissedDays(after last:Date, through current:Date, alarms:[WakeAlarm], successes:[Date])->[Date] {
        let cal=Calendar.current;var result=scheduledMissedDays(after:last,before:current,alarms:alarms,successes:successes)
        let today=cal.startOfDay(for:current)
        if isScheduled(today,alarms:alarms), !successes.contains(where:{cal.isDate($0,inSameDayAs:today)}), !isProtected(today), let due=earliestDue(on:today,alarms:alarms), due<Date() { result.append(today) }
        return result
    }
}

struct StreakParityDashboard: View {
    @EnvironmentObject private var store: StreakParityStore
    @EnvironmentObject private var alarmStore: AlarmStore
    @State private var month = Date()
    @State private var dayNote: String?
    private func calendarDay(_ date: Date, number:Int, trained:Bool) -> some View {
        let success = store.isSuccessful(date)
        let protected = store.isProtected(date)
        let wake = success ? "起床成功" : protected ? "ストリーク保護" : "起床成功の記録なし"
        let exercise = store.sharedActivity?.linked == true ? (trained ? "・運動あり" : "・運動なし") : ""
        let title = date.formatted(.dateTime.year().month().day().weekday())
        return Button {
            dayNote = title + "\n" + wake + exercise
        } label: {
            VStack(spacing:3) {
                Text("\(number)").font(.subheadline.monospacedDigit()).foregroundStyle(success ? IgnidoTheme.text : IgnidoTheme.secondaryText)
                HStack(spacing:3) {
                    if success || protected {
                        Image(systemName:success ? "diamond.fill" : "diamond").font(.system(size:8)).foregroundStyle(IgnidoTheme.ember)
                    }
                    if trained { Circle().fill(.blue).frame(width:7,height:7) }
                }.frame(height:9)
            }.frame(maxWidth:.infinity,minHeight:44)
            .overlay { if Calendar.current.isDateInToday(date) { RoundedRectangle(cornerRadius:9).stroke(IgnidoTheme.ember) } }
            .contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(date > Date())
            .accessibilityLabel(title+" "+wake+exercise)
    }
    private let columns=Array(repeating:GridItem(.flexible(),spacing:5),count:7)

    var body: some View {
        NavigationStack {
            ZStack {
                IgnidoScreenBackground()
                ScrollView {
                    VStack(spacing:18) {
                        if store.sharedActivity?.linked != true {
                            GrowthCompanionView(level: store.growthLevel, streak: store.displayCurrent(alarms: alarmStore.alarms))
                                .frame(maxWidth: .infinity)
                                .frame(height: 320)
                        }
                        WakeActivitySharingCard()
                        HStack(alignment:.bottom) {
                            VStack(alignment:.leading,spacing:3) {
                                Text("\(store.displayCurrent(alarms:alarmStore.alarms))日")
                                    .font(.system(size:54,weight:.bold)).monospacedDigit()
                                Text("Wakeの起床ストリーク").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text("Lv.\(store.sharedActivity?.linked == true ? (store.sharedActivity?.level ?? store.growthLevel) : store.growthLevel)")
                                .font(.title3.weight(.semibold))
                                .monospacedDigit()
                        }
                        Divider()
                        HStack { stat("最高",store.bestStreak);stat("成功",store.totalWakeups);stat("保護",store.balance) }
                        let recent = store.wakeCount(daysAgo: 0..<7)
                        let prior = store.wakeCount(daysAgo: 7..<14)
                        VStack(alignment: .leading, spacing: 6) {
                            Text("起床した日数").font(.headline)
                            Text("直近7日間  \(recent)日　前の7日間  \(prior)日").font(.subheadline.monospacedDigit())
                            ProgressView(value: Double(recent), total: 7).tint(IgnidoTheme.ember)
                        }
                        protectionCard
                        calendarCard
                        Button("今日の起床を記録") { store.recordWake(alarms:alarmStore.alarms) }.buttonStyle(.borderedProminent).tint(IgnidoTheme.ember)
                        NavigationLink("アプリ情報") { AboutView() }.foregroundStyle(IgnidoTheme.secondaryText)
                    }.padding(.horizontal,18).padding(.vertical,10)
                }
            }.navigationTitle("ストリーク")
        }.onAppear{store.reload()}
    }

    private func stat(_ title:String,_ value:Int)->some View { VStack{Text("\(value)").font(.title2.bold()).monospacedDigit();Text(AppText.localized(title)).font(.caption).foregroundStyle(IgnidoTheme.secondaryText)}.frame(maxWidth:.infinity) }

    private var protectionCard: some View {
        VStack(alignment:.leading,spacing:12){
            HStack{Text("ストリーク保護").font(.headline);Spacer();Text("\(store.balance) / 3").font(.title3.bold()).foregroundStyle(IgnidoTheme.hot)}
            Toggle("自動で保護日を使う",isOn:$store.autoProtection).tint(IgnidoTheme.ember)
            Text("最大3日。失敗した対象日に1日使ってストリークを維持します。")
                .font(.caption).foregroundStyle(IgnidoTheme.secondaryText)
        }
        .padding(14)
        .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius:10))
    }

    private var calendarCard: some View {
        let cal=Calendar.current
        let interval=cal.dateInterval(of:.month,for:month)!
        let first=interval.start
        let days=cal.range(of:.day,in:.month,for:month)!
        let firstWeekday=(cal.component(.weekday,from:first)+5)%7
        let stats=store.monthStats(monthDate:month,alarms:alarmStore.alarms)
        let training = store.sharedActivity?.trainingDates ?? []
        let monthKey = String(IgnidoStreakShare.day(first).prefix(7))
        let count = training.filter { $0.hasPrefix(monthKey) }.count
        return VStack(spacing:10){
            HStack{Button{month=cal.date(byAdding:.month,value:-1,to:first) ?? month}label:{Image(systemName:"chevron.left")};Spacer();Text(month.formatted(.dateTime.year().month(.wide))).font(.headline);Spacer();Button{month=cal.date(byAdding:.month,value:1,to:first) ?? month}label:{Image(systemName:"chevron.right")}}
            LazyVGrid(columns:columns,spacing:7){
                ForEach(["月","火","水","木","金","土","日"],id:\.self){Text(AppText.localized($0)).font(.caption).foregroundStyle(IgnidoTheme.secondaryText)}
                ForEach(0..<firstWeekday,id:\.self){_ in Color.clear.frame(height:34)}
                ForEach(Array(days),id:\.self){d in
                    let date=cal.date(byAdding:.day,value:d-1,to:first)!
                    calendarDay(date,number:d,trained:training.contains(IgnidoStreakShare.day(date)))
                }
            }
            if store.sharedActivity?.linked == true {
                Label("REP LIFT 運動 \(count)日",systemImage:"circle.fill").font(.caption).foregroundStyle(.blue)
            }
            if !cal.isDate(month,equalTo:Date(),toGranularity:.month) {
                Button("今月に戻る") { month = Date() }
            }
            Text(AppText.format("成功 %d ・ 保護 %d ・ 失敗 %d ・ 予定 %d", stats.wins, stats.protected, stats.losses, stats.pending)).font(.caption).foregroundStyle(IgnidoTheme.secondaryText)
        }
        .padding(14)
        .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius:10))
        .alert("この日の記録",isPresented:Binding(get:{ dayNote != nil },set:{ if !$0 {dayNote = nil} })) {
            Button("閉じる",role:.cancel) {}
        } message: { Text(dayNote ?? "") }
    }
}

struct GrowthCompanionView: View {
    let level: Int
    let streak: Int

    var body: some View {
        let emergence = max(0.0, min(1.0, Double(level - 7) / 20.0))
        ZStack {
            RadialGradient(
                colors: [
                    Color(red: 1.0, green: 0.20, blue: 0.025).opacity(0.22 + 0.18 * emergence),
                    Color(red: 0.55, green: 0.03, blue: 0.01).opacity(0.16),
                    .clear
                ],
                center: .center,
                startRadius: 10,
                endRadius: 180
            )
            .blur(radius: 14)

            Dragon3DSceneView(level: level, streak: streak)

            TimelineView(.animation(minimumInterval: 1.0 / 24.0)) { timeline in
                Canvas { context, size in
                    let t = timeline.date.timeIntervalSinceReferenceDate
                    let count = min(34, 12 + max(0, level / 3))
                    for i in 0..<count {
                        let seed = Double((i * 37 + 17) % 101) / 101.0
                        let speed = 0.09 + Double(i % 7) * 0.013
                        let phase = (t * speed + seed).truncatingRemainder(dividingBy: 1.0)
                        let xBase = 0.18 + 0.64 * Double((i * 53) % 97) / 97.0
                        let sway = sin(t * 1.2 + Double(i) * 0.77) * 0.025
                        let x = size.width * CGFloat(xBase + sway)
                        let y = size.height * CGFloat(0.91 - phase * 0.82)
                        let alpha = max(0.0, 1.0 - phase) * (0.18 + 0.38 * emergence)
                        let r = CGFloat(1.0 + Double(i % 4) * 0.55)
                        let rect = CGRect(x: x-r, y: y-r, width: r*2, height: r*2)
                        context.fill(Path(ellipseIn: rect), with: .color(Color.orange.opacity(alpha)))
                    }
                }
            }
            .allowsHitTesting(false)
        }
    }
}

private struct Dragon3DSceneView: UIViewRepresentable {
    let level: Int
    let streak: Int

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView(frame: .zero)
        context.coordinator.configure(view)
        context.coordinator.update(level: level, streak: streak)
        return view
    }

    func updateUIView(_ uiView: SCNView, context: Context) {
        context.coordinator.update(level: level, streak: streak)
    }

    @MainActor
    final class Coordinator {
        private let scene = SCNScene()
        private let turntable = SCNNode()
        private let dragon = SCNNode()
        private var dragonMaterials: [SCNMaterial] = []
        private var normalizedScale: Float = 1
        private var configured = false

        func configure(_ view: SCNView) {
            guard !configured else { return }
            configured = true

            scene.background.contents = UIColor.clear
            scene.rootNode.addChildNode(turntable)
            turntable.addChildNode(dragon)

            loadDragon()
            let cameraNode = addCamera()
            addLights()

            view.scene = scene
            view.pointOfView = cameraNode
            view.backgroundColor = .clear
            view.autoenablesDefaultLighting = false
            view.antialiasingMode = .multisampling4X
            view.preferredFramesPerSecond = 60
            view.isPlaying = true
            view.rendersContinuously = true
            // Keep the creature framed; user gestures must not accidentally move it out of view.
            view.allowsCameraControl = false

            // Physically based materials need environment illumination in addition to punctual lights.
            scene.lightingEnvironment.contents = UIColor(white: 0.24, alpha: 1)
            scene.lightingEnvironment.intensity = 0.85

            turntable.runAction(.repeatForever(.rotateBy(x: 0, y: .pi * 2, z: 0, duration: 28)))
        }

        private func loadDragon() {
            guard let url = Bundle.main.url(forResource: "dragon_realistic", withExtension: "dae"),
                  let imported = try? SCNScene(url: url, options: nil) else {
                let fallback = SCNSphere(radius: 0.65)
                fallback.segmentCount = 96
                fallback.materials = [makeDragonMaterial()]
                dragon.geometry = fallback
                normalizedScale = 1
                return
            }

            for child in imported.rootNode.childNodes {
                dragon.addChildNode(child.clone())
            }

            let (bmin, bmax) = dragon.boundingBox
            let dx = bmax.x - bmin.x
            let dy = bmax.y - bmin.y
            let dz = bmax.z - bmin.z
            let maxDimension = max(dx, max(dy, dz))
            guard maxDimension.isFinite, maxDimension > 0.0001 else {
                dragon.childNodes.forEach { $0.removeFromParentNode() }
                let fallback = SCNSphere(radius: 0.65)
                fallback.segmentCount = 96
                fallback.materials = [makeDragonMaterial()]
                dragon.geometry = fallback
                normalizedScale = 1
                return
            }
            normalizedScale = 2.65 / maxDimension
            let center = SCNVector3((bmin.x + bmax.x) * 0.5,
                                    (bmin.y + bmax.y) * 0.5,
                                    (bmin.z + bmax.z) * 0.5)
            dragon.pivot = SCNMatrix4MakeTranslation(center.x, center.y, center.z)
            dragon.eulerAngles = SCNVector3(-0.12, 0.45, 0)
            dragon.position = SCNVector3(0, -0.08, 0)

            dragon.enumerateChildNodes { node, _ in
                guard let geometry = node.geometry else { return }
                let count = max(1, geometry.materials.count)
                geometry.materials = (0..<count).map { _ in self.makeDragonMaterial() }
                self.dragonMaterials.append(contentsOf: geometry.materials)
            }
        }

        private func makeDragonMaterial() -> SCNMaterial {
            let m = SCNMaterial()
            m.name = "IGNIDO_Dragon_PBR_Opaque"
            m.lightingModel = .physicallyBased
            // The source model was authored as transmissive glass. Replace it with a truly opaque,
            // visible material so the geometry reads as a creature on a dark background.
            m.diffuse.contents = UIColor(red: 0.25, green: 0.022, blue: 0.010, alpha: 1)
            m.metalness.contents = 0.06
            m.roughness.contents = 0.48
            m.specular.contents = UIColor(white: 0.72, alpha: 1)
            m.emission.contents = UIColor(red: 0.020, green: 0.0015, blue: 0.0005, alpha: 1)
            m.transparency = 1.0
            m.blendMode = .replace
            m.isDoubleSided = true
            m.writesToDepthBuffer = true
            m.readsFromDepthBuffer = true
            return m
        }

        private func addCamera() -> SCNNode {
            let cameraNode = SCNNode()
            let camera = SCNCamera()
            camera.fieldOfView = 31
            camera.zNear = 0.01
            camera.zFar = 100
            camera.wantsHDR = true
            camera.wantsExposureAdaptation = true
            camera.bloomIntensity = 0.45
            camera.bloomThreshold = 0.9
            camera.bloomBlurRadius = 8
            camera.vignettingIntensity = 0.30
            camera.vignettingPower = 0.8
            cameraNode.camera = camera
            cameraNode.position = SCNVector3(0, 0.12, 4.65)
            let look = SCNLookAtConstraint(target: turntable)
            look.isGimbalLockEnabled = true
            cameraNode.constraints = [look]
            scene.rootNode.addChildNode(cameraNode)
            return cameraNode
        }

        private func addLights() {
            let ambient = SCNNode()
            ambient.light = SCNLight()
            ambient.light?.type = .ambient
            ambient.light?.color = UIColor(red: 0.18, green: 0.20, blue: 0.27, alpha: 1)
            ambient.light?.intensity = 520
            scene.rootNode.addChildNode(ambient)

            let key = SCNNode()
            key.light = SCNLight()
            key.light?.type = .omni
            key.light?.color = UIColor(red: 1.0, green: 0.28, blue: 0.07, alpha: 1)
            key.light?.intensity = 2600
            key.light?.castsShadow = true
            key.light?.shadowRadius = 10
            key.light?.shadowSampleCount = 16
            key.position = SCNVector3(-2.7, 2.4, 3.4)
            scene.rootNode.addChildNode(key)

            let fill = SCNNode()
            fill.light = SCNLight()
            fill.light?.type = .omni
            fill.light?.color = UIColor(red: 0.22, green: 0.36, blue: 0.95, alpha: 1)
            fill.light?.intensity = 1150
            fill.position = SCNVector3(2.8, 0.8, 2.0)
            scene.rootNode.addChildNode(fill)

            let rim = SCNNode()
            rim.light = SCNLight()
            rim.light?.type = .omni
            rim.light?.color = UIColor(red: 1.0, green: 0.08, blue: 0.02, alpha: 1)
            rim.light?.intensity = 1500
            rim.position = SCNVector3(0.2, 1.5, -2.2)
            scene.rootNode.addChildNode(rim)
        }

        func update(level: Int, streak: Int) {
            let p = max(0.0, min(1.0, Float(level - 5) / 16.0))
            // Lv.21+ is always fully opaque; Lv.27 cannot disappear because of growth alpha.
            dragon.opacity = level >= 21 ? 1.0 : CGFloat(0.18 + 0.82 * p)
            let growth = 0.86 + 0.14 * p + min(0.10, max(0, Float(level - 30)) / 500.0)
            let s = normalizedScale * growth
            dragon.scale = SCNVector3(s, s, s)

            let heat = max(0.0, min(1.0, Float(level - 20) / 80.0))
            for material in dragonMaterials {
                material.emission.contents = UIColor(red: CGFloat(0.018 + 0.055 * heat),
                                                     green: CGFloat(0.0015 + 0.010 * heat),
                                                     blue: 0.0008,
                                                     alpha: 1)
            }
        }
    }
}


private struct DragonFarWingShape: Shape {
    let wings: CGFloat

    func path(in r: CGRect) -> Path {
        let w = r.width, h = r.height
        var p = Path()
        let span = w * (0.30 + 0.20 * wings)
        p.move(to: CGPoint(x: w * 0.43, y: h * 0.46))
        p.addCurve(
            to: CGPoint(x: w * 0.50 - span, y: h * (0.18 - 0.04 * wings)),
            control1: CGPoint(x: w * 0.34, y: h * 0.30),
            control2: CGPoint(x: w * 0.17, y: h * 0.15)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.18, y: h * 0.53),
            control1: CGPoint(x: w * 0.08, y: h * 0.23),
            control2: CGPoint(x: w * 0.09, y: h * 0.42)
        )
        p.addLine(to: CGPoint(x: w * 0.25, y: h * 0.48))
        p.addLine(to: CGPoint(x: w * 0.31, y: h * 0.57))
        p.addLine(to: CGPoint(x: w * 0.37, y: h * 0.50))
        p.closeSubpath()
        return p
    }
}

private struct DragonNearWingShape: Shape {
    let wings: CGFloat

    func path(in r: CGRect) -> Path {
        let w = r.width, h = r.height
        var p = Path()
        let span = w * (0.24 + 0.16 * wings)
        p.move(to: CGPoint(x: w * 0.51, y: h * 0.47))
        p.addCurve(
            to: CGPoint(x: w * 0.50 + span, y: h * (0.25 - 0.02 * wings)),
            control1: CGPoint(x: w * 0.61, y: h * 0.34),
            control2: CGPoint(x: w * 0.76, y: h * 0.20)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.78, y: h * 0.58),
            control1: CGPoint(x: w * 0.91, y: h * 0.29),
            control2: CGPoint(x: w * 0.89, y: h * 0.47)
        )
        p.addLine(to: CGPoint(x: w * 0.71, y: h * 0.52))
        p.addLine(to: CGPoint(x: w * 0.66, y: h * 0.62))
        p.addLine(to: CGPoint(x: w * 0.59, y: h * 0.55))
        p.closeSubpath()
        return p
    }
}

private struct RealisticDragonBodyShape: Shape {
    let dragon: CGFloat

    func path(in r: CGRect) -> Path {
        let w = r.width, h = r.height
        var p = Path()

        // Torso.
        p.move(to: CGPoint(x: w * 0.39, y: h * 0.45))
        p.addCurve(
            to: CGPoint(x: w * 0.43, y: h * 0.78),
            control1: CGPoint(x: w * 0.31, y: h * 0.53),
            control2: CGPoint(x: w * 0.32, y: h * 0.70)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.58, y: h * 0.79),
            control1: CGPoint(x: w * 0.48, y: h * 0.87),
            control2: CGPoint(x: w * 0.55, y: h * 0.86)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.60, y: h * 0.43),
            control1: CGPoint(x: w * 0.67, y: h * 0.69),
            control2: CGPoint(x: w * 0.66, y: h * 0.52)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.39, y: h * 0.45),
            control1: CGPoint(x: w * 0.55, y: h * 0.39),
            control2: CGPoint(x: w * 0.46, y: h * 0.39)
        )
        p.closeSubpath()

        // S-curve neck.
        p.move(to: CGPoint(x: w * 0.54, y: h * 0.45))
        p.addCurve(
            to: CGPoint(x: w * 0.67, y: h * 0.24),
            control1: CGPoint(x: w * 0.61, y: h * 0.38),
            control2: CGPoint(x: w * 0.58, y: h * 0.29)
        )
        p.addLine(to: CGPoint(x: w * 0.63, y: h * 0.35))
        p.addCurve(
            to: CGPoint(x: w * 0.60, y: h * 0.47),
            control1: CGPoint(x: w * 0.60, y: h * 0.39),
            control2: CGPoint(x: w * 0.63, y: h * 0.43)
        )
        p.closeSubpath()

        // Side-profile skull and muzzle.
        p.move(to: CGPoint(x: w * 0.64, y: h * 0.25))
        p.addCurve(
            to: CGPoint(x: w * 0.76, y: h * 0.20),
            control1: CGPoint(x: w * 0.67, y: h * 0.18),
            control2: CGPoint(x: w * 0.72, y: h * 0.17)
        )
        p.addLine(to: CGPoint(x: w * 0.82, y: h * 0.23))
        p.addLine(to: CGPoint(x: w * 0.91, y: h * 0.25))
        p.addLine(to: CGPoint(x: w * 0.95, y: h * 0.29))
        p.addLine(to: CGPoint(x: w * 0.89, y: h * 0.31))
        p.addLine(to: CGPoint(x: w * 0.81, y: h * 0.31))
        p.addLine(to: CGPoint(x: w * 0.77, y: h * 0.34))
        p.addLine(to: CGPoint(x: w * 0.69, y: h * 0.33))
        p.closeSubpath()

        // Lower jaw.
        p.move(to: CGPoint(x: w * 0.75, y: h * 0.31))
        p.addLine(to: CGPoint(x: w * 0.91, y: h * 0.32))
        p.addLine(to: CGPoint(x: w * 0.94, y: h * 0.34))
        p.addLine(to: CGPoint(x: w * 0.88, y: h * 0.36))
        p.addLine(to: CGPoint(x: w * 0.79, y: h * 0.35))
        p.closeSubpath()

        // Back-swept horns.
        p.move(to: CGPoint(x: w * 0.70, y: h * 0.20))
        p.addCurve(
            to: CGPoint(x: w * 0.48, y: h * 0.14),
            control1: CGPoint(x: w * 0.63, y: h * 0.14),
            control2: CGPoint(x: w * 0.55, y: h * 0.13)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.73, y: h * 0.18),
            control1: CGPoint(x: w * 0.57, y: h * 0.17),
            control2: CGPoint(x: w * 0.66, y: h * 0.19)
        )
        p.closeSubpath()

        p.move(to: CGPoint(x: w * 0.76, y: h * 0.20))
        p.addCurve(
            to: CGPoint(x: w * 0.58, y: h * 0.10),
            control1: CGPoint(x: w * 0.72, y: h * 0.13),
            control2: CGPoint(x: w * 0.65, y: h * 0.10)
        )
        p.addCurve(
            to: CGPoint(x: w * 0.80, y: h * 0.19),
            control1: CGPoint(x: w * 0.66, y: h * 0.15),
            control2: CGPoint(x: w * 0.74, y: h * 0.18)
        )
        p.closeSubpath()

        // Long tail.
        if dragon > 0.18 {
            p.move(to: CGPoint(x: w * 0.43, y: h * 0.72))
            p.addCurve(
                to: CGPoint(x: w * 0.06, y: h * 0.86),
                control1: CGPoint(x: w * 0.31, y: h * 0.73),
                control2: CGPoint(x: w * 0.20, y: h * 0.86)
            )
            p.addCurve(
                to: CGPoint(x: w * 0.45, y: h * 0.66),
                control1: CGPoint(x: w * 0.18, y: h * 0.84),
                control2: CGPoint(x: w * 0.31, y: h * 0.65)
            )
            p.closeSubpath()
        }

        // Foreleg and hooked claws.
        p.move(to: CGPoint(x: w * 0.58, y: h * 0.55))
        p.addCurve(
            to: CGPoint(x: w * 0.67, y: h * 0.70),
            control1: CGPoint(x: w * 0.66, y: h * 0.57),
            control2: CGPoint(x: w * 0.69, y: h * 0.64)
        )
        p.addLine(to: CGPoint(x: w * 0.64, y: h * 0.76))
        p.addLine(to: CGPoint(x: w * 0.69, y: h * 0.79))
        p.addLine(to: CGPoint(x: w * 0.63, y: h * 0.78))
        p.addLine(to: CGPoint(x: w * 0.60, y: h * 0.75))
        p.addLine(to: CGPoint(x: w * 0.57, y: h * 0.79))
        p.addLine(to: CGPoint(x: w * 0.55, y: h * 0.75))
        p.addLine(to: CGPoint(x: w * 0.59, y: h * 0.67))
        p.closeSubpath()

        // Hind leg.
        p.move(to: CGPoint(x: w * 0.51, y: h * 0.75))
        p.addCurve(
            to: CGPoint(x: w * 0.57, y: h * 0.90),
            control1: CGPoint(x: w * 0.60, y: h * 0.78),
            control2: CGPoint(x: w * 0.61, y: h * 0.86)
        )
        p.addLine(to: CGPoint(x: w * 0.53, y: h * 0.94))
        p.addLine(to: CGPoint(x: w * 0.60, y: h * 0.95))
        p.addLine(to: CGPoint(x: w * 0.53, y: h * 0.97))
        p.addLine(to: CGPoint(x: w * 0.47, y: h * 0.92))
        p.addLine(to: CGPoint(x: w * 0.43, y: h * 0.82))
        p.closeSubpath()

        return p
    }
}

private struct DragonScaleTexture: View {
    var body: some View {
        Canvas { context, size in
            let rows = 22
            let cols = 15
            for row in 0..<rows {
                for col in 0..<cols {
                    let xStep = size.width / CGFloat(cols)
                    let yStep = size.height / CGFloat(rows)
                    let x = (CGFloat(col) + (row.isMultiple(of: 2) ? 0.50 : 0.0)) * xStep
                    let y = CGFloat(row) * yStep
                    let radius = max(2.0, min(xStep, yStep) * 0.50)
                    var scale = Path()
                    scale.addArc(
                        center: CGPoint(x: x, y: y),
                        radius: radius,
                        startAngle: .degrees(18),
                        endAngle: .degrees(162),
                        clockwise: false
                    )
                    let opacity = 0.16 + Double((row + col) % 4) * 0.035
                    context.stroke(scale, with: .color(Color(red: 0.85, green: 0.11, blue: 0.018).opacity(opacity)), lineWidth: 0.8)
                }
            }
        }
    }
}

private struct DragonFissureTexture: View {
    var body: some View {
        Canvas { context, size in
            for i in 0..<9 {
                var p = Path()
                let x = size.width * (0.30 + CGFloat(i % 3) * 0.14)
                let y = size.height * (0.40 + CGFloat(i / 3) * 0.15)
                p.move(to: CGPoint(x: x, y: y))
                p.addLine(to: CGPoint(x: x + size.width * 0.035, y: y + size.height * 0.030))
                p.addLine(to: CGPoint(x: x + size.width * 0.018, y: y + size.height * 0.067))
                p.addLine(to: CGPoint(x: x + size.width * 0.054, y: y + size.height * 0.095))
                context.stroke(p, with: .color(Color.orange.opacity(0.44)), lineWidth: 1.0)
            }
        }
    }
}

private struct DragonWingVeins: Shape {
    var mirrored = false

    func path(in r: CGRect) -> Path {
        let w = r.width, h = r.height
        var p = Path()
        let sign: CGFloat = mirrored ? -1 : 1
        let rootX = mirrored ? w * 0.53 : w * 0.45
        for i in 0..<4 {
            p.move(to: CGPoint(x: rootX, y: h * (0.45 + CGFloat(i) * 0.02)))
            p.addLine(to: CGPoint(x: rootX - sign * w * (0.16 + CGFloat(i) * 0.055), y: h * (0.27 + CGFloat(i) * 0.09)))
        }
        return p
    }
}
