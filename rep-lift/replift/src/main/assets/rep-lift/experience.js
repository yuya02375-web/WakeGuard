"use strict";

const appearanceLabels = { system: "端末の設定に合わせる", light: "明るい", dark: "暗い" };
const courseModes = { strength: "筋トレ中心", run: "ラン中心", hybrid: "筋トレとラン" };
const dayTypes = { strength: "筋トレ", run: "ラン", rest: "休み" };
const goalTypes = { "": "目的から提案", reps: "回数", seconds: "キープ時間", weight: "重量", distance: "ランの距離", frequency: "週の運動日数" };
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
let selectedPlanDay = null;
let libraryFilter = { region: "", device: "", level: "", favorite: false, available: false };
const defaultReminders = { enabled: false, time: "18:00", quietStart: "22:00", quietEnd: "07:00" };
let lastNativeSurface = null;
let pendingSurface = null;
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
  if (!nativeApp?.updateHomeSummary) return;
  const today = T.localDate();
  const slots = (snapshot.program?.slots ?? []).filter(slot => !slot.skipped && slot.day >= today &&
    !C.slotRecord(snapshot.program, slot, snapshot.workouts, snapshot.runs));
  const next = slots.find(slot => slot.day === today);
  const days = [...new Set(slots.map(slot => slot.day))].sort();
  const json = JSON.stringify({
    day: today, primary: snapshot.draft ? "続きから再開" : next ? dayTypes[next.kind ?? "strength"] : "今日の運動",
    appearance: snapshot.appearance, reminders: snapshot.reminders, days,
  });
  if (json === lastNativeSurface) return;
  try {
    nativeApp.updateHomeSummary(json);
    lastNativeSurface = json;
  } catch (error) {
    console.warn("REP LIFT home update", error);
  }
}

