"use strict";

const T = globalThis.Training;
const C = globalThis.RepLiftCoach;
const R = globalThis.RunTracker;
const recordsModel = globalThis.RepLiftRecords;
const nativeApp = globalThis.RepLiftNative;
const $ = (selector) => document.querySelector(selector);
const root = $("#content");
const dialog = $("#modal");
const store = globalThis.RepLiftStorage;
const iconPaths = {
  today: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.4"/>',
  train: '<path d="M6 7v10M3 9v6m15-8v10m3-8v6M6 12h12"/>',
  run: '<circle cx="15" cy="4.5" r="2"/><path d="m6 10 4-2 4 2 2 3h4m-6-3-3 6 4 2 1 3m-5-5-4 4H3"/>',
  history: '<path d="M4 20h16M6 16v-4m6 4V8m6 8V4"/>',
  settings: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-12h-6z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  layers: '<path d="m12 4 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 17l9 5 9-5"/>',
  play: '<path d="m9 5 11 7-11 7z" fill="currentColor" stroke-width="0"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0V4Zm0 1H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 2v5m-4 1h8"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.4"/>',
  edit: '<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/>',
  shield: '<path d="M12 3 20 6v5c0 5-4 9-8 10-4-1-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.3 2.3 4.7-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  refresh: '<path d="M20 8a8 8 0 1 0-.5 9M20 4v5h-5"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  camera: '<path d="M8 6l1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/>',
};
const icon = (name) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name] ?? iconPaths.train}</svg>`;
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
));
const formatDate = (value, options = { month: "long", day: "numeric", weekday: "short" }) =>
  new Intl.DateTimeFormat("ja-JP", options).format(new Date(value));
const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const unit = (exercise) => exercise.unit === "sec" ? "秒" : "回";
const localDay = (value) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const number = (value, maximumFractionDigits = 1) => new Intl.NumberFormat("ja-JP", { maximumFractionDigits }).format(value);
const nav = [
  { id: "today", label: "今日", icon: "today" },
  { id: "train", label: "筋トレ", icon: "train" },
  { id: "run", label: "ラン", icon: "run" },
  { id: "history", label: "進捗", icon: "history" },
];
const equipmentNames = { body: "器具なし", dumbbell: "ダンベル", gym: "ジム" };
const levelNames = { beginner: "初心者", regular: "経験あり", advanced: "上級者" };
const readinessNames = { light: "軽め", normal: "いつも通り", strong: "調子がいい" };
const effortNames = { easy: "余裕あり", normal: "ちょうどいい", hard: "きつい" };

function readDraft(draft, profile) {
  if (!draft || !Array.isArray(draft.items) || !draft.items.length || !draft.items.every((item) => item && Object.hasOwn(T.catalog, item.id)) ||
      !Number.isInteger(draft.index) || !draft.items[draft.index] || !Array.isArray(draft.sets) || !Number.isFinite(draft.started)) return null;
  return {
    ...draft,
    id: draft.id || newId(),
    activityDay: T.activityDay({ activityDay: draft.activityDay, date: draft.started }),
    equipment: Object.hasOwn(equipmentNames, draft.equipment) ? draft.equipment : profile.equipment,
  };
}

function readStoredProgram(value) {
  const program = C.readProgram(value);
  if (!program || program.primaryGoal) return program;
  const preferences = C.readCoachProfile({ weekdays: program.weekdays }, program);
  return C.readProgram({ ...program, ...preferences }) ?? program;
}

function readData(saved) {
  if (saved && (!Array.isArray(saved.workouts) || !Array.isArray(saved.runs))) throw new Error("invalid training history");
  const profile = T.profile(saved?.profile);
  return {
    profile, coachProfile: saved?.coachProfile ?? null, configured: Boolean(saved?.configured),
    workouts: saved?.workouts ?? [], runs: saved?.runs ?? [], draft: readDraft(saved?.draft, profile),
    today: saved?.today ?? null, weeklyGoal: saved?.weeklyGoal ?? null, program: readStoredProgram(saved?.program),
    routines: C.readRoutines(saved?.routines) ?? [], adjustments: saved?.adjustments ?? null,
    cameraSounds: typeof saved?.cameraSounds === "boolean" ? saved.cameraSounds : null,
    cameraHandsFree: Boolean(saved?.cameraHandsFree), pendingSharedDays: saved?.pendingSharedDays ?? [],
  };
}

let data = readData(null);
let committedData = data;
let database = null;
let writes = Promise.resolve(true);
let saveGeneration = 0;
let lastSetCommit = -Infinity;
let historyFilter = "all";
let historyTab = "activity";
let historyWeeks = 4;
let historyMetric = "days";
let historyMonth = null;
const historyMetrics = { days: ["運動日", "日"], sets: ["筋トレ", "セット"], distance: ["ラン距離", " km"] };
let libraryQuery = "";
let view = "today";
let toastTimer;
let result = null;
let runState;
let gpsMode = true;
let selectedRunGoal = null;
let selectedRunDistance = null;
let runPractice = "free";
let customIntervals = { ...R.walkRunPlan, rounds: 4 };
let runSaving = false;
let sessionTick = 0;
let activeMilliseconds = 0;
const tracker = new R({ onChange: (value) => {
  const previous = runState;
  runState = value;
  if (view === "run" && previous) {
    if (previous.phase !== value.phase || previous.source !== value.source || previous.recovered !== value.recovered) paint();
    else updateRun();
    const goal = R.timeGoal(value.goalSeconds);
    if (value.source === "manual" && value.phase === "running" && !document.hidden && goal &&
        previous.id === value.id && previous.seconds < goal && value.seconds >= goal) {
      notify(`${goal / 60}分の時間目標を達成しました。`);
    }
  }
} });
runState = tracker.snapshot();
globalThis.repLiftActivityDays = () => [...new Set([...committedData.workouts, ...committedData.runs]
  .map(T.activityDay).filter(Boolean))].sort();

function saveData(next) {
  if (!database) return Promise.resolve(false);
  const generation = saveGeneration;
  data = next;
  writes = writes.then(async () => {
    if (generation !== saveGeneration) return false;
    try {
      await store.write(database, next, committedData);
      committedData = next;
      return true;
    } catch (error) {
      console.error("REP LIFT storage", error);
      saveGeneration += 1;
      data = committedData;
      activeMilliseconds = 0;
      if (view === "session" && !data.draft) view = "train";
      paint();
      notify("端末への保存に失敗しました。空き容量を確認して、もう一度お試しください。");
      return false;
    }
  });
  return writes;
}

function notify(message) {
  let toast = dialog.open ? dialog.querySelector(".dialog-message") : $(".toast");
  if (!toast && dialog.open) {
    toast = document.createElement("div");
    toast.className = "dialog-message";
    toast.setAttribute("role", "status");
    dialog.querySelector(".modal-head").after(toast);
  }
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

const titleBlock = (heading, summary, action = "") =>
  `<div class="page-intro"><div><h1>${heading}</h1>${summary ? `<p>${summary}</p>` : ""}</div>${action}</div>`;
const button = (label, action, { kind = "secondary", glyph = "", extra = "" } = {}) =>
  `<button type="button" class="button ${kind}" data-action="${action}" ${extra}>${glyph ? icon(glyph) : ""}<span>${label}</span></button>`;
const linkButton = (label, page, glyph = "") => `<a class="button secondary" href="#${page}">${glyph ? icon(glyph) : ""}<span>${label}</span></a>`;
const chip = (label, glyph = "") => `<span class="chip">${glyph ? icon(glyph) : ""}${label}</span>`;
const section = (title, detail = "", action = "") =>
  `<div class="section-head"><div><h2>${title}</h2>${detail ? `<p>${detail}</p>` : ""}</div>${action}</div>`;
const empty = (glyph, title, description) =>
  `<div class="empty">${icon(glyph)}<strong>${title}</strong><p>${description}</p></div>`;
const quick = (label, detail, glyph, action, extra = "") =>
  `<button class="quick-action" type="button" data-action="${action}" ${extra}><span class="tile-icon quick-action-icon">${icon(glyph)}</span><span><strong>${label}</strong><small>${detail}</small></span></button>`;
const select = (name, label, options, current) =>
  `<label class="field"><span>${label}</span><select name="${name}">${Object.entries(options).map(([value, text]) =>
    `<option value="${value}" ${String(current) === value ? "selected" : ""}>${text}</option>`).join("")}</select></label>`;
const compactSeconds = (seconds) => seconds >= 60 ? `${Math.floor(seconds / 60)}分${seconds % 60 ? `${seconds % 60}秒` : ""}` : `${seconds}秒`;
const activeDraft = () => data.draft;
const todayOptions = () => data.today?.day === localDay(Date.now()) ? data.today : {};
const dayProfile = () => T.profile({ ...data.profile, equipment: todayOptions().equipment ?? data.profile.equipment,
  minutes: todayOptions().minutes ?? data.profile.minutes });
const todayReadiness = () => Object.hasOwn(readinessNames, todayOptions().readiness) ? todayOptions().readiness : "normal";
const coachProfile = () => C.readCoachProfile(data.coachProfile, data.profile);
const todayPlan = () => C.buildToday(coachProfile(), { ...todayOptions(), readiness: todayReadiness() }, data.workouts);
const currentProgram = () => data.program ?? null;
const currentRoutines = () => data.routines ?? [];
const todayProgramSlot = () => C.slotForToday(currentProgram(), data.workouts, T.localDate());
const displayedPlan = () => {
  const slot = todayProgramSlot();
  return slot ? C.programSession(currentProgram(), slot, { ...todayOptions(), readiness: todayReadiness() }, data.workouts) : todayPlan();
};
const activityLabel = (entry) => T.activityDay(entry) ? formatDate(`${T.activityDay(entry)}T12:00:00`) : "日付不明";

async function updateToday(fields) {
  if (!await saveData({ ...data, today: { ...todayOptions(), ...fields, day: localDay(Date.now()) } })) return;
  closeDialog();
  paint();
}

function addSharedDay(next, day) {
  if (!day || !nativeApp || [...data.workouts, ...data.runs].some(entry => T.activityDay(entry) === day) ||
      next.pendingSharedDays.includes(day)) return next;
  return { ...next, pendingSharedDays: [...next.pendingSharedDays, day] };
}

const sharingDays = new Set();
function flushSharedDays() {
  for (const day of committedData.pendingSharedDays) {
    if (sharingDays.has(day)) continue;
    sharingDays.add(day);
    if (nativeApp?.enqueueActivityDay) nativeApp.enqueueActivityDay(day);
    else if (nativeApp) {
      if (day === localDay(Date.now())) nativeApp.recordActivity(day);
      else nativeApp.restoreActivityDays(JSON.stringify([day]));
      globalThis.__repliftActivityDayQueued(day, true);
    }
  }
}

globalThis.__repliftActivityDayQueued = async (day, accepted) => {
  if (accepted && data.pendingSharedDays.includes(day)) await saveData({ ...data, pendingSharedDays: data.pendingSharedDays.filter(value => value !== day) });
  sharingDays.delete(day);
};

function shell() {
  const immersive = ["session", "plan-setup", "plan-preview", "focus"].includes(view);
  document.body.dataset.screen = view;
  $(".topbar").hidden = immersive;
  $(".bottom-nav").hidden = immersive;
  const activeId = view === "result" ? "history" : view;
  const links = nav.map(({ id, label, icon: glyph }) =>
    `<a class="nav-item ${id === activeId ? "active" : ""}" href="#${id}" ${id === activeId ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`).join("");
  $(".side-nav").innerHTML = links;
  $(".bottom-nav").innerHTML = links;
  $(".topbar-date").innerHTML = `<a class="mobile-brand brand-lockup" href="#today" aria-label="IGNIDO REP LIFT ホーム"><span class="brand-mark" aria-hidden="true"><img src="icon-192.png" alt="" width="34" height="34"></span><span class="brand-copy"><strong class="brand-product">REP LIFT</strong><small class="brand-name">IGNIDO</small></span></a>`;
  $(".topbar-actions").innerHTML = `<a class="icon-button profile-button" href="#settings" aria-label="設定">${icon("settings")}</a>`;
}

function weeklyCard() {
  const week = T.week(data.workouts, data.runs);
  const target = currentProgram()?.weekdays.length || T.weeklyTarget(data.profile, data.workouts, data.runs);
  const days = ["月", "火", "水", "木", "金", "土", "日"];
  const today = localDay(Date.now());
  return `<section class="week-card card">
    ${section("今週の運動目標", currentProgram() || data.profile.manualDays ? "設定した日数" : "これまでの運動ペースから自動設定")}
    <div class="week-core"><div class="week-ring" style="--progress:${Math.min(100, 100 * week.count / target)}%"><span><strong>${week.count}</strong><small> / ${target}日</small></span></div>
    <p>${week.count >= target ? "今週の目標を達成" : `あと <strong>${target - week.count}日</strong> で達成`}<small>${week.minutes}分の運動${week.distance > 0 ? ` · ${number(week.distance, 2)} km` : ""}</small></p></div>
    <div class="week-days" aria-label="今週の運動日">${week.sessions.map((day, index) =>
      `<div class="week-day ${day.count ? "done" : ""} ${day.date === today ? "current" : ""}" aria-label="${days[index]}曜日 ${day.count ? "運動あり" : "運動なし"}"><span>${days[index]}</span><b aria-hidden="true">${day.count ? icon("check") : "·"}</b></div>`).join("")}</div>
  </section>`;
}

function workoutList(items) {
  return items.map((item) => {
    const ex = T.catalog[item.id];
    return `<button type="button" class="exercise-row" data-action="detail" data-id="${ex.id}">
    <span class="exercise-name"><strong>${ex.name}</strong><small>${ex.group} · ${C.equipmentLabel(ex.id)}</small></span>
      <span class="exercise-target">${item.target}${unit(ex)} × ${item.sets}${item.weight > 0 ? `<small>${number(item.weight)} kg</small>` : ""}</span>
    </button>`;
  }).join("");
}

function todayView() {
  const draft = activeDraft();
  const slot = todayProgramSlot();
  const plan = slot ? displayedPlan() : null;
  const first = plan?.items[0];
  const start = draft ? button("再開", "resume-session", { kind: "primary", glyph: "play" })
    : first ? button("今日のメニューを開始", "start-plan", { kind: "primary", glyph: "play" })
    : button("部位を選んで始める", "focus-setup", { kind: "primary", glyph: "play" });
  return `${titleBlock("今日", formatDate(Date.now()))}
    <div class="dashboard-grid">
      <article class="today-start">
        <h2>${draft ? escape(draft.title) : first ? escape(plan.title) : "筋トレを始める"}</h2>
        ${draft ? `<p>${loggedSets(draft)}セット記録済み · ${T.catalog[currentItem(draft).id].name}</p>`
          : first ? `<p>${plan.items.length}種目 · 約${Math.ceil(plan.estimatedSeconds / 60)}分 <span>最初は${T.catalog[first.id].name}</span></p>` : ""}
        <div class="action-row">${start}${linkButton("ランを計測", "run", "run")}</div>
        ${first && !draft ? button("今日の条件", "today-options", { kind: "ghost", glyph: "edit" }) : ""}
      </article>
      ${adjustmentsCard()}
      ${weeklyCard()}
      ${coachCard()}
      ${plan?.items.length ? `<section class="workout-card card">${section("今日の種目", `セット間の休憩 ${compactSeconds(plan.rest)}`)}<div class="exercise-list">${workoutList(plan.items)}</div></section>` : ""}
      ${globalThis.RepLiftLink?.card("today") ?? ""}
    </div>`;
}

function libraryItems() {
  const query = libraryQuery.trim().toLowerCase();
  const exercises = C.availableExercises({ ...coachProfile(), regionMode: "prefer" });
  const list = exercises.filter(exercise => [exercise.name, exercise.group, C.equipmentLabel(exercise.id)].some(item => item.toLowerCase().includes(query)));
  if (!list.length) return empty("search", "見つかりませんでした", "種目名や鍛えたい部位を変えて検索してください。");
  return list.map((ex) => `<article class="library-item"><span class="tile-icon">${icon(ex.unit === "sec" ? "clock" : "train")}</span><div><h3>${ex.name}</h3><small>${ex.group} · ${C.equipmentLabel(ex.id)}</small></div><div class="action-row">${button("やり方", "detail", { kind: "ghost", extra: `data-id="${ex.id}"` })}${button("記録", "single", { extra: `data-id="${ex.id}"` })}</div></article>`).join("");
}

function trainView() {
  return `${titleBlock("筋トレ", "")}
  <div class="subgrid">
    <section class="today-start">${section("今日の筋トレ")}
    <div class="action-row train-start">${activeDraft() ? button("再開", "resume-session", { kind: "primary", glyph: "play" }) : button("部位を選んで始める", "focus-setup", { kind: "primary", glyph: "play" })}</div>
    <div class="direct-exercises">${["pushup", "squat", "crunch", "plank"].map(id => button(T.catalog[id].name, "single", { kind: "ghost", extra: `data-id="${id}"` })).join("")}</div></section>
    ${routinesCard()}
    <section class="card">${section("種目を選ぶ")}<label class="field"><span>種目・部位を検索</span><input id="library-search" type="search" value="${escape(libraryQuery)}" placeholder="例：脚、ランジ" autocomplete="off"></label><div class="library-grid" id="library-items">${libraryItems()}</div></section>
  </div>`;
}

function beginSession(plan, single = false) {
  if (!plan?.items.length) return false;
  if (activeDraft()) return openDialog("進行中のトレーニング", `<p>進行中のセットを続けるか、新しいセッションに切り替えられます。</p>
    <div class="dialog-actions">${button("続ける", "resume-session", { kind: "primary" })}${button("新しく始める", "replace-session")}</div>`, () => startSession(plan, single));
  return startSession(plan, single);
}

async function startSession(plan, single) {
  const started = Date.now();
  const draft = {
    id: newId(), title: plan.title, items: plan.items.map(item => ({ ...item })), rest: plan.rest, readiness: plan.readiness, equipment: plan.equipment,
    devices: plan.devices, regions: plan.regions, regionMode: plan.regionMode, single,
    ...C.reference(plan),
    ...(plan.programId || plan.routineId ? { plannedSetCount: plan.items.reduce((total, item) => total + item.sets, 0) } : {}),
    started, activityDay: localDay(started), index: 0, sets: [], count: 0, weight: plan.items[0]?.weight || 0,
    elapsedStart: null, restUntil: null, reviewing: false, activeMilliseconds: 0,
  };
  if (!await saveData({ ...data, draft })) return;
  activeMilliseconds = 0;
  lastSetCommit = -Infinity;
  sessionTick = 0;
  closeDialog();
  go("session");
}

function singleSession(id) {
  const ex = T.catalog[id];
  if (!ex) return;
  const profile = dayProfile();
  const readiness = todayReadiness();
  const { target, weight } = T.exerciseTarget(id, profile, readiness, data.workouts);
  const equipment = T.available(profile).some((item) => item.id === id) ? profile.equipment : ex.equipment;
  beginSession({ title: ex.name, readiness, equipment, rest: 45, items: [{ id, sets: 1, target, weight }] }, true);
}

const currentItem = (draft) => draft.items[draft.index];
const currentGroup = (draft) => draft.sets[draft.index] ?? [];
const counterValue = (draft) => draft.count + (draft.elapsedStart ? Math.max(0, Math.floor((Date.now() - draft.elapsedStart) / 1000)) : 0);
const plannedSets = (draft) => draft.items.reduce((sum, item) => sum + item.sets, 0);
const loggedSets = (draft) => draft.sets.reduce((sum, group) => sum + (group?.length ?? 0), 0);
const setCommitKey = (draft) => `${draft.id}:${draft.index}:${currentGroup(draft).length}`;
const cameraSetKey = (draft) => `${currentItem(draft).id}:${setCommitKey(draft)}`;

function cameraWorkoutSets(draft) {
  const sets = [];
  for (let group = draft.index; group < draft.items.length; group += 1) {
    const item = draft.items[group];
    if (!nativeApp?.supportsCameraRepCount?.(item.id)) break;
    const first = draft.sets[group]?.length ?? 0;
    const remaining = Math.max(group === draft.index ? 1 : 0, item.sets - first);
    for (let index = first; index < first + remaining && sets.length < 120; index += 1) {
      sets.push({ setKey: `${item.id}:${draft.id}:${group}:${index}`, exercise: item.id, target: item.target, restSeconds: draft.rest, group });
    }
    if (draft.single || sets.length === 120) break;
  }
  return sets;
}

async function updateDraft(fields, render = true, addedMilliseconds = 0) {
  const draft = activeDraft();
  if (!draft) return false;
  const elapsed = (draft.activeMilliseconds ?? 0) + activeMilliseconds + addedMilliseconds;
  activeMilliseconds = 0;
  if (!await saveData({ ...data, draft: { ...draft, ...fields, activeMilliseconds: elapsed } })) return false;
  if (render && view === "session" && activeDraft()?.id === draft.id) paint();
  return true;
}

let cameraResultQueue = Promise.resolve();
function receiveCameraRepResult() {
  cameraResultQueue = cameraResultQueue.then(applyCameraRepResult, applyCameraRepResult);
  return cameraResultQueue;
}

async function applyCameraRepResult() {
  if (!database) return;
  const value = nativeApp?.getCameraRepResult?.();
  if (!value) return;
  const { id, setKey, count, sets, activeMilliseconds: cameraTime } = JSON.parse(value);
  if (typeof id !== "string" || !id) return;
  const draft = activeDraft();
  if (Array.isArray(sets)) {
    await applyCameraWorkoutResult(draft, id, sets, cameraTime);
    return;
  }
  const validSet = draft && !draft.reviewing && cameraSetKey(draft) === setKey
    && Number.isSafeInteger(count) && count >= 1 && count <= 9999;
  if (!validSet || draft.lastCameraResultId === id) {
    nativeApp?.acknowledgeCameraRepResult?.(id);
    return;
  }
  const duration = Number.isSafeInteger(cameraTime) && cameraTime > 0 ? cameraTime : 0;
  if (!await updateDraft({ count, countEdited: true, lastCameraResultId: id }, view === "session", duration)) return;
  nativeApp?.acknowledgeCameraRepResult?.(id);
  if (view === "session") notify(`カメラで数えた${count}回を入力しました。`);
}

async function applyCameraWorkoutResult(draft, id, measured, time) {
  const queue = draft && !draft.reviewing && draft.lastCameraResultId !== id ? cameraWorkoutSets(draft) : [];
  const isValid = measured.length > 0 && measured.length <= queue.length && measured.every((set, index) =>
    set?.setKey === queue[index].setKey && Number.isSafeInteger(set.count) && set.count >= 1 && set.count <= 9999);
  if (isValid) {
    const sets = [...draft.sets];
    for (let index = 0; index < measured.length; index += 1) {
      const { exercise, group } = queue[index];
      const item = draft.items[group];
      const key = T.catalog[exercise].unit === "sec" ? "seconds" : "reps";
      const set = { [key]: measured[index].count, weight: T.catalog[exercise].load ? (group === draft.index ? draft.weight : item.weight) : 0 };
      if (index === 0 && Object.hasOwn(effortNames, draft.setEffort)) set.effort = draft.setEffort;
      sets[group] = [...(sets[group] ?? []), set];
    }
    const last = queue[measured.length - 1];
    const nextGroup = !draft.single && sets[last.group].length >= draft.items[last.group].sets ? last.group + 1 : last.group;
    const done = nextGroup >= draft.items.length || draft.single;
    const index = done ? last.group : nextGroup;
    const duration = Number.isSafeInteger(time) && time > 0 ? time : 0;
    if (!await updateDraft({ sets, index, count: 0, countEdited: false, setEffort: null, elapsedStart: null, restUntil: null,
      reviewing: done, weight: index === draft.index ? draft.weight : draft.items[index].weight ?? 0, lastCameraResultId: id },
    view === "session", duration)) return;
    if (view === "session") notify(`カメラの${measured.length}セットを途中記録に反映しました。`);
  }
  nativeApp?.acknowledgeCameraRepResult?.(id);
}

async function openCameraSession(batch) {
  if (view !== "session") return;
  await receiveCameraRepResult();
  const draft = activeDraft();
  if (view !== "session" || !draft || draft.reviewing || (draft.restUntil ?? 0) > Date.now()) return;
  const { id, target } = currentItem(draft);
  if ((batch || id === "plank" || data.cameraHandsFree) && nativeApp?.openCameraWorkout) {
    const queue = cameraWorkoutSets(draft);
    const sets = batch ? queue : queue.slice(0, 1);
    if (sets.length) nativeApp.openCameraWorkout(JSON.stringify({ sets: sets.map(({ group, ...set }) => set),
      sounds: data.cameraSounds === true, handsFree: data.cameraHandsFree }));
  } else {
    nativeApp?.openCameraRepCount?.(id, cameraSetKey(draft), target, data.cameraSounds === true);
  }
}
globalThis.__repliftCameraRepResult = receiveCameraRepResult;

function sessionView() {
  const draft = activeDraft();
  if (!draft) return trainView();
  if (draft.reviewing) return reviewView(draft);
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  const activeSets = currentGroup(draft);
  const logged = loggedSets(draft);
  const resting = Boolean(draft.restUntil && draft.restUntil > Date.now());
  const actual = counterValue(draft);
  const canUseCamera = nativeApp?.supportsCameraRepCount?.(ex.id);
  const next = activeSets.length + 1 < item.sets ? `同じ種目のセット ${activeSets.length + 2}` : T.catalog[draft.items[draft.index + 1]?.id]?.name;
  return `<div class="work-screen-head">${button("筋トレに戻る", "leave-session", { kind: "ghost" })}
    ${button("終了・保存", "review", { glyph: "check" })}</div>
    <div class="subgrid session-grid">
      <section class="card session-stage">
        <div class="session-context"><span>${escape(draft.title)}</span><span>${logged} / ${plannedSets(draft)} セット</span></div>
        ${section(ex.name, `セット ${activeSets.length + 1} · ${ex.group}`)}
        <p class="session-next">次 <strong>${next ? escape(next) : "記録の確認"}</strong></p>
        <div class="set-reference"><div><span>目安</span><strong>${number(item.target)}${unit(ex)}</strong></div>
          <div><span>前回${ex.load ? "・同重量" : ""}</span><strong id="set-previous">—</strong></div>
          <div><span>自己ベスト</span><strong id="set-best">—</strong></div>
        </div>
        ${resting ? `<div class="rest-box"><span>${icon("clock")}セット間の休憩</span><strong id="rest-left">${R.formatTime(Math.ceil((draft.restUntil - Date.now()) / 1000))}</strong>
          <div class="rest-adjustments">
            ${button("−15秒", "adjust-rest", { extra: 'data-delta="-15" aria-label="休憩を15秒短くする"' })}
            ${button("＋15秒", "adjust-rest", { extra: 'data-delta="15" aria-label="休憩を15秒長くする"' })}
            ${button("休憩を終了", "skip-rest", { kind: "primary" })}
          </div></div>` : `
          <div class="set-entry">
            <label class="field count-field"><span>実際の${ex.unit === "sec" ? "秒数" : "回数"}</span><input id="count-input" type="number" inputmode="numeric" min="1" max="9999" step="1" placeholder="${item.target}" value="${actual || (draft.countEdited ? "0" : "")}" ${draft.elapsedStart ? "disabled" : ""}></label>
            ${ex.load ? `<label class="field count-field"><span>使用重量（kg）</span><input id="weight-input" type="number" inputmode="decimal" min="0" max="500" step="0.1" value="${escape(draft.weight)}"></label>` : ""}
          </div>
          ${ex.unit === "sec" ? `<div class="action-row set-timer">${button(draft.elapsedStart ? "タイマーを停止" : "タイマー開始", "set-timer", { glyph: "clock" })}${draft.elapsedStart
            ? '<output id="rep-count" aria-label="経過秒数">' + actual + '</output>秒'
            : canUseCamera ? button("カメラで計る", "camera-reps", { glyph: "camera" }) : ""}</div>` : ""}
          <label class="set-effort"><span>セットのきつさ</span><select id="set-effort" aria-label="セットのきつさ"><option value="">あとで選ぶ</option>${Object.entries(effortNames).map(([id, name]) =>
            `<option value="${id}" ${draft.setEffort === id ? "selected" : ""}>${name}</option>`).join("")}</select></label>
          <div class="set-commit">
            ${button(actual || draft.countEdited || draft.elapsedStart ? "実績を記録" : `${item.target}${unit(ex)}できた`, "log-set", { kind: "primary", glyph: "check", extra: `data-key="${escape(setCommitKey(draft))}"` })}
            <span id="set-delta" class="chip active" hidden></span>
          </div>
          ${canUseCamera ? `<div class="camera-actions">
            ${ex.unit === "reps" ? button("カメラで数える", "camera-reps", { glyph: "camera" }) : ""}
            ${nativeApp?.openCameraWorkout && !draft.single && !draft.elapsedStart && cameraWorkoutSets(draft).length > 1
              ? button("カメラで続けて計測", "camera-workout", { glyph: "layers" }) : ""}</div>` : ""}
          ${ex.unit === "reps" ? `<details class="rep-adjustments"><summary>1回ずつ数える</summary><div class="action-row">
          ${button("−1回", "adjust-count", { extra: 'data-delta="-1" aria-label="1回減らす"' })}
          ${button("＋1回", "adjust-count", { extra: 'data-delta="1" aria-label="1回増やす"' })}</div></details>` : ""}`}
        <details class="session-cues">
          <summary>フォームのポイント</summary><ul class="cue-list">${ex.cues.map((cue) => `<li>${escape(cue)}</li>`).join("")}</ul>
        </details>
        <div class="action-row movement-actions">
          ${button("セットを追加", "add-set", { kind: "ghost", glyph: "add" })}
          ${button("種目を追加", "add-exercise", { kind: "ghost", glyph: "add" })}
          ${sessionAlternatives(draft).length ? button("種目を変更", "replace-exercise", { kind: "ghost", glyph: "refresh" }) : ""}
          ${button("種目をスキップ", "skip-exercise", { kind: "ghost" })}
        </div>
      </section>
      <section class="card">
        ${section("このセッション")}
        ${logged ? setLog(draft) : '<p class="form-note">完了したセットがここに並びます。</p>'}
        <div class="action-row">${logged ? button("直前のセットを取り消す", "undo-set", { kind: "ghost" }) : ""}${button("セッションを破棄", "discard-session", { kind: "ghost" })}</div>
      </section>
    </div>`;
}

function setLog(draft) {
  return `<div class="set-log">${draft.items.map((entry, group) => {
    const ex = T.catalog[entry.id];
    return (draft.sets[group] ?? []).map((set, index) => `<div class="record-row"><span class="record-content">
      <strong>${ex.name}</strong><small>${index + 1}セット目 · ${set.reps ?? set.seconds}${unit(ex)}${ex.load ? ` · ${number(set.weight ?? 0)} kg` : ""}</small></span>
      ${button("修正", "edit-set", { kind: "ghost", extra: `data-group="${group}" data-index="${index}" aria-label="${ex.name}の${index + 1}セット目を修正"` })}</div>`).join("");
  }).join("")}</div>`;
}

function updateSetBest(draft = activeDraft()) {
  const latest = $("#set-previous");
  const best = $("#set-best");
  const delta = $("#set-delta");
  if (!latest || !best || !draft || view !== "session") return;
  const ex = T.catalog[currentItem(draft).id];
  const prior = T.performance(ex.id, data.workouts, draft.weight);
  latest.textContent = prior.latest ? `${number(prior.latest)}${unit(ex)}` : "—";
  best.textContent = prior.best ? `${number(prior.best)}${unit(ex)}` : "—";
  if (!delta) return;
  const countInput = $("#count-input");
  const actual = draft.elapsedStart ? counterValue(draft) : Number(countInput.value);
  const diff = actual - (prior.best ?? 0);
  delta.hidden = !prior.best || diff <= 0;
  if (!delta.hidden) delta.textContent = `+${diff}${unit(ex)}`;
  $('[data-action="log-set"] span').textContent = countInput.value !== "" || draft.countEdited || draft.elapsedStart
    ? "実績を記録" : `${currentItem(draft).target}${unit(ex)}できた`;
}

function validatedSet(ex, value, weight) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 9999) {
    notify("1以上の回数または秒数を入力してください。");
    return null;
  }
  if (ex.load && (!Number.isFinite(weight) || weight < 0 || weight > 500 || Math.abs(weight * 10 - Math.round(weight * 10)) > 1e-7)) {
    notify("使用重量は0〜500 kgの範囲で、小数第1位まで入力してください。");
    return null;
  }
  return { [ex.unit === "sec" ? "seconds" : "reps"]: value, ...(ex.load ? { weight } : {}) };
}

async function logSet({ key }) {
  const draft = activeDraft();
  if (!draft || draft.reviewing || key !== setCommitKey(draft) || (draft.restUntil ?? 0) > Date.now() ||
      performance.now() - lastSetCommit < 350) return;
  const input = $("#count-input");
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  if (!input) return;
  const value = draft.elapsedStart ? counterValue(draft) : input.value !== "" || draft.countEdited || input.validity.badInput
    ? Number(input.value) : item.target;
  const weight = ex.load ? Number($("#weight-input").value || 0) : 0;
  const set = validatedSet(ex, value, weight);
  if (!set) return;
  if (Object.hasOwn(effortNames, draft.setEffort)) set.effort = draft.setEffort;
  const sets = [...draft.sets];
  sets[draft.index] = [...currentGroup(draft), set];
  const next = !draft.single && sets[draft.index].length >= item.sets ? draft.index + 1 : draft.index;
  const ended = next >= draft.items.length;
  const index = Math.min(next, draft.items.length - 1);
  if (await updateDraft({
    sets, index, count: 0, countEdited: false, elapsedStart: null,
    setEffort: null,
    weight: index === draft.index ? weight : draft.items[index].weight || 0,
    reviewing: ended,
    restUntil: ended ? null : Date.now() + draft.rest * 1000,
  })) lastSetCommit = performance.now();
}

function skipExercise() {
  const draft = activeDraft();
  const next = draft.index + 1;
  if (next >= draft.items.length) return updateDraft({ reviewing: true, elapsedStart: null, restUntil: null });
  return updateDraft({ index: next, count: 0, countEdited: false, setEffort: null, elapsedStart: null, weight: draft.items[next].weight || 0, restUntil: null });
}

function undoSet() {
  const draft = activeDraft();
  const index = draft.sets.findLastIndex((group) => group?.length);
  if (index < 0) return;
  const sets = [...draft.sets];
  sets[index] = [...sets[index]];
  const last = sets[index].pop();
  return updateDraft({ sets, index, count: last.reps ?? last.seconds, countEdited: true, setEffort: last.effort ?? null,
    weight: last.weight ?? 0, reviewing: false, elapsedStart: null, restUntil: null });
}

function availableSessionExercises(draft) {
  if (!draft.devices) return T.available({ equipment: draft.equipment });
  return C.availableExercises({ ...coachProfile(), devices: draft.devices, regions: draft.regions, regionMode: draft.regionMode });
}

function sessionAlternatives(draft) {
  const allowed = new Set(availableSessionExercises(draft).map(ex => ex.id));
  return T.alternatives(currentItem(draft).id, draft.equipment).filter(ex => allowed.has(ex.id));
}

function replaceExercise() {
  const draft = activeDraft();
  const choices = sessionAlternatives(draft);
  openDialog("種目を変更", `<div class="replacement-list">${choices.map((ex) => `<div class="record-row">
    <span class="record-content"><strong>${ex.name}</strong><small>${C.equipmentLabel(ex.id)}</small></span>
    ${button("選ぶ", "use-exercise", { kind: "ghost", extra: `data-id="${ex.id}" aria-label="${ex.name}に変更"` })}</div>`).join("")}</div>`);
}

async function useExercise(id) {
  const draft = activeDraft();
  const current = currentItem(draft);
  if (!sessionAlternatives(draft).some((ex) => ex.id === id)) return;
  const profile = { ...data.profile, equipment: draft.equipment };
  const { target, weight } = T.exerciseTarget(id, profile, draft.readiness, data.workouts);
  const sets = [...draft.sets];
  const items = [...draft.items];
  const completed = currentGroup(draft).length;
  const next = { id, target, weight, sets: Math.max(1, current.sets - completed) };
  let index = draft.index;
  if (completed) {
    items[index] = { ...current, plannedSets: current.plannedSets ?? current.sets, sets: completed };
    index += 1;
    items.splice(index, 0, next);
    sets.splice(index, 0, []);
  } else {
    items[index] = next;
  }
  if (await updateDraft({ items, sets, index, count: 0, countEdited: false, setEffort: null, weight, elapsedStart: null })) closeDialog();
}

function addSet() {
  const draft = activeDraft();
  if (!draft) return;
  const items = [...draft.items];
  const current = currentItem(draft);
  items[draft.index] = { ...current, plannedSets: current.plannedSets ?? current.sets,
    sets: Math.max(current.sets + 1, currentGroup(draft).length + 1) };
  return updateDraft({ items, single: false, reviewing: false });
}

function addExercise() {
  const draft = activeDraft();
  if (!draft) return;
  const allowed = availableSessionExercises(draft);
  openDialog("種目を追加", `<form data-form="add-exercise"><label class="field"><span>種目</span>
    <select name="exercise">${allowed.map(ex => `<option value="${ex.id}">${ex.name}（${C.equipmentLabel(ex.id)}）</option>`).join("")}</select></label>
    <div class="dialog-actions"><button class="button primary" type="submit">追加する</button></div></form>`);
}

async function appendExercise(form) {
  const draft = activeDraft();
  const id = new FormData(form).get("exercise");
  const ex = T.catalog[id];
  if (!draft || !ex || !availableSessionExercises(draft).some(item => item.id === id)) return;
  const { target, weight } = T.exerciseTarget(id, { ...data.profile, equipment: draft.equipment }, draft.readiness, data.workouts);
  const items = [...draft.items, { id, target, weight, sets: 1 }];
  const fields = draft.reviewing ? { index: items.length - 1, count: 0, weight, countEdited: false, setEffort: null, reviewing: false } : {};
  if (await updateDraft({ items, single: false, ...fields })) closeDialog();
}

function editSet(group, index) {
  const draft = activeDraft();
  const ex = T.catalog[draft?.items[group]?.id];
  const set = draft?.sets[group]?.[index];
  if (!ex || !set) return;
  openDialog(`${ex.name}のセットを修正`, `<form data-form="edit-set">
    <input type="hidden" name="group" value="${group}"><input type="hidden" name="index" value="${index}">
    <div class="form-grid"><label class="field"><span>${ex.unit === "sec" ? "秒数" : "回数"}</span>
    <input name="value" type="number" inputmode="numeric" min="1" max="9999" value="${set.reps ?? set.seconds}" required></label>
    ${ex.load ? `<label class="field"><span>使用重量（kg）</span><input name="weight" type="number" inputmode="decimal" min="0" max="500" step="0.1" value="${set.weight ?? 0}" required></label>` : ""}
    ${select("effort", "セットのきつさ", { "": "あとで選ぶ", ...effortNames }, set.effort ?? "")}</div>
    <div class="dialog-actions"><button class="button primary" type="submit">修正を保存</button>${button("戻る", "close")}</div></form>`);
}

async function saveSetEdit(form) {
  const draft = activeDraft();
  const fields = new FormData(form);
  const group = Number(fields.get("group"));
  const index = Number(fields.get("index"));
  const original = draft?.sets[group]?.[index];
  if (!original) return;
  const set = validatedSet(T.catalog[draft.items[group].id], Number(fields.get("value")), Number(fields.get("weight")));
  if (!set) return;
  const effort = fields.get("effort");
  if (Object.hasOwn(effortNames, effort)) set.effort = effort;
  const sets = [...draft.sets];
  sets[group] = [...sets[group]];
  sets[group][index] = set;
  if (await updateDraft({ sets }, false)) {
    closeDialog();
    paint();
  }
}

function reviewView(draft) {
  const count = loggedSets(draft);
  return `${titleBlock("筋トレを保存", `${escape(draft.title)} · ${count}セット`)}
    <section class="card review-card">${section("今日のきつさは？", "今後の予定の調整に使います。")}
      ${count ? `${setLog(draft)}<form data-form="save-workout"><fieldset class="effort"><legend>運動のきつさ</legend><div class="segmented">
        <label><input type="radio" name="effort" value="easy"><span>余裕があった</span></label>
        <label><input type="radio" name="effort" value="normal" checked><span>ちょうどいい</span></label>
        <label><input type="radio" name="effort" value="hard"><span>きつかった</span></label>
      </div></fieldset><div class="action-row"><button class="button primary" type="submit">${icon("check")}保存する</button>
      ${button("セットを追加", "add-set", { kind: "ghost", glyph: "add" })}${button("種目を追加", "add-exercise", { kind: "ghost", glyph: "add" })}</div></form>`
      : `${empty("train", "記録済みのセットがありません", "1セットから保存できます。")}<div class="action-row">${button("セットに戻る", "back-session", { kind: "primary" })}${button("セッションを破棄", "discard-session", { kind: "ghost" })}</div>`}
    </section>`;
}

async function saveWorkout(form) {
  const draft = activeDraft();
  if (!draft || loggedSets(draft) < 1) return;
  const entry = {
    id: draft.id, date: new Date(draft.started).toISOString(), activityDay: draft.activityDay, title: draft.title,
    duration: Math.max(1, Math.floor(((draft.activeMilliseconds ?? 0) + activeMilliseconds) / 1000)),
    readiness: draft.readiness, effort: new FormData(form).get("effort"),
    ...C.reference(draft),
    rest: draft.rest,
    items: draft.items.flatMap((item, index) => {
      const sets = draft.sets[index] ?? [];
      if (!sets.length) return [];
      const [first] = sets;
      const singleWeight = sets.every((set) => (set.weight ?? 0) === (first.weight ?? 0));
      return [{ id: item.id, sets, planned: { sets: item.plannedSets ?? item.sets, target: item.target,
        weight: singleWeight ? (first.weight ?? 0) : (item.weight ?? 0) } }];
    }),
  };
  if (data.workouts.some(({ id }) => id === entry.id)) return;
  const comparison = T.compareWorkout(entry, data.workouts, { ...data.profile, equipment: draft.equipment });
  const next = adaptedData(addSharedDay({ ...data, workouts: [...data.workouts, entry], draft: null }, entry.activityDay));
  const changes = next.adjustments !== data.adjustments ? next.adjustments.changes : [];
  if (!await saveData(next)) return;
  flushSharedDays();
  activeMilliseconds = 0;
  result = { kind: "workout", title: entry.title, subtitle: `${entry.items.length}種目 · ${entry.items.reduce((total, item) => total + item.sets.length, 0)}セット`,
    comparison, changes };
  go("result");
}

const gpsLabels = {
  off: "GPS オフ", searching: "位置情報を取得中", active: "GPS で計測中", weak: "GPS の精度が低い",
  unavailable: "GPS を利用できません", denied: "位置情報の許可がありません", error: "GPS に接続できません",
};

const runIntervalNames = { run: "走る", walk: "歩く" };

function runOptions() {
  const practiceNames = { free: "自由に走る", walkRun: "ウォーク＆ラン", custom: "区間を組む" };
  const goals = [[null, null, "目標なし"], ...[600, 1200, 1800].map(seconds => [seconds, null, `${seconds / 60}分`]),
    ...[3000, 5000].map(meters => [null, meters, `${meters / 1000} km`])];
  return `<fieldset class="field run-options"><legend>練習メニュー</legend>
    <div class="segmented">${Object.entries(practiceNames).map(([id, label]) =>
      button(label, "run-practice", { extra: `data-practice="${id}" aria-pressed="${runPractice === id}"` })).join("")}</div>
  </fieldset>
  ${runPractice === "free" ? `<fieldset class="field run-options"><legend>目標</legend><div class="segmented">
    ${goals.map(([seconds, meters, label]) => button(label, "run-goal", {
      extra: `data-seconds="${seconds ?? 0}" data-meters="${meters ?? 0}" aria-pressed="${seconds === selectedRunGoal && meters === selectedRunDistance}"`,
    })).join("")}</div>
    ${selectedRunDistance && !gpsMode ? '<p class="form-note">最後に距離を入力すると達成を確認できます。</p>' : ""}
  </fieldset>` : ""}
  ${runPractice === "walkRun" ? '<p class="run-plan-note">1分走る → 1分歩く × 8周（計16分）</p>' : ""}
  ${runPractice === "custom" ? customRunOptions() : ""}`;
}

function customRunOptions() {
  return `<fieldset class="field run-options run-interval-editor"><legend>区間の順番</legend>
    <ol class="run-step-list">${customIntervals.steps.map(({ type, seconds }, index) => `<li class="run-step">
      <span class="run-step-number">${index + 1}</span>
      <select aria-label="区間 ${index + 1}の種類" data-run-step-type="${index}">${Object.entries(runIntervalNames).map(([id, label]) =>
        `<option value="${id}" ${id === type ? "selected" : ""}>${label}</option>`).join("")}</select>
      <div class="run-step-time"><input aria-label="区間 ${index + 1}の秒数" data-run-step-seconds="${index}" type="number" inputmode="numeric"
        min="5" max="3600" step="1" value="${Number.isFinite(seconds) ? seconds : ""}" required><span>秒</span></div>
      ${button("削除", "run-remove-step", { kind: "ghost", extra: `data-index="${index}" aria-label="区間 ${index + 1}を削除" ${customIntervals.steps.length === 1 ? "disabled" : ""}` })}
    </li>`).join("")}</ol>
    <div class="run-step-actions">
      ${button("区間を追加", "run-add-step", { glyph: "add", extra: customIntervals.steps.length >= R.maxIntervalSteps ? "disabled" : "" })}
      <label class="run-rounds"><span>繰り返す周数</span><input id="run-rounds" type="number" inputmode="numeric" min="1"
        max="${R.maxIntervalRounds}" step="1" value="${Number.isFinite(customIntervals.rounds) ? customIntervals.rounds : ""}" required></label>
    </div>
    <p class="run-interval-error" id="run-interval-error" role="alert" hidden></p>
  </fieldset>`;
}

function startSelectedRun() {
  const intervalPlan = runPractice === "walkRun" ? R.walkRunPlan : runPractice === "custom" ? R.intervalPlan(customIntervals) : null;
  if (runPractice === "custom" && !intervalPlan) {
    const invalid = $(".run-interval-editor input:invalid");
    const error = $("#run-interval-error");
    error.textContent = invalid?.id === "run-rounds" ? `周数は1〜${R.maxIntervalRounds}で入力してください。` : "区間の長さは5〜3600秒で入力してください。";
    error.hidden = false;
    invalid?.focus();
    return;
  }
  tracker.start({ gps: gpsMode, intervalPlan, goalSeconds: runPractice === "free" ? selectedRunGoal : null,
    goalMeters: runPractice === "free" ? selectedRunDistance : null });
}

function runIntervalPanel() {
  return `<div class="run-interval" id="run-interval">
    <div id="run-interval-now" aria-live="polite"></div>
    <strong id="run-interval-time"></strong>
    <div id="run-interval-next"></div>
  </div>`;
}

function runView() {
  const phase = runState.phase;
  const moving = phase === "running" || phase === "paused";
  const locked = phase !== "idle";
  const goal = R.timeGoal(runState.goalSeconds);
  const meters = R.distanceGoal(runState.goalMeters);
  const statusGoal = goal ? `時間目標 ${goal / 60}分` : meters ? `距離目標 ${meters / 1000} km` : "";
  const quickStart = !locked && runPractice !== "custom";
  const controls = `<div class="action-row run-actions">
    ${phase === "starting" ? button("計測を準備中", "start-run", { kind: "primary", glyph: "clock", extra: "disabled" })
      : phase === "running" ? button("一時停止", "pause-run", { kind: "primary", glyph: "clock" })
      : phase === "paused" ? button("計測を再開", "resume-run", { kind: "primary", glyph: "play" })
      : button(phase === "finished" ? "記録を確認する" : "計測を始める", phase === "finished" ? "review-run" : "start-run", { kind: "primary", glyph: "play" })}
    ${moving ? button("終了・保存", "finish-run", { glyph: "check" }) : ""}
    ${phase === "finished" ? button("この計測を破棄", "discard-run", { kind: "ghost" }) : ""}
  </div>`;
  return `${titleBlock("ランニング", "", button("手入力で記録", "manual-run", { glyph: "edit" }))}
  <div class="subgrid">
    <section class="card run-stage">
      ${!locked ? `<div class="segmented run-modes" role="group" aria-label="計測モード">
        ${button("屋外 GPS", "run-mode", { glyph: "pin", extra: `data-mode="gps" aria-pressed="${gpsMode}"` })}
        ${button("タイマーのみ", "run-mode", { glyph: "clock", extra: `data-mode="timer" aria-pressed="${!gpsMode}"` })}
      </div>` : ""}
      <div class="run-status" role="status" id="run-status"></div>
      ${quickStart ? controls : ""}
      ${!locked ? runOptions() : ""}
      ${runState.interval ? runIntervalPanel() : ""}
      ${quickStart ? "" : controls}
      ${statusGoal ? `<div><p class="run-split">${statusGoal} <strong id="run-goal-status"></strong></p>
        <progress id="run-goal-progress" class="session-progress" aria-label="${statusGoal}の進捗" max="${goal ?? meters}" value="0"></progress></div>` : ""}
      <div class="metric-grid">
        <div class="metric"><span>計測時間</span><strong id="run-time">00:00</strong></div>
        <div class="metric"><span>距離</span><strong id="run-distance">0.00</strong><small>km</small></div>
        <div class="metric"><span>平均ペース</span><strong id="run-pace">—</strong><small>/km</small></div>
      </div>
      <p class="run-split" id="run-split" hidden>最新1kmラップ <strong></strong></p>
    </section>
    <section class="card">${section("ランの自己ベスト", "ペースは1 km以上のランで比較します。")}
    ${runBests(T.bests([], data.runs).run)}
    <div class="action-row">${linkButton("記録を見る", "history", "history")}</div></section>
  </div>`;
}

function updateRun() {
  if (!$("#run-time")) return;
  $("#run-time").textContent = R.formatTime(runState.seconds);
  $("#run-distance").textContent = runState.distanceKm.toFixed(2);
  $("#run-pace").textContent = runState.paceSeconds ? R.formatPace(runState.paceSeconds) : "—";
  const goal = R.timeGoal(runState.goalSeconds);
  const meters = R.distanceGoal(runState.goalMeters);
  const goalStatus = $("#run-goal-status");
  if (goalStatus && (goal || meters)) {
    const current = goal ? runState.seconds : runState.distanceMeters;
    const remaining = Math.max(0, (goal ?? meters) - current);
    const message = meters && runState.source === "manual" && runState.phase !== "starting" ? "保存時に距離を入力"
      : !remaining ? "目標達成" : goal ? `あと ${R.formatTime(remaining)}`
      : remaining < 1000 ? `あと ${remaining} m` : `あと ${(Math.ceil(remaining / 10) / 100).toFixed(2)} km`;
    if (goalStatus.textContent !== message) goalStatus.textContent = message;
    $("#run-goal-progress").value = Math.min(goal ?? meters, current);
  }
  const interval = runState.interval;
  if (interval && $("#run-interval")) {
    const current = interval.complete ? "区間練習完了" : `区間 ${interval.index}/${interval.total}　${runIntervalNames[interval.type]}`;
    const next = interval.complete ? "ここから自由に走れます" : `次は${runIntervalNames[interval.nextType] ?? "自由走"}`;
    if ($("#run-interval-now").textContent !== current) $("#run-interval-now").textContent = current;
    $("#run-interval-time").textContent = interval.complete ? "" : R.formatTime(interval.remainingSeconds);
    if ($("#run-interval-next").textContent !== next) $("#run-interval-next").textContent = next;
  }
  const split = $("#run-split");
  split.hidden = !runState.splitPaceSeconds;
  if (!split.hidden) split.querySelector("strong").textContent = R.formatPace(runState.splitPaceSeconds);
  let status = gpsLabels[runState.gps];
  if (runState.phase === "idle") status = gpsMode && runState.canGps
    ? (tracker.isNativeGps ? "画面をロックしても距離と時間を計測できます。" : "GPS計測中は画面を開いてください。")
    : "計測した時間に、あとから距離を入力できます。";
  if (runState.phase === "starting") status = "GPSの準備中";
  if (runState.source === "manual" && runState.phase === "running") status = runState.gps === "off" ? "時間を計測中" : `${status}。時間を計測中`;
  if (runState.phase === "paused") status = runState.recovered
    ? "前回の計測を復元しました。再開または保存できます。"
    : ["unavailable", "denied", "error"].includes(runState.gps) && runState.source === "gps"
      ? `${status}。ここまでを保存できます。` : "一時停止中";
  if (runState.phase === "finished") status = "計測終了。保存前に距離を確認できます。";
  if (runState.gps === "active" && runState.phase === "running" && Number.isFinite(runState.accuracyMeters)) status += ` · 精度 約${Math.round(runState.accuracyMeters)}m`;
  if ($("#run-status").textContent !== status) $("#run-status").textContent = status;
}

function runForm(measured = false) {
  if (measured && runState.phase !== "finished") return;
  const seconds = measured ? Math.max(0, Math.floor(runState.seconds)) : 0;
  const distance = measured ? (Math.round(runState.distanceKm * 1000) / 1000) : "";
  const goal = measured ? R.timeGoal(runState.goalSeconds) : null;
  const meters = measured ? R.distanceGoal(runState.goalMeters) : null;
  openDialog(measured ? "ランを保存" : "ランを手入力", `<form data-form="save-run">
    <input type="hidden" name="measured" value="${measured ? "1" : "0"}">
    <input type="hidden" name="entry_id" value="${escape(measured ? runState.id : newId())}">
    <div class="form-grid">
      <label class="field"><span>時間（分）</span><input name="minutes" type="number" inputmode="numeric" min="0" max="1439" step="1" value="${Math.floor(seconds / 60)}" required></label>
      <label class="field"><span>時間（秒）</span><input name="seconds" type="number" inputmode="numeric" min="0" max="59" step="1" value="${seconds % 60}" required></label>
      <label class="field"><span>距離（km）</span><input name="distance" type="number" inputmode="decimal" min="0" max="500" step="0.001" value="${distance}" placeholder="例：2.5"></label>
    </div>
    ${goal ? `<p class="form-note">時間目標 ${goal / 60}分</p>` : ""}
    ${meters ? `<p class="form-note">距離目標 ${meters / 1000} km</p>` : ""}
    <p class="form-note">${measured && runState.distanceKm > 0 ? "GPS距離は、必要に応じて修正できます。" : "距離がわからないときは時間だけでも保存できます。"}</p>
    <div class="dialog-actions"><button class="button primary" type="submit">${icon("check")}保存する</button>${button("閉じる", "close")}</div>
  </form>`);
}

async function saveRun(form) {
  if (runSaving) return;
  const fields = new FormData(form);
  const duration = Number(fields.get("minutes")) * 60 + Number(fields.get("seconds"));
  const distance = Number(fields.get("distance") || 0);
  const validated = R.manual({ seconds: duration, distanceKm: distance });
  if (!validated) { notify("1秒以上の時間と、有効な距離を入力してください。"); return; }
  const measured = fields.get("measured") === "1";
  const id = fields.get("entry_id");
  if (!id || (measured && (runState.phase !== "finished" || runState.id !== id))) return;
  const existing = data.runs.find((item) => item.id === id);
  if (existing) {
    if (measured) {
      flushSharedDays();
      tracker.acknowledgeSaved(id);
    }
    closeDialog();
    return;
  }
  const gps = measured && runState.source === "gps" && distance > 0 && Math.abs(runState.distanceKm - distance) < 0.00051;
  const goal = measured ? R.timeGoal(runState.goalSeconds) : null;
  const meters = measured ? R.distanceGoal(runState.goalMeters) : null;
  const intervalPlan = measured ? R.intervalPlan(runState.intervalPlan) : null;
  const interval = intervalPlan ? R.intervalAt(intervalPlan, runState.seconds) : null;
  const date = measured ? runState.date : validated.date;
  const entry = { id, date, activityDay: T.activityDay({ activityDay: measured ? runState.activityDay : null, date }),
    duration, distance, source: gps ? "gps" : "manual",
    ...(goal ? { goalSeconds: goal } : {}),
    ...(meters ? { goalMeters: meters } : {}),
    ...(interval ? { intervalPlan, completedIntervals: interval.complete ? interval.total : interval.index - 1 } : {}),
    ...(gps && duration === runState.seconds ? { lapSeconds: runState.lapSeconds ?? [] } : {}) };
  const comparison = T.compareRun(entry, data.runs);
  runSaving = true;
  try {
    if (!await saveData(addSharedDay({ ...data, runs: [...data.runs, entry] }, entry.activityDay))) return;
  } finally {
    runSaving = false;
  }
  flushSharedDays();
  if (measured) tracker.acknowledgeSaved(id);
  result = { ...entry, title: "ランニング", subtitle: `${R.formatTime(duration)}${distance ? ` · ${number(distance, 3)} km` : ""}`, comparison };
  closeDialog();
  go("result");
}

const metric = (label, value, suffix = "") => `<div class="metric"><span>${label}</span><strong>${value}</strong>${suffix ? `<small>${suffix}</small>` : ""}</div>`;
function runBests(run) {
  if (!run.distance && !run.duration) return empty("trophy", "ランの記録はまだありません", "最初に保存したランが自己ベストになります。");
  return `<div class="metric-grid">
  ${metric("最長距離", run.distance ? number(run.distance, 3) : "—", "km")}
  ${metric("最長時間", run.duration ? R.formatTime(run.duration) : "—")}
  ${metric("最速ペース", run.pace ? R.formatPace(run.pace) : "—", "/km")}</div>`;
}

function entryList() {
  const entries = [
    ...(historyFilter !== "runs" ? data.workouts.map((item) => ({ ...item, type: "workout" })) : []),
    ...(historyFilter !== "workouts" ? data.runs.map((item) => ({ ...item, type: "run" })) : []),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));
  return recordRows(entries);
}

function recordRows(entries) {
  if (!entries.length) return empty("history", "記録はまだありません", "筋トレやランを保存すると、ここに並びます。");
  return entries.map((entry) => `<button class="record-row record-button" type="button" data-action="record" data-type="${entry.type}" data-id="${escape(entry.id)}">
    <span class="tile-icon">${icon(entry.type === "run" ? "run" : "train")}</span>
    <span class="record-content"><strong>${entry.type === "run" ? "ランニング" : escape(entry.title || "筋トレ")}</strong><small>${activityLabel(entry)} · ${R.formatTime(entry.duration)}</small></span>
    <b>${entry.type === "run" ? entry.distance ? `${number(entry.distance, 3)} km` : "時間計測" : `${entry.items.reduce((sum, item) => sum + item.sets.length, 0)}セット`}</b>
  </button>`).join("");
}

function exercisesBests(records) {
  return Object.entries(records).map(([id, record]) => {
    const ex = T.catalog[id];
    if (!ex) return "";
    const value = record.seconds ? `${record.seconds}秒` : record.weight ? `${number(record.weight)} kg · ${record.repsByWeight[record.weight]}回` : `${record.reps}回`;
    return `<button class="record-row record-button" type="button" data-action="history-exercise" data-id="${ex.id}"><span class="tile-icon">${icon("train")}</span><span class="record-content"><strong>${ex.name}</strong><small>${ex.group} · 推移を見る</small></span><b>${value}</b></button>`;
  }).join("") || empty("trophy", "筋トレの記録はまだありません", "保存した筋トレから最高のセットを表示します。");
}

function historyView() {
  const records = T.bests(data.workouts, data.runs);
  const tabs = `<div class="segmented records-top-tabs" role="group" aria-label="記録の表示">
    ${[["activity", "履歴"], ["weekly", "週報"], ["trends", "推移"], ["bests", "自己ベスト"]].map(([value, label]) => button(label, "history-tab", {
      kind: historyTab === value ? "primary" : "ghost", extra: `data-value="${value}" aria-pressed="${historyTab === value}"`,
    })).join("")}</div>`;
  const body = historyTab === "weekly" ? weeklyReportView() : historyTab === "trends" ? historyTrendsView() : `<div class="subgrid history-grid">
    <section class="card">
      ${section(historyTab === "activity" ? "運動の履歴" : "筋トレの自己ベスト")}
      ${historyTab === "activity" ? `<div class="filter-row" role="group" aria-label="運動の種類">${[["all", "すべて"], ["workouts", "筋トレ"], ["runs", "ラン"]].map(([value, label]) => `<button class="chip ${historyFilter === value ? "active" : ""}" data-action="history-filter" data-value="${value}" aria-pressed="${historyFilter === value}">${label}</button>`).join("")}</div><div>${entryList()}</div>` : `<div>${exercisesBests(records.exercises)}</div>`}
    </section>
    <div class="stack">${weeklyCard()}<section class="card">${section("ランの自己ベスト")}${runBests(records.run)}</section></div>
  </div>`;
  return `${titleBlock("進捗", "")}<div class="records-workspace">${tabs}${body}</div>`;
}

const dayDisplay = (day, options) => formatDate(`${day}T12:00:00`, options);

function recordChart(rows, format) {
  const maximum = Math.max(1, ...rows.map(({ value }) => value));
  return `<ol class="records-chart">${rows.map(({ day, value }) => `<li><time datetime="${day}">${dayDisplay(day, { month: "numeric", day: "numeric" })}</time>
      <span class="records-chart-track" aria-hidden="true"><i style="width:${Math.max(0, 100 * value / maximum)}%"></i></span>
      <strong>${format(value)}</strong></li>`).join("")}</ol>`;
}

function historyTrendsView() {
  const today = T.localDate();
  const index = recordsModel.activityIndex(data.workouts, data.runs);
  const currentMonth = recordsModel.monthDate(today);
  const month = historyMonth ?? currentMonth;
  const monthCells = recordsModel.monthCalendar(index, month).map((cell) => {
    if (!cell) return '<span aria-hidden="true"></span>';
    const day = Number(cell.day.slice(-2));
    const icons = `<span class="records-day-icons" aria-hidden="true">${cell.workouts ? '<i></i>' : ""}${cell.runs ? '<i class="run"></i>' : ""}</span>`;
    const isToday = cell.day === today ? ' aria-current="date"' : "";
    if (!cell.entries?.length) return `<span class="records-day records-day-empty${isToday ? " today" : ""}"${isToday}>${day}</span>`;
    const label = [dayDisplay(cell.day), cell.workouts ? `筋トレ${cell.workouts}件` : "", cell.runs ? `ラン${cell.runs}件` : ""].filter(Boolean).join("、");
    return `<button type="button" class="records-day${isToday ? " today" : ""}" data-action="history-day" data-day="${cell.day}" aria-label="${escape(label)}"${isToday}>${day}${icons}</button>`;
  }).join("");
  const trends = recordsModel.weeklyTrends(index, historyWeeks, today);
  const chartRows = trends.map(row => ({ day: row.monday, value: row[historyMetric] }));
  const [metricName, metricUnit] = historyMetrics[historyMetric];
  const total = chartRows.reduce((sum, row) => sum + row.value, 0);
  return `<div class="subgrid"><section class="card records-calendar">${section("運動カレンダー")}
      <div class="records-calendar-actions">
        ${button("前の月", "history-month", { extra: 'data-offset="-1"' })}
        <strong>${dayDisplay(month, { year: "numeric", month: "long" })}</strong>
        ${button("次の月", "history-month", { extra: `data-offset="1" ${month >= currentMonth ? "disabled" : ""}` })}
      </div>
      <div class="records-grid">${["月", "火", "水", "木", "金", "土", "日"].map(d => `<span class="records-weekday">${d}</span>`).join("")}${monthCells}</div>
      <div class="records-calendar-key"><span><i aria-hidden="true"></i>筋トレ</span><span><i class="run" aria-hidden="true"></i>ラン</span></div>
    </section>
    <section class="card records-trend">${section("週ごとの推移", "月曜はじまり")}
      <div class="records-trend-controls">
        <div class="segmented" role="group" aria-label="表示期間">${[4, 12].map(weeks => button(`${weeks}週`, "history-weeks", {
          kind: weeks === historyWeeks ? "primary" : "ghost", extra: `data-weeks="${weeks}" aria-pressed="${weeks === historyWeeks}"`,
        })).join("")}</div>
        <div class="segmented" role="group" aria-label="指標">${Object.entries(historyMetrics).map(([key, [label]]) => button(label, "history-metric", {
          kind: key === historyMetric ? "secondary" : "ghost", extra: `data-metric="${key}" aria-pressed="${key === historyMetric}"`,
        })).join("")}</div>
      </div>
      <strong>${metricName}の合計 ${number(total, 2)}${metricUnit}</strong>
      ${recordChart(chartRows.reverse(), value => `${number(value, 2)}${metricUnit}`)}
    </section></div>`;
}

function openRecordDay(day) {
  const entries = recordsModel.activityIndex(data.workouts, data.runs).get(day)?.entries;
  if (!entries) return;
  openDialog(dayDisplay(day), recordRows(entries.sort((left, right) => new Date(right.date) - new Date(left.date))));
}

function historyExercise(id, preferredWeight) {
  if (!Object.hasOwn(T.catalog, id)) return;
  const ex = T.catalog[id];
  const setBest = T.bests(data.workouts, []).exercises[id];
  const weights = Object.keys(setBest?.repsByWeight ?? {}).map(Number).sort((a, b) => b - a);
  const weight = ex.load && weights.includes(preferredWeight) ? preferredWeight : weights[0] ?? 0;
  const progress = recordsModel.exerciseProgress(id, weight, data.workouts, data.profile);
  if (!progress) return;
  const label = value => value === null ? "—" : `${number(value)}${unit(ex)}`;
  const delta = prior => prior === null ? "—" : `${progress.latest - prior > 0 ? "+" : ""}${number(progress.latest - prior)}${unit(ex)}`;
  const weightSelector = ex.load ? `<label class="field"><span>比較する重量</span><select data-history-exercise="${id}">
    ${weights.map(value => `<option value="${value}" ${value === weight ? "selected" : ""}>${number(value, 3)} kg</option>`).join("")}</select></label>` : "";
  openDialog(`${ex.name}の推移`, `${weightSelector}<div class="records-exercise-summary">
    <dl class="progress-numbers"><div><dt>前回</dt><dd>${label(progress.previous)}</dd></div><div><dt>自己ベスト</dt><dd>${label(progress.best)}</dd></div><div><dt>今回</dt><dd>${label(progress.latest)}</dd></div></dl>
    <p class="form-note">前回との差 ${delta(progress.previous)} · 自己ベストとの差 ${delta(progress.best)}</p>
    </div>${recordChart(progress.timeline.slice(0, 8).reverse(), label)}`);
}

function comparisonMarkup(comparison) {
  const values = comparison.map((item) => {
    const format = (value) => item.unit === "秒/km" ? `${R.formatPace(value)}/km` : `${number(value, 3)}${item.unit === "kg" || item.unit === "km" ? " " : ""}${item.unit}`;
    const status = item.delta === null ? "初記録" : item.delta > 0 ? (item.unit === "秒/km" ? `${number(item.delta)}秒/km短縮` : `+${format(item.delta)}`) : item.delta === 0 ? "自己ベストと同じ" : "自己ベストをキープ";
    return `<div class="record-row"><span class="record-content"><strong>${escape(item.label)}</strong><small>${item.previous !== null ? `これまで ${format(item.previous)} → 今回 ${format(item.value)}` : `今回 ${format(item.value)}`}</small></span><span class="chip ${item.delta === null || item.delta > 0 ? "active" : ""}">${status}</span></div>`;
  }).join("");
  return values ? `<div class="result-list">${values}</div>` : empty("history", "運動を記録しました", "履歴から今回の内容を確認できます。");
}

function workoutComparisonMarkup(comparison) {
  return `<div class="result-list">${comparison.map((item) => {
    const label = (value) => value == null ? "—" : `${number(value)}${item.unit}`;
    const gain = item.delta > 0 ? `自己ベスト＋${number(item.delta)}${item.unit}` : item.delta === null ? "初記録" : item.delta === 0 ? "自己ベストと同じ" : "";
    return `<article class="progress-row">
      <div class="progress-row-title"><strong>${escape(item.label)}</strong>${gain ? chip(gain, item.delta > 0 ? "trophy" : "") : ""}</div>
      <dl class="progress-numbers"><div><dt>前回</dt><dd>${label(item.previous)}</dd></div>
        <div><dt>自己ベスト</dt><dd>${label(item.best)}</dd></div>
        <div><dt>今回</dt><dd>${label(item.value)}</dd></div></dl>
      </article>`;
  }).join("")}</div>`;
}

function lapMarkup(laps) {
  if (!Array.isArray(laps) || !laps.length) return "";
  return `<details class="run-laps"><summary>1 kmごとのラップ</summary><ol>${laps.map((seconds, index) =>
    `<li><span>${index + 1} km</span><strong>${R.formatTime(seconds)}</strong></li>`).join("")}</ol></details>`;
}

function recordRunGoal(entry) {
  const goal = R.timeGoal(entry.goalSeconds);
  const meters = R.distanceGoal(entry.goalMeters);
  const plan = R.intervalPlan(entry.intervalPlan);
  return (goal ? `<p class="form-note">${goal / 60}分の時間目標 · ${entry.duration >= goal ? "達成" : `${R.formatTime(entry.duration)}で終了`}</p>` : "") +
    (meters ? `<p class="form-note">${meters / 1000} kmの距離目標 · ${Math.round(entry.distance * 1000) >= meters ? "達成" : entry.distance ? `${number(entry.distance, 3)} kmで終了` : "距離の記録なし"}</p>` : "") +
    (plan ? `<p class="form-note">区間練習 · ${entry.completedIntervals}/${plan.steps.length * plan.rounds}区間完了</p>` : "");
}

function resultView() {
  if (!result) return historyView();
  const renewed = result.comparison.some((item) => item.delta > 0);
  const workout = result.kind === "workout";
  return `${titleBlock(renewed ? "自己ベスト更新！" : "運動を記録しました", `${escape(result.title)} · ${result.subtitle}`)}
    <section class="card result-card">
      ${section("今回の結果", workout ? "" : "自己ベストとの比較", `<span class="section-icon">${icon(renewed ? "trophy" : "check")}</span>`)}
      ${workout ? workoutComparisonMarkup(result.comparison) : recordRunGoal(result) + comparisonMarkup(result.comparison) + lapMarkup(result.lapSeconds)}
      ${result.changes?.length ? `<div class="plan-section"><h2>次の予定の変更</h2>${adaptationRows(result.changes)}</div>` : ""}
      <div class="action-row">${linkButton("記録を見る", "history", "history")}${linkButton("今日の画面へ", "today")}</div>
    </section>`;
}

function openRecord(type, id) {
  const entries = type === "run" ? data.runs : data.workouts;
  const entry = entries.find((item) => item.id === id);
  if (!entry) return;
  const prior = entries.filter((item) => item.id !== entry.id && new Date(item.date) < new Date(entry.date));
  const time = `<p>${activityLabel(entry)} · ${R.formatTime(entry.duration)}${type === "run" && entry.source === "gps" ? " · GPS" : ""}${entry.edited ? " · 修正済み" : ""}</p>`;
  const content = type === "run" ? "" : `<div class="set-log">${entry.items.map(({ id: exId, sets }) => {
    const ex = T.catalog[exId];
    if (!ex) return "";
    return `<div class="record-row"><div><strong>${ex.name}</strong><small>${sets.map((set) => `${set.reps ?? set.seconds}${unit(ex)}${set.weight ? ` × ${number(set.weight)}kg` : ""}`).join(" / ")}</small></div></div>`;
  }).join("")}</div>`;
  openDialog(type === "run" ? "ランニング" : escape(entry.title), time + content +
    (type === "run" ? recordRunGoal(entry) + comparisonMarkup(T.compareRun(entry, prior)) + lapMarkup(entry.lapSeconds) : workoutComparisonMarkup(T.compareWorkout(entry, prior))) +
    `<div class="action-row">${button("記録を修正", "edit-record", { glyph: "edit", extra: `data-type="${type}" data-id="${escape(id)}"` })}</div>`);
}

function editRecord(type, id) {
  const entry = (type === "run" ? data.runs : data.workouts).find(item => item.id === id);
  if (!entry) return;
  const fields = type === "run" ? `<div class="form-grid">
      <label class="field"><span>時間（分）</span><input name="minutes" type="number" inputmode="numeric" min="0" max="1439" value="${Math.floor(entry.duration / 60)}" required></label>
      <label class="field"><span>時間（秒）</span><input name="seconds" type="number" inputmode="numeric" min="0" max="59" value="${Math.floor(entry.duration % 60)}" required></label>
      <label class="field"><span>距離（km）</span><input name="distance" type="number" inputmode="decimal" min="0" max="500" step="0.001" value="${entry.distance}" required></label>
    </div>${entry.lapSeconds?.length ? '<p class="form-note">時間や距離を変更すると、このランのラップは取り除かれます。</p>' : ""}` :
    entry.items.map((item, group) => {
      const ex = T.catalog[item.id];
      if (!ex || !item.sets.length) return "";
      const key = ex.unit === "sec" ? "seconds" : "reps";
      return `<fieldset class="records-edit-item"><legend>${ex.name}</legend>${item.sets.map((set, index) =>
        `<div class="records-edit-values"><label class="field"><span>${index + 1}セット目（${unit(ex)}）</span><input name="value-${group}-${index}" type="number" inputmode="numeric" min="1" max="9999" value="${escape(set[key])}" required></label>
        ${ex.load ? `<label class="field"><span>重量（kg）</span><input name="weight-${group}-${index}" type="number" inputmode="decimal" min="0" max="500" step="0.1" value="${escape(set.weight ?? 0)}" required></label>` : ""}</div>`).join("")}</fieldset>`;
    }).join("");
  openDialog("記録を修正", `<form data-form="edit-record" data-type="${type}" data-id="${escape(id)}">
    <p class="form-note">${activityLabel(entry)}</p>${fields}
    <div class="dialog-actions"><button type="submit" class="button primary">修正を保存</button>${button("戻る", "record", { extra: `data-type="${type}" data-id="${escape(id)}"` })}</div>
  </form>`);
}

async function saveRecordEdit(form) {
  const { id, type } = form.dataset;
  const key = type === "run" ? "runs" : "workouts";
  const records = data[key];
  const entry = records.find(item => item.id === id);
  if (!entry) return;
  const fields = new FormData(form);
  let revised = entry;
  if (type === "run") {
    const seconds = Number(fields.get("minutes")) * 60 + Number(fields.get("seconds"));
    const distanceKm = Number(fields.get("distance"));
    const valid = R.manual({ seconds, distanceKm });
    if (!valid || distanceKm > 500) return notify("時間と距離を確認してください。");
    if (entry.duration !== valid.seconds || entry.distance !== valid.distanceKm) {
      const { lapSeconds, ...base } = entry;
      revised = { ...base, duration: valid.seconds, distance: valid.distanceKm, edited: true };
    }
  } else {
    let changed = false;
    let invalid = false;
    const items = entry.items.map((item, group) => {
      const ex = T.catalog[item.id];
      if (!ex) return item;
      const sets = item.sets.map((set, index) => {
        const field = ex.unit === "sec" ? "seconds" : "reps";
        const value = Number(fields.get(`value-${group}-${index}`));
        const weight = ex.load ? Number(fields.get(`weight-${group}-${index}`)) : 0;
        if (value === set[field] && (!ex.load || weight === (set.weight ?? 0))) return set;
        const valid = validatedSet(ex, value, weight);
        if (!valid) { invalid = true; return set; }
        changed = true;
        return { ...set, ...valid };
      });
      return { ...item, sets };
    });
    if (invalid) return;
    if (changed) revised = { ...entry, items, edited: true };
  }
  if (revised !== entry && !await saveData({ ...data, [key]: records.map(item => item.id === id ? revised : item) })) return;
  paint();
  openRecord(type, id);
  if (revised !== entry) notify("運動の記録を修正しました。");
}

function profileForm(inDialog = false) {
  const profile = coachProfile();
  return `<form class="setup-form" data-form="profile">
    ${goalFields(profile)}${selectionFields(profile)}
    <div class="${inDialog ? "dialog-actions" : "action-row"}"><button type="submit" class="button primary">${icon("check")}設定を保存</button>${inDialog ? button("閉じる", "close") : ""}</div>
  </form>`;
}

function settingsView() {
  return `${titleBlock("設定", "")}
  <div class="subgrid">
    ${globalThis.RepLiftLink?.card("settings") ?? ""}
    <section class="card">${section("トレーニングの条件")}${profileForm()}</section>
    <section class="card">${section("トレーニングの合図")}
      <label class="settings-sound-option"><input type="checkbox" id="camera-sounds" ${data.cameraSounds ? "checked" : ""}>開始・目標到達・休憩終了の音を鳴らす</label>
      <label class="settings-sound-option"><input type="checkbox" id="camera-hands-free" ${data.cameraHandsFree ? "checked" : ""}>カメラで手放し記録を使う</label>
    </section>
    <section class="card">${section("記録の保存先", "この端末内に保存。アプリの機能はすべて無料です。")}
      <div class="action-row">${button("バックアップを保存", "export", { glyph: "download" })}${button("読み込む", "import", { glyph: "refresh" })}<input type="file" id="import-file" accept=".json,application/json" hidden></div>
      <p class="form-note">機種変更時は、保存したバックアップを新しい端末で読み込めます。</p>
    </section>
  </div>`;
}

let confirmAction = null;

function openDialog(title, content, confirm = null) {
  confirmAction = confirm;
  dialog.querySelector(".modal-body").innerHTML = `<div class="modal-head"><h2 id="modal-title">${title}</h2><button class="icon-button" type="button" data-action="close" aria-label="閉じる">${icon("close")}</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTo(0, 0);
}

