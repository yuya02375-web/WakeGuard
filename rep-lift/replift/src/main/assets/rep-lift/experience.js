"use strict";

const appearanceLabels = { system: "端末の設定に合わせる", light: "明るい", dark: "暗い" };
const courseModes = { strength: "筋トレ中心", run: "ラン中心", hybrid: "筋トレとラン" };
const dayTypes = { strength: "筋トレ", run: "ラン", rest: "休み" };
const goalTypes = { "": "目的から提案", reps: "回数", seconds: "キープ時間", weight: "重量", distance: "ランの距離", frequency: "週の運動日数" };
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
let selectedPlanDay = null;
let planDayEditor = null;
let planExercisePicker = null;
const defaultLibraryFilter = { region: "", device: "", level: "", favorite: false, available: false, mobility: false };
let libraryFilter = { ...defaultLibraryFilter };
const defaultReminders = { enabled: false, time: "18:00", quietStart: "22:00", quietEnd: "07:00" };
let lastNativeSurface = null;
let lastCameraFeedback = "";
let pendingSurface = null;
let lastRestNotice = null;
let pendingRunRecordId = null;

function readReminders(value) {
  return { enabled: value?.enabled === true, ...Object.fromEntries(
    ["time", "quietStart", "quietEnd"].map(key => [key, clockPattern.test(value?.[key]) ? value[key] : defaultReminders[key]]),
  ) };
}

function readMeasurements(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(row => typeof row?.id === "string" && T.localDate(row.day) === row.day &&
    (row.kg == null || Number.isFinite(row.kg) && row.kg > 0 && row.kg <= 500) &&
    (row.cm == null || Number.isFinite(row.cm) && row.cm > 0 && row.cm <= 500) &&
    (row.kg != null || row.cm != null));
}

function readExperience(saved, customExercises) {
  return {
    customExercises,
    places: C.readPlaces?.(saved?.places) ?? [],
    favorites: Array.isArray(saved?.favorites) ? [...new Set(saved.favorites.filter(id => Object.hasOwn(T.catalog, id)))] : [],
    appearance: Object.hasOwn(appearanceLabels, saved?.appearance) ? saved.appearance : "system",
    running: R.readRunningSettings?.(saved?.running) ?? saved?.running ?? null,
    measurements: readMeasurements(saved?.measurements),
    reminders: readReminders(saved?.reminders),
  };
}

function updateSystemSurfaces(snapshot) {
  if (nativeApp?.updateCameraFeedback) {
    const preferences = [snapshot.cameraVibration, snapshot.keepAwake];
    const key = preferences.join(":");
    if (key !== lastCameraFeedback) {
      nativeApp.updateCameraFeedback(...preferences);
      lastCameraFeedback = key;
    }
  }
  if (nativeApp?.updateWorkoutRest) {
    const draft = snapshot.restNotices && snapshot.draft?.restUntil > Date.now() ? snapshot.draft : null;
    const notice = draft ? [draft.id, draft.restUntil, loggedSets(draft)] : [null, 0, 0];
    const key = JSON.stringify(notice);
    if (key !== lastRestNotice) {
      try {
        nativeApp.updateWorkoutRest(...notice);
        lastRestNotice = key;
      } catch (error) {
        console.warn("REP LIFT rest notice", error);
      }
    }
  }
  if (!nativeApp?.updateHomeSummary) return;
  const today = T.localDate();
  const slots = (snapshot.program?.slots ?? []).filter(slot => !slot.skipped && slot.day >= today &&
    C.slotProgress(snapshot.program, slot, snapshot.workouts, snapshot.runs).status !== "complete");
  const next = slots.find(slot => slot.day === today);
  const days = [...new Set(slots.map(slot => slot.day))].sort();
  const json = JSON.stringify({
    day: today, primary: snapshot.draft ? "続きから再開" : next ? dayTypes[next.kind ?? "strength"] : "今日の運動",
    appearance: snapshot.appearance, reminders: snapshot.reminders, days, runInProgress: Boolean(currentRun()),
  });
  if (json === lastNativeSurface) return;
  try {
    nativeApp.updateHomeSummary(json);
    lastNativeSurface = json;
  } catch (error) {
    console.warn("REP LIFT home update", error);
  }
}

globalThis.__repliftRefreshRestNotice = () => {
  lastRestNotice = null;
  if (database) updateSystemSurfaces(committedData);
};

globalThis.__repliftOpenSurface = (dest) => {
  if (typeof dest !== "string") return;
  if (!database) {
    pendingSurface = dest;
    return;
  }
  if (dest.startsWith("rest-")) {
    go(committedData.draft?.id === dest.slice(5) ? "session" : "today");
  } else if (dest === "home-workout") {
    if (committedData.draft) { go("session"); return; }
    const program = currentProgram();
    const day = T.localDate();
    const todaySlot = program?.slots.find(item => item.day === day && !item.skipped);
    const rest = program?.restDays?.includes(day) || (!todaySlot && program && day >= program.startDay && day <= C.programEnd(program));
    go(currentRun() || todaySlot?.kind === "run" || rest ? "train" : "today");
  } else if (dest === "run") {
    go("run");
  } else if (dest === "history") {
    go("history");
  } else if (dest === "mobility") {
    actions["open-mobility-menu"]();
  } else if (dest === "last-run") {
    if (currentRun()) { go("run"); return; }
    const last = data.runs.reduce((latest, entry) => !latest || new Date(entry.date) > new Date(latest.date) ? entry : latest, null);
    if (last) {
      pendingRunRecordId = last.id;
      go("history");
      openPendingRunRecord();
    } else if (data.running?.last && typeof startPlannedRun === "function") startPlannedRun(data.running.last);
    else go("run");
  } else go("today");
};

function openPendingRunRecord() {
  if (!pendingRunRecordId || view !== "history") return;
  const id = pendingRunRecordId;
  pendingRunRecordId = null;
  openRecord("run", id);
}