globalThis.__repliftOpenSurface = (dest) => {
  if (!database) {
    pendingSurface = dest;
    return;
  }
  if (dest === "last-run") {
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
  const dest = pendingSurface ?? (location.hash === "#last-run" ? "last-run" : null);
  if (!dest) return;
  pendingSurface = null;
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
  const prev = C.offset(start, -7);
  const next = C.offset(start, 7);
  const moveWeek = (target) => target < program.startDay ? program.startDay : target > end ? end : target;
  return `${titleBlock("予定", `${program.weeks ?? 4}週間 · ${courseModes[program.mode ?? "strength"]}`)}
    <div class="week-toolbar">
      ${button("前の週", "plan-day", { kind: "ghost", extra: `data-day="${moveWeek(prev)}" ${start === weekAnchor(program.startDay) ? "disabled" : ""}` })}
      <strong>${displayDay(start)}〜${displayDay(C.offset(start, 6))}</strong>
      ${button("次の週", "plan-day", { kind: "ghost", extra: `data-day="${moveWeek(next)}" ${start === weekAnchor(end) ? "disabled" : ""}` })}
    </div>
    <div class="schedule-strip" role="group" aria-label="表示する日">${rows.map((entry, index) => {
      const outside = entry.day < program.startDay || entry.day > end;
      const label = outside ? "" : dayTypes[entry.kind ?? (entry.slot ? "strength" : "rest")] ?? "休み";
      return `<button type="button" data-action="plan-day" data-day="${entry.day}" aria-pressed="${entry.day === day}"
        aria-label="${displayDay(entry.day)} ${label}${entry.locked ? " 固定" : ""}" ${outside ? "disabled" : ""}>
        <small>${weekDayLabels[index]}</small><strong>${dateDay(entry.day)}</strong><span>${label}${entry.locked ? "・固定" : ""}</span></button>`;
    }).join("")}</div>
    ${row ? planDayDetails(program, row, today) : ""}
    ${adjustmentsCard()}
    <div class="action-row page-end">${button("新しいプランを作る", "coach-setup", { kind: "ghost", glyph: "add" })}</div>`;
}

function planDayDetails(program, { day, slot, kind, locked, status, changes = [] }, today) {
  const title = dayTypes[kind ?? slot?.kind ?? (slot ? "strength" : "rest")] ?? "休み";
  const isRun = (kind ?? slot?.kind) === "run";
  const plan = slot && !isRun ? C.programSession(program, slot, {}, data.workouts, new Date(`${day}T12:00:00`)) : null;
  const editable = day >= today && !["recorded", "draft"].includes(status);
  const isToday = day === today;
  const record = slot ? C.slotRecord(program, slot, data.workouts, data.runs) : null;
  const stateLabel = record ? plannedRecordLabel(plannedRecordState(slot, record)) : programStates[status] ?? (isToday ? "今日" : "");
  return `<section class="plan-day">
    <header class="section-head"><div><h2>${displayDay(day)} · ${title}</h2><p>${[locked ? "日付を固定" : "", stateLabel].filter(Boolean).join(" · ")}</p></div>
      ${editable ? button("編集する", "edit-plan-day", { extra: `data-day="${day}"`, glyph: "edit" }) : ""}</header>
    ${plan?.items.length ? `<p class="form-note">セット間の休憩 ${compactSeconds(plan.rest)}</p><div class="exercise-list">${workoutList(plan.items)}</div>` : ""}
    ${isRun ? `<p class="form-note">${describeCourseRun(slot?.run)}</p>` : ""}
    ${changes.length ? `<div class="plan-reasons" aria-label="変更理由">${adaptationRows(changes)}</div>` : ""}
    <div class="action-row page-end">
      ${isToday && slot && editable ? button(isRun ? "ランの準備" : "今日のメニューを開始", "start-plan", { kind: "primary", glyph: "play" }) : ""}
      ${record ? button("保存済みの記録", "record", { extra: `data-type="${isRun ? "run" : "workout"}" data-id="${escape(record.id)}"` }) : ""}
      ${editable && isRun && slot ? button("日付を変更", "move-course-run", { extra: `data-day="${day}"` }) : ""}
    </div>
  </section>`;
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
  return `<fieldset class="plan-item-editor" data-plan-item>
    ${select("exercise", "種目", Object.fromEntries(exercises.map(exercise => [exercise.id, escape(exercise.name)])), item.id)}
    <div class="plan-item-fields">
      <label class="field"><span>セット数</span><input name="sets" type="number" min="1" max="30" value="${item.sets}" required></label>
      <label class="field"><span>目標回数・秒数</span><input name="target" type="number" min="1" max="9999" value="${item.target}" required></label>
      <label class="field"><span>重量 kg</span><input name="weight" type="number" min="0" max="500" step="0.1" value="${item.weight ?? 0}" required></label>
    </div>
    <div class="action-row">${button("上へ", "move-course-exercise", { kind: "ghost", extra: 'data-direction="-1" aria-label="種目を上へ"' })}
      ${button("下へ", "move-course-exercise", { kind: "ghost", extra: 'data-direction="1" aria-label="種目を下へ"' })}
      ${button("外す", "remove-course-exercise", { kind: "ghost" })}</div>
  </fieldset>`;
}

function editPlanDay(day) {
  const program = currentProgram();
  const row = program && orderedWeek(program, weekAnchor(day)).find(value => value.day === day);
  if (!row || day < T.localDate() || ["recorded", "draft"].includes(row.status)) return;
  const { slot } = row;
  const kind = row.kind ?? slot?.kind ?? (slot ? "strength" : "rest");
  const base = slot && kind === "strength" ? C.programSession(program, slot, {}, data.workouts, new Date(`${day}T12:00:00`)) : todayPlan();
  const available = C.availableExercises(program);
  const run = slot?.run;
  const steps = run?.intervalPlan?.steps ?? [];
  openDialog(`${displayDay(day)}の予定を編集`, `<form data-form="plan-day-editor" data-day="${day}" novalidate>
    ${select("kind", "運動", dayTypes, kind)}
    <label class="check-line"><input type="checkbox" name="locked" ${row.locked ? "checked" : ""}>この日を固定する</label>
    <div data-for-kind="strength" ${kind === "strength" ? "" : "hidden"}>
      <div id="course-items">${(base.items ?? []).map(item => planItemInput(item, available)).join("")}</div>
      ${button("種目を追加", "add-course-exercise", { glyph: "add" })}
      <label class="field"><span>休憩秒数</span><input name="rest" type="number" min="0" max="300" value="${base.rest ?? 60}"></label>
    </div>
    <div data-for-kind="run" ${kind === "run" ? "" : "hidden"}>
      <div class="form-grid">
        <label class="field"><span>距離目標 km</span><input name="km" type="number" min="0.1" step="0.1" value="${run?.goalMeters ? run.goalMeters / 1000 : ""}"></label>
        <label class="field"><span>時間目標 分</span><input name="minutes" type="number" min="1" step="1" value="${run?.goalSeconds ? run.goalSeconds / 60 : ""}"></label>
        <label class="field"><span>目標ペース 分:秒/km</span><input name="pace" inputmode="text" placeholder="例 6:30" value="${run?.goalPaceSeconds ? R.formatTime(run.goalPaceSeconds) : ""}"></label>
      </div>
      <div id="course-intervals">${steps.map((step, index) => planIntervalInput(step, index)).join("")}</div>
      ${button("区間を追加", "add-course-interval", { glyph: "add" })}
      <label class="field"><span>繰り返す周数</span><input name="rounds" type="number" min="1" value="${run?.intervalPlan?.rounds ?? 1}"></label>
    </div>
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="dialog-actions"><button type="submit" class="button primary">予定を保存</button></div>
  </form>`);
}

function planIntervalInput(step, index) {
  return `<div class="course-interval" data-plan-interval aria-label="区間 ${index + 1}">
    ${select("type", "区間", { run: "走る", walk: "歩く" }, step.type)}
    <label class="field"><span>秒数</span><input name="seconds" type="number" min="5" value="${step.seconds}"></label>
    ${button("外す", "remove-course-interval", { kind: "ghost" })}</div>`;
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
  const raw = { goalMeters: Number(value.get("km")) * 1000 || null,
    goalSeconds: Number(value.get("minutes")) * 60 || null,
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
  paint();
  notify("予定を保存しました。");
}

function moveCourseRun(day) {
  const program = currentProgram();
  if (!program) return;
  const start = T.localDate() < program.startDay ? program.startDay : T.localDate();
  const end = C.programEnd(program);
  const occupied = new Set(program.slots.filter(slot => !slot.skipped).map(slot => slot.day));
  const available = [];
  for (let date = start; date <= end; date = C.offset(date, 1)) {
    const row = orderedWeek(program, weekAnchor(date)).find(value => value.day === date);
    if (date !== day && !occupied.has(date) && !row?.locked) available.push(date);
  }
  if (!available.length) return notify("振り替えられる空き日がありません。");
  openDialog("ランの日付を変更", `<form data-form="course-run-move" data-day="${day}">
    ${select("date", "移動先", Object.fromEntries(available.map(date => [date, displayDay(date)])), available[0])}
    <p class="field-error" role="alert" data-field-error="form" hidden></p><div class="dialog-actions">
    <button type="submit" class="button primary">日付を確定</button></div></form>`);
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

function placePreview(original, place) {
  if (!place) return `<p class="form-note">${original.items.map(item => escape(T.catalog[item.id].name)).join("・") || "場所を選ぶと候補が表示されます。"}</p>`;
  const updated = displayedPlan({ placeId: place.id });
  const retained = new Set(updated.items.map(item => item.id));
  const removed = original.items.filter(item => !retained.has(item.id)).map(item => escape(T.catalog[item.id].name));
  return `<p class="form-note">${removed.length ? `変更する種目 ${removed.join("・")}` : ""}</p>
    <div class="exercise-list">${updated.items.length ? workoutList(updated.items) : '<p class="form-note">この場所でできる種目を確認してください。</p>'}</div>`;
}

function exerciseLibraryView() {
  const filter = libraryFilter;
  return `${titleBlock("種目図鑑", "", button("自作種目を追加", "custom-exercise", { glyph: "add" }))}
    <div class="library-filters">
      <label class="field"><span>種目・部位を検索</span><input id="library-search" type="search" value="${escape(libraryQuery)}" placeholder="例 スクワット"></label>
      <div class="form-grid">
        ${select("library-region", "部位", { "": "すべて", ...C.regionNames }, filter.region)}
        ${select("library-device", "器具", { "": "すべて", body: "器具なし", ...C.deviceNames }, filter.device)}
        ${select("library-level", "難易度", { "": "すべて", ...levelNames }, filter.level)}
      </div>
      <div class="action-row">
        ${button("お気に入り", "library-toggle", { extra: `data-filter="favorite" aria-pressed="${filter.favorite}"` })}
        ${button("今の器具でできる", "library-toggle", { extra: `data-filter="available" aria-pressed="${filter.available}"` })}
      </div>
    </div>
    <div id="library-items" class="editorial-list">${catalogRows()}</div>`;
}

function catalogRows() {
  const query = libraryQuery.trim().toLocaleLowerCase("ja");
  const available = new Set(C.availableExercises({ ...coachProfile(), ...C.placeOptions?.(selectedPlace()), regionMode: "prefer" }).map(ex => ex.id));
  const filtered = Object.values(T.catalog).filter(ex => {
    const region = C.exerciseRegion?.(ex.id) ?? ex.region;
    const devices = ex.devices ?? (ex.equipment === "dumbbell" ? ["dumbbell"] : []);
    const filter = libraryFilter;
    const matchesSearch = [ex.name, ex.group, C.equipmentLabel(ex.id)].some(value => value?.toLocaleLowerCase("ja").includes(query));
    return matchesSearch && (!filter.region || filter.region === region) &&
      (!filter.device || (filter.device === "body" ? !devices.length : devices.includes(filter.device))) &&
      (!filter.level || ex.difficulty === filter.level) && (!filter.available || available.has(ex.id)) &&
      (!filter.favorite || data.favorites.includes(ex.id));
  });
  return filtered.length ? filtered.map(ex => `<div class="library-row">
    ${button(`<strong>${escape(ex.name)}</strong><small>${escape(ex.group)} · ${escape(C.equipmentLabel(ex.id))}</small>`,
      "detail", { kind: "ghost", extra: `data-id="${escape(ex.id)}"` })}
    ${button(data.favorites.includes(ex.id) ? "★" : "☆", "favorite-exercise", { kind: "ghost",
      extra: `data-id="${escape(ex.id)}" aria-label="${escape(ex.name)}のお気に入り" aria-pressed="${data.favorites.includes(ex.id)}"` })}
  </div>`).join("") : '<p class="form-note">該当する種目がありません。</p>';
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

function goalEditorFields(goal, input = {}) {
  const kind = input["target-kind"] ?? goal?.kind ?? "";
  const exercises = Object.fromEntries(exercisesForGoal(kind).map(ex => [ex.id, escape(ex.name)]));
  const exercise = input["target-exercise"] ?? goal?.exerciseId ?? "pushup";
  const value = goal?.kind === "distance" ? goal.value / 1000 : goal?.value;
  return `<div class="form-grid" data-goal-fields>
    ${select("target-kind", "目標の種類", goalTypes, kind)}
    <div data-goal-field="exercise" ${usesGoalExercise(kind) ? "" : "hidden"}>${select("target-exercise", "目標の種目", exercises, exercise)}</div>
    <div data-goal-field="value" ${kind ? "" : "hidden"}><label class="field"><span data-goal-value-label>${goalValueLabel(kind)}</span><input name="target-value" type="number" min="0.1" step="any" value="${escape(input["target-value"] ?? value ?? "")}"></label></div>
    <div data-goal-field="weight" ${kind === "reps" && T.catalog[exercise]?.load ? "" : "hidden"}><label class="field"><span>回数を比べる重量 kg（任意）</span><input name="target-weight" type="number" min="0" max="500" step="0.1" value="${escape(input["target-weight"] ?? goal?.weight ?? "")}"></label></div>
  </div><p class="field-error" data-field-error="goal" role="alert" hidden></p>`;
}

const usesGoalExercise = kind => ["reps", "seconds", "weight"].includes(kind);
const goalValueLabel = kind => ({ reps: "目標回数", seconds: "目標時間（秒）", weight: "目標重量（kg）",
  distance: "目標距離（km）", frequency: "週に運動する日数" })[kind] ?? "目標値";
const exercisesForGoal = kind => Object.values(T.catalog).filter(exercise =>
  kind === "seconds" ? exercise.unit === "sec" : kind === "reps" ? exercise.unit === "reps" : kind !== "weight" || exercise.load);

function updateGoalFields(editor, change) {
  const kind = editor.querySelector('[name="target-kind"]').value;
  const exercise = editor.querySelector('[name="target-exercise"]');
  if (change.name === "target-kind") {
    const selected = exercise.value;
    exercise.replaceChildren(...exercisesForGoal(kind).map(ex => new Option(ex.name, ex.id, false, ex.id === selected)));
    editor.querySelector('[name="target-value"]').value = "";
    editor.querySelector('[name="target-weight"]').value = "";
  }
  editor.querySelector('[data-goal-field="exercise"]').hidden = !usesGoalExercise(kind);
  editor.querySelector('[data-goal-field="value"]').hidden = !kind;
  editor.querySelector('[data-goal-field="weight"]').hidden = kind !== "reps" || !T.catalog[exercise.value]?.load;
  editor.querySelector("[data-goal-value-label]").textContent = goalValueLabel(kind);
}

function courseFormFields(values) {
  return `<div class="form-grid">
    ${select("weeks", "プランの長さ", { 4: "4週間", 8: "8週間", 12: "12週間" }, values.weeks ?? 8)}
    ${select("mode", "組み合わせ", courseModes, values.mode ?? "strength")}</div>
    <details class="target-editor" ${values.goalTarget || values.targetInput?.["target-kind"] ? "open" : ""}><summary>具体的な目標（任意）</summary>
      ${goalEditorFields(values.goalTarget, values.targetInput)}
    </details>`;
}

function readCourseTarget(fields) {
  const kind = fields.get("target-kind");
  if (!kind) return null;
  const value = Number(fields.get("target-value"));
  const exerciseId = fields.get("target-exercise");
  const weight = fields.get("target-weight");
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

function goalQuantity(goal, value) {
  if (value == null) return "—";
  const suffix = { reps: "回", seconds: "秒", weight: " kg", distance: " km", frequency: "日" };
  return `${number(goal.kind === "distance" ? value / 1000 : value, 3)}${suffix[goal.kind]}`;
}

function courseGoalPreview(program) {
  const progress = C.goalProgress(program, data.workouts, data.runs);
  if (!progress) return "";
  const { goal } = progress;
  return `<p class="form-note">${program.goalTarget ? "設定した目標" : "自動目標"} · ${escape(goalLabel(goal))}${goal.value == null
    ? "（初回の記録から設定）" : ` ${goalQuantity(goal, goal.value)}`}</p>`;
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
  const { goal, baseline, current, next, achieved, startDay } = progress;
  const state = achieved ? "目標達成" : goal.value == null ? "初回の記録から設定" : `目標 ${goalQuantity(goal, goal.value)}`;
  const evidence = current?.entry;
  const details = evidence ? button("実績を見る", "record", { kind: "ghost", extra: `aria-label="参考実績を見る" data-type="${goal.kind === "distance" ? "run" : "workout"}" data-id="${escape(evidence.id)}"` }) :
    current?.day ? button("実績を見る", "history-day", { kind: "ghost", extra: `aria-label="参考実績を見る" data-day="${current.day}"` }) : "";
  return `<section class="goal-summary" aria-label="目標への進み具合"><p>${escape(goalLabel(goal))} · ${program.goalTarget ? "自分の目標" : "自動目標"}</p>
    <strong>${state}</strong><p>${displayDay(startDay)}からの記録${goal.kind === "frequency" ? "（週ごと）" : ""}</p>
    <dl class="progress-numbers"><div><dt>開始時の実績</dt><dd>${goalQuantity(goal, baseline?.value)}</dd></div>
      <div><dt>このプランでの実績</dt><dd>${goalQuantity(goal, current?.value)}</dd></div>
      <div><dt>次の目安</dt><dd>${goalQuantity(goal, next)}</dd></div></dl>
    <div class="action-row">${details}${button("目標を編集", "edit-course-goal", { kind: "ghost", glyph: "edit" })}</div></section>`;
}

function editCourseGoal() {
  const program = currentProgram();
  if (!program) return;
  openDialog("プランの目標を編集", `<form data-form="course-goal-editor" data-id="${escape(program.id)}" novalidate>
    ${goalEditorFields(program.goalTarget)}
    <p class="form-note">編集後の運動から目標への進み具合を集計します。</p>
    <div class="dialog-actions"><button class="button primary" type="submit">保存する</button>${button("閉じる", "close")}</div></form>`);
}

async function saveCourseGoal(form) {
  const program = currentProgram();
  if (!program || program.id !== form.dataset.id) return;
  const fields = new FormData(form);
  const target = readCourseTarget(fields);
  if (fields.get("target-kind") && !target) return showFieldError(form, "goal", "目標に合う種目と数値を入力してください。");
  if (JSON.stringify(target) === JSON.stringify(program.goalTarget ?? null)) return closeDialog();
  const updated = C.updateGoal(C.setGoal(program, target), data.workouts, data.runs);
  if (await saveData({ ...data, program: updated })) {
    closeDialog();
    paint();
    notify("プランの目標を更新しました。");
  }
}

function measurementsView() {
  const rows = data.measurements.slice().sort((a,b) => b.day.localeCompare(a.day));
  return `<section class="plan-day">${section("体重・腹囲", "", button("記録する", "body-measurement", { glyph: "add" }))}
    ${rows.length ? `<ul class="report-facts">${rows.slice(0, 12).map(row =>
      `<li><time datetime="${row.day}">${displayDay(row.day)}</time><span>${[row.kg ? `${number(row.kg)} kg` : "", row.cm ? `${number(row.cm)} cm` : ""].filter(Boolean).join(" · ")}</span></li>`).join("")}</ul>` : ""}</section>`;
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
    ${button("ホーム画面にウィジェットを追加", "pin-widget", { glyph: "add" })}
  </section>
  <section class="plan-day">${section("予定通知")}
    <form data-form="reminder-settings" class="setup-form">
      <label class="check-line"><input type="checkbox" name="enabled" ${values.enabled ? "checked" : ""}>予定がある日に知らせる</label>
      <div class="form-grid">${[["time", "通知時刻の目安"], ["quietStart", "通知を休む時間の開始"], ["quietEnd", "通知を休む時間の終了"]].map(([id,label]) =>
        `<label class="field"><span>${label}</span><input type="time" name="${id}" value="${values[id]}" required></label>`).join("")}</div>
      <div class="action-row"><button class="button secondary" type="submit">通知設定を保存</button></div>
    </form>
  </section>`;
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
  "edit-plan-day": ({ day }) => editPlanDay(day),
  "move-course-run": ({ day }) => moveCourseRun(day),
  "add-course-exercise": () => {
    const container = $("#course-items");
    const allowed = C.availableExercises(currentProgram() ?? coachProfile());
    const ex = allowed[0];
    if (container && ex && container.children.length < 12) container.insertAdjacentHTML("beforeend", planItemInput({ id: ex.id, sets: 2, target: ex.base, weight: 0 }, allowed));
  },
  "remove-course-exercise": (_, control) => control?.closest("[data-plan-item]")?.remove(),
  "move-course-exercise": ({ direction }, control) => {
    const row = control?.closest("[data-plan-item]");
    const adjacent = Number(direction) < 0 ? row?.previousElementSibling : row?.nextElementSibling;
    if (adjacent) Number(direction) < 0 ? adjacent.before(row) : adjacent.after(row);
    control?.focus();
  },
  "add-course-interval": () => {
    const container = $("#course-intervals");
    if (container && container.children.length < 12) container.insertAdjacentHTML("beforeend", planIntervalInput({
      type: container.children.length % 2 ? "walk" : "run", seconds: 60,
    }, container.children.length));
  },
  "remove-course-interval": (_, control) => control?.closest("[data-plan-interval]")?.remove(),
  "manage-places": placeManager,
  "edit-place": ({ id }) => editPlace(id),
  "delete-place": ({ id }) => {
    if (!data.places.some(place => place.id === id)) return;
    openDialog("この場所を削除しますか？", `<div class="dialog-actions">${button("削除する", "confirm", { kind: "primary" })}</div>`, () => removePlace(id));
  },
  "today-place": chooseTodayPlace,
  "today-light": () => updateToday({ readiness: todayReadiness() === "light" ? "normal" : "light" }),
  "library-toggle": ({ filter }) => {
    if (!["favorite", "available"].includes(filter)) return;
    libraryFilter = { ...libraryFilter, [filter]: !libraryFilter[filter] };
    paint();
  },
  "favorite-exercise": async ({ id }) => {
    if (!Object.hasOwn(T.catalog, id)) return;
    const favorites = data.favorites.includes(id) ? data.favorites.filter(key => key !== id) : [...data.favorites, id];
    if (await saveData({ ...data, favorites })) paint();
  },
  "custom-exercise": customExercise,
  "start-template": ({ id }) => {
    const routine = C.templates?.find(item => item.id === id);
    if (routine) beginSession(C.routineSession(routine));
  },
};

const experienceForms = {
  "course-goal-editor": saveCourseGoal,
  "plan-day-editor": saveDayPlan,
  "course-run-move": form => persistCourseDay(form.dataset.day, { nextDay: new FormData(form).get("date") }, form),
  "place-editor": savePlace,
  "use-place": form => updateToday({ placeId: new FormData(form).get("place") || null }),
  "custom-exercise": saveCustomExercise,
  "measurement": saveMeasurement,
  "reminder-settings": saveReminders,
};

function experienceChange(target) {
  if (["target-kind", "target-exercise"].includes(target.name)) {
    const editor = target.closest("[data-goal-fields]");
    if (editor) updateGoalFields(editor, target);
  }
  if (target.name === "appearance" && Object.hasOwn(appearanceLabels, target.value)) {
    const appearance = target.value;
    if (appearance !== data.appearance) {
      document.documentElement.dataset.appearance = appearance;
      saveData({ ...data, appearance });
    }
  }
  if (target.form?.dataset.form === "plan-day-editor" && target.name === "kind") {
    target.form.querySelectorAll("[data-for-kind]").forEach(section => { section.hidden = section.dataset.forKind !== target.value; });
  }
  if (target.form?.dataset.form === "use-place" && target.name === "place") {
    $("#place-alternatives").innerHTML = placePreview(displayedPlan(), data.places.find(place => place.id === target.value));
  }
  const filters = { "library-region": "region", "library-device": "device", "library-level": "level" };
  if (Object.hasOwn(filters, target.name)) {
    libraryFilter = { ...libraryFilter, [filters[target.name]]: target.value };
    $("#library-items").innerHTML = catalogRows();
  }
}