function closeDialog() {
  if (dialog.open) dialog.close();
  confirmAction = null;
}

globalThis.__repliftCloseDialog = () => {
  if (!dialog.open) return false;
  closeDialog();
  return true;
};

function detail(id) {
  const ex = T.catalog[id];
  if (!ex) return;
  const isCurrent = view === "session" && activeDraft() && currentItem(activeDraft()).id === id;
  openDialog(ex.name, `<div class="chips">${chip(ex.group)}${chip(equipmentNames[ex.equipment])}</div>
    <p>${ex.description}</p>
    <h3>フォームのポイント</h3>
    <ol class="cue-list">${ex.cues.map((cue) => `<li>${cue}</li>`).join("")}</ol>
    <div class="dialog-actions">${isCurrent ? button("セットに戻る", "close", { kind: "primary" }) : button("この種目を記録", "single", { kind: "primary", glyph: "play", extra: `data-id="${id}"` })}${isCurrent ? "" : button("閉じる", "close")}</div>`);
}

function todayDialog() {
  const profile = { ...(currentProgram() ?? coachProfile()), ...todayOptions() };
  openDialog("今日の条件", `<form data-form="today-options"><div class="form-grid">
    ${select("readiness", "今日の調子", readinessNames, todayReadiness())}
    ${timeField(profile)}
    </div><div class="dialog-actions">${button("いつもの条件に戻す", "reset-today", { kind: "ghost" })}
    <button class="button primary" type="submit">今日のメニューを更新</button></div></form>`);
}