function openPendingSurface() {
  const dest = pendingSurface ?? globalThis.__repliftInitialDestination ?? (/^#(?:home-workout|last-run|rest-[a-zA-Z0-9_-]{1,100})$/.test(location.hash) ? location.hash.slice(1) : null);
  if (!dest) return;
  pendingSurface = null;
  delete globalThis.__repliftInitialDestination;
  globalThis.__repliftOpenSurface(dest);
}

function exerciseTabs(active) {
  return `<nav class="mode-tabs" aria-label="運動の種類">${[["train", "筋トレ"], ["run", "ラン"]].map(([id, label]) =>
    `<a href="#${id}" ${id === active ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
}

function weekAnchor(day) {
  const weekday = new Date(`${day}T12:00:00`).getDay();
  return C.offset(day, -(weekday + 6) % 7);
}

function orderedWeek(program, firstDay) {
  return C.daysForWeek(program, firstDay, data.workouts, data.runs, planDraftSnapshot());
}

function dateDay(day) {
  return Number(day.slice(-2));
}

function weeklyPrescription(program, rows) {
  const regions = new Map();
  let sets = 0, meters = 0, seconds = 0, runs = 0;
  const lines = rows.filter(row => row.inCourse && row.slot).map(row => {
    let description;
    if (row.kind === "run") {
      const run = row.slot.run ?? {};
      meters += run.goalMeters || 0;
      seconds += run.goalSeconds || (run.intervalPlan?.rounds ?? 0) * (run.intervalPlan?.steps ?? []).reduce((n, step) => n + step.seconds, 0);
      runs++;
      description = describeCourseRun(run);
    } else {
      const snapshot = C.slotProgress(program,row.slot,data.workouts,data.runs,planDraftSnapshot());
      const items = snapshot.planned.length ? snapshot.planned :
        C.programSession(program,row.slot,{},data.workouts,new Date(row.day+"T12:00:00")).items;
      const names = new Set();
      for (const item of items) {
        const exercise = T.catalog[item.id];
        if (!exercise || exercise.mobility) continue;
        const key = C.regionNames[exercise.region] ?? exercise.group;
        names.add(key);
        const group = regions.get(key) ?? { count:0, days:[] };
        group.count += item.sets;
        sets += item.sets;
        if (!group.days.includes(row.day)) group.days.push(row.day);
        regions.set(key, group);
      }
      description = [...names].join("・") || "メニューを確認";
    }
    return `<button type="button" data-action="plan-day" data-day="${row.day}"><span>${displayDay(row.day)}　${dayTypes[row.kind]}</span>
      <small>${escape(description)}</small></button>`;
  });
  if (!lines.length) return "";
  const entries = [...regions].sort((a,b) => b[1].count - a[1].count);
  const max = entries[0]?.[1].count || 1;
  return `<details class="week-prescription"><summary>週の配分　${[sets && sets+"セット",runs && "ラン"+runs+"日"].filter(Boolean).join(" · ")}</summary>
    <p class="form-note">予定の本番セットを主な部位で集計。日付からメニューを開けます。</p>
    ${entries.map(([name, group]) => {
      const adjacent = group.days.some((day,i) => i && C.offset(group.days[i-1],1) === day);
      return `<div class="weekly-muscle"><span>${escape(name)}</span><progress aria-label="${escape(name)}" max="${max}" value="${group.count}"></progress>
        <strong>${group.count}セット</strong>${adjacent ? "<small>連日の予定あり</small>" : ""}</div>`;
    }).join("")}
    ${meters || seconds ? `<p>ランの目標合計　${[meters && number(meters/1000,3)+" km",seconds && R.formatTime(seconds)].filter(Boolean).join(" · ")}</p>` : ""}
    <div class="plan-transfer">${lines.join("")}</div></details>`;
}

function chooseCopyDay({day}) {
  const program = currentProgram();
  if (!program || !program.slots.some(slot => slot.day === day && !slot.skipped)) return;
  const today = T.localDate();
  const options = [];
  for (let start = today < program.startDay ? program.startDay : today; start <= C.programEnd(program); start = C.offset(start,7)) {
    for (const row of orderedWeek(program,start)) {
      if (row.day === day || !row.editable || row.locked) continue;
      options.push(`<button type="button" data-action="prepare-day-copy" data-day="${row.day}" data-origin="${day}">
        <span>${displayDay(row.day)}</span><small>${row.slot ? dayTypes[row.kind]+"を置き換え" : "予定なし"}</small></button>`);
    }
  }
  openDialog("コピー先を選ぶ",`<p>${displayDay(day)}の内容を編集画面で確認してから保存します。元の予定は残ります。</p>
    <div class="plan-transfer">${options.join("") || "<p>固定・記録済みの日を除くと、コピーできる日がありません。</p>"}</div>
    ${button("戻る","close",{kind:"ghost"})}`);
}

function weekPlanView() {
  const program = currentProgram();
  if (!program) return `${titleBlock("予定", "")}
    <section class="editorial-empty"><h2>運動する日を決める</h2><p>目的と器具から、筋トレやランを組めます。</p>
    ${button("プランを作る", "coach-setup", { kind: "primary", glyph: "add" })}</section>`;
  const today = T.localDate();
  const end = C.programEnd?.(program) ?? C.offset(program.startDay, (program.weeks ?? 4) * 7 - 1);
  const day = selectedPlanDay && selectedPlanDay >= program.startDay && selectedPlanDay <= end ? selectedPlanDay :
    today < program.startDay ? program.startDay : today > end ? end : today;
  const start = weekAnchor(day);
  const rows = orderedWeek(program, start);
  const row = rows.find(item => item.day === day);
  const todayInPlan = today >= program.startDay && today <= end;
  const prev = C.offset(start, -7);
  const next = C.offset(start, 7);
  const scheduled = rows.filter(entry => entry.slot && !entry.slot.skipped);
  const finished = scheduled.filter(entry => entry.status === "recorded").length;
  const moveWeek = (target) => target < program.startDay ? program.startDay : target > end ? end : target;
  return `${titleBlock("予定", `${program.weeks ?? 4}週間 · ${courseModes[program.mode ?? "strength"]}`)}
    <div class="week-toolbar">
      ${button("前の週", "plan-day", { kind: "ghost", extra: `data-day="${moveWeek(prev)}" ${start === weekAnchor(program.startDay) ? "disabled" : ""}` })}
      <div class="week-toolbar-center"><strong>${displayDay(start)}〜${displayDay(C.offset(start, 6))}</strong>
        ${todayInPlan && day !== today ? button("今日へ戻る", "plan-day", { kind: "ghost", extra: `data-day="${today}"` }) : ""}</div>
      ${button("次の週", "plan-day", { kind: "ghost", extra: `data-day="${moveWeek(next)}" ${start === weekAnchor(end) ? "disabled" : ""}` })}
    </div>
    <div class="schedule-strip" role="group" aria-label="表示する日">${rows.map((entry, index) => {
      const outside = entry.day < program.startDay || entry.day > end;
      const label = outside ? "" : dayTypes[entry.kind ?? (entry.slot ? "strength" : "rest")] ?? "休み";
      return `<button type="button" data-action="plan-day" data-day="${entry.day}" aria-pressed="${entry.day === day}"
        aria-label="${displayDay(entry.day)} ${label}${entry.locked ? " 固定" : ""}" ${outside ? "disabled" : ""}>
        <small>${weekDayLabels[index]}</small><strong>${dateDay(entry.day)}</strong><span>${label}${entry.locked ? "・固定" : ""}</span></button>`;
    }).join("")}</div>
    ${scheduled.length ? `<section class="week-completion" aria-label="週の予定の進捗">
      <span>今週の予定 <strong>${finished}／${scheduled.length}日完了</strong></span>
      <progress value="${finished}" max="${scheduled.length}" aria-label="今週に完了した運動日"></progress></section>` : ""}
    ${row ? planDayDetails(program, row, today) : ""}
    ${weeklyPrescription(program,rows)}
    ${courseFollowUp(program, today)}
    ${courseChangeHistory(program, today)}
    <div class="action-row page-end">${button("新しいプランを作る", "coach-setup", { kind: "ghost", glyph: "add" })}</div>`;
}

function planDayDetails(program, { day, slot, kind, locked, status, changes = [] }, today) {
  const title = dayTypes[kind ?? slot?.kind ?? (slot ? "strength" : "rest")] ?? "休み";
  const isRun = (kind ?? slot?.kind) === "run";
  const plan = slot && !isRun ? C.programSession(program, slot, {}, data.workouts, new Date(`${day}T12:00:00`)) : null;
  const editable = day >= today && !["recorded", "draft", "partial", "unknown"].includes(status);
  const isToday = day === today;
  const projected = slot ? C.slotProgress(program, slot, data.workouts, data.runs, planDraftSnapshot()) : null;
  const records = projected?.records ?? [];
  const stateLabel = programStates[status] ?? (isToday ? "今日" : "");
  const remaining = !isRun && projected?.planned.length ? projected.remaining : plan?.items;
  const canResume = isToday && !isRun && ["partial", "unknown"].includes(status);
  return `<section class="plan-day">
    <header class="section-head"><div><h2>${displayDay(day)} · ${title}</h2><p>${[locked ? "日付を固定" : "", stateLabel].filter(Boolean).join(" · ")}</p></div>
      ${editable ? button("編集する", "edit-plan-day", { extra: `data-day="${day}"`, glyph: "edit" }) : ""}</header>
    ${projected?.totalSets ? `<p class="form-note">本番 ${projected.completedSets} / ${projected.totalSets}セット</p>` : ""}
    ${remaining?.length ? `<p class="form-note">セット間の休憩 ${compactSeconds(projected?.rest ?? plan.rest)}</p><div class="exercise-list">${workoutList(remaining)}</div>` : ""}
    ${isRun ? `<p class="form-note">${describeCourseRun(slot?.run)}</p>` : ""}
    ${changes.length ? `<div class="plan-reasons" aria-label="変更理由">${adaptationRows(changes)}</div>` : ""}
    <div class="action-row page-end">
      ${slot ? button("別の日にコピー","copy-plan-day",{kind:"ghost",extra:`data-day="${day}"`}) : ""}
      ${isToday && slot && editable ? button(isRun ? "ランの準備" : "今日のメニューを開始", "start-plan", { kind: "primary", glyph: "play" }) : ""}
      ${canResume ? button(status === "unknown" ? "残りを確認" : "残りを再開", "start-plan", { kind: "primary", glyph: "play" }) : ""}
      ${records.length === 1 ? button("保存済みの記録", "record", { extra: `data-type="${isRun ? "run" : "workout"}" data-id="${escape(records[0].id)}"` }) :
        records.length ? button(`保存済みの記録（${records.length}件）`, "history-day", { extra: `data-day="${day}"` }) : ""}
      ${slot && status === "missed" && C.rescheduleOptions(program, data.workouts, data.runs, planDraftSnapshot(), today, slot.id) ?
        button("振り替え候補を見る", "course-reschedule", { extra: `data-id="${escape(slot.id)}"` }) : ""}
      ${editable && slot ? button("日付を変更", "move-course-run", { extra: `data-day="${day}"` }) : ""}
    </div>
  </section>`;
}

function courseChangeHistory(program, today) {
  const changes = program.autoChanges?.slice().reverse() ?? [];
  if (!changes.length) return "";
  return `<section class="home33-adjustments plan-day"><h2>プランの調整履歴</h2><ol>${changes.map(change => {
    const status = change.undone ? "取り消し済み" : change.kind === "weight" && !change.accepted ? "確認待ち" : "反映済み";
    const exercise = T.catalog[change.exerciseId];
    const label = exercise?.name ?? (change.kind === "run" ? "ラン" : "日付の振り替え");
    const suffix = change.kind === "weight" ? " kg" : change.kind === "target" && exercise ? unit(exercise) : "セット";
    const comparison = change.kind === "move" ? `${displayDay(change.before)} → ${displayDay(change.after)}` : change.kind === "run" ?
      `${describeCourseRun(change.before)} → ${describeCourseRun(change.after)}` : `${number(change.before)}${suffix} → ${number(change.after)}${suffix}`;
    const evidence = (change.evidence ?? []).flatMap(source => {
      const workout = data.workouts.find(entry => entry.id === source.id);
      const run = workout ? null : data.runs.find(entry => entry.id === source.id);
      const record = workout ?? run;
      if (!record || (record.revision ?? 0) !== source.revision) return [];
      return [button(`${escape(activityLabel(record))}の記録`, "record", { kind: "ghost", extra: `data-type="${workout ? "workout" : "run"}" data-id="${escape(record.id)}"` })];
    });
    const canUndo = courseChangeCanUndo(program, change, today);
    const key = escape(change.key);
    return `<li><article><div class="home33-adjustment-date"><time datetime="${change.at}">${displayDay(change.at)}</time><span>${status}</span></div>
      <h3>${escape(label)}</h3><strong>${escape(comparison)}</strong>
      ${change.reason ? `<p>${escape(change.reason)}</p>` : ""}
      <div class="action-row">${evidence.join("")}
        ${canUndo && status === "確認待ち" ? button("この重量にする", "confirm-course-weight", { kind: "primary", extra: `data-key="${key}" data-accept="true"` }) : ""}
        ${canUndo ? button(status === "確認待ち" ? "今回は見送る" : "この調整を取り消す", "undo-course-change", { kind: "ghost", extra: `data-key="${key}"` }) : ""}</div>
    </article></li>`;
  }).join("")}</ol></section>`;
}

function courseChangeCanUndo(program, change, today) {
  const slot = program.slots.find(entry => entry.id === change.slotId);
  if (!slot || slot.day < today || change.undone) return false;
  return C.undoWeek(program, [change], planDraftSnapshot(), data.workouts, data.runs) !== program;
}

async function undoCourseChange(key) {
  const program = currentProgram();
  const change = program?.autoChanges?.find(entry => entry.key === key);
  if (!change || !courseChangeCanUndo(program, change, T.localDate())) return;
  const updated = C.undoWeek(program, [change], planDraftSnapshot(), data.workouts, data.runs);
  if (await saveData({ ...data, program: updated })) {
    paint();
    notify("調整を取り消しました。");
  }
}

function courseFollowUp(program, today = T.localDate()) {
  if (today > C.programEnd(program)) {
    const scores = [C.goalProgress(program, data.workouts, data.runs), C.secondaryGoalProgress(program, data.workouts, data.runs)].filter(Boolean);
    const count = program.slots.filter(slot =>
      !slot.skipped && C.slotProgress(program, slot, data.workouts, data.runs).status === "complete").length;
    return `<section class="plan-day"><h2>プランの振り返り</h2><p>予定を完了した日 ${count}日</p>
      <dl class="report-facts">${scores.map(score => {
        const frequency = score.goal.kind === "frequency";
        return `<div><dt>${escape(goalLabel(score.goal))}</dt>
          <dd>${frequency ? "開始前7日" : "開始時"} ${goalQuantity(score.goal, score.courseBaseline?.value)} →
            ${frequency ? "終了までの7日" : "終了時"} ${goalQuantity(score.goal, score.courseFinal?.value)}</dd></div>`;
      }).join("")}</dl>
      ${button("実績を引き継いで次のプランへ", "coach-setup", { kind: "primary", glyph: "arrow" })}</section>`;
  }
  const reentry = courseReentry(program, today);
  const option = C.rescheduleOptions(program, data.workouts, data.runs, planDraftSnapshot(), today);
  if (!reentry && !option) return "";
  return `<section class="plan-day"><h2>${reentry ? "運動を再開" : "運動日を振り替える"}</h2>
    ${reentry ? `<p>14日以上空きました。${displayDay(reentry.day)}に${reentry.kind === "run" ? "5分のラン" : "最大2種目を各1セット"}から始めるのがおすすめです。</p>
      ${reentry.day === today ? button(reentry.kind === "run" ? "5分のランで再開" : "短縮版で再開", "course-reentry", { kind: "primary" }) :
        button("再開日の予定を見る", "open-planned-day", { kind: "primary", extra: `data-day="${reentry.day}"` })}` : ""}
    ${option ? button(`${displayDay(option.slot.day)}の振り替え候補`, "course-reschedule", { extra: `data-id="${escape(option.slot.id)}"` }) : ""}
  </section>`;
}

function courseReentry(program, today = T.localDate()) {
  if (activeDraft() || currentRun() || !C.reentryDue(program, data.workouts, data.runs, today)) return null;
  const slot = program.slots.filter(entry => entry.day >= today && !entry.skipped &&
    C.slotProgress(program, entry, data.workouts, data.runs).status === "open")
    .sort((left, right) => left.day.localeCompare(right.day))[0];
  if (slot) return { day: slot.day, kind: slot.kind ?? "strength", slot };
  const end = C.programEnd(program);
  let day = today;
  while (day <= end && program.restDays?.includes(day)) day = C.offset(day, 1);
  return day <= end ? { day, kind: program.mode === "run" ? "run" : "strength", slot: null } : null;
}

function showCourseReschedule(id) {
  const program = currentProgram();
  const options = C.rescheduleOptions(program, data.workouts, data.runs, planDraftSnapshot(), T.localDate(), id);
  if (!options) return notify("今の予定に合う振り替え先がありません。");
  const scheduled = program.slots.filter(slot => !slot.skipped && slot.id !== id).sort((left, right) => left.day.localeCompare(right.day));
  const describe = slot => slot ? `${displayDay(slot.day)} ${dayTypes[slot.kind ?? "strength"]}` : "予定なし";
  const choices = options.days.map((day, index) => {
    const previous = scheduled.findLast(slot => slot.day < day);
    const next = scheduled.find(slot => slot.day > day);
    return `<label class="check-line"><input type="radio" name="day" value="${day}" ${index === 0 ? "checked" : ""}>
      <span><strong>${displayDay(day)}</strong><br>前 ${describe(previous)} ／ 次 ${describe(next)}</span></label>`;
  }).join("");
  openDialog("運動日を振り替える", `<form data-form="course-reschedule" data-id="${escape(id)}">
    <p>${displayDay(options.slot.day)}の${dayTypes[options.slot.kind ?? "strength"]}を移す日を選べます。</p>
    <fieldset><legend>振り替え先</legend>${choices}</fieldset>
    <div class="dialog-actions"><button type="submit" class="button primary">この日に振り替える</button>${button("キャンセル", "close")}</div>
  </form>`);
}

async function saveCourseReschedule(form) {
  const today = T.localDate();
  const program = currentProgram();
  const id = form.dataset.id;
  const day = new FormData(form).get("day");
  const draft = planDraftSnapshot();
  const options = C.rescheduleOptions(program, data.workouts, data.runs, draft, today, id);
  if (!options?.days.includes(day)) return showCourseReschedule(id);
  const moved = C.alterSlot(program, id, data.workouts, draft, today, day, data.runs);
  if (!moved) return;
  const next = { ...moved, slots: moved.slots.map(slot => slot.id === id ? { ...slot, locked: true } : slot) };
  if (!await saveData({ ...data, program: next })) return;
  selectedPlanDay = day;
  closeDialog();
  go("plans");
  paint();
  notify("予定を振り替えました。");
}

function describeCourseRun(plan) {
  if (!plan) return "ラン";
  return [plan.goalMeters ? `${number(plan.goalMeters / 1000, 3)} km` : "",
    plan.goalSeconds ? R.formatTime(plan.goalSeconds) : "", plan.goalPaceSeconds ? `${R.formatTime(plan.goalPaceSeconds)}/km` : "",
    plan.intervalPlan?.rounds ? `${plan.intervalPlan.rounds}周・${plan.intervalPlan.steps.length}区間` : ""].filter(Boolean).join(" · ") || "距離・時間を計測";
}

function planItemInput(item, available) {
  const exercises = [...available];
  if (!exercises.some(exercise => exercise.id === item.id) && T.catalog[item.id]) exercises.unshift(T.catalog[item.id]);
  const current = T.catalog[item.id];
  return `<fieldset class="plan-item-editor" data-plan-item>
    ${select("exercise", "種目", Object.fromEntries(exercises.map(exercise => [exercise.id, escape(exercise.name)])), item.id)}
    <div class="plan-item-fields">
      <label class="field"><span>セット数</span><input name="sets" type="number" min="1" max="${C.MAX_SETS}" value="${escape(item.sets)}" required></label>
      <label class="field"><span data-plan-target-label>${current.unit === "sec" ? "目標秒数" : "目標回数"}</span><input name="target" type="number" min="1" max="${C.MAX_TARGET}" value="${escape(item.target)}" required></label>
      <label class="field" data-plan-weight ${current.load ? "" : "hidden"}><span>重量 kg</span><input name="weight" type="number" min="0" max="500" step="0.1" value="${escape(item.weight ?? 0)}" ${current.load ? "required" : ""}></label>
    </div>
    <div class="action-row">${button("上へ", "move-course-exercise", { kind: "ghost", extra: 'data-direction="-1" aria-label="種目を上へ"' })}
      ${button("下へ", "move-course-exercise", { kind: "ghost", extra: 'data-direction="1" aria-label="種目を下へ"' })}
      ${button("図鑑から入れ替え", "pick-course-exercise", { kind: "ghost", extra: 'data-purpose="replace"' })}
      ${button("外す", "remove-course-exercise", { kind: "ghost" })}</div>
  </fieldset>`;
}

function editPlanDay(day, origin = null) {
  const program = currentProgram();
  const row = program && orderedWeek(program, weekAnchor(day)).find(value => value.day === day);
  if (!row || day < T.localDate() || ["recorded", "draft", "partial", "unknown"].includes(row.status)) return;
  const source = origin ? orderedWeek(program,weekAnchor(origin)).find(value => value.day === origin) : row;
  if (origin && (!source?.slot || row.locked || !row.editable || day === origin)) return;
  const { slot,kind } = source;
  const base = slot && kind === "strength" ? C.programSession(program, slot, {}, data.workouts, new Date(`${source.day}T12:00:00`)) : todayPlan();
  if (origin) closeDialog();
  const run = slot?.run;
  const steps = run?.intervalPlan?.steps ?? [];
  const values = { kind, locked: Boolean(row.locked), items: (base.items ?? []).map(item => ({ id: item.id, sets: String(item.sets),
    target: String(item.target), weight: String(item.weight ?? 0) })), rest: String(base.rest ?? 60), mode: run?.mode ?? "",
    km: run?.goalMeters ? String(run.goalMeters / 1000) : "", minutes: run?.goalSeconds ? String(run.goalSeconds / 60) : "",
    pace: run?.goalPaceSeconds ? R.formatTime(run.goalPaceSeconds) : "", rounds: String(run?.intervalPlan?.rounds ?? 1),
    steps: steps.map(step => ({ type: step.type, seconds: String(step.seconds) })) };
  planDayEditor = { day, returnTo: view === "today" ? "today" : "plans", values, origin, initial: origin ? null : JSON.stringify(values) };
  go("plan-day-edit");
}

function planDayEditorView() {
  if (!planDayEditor) return weekPlanView();
  const { day, values } = planDayEditor;
  const available = C.availableExercises(currentProgram() ?? coachProfile());
  return `<div class="work-screen-head">${button("戻る", "plan-editor-back", { kind: "ghost" })}</div>
    ${titleBlock(`${displayDay(day)}の予定を編集`, planDayEditor.origin ? displayDay(planDayEditor.origin)+"からコピー · 保存するとこの日の予定を置き換えます" : "")}
    <form class="home33-day-form" data-form="plan-day-editor" data-day="${day}" novalidate>
    <div class="home33-type-row">${select("kind", "運動", dayTypes, values.kind)}
    <label class="check-line"><input type="checkbox" name="locked" ${values.locked ? "checked" : ""}>この日を固定する</label></div>
    <div data-for-kind="strength" ${values.kind === "strength" ? "" : "hidden"}>
      <h2>種目とセット</h2>
      <div id="course-items">${values.items.map(item => planItemInput(item, available)).join("")}</div>
      ${button("種目を追加", "pick-course-exercise", { glyph: "add" })}
      <label class="field"><span>休憩秒数</span><input name="rest" type="number" min="0" max="300" value="${escape(values.rest)}"></label>
    </div>
    <div data-for-kind="run" ${values.kind === "run" ? "" : "hidden"}>
      <h2>ランの条件</h2>
      <div class="form-grid">
        ${select("run-mode", "ランの計測モード", { "": "計測時に選ぶ", ...runModeLabels }, values.mode)}
        <label class="field"><span>距離目標 km</span><input name="km" type="number" min="0.1" step="0.001" value="${escape(values.km)}"></label>
        <label class="field"><span>時間目標 分</span><input name="minutes" type="number" min="1" step="any" value="${escape(values.minutes)}"></label>
        <label class="field"><span>目標ペース 分:秒/km</span><input name="pace" inputmode="text" placeholder="例 6:30" value="${escape(values.pace)}"></label>
      </div>
      <div id="course-intervals">${values.steps.map((step, index) => planIntervalInput(step, index, values.steps.length)).join("")}</div>
      ${button("区間を追加", "add-course-interval", { glyph: "add" })}
      <label class="field"><span>繰り返す周数</span><input name="rounds" type="number" min="1" value="${escape(values.rounds)}"></label>
    </div>
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="home33-editor-actions"><button type="submit" class="button primary">予定を保存</button></div>
  </form>`;
}

function planIntervalInput(step, index, count) {
  return `<div class="course-interval" data-plan-interval aria-label="区間 ${index + 1}">
    ${select("type", "区間", { run: "走る", walk: "歩く" }, step.type)}
    <label class="field"><span>秒数</span><input name="seconds" type="number" min="5" value="${escape(step.seconds)}"></label>
    <div class="home33-interval-actions">
      ${button("上へ", "move-course-interval", { kind: "ghost", extra: `data-direction="-1" ${index === 0 ? "disabled" : ""} aria-label="区間を上へ"` })}
      ${button("下へ", "move-course-interval", { kind: "ghost", extra: `data-direction="1" ${index === count - 1 ? "disabled" : ""} aria-label="区間を下へ"` })}
      ${button("外す", "remove-course-interval", { kind: "ghost" })}</div></div>`;
}

function readPlanDayEditor(form) {
  const fields = new FormData(form);
  return { kind: fields.get("kind"), locked: fields.has("locked"), items: [...form.querySelectorAll("[data-plan-item]")].map(row => ({
    id: row.querySelector('[name="exercise"]').value, sets: row.querySelector('[name="sets"]').value,
    target: row.querySelector('[name="target"]').value, weight: row.querySelector('[name="weight"]').value,
  })), rest: fields.get("rest"), mode: fields.get("run-mode"), km: fields.get("km"), minutes: fields.get("minutes"),
  pace: fields.get("pace"), rounds: fields.get("rounds"), steps: [...form.querySelectorAll("[data-plan-interval]")].map(row => ({
    type: row.querySelector("select").value, seconds: row.querySelector("input").value,
  })) };
}

function rememberPlanDayEditor(form) {
  if (planDayEditor && form?.dataset.form === "plan-day-editor" && form.dataset.day === planDayEditor.day) {
    planDayEditor.values = readPlanDayEditor(form);
  }
}

function handlePlanDayBack() {
  if (view !== "plan-day-edit") return false;
  rememberPlanDayEditor(root.querySelector('[data-form="plan-day-editor"]'));
  const draft = planDayEditor;
  const leave = () => {
    planDayEditor = null;
    closeDialog();
    go(draft?.returnTo ?? "plans");
  };
  if (!draft || draft.initial === JSON.stringify(draft.values)) leave();
  else openDialog("予定の変更を破棄しますか？", `<div class="dialog-actions">${button("編集を続ける", "close", { kind: "primary" })}
    ${button("変更を破棄", "confirm", { kind: "ghost" })}</div>`, leave);
  return true;
}

function readDayRun(form) {
  const value = new FormData(form);
  const fields = ["km", "minutes", "rounds"].map(name => form.elements[name]);
  if (fields.some(field => !field.validity.valid)) return null;
  const pace = String(value.get("pace") ?? "").trim();
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(pace);
  if (pace && !match) return null;
  const steps = [...form.querySelectorAll("[data-plan-interval]")].map(row => ({
    type: row.querySelector("select").value, seconds: Number(row.querySelector("input").value),
  }));
  const raw = { mode: value.get("run-mode"), goalMeters: Math.round(Number(value.get("km")) * 1000) || null,
    goalSeconds: Math.round(Number(value.get("minutes")) * 60) || null,
    goalPaceSeconds: match ? Number(match[1]) * 60 + Number(match[2]) : null,
    intervalPlan: steps.length ? { steps, rounds: Number(value.get("rounds")) } : null };
  return C.readRunPlan(raw);
}

async function saveDayPlan(form) {
  const fields = new FormData(form);
  const kind = fields.get("kind");
  const items = [...form.querySelectorAll("[data-plan-item]")].map(row => ({
    id: row.querySelector('[name="exercise"]').value,
    sets: Number(row.querySelector('[name="sets"]').value),
    target: Number(row.querySelector('[name="target"]').value),
    weight: Number(row.querySelector('[name="weight"]').value),
  }));
  const run = kind === "run" ? readDayRun(form) : null;
  if (kind === "run" && !run) return showFieldError(form, "form", "距離・時間・ペース・区間の入力を確認してください。");
  if (kind === "strength" && (!items.length || [...form.querySelectorAll("[data-for-kind='strength'] input")].some(field => !field.validity.valid))) {
    return showFieldError(form, "form", "種目とセット数・目標を確認してください。");
  }
  const patch = { kind, locked: fields.has("locked"), ...(kind === "strength" ? { items, rest: Number(fields.get("rest")) } : {}),
    ...(run ? { run } : {}) };
  return persistCourseDay(form.dataset.day, patch, form);
}

async function persistCourseDay(day, patch, form) {
  const program = C.editDay(currentProgram(), day, patch, { workouts: data.workouts, runs: data.runs, draft: planDraftSnapshot(), today: T.localDate() });
  if (!program) return showFieldError(form, "form", "この日の予定を変更できません。日付や固定状態を確認してください。");
  if (!await saveData({ ...data, program })) return;
  selectedPlanDay = patch.nextDay ?? day;
  closeDialog();
  if (view === "plan-day-edit") {
    planDayEditor = null;
    go("plans");
  } else paint();
  notify("予定を保存しました。");
}

function moveCourseRun(day) {
  const program = currentProgram();
  if (!program) return;
  const slot = program.slots.find(entry => entry.day === day && !entry.skipped);
  if (!slot) return;
  const start = T.localDate() < program.startDay ? program.startDay : T.localDate();
  const end = C.programEnd(program);
  const occupied = new Set(program.slots.filter(slot => !slot.skipped).map(slot => slot.day));
  const available = [];
  for (let date = start; date <= end; date = C.offset(date, 1)) {
    const row = orderedWeek(program, weekAnchor(date)).find(value => value.day === date);
    if (date !== day && !occupied.has(date) && !row?.locked) available.push(date);
  }
  if (!available.length) return notify("振り替えられる空き日がありません。");
  const kind = slot.kind ?? "strength";
  const items = kind === "strength" ? C.programSession(program, slot, {}, data.workouts, new Date(`${day}T12:00:00`)).items : [];
  openDialog("予定を振り替える", `<form data-form="course-run-move" data-day="${day}">
    <div class="home33-move-summary" data-move-preview data-before="${day}">${moveCoursePreview(day, available[0])}</div>
    <p>${dayTypes[kind]} · ${kind === "run" ? describeCourseRun(slot.run) : items.map(item => escape(T.catalog[item.id].name)).join("・")}</p>
    ${select("date", "移動先", Object.fromEntries(available.map(date => [date, displayDay(date)])), available[0])}
    <p class="field-error" role="alert" data-field-error="form" hidden></p><div class="dialog-actions">
    <button type="submit" class="button primary">この日に振り替える</button></div></form>`);
}

function moveCoursePreview(before, after) {
  return `<time datetime="${before}">${displayDay(before)}</time><span aria-label="から">→</span><time datetime="${after}">${displayDay(after)}</time>`;
}

function updateCourseIntervalOrder(container) {
  [...container.children].forEach((row, index, rows) => {
    row.setAttribute("aria-label", `区間 ${index + 1}`);
    row.querySelector('[data-direction="-1"]').disabled = index === 0;
    row.querySelector('[data-direction="1"]').disabled = index === rows.length - 1;
  });
  rememberPlanDayEditor(container.closest("form"));
}

function updatePlanExercise(row, exercise) {
  row.querySelector('[name="exercise"]').value = exercise.id;
  row.querySelector("[data-plan-target-label]").textContent = exercise.unit === "sec" ? "目標秒数" : "目標回数";
  row.querySelector('[name="target"]').value = exercise.base;
  const weight = row.querySelector('[name="weight"]');
  weight.value = "0";
  weight.required = exercise.load === true;
  row.querySelector("[data-plan-weight]").hidden = !exercise.load;
}

const mobilitySearchTerms = {
  marchInPlace: "足ぶみ その場足踏み", shoulderRoll: "肩甲骨 肩まわり",
  standingChestStretch: "胸郭 肋骨 胸をひらく 胸まわり", standingSideReach: "胸郭 肋骨 わき腹 横腹",
  crossBodyShoulderStretch: "肩の後ろ", standingCalfStretch: "足首 アキレス腱", supineKneeStretch: "お尻 腰 膝抱え",
};

function matchesLibraryQuery(exercise, input) {
  const terms = input.trim().toLocaleLowerCase("ja").split(/\s+/u);
  const text = [exercise.name, exercise.group, C.regionNames[C.exerciseRegion(exercise.id)], C.equipmentLabel(exercise.id),
    exercise.mobility ? "準備運動 ウォームアップ" : "", mobilitySearchTerms[exercise.id]].join(" ").toLocaleLowerCase("ja");
  return terms.every(term => text.includes(term));
}

function planExerciseOptions(query) {
  const available = C.availableExercises(currentProgram() ?? coachProfile()).filter(exercise => matchesLibraryQuery(exercise, query));
  return available.length ? available.map(exercise => `<div class="library-row">${button(`<strong>${escape(exercise.name)}</strong>
    <small>${escape(exercise.group)} · ${escape(C.equipmentLabel(exercise.id))}</small>`, "course-exercise-detail", {
    kind: "ghost", extra: `data-id="${escape(exercise.id)}"`,
  })}</div>`).join("") : '<p class="form-note">今の条件で該当する種目がありません。</p>';
}

function showPlanExercisePicker(purpose, control) {
  const form = root.querySelector('[data-form="plan-day-editor"]');
  if (!form) return;
  if (control) {
    const row = control.closest("[data-plan-item]");
    if (purpose === "replace" && !row || purpose !== "replace" && form.querySelectorAll("[data-plan-item]").length >= C.MAX_ITEMS) return;
    planExercisePicker = { day: form.dataset.day, row, purpose: purpose === "replace" ? "replace" : "add", query: "" };
  }
  if (!planExercisePicker) return;
  const { query } = planExercisePicker;
  openDialog(planExercisePicker.purpose === "replace" ? "入れ替える種目を選ぶ" : "追加する種目を選ぶ", `
    <label class="field"><span>種目・部位を検索</span><input id="plan-library-search" type="search" value="${escape(query)}" placeholder="例 スクワット"></label>
    <div id="plan-library-items" class="editorial-list">${planExerciseOptions(query)}</div>`);
}

function updatePlanExerciseSearch(query) {
  if (!planExercisePicker) return;
  planExercisePicker.query = query;
  $("#plan-library-items").innerHTML = planExerciseOptions(query);
}

function planExerciseDetail(id) {
  const exercise = C.availableExercises(currentProgram() ?? coachProfile()).find(entry => entry.id === id);
  if (!exercise || !planExercisePicker) return;
  const replace = planExercisePicker.purpose === "replace";
  openDialog(escape(exercise.name), `<p class="form-note">${escape(exercise.group)} · ${escape(C.equipmentLabel(exercise.id))}</p>
    ${T.movementDiagram?.(id) ?? ""}<p>${escape(exercise.description)}</p>
    <p>目安 ${exercise.base}${unit(exercise)} × ${replace ? Number(planExercisePicker.row?.querySelector('[name="sets"]')?.value || 1) : 2}</p>
    <div class="dialog-actions">${button(replace ? "この種目と入れ替える" : "この予定に追加", "confirm-course-exercise", {
      kind: "primary", extra: `data-id="${escape(id)}"`,
    })}${button("一覧に戻る", "return-course-exercise", { kind: "ghost" })}</div>`);
}

function confirmPlanExercise(id) {
  const container = $("#course-items");
  const form = container?.closest("form");
  const picker = planExercisePicker;
  if (!form || !picker || form.dataset.day !== picker.day) return;
  const available = C.availableExercises(currentProgram() ?? coachProfile());
  const exercise = available.find(entry => entry.id === id);
  if (!exercise) return;
  let row = picker.row;
  if (picker.purpose === "replace") {
    if (!row?.isConnected) return;
    updatePlanExercise(row, exercise);
  } else {
    if (container.children.length >= C.MAX_ITEMS) return;
    container.insertAdjacentHTML("beforeend", planItemInput({ id, sets: 2, target: exercise.base, weight: 0 }, available));
    row = container.lastElementChild;
  }
  planExercisePicker = null;
  rememberPlanDayEditor(form);
  closeDialog();
  requestAnimationFrame(() => row.querySelector('[name="exercise"]').focus());
}

function selectedPlace() {
  return data.places.find(place => place.id === todayOptions().placeId) ?? null;
}

function placeManager() {
  openDialog("運動する場所", `<div class="editorial-list">${data.places.map(place =>
    `<div class="record-row"><span class="record-content"><strong>${escape(place.name)}</strong><small>${place.devices.map(id => C.deviceNames[id]).join("・") || "器具なし"}</small></span>
    ${button("編集", "edit-place", { extra: `data-id="${escape(place.id)}"` })}</div>`).join("")}</div>
    <div class="action-row">${button("場所を登録する", "edit-place", { kind: "primary", glyph: "add" })}</div>`);
}

function editPlace(id) {
  const place = data.places.find(item => item.id === id);
  const weights = Object.entries(place?.weights ?? {}).map(([device, values]) => `${C.deviceNames[device]} ${values.join(", ")}`).join("\n");
  openDialog(place ? "場所を編集" : "場所を登録", `<form class="setup-form" data-form="place-editor" data-id="${escape(id ?? "")}">
    <label class="field"><span>場所の名前</span><input name="name" required maxlength="40" value="${escape(place?.name ?? "")}" placeholder="自宅、ジムなど"></label>
    ${choiceField("device", "使える器具", C.deviceNames, place?.devices ?? [])}
    <label class="field"><span>使える重量（任意）</span><textarea name="weights" rows="3" placeholder="器具名ごとに1行 例 ダンベル 5, 7.5, 10">${escape(weights)}</textarea></label>
    <p class="field-error" data-field-error="form" role="alert" hidden></p><div class="dialog-actions">
    <button type="submit" class="button primary">場所を保存</button>${place ? button("場所を削除する", "delete-place", { extra: `data-id="${escape(place.id)}"` }) : ""}</div>
  </form>`);
}

async function savePlace(form) {
  const fields = new FormData(form);
  const devices = fields.getAll("device");
  const weights = {};
  for (const line of String(fields.get("weights")).split(/\r?\n/).map(row => row.trim()).filter(Boolean)) {
    const at = line.search(/\s/);
    const device = devices.find(key => C.deviceNames[key] === line.slice(0, at) || key === line.slice(0, at));
    const values = at > 0 ? line.slice(at).trim().split(/[、,\s]+/).map(Number) : [];
    if (!device || !values.length || values.some(value => !Number.isFinite(value) || value <= 0 || value > 500)) {
      return showFieldError(form, "form", "選んだ器具の名前と重量を入力してください。例 ダンベル 5, 7.5, 10");
    }
    weights[device] = [...(weights[device] ?? []), ...values];
  }
  const id = form.dataset.id || newId();
  const candidates = [...data.places.filter(place => place.id !== id), { id, name: String(fields.get("name")).trim(), devices, weights }];
  const places = C.readPlaces?.(candidates);
  if (!places?.some(place => place.id === id)) return showFieldError(form, "form", "場所の名前と器具を確認してください。");
  if (await saveData({ ...data, places })) { paint(); placeManager(); }
}

async function removePlace(id) {
  const places = data.places.filter(place => place.id !== id);
  if (await saveData({ ...data, places })) { paint(); placeManager(); }
}

function chooseTodayPlace() {
  if (!data.places.length) return placeManager();
  const original = displayedPlan();
  openDialog("今日の場所を変える", `<form data-form="use-place">
    ${select("place", "場所", { "": "いつもの器具", ...Object.fromEntries(data.places.map(place => [place.id, escape(place.name)])) }, todayOptions().placeId ?? "")}
    <div id="place-alternatives">${placePreview(original, selectedPlace())}</div>
    <div class="dialog-actions"><button type="submit" class="button primary">今日だけ適用</button>${button("場所を管理", "manage-places")}</div>
  </form>`);
}

function placeExerciseDose(item) {
  const exercise = T.catalog[item.id];
  return `${item.target}${unit(exercise)} × ${item.sets}セット${exercise.load ? ` · ${number(item.weight ?? 0)} kg` : ""}`;
}

function placePreview(original, place) {
  const options = { placeId: place?.id ?? null, menuItems: null };
  const updated = displayedPlan(options);
  const unmatched = [...updated.items];
  const originalIds = new Set(original.items.map(item => item.id));
  const changes = original.items.flatMap(item => {
    let index = unmatched.findIndex(value => value.id === item.id || value.replacementFor === item.id ||
      item.plannedItemId && value.plannedItemId === item.plannedItemId);
    if (index < 0) {
      const matching = unmatched.filter(value => !originalIds.has(value.id) && T.catalog[value.id].unit === T.catalog[item.id].unit &&
        C.exerciseRegion(value.id) === C.exerciseRegion(item.id));
      if (matching.length === 1) index = unmatched.indexOf(matching[0]);
    }
    const replacement = index < 0 ? null : unmatched.splice(index, 1)[0];
    const before = `${T.catalog[item.id].name} ${placeExerciseDose(item)}`;
    const after = replacement ? `${T.catalog[replacement.id].name} ${placeExerciseDose(replacement)}` : "この場所ではできません";
    return before === after ? [] : [`${before} → ${after}`];
  });
  changes.push(...unmatched.map(item => `追加 ${T.catalog[item.id].name} ${placeExerciseDose(item)}`));
  return `${goalAvailabilityNote(currentProgram(), resolvedTodayOptions(options))}
    ${changes.length ? `<div class="home33-condition-preview"><h3>この場所で変わる内容</h3><ul class="place-changes">${changes.map(label => `<li>${escape(label)}</li>`).join("")}</ul></div>` : ""}
    <div class="exercise-list">${updated.items.length ? workoutList(updated.items) : '<p class="form-note">この場所でできる種目を確認してください。</p>'}</div>`;
}

function exerciseLibraryView() {
  const filter = libraryFilter;
  return `${titleBlock("種目図鑑", "", button("自作種目を追加", "custom-exercise", { glyph: "add" }))}
    <div class="library-filters">
      <label class="field"><span>種目・部位を検索</span><input id="library-search" type="search" value="${escape(libraryQuery)}" placeholder="例 スクワット、肋骨"></label>
      <div class="action-row">
        ${button("ストレッチ・準備運動", "library-toggle", { extra: `data-filter="mobility" aria-pressed="${filter.mobility}"` })}
        ${button("今の器具でできる", "library-toggle", { extra: `data-filter="available" aria-pressed="${filter.available}"` })}
        ${button("お気に入り", "library-toggle", { extra: `data-filter="favorite" aria-pressed="${filter.favorite}"` })}
      </div>
      <details class="home33-library-details"><summary>部位・器具・難易度で絞る</summary><div class="form-grid">
        ${select("library-region", "部位", { "": "すべて", ...C.regionNames }, filter.region)}
        ${select("library-device", "器具", { "": "すべて", body: "器具なし", ...C.deviceNames }, filter.device)}
        ${select("library-level", "難易度", { "": "すべて", ...levelNames }, filter.level)}
      </div></details>
      <div id="library-selection" class="home33-library-selection">${librarySelectionMarkup()}</div>
    </div>
    <div id="library-items" class="editorial-list">${catalogRows()}</div>`;
}

function catalogRows() {
  const available = new Set(C.availableExercises(currentProgram() ?? coachProfile(), { ...resolvedTodayOptions(), regions: [], regionMode: "prefer" }).map(ex => ex.id));
  const filter = libraryFilter;
  const filtered = Object.values(T.catalog).filter(ex => {
    const region = C.exerciseRegion?.(ex.id) ?? ex.region;
    const devices = ex.devices ?? (ex.equipment === "dumbbell" ? ["dumbbell"] : []);
    return (!filter.mobility || ex.mobility) && matchesLibraryQuery(ex, libraryQuery) && (!filter.region || filter.region === region) &&
      (!filter.device || (filter.device === "body" ? !devices.length : devices.includes(filter.device))) &&
      (!filter.level || ex.difficulty === filter.level) && (!filter.available || available.has(ex.id) || (ex.mobility && !devices.length)) &&
      (!filter.favorite || data.favorites.includes(ex.id));
  });
  return filtered.length ? filtered.map(ex => `<div class="library-row">
    ${button(`<strong>${escape(ex.name)}</strong><small>${escape(ex.group)} · ${escape(C.equipmentLabel(ex.id))}${ex.mobility ? ` · ${ex.base}秒` : ""}</small>`,
      "detail", { kind: "ghost", extra: `data-id="${escape(ex.id)}"` })}
    ${button(data.favorites.includes(ex.id) ? "★" : "☆", "favorite-exercise", { kind: "ghost",
      extra: `data-id="${escape(ex.id)}" aria-label="${escape(ex.name)}のお気に入り" aria-pressed="${data.favorites.includes(ex.id)}"` })}
  </div>`).join("") : '<p class="form-note">該当する種目がありません。</p>';
}

function librarySelectionMarkup() {
  const labels = [libraryFilter.region && C.regionNames[libraryFilter.region],
    libraryFilter.device && (libraryFilter.device === "body" ? "器具なし" : C.deviceNames[libraryFilter.device]),
    libraryFilter.level && levelNames[libraryFilter.level]].filter(Boolean);
  return labels.length ? `<span>${labels.map(escape).join(" · ")}</span>${button("絞り込みを解除", "library-clear", { kind: "ghost" })}` : "";
}

function refreshLibrary() {
  $("#library-items").innerHTML = catalogRows();
  $("#library-selection").innerHTML = librarySelectionMarkup();
}

function customExercise() {
  openDialog("自作種目を追加", `<form class="setup-form" data-form="custom-exercise">
    <label class="field"><span>種目名</span><input name="name" type="text" required maxlength="60"></label>
    ${select("region", "部位", C.regionNames, "core")}${select("unit", "記録単位", { reps: "回数", sec: "秒数" }, "reps")}
    ${choiceField("device", "使う器具", C.deviceNames, [])}
    <label class="check-line"><input name="load" type="checkbox">重量を記録する</label>
    <label class="check-line"><input name="unilateral" type="checkbox">左右別に回数を記録する</label>
    <label class="field"><span>メモ（任意）</span><textarea name="cue" maxlength="200" rows="2"></textarea></label>
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="dialog-actions"><button type="submit" class="button primary">種目を登録</button></div>
  </form>`);
}

async function saveCustomExercise(form) {
  const values = new FormData(form);
  const cue = String(values.get("cue") ?? "").trim();
  const id = `custom:${newId()}`;
  const customExercises = T.readCustomExercises?.([...data.customExercises, {
    id, name: String(values.get("name") ?? "").trim(), region: values.get("region"), devices: values.getAll("device"),
    unit: values.get("unit"), load: values.has("load"), unilateral: values.get("unit") === "reps" && values.has("unilateral"),
    ...(cue ? { cues: [cue] } : {}),
  }]);
  if (!customExercises?.some(ex => ex.id === id)) return showFieldError(form, "form", "種目名と記録条件を確認してください。");
  if (!await saveData({ ...data, customExercises })) return;
  T.setCustomExercises(customExercises);
  closeDialog();
  paint();
  notify("種目を登録しました。");
}

function goalEditorFields(goal, input = {}, profile = currentProgram() ?? coachProfile(), prefix = "") {
  const kind = input[prefix + "target-kind"] ?? goal?.kind ?? "";
  const list = exercisesForGoal(kind, profile);
  const exercise = input[prefix + "target-exercise"] ?? goal?.exerciseId ?? list[0]?.id ?? "";
  const exercises = Object.fromEntries(list.map(ex => [ex.id, escape(ex.name)]));
  if (exercise && !Object.hasOwn(exercises, exercise) && T.catalog[exercise]) exercises[exercise] = `条件外 · ${escape(T.catalog[exercise].name)}`;
  const value = goal?.kind === "distance" ? goal.value / 1000 : goal?.value;
  const kinds = goalKinds(profile, kind);
  return `<div class="form-grid" data-goal-fields data-prefix="${prefix}">
    ${select(prefix + "target-kind", "目標の種類", kinds, kind)}
    <div data-goal-field="exercise" ${usesGoalExercise(kind) ? "" : "hidden"}>${select(prefix + "target-exercise", "目標の種目", list.length || exercise ? exercises : { "": "この条件に合う種目なし" }, exercise)}</div>
    <div data-goal-field="value" ${kind ? "" : "hidden"}><label class="field"><span data-goal-value-label>${goalValueLabel(kind)}</span><input name="${prefix}target-value" type="number" min="0.1" step="any" value="${escape(input[prefix + "target-value"] ?? value ?? "")}"></label></div>
    <div data-goal-field="weight" ${kind === "reps" && T.catalog[exercise]?.load ? "" : "hidden"}><label class="field"><span>回数を比べる重量 kg（任意）</span><input name="${prefix}target-weight" type="number" min="0" max="500" step="0.1" value="${escape(input[prefix + "target-weight"] ?? goal?.weight ?? "")}"></label></div>
  </div><p class="field-error" data-field-error="${prefix}goal" role="alert" hidden></p>`;
}

const usesGoalExercise = kind => ["reps", "seconds", "weight"].includes(kind);
const goalValueLabel = kind => ({ reps: "目標回数", seconds: "目標時間（秒）", weight: "目標重量（kg）",
  distance: "目標距離（km）", frequency: "週に運動する日数" })[kind] ?? "目標値";
const exercisesForGoal = (kind, profile) => C.availableExercises(profile).filter(exercise =>
  kind === "seconds" ? exercise.unit === "sec" : kind === "reps" ? exercise.unit === "reps" : kind !== "weight" || exercise.load);

function goalKinds(profile, selected = "") {
  return Object.fromEntries(Object.entries(goalTypes).filter(([kind]) => kind === selected || kind === "" || kind === "frequency" ||
    (kind === "distance" ? profile.mode !== "strength" : profile.mode !== "run" && exercisesForGoal(kind, profile).length)));
}

function goalFormProfile(form) {
  if (form.dataset.form !== "coach-setup") return currentProgram() ?? coachProfile();
  const fields = new FormData(form);
  return { ...coachProfile(), mode: fields.get("mode"), regionMode: fields.get("regionMode"),
    regions: fields.getAll("region"), devices: fields.getAll("device") };
}

function updateGoalFields(editor, change, profile = goalFormProfile(change.form)) {
  const prefix = editor.dataset.prefix ?? "";
  const field = suffix => editor.querySelector(`[name="${prefix}target-${suffix}"]`);
  const kindField = field("kind");
  const kind = kindField.value;
  const exercise = field("exercise");
  const kindChanged = change.name === prefix + "target-kind";
  if (kindChanged || ["mode", "regionMode", "region", "device"].includes(change.name)) {
    kindField.replaceChildren(...Object.entries(goalKinds(profile, kind)).map(([value, label]) => new Option(label, value, false, value === kind)));
    const selected = exercise.value;
    const choices = exercisesForGoal(kind, profile).map(ex => new Option(ex.name, ex.id, false, ex.id === selected));
    if (!kindChanged && selected && !choices.some(option => option.value === selected) && T.catalog[selected]) {
      choices.push(new Option(`条件外 · ${T.catalog[selected].name}`, selected, false, true));
    }
    exercise.replaceChildren(...(choices.length ? choices : [new Option("この条件に合う種目なし", "")]));
    if (kindChanged) {
      field("value").value = "";
      field("weight").value = "";
    }
  }
  editor.querySelector('[data-goal-field="exercise"]').hidden = !usesGoalExercise(kind);
  editor.querySelector('[data-goal-field="value"]').hidden = !kind;
  editor.querySelector('[data-goal-field="weight"]').hidden = kind !== "reps" || !T.catalog[exercise.value]?.load;
  editor.querySelector("[data-goal-value-label]").textContent = goalValueLabel(kind);
}

function courseFormFields(values, includeMode = true) {
  return `<div class="form-grid">
    ${select("weeks", "プランの長さ", { 4: "4週間", 8: "8週間", 12: "12週間" }, values.weeks ?? 8)}
    ${includeMode ? select("mode", "組み合わせ", courseModes, values.mode ?? "strength") : ""}</div>
    <details class="target-editor" ${values.goalTarget || values.targetInput?.["target-kind"] ? "open" : ""}><summary>具体的な目標（任意）</summary>
      ${goalEditorFields(values.goalTarget, values.targetInput, values)}
    </details>
    <details class="target-editor" ${values.secondaryTarget || values.targetInput?.["secondary-target-kind"] ? "open" : ""}><summary>副目標の数値（任意）</summary>
      ${goalEditorFields(values.secondaryTarget, values.targetInput, values, "secondary-")}
    </details>`;
}

function readCourseTarget(fields, prefix = "") {
  const kind = fields.get(prefix + "target-kind");
  if (!kind) return null;
  const value = Number(fields.get(prefix + "target-value"));
  const exerciseId = fields.get(prefix + "target-exercise");
  const weight = fields.get(prefix + "target-weight");
  return C.readGoalTarget({ kind, value: kind === "distance" ? Math.round(value * 1000) : value, exerciseId,
    ...(kind === "reps" && weight !== "" && weight != null ? { weight: Number(weight) } : {}) });
}

function templatesShelf() {
  const templates = C.templates ?? [];
  if (!templates.length) return "";
  const categories = { body: "器具なし", dumbbell: "ダンベル", gym: "ジム" };
  return `<details class="plan-day starter-templates"><summary>すぐ始められるメニュー ${templates.length}本</summary>
    ${Object.entries(categories).map(([id, label]) => `<section class="starter-group"><h3>${label}</h3><div class="shelf-list">
      ${templates.filter(item => (item.category ?? item.equipment) === id).map(item => `<button type="button" class="exercise-row"
        data-action="template-detail" data-id="${escape(item.id)}"><span><strong>${escape(item.name)}</strong><small>${item.items.length}種目</small></span><span>開く</span></button>`).join("")}
    </div></section>`).join("")}</details>`;
}

function templateDetail(id) {
  const template = C.templates?.find(item => item.id === id);
  if (!template) return;
  openDialog(escape(template.name), `<div class="exercise-list">${workoutList(template.items)}</div><div class="dialog-actions">
    ${button("始める", "start-template", { kind: "primary", extra: `data-id="${escape(id)}"` })}
    ${button("コピーして編集", "copy-template", { extra: `data-id="${escape(id)}"` })}</div>`);
}

function alternativePreview(id) {
  const choices = C.alternatives?.(id, { ...coachProfile(), ...resolvedTodayOptions(), regionMode: "prefer" }) ?? [];
  return choices.length ? `<details><summary>代わりにできる種目</summary><div class="shelf-list">${choices.slice(0, 5).map(ex =>
    button(escape(ex.name), "detail", { kind: "ghost", extra: `data-id="${escape(ex.id)}"` })).join("")}</div></details>` : "";
}

function startCourseRun(slot) {
  const payload = { ...slot.run, courseSlotId: slot.id, name: "今日のラン" };
  if (typeof startPlannedRun === "function") {
    closeDialog();
    return startPlannedRun(payload);
  }
  go("run");
}

function goalLabel(goal) {
  if (goal.kind === "frequency") return "週の運動日数";
  if (goal.kind === "distance") return "ランの距離";
  const exercise = T.catalog[goal.exerciseId];
  const weight = goal.weight != null ? `（${number(goal.weight)} kg）` : "";
  return `${exercise?.name ?? goalTypes[goal.kind]}${weight}`;
}

function goalAvailabilityNote(program, options = resolvedTodayOptions()) {
  if (!program) return "";
  const unavailable = [program.goalTarget ?? program.autoGoal, program.secondaryTarget].filter(goal => {
    if (!C.goalAvailable(goal, program, options)) return true;
    const device = T.catalog[goal?.exerciseId]?.devices?.[0];
    const weights = (options.weights ?? program.weights)?.[device];
    if (!weights?.length) return false;
    if (goal.kind === "reps" && goal.weight != null) return !weights.includes(goal.weight);
    return goal.kind === "weight" && !weights.some(weight => weight >= goal.value);
  });
  return unavailable.map(goal => {
    const alternatives = (goal.exerciseId ? C.alternatives(goal.exerciseId, program, options) : [])
      .filter(exercise => C.goalAvailable({ ...goal, exerciseId: exercise.id }, program) &&
        (goal.kind === "weight" ? exercise.load : exercise.unit === T.catalog[goal.exerciseId]?.unit))
      .slice(0, 2).map(exercise => escape(exercise.name));
    return `<p class="form-note"><strong>${escape(goalLabel(goal))}</strong>の目標は今の条件では実施できません。場所・器具を変更するか、目標を編集できます。${alternatives.length ? ` 代わりにできる種目は${alternatives.join("・")}です。` : ""}</p>`;
  }).join("");
}

function goalQuantity(goal, value) {
  if (value == null) return "—";
  const suffix = { reps: "回", seconds: "秒", weight: " kg", distance: " km", frequency: "日" };
  return `${number(goal.kind === "distance" ? value / 1000 : value, 3)}${suffix[goal.kind]}`;
}

function courseGoalPreview(program) {
  const progress = C.goalProgress(program, data.workouts, data.runs);
  if (!progress) return "";
  const { goal } = progress;
  const other = C.secondaryGoalProgress(program, data.workouts, data.runs);
  return `<p class="form-note">${program.goalTarget ? "設定した目標" : "自動目標"} · ${escape(goalLabel(goal))}${goal.value == null
    ? "（初回の記録から設定）" : ` ${goalQuantity(goal, goal.value)}`}</p>
    ${other ? `<p class="form-note">副目標 · ${escape(goalLabel(other.goal))} ${goalQuantity(other.goal, other.goal.value)}</p>` : ""}`;
}

function goalProgressSummary() {
  const program = currentProgram();
  const progress = C.goalProgress(program, data.workouts, data.runs);
  if (!progress) {
    const target = T.weeklyTarget(data.profile, data.workouts, data.runs);
    const week = T.week(data.workouts, data.runs);
    const recordDay = week.sessions.findLast(day => day.count)?.date;
    const state = week.count >= target ? "目標達成" : `あと ${target - week.count}日`;
    return `<section class="goal-summary" aria-label="目標への進み具合"><p>今週の運動日数 · 目標 ${target}日</p>
      ${recordDay ? `<button type="button" class="goal-evidence" data-action="history-day" data-day="${recordDay}" aria-label="${state}。参考実績を見る"><strong>${state}</strong><span>実績を見る</span></button>` : `<strong>${state}</strong>`}
      <p>現在 ${week.count}日</p>${button("目的に合う目標を作る", "coach-setup", { kind: "ghost" })}</section>`;
  }
  const secondary = C.secondaryGoalProgress(program, data.workouts, data.runs);
  return `<section class="goal-summary" aria-label="目標への進み具合">
    ${goalProgressBlock(progress, program.goalTarget ? "主目標" : "自動目標")}
    ${secondary ? goalProgressBlock(secondary, "副目標") : ""}
    ${goalAvailabilityNote(program)}
    <div class="action-row">${button("目標を編集", "edit-course-goal", { kind: "ghost", glyph: "edit" })}</div></section>`;
}

function goalProgressBlock(progress, title) {
  const { goal, baseline, current, programProgress, next, nextReason, achieved, startDay } = progress;
  const state = achieved ? "目標達成" : goal.value == null ? "初回の記録から設定" : `目標 ${goalQuantity(goal, goal.value)}`;
  const evidence = current?.entry;
  const details = evidence ? button("実績を見る", "record", { kind: "ghost", extra: `aria-label="参考実績を見る" data-type="${goal.kind === "distance" ? "run" : "workout"}" data-id="${escape(evidence.id)}"` }) :
    current?.day ? button("実績を見る", "history-day", { kind: "ghost", extra: `aria-label="参考実績を見る" data-day="${current.day}"` }) : "";
  return `<div class="goal-progress-block"><p>${title} · ${escape(goalLabel(goal))}</p>
    <strong>${state}</strong><p>${displayDay(startDay)}からの記録${goal.kind === "frequency" ? "（週ごと）" : ""}</p>
    <dl class="progress-numbers"><div><dt>開始時の実績</dt><dd>${goalQuantity(goal, baseline?.value)}</dd></div>
      <div><dt>プラン開始から</dt><dd>${goalQuantity(goal, programProgress?.value)}</dd></div>
      <div><dt>この目標の設定から</dt><dd>${goalQuantity(goal, current?.value)}</dd></div>
      <div><dt>次の目安</dt><dd>${goalQuantity(goal, next)}</dd></div></dl>
    <p class="form-note">${escape(nextReason)}</p>
    ${details}</div>`;
}

function editCourseGoal() {
  const program = currentProgram();
  if (!program) return;
  openDialog("プランの目標を編集", `<form data-form="course-goal-editor" data-id="${escape(program.id)}" novalidate>
    <fieldset><legend>主目標</legend>${goalEditorFields(program.goalTarget, {}, program)}</fieldset>
    <fieldset><legend>副目標（任意）</legend>${goalEditorFields(program.secondaryTarget, {}, program, "secondary-")}</fieldset>
    <p class="form-note">変更した目標の集計は、この保存後の運動から始まります。プラン開始からの実績も進捗に表示します。</p>
    <div class="dialog-actions"><button class="button primary" type="submit">保存する</button>${button("閉じる", "close")}</div></form>`);
}

async function saveCourseGoal(form) {
  const program = currentProgram();
  if (!program || program.id !== form.dataset.id) return;
  const fields = new FormData(form);
  const target = readCourseTarget(fields);
  const secondary = readCourseTarget(fields, "secondary-");
  if (!validateCourseTargets(form, program, target, secondary)) return;
  const primaryChanged = JSON.stringify(target) !== JSON.stringify(program.goalTarget ?? null);
  const secondaryChanged = JSON.stringify(secondary) !== JSON.stringify(program.secondaryTarget ?? null);
  if (!primaryChanged && !secondaryChanged) return closeDialog();
  const at = Date.now();
  let next = primaryChanged ? C.setGoal(program, target, at) : program;
  if (secondaryChanged) next = C.setSecondaryGoal(next, secondary, at);
  const updated = C.updateGoal(next, data.workouts, data.runs);
  if (await saveData({ ...data, program: updated })) {
    closeDialog();
    paint();
    notify("プランの目標を更新しました。");
  }
}

function validateCourseTargets(form, profile, primary, secondary) {
  const fields = new FormData(form);
  for (const [prefix, goal] of [["", primary], ["secondary-", secondary]]) {
    if (!fields.get(prefix + "target-kind")) continue;
    if (!goal) {
      showFieldError(form, prefix + "goal", "目標に合う種目と数値を入力してください。");
      return false;
    }
    if (!C.goalAvailable(goal, profile)) {
      showFieldError(form, prefix + "goal", "選んだ部位・器具・運動種別でできる目標を選んでください。");
      return false;
    }
  }
  return true;
}

function measurementsView() {
  const rows = data.measurements.slice().sort((a,b) => b.day.localeCompare(a.day));
  const series = [["kg", "体重", " kg"], ["cm", "腹囲", " cm"]].map(([key, title, unit]) => {
    const points = rows.filter(row => row[key] != null).slice(0, 12).reverse();
    if (!points.length) return "";
    const delta = points.length > 1 ? Math.round(10 * (points.at(-1)[key] - points.at(-2)[key])) / 10 : null;
    return `<section class="measurement-trend"><h3>${title}の推移</h3>
      ${delta == null ? "" : `<p class="form-note">前回比 ${delta > 0 ? "＋" : ""}${number(delta, 1)}${unit}</p>`}
      ${recordChart(points.map(row => ({ day: row.day, value: row[key] })), value => `${number(value, 1)}${unit}`)}</section>`;
  }).join("");
  return `<section class="plan-day">${section("体重・腹囲", "", button("記録する", "body-measurement", { glyph: "add" }))}
    ${series}</section>`;
}

function bodyMeasurement() {
  const today = T.localDate();
  const row = data.measurements.find(item => item.day === today);
  openDialog("体重・腹囲を記録", `<form data-form="measurement">
    <label class="field"><span>日付</span><input name="day" type="date" value="${today}" max="${today}" required></label>
    <div class="form-grid"><label class="field"><span>体重 kg</span><input name="kg" type="number" inputmode="decimal" step="0.1" min="0.1" max="500" value="${row?.kg ?? ""}"></label>
    <label class="field"><span>腹囲 cm</span><input name="cm" type="number" inputmode="decimal" step="0.1" min="0.1" max="500" value="${row?.cm ?? ""}"></label></div>
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="dialog-actions"><button type="submit" class="button primary">記録する</button></div></form>`);
}

async function saveMeasurement(form) {
  const fields = new FormData(form);
  const day = String(fields.get("day"));
  const existing = data.measurements.find(row => row.day === day);
  const measurements = readMeasurements([{ id: existing?.id ?? newId(), day, kg: Number(fields.get("kg")) || null, cm: Number(fields.get("cm")) || null }]);
  if (!measurements.length || day > T.localDate()) return showFieldError(form, "form", "体重か腹囲を入力してください。");
  if (await saveData({ ...data, measurements: [...data.measurements.filter(row => row.day !== day), ...measurements] })) {
    closeDialog();
    paint();
    notify("記録しました。");
  }
}

function experienceSettings() {
  const values = data.reminders;
  return `<section class="plan-day">${section("表示とホーム画面")}
    ${select("appearance", "画面の明るさ", appearanceLabels, data.appearance)}
    ${nativeApp?.pinHomeWidget ? button("ホーム画面にウィジェットを追加", "pin-widget", { glyph: "add" }) : ""}
  </section>
  ${nativeApp?.updateHomeSummary ? `<section class="plan-day">${section("予定通知")}
    <form data-form="reminder-settings" class="setup-form">
      <label class="check-line"><input type="checkbox" name="enabled" ${values.enabled ? "checked" : ""}>予定がある日に知らせる</label>
      <div class="form-grid">${[["time", "通知時刻の目安"], ["quietStart", "通知を休む時間の開始"], ["quietEnd", "通知を休む時間の終了"]].map(([id,label]) =>
        `<label class="field"><span>${label}</span><input type="time" name="${id}" value="${values[id]}" required></label>`).join("")}</div>
      <div class="action-row"><button class="button secondary" type="submit">通知設定を保存</button></div>
    </form>
  </section>` : ""}`;
}

async function saveReminders(form) {
  const fields = new FormData(form);
  const reminders = readReminders({ ...Object.fromEntries(fields), enabled: fields.has("enabled") });
  if (await saveData({ ...data, reminders })) {
    if (reminders.enabled) nativeApp?.requestReminderPermissions?.();
    notify("通知設定を保存しました。");
  }
}

const experienceActions = {
  "edit-course-goal": editCourseGoal,
  "course-reschedule": ({ id }) => showCourseReschedule(id),
  "course-reentry": () => {
    const today = T.localDate();
    const reentry = courseReentry(currentProgram(), today);
    if (reentry?.day !== today) return;
    if (reentry.kind === "run") {
      const mode = reentry.slot?.run?.mode ?? runningPrefs().last?.mode ?? "outdoor";
      startPlannedRun({ name: "5分の再開ラン", mode, goalSeconds: 300, courseSlotId: reentry.slot?.id });
    } else startPlan(true);
  },
  "resume-existing-run": () => go("run"),
  "previous-course-run": () => {
    if (data.running?.last && typeof startPlannedRun === "function") startPlannedRun(data.running.last, { start: true });
    else go("run");
  },
  "template-detail": ({ id }) => templateDetail(id),
  "copy-template": ({ id }) => {
    const item = C.templates?.find(entry => entry.id === id);
    if (item) editRoutine({ ...item, id: newId() });
  },
  "camera-practice": ({ id }) => {
    if (nativeApp?.supportsCameraRepCount?.(id)) nativeApp?.openCameraPractice?.(id, data.appearance);
  },
  "pin-widget": () => {
    if (nativeApp?.pinHomeWidget) nativeApp.pinHomeWidget();
    else notify("Androidのホーム画面からウィジェットを追加できます。");
  },
  "body-measurement": bodyMeasurement,
  "plan-day": ({ day }) => { if (T.localDate(day) === day) { selectedPlanDay = day; paint(); } },
  "undo-course-change": ({ key }) => undoCourseChange(key),
  "copy-plan-day": chooseCopyDay,
  "prepare-day-copy": ({day,origin}) => editPlanDay(day, origin),
  "edit-plan-day": ({ day }) => editPlanDay(day),
  "plan-editor-back": handlePlanDayBack,
  "pick-course-exercise": ({ purpose }, control) => showPlanExercisePicker(purpose, control),
  "return-course-exercise": () => showPlanExercisePicker(),
  "course-exercise-detail": ({ id }) => planExerciseDetail(id),
  "confirm-course-exercise": ({ id }) => confirmPlanExercise(id),
  "move-course-run": ({ day }) => moveCourseRun(day),
  "remove-course-exercise": (_, control) => {
    const row = control?.closest("[data-plan-item]");
    const form = row?.closest("form");
    row?.remove();
    rememberPlanDayEditor(form);
    form?.querySelector('[data-action="pick-course-exercise"]:not([data-purpose])')?.focus();
  },
  "move-course-exercise": ({ direction }, control) => {
    const row = control?.closest("[data-plan-item]");
    const adjacent = Number(direction) < 0 ? row?.previousElementSibling : row?.nextElementSibling;
    if (adjacent) Number(direction) < 0 ? adjacent.before(row) : adjacent.after(row);
    rememberPlanDayEditor(row?.closest("form"));
    control?.focus();
  },
  "add-course-interval": () => {
    const container = $("#course-intervals");
    if (container && container.children.length < 12) container.insertAdjacentHTML("beforeend", planIntervalInput({
      type: container.children.length % 2 ? "walk" : "run", seconds: 60,
    }, container.children.length, container.children.length + 1));
    if (container) {
      updateCourseIntervalOrder(container);
      container.lastElementChild?.querySelector("select")?.focus();
    }
  },
  "remove-course-interval": (_, control) => {
    const row = control?.closest("[data-plan-interval]");
    if (!row) return;
    const container = row.parentElement;
    row.remove();
    updateCourseIntervalOrder(container);
    container.closest("form")?.querySelector('[data-action="add-course-interval"]')?.focus();
  },
  "move-course-interval": ({ direction }, control) => {
    const row = control?.closest("[data-plan-interval]");
    const adjacent = Number(direction) < 0 ? row?.previousElementSibling : row?.nextElementSibling;
    if (!adjacent) return;
    if (Number(direction) < 0) adjacent.before(row);
    else adjacent.after(row);
    updateCourseIntervalOrder(row.parentElement);
    (control.disabled ? row.querySelector("select") : control).focus();
  },
  "manage-places": placeManager,
  "edit-place": ({ id }) => editPlace(id),
  "delete-place": ({ id }) => {
    if (!data.places.some(place => place.id === id)) return;
    openDialog("この場所を削除しますか？", `<div class="dialog-actions">${button("削除する", "confirm", { kind: "primary" })}</div>`, () => removePlace(id));
  },
  "today-place": chooseTodayPlace,
  "today-light": () => updateToday({ readiness: todayReadiness() === "light" ? "normal" : "light" }),
  "open-stretch-library": () => {
    libraryQuery = "";
    libraryFilter = { ...defaultLibraryFilter, mobility: true };
    returnViewPosition.delete("library");
    go("library");
  },
  "library-toggle": ({ filter }, control) => {
    if (!["favorite", "available", "mobility"].includes(filter)) return;
    libraryFilter = { ...libraryFilter, [filter]: !libraryFilter[filter] };
    control?.setAttribute("aria-pressed", String(libraryFilter[filter]));
    refreshLibrary();
  },
  "library-clear": () => {
    libraryFilter = { ...libraryFilter, region: "", device: "", level: "" };
    root.querySelectorAll('.home33-library-details select').forEach(field => { field.value = ""; });
    refreshLibrary();
    $("#library-search").focus();
  },
  "favorite-exercise": async ({ id }) => {
    if (!Object.hasOwn(T.catalog, id)) return;
    const favorites = data.favorites.includes(id) ? data.favorites.filter(key => key !== id) : [...data.favorites, id];
    if (!await saveData({ ...data, favorites })) return;
    if (view !== "library") return paint();
    refreshLibrary();
    const control = $("#library-items").querySelector(`[data-action="favorite-exercise"][data-id="${CSS.escape(id)}"]`);
    (control ?? $("#library-search")).focus({ preventScroll: true });
  },
  "custom-exercise": customExercise,
  "start-template": ({ id }) => {
    const routine = C.templates?.find(item => item.id === id);
    if (routine) beginSession(C.routineSession(routine));
  },
};

const experienceForms = {
  "course-goal-editor": saveCourseGoal,
  "course-reschedule": saveCourseReschedule,
  "plan-day-editor": saveDayPlan,
  "course-run-move": form => persistCourseDay(form.dataset.day, { nextDay: new FormData(form).get("date") }, form),
  "place-editor": savePlace,
  "use-place": form => updateToday({ placeId: new FormData(form).get("place") || null, menuItems: null }),
  "custom-exercise": saveCustomExercise,
  "measurement": saveMeasurement,
  "reminder-settings": saveReminders,
};

function experienceChange(target) {
  if (/^(?:secondary-)?target-(?:kind|exercise)$/.test(target.name)) {
    const editor = target.closest("[data-goal-fields]");
    if (editor) updateGoalFields(editor, target);
  }
  if (target.form?.dataset.form === "coach-setup" && ["mode", "regionMode", "region", "device"].includes(target.name)) {
    const profile = goalFormProfile(target.form);
    target.form.querySelectorAll("[data-goal-fields]").forEach(editor => updateGoalFields(editor, target, profile));
  }
  if (target.name === "appearance" && Object.hasOwn(appearanceLabels, target.value)) {
    const appearance = target.value;
    if (appearance !== data.appearance) {
      document.documentElement.dataset.appearance = appearance;
      saveData({ ...data, appearance });
    }
  }
  if (target.form?.dataset.form === "plan-day-editor") {
    if (target.name === "kind") target.form.querySelectorAll("[data-for-kind]").forEach(section => { section.hidden = section.dataset.forKind !== target.value; });
    if (target.name === "exercise" && T.catalog[target.value]) {
      updatePlanExercise(target.closest("[data-plan-item]"), T.catalog[target.value]);
    }
    rememberPlanDayEditor(target.form);
  }
  if (target.form?.dataset.form === "course-run-move" && target.name === "date") {
    const preview = target.form.querySelector("[data-move-preview]");
    preview.innerHTML = moveCoursePreview(preview.dataset.before, target.value);
  }
  if (target.form?.dataset.form === "use-place" && target.name === "place") {
    $("#place-alternatives").innerHTML = placePreview(displayedPlan(), data.places.find(place => place.id === target.value));
  }
  const filters = { "library-region": "region", "library-device": "device", "library-level": "level" };
  if (Object.hasOwn(filters, target.name)) {
    libraryFilter = { ...libraryFilter, [filters[target.name]]: target.value };
    refreshLibrary();
  }
}
