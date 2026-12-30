import SwiftUI
import WebKit

struct WakeActivitySharingCard: View {
    @EnvironmentObject private var store: StreakParityStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("REP LIFTとの共有", systemImage: "link").font(.headline)
            if let shared = store.sharedActivity, shared.linked {
                HStack(spacing: 14) {
                    SharedDragonPortrait(stage: shared.stage, still: reduceMotion)
                        .frame(width: 80, height: 80)
                        .accessibilityLabel("共有ドラゴン")
                    VStack(alignment: .leading, spacing: 5) {
                        Text("共有ドラゴン Lv.\(shared.level)").font(.headline)
                        Text("起床 \(shared.wake)日 ・ 運動 \(shared.training)日")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                HStack(alignment: .top, spacing: 14) {
                    metric("共有の現在", shared.current, shared.currentStart, shared.currentEnd)
                    Spacer()
                    metric("共有の最長", shared.best, shared.bestStart, shared.bestEnd)
                }
                if let next = [7,14,30,60,180,600].first(where: { $0 > shared.level }) {
                    let last = [1,7,14,30,60,180,600].last(where: { $0 <= shared.level }) ?? 1
                    ProgressView(value: Double(shared.level-last), total: Double(next-last))
                        .tint(IgnidoTheme.ember)
                    Text("次の姿は Lv.\(next)　あと\(next-shared.level)日分").font(.caption)
                }
                if shared.weekSources.count == 7 && shared.weekEnd == IgnidoStreakShare.day(Date()) {
                    let labels = ["—","起床","運動","両方"]
                    Text("直近7日間　\(shared.weekSources.filter { $0 > 0 }.count)日記録").font(.subheadline.bold())
                    HStack(spacing: 3) {
                        ForEach(0..<7, id: \.self) { i in
                            let source = shared.weekSources[i]
                            let day = Calendar.current.date(byAdding: .day, value: i-6, to: Date()) ?? Date()
                            VStack(spacing: 5) {
                                Text(i == 6 ? "今日" : day.formatted(.dateTime.day()))
                                Text(labels[source]).fontWeight(.semibold)
                            }
                            .font(.caption)
                            .frame(maxWidth: .infinity, minHeight: 52)
                            .background(IgnidoTheme.ember.opacity(source == 0 ? 0.03 : source == 3 ? 0.24 : 0.12), in: RoundedRectangle(cornerRadius: 8))
                            .accessibilityElement(children: .combine)
                        }
                    }
                }
                if shared.historySources.count == 84 {
                    NavigationLink {
                        WakeHistorySources(snapshot:shared)
                    } label: {
                        Label("日別内訳を見る　累計 \(shared.uniqueDays)日",systemImage:"calendar")
                    }
                }
                Text("起床か運動を記録した日を数えます。同じ日は1日です。")
                    .font(.caption).foregroundStyle(.secondary)
            } else {
                Text(store.sharedActivity?.enabled == true
                     ? "REP LIFTの設定でも共有を有効にしてください。"
                     : "このiPhone上で起床日と運動日を共有します。両方のアプリで有効にするとドラゴンが育ちます。")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
            if store.sharingError {
                Text("共有を更新できませんでした。").font(.caption).foregroundStyle(IgnidoTheme.hot)
            }
            HStack {
                let enabled = store.sharedActivity?.enabled == true
                Button(enabled ? "共有を解除" : "共有する") { store.refreshSharedActivity(consent: !enabled) }
                    .buttonStyle(.bordered).tint(IgnidoTheme.ember)
                if enabled {
                    Button("最新の記録を確認") { store.refreshSharedActivity() }
                        .buttonStyle(.bordered).tint(IgnidoTheme.hot)
                }
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(IgnidoTheme.surface, in: RoundedRectangle(cornerRadius: 10))
    }

    private func metric(_ title: String, _ count: Int, _ start: String?, _ end: String?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text("\(count)日").font(.title2.bold()).monospacedDigit()
            if let start, let end {
                Text(start == end ? start : "\(start) 〜 \(end)")
                    .font(.caption2).foregroundStyle(.secondary)
                    .accessibilityLabel(start == end ? start : "\(start)から\(end)まで")
            }
        }
    }
}

private struct WakeHistorySources: View {
    let snapshot: IgnidoStreakShare.Snapshot
    private let labels = ["記録なし","起床のみ","運動のみ","両方"]
    private var dates: [Date] {
        let f = DateFormatter()
        f.locale = Locale(identifier:"en_US_POSIX")
        f.calendar = Calendar(identifier:.gregorian)
        f.dateFormat = "yyyy-MM-dd"
        guard let end = f.date(from:snapshot.weekEnd) else { return [] }
        return (-83...0).compactMap { Calendar.current.date(byAdding:.day,value:$0,to:end) }
    }
    var body: some View {
        let days = dates
        let values = snapshot.historySources
        List {
            Section("直近12週間") {
                ForEach(1...3,id:\.self) { n in
                    LabeledContent(labels[n],value:"\(values.filter { $0 == n }.count)日")
                }
                LabeledContent("記録した日",value:"\(values.filter { $0 > 0 }.count)日").bold()
            }
            if days.count == values.count {
                ForEach((0..<12).reversed(),id:\.self) { week in
                    let start = week*7
                    let end = start+6
                    DisclosureGroup {
                        ForEach(start...end,id:\.self) { i in
                            LabeledContent(days[i].formatted(.dateTime.month().day().weekday()),value:labels[values[i]])
                                .foregroundStyle(values[i] == 0 ? Color.secondary : Color.primary)
                        }
                    } label: {
                        VStack(alignment:.leading,spacing:6) {
                            Text(days[start].formatted(.dateTime.month().day())+" 〜 "+days[end].formatted(.dateTime.month().day()))
                            HStack {
                                ForEach(start...end,id:\.self) { n in
                                    Capsule().fill(values[n] == 0 ? Color.secondary.opacity(0.2) : IgnidoTheme.ember).frame(height:7)
                                }
                                Text("\(values[start...end].filter { $0 > 0 }.count)日").font(.caption.bold())
                            }
                        }
                    }
                }
            }
        }.navigationTitle("起床と運動の内訳").navigationBarTitleDisplayMode(.inline)
    }
}

private struct SharedDragonPortrait: UIViewRepresentable {
    let stage: String
    let still: Bool

    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.isUserInteractionEnabled = false
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        let name = "ignido_stage_\(stage)_\(still ? "still" : "motion")"
        guard view.accessibilityIdentifier != name,
              let url = Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: "wakeguard-art"),
              let bytes = try? Data(contentsOf: url) else { return }
        view.accessibilityIdentifier = name
        let html = """
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>html,body{margin:0;background:transparent}img{height:100vh;width:100vw;object-fit:contain}</style>
        <img src="data:image/webp;base64,\(bytes.base64EncodedString())" alt="">
        """
        view.loadHTMLString(html, baseURL: nil)
    }
}