function startPlan() {
  beginSession(displayedPlan());
}

const weekDayLabels = ["月", "火", "水", "木", "金", "土", "日"];
const programStates = { recorded: "記録あり", draft: "途中", skipped: "スキップ", missed: "未記録", today: "今日", planned: "予定" };
const displayDay = (day) => formatDate(`${day}T12:00:00`);

function adaptedData(next) {
  if (!next.program) return next;
  const update = C.scheduleWeek(next.program, C.readCoachProfile(next.coachProfile, next.profile), next.workouts, next.runs, T.localDate(), next.draft);
  if (!update.changes.length) return next;
  return { ...next, program: update.program, adjustments: { programId: next.program.id, changes: update.changes } };
}

let checkedScheduleDay = null;
async function refreshSchedule() {
  const today = T.localDate();
  if (checkedScheduleDay === today || !database) return;
  checkedScheduleDay = today;
  const next = adaptedData(data);
  if (next === data) return;
  if (!await saveData(next)) {
    checkedScheduleDay = null;
    return;
  }
  if (view === "today" || view === "history") paint();
}

function activeAdjustmentChanges() {
  const batch = data.adjustments;
  return batch?.programId === data.program?.id ? batch?.changes ?? [] : [];
}

async function undoAdjustments() {
  const changes = activeAdjustmentChanges();
  if (!changes.length) return;
  const program = C.undoWeek(data.program, changes, activeDraft(), data.workouts);
  if (program === data.program) {
    notify("この変更の対象は開始済みか、変更されています。");
    return;
  }
  if (await saveData({ ...data, program, adjustments: null })) {
    paint();
    notify("戻せる予定の変更を取り消しました。");
  }
}

