(function () {
  "use strict";

  const forms = [
    { art: "egg", name: "竜の卵" },
    { art: "ember", name: "火種" },
    { art: "flame", name: "小さな炎" },
    { art: "hatchling", name: "幼炎竜" },
    { art: "adult", name: "天炎竜" },
    { art: "stellar", name: "恒星炎竜" },
    { art: "infinite", name: "無限炎竜" },
  ];
  const unavailable = {
    missing: "対応版の IGNIDO Wake が見つかりません。",
    incompatible: "IGNIDO Wake を対応版に更新すると連携できます。",
    unavailable: "IGNIDO Wake に接続できませんでした。IGNIDO Wake を開いてから確認してください。",
  };
  const linkIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a4 4 0 0 0 6 .5l3.5-3.5a4 4 0 0 0-5.7-5.7l-2 2m2.2 4.7a4 4 0 0 0-6-.5L4.5 14a4 4 0 0 0 5.7 5.7l2-2"/></svg>';
  let snapshot = { enabled: false, available: false, status: "pending" };
  let pending = "";
  let pendingTimer;
  let message = "";
  let lastSync = null;
  const expanded = { today: false, settings: false };
  const details = { today: null, settings: null };
  const detailLimit = 31;
  const dayMs = 86_400_000;
  const metricLabels = { current: "共有の現在（暦日）", best: "共有の最長（暦日）" };
  const sourceLabels = ["", "起床成功", "REP LIFTから共有された運動", "両方"];
  let detailSequence = 0;

  const asCount = (value, fallback = 0) => Number.isSafeInteger(value) && value >= 0 ? value : fallback;
  const escapeText = (value) => String(value).replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const action = (name, label, kind = "secondary") =>
    `<button class="button ${kind}" data-wakeguard-action="${name}" type="button" ${pending ? "disabled" : ""}>${label}</button>`;

  function portrait(form) {
    const base = `wakeguard-art/ignido_stage_${form.art}`;
    return `<picture class="link-portrait">
      <source media="(prefers-reduced-motion: reduce)" srcset="${base}_still.webp" type="image/webp">
      <img src="${base}_motion.webp" alt="成長段階のドラゴン" width="64" height="64">
    </picture>`;
  }

  function isoDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : null;
  }

  function dateRange(days, first, last) {
    if (!days) return "記録なし";
    const start = isoDate(first);
    const end = isoDate(last);
    if (!start || !end || start > end) return "期間データなし";
    const year = String(new Date().getFullYear());
    const showYear = !start.startsWith(`${year}-`) || !end.startsWith(`${year}-`);
    const time = (iso) => {
      const [y, m, d] = iso.split("-").map(Number);
      return `<time datetime="${iso}">${showYear ? `${y}年` : ""}${m}月${d}日</time>`;
    };
    return start === end ? time(start) : `${time(start)}〜${time(end)}`;
  }

  function streakMetric(label, days, first, last, marker) {
    return `<div class="link-metric"><dt>${label}</dt>
      <dd><span class="link-count"><strong ${marker}>${days}</strong>日</span><small class="link-range">${dateRange(days, first, last)}</small></dd>
    </div>`;
  }

  function sharedRange(metric) {
    const first = isoDate(snapshot[metric + "Start"]);
    const last = isoDate(snapshot[metric + "End"]);
    return first && last && first <= last ? { first, last } : null;
  }

  function shiftDate(day, amount) {
    return new Date(Date.parse(day) + amount * dayMs).toISOString().slice(0, 10);
  }

  function sharedMetric(metric, days, placement) {
    const marker = `data-wakeguard-${metric}`;
    const range = dateRange(days, snapshot[metric + "Start"], snapshot[metric + "End"]);
    if (!days) return `<div class="link-metric"><span class="link-metric-label">${metricLabels[metric]}</span>
      <span class="link-count"><strong ${marker}>0</strong>日</span><small class="link-range">${range}</small></div>`;
    return `<button type="button" class="link-metric link-metric-button" data-wakeguard-action="streak-${metric}"
      aria-expanded="${details[placement]?.metric === metric}" aria-controls="wakeguard-streak-days-${placement}">
      <span class="link-metric-label">${metricLabels[metric]}</span>
      <span class="link-count"><strong ${marker}>${days}</strong>日</span><small class="link-range">${range}</small>
      <span class="link-metric-cta">日別内訳</span></button>`;
  }

  const deliveryLabels = { pending: "共有待ち", reflected: "反映済み", legacy: "反映済み（旧形式）", needsUpdate: "訂正には更新が必要" };
  const deliveryLimit = 14;
  const deliveryPages = { settings: 1, today: 1 };
  const deliveryOpen = { settings: false, today: false };

  function sharedRecordButton(day) {
    return `<button type="button" class="button ghost link-small-action" data-wakeguard-action="record-day" data-day="${day}">この日の運動記録</button>`;
  }

  function detailDelivery(day, row) {
    if (!row) return "";
    const waiting = row.status === "pending" || row.status === "needsUpdate";
    const label = row.legacyPresent && !row.present && row.status === "reflected" ? "旧形式の共有分は保持" : deliveryLabels[row.status];
    return `<small class="link-delivery-status">${label}</small>
      ${waiting ? `<button type="button" class="button ghost link-small-action" data-wakeguard-action="retry-day" data-day="${day}">この日を再試行</button>` : ""}`;
  }

  function deliveryList(placement) {
    const rows = globalThis.repLiftSharedActivity?.() ?? [];
    if (!rows.length) return "";
    const limit = deliveryPages[placement] * deliveryLimit;
    const waiting = rows.filter(row => row.status === "pending" || row.status === "needsUpdate").length;
    return `<details class="link-delivery" data-link-delivery ${deliveryOpen[placement] ? "open" : ""}>
      <summary>日付ごとの共有状況${waiting ? ` · 未反映 ${waiting}日` : ""}</summary>
      <ol class="link-detail-list">${rows.slice(0, limit).map(row => `<li>${dateRange(1, row.day, row.day)}
        ${row.present ? sharedRecordButton(row.day) : ""}${detailDelivery(row.day, row)}</li>`).join("")}</ol>
      ${rows.length > limit ? action("delivery-more", "さらに表示", "ghost") : ""}
    </details>`;
  }

  function detailMarkup(placement) {
    const detail = details[placement];
    const id = `wakeguard-streak-days-${placement}`;
    if (!detail) return `<section id="${id}" hidden></section>`;
    const ready = detail.status === "ready";
    const message = {
      loading: "日別の記録を取得しています。",
      refreshing: "共有ストリークを更新しています。",
      unavailable: "日別の記録を取得できませんでした。",
      legacy: "日別内訳を見るには IGNIDO Wake を 2.17.55 以降に更新してください。",
      missing: "この期間の日付を確認できませんでした。",
    }[detail.status];
    const older = ready && detail.first > detail.range.first;
    const newer = ready && detail.last < detail.range.last;
    const delivery = new Map((globalThis.repLiftSharedActivity?.() ?? []).map(row => [row.day, row]));
    const localDays = new Set(globalThis.repLiftActivityDays?.() ?? []);
    return `<section class="link-detail" id="${id}" aria-labelledby="${id}-title">
      <div class="link-detail-head"><h4 id="${id}-title" tabindex="-1">${metricLabels[detail.metric]}の日別内訳</h4>
        ${action("streak-close", "閉じる", "ghost")}</div>
      ${message ? `<p class="link-note" role="status">${message}</p>` : ""}
      ${detail.status === "unavailable" ? action("streak-retry", "もう一度取得", "ghost") : ""}
      ${ready ? `<p class="link-detail-range">${dateRange(1, detail.first, detail.last)}</p>
        ${older || newer ? `<div class="link-detail-pages">${newer ? action("streak-newer", "新しい日", "ghost") : ""}
          ${older ? action("streak-older", "古い日", "ghost") : ""}</div>` : ""}
        <ol class="link-detail-list">${detail.days.slice().reverse().map((row) => `<li>
          ${dateRange(1, row.day, row.day)}<span>${sourceLabels[row.sources]}</span>
          ${localDays.has(row.day) ? sharedRecordButton(row.day) : ""}
          ${detailDelivery(row.day, delivery.get(row.day))}</li>`).join("")}</ol>` : ""}
    </section>`;
  }

  function finishDetail(value) {
    const detail = Object.values(details).find(item => item?.request === value?.request);
    if (!detail || detail.status !== "loading") return;
    clearTimeout(detail.timer);
    const count = (Date.parse(detail.last) - Date.parse(detail.first)) / dayMs + 1;
    const ready = value.status === "ready" && Array.isArray(value.days) && value.days.length === count &&
      value.days.every((row, index) =>
        row?.day === shiftDate(detail.first, index) && Number.isInteger(row.sources) && Boolean(sourceLabels[row.sources]));
    detail.status = ready ? "ready" : "unavailable";
    if (ready) detail.days = value.days;
    paint();
  }

  function setDetail(placement, metric, through) {
    clearTimeout(details[placement]?.timer);
    if (!metric) {
      details[placement] = null;
      return;
    }
    const range = sharedRange(metric);
    const bridge = globalThis.RepLiftNative;
    const supported = snapshot.detailVersion >= 1 && typeof bridge?.readWakeGuardStreakDays === "function";
    const detail = { metric, range, status: supported ? "missing" : "legacy" };
    details[placement] = detail;
    if (!supported || !range) return;
    detail.last = through && through >= range.first && through <= range.last ? through : range.last;
    const first = shiftDate(detail.last, 1 - detailLimit);
    detail.first = first < range.first ? range.first : first;
    detail.request = ++detailSequence;
    detail.status = "loading";
    const failure = () => finishDetail({ request: detail.request, status: "unavailable" });
    detail.timer = setTimeout(failure, 6000);
    try {
      bridge.readWakeGuardStreakDays(detail.request, detail.first, detail.last);
    } catch {
      failure();
    }
  }

  function exerciseStreak() {
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / dayMs;
    const uniqueDays = new Set();
    for (const raw of globalThis.repLiftActivityDays?.() ?? []) {
      const date = isoDate(raw);
      if (!date) continue;
      const day = Date.parse(date) / dayMs;
      if (day <= today) uniqueDays.add(day);
    }
    const days = [...uniqueDays].sort((a, b) => a - b);
    let previous = -Infinity;
    let current = 0;
    let best = { days: 0 };
    const dateAt = day => new Date(day * dayMs).toISOString().slice(0, 10);
    for (const day of days) {
      current = previous + 1 === day ? current + 1 : 1;
      if (current >= best.days) best = { days: current, start: dateAt(day - current + 1), end: dateAt(day) };
      previous = day;
    }
    const ongoing = current && previous >= today - 1 ? { days: current, start: dateAt(previous - current + 1), end: dateAt(previous) } : { days: 0 };
    return { count: days.length, current: ongoing, best };
  }

  function localActivity({ count, current, best }) {
    return `<section class="link-personal">
      <h3>REP LIFTの運動ストリーク</h3>
      <dl class="link-metrics">
        ${streakMetric("連続運動", current.days, current.start, current.end, "data-replift-current")}
        ${streakMetric("最長連続", best.days, best.start, best.end, "data-replift-best")}
      </dl>
      <p class="link-note">${count ? `この端末で運動した日 <strong data-replift-local-days>${count}</strong>日` : "保存した筋トレ・ランはまだありません。"}</p>
    </section>`;
  }

  function wakeStreakSummary(placement) {
    if (!Number.isSafeInteger(snapshot.wakeCurrent) || !Number.isSafeInteger(snapshot.wakeBest)) return "";
    const current = asCount(snapshot.wakeCurrent);
    const best = Math.max(current, asCount(snapshot.wakeBest));
    const headingId = `wakeguard-wake-streak-title-${placement}`;
    return `<section class="link-wake-streak" aria-labelledby="${headingId}">
      <h3 id="${headingId}">IGNIDO Wakeの起床ストリーク</h3>
      <dl class="link-metrics">
        <div class="link-metric"><dt>現在</dt><dd><span class="link-count"><strong>${current}</strong>日</span></dd></div>
        <div class="link-metric"><dt>過去最長</dt><dd><span class="link-count"><strong>${best}</strong>日</span></dd></div>
      </dl>
      <p class="link-note">設定した曜日の起床成功回数です。休みの日は数えず、保護日は連続数を維持します。</p>
    </section>`;
  }

  function linkedContent(settings) {
    const placement = settings ? "settings" : "today";
    const form = forms[asCount(snapshot.stage)] ?? forms[0];
    const level = Math.max(1, asCount(snapshot.level, 1));
    const streak = asCount(snapshot.current);
    const best = asCount(snapshot.best);
    const remaining = asCount(snapshot.remaining);
    const formName = typeof snapshot.form === "string" && snapshot.form.trim() ? escapeText(snapshot.form) : form.name;
    const personal = exerciseStreak();
    return `${localActivity(personal)}
        <section class="link-companion">
          ${portrait(form)}
          <div class="link-companion-copy"><h3>ドラゴンの成長</h3><p>${formName} <span>Lv. ${level}</span></p>
            ${settings && remaining ? `<p class="link-next">次の姿は Lv. ${level + remaining}　あと${remaining}日分</p>` : ""}
            ${settings ? action("companion-detail", "成長と共有の内訳", "ghost link-companion-action") :
              '<a class="link-companion-link" href="#settings-wakeguard">成長と共有の内訳</a>'}</div>
        </section>
        <details class="link-shared" data-link-accordion ${expanded[settings ? "settings" : "today"] ? "open" : ""}>
          <summary>IGNIDO Wakeとの共有ストリーク</summary>
          <div class="link-shared-content">
          ${wakeStreakSummary(placement)}
          ${globalThis.repLiftSharedWeek?.(snapshot) ?? ""}
          <div class="link-metrics">
            ${sharedMetric("current", streak, placement)}
            ${sharedMetric("best", best, placement)}
          </div>
          ${detailMarkup(placement)}
          ${deliveryList(placement)}
          <p class="link-note">IGNIDO Wakeの起床成功日とREP LIFTの運動日を合わせた、連続した暦日です。同じ日は1日として数えます。</p>
          </div>
        </details>
      ${settings ? `${lastSync ? `<p class="link-note">最終確認 <time datetime="${lastSync.toISOString()}">${new Intl.DateTimeFormat("ja-JP", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }).format(lastSync)}</time></p>` : ""}
        <div class="link-controls">${action("refresh", "更新")}${action("disconnect", "連携を解除", "ghost")}</div>` : ""}`;
  }

  function disconnectedContent(bridge) {
    if (!bridge) return '<p class="link-note">IGNIDO Wake との連携は Android アプリで利用できます。</p>';
    if (snapshot.status === "pending") return '<p class="link-note">IGNIDO Wake の接続を確認しています。</p>';
    if (snapshot.available && !snapshot.enabled) {
      return `<p class="link-note">起床と運動を、ひとつのストリークにできます。連携時に、この端末の運動日を IGNIDO Wake に共有します。</p><div class="link-controls">${action("connect", "IGNIDO Wake と連携")}</div>`;
    }
    const status = unavailable[snapshot.status] ?? "IGNIDO Wake に接続できませんでした。";
    return `<p class="link-note">${status}</p><div class="link-controls">${action("refresh", "もう一度確認")}${snapshot.enabled ? action("disconnect", "連携を解除", "ghost") : ""}</div>`;
  }

  function card(placement = "settings") {
    const settings = placement === "settings";
    const linked = snapshot.enabled === true && snapshot.status === "connected";
    const bridge = globalThis.RepLiftNative;
    return `<section class="card link-card link-${settings ? "settings" : "today"}${linked ? " link-connected" : ""}" data-replift-wakeguard="${settings ? "settings" : "today"}" aria-busy="${Boolean(pending)}">
      <header class="link-heading"><span class="link-icon">${linkIcon}</span><h2>IGNIDO Wake 連携</h2>${linked ? '<span class="link-badge">連携中</span>' : ""}</header>
      ${linked ? linkedContent(settings) : disconnectedContent(bridge) + (snapshot.enabled ? deliveryList(placement) : "")}
      <p class="link-feedback" role="status" ${message || pending ? "" : "hidden"}>${message || "処理中です。"}</p>
    </section>`;
  }

  function paint() {
    for (const item of document.querySelectorAll("[data-replift-wakeguard]")) {
      const focusedAction = item.contains(document.activeElement) ? document.activeElement.dataset.wakeguardAction : "";
      const focusedDay = focusedAction ? document.activeElement.dataset.day : "";
      const summary = document.activeElement;
      const focusedSummary = item.contains(summary) && summary.matches?.("summary")
        ? (summary.parentElement.hasAttribute("data-link-delivery") ? "[data-link-delivery]" : "[data-link-accordion]") : null;
      const template = document.createElement("template");
      template.innerHTML = card(item.dataset.repliftWakeguard);
      const next = template.content.firstElementChild;
      item.replaceWith(next);
      if (focusedAction && !pending) {
        const action = next.querySelector(`[data-wakeguard-action="${focusedAction}"]${focusedDay ? `[data-day="${focusedDay}"]` : ""}`);
        (action ?? next.querySelector(".link-detail h4"))?.focus({ preventScroll: true });
      }
      if (focusedSummary) next.querySelector(focusedSummary + " > summary")?.focus({ preventScroll: true });
    }
  }

  function applyState(value) {
    if (!value || typeof value !== "object") return;
    clearTimeout(pendingTimer);
    pending = "";
    message = "";
    snapshot = value;
    globalThis.repLiftSharedConnection?.(value);
    const linked = snapshot.enabled && snapshot.status === "connected";
    if (linked) lastSync = new Date();
    for (const [placement, detail] of Object.entries(details)) {
      if (!detail) continue;
      if (!linked || !snapshot[detail.metric]) {
        setDetail(placement, null);
      } else {
        const range = sharedRange(detail.metric);
        const samePeriod = range?.first === detail.range?.first && range?.last === detail.range?.last;
        if (!samePeriod || detail.status !== "loading") {
          setDetail(placement, detail.metric, samePeriod ? detail.last : null);
        }
      }
    }
    paint();
  }

  function reportUnreachable() {
    pending = "";
    message = "IGNIDO Wake の応答を確認できませんでした。";
    if (snapshot.status === "pending") snapshot = { ...snapshot, status: "unavailable" };
    paint();
  }

  document.addEventListener("toggle", (event) => {
    const details = event.target;
    if (!details.matches?.("[data-link-accordion],[data-link-delivery]") || !details.isConnected) return;
    const card = details.closest("[data-replift-wakeguard]");
    if (card) (details.hasAttribute("data-link-delivery") ? deliveryOpen : expanded)[card.dataset.repliftWakeguard] = details.open;
  }, true);

  document.addEventListener("click", (event) => {
    const target = event.target.closest?.("[data-wakeguard-action]");
    const bridge = globalThis.RepLiftNative;
    if (!target || !bridge || pending) return;
    const name = target.dataset.wakeguardAction;
    const card = target.closest("[data-replift-wakeguard]");
    const placement = card?.dataset.repliftWakeguard;
    if (name === "companion-detail" && placement) {
      expanded[placement] = true;
      if (snapshot.current > 0 && details[placement]?.metric !== "current") setDetail(placement, "current");
      paint();
      const shared = document.querySelector(`[data-replift-wakeguard="${placement}"] [data-link-accordion] > summary`);
      shared?.focus({ preventScroll: true });
      shared?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (name === "record-day") {
      globalThis.repLiftOpenSharedRecord?.(target.dataset.day);
      return;
    }
    if (name === "retry-day") {
      globalThis.repLiftRetryShareDay?.(target.dataset.day);
      if ((snapshot.status !== "connected" || snapshot.syncVersion < 2) && typeof bridge.refreshWakeGuard === "function") bridge.refreshWakeGuard();
      return;
    }
    if (name === "delivery-more" && placement) {
      deliveryOpen[placement] = true;
      deliveryPages[placement] += 1;
      paint();
      return;
    }
    if (placement && name.startsWith("streak-")) {
      const detail = details[placement];
      expanded[placement] = true;
      if (name === "streak-current" || name === "streak-best") {
        const metric = name.slice("streak-".length);
        setDetail(placement, detail?.metric === metric ? null : metric);
      } else if (name === "streak-close" && detail) {
        setDetail(placement, null);
        paint();
        document.querySelector(`[data-replift-wakeguard="${placement}"] [data-wakeguard-action="streak-${detail.metric}"]`)?.focus({ preventScroll: true });
        return;
      } else if (name === "streak-older" && detail?.first > detail?.range?.first) {
        setDetail(placement, detail.metric, shiftDate(detail.first, -1));
      } else if (name === "streak-newer" && detail?.last < detail?.range?.last) {
        const last = shiftDate(detail.last, detailLimit);
        setDetail(placement, detail.metric, last > detail.range.last ? detail.range.last : last);
      } else if (name === "streak-retry" && detail) {
        detail.status = "refreshing";
        const failure = () => {
          if (details[placement] !== detail || detail.status !== "refreshing") return;
          detail.status = "unavailable";
          paint();
        };
        detail.timer = setTimeout(failure, 6000);
        try {
          bridge.refreshWakeGuard();
        } catch {
          failure();
        }
      }
      paint();
      return;
    }
    if (!["connect", "disconnect", "refresh"].includes(name)) return;
    message = "";
    pending = name;
    paint();
    try {
      pendingTimer = setTimeout(reportUnreachable, 6000);
      if (name === "refresh") bridge.refreshWakeGuard();
      else {
        if (name === "disconnect") {
          expanded.today = expanded.settings = false;
          setDetail("today", null);
          setDetail("settings", null);
        }
        const days = name === "connect" ? globalThis.repLiftActivityDays?.() ?? [] : [];
        if (typeof bridge.setWakeGuardLinkEnabled === "function") bridge.setWakeGuardLinkEnabled(name === "connect");
        else bridge.setWakeGuardLinked(name === "connect", JSON.stringify(days));
      }
    } catch {
      clearTimeout(pendingTimer);
      reportUnreachable();
    }
  });

  globalThis.RepLiftLink = Object.freeze({ card, paint });
  globalThis.__repliftWakeGuardState = applyState;
  globalThis.__repliftWakeGuardStreakDays = finishDetail;
}());