function adaptationRows(changes) {
  return `<ul class="adaptation-list">${changes.map(change => `<li><strong>${change.kind === "move" ? `${displayDay(change.before)} → ${displayDay(change.after)}`
    : `${displayDay(change.day)} ・ ${T.catalog[change.exerciseId]?.name ?? ""}`}</strong>
    <small>${escape(change.reason)}</small></li>`).join("")}</ul>`;
}

function adjustmentsCard() {
  const changes = activeAdjustmentChanges();
  if (!changes.length) return "";
  return `<section class="card">${section("次の7日間の変更", "", button("元に戻す", "undo-adjustments", { kind: "ghost" }))}
    ${adaptationRows(changes)}</section>`;
}

function weeklyReportView() {
  const report = C.weeklyReport(coachProfile(), currentProgram(), data.workouts, data.runs, T.localDate());
  return `<div class="subgrid">
    <section class="card">${section("今週の運動", `${displayDay(report.startDay)}〜${displayDay(report.endDay)}`)}
      <ul class="weekly-breakdown">
        <li><strong>筋トレ</strong><small>予定 ${report.plannedSessions}回 ・ 実績 ${report.actualSessions}回</small></li>
        <li><strong>セット数</strong><small>予定 ${report.plannedSets} ・ 実績 ${report.actualSets}</small></li>
        <li><strong>ラン</strong><small>実績 ${report.actualRuns}回</small></li>
      </ul>
    </section>
    <section class="card">${section("部位別のセット")}
      ${report.actualSets ? `<ul class="weekly-breakdown">${report.regionSets.filter(row => row.sets).map(row => `<li><strong>${row.name}</strong><small>${row.sets}セット</small></li>`).join("")}</ul>` : '<p class="form-note">今週のセット記録はまだありません。</p>'}
    </section>
    <section class="card">${section("同じ重量で伸びた種目")}
      ${report.improvements.length ? `<ul class="weekly-breakdown">${report.improvements.map(row =>
        `<li><strong>${row.name} ＋${row.delta}${unit(T.catalog[row.id])}</strong><small>${row.weight ? `${number(row.weight)} kg ・ ` : ""}${row.previous} → ${row.current}${unit(T.catalog[row.id])}</small></li>`).join("")}</ul>` :
        '<p class="form-note">同じ重量で前回より伸びた種目がここに表示されます。</p>'}
    </section>
    ${report.changes.length ? `<section class="card">${section("予定が変わった理由")}${adaptationRows(report.changes)}</section>` : ""}
    ${adjustmentsCard()}</div>`;
}

function coachCard() {
  const program = currentProgram();
  if (!program) return `<section class="card routine-card">
    ${section("4週間プラン", "目的と通える曜日から、毎週の筋トレを組みます。")}
    ${button("プランを作る", "coach-setup", { glyph: "calendar" })}
  </section>`;
  const today = T.localDate();
  const completed = program.slots.filter(slot => C.slotStatus(program, slot, data.workouts, today) === "recorded").length;
  const next = program.slots.filter(slot => ["today", "planned"].includes(C.slotStatus(program, slot, data.workouts, today, activeDraft())))
    .sort((left, right) => left.day.localeCompare(right.day))[0];
  const finished = C.offset(program.startDay, 27) < today;
  return `<section class="card routine-card">
    ${section("4週間プラン", `${completed} / ${program.slots.length}日記録済み`)}
    <p class="form-note">${next ? `次の予定 ${displayDay(next.day)}` : finished ? "4週間のプランが終了しました。" : "残りの予定はありません。"}</p>
    <div class="action-row">${button("4週間の予定を見る", "coach-schedule", { glyph: "calendar" })}
    ${finished ? button("次のプランを作る", "coach-setup", { glyph: "add" }) : ""}</div>
  </section>`;
}

let coachPreviewDraft = null;
let coachSetupDraft = null;
let focusDraft = null;
let planReturn = "today";
let focusReturn = "today";

function choiceField(name, legend, choices, selected) {
  return `<fieldset class="choice-field"><legend>${legend}</legend><div class="choice-grid">${Object.entries(choices).map(([key, label]) =>
    `<label><input type="checkbox" name="${name}" value="${key}" ${selected.includes(key) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div></fieldset>`;
}

function timeField(values) {
  return `<label class="field"><span>所要時間の目安（任意）</span>
    <span class="measure-field"><input name="minutes" type="number" min="1" step="1" inputmode="numeric" placeholder="指定なし" value="${escape(values.minutes ?? "")}" aria-describedby="time-hint"><span>分</span></span>
    <small id="time-hint">空欄のまま進めます。運動中は自由にセットを追加できます。</small></label>`;
}

function goalFields(values) {
  return `<div class="form-grid">
    ${select("primaryGoal", "主目的", C.goalNames, values.primaryGoal)}
    ${select("secondaryGoal", "補助目的（任意）", { "": "なし", ...C.goalNames }, values.secondaryGoal ?? "")}
    ${select("level", "筋トレ経験", levelNames, values.level)}
  </div>`;
}

function selectionFields(values) {
  return `${choiceField("region", "鍛えたい部位", C.regionNames, values.regions)}
    ${select("regionMode", "部位の使い方", { prefer: "選んだ部位を優先", only: "選んだ部位だけ" }, values.regionMode)}
    <p class="field-error" data-field-error="regions" role="alert" hidden></p>
    ${choiceField("device", "使える器具（器具なしなら空欄）", C.deviceNames, values.devices)}`;
}

function readSetupFields(form) {
  const fields = new FormData(form);
  const minutes = fields.get("minutes");
  return {
    primaryGoal: fields.get("primaryGoal"), secondaryGoal: fields.get("secondaryGoal") || null,
    level: fields.get("level"), regions: fields.getAll("region"), devices: fields.getAll("device"),
    regionMode: fields.get("regionMode"), days: Number(fields.get("days")) || null, weekdays: fields.getAll("weekday").map(Number),
    minutes: minutes === "" || minutes === null ? null : Number(minutes), startDay: fields.get("startDay"),
    readiness: fields.get("readiness") ?? "normal",
  };
}

function startCoachSetup() {
  planReturn = view === "train" ? "train" : "today";
  const profile = coachProfile();
  const program = currentProgram();
  coachSetupDraft = { ...profile, ...(program?.primaryGoal ? program : {}),
    weekdays: program?.flexibleWeekdays ? [] : program?.weekdays ?? profile.weekdays, startDay: T.localDate() };
  coachPreviewDraft = null;
  go("plan-setup");
}

function coachSetupView() {
  const today = T.localDate();
  const monday = C.nextMonday(today);
  const values = coachSetupDraft ?? coachProfile();
  return `<div class="work-screen-head">${button("戻る", "plan-exit", { kind: "ghost" })}</div>
    ${titleBlock("4週間プランを作る", "")}
    <form class="setup-form" data-form="coach-setup">${goalFields(values)}
    ${selectionFields(values)}
    <div class="form-grid">
      ${timeField(values)}
      ${select("startDay", "開始日", { [today]: `今日（${displayDay(today)}）`, [monday]: `次の月曜（${displayDay(monday)}）` }, values.startDay === monday ? monday : today)}
      ${select("days", "週の筋トレ日数", Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, `週${index + 1}日`])), values.days ?? 2)}
    </div>
    <fieldset class="coach-weekday-field"><legend>曜日を指定する（任意）</legend>
      <p class="form-note">曜日を選ぶと、選んだ曜日の数が週の日数になります。</p>
      <div class="coach-weekdays">${weekDayLabels.map((label, index) => `<label><input type="checkbox" name="weekday" value="${index}" ${values.weekdays.includes(index) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div>
    </fieldset>
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="screen-actions"><button class="button primary" type="submit">プランを確認する</button></div>
  </form>`;
}

function showFieldError(form, field, message) {
  const error = form.querySelector(`[data-field-error="${field}"]`);
  if (!error) return;
  error.hidden = false;
  error.textContent = message;
  error.tabIndex = -1;
  error.focus({ preventScroll: true });
  error.scrollIntoView({ block: "nearest" });
}

function previewCoachSetup(form) {
  const values = readSetupFields(form);
  coachSetupDraft = values;
  if (values.regionMode === "only" && !values.regions.length) return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
  const program = C.makeProgram(newId(), values.startDay, values);
  if (!program) return showFieldError(form, "form", "開始日と日数を確認してください。");
  coachPreviewDraft = { program, options: C.readCoachProfile(values) };
  go("plan-preview");
}

function coachPreviewView() {
  if (!coachPreviewDraft) return coachSetupView();
  const { program, options } = coachPreviewDraft;
  const selected = program.weekdays.map(day => weekDayLabels[day]).join("・");
  const samplePlans = ["A", "B"].map(variant => {
    const slot = program.slots.find(item => item.variant === variant);
    if (!slot) return null;
    const plan = C.programSession(program, slot, {}, data.workouts, new Date(`${slot.day}T12:00:00`));
    return { variant, plan };
  }).filter(Boolean);
  const ready = samplePlans.length && samplePlans.every(({ plan }) => plan.items.length);
  const supported = C.availableExercises({ ...options, regionMode: "prefer" });
  const emptyMenu = `<section class="plan-issue" role="status"><h2>この条件に合う種目がありません</h2>
    <p>選んだ部位と使える器具を確認してください。${supported.length ? ` 今の器具でできる種目には${supported.slice(0, 3).map(ex => ex.name).join("、")}があります。` : ""}</p>
    <div class="action-row">${button("部位・器具を選び直す", "coach-back-to-setup")}
    ${options.regionMode === "only" && supported.length ? button("選んだ部位を優先に変える", "coach-relax") : ""}</div></section>`;
  return `<div class="work-screen-head">${button("条件に戻る", "coach-back-to-setup", { kind: "ghost" })}</div>
    ${titleBlock("4週間プランの確認", "")}
    <p class="plan-summary">${C.goalNames[options.primaryGoal]}${options.secondaryGoal ? ` ＋ ${C.goalNames[options.secondaryGoal]}` : ""} ・ 週${program.weekdays.length}日（${selected}）
      ${options.minutes ? ` ・ 約${options.minutes}分が目安` : ""}</p>
    ${ready ? `<section class="plan-section"><h2>日程</h2>
    <ol class="coach-preview">${[1, 2, 3, 4].map(week => `<li><strong>${week}週目</strong><span>
      ${program.slots.filter(slot => slot.week === week).map(slot => `${displayDay(slot.day)} ${slot.variant}`).join("・")}</span></li>`).join("")}</ol>
    </section><section class="plan-section"><h2>メニュー</h2><div class="coach-menu-previews">${samplePlans.map(({ variant, plan }) =>
      `<section class="coach-menu-preview"><h3>メニュー ${variant}</h3><p>セット間 ${compactSeconds(plan.rest)}</p>
      <div class="exercise-list">${workoutList(plan.items)}</div></section>`).join("")}</div></section>
      <div class="screen-actions">${button("このプランを始める", "coach-confirm", { kind: "primary" })}</div>` : emptyMenu}`;
}

async function confirmCoachSetup() {
  if (view !== "plan-preview" || !coachPreviewDraft) return;
  const { program, options } = coachPreviewDraft;
  const slot = program.slots[0];
  if (!slot || !C.programSession(program, slot, {}, data.workouts).items.length) return;
  if (!await saveData({ ...data, program, coachProfile: options, configured: true, adjustments: null })) return;
  coachPreviewDraft = null;
  coachSetupDraft = null;
  go("today");
}

function startFocusSetup() {
  focusReturn = view === "train" ? "train" : "today";
  focusDraft = { ...coachProfile(), readiness: todayReadiness() };
  go("focus");
}

function focusView() {
  const values = focusDraft ?? coachProfile();
  return `<div class="work-screen-head">${button("戻る", "focus-exit", { kind: "ghost" })}</div>
    ${titleBlock("今日の筋トレ", "")}<form class="setup-form" data-form="focus">
    ${selectionFields(values)}${select("readiness", "今日の調子", readinessNames, values.readiness)}
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div id="focus-menu"></div><div class="screen-actions"><button class="button primary" type="submit">メニューを見る</button></div></form>`;
}

let focusPlan = null;
function previewFocus(form) {
  const values = readSetupFields(form);
  const options = { ...coachProfile(), regions: values.regions, devices: values.devices, regionMode: values.regionMode, readiness: values.readiness };
  focusDraft = options;
  if (values.regionMode === "only" && !values.regions.length) return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
  focusPlan = C.buildToday(options, { readiness: values.readiness }, data.workouts);
  if (!focusPlan.items.length) return showFieldError(form, "form", "今の条件で選べる種目がありません。部位または器具を変更してください。");
  const menu = $("#focus-menu");
  menu.innerHTML = `<section class="plan-section"><h2>今日のメニュー</h2><div class="exercise-list">${workoutList(focusPlan.items)}</div>
    ${button("このメニューで始める", "focus-start", { kind: "primary", glyph: "play" })}</section>`;
  menu.scrollIntoView({ block: "start" });
}

function coachSchedule() {
  const program = currentProgram();
  if (!program) return;
  const today = T.localDate();
  const slots = program.slots.slice().sort((left, right) => left.day.localeCompare(right.day) || left.id.localeCompare(right.id));
  openDialog("4週間の予定", `<p>${displayDay(program.startDay)}〜${displayDay(C.offset(program.startDay, 27))}</p>
    <ol class="coach-schedule">${slots.map(slot => {
      const state = C.slotStatus(program, slot, data.workouts, today, activeDraft());
      const record = C.slotRecord(program, slot, data.workouts);
      const actual = record?.items.reduce((total, item) => total + item.sets.length, 0);
      const actualSummary = record ? ` · ${actual}${record.plannedSetCount ? ` / ${record.plannedSetCount}` : ""}セット` : "";
      const canChange = !["recorded", "draft", "skipped"].includes(state);
      const id = `data-id="${escape(slot.id)}"`;
      return `<li><div><strong>${displayDay(slot.day)}</strong><small>${slot.week}週目・${slot.variant} · ${programStates[state]}${actualSummary}</small></div>
        ${canChange ? `<div class="action-row">
          ${state === "today" ? button("始める", "start-plan", { kind: "primary", extra: id }) : ""}
          ${button("日付を変更", "coach-move", { kind: "ghost", extra: id })}
          ${button("スキップ", "coach-skip", { kind: "ghost", extra: id })}</div>` : ""}</li>`;
    }).join("")}</ol>
    <div class="dialog-actions">${button("新しいプランを作る", "coach-setup", { kind: "ghost" })}</div>`);
}

function coachMove(id) {
  const program = currentProgram();
  const slot = program?.slots.find(entry => entry.id === id);
  if (!slot) return;
  const today = T.localDate();
  const available = Array.from({ length: 28 }, (_, index) => C.offset(program.startDay, index))
    .filter(day => day !== slot.day && C.alterSlot(program, id, data.workouts, activeDraft(), today, day));
  if (!available.length) return notify("この予定を移せる空き日はありません。");
  openDialog("予定の日付を変更", `<form data-form="coach-move" data-id="${escape(id)}">
    ${select("day", "変更先", Object.fromEntries(available.map(day => [day, displayDay(day)])), available[0])}
    <div class="dialog-actions">${button("予定に戻る", "coach-schedule", { kind: "ghost" })}
    <button class="button primary" type="submit">日付を変更する</button></div></form>`);
}

async function updateCoachSlot(id, nextDay) {
  const updated = C.alterSlot(currentProgram(), id, data.workouts, activeDraft(), T.localDate(), nextDay);
  if (!updated) return notify("この予定は変更できません。");
  if (!await saveData({ ...data, program: updated })) return;
  paint();
  coachSchedule();
}

function coachSkip(id) {
  openDialog("この予定をスキップしますか？", `<div class="dialog-actions">
    ${button("予定に戻る", "coach-schedule", { kind: "ghost" })}${button("今回をスキップ", "confirm", { kind: "primary" })}</div>`,
  () => updateCoachSlot(id));
}

function latestRoutine() {
  for (const workout of data.workouts.slice().sort((left, right) => Date.parse(right.date) - Date.parse(left.date))) {
    if (T.activityDay(workout) > T.localDate()) continue;
    const routine = C.fromWorkout(workout, "previous");
    if (routine) return routine;
  }
  return null;
}

function routinesCard() {
  const routines = currentRoutines();
  const previous = latestRoutine();
  return `<section class="card routine-card">${section("マイメニュー")}
    ${previous ? `<div class="routine-summary"><strong>前回の筋トレ</strong><small>${escape(previous.name)}</small>
      <div class="action-row">${button("前回の種目で始める", "routine-previous", { glyph: "play" })}
      ${button("前回から作成", "routine-from-previous", { kind: "ghost", glyph: "edit" })}</div></div>` : ""}
    ${routines.map(routine => `<article class="routine-summary"><strong>${escape(routine.name)}</strong>
      <small>${routine.items.length}種目 · ${equipmentNames[routine.equipment]} · 休憩${compactSeconds(routine.rest)}</small>
      <div class="action-row">
        ${button("始める", "routine-start", { glyph: "play", extra: `data-id="${escape(routine.id)}"` })}
        ${button("5分で始める", "routine-start", { kind: "ghost", extra: `data-id="${escape(routine.id)}" data-short="true"` })}
        ${button("編集", "routine-edit", { kind: "ghost", extra: `data-id="${escape(routine.id)}"` })}
      </div></article>`).join("")}
    ${button("メニューを作る", "routine-new", { glyph: "add" })}
  </section>`;
}

const firstRoutineItem = () => ({ id: "squat", sets: 2, target: T.catalog.squat.base, weight: 0 });
const restChoices = Object.fromEntries(C.secondsChoices.map(seconds => [seconds, compactSeconds(seconds)]));

function editRoutine(routine) {
  const items = routine.items.map((item, index) => {
    const ex = T.catalog[item.id];
    const option = (exercise) => `<option value="${exercise.id}" ${exercise.id === item.id ? "selected" : ""}>${exercise.name}（${equipmentNames[exercise.equipment]}）</option>`;
    const attribute = `data-index="${index}"`;
    return `<fieldset class="routine-item" data-routine-row>
      <legend>${index + 1}種目目</legend>
      <label class="field"><span>種目</span><select data-routine-exercise>${Object.values(T.catalog).map(option).join("")}</select></label>
      <div class="routine-fields">
        <label class="field"><span>セット</span><input name="sets" type="number" min="1" max="${C.MAX_SETS}" inputmode="numeric" required value="${escape(item.sets)}"></label>
        <label class="field"><span>${ex.unit === "sec" ? "秒数" : "回数"}</span><input name="target" type="number" min="1" max="${C.MAX_TARGET}" inputmode="numeric" required value="${escape(item.target)}"></label>
        ${ex.load ? `<label class="field"><span>重量（kg）</span><input name="weight" type="number" min="0" max="500" step="0.1" inputmode="decimal" required value="${escape(item.weight)}"></label>` : ""}
      </div>
      <div class="action-row">
        ${button("上へ", "routine-reorder", { kind: "ghost", extra: `${attribute} data-direction="-1" ${index === 0 ? "disabled" : ""}` })}
        ${button("下へ", "routine-reorder", { kind: "ghost", extra: `${attribute} data-direction="1" ${index === routine.items.length - 1 ? "disabled" : ""}` })}
        ${button("種目を削除", "routine-remove-item", { kind: "ghost", extra: `${attribute} ${routine.items.length === 1 ? "disabled" : ""}` })}
      </div></fieldset>`;
  });
  const existing = currentRoutines().some(item => item.id === routine.id);
  openDialog(existing ? "メニューを編集" : "メニューを作る", `<form data-form="routine-builder" data-id="${escape(routine.id)}">
    <div class="form-grid"><label class="field"><span>メニュー名</span><input name="routine-name" type="text" maxlength="60" required value="${escape(routine.name)}"></label>
    ${select("rest", "セット間の休憩", restChoices, routine.rest)}</div>
    <div class="routine-items">${items.join("")}</div>
    <div class="action-row">${button("種目を追加", "routine-add-item", { glyph: "add", extra: routine.items.length >= C.MAX_ITEMS ? "disabled" : "" })}</div>
    <div class="dialog-actions">
      ${existing ? button("複製して作る", "routine-copy", { kind: "ghost", extra: `data-id="${escape(routine.id)}"` }) : ""}
      ${existing ? button("メニューを削除", "routine-delete", { kind: "ghost", extra: `data-id="${escape(routine.id)}"` }) : ""}
      <button class="button primary" type="submit">メニューを保存</button>
    </div>
  </form>`);
}

function routineValues(form) {
  return {
    id: form.dataset.id, name: form.elements["routine-name"].value, rest: Number(form.elements.rest.value),
    items: [...form.querySelectorAll("[data-routine-row]")].map(row => ({
      id: row.querySelector("[data-routine-exercise]").value,
      sets: row.querySelector('[name="sets"]').value,
      target: row.querySelector('[name="target"]').value,
      weight: row.querySelector('[name="weight"]')?.value ?? 0,
    })),
  };
}

function changeRoutineItems(change) {
  const form = dialog.querySelector('[data-form="routine-builder"]');
  if (!form) return;
  const values = routineValues(form);
  change(values.items);
  editRoutine(values);
}

async function saveRoutine(form) {
  const values = routineValues(form);
  const updated = C.readRoutine({ ...values, items: values.items.map(item => ({ ...item,
    sets: Number(item.sets), target: Number(item.target), weight: Number(item.weight),
  })) });
  if (!updated) return notify("メニュー名と種目ごとの入力を確認してください。");
  const current = currentRoutines();
  const index = current.findIndex(item => item.id === updated.id);
  const routines = current.slice();
  if (index >= 0) routines[index] = updated;
  else if (routines.length < C.MAX_ROUTINES) routines.unshift(updated);
  else return notify(`マイメニューは${C.MAX_ROUTINES}件まで保存できます。`);
  if (!await saveData({ ...data, routines })) return;
  closeDialog();
  paint();
}

function deleteRoutine(id) {
  if (!currentRoutines().some(item => item.id === id)) return;
  openDialog("このメニューを削除しますか？", `<p>このメニューで行った筋トレの記録は残ります。</p>
    <div class="dialog-actions">${button("戻る", "routine-edit", { extra: `data-id="${escape(id)}"` })}
    ${button("削除する", "confirm", { kind: "primary" })}</div>`, async () => {
    if (!await saveData({ ...data, routines: currentRoutines().filter(item => item.id !== id) })) return;
    closeDialog();
    paint();
  });
}

async function fileExport() {
  await writes;
  const saved = committedData;
  const backup = JSON.stringify({ app: "REP LIFT", version: 3, profile: saved.profile, coachProfile: saved.coachProfile, configured: saved.configured,
    runs: saved.runs, workouts: saved.workouts, draft: saved.draft, program: saved.program, routines: saved.routines,
    cameraSounds: saved.cameraSounds, cameraHandsFree: saved.cameraHandsFree,
  }, null, 2);
  if (nativeApp) {
    nativeApp.saveBackup(backup);
    return;
  }
  const blob = new Blob([backup], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `rep-lift-${localDay(Date.now())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importFile(file) {
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error("size");
    const parsed = JSON.parse(await file.text());
    const validBase = (entry) => entry && typeof entry.id === "string" && Number.isFinite(new Date(entry.date).getTime()) &&
      Number.isFinite(entry.duration) && entry.duration > 0;
    const validSet = (set, ex) => set && Number.isInteger(set[ex.unit === "sec" ? "seconds" : "reps"]) &&
      set[ex.unit === "sec" ? "seconds" : "reps"] > 0 && (set.weight == null || (Number.isFinite(set.weight) && set.weight >= 0));
    const validWorkout = (entry) => validBase(entry) && typeof entry.title === "string" && Array.isArray(entry.items) &&
      entry.items.every((item) => item && Object.hasOwn(T.catalog, item.id) && Array.isArray(item.sets) && item.sets.every((set) => validSet(set, T.catalog[item.id])));
    const validRun = (entry) => {
      const plan = entry?.intervalPlan == null ? null : R.intervalPlan(entry.intervalPlan);
      return validBase(entry) && Number.isFinite(entry.distance) && entry.distance >= 0 &&
        (entry.goalSeconds == null || [600, 1200, 1800].includes(entry.goalSeconds)) &&
        (entry.goalMeters == null || R.distanceGoal(entry.goalMeters) !== null) &&
        (entry.intervalPlan == null || (plan && Number.isInteger(entry.completedIntervals) &&
          entry.completedIntervals >= 0 && entry.completedIntervals <= plan.steps.length * plan.rounds));
    };
    if (parsed?.app !== "REP LIFT" || ![1, 2, 3].includes(parsed.version) || !Array.isArray(parsed.workouts) ||
      !Array.isArray(parsed.runs) || !parsed.workouts.every(validWorkout) || !parsed.runs.every(validRun)) throw new Error("backup");
    const program = parsed.version >= 2 ? readStoredProgram(parsed.program) : null;
    const routines = parsed.version >= 2 ? C.readRoutines(parsed.routines) : [];
    const cameraSounds = parsed.version >= 2 ? parsed.cameraSounds : null;
    if ((parsed.version >= 2 && parsed.program != null && !program) || !routines ||
        (cameraSounds != null && typeof cameraSounds !== "boolean")) throw new Error("backup settings");
    const merge = (current, incoming) => {
      const entries = new Map(current.map((entry) => [entry.id, entry]));
      for (const entry of incoming) if (!entries.has(entry.id)) entries.set(entry.id, entry);
      return [...entries.values()];
    };
    const chronological = (a, b) => new Date(a.date) - new Date(b.date);
    const mergedRoutines = merge(data.routines, routines);
    const draft = readDraft(parsed.draft, T.profile(parsed.profile));
    if (!await saveData({
      ...data,
      workouts: merge(data.workouts, parsed.workouts).sort(chronological), runs: merge(data.runs, parsed.runs).sort(chronological),
      draft: data.draft ?? (draft && !parsed.workouts.some(entry => entry.id === draft.id) &&
        !data.workouts.some(entry => entry.id === draft.id) ? draft : null),
      program: data.program ?? program, routines: mergedRoutines.slice(0, C.MAX_ROUTINES),
      cameraSounds: data.cameraSounds ?? cameraSounds ?? null,
      cameraHandsFree: data.configured ? data.cameraHandsFree : Boolean(parsed.cameraHandsFree),
      coachProfile: data.coachProfile ?? (parsed.coachProfile ? C.readCoachProfile(parsed.coachProfile) : null),
      profile: data.configured ? data.profile : { ...T.profile(parsed.profile), manualDays: Boolean(parsed.profile?.manualDays) },
      configured: data.configured || Boolean(parsed.configured),
    })) return;
    nativeApp?.restoreActivityDays(JSON.stringify(globalThis.repLiftActivityDays()));
    paint();
    notify(mergedRoutines.length > C.MAX_ROUTINES ? "上限までマイメニューを読み込みました。運動の記録はすべて読み込みました。" : "バックアップを読み込みました。");
  } catch {
    notify("REP LIFT のバックアップファイルを読み込めませんでした。");
  }
}

globalThis.__repliftImportBackup = async (path) => {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error("backup file unavailable");
    await importFile(await response.blob());
  } catch {
    notify("バックアップファイルを読み込めませんでした。");
  }
};

function go(page) {
  if (location.hash !== `#${page}`) location.hash = page;
  else paint();
}

function route() {
  if (!database) return;
  const page = location.hash.slice(1);
  if (page === "content") return;
  if (view === "session" && activeMilliseconds) updateDraft({}, false);
  sessionTick = 0;
  const acceptable = [...nav.map((item) => item.id), "session", "result", "settings", "plan-setup", "plan-preview", "focus"];
  view = acceptable.includes(page) ? page : "today";
  if (view === "session" && !activeDraft()) view = "train";
  if (view === "result" && !result) view = "history";
  if (view === "plan-preview" && !coachPreviewDraft) view = "plan-setup";
  closeDialog();
  paint();
  root.focus({ preventScroll: true });
  scrollTo(0, 0);
  $(".workspace").scrollTo(0, 0);
}

function paint() {
  shell();
  const views = { today: todayView, train: trainView, run: runView, session: sessionView, history: historyView,
    result: resultView, settings: settingsView, "plan-setup": coachSetupView, "plan-preview": coachPreviewView, focus: focusView };
  root.innerHTML = views[view]();
  if (view === "run") updateRun();
  if (view === "session") updateSetBest();
}

async function updateSessionDOM() {
  if (view !== "session") return;
  const draft = activeDraft();
  if (!draft || draft.reviewing) return;
  const now = performance.now();
  if (!document.hidden && sessionTick) activeMilliseconds += Math.min(1000, Math.max(0, now - sessionTick));
  sessionTick = document.hidden ? 0 : now;
  if (activeMilliseconds >= 15000) updateDraft({}, false);
  if (draft.restUntil) {
    const rest = $("#rest-left");
    const remaining = draft.restUntil - Date.now();
    const seconds = Math.ceil(remaining / 1000);
    if (seconds <= 0) {
      if (await updateDraft({ restUntil: null }, Boolean(rest)) && rest && view === "session" && !document.hidden) {
        if (data.cameraSounds === true && remaining > -1000) nativeApp?.playRestCue?.();
        notify("休憩終了。次のセットを始められます。");
      }
    } else if (rest) rest.textContent = R.formatTime(seconds);
  }
  if (draft.elapsedStart && $("#rep-count")) {
    const count = String(counterValue(draft));
    if ($("#rep-count").textContent !== count) {
      $("#rep-count").textContent = count;
      updateSetBest(draft);
    }
  }
}

function adjustSessionRest({ delta }) {
  if (delta !== "-15" && delta !== "15") return;
  const now = Date.now();
  const until = activeDraft()?.restUntil;
  if (view !== "session" || !until || until <= now) return;
  const updated = Math.min(now + 300_000, until + Number(delta) * 1000);
  updateDraft({ restUntil: updated > now ? updated : null });
}

const actions = {
  profile: () => openDialog("トレーニング設定", profileForm(true)),
  "today-options": todayDialog,
  "reset-today": async () => {
    if (await saveData({ ...data, today: null })) { closeDialog(); paint(); }
  },
  "start-plan": startPlan,
  "coach-setup": startCoachSetup,
  "coach-back-to-setup": () => go("plan-setup"),
  "coach-relax": () => { coachSetupDraft = { ...coachSetupDraft, regionMode: "prefer" }; go("plan-setup"); },
  "coach-confirm": confirmCoachSetup,
  "plan-exit": () => go(planReturn),
  "focus-setup": startFocusSetup,
  "focus-exit": () => go(focusReturn),
  "focus-start": () => beginSession(focusPlan),
  "undo-adjustments": undoAdjustments,
  "coach-schedule": coachSchedule,
  "coach-move": ({ id }) => coachMove(id),
  "coach-skip": ({ id }) => coachSkip(id),
  "routine-new": () => {
    if (currentRoutines().length >= C.MAX_ROUTINES) return notify(`マイメニューは${C.MAX_ROUTINES}件まで保存できます。`);
    editRoutine({ id: newId(), name: "", rest: 60, items: [firstRoutineItem()] });
  },
  "routine-edit": ({ id }) => {
    const routine = currentRoutines().find(item => item.id === id);
    if (routine) editRoutine(routine);
  },
  "routine-copy": ({ id }) => {
    const routine = currentRoutines().find(item => item.id === id);
    if (routine) editRoutine({ ...routine, id: newId(), name: `${routine.name.slice(0, 55)} のコピー` });
  },
  "routine-from-previous": () => {
    const routine = latestRoutine();
    if (routine) editRoutine({ ...routine, id: newId() });
  },
  "routine-previous": () => {
    const routine = latestRoutine();
    if (routine) beginSession({ ...C.routineSession(routine), routineId: undefined });
  },
  "routine-start": ({ id, short }) => {
    const routine = currentRoutines().find(item => item.id === id);
    if (routine) beginSession(C.routineSession(routine, short === "true"));
  },
  "routine-delete": ({ id }) => deleteRoutine(id),
  "routine-add-item": () => changeRoutineItems(items => {
    if (items.length < C.MAX_ITEMS) items.push(firstRoutineItem());
  }),
  "routine-remove-item": ({ index }) => changeRoutineItems(items => {
    if (items.length > 1) items.splice(Number(index), 1);
  }),
  "routine-reorder": ({ index, direction }) => changeRoutineItems(items => {
    const from = Number(index);
    const to = from + Number(direction);
    if (from >= 0 && from < items.length && to >= 0 && to < items.length) [items[from], items[to]] = [items[to], items[from]];
  }),
  "resume-session": () => { closeDialog(); go("session"); },
  "leave-session": () => go("train"),
  "replace-session": () => confirmAction?.(),
  single: ({ id }) => { closeDialog(); singleSession(id); },
  detail: ({ id }) => detail(id),
  "camera-reps": () => openCameraSession(false),
  "camera-workout": () => openCameraSession(true),
  "adjust-count": async ({ delta }) => {
    const draft = activeDraft();
    const value = Number($("#count-input")?.value);
    const count = Math.max(0, Math.min(9999, Math.round((Number.isFinite(value) ? value : draft.count) + Number(delta))));
    if (!await updateDraft({ count, countEdited: true }, false) || !$("#count-input")) return;
    $("#count-input").value = count;
    updateSetBest();
  },
  "set-timer": () => {
    const draft = activeDraft();
    updateDraft(draft.elapsedStart ? { count: counterValue(draft), countEdited: true, elapsedStart: null } :
      { count: Number($("#count-input").value) || 0, countEdited: true, elapsedStart: Date.now() });
  },
  "log-set": logSet,
  "skip-exercise": skipExercise,
  "adjust-rest": adjustSessionRest,
  "skip-rest": () => updateDraft({ restUntil: null }),
  "undo-set": undoSet,
  "replace-exercise": replaceExercise,
  "use-exercise": ({ id }) => useExercise(id),
  "add-set": addSet,
  "add-exercise": addExercise,
  "edit-set": ({ group, index }) => editSet(Number(group), Number(index)),
  review: () => updateDraft({ reviewing: true, restUntil: null, elapsedStart: null, count: counterValue(activeDraft()) }),
  "back-session": () => updateDraft({ reviewing: false }),
  "discard-session": () => openDialog("このセッションを破棄しますか？", `<p>途中のセット記録が削除されます。</p><div class="dialog-actions">${button("破棄する", "confirm")}${button("続ける", "close", { kind: "primary" })}</div>`, async () => {
    if (await saveData({ ...data, draft: null })) { activeMilliseconds = 0; closeDialog(); go("train"); }
  }),
  "run-mode": ({ mode }) => { gpsMode = mode === "gps"; paint(); },
  "run-goal": ({ seconds, meters }) => {
    selectedRunGoal = R.timeGoal(Number(seconds));
    selectedRunDistance = R.distanceGoal(Number(meters));
    paint();
  },
  "run-practice": ({ practice }) => { runPractice = practice; paint(); },
  "run-add-step": () => {
    if (customIntervals.steps.length >= R.maxIntervalSteps) return;
    const { type } = customIntervals.steps.at(-1);
    customIntervals.steps.push({ type: type === "run" ? "walk" : "run", seconds: 60 });
    paint();
    $(`[data-run-step-type="${customIntervals.steps.length - 1}"]`)?.focus();
  },
  "run-remove-step": ({ index }) => {
    if (customIntervals.steps.length <= 1) return;
    customIntervals.steps.splice(Number(index), 1);
    paint();
    $(`[data-run-step-type="${Math.min(Number(index), customIntervals.steps.length - 1)}"]`)?.focus();
  },
  "start-run": startSelectedRun,
  "pause-run": () => { tracker.pause(); paint(); },
  "resume-run": () => { tracker.resume(); paint(); },
  "finish-run": async () => {
    const finished = await tracker.finish();
    if (view !== "run") return;
    if (finished?.phase === "finished") runForm(true);
    else notify("計測の終了を確認できませんでした。もう一度お試しください。");
  },
  "review-run": () => runForm(true),
  "manual-run": () => runForm(false),
  "discard-run": () => openDialog("この計測を破棄しますか？", `<div class="dialog-actions">${button("破棄する", "confirm")}${button("計測を残す", "close", { kind: "primary" })}</div>`, () => { tracker.reset(); closeDialog(); paint(); }),
  "history-tab": ({ value }) => { historyTab = value; paint(); },
  "history-filter": ({ value }) => { historyFilter = value; paint(); },
  "history-weeks": ({ weeks }) => { historyWeeks = Number(weeks) === 12 ? 12 : 4; paint(); },
  "history-metric": ({ metric }) => { if (Object.hasOwn(historyMetrics, metric)) { historyMetric = metric; paint(); } },
  "history-month": ({ offset }) => {
    const now = recordsModel.monthDate(T.localDate());
    const next = recordsModel.monthDate(historyMonth ?? now, Number(offset));
    if (next && next <= now) { historyMonth = next; paint(); }
  },
  "history-day": ({ day }) => openRecordDay(day),
  "history-exercise": ({ id }) => historyExercise(id),
  record: ({ type, id }) => openRecord(type, id),
  "edit-record": ({ type, id }) => editRecord(type, id),
  close: closeDialog,
  confirm: () => confirmAction?.(),
  export: fileExport,
  import: () => { if (nativeApp) nativeApp.openBackup(); else $("#import-file")?.click(); },
};

document.addEventListener("click", (event) => {
  const control = event.target.closest("[data-action]");
  if (control && !control.disabled && Object.hasOwn(actions, control.dataset.action)) actions[control.dataset.action](control.dataset);
});
document.addEventListener("input", (event) => {
  const input = event.target;
  if (input.form?.dataset.form === "coach-setup") coachSetupDraft = readSetupFields(input.form);
  if (input.form?.dataset.form === "focus") {
    const values = readSetupFields(input.form);
    focusDraft = { ...focusDraft, regions: values.regions, regionMode: values.regionMode, devices: values.devices, readiness: values.readiness };
    focusPlan = null;
    $("#focus-menu").replaceChildren();
  }
  for (const error of input.form?.querySelectorAll(".field-error") ?? []) error.hidden = true;
  if (input.matches(".run-interval-editor input, .run-interval-editor select")) {
    const { runStepType, runStepSeconds } = input.dataset;
    if (runStepType != null && Object.hasOwn(runIntervalNames, input.value)) customIntervals.steps[runStepType].type = input.value;
    if (runStepSeconds != null) customIntervals.steps[runStepSeconds].seconds = input.valueAsNumber;
    if (input.id === "run-rounds") customIntervals.rounds = input.valueAsNumber;
    $("#run-interval-error").hidden = true;
  }
  if (input.id === "library-search") {
    libraryQuery = input.value;
    $("#library-items").innerHTML = libraryItems();
  }
  if (input.id === "count-input") {
    const parsed = Number(input.value);
    const count = Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 9999 ? parsed : 0;
    updateDraft({ count, countEdited: input.value !== "" || input.validity.badInput }, false);
    updateSetBest();
  }
  if (input.id === "weight-input" && input.validity.valid) {
    updateDraft({ weight: Number(input.value) }, false);
    updateSetBest();
  }
});
document.addEventListener("change", async (event) => {
  if (event.target.id === "import-file") importFile(event.target.files[0]);
  const cameraSetting = { "camera-sounds": "cameraSounds", "camera-hands-free": "cameraHandsFree" }[event.target.id];
  if (cameraSetting && !await saveData({ ...data, [cameraSetting]: event.target.checked })) {
    event.target.checked = Boolean(data[cameraSetting]);
  }
  if (event.target.id === "set-effort") updateDraft({ setEffort: event.target.value || null }, false);
  if (event.target.dataset.historyExercise) historyExercise(event.target.dataset.historyExercise, Number(event.target.value));
  if (event.target.hasAttribute("data-routine-exercise")) {
    const rows = [...event.target.form.querySelectorAll("[data-routine-exercise]")];
    const index = rows.indexOf(event.target);
    const exercise = T.catalog[event.target.value];
    if (exercise) changeRoutineItems(items => {
      items[index] = { ...items[index], target: exercise.base, weight: 0 };
    });
  }
});
document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  if (form.dataset.form === "save-workout") return saveWorkout(form);
  if (form.dataset.form === "edit-record") return saveRecordEdit(form);
  if (form.dataset.form === "save-run") return saveRun(form);
  if (form.dataset.form === "edit-set") return saveSetEdit(form);
  if (form.dataset.form === "coach-setup") return previewCoachSetup(form);
  if (form.dataset.form === "focus") return previewFocus(form);
  if (form.dataset.form === "add-exercise") return appendExercise(form);
  if (form.dataset.form === "coach-move") return updateCoachSlot(form.dataset.id, new FormData(form).get("day"));
  if (form.dataset.form === "routine-builder") return saveRoutine(form);
  if (form.dataset.form === "today-options") {
    const { minutes, readiness } = Object.fromEntries(new FormData(form));
    return updateToday({ minutes: minutes ? Number(minutes) : null, readiness });
  }
  if (form.dataset.form === "profile") {
    const values = readSetupFields(form);
    if (values.regionMode === "only" && !values.regions.length) return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
    const preferences = C.readCoachProfile({ ...coachProfile(), ...values });
    if (!await saveData({ ...data, coachProfile: preferences, configured: true })) return;
    closeDialog();
    paint();
    notify("トレーニング設定を保存しました。");
  }
});
dialog.addEventListener("close", () => { if (!dialog.open) confirmAction = null; });
window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => {
  sessionTick = 0;
  if (activeMilliseconds && activeDraft()) updateDraft({}, false);
  if (!document.hidden) {
    flushSharedDays();
    refreshSchedule();
  }
});
window.addEventListener("pagehide", () => {
  if (activeMilliseconds && activeDraft()) updateDraft({}, false);
});
setInterval(updateSessionDOM, 250);
store.load(readData).then(async (loaded) => {
  database = loaded.database;
  committedData = data = loaded.data;
  flushSharedDays();
  if (runState.phase === "finished" && data.runs.some(({ id }) => id === runState.id)) tracker.acknowledgeSaved(runState.id);
  route();
  await receiveCameraRepResult();
  await refreshSchedule();
}).catch(error => {
  console.error("REP LIFT migration", error);
  root.innerHTML = `<section class="card"><h1>記録を読み込めませんでした</h1><p>アプリを開き直してください。</p></section>`;
});
