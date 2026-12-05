"use strict";

const T = globalThis.Training;
const C = globalThis.RepLiftCoach;
const R = globalThis.RunTracker;
const recordsModel = globalThis.RepLiftRecords;
const sharingModel = globalThis.RepLiftSharing;
const backupModel = globalThis.RepLiftBackup;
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
  { id: "plans", label: "予定", icon: "calendar" },
  { id: "train", label: "運動", icon: "train" },
  { id: "history", label: "進捗", icon: "history" },
];
const equipmentNames = { body: "器具なし", dumbbell: "ダンベル", gym: "ジム" };
const levelNames = { beginner: "初心者", regular: "経験あり", advanced: "上級者" };
const readinessNames = { light: "軽め", normal: "いつも通り", strong: "調子がいい" };
const effortNames = { easy: "余裕あり", normal: "ちょうどいい", hard: "きつい" };
const sessionModes = { straight: "種目ごと", alternating: "交互セット", circuit: "サーキット", emom: "EMOM" };

function readDraft(draft, profile) {
  const integer = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  if (!draft || !Array.isArray(draft.items) || !draft.items.length || !draft.items.every(item => item &&
      Object.hasOwn(T.catalog, item.id) && integer(item.target, 9999) && integer(item.sets, 9999)) ||
      !Number.isInteger(draft.index) || !draft.items[draft.index] || !Array.isArray(draft.sets) ||
      draft.sets.some(group => group != null && !Array.isArray(group)) || !Number.isFinite(draft.started)) return null;
  const sets = draft.sets.slice(0, draft.items.length).map((group, index) => (group ?? []).filter(set => {
    const ex = T.catalog[draft.items[index].id];
    const value = ex.unit === "sec" ? set?.seconds : set?.reps;
    return integer(value, 9999) && value > 0;
  }));
  return {
    ...draft,
    id: typeof draft.id === "string" && draft.id.length ? draft.id : newId(), sets,
    count: integer(draft.count, 9999) ? draft.count : 0,
    left: integer(draft.left, 9999) ? draft.left : 0,
    right: integer(draft.right, 9999) ? draft.right : 0,
    rest: integer(draft.rest, 3600) ? draft.rest : 60,
    mode: Object.hasOwn(sessionModes, draft.mode) ? draft.mode : "straight",
    skippedGroups: Array.isArray(draft.skippedGroups) ? draft.skippedGroups.filter(index => integer(index, draft.items.length - 1)) : [],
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
  const customExercises = T.readCustomExercises?.(saved?.customExercises) ?? [];
  T.setCustomExercises?.(customExercises);
  return {
    profile, coachProfile: saved?.coachProfile ?? null, configured: Boolean(saved?.configured),
    workouts: saved?.workouts ?? [], runs: saved?.runs ?? [], draft: readDraft(saved?.draft, profile),
    today: saved?.today ?? null, weeklyGoal: saved?.weeklyGoal ?? null, program: readStoredProgram(saved?.program),
    routines: C.readRoutines(saved?.routines) ?? [], adjustments: saved?.adjustments ?? null,
    recordUndo: saved?.recordUndo ?? null,
    cameraSounds: typeof saved?.cameraSounds === "boolean" ? saved.cameraSounds : null,
    restNotices: saved?.restNotices !== false,
    cameraHandsFree: Boolean(saved?.cameraHandsFree), pendingSharedDays: saved?.pendingSharedDays ?? [],
    sharedSync: sharingModel.read(saved?.sharedSync), importUndo: saved?.importUndo ?? null,
    recordUndo: saved?.recordUndo ?? null,
    ...readExperience(saved, customExercises),
  };
}

let data = readData(null);
let committedData = data;
let database = null;
let writes = Promise.resolve(true);
let saveGeneration = 0;
let lastSetCommit = -Infinity;
let historyFilter = "all";
let historyDetails = {};
let historyPlanScale = "week";
let historyTab = "weekly";
let historyWeeks = 4;
let reportDays = 7;
let reportPlace = "all";
let historyMetric = "days";
let historyMonth = null;
const historyMetrics = { days: ["運動日", "日"], sets: ["筋トレ", "セット"], distance: ["ラン距離", " km"] };
let libraryQuery = "";
let view = "today";
let toastTimer;
let result = null;
let runState;
let selectedRunMode = "outdoor";
let selectedRunGoal = null;
let selectedRunDistance = null;
let selectedRunPace = null;
let selectedRunName = "";
let selectedCourseSlotId = "";
let saveRunRoute = false;
let runPractice = "free";
let customIntervals = { ...R.walkRunPlan, rounds: 4 };
let runSaving = false;
let manualRunDraft = null;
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
const activityDays = snapshot => new Set([...snapshot.workouts, ...snapshot.runs].map(T.activityDay)
  .filter(day => sharingModel.isDay(day) && day <= T.localDate()));
globalThis.repLiftActivityDays = () => [...activityDays(committedData)].sort();

function saveData(next) {
  if (!database) return Promise.resolve(false);
  if (next.workouts !== data.workouts || next.runs !== data.runs) {
    const updated = sharingModel.reconcile(next.sharedSync ?? data.sharedSync, activityDays(next));
    if (updated !== next.sharedSync) next = { ...next, sharedSync: updated };
  }
  const generation = saveGeneration;
  data = next;
  writes = writes.then(async () => {
    if (generation !== saveGeneration) return false;
    try {
      await store.write(database, next, committedData);
    } catch (error) {
      console.error("REP LIFT storage", error);
      saveGeneration += 1;
      data = committedData;
      T.setCustomExercises?.(data.customExercises);
      activeMilliseconds = 0;
      if (view === "session" && !data.draft) view = "train";
      paint();
      notify("端末への保存に失敗しました。空き容量を確認して、もう一度お試しください。");
      return false;
    }
    committedData = next;
    try {
      updateSystemSurfaces(next);
      flushSharedDays();
    } catch (error) {
      console.warn("REP LIFT saved data integration", error);
    }
    return true;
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
const currentRun = () => ["running", "paused", "finished", "starting"].includes(runState?.phase);
const planDraftSnapshot = (draft = activeDraft()) => currentRun() && runState.courseSlotId ? { ...draft, run: runState } : draft;
const resolvedTodayOptions = (override = {}) => {
  const options = { ...todayOptions(), ...override };
  const place = data.places.find(entry => entry.id === options.placeId);
  const placeOptions = place ? C.placeOptions(place) : {};
  return { ...options, ...placeOptions, ...override, readiness: options.readiness ?? todayReadiness() };
};
const currentProgram = () => data.program ?? null;
const currentRoutines = () => data.routines ?? [];
const todayProgramSlot = () => C.slotForToday(currentProgram(), data.workouts, T.localDate(), data.runs);

function todayPlan(options = resolvedTodayOptions()) {
  const profile = coachProfile();
  const starter = !data.configured && !data.workouts.length && !options.placeId &&
    !options.devices?.length && !options.regions?.length && options.readiness === "normal";
  if (!starter) return C.buildToday(profile, { ...options, expandedCatalog: true }, data.workouts);
  const items = ["squat", "kneePushup", "bridge"].map(id => ({ id, sets: 1, target: 6, weight: 0 }));
  return { title: "器具なしの全身メニュー", equipment: "body", readiness: "normal", rest: 45, items };
}

const displayedPlan = (override = {}, slot = todayProgramSlot()) => {
  const options = resolvedTodayOptions(override);
  const program = currentProgram();
  const plan = slot && slot.kind !== "run" ? C.programSession(program, slot, options, data.workouts) : todayPlan(options);
  const available = new Set(C.availableExercises(program ?? coachProfile(), options).map(exercise => exercise.id));
  const planned = Array.isArray(options.menuItems) && options.menuItems.length && options.menuItems.every(item =>
    item && available.has(item.id) && Number.isSafeInteger(item.sets) && item.sets > 0 &&
    Number.isSafeInteger(item.target) && item.target > 0 && Number.isFinite(item.weight) && item.weight >= 0)
    ? options.menuItems : plan.items;
  if (!slot || slot.kind === "run") return { ...plan, items: planned, placeId: options.placeId ?? null };
  const progress = C.slotProgress(program, slot, data.workouts, data.runs, planDraftSnapshot());
  const fullPrescription = progress.planned.length ? progress.planned : C.planWorkoutItems(planned);
  const remaining = progress.planned.length ? progress.remaining : fullPrescription;
  const items = remaining.flatMap(item => {
    if (available.has(item.id)) return [item];
    const substitute = C.alternatives(item.id, program, options).find(ex => ex.unit === T.catalog[item.id]?.unit);
    if (!substitute) return [];
    const target = T.exerciseTarget(substitute.id, { ...data.profile, equipment: plan.equipment }, plan.readiness, data.workouts);
    return [{ ...item, id: substitute.id, target: target.target, weight: target.weight ?? 0, replacementFor: item.id }];
  });
  return { ...plan, items, fullPrescription, rest: progress.rest ?? plan.rest, placeId: options.placeId ?? null };
};
const activityLabel = (entry) => T.activityDay(entry) ? formatDate(`${T.activityDay(entry)}T12:00:00`) : "日付不明";

async function updateToday(fields) {
  if (!await saveData({ ...data, today: { ...todayOptions(), ...fields, day: localDay(Date.now()) } })) return;
  closeDialog();
  paint();
}

function addSharedDay(next, day) {
  if (nativeApp?.syncWakeGuardActivityDay && day) {
    return { ...next, sharedSync: sharingModel.reconcile(next.sharedSync, activityDays(next), sharedLinkState.enabled ? day : null) };
  }
  if (!day || !(nativeApp?.enqueueActivityDay || (nativeApp?.recordActivity && nativeApp?.restoreActivityDays)) ||
      [...data.workouts, ...data.runs].some(entry => T.activityDay(entry) === day) ||
      next.pendingSharedDays.includes(day)) return next;
  return { ...next, pendingSharedDays: [...next.pendingSharedDays, day] };
}

const sharingDays = new Set();
const sharingInFlight = new Map();
const sharingAttempts = new Set();
let sharedLinkState = { enabled: false, status: "pending", syncVersion: 0 };

globalThis.repLiftSharedActivity = () => Object.entries(committedData.sharedSync)
  .filter(([, row]) => row.present || row.status !== "reflected" || row.legacyPresent)
  .sort(([a], [b]) => b.localeCompare(a))
  .map(([day, row]) => ({ day, ...row }));

globalThis.repLiftSharedConnection = state => {
  const canRetry = !sharedLinkState.enabled || sharedLinkState.status !== "connected" ||
    sharedLinkState.syncVersion !== state?.syncVersion;
  sharedLinkState = state ?? {};
  if (canRetry) sharingAttempts.clear();
  flushSharedDays();
};

globalThis.repLiftRetryShareDay = day => {
  if (!sharingModel.isDay(day)) return;
  for (const key of sharingAttempts) if (key.startsWith(day + ":")) sharingAttempts.delete(key);
  flushSharedDays(day);
};

globalThis.repLiftOpenSharedRecord = day => {
  if (sharingModel.isDay(day) && activityDays(committedData).has(day)) openRecordDay(day);
};

function flushSharedDays(onlyDay = null) {
  if (nativeApp?.syncWakeGuardActivityDay) {
    if (!database || !sharedLinkState.enabled || sharedLinkState.status !== "connected") return;
    const entries = Object.entries(committedData.sharedSync).sort(([a], [b]) => b.localeCompare(a));
    for (const [day, entry] of entries) {
      if (sharingInFlight.size >= 4) break;
      const sent = day + ":" + entry.revision;
      if ((onlyDay && day !== onlyDay) || sharingInFlight.has(day) || sharingAttempts.has(sent) ||
          !sharingModel.needsDelivery(entry, sharedLinkState.syncVersion)) continue;
      sharingAttempts.add(sent);
      const timeout = setTimeout(() => {
        sharingInFlight.delete(day);
        globalThis.RepLiftLink?.paint?.();
        flushSharedDays();
      }, 12_000);
      sharingInFlight.set(day, { revision: entry.revision, timeout });
      try {
        nativeApp.syncWakeGuardActivityDay(day, entry.revision, entry.present, entry.reward);
      } catch {
        clearTimeout(timeout);
        sharingInFlight.delete(day);
      }
    }
    return;
  }
  for (const day of committedData.pendingSharedDays) {
    if (sharingDays.has(day)) continue;
    if (!(nativeApp?.enqueueActivityDay || (nativeApp?.recordActivity && nativeApp?.restoreActivityDays))) break;
    sharingDays.add(day);
    if (nativeApp?.enqueueActivityDay) nativeApp.enqueueActivityDay(day);
    else {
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

globalThis.__repliftWakeGuardActivityAck = async ack => {
  if (!sharingModel.isDay(ack?.day)) return;
  const sharedSync = sharingModel.acknowledge(data.sharedSync, ack);
  if (sharedSync !== data.sharedSync) await saveData({ ...data, sharedSync });
  const active = sharingInFlight.get(ack.day);
  if (active?.revision === ack.requestRevision) {
    clearTimeout(active.timeout);
    sharingInFlight.delete(ack.day);
  }
  globalThis.RepLiftLink?.paint?.();
  flushSharedDays();
};

function shell() {
  const immersive = ["session", "plan-setup", "plan-preview", "focus"].includes(view) ||
    (view === "run" && ["running", "paused"].includes(runState?.phase));
  document.body.dataset.screen = view;
  document.body.classList.toggle("immersive", immersive);
  document.documentElement.dataset.appearance = data.appearance;
  $(".topbar").hidden = immersive;
  $(".bottom-nav").hidden = immersive;
  const activeId = view === "result" ? "history" : ["run", "library"].includes(view) ? "train" : view;
  const links = nav.map(({ id, label, icon: glyph }) =>
    `<a class="nav-item ${id === activeId ? "active" : ""}" href="#${id}" ${id === activeId ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`).join("");
  $(".side-nav").innerHTML = links;
  $(".bottom-nav").innerHTML = links;
  $(".topbar-date").innerHTML = `<a class="mobile-brand brand-lockup" href="#today" aria-label="IGNIDO REP LIFT ホーム"><span class="brand-mark" aria-hidden="true"><img src="icon-192.png" alt="" width="34" height="34"></span><span class="brand-copy"><strong class="brand-product">REP LIFT</strong><small class="brand-name">IGNIDO</small></span></a>`;
  $(".topbar-actions").innerHTML = `<a class="icon-button profile-button" href="#settings" aria-label="設定" title="設定">${icon("settings")}</a>`;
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
    return `<button type="button" class="exercise-row" data-action="detail" data-id="${escape(ex.id)}">
    <span class="exercise-name"><strong>${escape(ex.name)}</strong><small>${escape(ex.group)} · ${escape(C.equipmentLabel(ex.id))}</small></span>
      <span class="exercise-target">${item.target}${unit(ex)} × ${item.sets}${item.weight > 0 ? `<small>${number(item.weight)} kg</small>` : ""}</span>
    </button>`;
  }).join("");
}

function todayView() {
  const draft = activeDraft();
  const run = currentRun();
  const program = currentProgram();
  const day = T.localDate();
  const slot = program?.slots.find(item => item.day === day && !item.skipped);
  const progress = slot ? C.slotProgress(program, slot, data.workouts, data.runs, planDraftSnapshot()) : null;
  const complete = progress?.status === "complete" || !program && [...data.workouts, ...data.runs].some(entry => T.activityDay(entry) === day);
  const partial = ["partial", "unknown"].includes(progress?.status);
  const scheduledRun = slot?.kind === "run";
  const restLocked = program?.restDays?.includes(day);
  const restDay = restLocked || Boolean(program && !slot && day >= program.startDay && day <= C.programEnd(program));
  const plan = !draft && !run && !scheduledRun && !restDay && !complete ? displayedPlan({}, slot) : null;
  const next = restDay ? program.slots.filter(item => !item.skipped && item.day > day)
    .sort((first, second) => first.day.localeCompare(second.day))[0] : null;
  const command = draft ? button("筋トレを再開", "resume-session", { kind: "primary", glyph: "play" })
    : run ? button("ランの続きを開く", "resume-existing-run", { kind: "primary", glyph: "play" })
    : complete ? button("結果を見る", "today-slot-results", { kind: "primary", glyph: "history" })
    : restDay ? button(next ? "次の予定を見る" : "予定を見る", "open-planned-day", { kind: "primary", glyph: "calendar", extra: `data-day="${next?.day ?? day}"` })
    : scheduledRun ? button(partial ? "予定のランをもう一度始める" : "ランを始める", "start-plan", { kind: "primary", glyph: "play" })
    : plan?.items.length ? button(partial ? "残りを再開" : "始める", "start-plan", { kind: "primary", glyph: "play" }) : "";
  const heading = draft?.title ?? (run || scheduledRun ? "ラン" : restDay ? "今日は休み" : plan?.title ?? "今日の筋トレ");
  const menu = plan?.items.map(item => {
    const exercise = T.catalog[item.id];
    return `<li><strong>${escape(exercise.name)}${item.replacementFor ? `<small> ${escape(T.catalog[item.replacementFor].name)}の代わり</small>` : ""}</strong><span>${usesSides(exercise) ? "片側 " : ""}${item.target}${unit(exercise)} × ${item.sets}${item.weight ? ` · ${number(item.weight)} kg` : ""}</span></li>`;
  }) ?? [];
  return `<header class="today-heading"><h1>今日</h1><time datetime="${day}">${formatDate(Date.now())}</time></header>
    <div class="dashboard-grid">
      <article class="daily-summary">
        <h2>${escape(heading)}</h2>
        ${draft ? `<p class="first-set">${loggedSets(draft)}セット保存済み <strong>${escape(T.catalog[currentItem(draft).id].name)}</strong></p>`
        : complete ? `<p class="first-set"><strong>${slot ? "予定を完了" : "今日の運動を記録済み"}</strong></p>`
        : partial && !scheduledRun ? `<p class="first-set">${progress.status === "unknown" ? "過去の記録を確認して再開できます" : `本番 ${progress.completedSets}／${progress.totalSets}セット実施`}</p>${menu.length ? `<ul class="today-menu">${menu.slice(0, 3).join("")}</ul>` : ""}`
        : menu.length ? `<ul class="today-menu">${menu.slice(0, 3).join("")}</ul>`
        : next ? `<p class="first-set">次は${displayDay(next.day)} <strong>${next.kind === "run" ? "ラン" : "筋トレ"}</strong></p>`
        : scheduledRun ? `<p class="first-set">${describeCourseRun(slot.run)}</p>`
        : plan ? '<p class="first-set">今の条件に合う種目がありません。部位か器具を変更できます。</p>' : ""}
        ${command}
        ${plan && program ? goalAvailabilityNote(program) : ""}
        ${!draft && !run && (!complete || !program) && !restDay ? `<div class="daily-secondary action-row">
          ${scheduledRun ? button("内容を変える", "edit-plan-day", { kind: "ghost", glyph: "edit", extra: `data-day="${day}"` })
          : button("内容を変える", "today-menu", { kind: "ghost", glyph: "edit" })}
          ${!scheduledRun ? button(selectedPlace() ? escape(selectedPlace().name) : "場所を変える", "today-place", { kind: "ghost", glyph: "pin" }) : ""}
          ${!scheduledRun ? linkButton("ラン", "run", "run") : ""}
          ${complete && !program ? button("筋トレを追加", "start-plan", { kind: "ghost", glyph: "add" }) : ""}
        </div>` : ""}
        ${!draft && !run && !complete && !restDay && !scheduledRun && plan?.items.length && !(plan.items.length <= 2 && plan.items.every(item => item.sets === 1)) ?
          `<div class="action-row"><button type="button" class="button ghost" data-action="start-plan-short">短縮版で始める</button></div>` : ""}
        ${menu.length > 3 ? `<details class="today-menu-more"><summary>残りの種目 ${menu.length - 3}種目</summary><ul class="today-menu">${menu.slice(3).join("")}</ul></details>` : ""}
      </article>
      ${weeklyCard()}
      ${coachCard()}
      ${globalThis.RepLiftLink?.card("today") ?? ""}
    </div>`;
}

function trainView() {
  return `${titleBlock("運動", "")}
  ${exerciseTabs("train")}
  <div class="subgrid">
    <section class="workout-entry">${section("筋トレ")}
    <div class="action-row train-start">${activeDraft() ? button("再開", "resume-session", { kind: "primary", glyph: "play" }) : button("部位を選んで始める", "focus-setup", { kind: "primary", glyph: "play" })}</div>
    <div class="direct-exercises">${["pushup", "squat", "crunch", "plank"].map(id => button(T.catalog[id].name, "single", { kind: "ghost", extra: `data-id="${id}"` })).join("")}</div></section>
    ${routinesCard()}
    ${data.favorites.length ? `<section class="plan-day">${section("お気に入り")}
      <div class="shelf-list">${data.favorites.slice(0, 6).map(id => `<button type="button" class="exercise-row"
        data-action="detail" data-id="${escape(id)}"><span><strong>${escape(T.catalog[id].name)}</strong><small>${escape(C.equipmentLabel(id))}</small></span><span>開く</span></button>`).join("")}</div>
    </section>` : ""}
    ${templatesShelf()}
    <section class="plan-day">${section("種目図鑑", "", linkButton("図鑑を開く", "library", "search"))}</section>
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
  const placeId = plan.placeId ?? selectedPlace()?.id;
  const draft = {
    id: newId(), title: plan.title, items: plan.items.map(item => ({ ...item })), rest: plan.rest, readiness: plan.readiness, equipment: plan.equipment,
    devices: plan.devices, regions: plan.regions, regionMode: plan.regionMode, single,
    mode: Object.hasOwn(sessionModes, plan.mode) ? plan.mode : "straight",
    ...(placeId ? { placeId } : {}),
    ...C.reference(plan),
    ...(plan.programId && plan.slotId ? { plannedWork: plan.fullPrescription ?? C.planWorkoutItems(plan.items) } : {}),
    ...(plan.programId || plan.routineId ? { plannedSetCount: (plan.fullPrescription ?? plan.items).reduce((total, item) => total + item.sets, 0) } : {}),
    started, activityDay: localDay(started), index: 0, sets: [], count: 0, weight: plan.items[0]?.weight || 0,
    elapsedStart: null, restUntil: null, reviewing: false, activeMilliseconds: 0,
  };
  const program = plan.programId && plan.programId === currentProgram()?.id ? C.capturePrescription(currentProgram(), plan.slotId, draft.plannedWork, plan.rest) : data.program;
  if (!await saveData({ ...data, program, draft })) return;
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
const counterValue = (draft) => (draft.count ?? 0) + (draft.elapsedStart ? Math.max(0, Math.floor((Date.now() - draft.elapsedStart) / 1000)) : 0);
const loggedSets = (draft) => draft.sets.reduce((sum, group) => sum + (group?.length ?? 0), 0);
const formatSetTime = seconds => R.formatTime(seconds).padStart(5, "0");
const setCommitKey = (draft) => `${draft.id}:${draft.index}:${currentGroup(draft).length}`;
const cameraSetKey = (draft) => `${currentItem(draft).id}:${setCommitKey(draft)}`;
const workSetCount = group => (group ?? []).filter(set => set.kind !== "warmup").length;
const usesSides = ex => ex.unilateral && ex.unit === "reps";
const alternatingMode = draft => ["alternating", "circuit", "emom"].includes(draft.mode);
const setSummary = (ex, set) => usesSides(ex) && Number.isInteger(set.left) && Number.isInteger(set.right) ?
  `左${set.left}回 · 右${set.right}回` : `${set.reps ?? set.seconds}${unit(ex)}`;
const setValue = (ex, set) => `${setSummary(ex, set)}${ex.load ? ` · ${number(set.weight ?? 0)} kg` : ""}`;

function recentSet(draft) {
  let latest = null;
  draft.sets.forEach((group, index) => group?.forEach((set, ordinal) => {
    if (!latest || (set.order ?? 0) >= (latest.set.order ?? 0)) latest = { group: index, ordinal, set };
  }));
  return latest;
}

function nextSessionGroup(draft, sets, group = draft.index, skipCurrent = false) {
  const eligible = (item, index) => !draft.skippedGroups?.includes(index) &&
    (!skipCurrent || index !== group) && workSetCount(sets[index]) < item.sets;
  if (!alternatingMode(draft)) return draft.items.findIndex((item, index) => index >= group && eligible(item, index));
  const count = draft.items.length;
  const endOfPair = Math.min(count, (Math.floor(group / 2) + 1) * 2);
  const firstOfPair = endOfPair - (endOfPair % 2 || 2);
  const start = draft.mode === "alternating" ? firstOfPair : 0;
  const end = draft.mode === "alternating" ? endOfPair : count;
  for (let offset = 1; offset <= end - start; offset += 1) {
    const index = start + (group - start + offset) % (end - start);
    if (eligible(draft.items[index], index)) return index;
  }
  return draft.items.findIndex((item, index) => index >= end && eligible(item, index));
}

function cameraWorkoutSets(draft) {
  const sets = [];
  for (let group = draft.index; group < draft.items.length; group += 1) {
    const item = draft.items[group];
    if (draft.skippedGroups?.includes(group)) continue;
    if (!nativeApp?.supportsCameraRepCount?.(item.id)) break;
    const first = draft.sets[group]?.length ?? 0;
    const onlyOne = draft.single || alternatingMode(draft) || draft.setKind === "warmup";
    const remaining = onlyOne ? 1 : Math.max(group === draft.index ? 1 : 0, item.sets - workSetCount(draft.sets[group]));
    for (let index = first; index < first + remaining && sets.length < 120; index += 1) {
      const entry = { setKey: `${item.id}:${draft.id}:${group}:${index}`, exercise: item.id,
        target: group === draft.index ? sessionTarget(draft, item, T.catalog[item.id]) : item.target, restSeconds: draft.rest, group };
      if (!sets.length) {
        if (usesSides(T.catalog[item.id])) {
          entry.initialLeft = draft.left ?? 0;
          entry.initialRight = draft.right ?? 0;
          entry.initialCount = entry.initialLeft + entry.initialRight;
        } else entry.initialCount = counterValue(draft);
      }
      sets.push(entry);
    }
    if (onlyOne || sets.length === 120) break;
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
  let payload;
  try { payload = JSON.parse(value); }
  catch { return; }
  const { id, setKey, count, sets, partial, activeMilliseconds: cameraTime } = payload;
  if (typeof id !== "string" || !id) return;
  const draft = activeDraft();
  if (Array.isArray(sets)) {
    await applyCameraWorkoutResult(draft, id, sets, cameraTime, partial);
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

function cameraSetMatches(set, entry, minimum) {
  if (!entry || !set || set.setKey !== entry.setKey || !Number.isSafeInteger(set.count) || set.count < minimum || set.count > 9999) return false;
  if (!usesSides(T.catalog[entry.exercise])) return true;
  return Number.isSafeInteger(set.left) && set.left >= 0 && Number.isSafeInteger(set.right) && set.right >= 0 && set.left + set.right === set.count;
}

async function applyCameraWorkoutResult(draft, id, measured, time, partial) {
  const queue = draft && !draft.reviewing && draft.lastCameraResultId !== id ? cameraWorkoutSets(draft) : [];
  const nextEntry = queue[measured.length];
  const hasPartial = cameraSetMatches(partial, nextEntry, 0);
  const isValid = (measured.length || hasPartial) && measured.length <= queue.length &&
    measured.every((set, index) => cameraSetMatches(set, queue[index], 1));
  if (isValid) {
    const sets = [...draft.sets];
    const priorOrder = recentSet(draft)?.set.order ?? 0;
    for (let index = 0; index < measured.length; index += 1) {
      const { exercise, group } = queue[index];
      const item = draft.items[group];
      const key = T.catalog[exercise].unit === "sec" ? "seconds" : "reps";
      const set = { [key]: measured[index].count, weight: T.catalog[exercise].load ? (group === draft.index ? draft.weight : item.weight) : 0,
        order: priorOrder + index + 1, kind: index === 0 && draft.setKind === "warmup" ? "warmup" : "work",
        ...(usesSides(T.catalog[exercise]) ? { left: measured[index].left, right: measured[index].right } : {}) };
      if (index === 0) saveSetContext(draft, set);
      sets[group] = [...(sets[group] ?? []), set];
    }
    const last = queue[measured.length - 1]?.group ?? draft.index;
    const nextGroup = hasPartial ? nextEntry.group : !measured.length || draft.setKind === "warmup" ? last :
      draft.single ? -1 : nextSessionGroup(draft, sets, last);
    const done = nextGroup < 0;
    const index = done ? last : nextGroup;
    const duration = Number.isSafeInteger(time) && time > 0 ? time : 0;
    if (!await updateDraft({ ...(measured.length ? nextSetInputs : {}), sets, index, count: hasPartial ? partial.count : 0,
      left: hasPartial ? partial.left ?? 0 : 0, right: hasPartial ? partial.right ?? 0 : 0,
      countEdited: hasPartial, elapsedStart: null, restUntil: null,
      reviewing: done, weight: index === draft.index ? draft.weight : draft.items[index].weight ?? 0, lastCameraResultId: id },
    view === "session", duration)) return;
    if (view === "session" && hasPartial) notify("カメラの途中経過を引き継ぎました。");
  }
  nativeApp?.acknowledgeCameraRepResult?.(id);
}

async function openCameraSession(batch) {
  if (view !== "session") return;
  await receiveCameraRepResult();
  const draft = activeDraft();
  if (view !== "session" || !draft || draft.reviewing || (draft.restUntil ?? 0) > Date.now()) return;
  const { id, target } = currentItem(draft);
  if (nativeApp?.openCameraWorkout) {
    const queue = cameraWorkoutSets(draft);
    const sets = batch ? queue : queue.slice(0, 1);
    if (sets.length) {
      if (draft.elapsedStart && !await updateDraft({ count: counterValue(draft), elapsedStart: null, countEdited: true }, false)) return;
      nativeApp.openCameraWorkout(JSON.stringify({ sets: sets.map(({ group, ...set }) => set),
        sounds: data.cameraSounds === true, handsFree: data.cameraHandsFree, appearance: data.appearance }));
    }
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
  const last = recentSet(draft);
  const sides = usesSides(ex);
  const resting = Boolean(draft.restUntil && draft.restUntil > Date.now());
  const actual = counterValue(draft);
  const canUseCamera = nativeApp?.supportsCameraRepCount?.(ex.id);
  const setNumber = Math.min(item.sets, workSetCount(activeSets) + 1);
  const previousWorking = activeSets.findLast(T.workingSet);
  const canDefer = draft.items.some((row, index) => index !== draft.index && !draft.skippedGroups?.includes(index) && workSetCount(draft.sets[index]) < row.sets);
  const target = sessionTarget(draft, item, ex);
  const planMode = sessionModes[draft.mode ?? "straight"];
  const inputSide = draft.countSide ?? "left";
  const control = (delta, character) => button(character, "adjust-count", { extra:
    `data-delta="${delta}" aria-label="${sides ? inputSide === "left" ? "左の" : "右の" : ""}回数を1${delta > 0 ? "増やす" : "減らす"}"` });
  const numberInput = (id, label, value) => `<label class="field count-field"><span>${label}</span><input id="${id}" type="number"
    inputmode="numeric" min="0" max="9999" step="1" value="${value}" ${draft.elapsedStart ? "disabled" : ""}></label>`;
  return `<div class="work-screen-head">${button("筋トレに戻る", "leave-session", { kind: "ghost" })}
    ${button("終了・保存", "review", { glyph: "check" })}</div>
    <div class="subgrid session-grid">
      <section class="card session-stage">
        <div class="session-context"><span>${escape([draft.title !== ex.name ? draft.title : "", draft.mode && draft.mode !== "straight" ? planMode : ""].filter(Boolean).join(" · "))}</span>
          <span>${draft.setKind === "warmup" ? "ウォームアップ" : "本番"} ${setNumber}／${item.sets}セット</span></div>
        ${section(escape(ex.name), "", canDefer && !resting && !draft.elapsedStart ? button("あとで戻る", "defer-exercise", { kind: "ghost" }) : "")}
        <div class="set-reference"><div><span id="set-target-label">${target !== item.target ? "今回の目安" : "目標"}</span><strong id="set-target">${sides ? "片側 " : ""}${number(target)}${unit(ex)}</strong></div>
          <div><span>前回${ex.load ? "・同重量" : ""}</span><strong id="set-previous">—</strong></div>
          <div><span>自己ベスト</span><strong id="set-best">—</strong></div>
        </div>
        ${!resting ? '<p id="set-series" class="form-note" hidden></p>' : ""}
        ${last ? `<div class="set-receipt" role="status"><span>${escape(T.catalog[draft.items[last.group].id].name)} ${setValue(T.catalog[draft.items[last.group].id], last.set)} を記録</span>
          ${button("取り消す", "undo-set", { kind: "ghost" })}</div>` : ""}
        ${resting ? `<div class="rest-box"><span>${icon("clock")}セット間の休憩</span><strong id="rest-left">${R.formatTime(Math.ceil((draft.restUntil - Date.now()) / 1000))}</strong>
          <p class="rest-next"><strong>次は ${escape(ex.name)}</strong><span>${sides ? "片側 " : ""}${number(target)}${unit(ex)}${item.weight || draft.weight ? ` · ${number(draft.weight ?? item.weight)} kg` : ""}</span></p>
          <div class="rest-adjustments">
            ${button("−15秒", "adjust-rest", { extra: 'data-delta="-15" aria-label="休憩を15秒短くする"' })}
            ${button("＋15秒", "adjust-rest", { extra: 'data-delta="15" aria-label="休憩を15秒長くする"' })}
            ${button("休憩を終了", "skip-rest", { kind: "primary" })}
          </div></div>` : `
          <div class="set-entry">
            ${sides ? numberInput("left-input", "左の回数", draft.left ?? 0) + numberInput("right-input", "右の回数", draft.right ?? 0) :
              numberInput("count-input", ex.unit === "sec" ? "実績の秒数" : "実績の回数", actual)}
            ${ex.load ? `<label class="field count-field"><span>使用重量（kg）</span><input id="weight-input" type="number" inputmode="decimal" min="0" max="500" step="0.1" value="${escape(draft.weight)}"></label>` : ""}
          </div>
          ${previousWorking && !draft.elapsedStart ? button("前セットと同じ値を入力", "copy-last-set", { kind: "ghost" }) : ""}
          ${ex.unit === "sec" ? `<div class="action-row set-timer"><output id="rep-count" aria-label="運動の経過時間" aria-live="off">${formatSetTime(actual)}</output>
            ${button(draft.elapsedStart ? "タイマーを停止" : "タイマー開始", "set-timer", { glyph: "clock" })}</div>` : ""}
          <div class="set-commit"><span id="set-delta" class="chip active" hidden></span></div>
          ${canUseCamera ? `<div class="camera-actions">
            ${button("カメラで計測", "camera-reps", { glyph: "camera" })}
            ${nativeApp?.openCameraWorkout && !draft.single && !draft.elapsedStart && cameraWorkoutSets(draft).length > 1
              ? button("カメラで続けて計測", "camera-workout", { glyph: "layers" }) : ""}</div>` : ""}
          <details class="set-options"${draft.setKind === "warmup" || draft.setNote || draft.setEffort || draft.setReserve != null ? " open" : ""}><summary>セットの区分・きつさ・メモ</summary>
            <div class="form-grid">
              ${select("set-kind", "セットの区分", { work: "本番", warmup: "ウォームアップ" }, draft.setKind ?? "work")}
              ${select("set-effort", "セットのきつさ", { "": "あとで選ぶ", ...effortNames }, draft.setEffort ?? "")}
              ${ex.unit === "reps" && draft.setKind !== "warmup" ? select("set-reserve", "あと何回できそうだったか（任意）", { "": "選ばない", 0: "0回", 1: "1回", 2: "2回", 3: "3回", 4: "4回", 5: "5回以上" }, draft.setReserve ?? "") : ""}
              <label class="field"><span>メモ</span><input id="set-note" type="text" maxlength="500" value="${escape(draft.setNote ?? "")}"></label>
            </div></details>
          <div class="session-dock ${ex.unit === "sec" ? "timer-dock" : ""}">
            ${sides ? `<div class="session-side-picker" role="group" aria-label="カウントする側">
              ${["left", "right"].map(side => `<button type="button" data-action="count-side" data-side="${side}"
                aria-pressed="${inputSide === side}">${side === "left" ? "左" : "右"}</button>`).join("")}</div>` : ""}
            ${ex.unit === "reps" ? control(-1, "−") : ""}
            ${button("セットを記録", "log-set", { kind: "primary", glyph: "check", extra: `data-key="${escape(setCommitKey(draft))}"` })}
            ${ex.unit === "reps" ? control(1, "＋") : ""}
          </div>`}
        <details class="session-cues">
          <summary>フォームのポイント</summary><ul class="cue-list">${ex.cues.map((cue) => `<li>${escape(cue)}</li>`).join("")}</ul>
        </details>
        <div class="action-row movement-actions">
          ${button("進め方を変更", "session-mode", { kind: "ghost" })}
          ${button("セットを追加", "add-set", { kind: "ghost", glyph: "add" })}
          ${button("種目を追加", "add-exercise", { kind: "ghost", glyph: "add" })}
          ${sessionAlternatives(draft).length ? button("種目を変更", "replace-exercise", { kind: "ghost", glyph: "refresh" }) : ""}
          ${button("種目をスキップ", "skip-exercise", { kind: "ghost" })}
        </div>
      </section>
      <section class="card">
        ${section("このセッション")}
        ${logged ? setLog(draft) : '<p class="form-note">完了したセットがここに並びます。</p>'}
        <div class="action-row">${button("セッションを破棄", "discard-session", { kind: "ghost" })}</div>
      </section>
    </div>`;
}

function setLog(draft) {
  return `<div class="set-log">${draft.items.map((entry, group) => {
    const ex = T.catalog[entry.id];
    return (draft.sets[group] ?? []).map((set, index) => `<div class="record-row"><span class="record-content">
      <strong>${escape(ex.name)}</strong><small>${set.kind === "warmup" ? "ウォームアップ" : `${index + 1}セット目`} · ${setValue(ex, set)}</small>
      ${set.note ? `<small>${escape(set.note)}</small>` : ""}</span>
      ${button("修正", "edit-set", { kind: "ghost", extra: `data-group="${group}" data-index="${index}" aria-label="${escape(ex.name)}の${index + 1}セット目を修正"` })}</div>`).join("");
  }).join("")}</div>`;
}

function updateSetBest(draft = activeDraft()) {
  const latest = $("#set-previous");
  const best = $("#set-best");
  const delta = $("#set-delta");
  if (!latest || !best || !draft || view !== "session") return;
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  const side = usesSides(ex) ? draft.countSide ?? "left" : null;
  const target = sessionTarget(draft, item, ex);
  $("#set-target-label").textContent = target !== item.target ? "今回の目安" : "目標";
  $("#set-target").textContent = `${side ? "片側 " : ""}${number(target)}${unit(ex)}`;
  const prior = T.performance(ex.id, data.workouts, draft.weight, side);
  const valueLabel = value => value == null ? "—" : `${side === "left" ? "左 " : side === "right" ? "右 " : ""}${number(value)}${unit(ex)}`;
  latest.textContent = valueLabel(prior.latest);
  best.textContent = valueLabel(prior.best);
  const series = $("#set-series");
  if (series && series.dataset.condition !== `${draft.weight}:${side}`) {
    const sets = previousWorkoutSets(ex, draft.weight, draft.id);
    series.dataset.condition = `${draft.weight}:${side}`;
    series.hidden = !sets.length;
    series.textContent = sets.length ? `前回のセット　${sets.map(set => side ? valueLabel(set[side]) : setSummary(ex, set)).join("・")}` : "";
  }
  if (!delta) return;
  const actual = side ? draft[side] ?? 0 : counterValue(draft);
  const diff = actual - (prior.best ?? 0);
  delta.hidden = draft.setKind === "warmup" || !prior.best || diff <= 0;
  if (!delta.hidden) delta.textContent = `+${diff}${unit(ex)}`;
}

function validatedSet(ex, value, weight, sides = null) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 9999) {
    notify("1以上の回数または秒数を入力してください。");
    return null;
  }
  if (ex.load && (!Number.isFinite(weight) || weight < 0 || weight > 500 || Math.abs(weight * 10 - Math.round(weight * 10)) > 1e-7)) {
    notify("使用重量は0〜500 kgの範囲で、小数第1位まで入力してください。");
    return null;
  }
  if (sides && ![sides.left, sides.right].every(n => Number.isSafeInteger(n) && n >= 0)) {
    notify("左右それぞれの回数を入力してください。");
    return null;
  }
  return { [ex.unit === "sec" ? "seconds" : "reps"]: value, ...(ex.load ? { weight } : {}), ...sides };
}

const nextSetInputs = { count: 0, left: 0, right: 0, countEdited: false, setEffort: null, setReserve: null, setKind: "work", setNote: "", elapsedStart: null };

function saveSetContext(draft, set) {
  if (Object.hasOwn(effortNames, draft.setEffort)) set.effort = draft.setEffort;
  if (draft.setKind !== "warmup" && Number.isSafeInteger(draft.setReserve) && draft.setReserve >= 0 && draft.setReserve <= 5) {
    set.reserve = draft.setReserve;
    set.effort ??= draft.setReserve < 2 ? "hard" : draft.setReserve > 2 ? "easy" : "normal";
  }
  const note = String(draft.setNote ?? "").trim();
  if (note) set.note = note;
}

function sessionRestEnd(draft, next, now) {
  if (next < 0) return null;
  if (draft.mode === "emom" && draft.setKind !== "warmup") {
    const start = draft.setStarted ?? draft.started;
    return start + (Math.floor(Math.max(0, now - start) / 60000) + 1) * 60000;
  }
  if (draft.mode === "circuit" && next > draft.index || draft.mode === "alternating" &&
      draft.index % 2 === 0 && next === draft.index + 1) return null;
  return draft.rest ? now + draft.rest * 1000 : null;
}

async function logSet({ key }) {
  const draft = activeDraft();
  if (!draft || draft.reviewing || key !== setCommitKey(draft) || (draft.restUntil ?? 0) > Date.now() ||
      performance.now() - lastSetCommit < 350) return;
  const input = $("#count-input");
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  const sides = usesSides(ex) ? { left: $("#left-input")?.valueAsNumber, right: $("#right-input")?.valueAsNumber } : null;
  const value = sides ? sides.left + sides.right : draft.elapsedStart ? counterValue(draft) : input?.valueAsNumber;
  const weight = ex.load ? Number($("#weight-input").value || 0) : 0;
  const set = validatedSet(ex, value, weight, sides);
  if (!set) return;
  set.order = (recentSet(draft)?.set.order ?? 0) + 1;
  set.kind = draft.setKind === "warmup" ? "warmup" : "work";
  saveSetContext(draft, set);
  const sets = [...draft.sets];
  sets[draft.index] = [...currentGroup(draft), set];
  const next = set.kind === "warmup" || draft.single ? draft.index : nextSessionGroup(draft, sets);
  const ended = next < 0;
  const index = ended ? draft.index : next;
  const now = Date.now();
  const restUntil = sessionRestEnd(draft, next, now);
  if (await updateDraft({
    ...nextSetInputs, sets, index, setStarted: restUntil ?? now,
    weight: index === draft.index ? weight : draft.items[index].weight || 0,
    reviewing: ended,
    restUntil,
  })) {
    lastSetCommit = performance.now();
    const announcement = $("#workout-announcement");
    announcement.textContent = "";
    setTimeout(() => { announcement.textContent = `${ex.name}、${setValue(ex, set)}を記録しました。`; }, 60);
  }
}

function previousWorkoutSets(ex, weight, excludeId) {
  let latest = -Infinity;
  let reference = [];
  for (const entry of data.workouts) {
    const at = Date.parse(entry.date);
    if (entry.id === excludeId || !Number.isFinite(at) || at <= latest) continue;
    const sets = entry.items.filter(item => item.id === ex.id).flatMap(item => item.sets.filter(set => T.workingSet(set) &&
      (!ex.load || (set.weight ?? 0) === weight) && (!usesSides(ex) || Number.isInteger(set.left) && Number.isInteger(set.right))));
    if (sets.length) { latest = at; reference = sets; }
  }
  return reference;
}

function sessionTarget(draft, item, exercise) {
  if (exercise.unit !== "reps" || draft.setKind === "warmup") return item.target;
  const first = currentGroup(draft).find(set => T.workingSet(set) &&
    (!exercise.load || (set.weight ?? 0) === draft.weight) &&
    (!usesSides(exercise) || Number.isInteger(set.left) && Number.isInteger(set.right)));
  if (!first || previousWorkoutSets(exercise, draft.weight, draft.id).length) return item.target;
  const reps = usesSides(exercise) ? Math.min(first.left ?? 0, first.right ?? 0) : first.reps;
  if (!reps) return item.target;
  const adjustment = first.effort === "easy" ? 1 : first.effort === "hard" ? -1 : 0;
  return Math.max(1, Math.min(9999, reps + adjustment));
}

function copyLastWorkoutSet() {
  const draft = activeDraft();
  const set = draft && currentGroup(draft).findLast(T.workingSet);
  if (!set || draft.elapsedStart || draft.reviewing || (draft.restUntil ?? 0) > Date.now()) return;
  return updateDraft({ count: set.reps ?? set.seconds, left: set.left ?? 0, right: set.right ?? 0,
    countEdited: true, weight: set.weight ?? draft.weight });
}

function deferExercise() {
  const draft = activeDraft();
  if (!draft || draft.reviewing || draft.elapsedStart || (draft.restUntil ?? 0) > Date.now()) return;
  const indices = draft.items.map((_, index) => index);
  const remaining = index => !draft.skippedGroups?.includes(index) && workSetCount(draft.sets[index]) < draft.items[index].sets;
  const pending = [...indices.slice(draft.index + 1), ...indices.slice(0, draft.index)].filter(remaining);
  if (!pending.length || !remaining(draft.index)) return;
  const done = indices.filter(index => !remaining(index));
  const order = [...done, ...pending, draft.index];
  const items = order.map(index => draft.items[index]);
  const sets = order.map(index => draft.sets[index] ?? []);
  const skippedGroups = (draft.skippedGroups ?? []).map(index => order.indexOf(index));
  notify(`${T.catalog[currentItem(draft).id].name}を後ろに回しました。`);
  return updateDraft({ ...nextSetInputs, items, sets, skippedGroups, index: done.length,
    weight: draft.items[pending[0]].weight ?? 0, setStarted: Date.now() });
}

function skipExercise() {
  const draft = activeDraft();
  if (!draft) return;
  const next = nextSessionGroup(draft, draft.sets, draft.index, true);
  const skippedGroups = [...new Set([...(draft.skippedGroups ?? []), draft.index])];
  if (next < 0) return updateDraft({ reviewing: true, elapsedStart: null, restUntil: null, skippedGroups });
  return updateDraft({ ...nextSetInputs, index: next, weight: draft.items[next].weight || 0, restUntil: null, skippedGroups, setStarted: Date.now() });
}

function undoSet() {
  const draft = activeDraft();
  const recent = draft && recentSet(draft);
  if (!recent) return;
  const { group: index, ordinal, set: last } = recent;
  const sets = [...draft.sets];
  sets[index] = [...sets[index]];
  sets[index].splice(ordinal, 1);
  return updateDraft({ sets, index, count: last.reps ?? last.seconds, left: last.left ?? 0, right: last.right ?? 0,
    countEdited: true, setEffort: last.effort ?? null, setReserve: last.reserve ?? null, setKind: last.kind ?? "work", setNote: last.note ?? "",
    weight: last.weight ?? 0, reviewing: false, elapsedStart: null, restUntil: null, setStarted: Date.now(),
    skippedGroups: (draft.skippedGroups ?? []).filter(group => group !== index) });
}

function availableSessionExercises(draft) {
  if (!draft.devices) return T.available({ equipment: draft.equipment });
  return C.availableExercises({ ...coachProfile(), devices: draft.devices, regions: draft.regions, regionMode: draft.regionMode });
}

function sessionAlternatives(draft) {
  const allowed = new Set(availableSessionExercises(draft).map(ex => ex.id));
  const id = currentItem(draft).id;
  return (C.alternatives?.(id, { ...coachProfile(), devices: draft.devices, regions: draft.regions, regionMode: draft.regionMode }) ??
    T.alternatives(id, draft.equipment)).filter(ex => allowed.has(ex.id));
}

function replaceExercise() {
  const draft = activeDraft();
  const choices = sessionAlternatives(draft);
  openDialog("種目を変更", `<div class="replacement-list">${choices.map((ex) => `<div class="record-row">
    <span class="record-content"><strong>${escape(ex.name)}</strong><small>${escape(C.equipmentLabel(ex.id))}</small></span>
    ${button("選ぶ", "use-exercise", { kind: "ghost", extra: `data-id="${escape(ex.id)}" aria-label="${escape(ex.name)}に変更"` })}</div>`).join("")}</div>`);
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
  const working = workSetCount(currentGroup(draft));
  const plannedItemId = Object.hasOwn(current, "plannedItemId") ? current.plannedItemId :
    C.planWorkoutItems(draft.plannedWork).find(item => item.id === current.id)?.plannedItemId ?? null;
  const next = { id, target, weight, sets: Math.max(1, current.sets - working), plannedItemId };
  let index = draft.index;
  let skippedGroups = draft.skippedGroups ?? [];
  if (completed) {
    items[index] = { ...current, plannedSets: current.plannedSets ?? current.sets, sets: working };
    skippedGroups = [...skippedGroups.map(group => group > index ? group + 1 : group), index];
    index += 1;
    items.splice(index, 0, next);
    sets.splice(index, 0, []);
  } else {
    items[index] = next;
  }
  if (await updateDraft({ ...nextSetInputs, items, sets, index, skippedGroups, weight, setStarted: Date.now() })) closeDialog();
}

function addSet() {
  const draft = activeDraft();
  if (!draft) return;
  const items = [...draft.items];
  const current = currentItem(draft);
  items[draft.index] = { ...current, plannedSets: current.plannedSets ?? current.sets,
    sets: Math.max(current.sets + 1, workSetCount(currentGroup(draft)) + 1) };
  return updateDraft({ items, single: false, reviewing: false,
    skippedGroups: (draft.skippedGroups ?? []).filter(group => group !== draft.index) });
}

function addExercise() {
  const draft = activeDraft();
  if (!draft) return;
  const allowed = availableSessionExercises(draft);
  openDialog("種目を追加", `<form data-form="add-exercise"><label class="field"><span>種目</span>
    <select name="exercise">${allowed.map(ex => `<option value="${escape(ex.id)}">${escape(ex.name)}（${escape(C.equipmentLabel(ex.id))}）</option>`).join("")}</select></label>
    <div class="dialog-actions"><button class="button primary" type="submit">追加する</button></div></form>`);
}

async function appendExercise(form) {
  const draft = activeDraft();
  const id = new FormData(form).get("exercise");
  const ex = T.catalog[id];
  if (!draft || !ex || !availableSessionExercises(draft).some(item => item.id === id)) return;
  const { target, weight } = T.exerciseTarget(id, { ...data.profile, equipment: draft.equipment }, draft.readiness, data.workouts);
  const items = [...draft.items, { id, target, weight, sets: 1 }];
  const fields = draft.reviewing ? { ...nextSetInputs, index: items.length - 1, weight, reviewing: false, setStarted: Date.now() } : {};
  if (await updateDraft({ items, single: false, ...fields })) closeDialog();
}

function editSet(group, index) {
  const draft = activeDraft();
  const ex = T.catalog[draft?.items[group]?.id];
  const set = draft?.sets[group]?.[index];
  if (!ex || !set) return;
  const sides = usesSides(ex) && Number.isInteger(set.left) && Number.isInteger(set.right);
  openDialog(`${escape(ex.name)}のセットを修正`, `<form data-form="edit-set">
    <input type="hidden" name="group" value="${group}"><input type="hidden" name="index" value="${index}">
    <div class="form-grid">${sides ? `<label class="field"><span>左の回数</span><input name="left" type="number" min="0" max="9999" value="${set.left}" required></label>
    <label class="field"><span>右の回数</span><input name="right" type="number" min="0" max="9999" value="${set.right}" required></label>` :
    `<label class="field"><span>${ex.unit === "sec" ? "秒数" : "回数"}</span>
    <input name="value" type="number" inputmode="numeric" min="1" max="9999" value="${set.reps ?? set.seconds}" required></label>`}
    ${ex.load ? `<label class="field"><span>使用重量（kg）</span><input name="weight" type="number" inputmode="decimal" min="0" max="500" step="0.1" value="${set.weight ?? 0}" required></label>` : ""}
    ${select("effort", "セットのきつさ", { "": "あとで選ぶ", ...effortNames }, set.effort ?? "")}
    <label class="field"><span>メモ</span><input name="note" maxlength="500" value="${escape(set.note ?? "")}"></label></div>
    <div class="dialog-actions"><button class="button primary" type="submit">修正を保存</button>${button("戻る", "close")}</div></form>`);
}

async function saveSetEdit(form) {
  const draft = activeDraft();
  const fields = new FormData(form);
  const group = Number(fields.get("group"));
  const index = Number(fields.get("index"));
  const original = draft?.sets[group]?.[index];
  if (!original) return;
  const sides = fields.has("left") ? { left: Number(fields.get("left")), right: Number(fields.get("right")) } : null;
  const count = sides ? sides.left + sides.right : Number(fields.get("value"));
  const set = validatedSet(T.catalog[draft.items[group].id], count, Number(fields.get("weight")), sides);
  if (!set) return;
  const effort = fields.get("effort");
  if (Object.hasOwn(effortNames, effort)) set.effort = effort;
  const sets = [...draft.sets];
  sets[group] = [...sets[group]];
  sets[group][index] = { ...set, kind: original.kind ?? "work", order: original.order, note: String(fields.get("note")).trim() };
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
      ${button("直前のセットを取り消す", "undo-set", { kind: "ghost" })}${button("セットを追加", "add-set", { kind: "ghost", glyph: "add" })}${button("種目を追加", "add-exercise", { kind: "ghost", glyph: "add" })}</div></form>`
      : `${empty("train", "記録済みのセットがありません", "1セットから保存できます。")}<div class="action-row">${button("セットに戻る", "back-session", { kind: "primary" })}${button("セッションを破棄", "discard-session", { kind: "ghost" })}</div>`}
    </section>`;
}

function sessionModeDialog() {
  const draft = activeDraft();
  if (!draft) return;
  openDialog("筋トレの進め方", `<form data-form="session-mode"><div class="form-grid">
    ${select("mode", "進め方", sessionModes, draft.mode ?? "straight")}
    <label class="field"><span>セット・周回の休憩 秒</span><input name="rest" type="number" min="0" max="3600" value="${draft.rest}" required></label>
    <label class="field"><span>各種目のセット・周回数をそろえる（任意）</span>
      <input name="rounds" type="number" min="1" max="${C.MAX_SETS}" inputmode="numeric"></label></div>
    <p class="form-note">交互セットは隣り合う2種目、サーキットはすべての種目を順に回ります。EMOMは1分ごとに次のセットを始めます。</p>
    <div class="dialog-actions"><button class="button primary" type="submit">設定を適用</button></div></form>`);
}

async function saveSessionMode(form) {
  const draft = activeDraft();
  const fields = new FormData(form);
  const mode = fields.get("mode");
  const rest = Number(fields.get("rest"));
  const rounds = Number(fields.get("rounds"));
  if (!draft || !Object.hasOwn(sessionModes, mode) || !Number.isSafeInteger(rest) || rest < 0 || rest > 3600) return;
  const items = rounds ? draft.items.map((item, index) => ({ ...item, plannedSets: item.plannedSets ?? item.sets,
    sets: Math.max(rounds, workSetCount(draft.sets[index]) + Number(index === draft.index)) })) : draft.items;
  if (await updateDraft({ items, mode, rest, single: draft.single && !rounds, setStarted: Date.now() })) closeDialog();
}

async function saveWorkout(form) {
  const draft = activeDraft();
  if (!draft || loggedSets(draft) < 1) return;
  const entry = {
    id: draft.id, date: new Date(draft.started).toISOString(), activityDay: draft.activityDay, title: draft.title,
    duration: Math.max(1, Math.floor(((draft.activeMilliseconds ?? 0) + activeMilliseconds) / 1000)),
    readiness: draft.readiness, effort: new FormData(form).get("effort"),
    ...C.reference(draft),
    ...(draft.plannedWork?.length ? { plannedWork: draft.plannedWork } : {}),
    rest: draft.rest, mode: draft.mode ?? "straight", ...(draft.placeId ? { placeId: draft.placeId } : {}),
    items: draft.items.flatMap((item, index) => {
      const sets = draft.sets[index] ?? [];
      if (!sets.length) return [];
      const working = sets.filter(set => set.kind !== "warmup");
      const [first] = working;
      const singleWeight = working.length && working.every((set) => (set.weight ?? 0) === (first.weight ?? 0));
      return [{ id: item.id, sets, ...(Object.hasOwn(item, "plannedItemId") ? { plannedItemId: item.plannedItemId } :
        draft.plannedWork?.some(planned => planned.id === item.id) ? {} : { plannedItemId: null }), planned: { sets: item.plannedSets ?? item.sets, target: item.target,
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
  const recordedSets = entry.items.flatMap(item => item.sets);
  const work = recordedSets.filter(T.workingSet).length;
  const warmup = recordedSets.length - work;
  result = { kind: "workout", id: entry.id, title: entry.title,
    subtitle: `${entry.items.length}種目 · 本番${work}セット${warmup ? `・ウォームアップ${warmup}セット` : ""}`,
    comparison, changes };
  go("result");
}

const gpsLabels = {
  off: "GPS オフ", searching: "位置情報を取得中", active: "GPS で計測中", weak: "GPS の精度が低い",
  unavailable: "GPS を利用できません", denied: "位置情報の許可がありません", error: "GPS に接続できません",
};

const runIntervalNames = { run: "走る", walk: "歩く" };
const runModeLabels = { outdoor: "屋外 GPS", treadmill: "トレッドミル", manual: "手入力" };
const runningPrefs = () => R.readRunningSettings(data.running);
const runTimeGoalLabel = seconds => seconds % 60 === 0 ? `${seconds / 60}分` : R.formatTime(seconds);

function selectedRunOptions(showError = true) {
  const intervalPlan = runPractice === "walkRun" ? R.walkRunPlan : runPractice === "custom" ? R.intervalPlan(customIntervals) : null;
  if (runPractice === "custom" && !intervalPlan) {
    const invalid = $(".run-interval-editor input:invalid");
    const error = $("#run-interval-error");
    if (showError && error) {
      error.textContent = invalid?.id === "run-rounds" ? `周数は1〜${R.maxIntervalRounds}で入力してください。` : "区間の長さは5〜3600秒で入力してください。";
      error.hidden = false;
      invalid?.focus();
    }
    return null;
  }
  return { name: selectedRunName, mode: selectedRunMode, intervalPlan, goalSeconds: selectedRunGoal,
    goalMeters: selectedRunDistance, goalPaceSeconds: selectedRunPace };
}

function startPlannedRun(raw, { start = false } = {}) {
  if (currentRun()) { go("run"); return; }
  const plan = R.preset(raw);
  if (!plan) return;
  selectedRunMode = plan.mode;
  selectedRunName = plan.name;
  selectedCourseSlotId = typeof raw.courseSlotId === "string" ? raw.courseSlotId : "";
  selectedRunGoal = plan.goalSeconds;
  selectedRunDistance = plan.goalMeters;
  selectedRunPace = plan.goalPaceSeconds;
  runPractice = plan.intervalPlan ? "custom" : "free";
  if (plan.intervalPlan) customIntervals = plan.intervalPlan;
  saveRunRoute = false;
  go("run");
  if (start) startSelectedRun();
}

function runSavedOptions() {
  const { last, presets, sound, vibration, paceCue, paceCueSound, paceCueVibration } = runningPrefs();
  return `<div class="run-saved-options">
    ${last ? button("前回と同じ練習を開始", "start-last-run", { kind: "secondary", glyph: "play" }) : ""}
    ${presets.length ? `<section class="app-line-panel run-presets"><h2>保存した練習</h2>
      ${presets.map(plan => `<div class="run-preset"><span><strong>${escape(plan.name)}</strong><small>${escape(runPlanSummary(plan))}</small></span>
        ${button("選択", "select-run-preset", { kind: "ghost", extra: `data-id="${escape(plan.id)}" aria-label="${escape(plan.name)}を選択"` })}
        ${button("削除", "remove-run-preset", { kind: "ghost", extra: `data-id="${escape(plan.id)}" aria-label="${escape(plan.name)}を削除"` })}</div>`).join("")}</section>` : ""}
    <details class="run-preferences"><summary>ロック中の合図</summary>
      <label><input type="checkbox" data-run-pref="sound" ${sound ? "checked" : ""}> 走る・歩く・終了を音で知らせる</label>
      <label><input type="checkbox" data-run-pref="vibration" ${vibration ? "checked" : ""}> 走る・歩く・終了を振動で知らせる</label>
    </details>
    <details class="run-preferences" ${paceCue !== "off" ? "open" : ""}><summary>ペース案内</summary>
      <label class="field"><span>知らせるタイミング</span><select data-run-pref="paceCue">${Object.entries({ off: "オフ", "500m": "500mごと", "1km": "1kmごと", target: "目標ペースとの差が続いたとき" }).map(([value, label]) => `<option value="${value}" ${paceCue === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><input type="checkbox" data-run-pref="paceCueSound" ${paceCueSound ? "checked" : ""}> 音声で知らせる</label>
      <label><input type="checkbox" data-run-pref="paceCueVibration" ${paceCueVibration ? "checked" : ""}> 振動で知らせる</label>
      ${paceCue === "target" && !selectedRunPace ? '<p class="form-note">ランの目標でペースを設定すると案内が始まります。</p>' : ""}
    </details>
  </div>`;
}

function runPlanSummary(plan) {
  return [runModeLabels[plan.mode], plan.goalSeconds ? runTimeGoalLabel(plan.goalSeconds) : "",
    plan.goalMeters ? `${number(plan.goalMeters / 1000, 3)} km` : "",
    plan.goalPaceSeconds ? `${R.formatPace(plan.goalPaceSeconds)}/km` : "",
    plan.intervalPlan ? `${plan.intervalPlan.steps.length}区間 × ${plan.intervalPlan.rounds}周` : ""].filter(Boolean).join(" · ");
}

function runOptions() {
  const practiceNames = { free: "自由に走る", walkRun: "ウォーク＆ラン", custom: "区間を組む" };
  const goals = [[null, null, "目標なし"], ...[600, 1200, 1800].map(seconds => [seconds, null, `${seconds / 60}分`]),
    ...[3000, 5000, 10000].map(meters => [null, meters, `${meters / 1000} km`])];
  return `<fieldset class="field run-options"><legend>練習メニュー</legend>
    <div class="segmented">${Object.entries(practiceNames).map(([id, label]) =>
      button(label, "run-practice", { extra: `data-practice="${id}" aria-pressed="${runPractice === id}"` })).join("")}</div>
  </fieldset>
  <fieldset class="field run-options"><legend>目標</legend><div class="segmented">
    ${goals.map(([seconds, meters, label]) => button(label, "run-goal", {
      extra: `data-seconds="${seconds ?? 0}" data-meters="${meters ?? 0}" aria-pressed="${seconds === selectedRunGoal && meters === selectedRunDistance}"`,
    })).join("")}</div>
    <div class="action-row">
      ${button("距離・時間・ペースを指定", "edit-run-goals", { kind: "ghost", glyph: "edit" })}
      ${button("練習を保存", "save-run-preset", { kind: "ghost", glyph: "add" })}
    </div>
    ${selectedRunGoal || selectedRunDistance || selectedRunPace ? `<p class="form-note">${escape(runPlanSummary(selectedRunOptions(false) ?? {}))}</p>` : ""}
    ${selectedRunDistance && selectedRunMode !== "outdoor" ? '<p class="form-note">最後に距離を入力すると達成を確認できます。</p>' : ""}
  </fieldset>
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
  if (currentRun()) return;
  const plan = selectedRunOptions();
  if (!plan) return;
  if (plan.mode === "manual") { runForm(false, plan, selectedCourseSlotId); return; }
  const { sound, vibration, paceCue, paceCueSound, paceCueVibration } = runningPrefs();
  tracker.start({ ...plan, gps: plan.mode === "outdoor", practice: plan.name, courseSlotId: selectedCourseSlotId,
    sound, vibration, paceCue, paceCueSound, paceCueVibration, saveRoute: saveRunRoute });
  saveRunRoute = false;
}

function editRunGoals() {
  openDialog("ランの目標", `<form data-form="run-goals">
    <div class="form-grid">
      <label class="field"><span>距離 km</span><input type="number" name="km" inputmode="decimal" min="0.001" max="500" step="0.001" value="${selectedRunDistance ? selectedRunDistance / 1000 : ""}"></label>
      <label class="field"><span>時間 分</span><input type="number" name="minutes" inputmode="numeric" min="0" max="1440" value="${selectedRunGoal ? Math.floor(selectedRunGoal / 60) : ""}"></label>
      <label class="field"><span>時間 秒</span><input type="number" name="seconds" inputmode="numeric" min="0" max="59" value="${selectedRunGoal ? selectedRunGoal % 60 : ""}"></label>
      <label class="field"><span>目標ペース 分:秒/km</span><input type="text" name="pace" placeholder="例 6:30" maxlength="5" value="${selectedRunPace ? R.formatPace(selectedRunPace) : ""}"></label>
    </div>
    <p class="form-note">距離か時間のどちらかを目標にできます。目標ペースは併せて設定できます。</p>
    <p class="field-error" data-error role="alert" hidden></p>
    <div class="dialog-actions"><button type="submit" class="button primary">目標を設定する</button></div>
  </form>`);
}

function saveRunGoals(form) {
  const fields = new FormData(form);
  const seconds = Number(fields.get("minutes")) * 60 + Number(fields.get("seconds"));
  const meters = Math.round(Number(fields.get("km")) * 1000);
  const pace = String(fields.get("pace")).trim();
  const components = /^(\d{1,2}):([0-5]\d)$/.exec(pace);
  const paceSeconds = components ? Number(components[1]) * 60 + Number(components[2]) : null;
  let message = "";
  if (seconds && meters) message = "距離か時間のどちらかだけを入力してください。";
  else if (seconds && !R.timeGoal(seconds)) message = "時間は24時間まで設定できます。";
  else if (pace && !R.paceGoal(paceSeconds)) message = "ペースは1:00〜60:00の形式で入力してください。";
  if (message) {
    const error = form.querySelector("[data-error]");
    error.textContent = message;
    error.hidden = false;
    return;
  }
  selectedRunGoal = R.timeGoal(seconds);
  selectedRunDistance = R.distanceGoal(meters);
  selectedRunPace = R.paceGoal(paceSeconds);
  closeDialog();
  paint();
}

function nameRunPreset() {
  if (!selectedRunOptions()) return;
  openDialog("練習を保存", `<form data-form="run-preset">
    <label class="field"><span>練習名</span><input type="text" name="name" maxlength="60" value="${escape(selectedRunName)}" required></label>
    <div class="dialog-actions"><button type="submit" class="button primary">保存する</button></div>
  </form>`);
}

async function saveRunPreset(form) {
  const options = selectedRunOptions();
  const name = new FormData(form).get("name");
  const preset = R.preset({ ...options, name, id: newId() });
  if (!options || !preset?.name) return notify("練習名を入力してください。");
  const running = runningPrefs();
  if (!await saveData({ ...data, running: R.readRunningSettings({ ...running, presets: [preset, ...running.presets] }) })) return;
  selectedRunName = preset.name;
  closeDialog();
  paint();
  notify("練習を保存しました。");
}

function removeRunPreset(id) {
  const preset = runningPrefs().presets.find(value => value.id === id);
  if (!preset) return;
  openDialog("保存した練習を削除しますか？", `<p>${escape(preset.name)}</p><div class="dialog-actions">
    ${button("削除する", "confirm")}${button("キャンセル", "close", { kind: "primary" })}</div>`, async () => {
    const running = runningPrefs();
    if (await saveData({ ...data, running: { ...running, presets: running.presets.filter(value => value.id !== id) } })) {
      closeDialog();
      paint();
    }
  });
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
  if (phase === "idle") {
    return `${titleBlock("ラン", "", button("手入力で記録", "manual-run", { glyph: "edit" }))}
    ${exerciseTabs("run")}
    <div class="run-setup">
      <div class="segmented run-modes" role="group" aria-label="計測モード">
        ${Object.entries(runModeLabels).map(([mode, label]) => button(label, "run-mode", { kind: "ghost",
          extra: `data-mode="${mode}" aria-pressed="${selectedRunMode === mode}"` })).join("")}
      </div>
      <p class="run-status">${selectedRunMode === "outdoor" ? (tracker.isNativeGps
        ? "画面をロックしても距離と時間を計測できます。" : "GPS計測中は画面を開いてください。")
        : selectedRunMode === "treadmill" ? "時間を計測。距離は終了後に入力できます。" : "終了したランの時間と距離を記録します。"}</p>
      ${selectedRunMode === "outdoor" && nativeApp?.getFinishedRunRoute ? `<label class="check-line">
        <input type="checkbox" id="save-run-route" ${saveRunRoute ? "checked" : ""}>今回の経路を端末に保存する</label>` : ""}
      <div class="run-setup-start">${button(selectedRunMode === "manual" ? "記録を入力する" : "計測を始める", "start-run", { kind: "primary", glyph: "play" })}</div>
      ${runOptions()}
      ${runSavedOptions()}
    </div>`;
  }
  const moving = phase === "running" || phase === "paused";
  const goal = R.timeGoal(runState.goalSeconds);
  const meters = R.distanceGoal(runState.goalMeters);
  const targetPace = R.paceGoal(runState.goalPaceSeconds);
  const statusGoal = goal ? `時間目標 ${runTimeGoalLabel(goal)}` : meters ? `距離目標 ${meters / 1000} km` : "";
  return `<section class="active-run-screen">
    <header class="active-run-head">
      <div><h1>${escape(runState.practice || "ラン")}</h1><p class="run-status" role="status" id="run-status"></p></div>
      ${moving ? button("終了・保存", "finish-run", { kind: "ghost", glyph: "check" }) : ""}
    </header>
    <div class="run-live-time"><span>経過時間</span><strong id="run-time">00:00</strong></div>
    <div class="run-live-values">
      <div><span>距離</span><strong id="run-distance">0.00</strong><small> km</small></div>
      <div><span>平均ペース</span><strong id="run-pace">—</strong><small> /km</small></div>
    </div>
    ${runState.interval ? runIntervalPanel() : ""}
    <div class="run-live-progress">
      ${statusGoal ? `<div><p class="run-split">${statusGoal} <strong id="run-goal-status"></strong></p>
        <progress id="run-goal-progress" class="session-progress" aria-label="${statusGoal}の進捗" max="${goal ?? meters}" value="0"></progress></div>` : ""}
      ${targetPace ? `<p class="run-split">目標ペース ${R.formatPace(targetPace)}/km <strong id="run-pace-guidance"></strong></p>` : ""}
      <p class="run-split" id="run-split" hidden>最新1kmラップ <strong></strong></p>
      <p class="run-split" id="run-manual-lap" role="status" hidden>ラップ <strong></strong></p>
    </div>
    <div class="action-row run-actions">
      ${phase === "starting" ? button("計測を準備中", "start-run", { kind: "primary", glyph: "clock", extra: "disabled" })
        : phase === "running" ? button("一時停止", "pause-run", { kind: "primary", glyph: "clock" })
        : phase === "paused" ? button("計測を再開", "resume-run", { kind: "primary", glyph: "play" })
        : button("記録を確認する", "review-run", { kind: "primary", glyph: "check" })}
      ${phase === "running" ? button("ラップ", "mark-run-lap", { glyph: "clock" }) : ""}
      ${phase === "finished" ? button("この計測を破棄", "discard-run", { kind: "ghost" }) : ""}
    </div>
  </section>`;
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
    const progress = $("#run-goal-progress");
    progress.value = Math.min(goal ?? meters, current);
    progress.dataset.complete = String(remaining === 0);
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
  const manualLap = $("#run-manual-lap");
  const laps = runState.manualLaps ?? [];
  manualLap.hidden = !laps.length;
  if (laps.length) {
    const details = manualLap.querySelector("strong");
    const value = `${laps.length} · ${R.formatTime(laps.at(-1)[0] - (laps.at(-2)?.[0] ?? 0))}`;
    if (details.textContent !== value) details.textContent = value;
  }
  const guidance = $("#run-pace-guidance");
  if (guidance) {
    const recent = runState.recentPaceSeconds;
    const target = runState.goalPaceSeconds;
    const difference = recent - target;
    let message = "走る区間の直近300 mで計測";
    if (runState.source !== "gps") message = "距離を入力したあとで比較";
    else if (runState.gps === "weak") message = "GPSの精度が低いため一時停止";
    else if (runState.interval?.type === "walk") message = "次の走る区間で再開";
    else if (Number.isFinite(recent)) message = Math.abs(difference) <= 2 ? "目標ペースどおり" :
      `${R.formatPace(recent)}/km · 目標より${Math.abs(difference)}秒${difference < 0 ? "速い" : "遅い"}`;
    if (guidance.textContent !== message) guidance.textContent = message;
  }
  let status = gpsLabels[runState.gps];
  if (runState.phase === "starting") status = runState.source === "gps" ? "GPSの準備中" : "タイマーを準備中";
  if (runState.source === "manual" && runState.phase === "running") status = runState.gps === "off" ? "時間を計測中" : `${status}。時間を計測中`;
  if (runState.phase === "paused") status = runState.recovered
    ? "前回の計測を復元しました。再開または保存できます。"
    : ["unavailable", "denied", "error"].includes(runState.gps) && runState.source === "gps"
      ? `${status}。ここまでを保存できます。` : "一時停止中";
  if (runState.phase === "finished") status = "計測終了。保存前に距離を確認できます。";
  if (runState.gps === "active" && runState.phase === "running" && Number.isFinite(runState.accuracyMeters)) status += ` · 精度 約${Math.round(runState.accuracyMeters)}m`;
  if ($("#run-status").textContent !== status) $("#run-status").textContent = status;
}

function runForm(measured = false, manualPlan = null, courseSlotId = "") {
  if (measured && runState.phase !== "finished") return;
  const id = measured ? runState.id : newId();
  if (!measured) manualRunDraft = { id, plan: manualPlan, courseSlotId };
  const seconds = measured ? Math.max(0, Math.floor(runState.seconds)) : 0;
  const distance = measured ? (Math.round(runState.distanceKm * 1000) / 1000) : "";
  const plan = measured ? runState : manualPlan;
  const goal = R.timeGoal(plan?.goalSeconds);
  const meters = R.distanceGoal(plan?.goalMeters);
  const targetPace = R.paceGoal(plan?.goalPaceSeconds);
  const intervals = R.intervalPlan(plan?.intervalPlan);
  const recordedRoute = measured && tracker.finishedRoute(id) !== null;
  openDialog(measured ? "ランを保存" : "ランを手入力", `<form data-form="save-run">
    <input type="hidden" name="measured" value="${measured ? "1" : "0"}">
    <input type="hidden" name="entry_id" value="${escape(id)}">
    <div class="form-grid">
      <label class="field"><span>時間（分）</span><input name="minutes" type="number" inputmode="numeric" min="0" max="1439" step="1" value="${Math.floor(seconds / 60)}" required></label>
      <label class="field"><span>時間（秒）</span><input name="seconds" type="number" inputmode="numeric" min="0" max="59" step="1" value="${seconds % 60}" required></label>
      <label class="field"><span>距離（km）</span><input name="distance" type="number" inputmode="decimal" min="0" max="500" step="0.001" value="${distance}" placeholder="例：2.5"></label>
    </div>
    ${goal ? `<p class="form-note">時間目標 ${runTimeGoalLabel(goal)}</p>` : ""}
    ${meters ? `<p class="form-note">距離目標 ${meters / 1000} km</p>` : ""}
    ${targetPace ? `<p class="form-note">目標ペース ${R.formatPace(targetPace)}/km</p>` : ""}
    ${!measured && intervals ? '<label class="check-line"><input type="checkbox" name="intervals-completed">予定の全区間を実施した</label>' : ""}
    ${recordedRoute ? '<label class="check-line"><input type="checkbox" name="route" checked>計測した経路も保存する</label>' : ""}
    ${select("effort", "今回のきつさ（任意）", { "": "選ばない", ...effortNames }, "")}
    <p class="form-note">${measured && runState.distanceKm > 0 ? "GPS距離は修正できます。" : "時間だけでも保存できます。"}</p>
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
  if (!id || (measured ? runState.phase !== "finished" || runState.id !== id : manualRunDraft?.id !== id)) return;
  const existing = data.runs.find((item) => item.id === id);
  if (existing) {
    if (measured) {
      flushSharedDays();
      tracker.acknowledgeSaved(id);
    }
    closeDialog();
    return;
  }
  const gps = measured && runState.source === "gps" && runState.distanceKm > 0;
  const runEvidence = measured ? T.readRunEvidence(runState.runEvidence) : null;
  const corrected = measured && (validated.seconds !== runState.seconds || Math.abs(runState.distanceKm - distance) >= 0.00051);
  const plan = measured ? runState : manualRunDraft.plan;
  const mode = measured ? runState.mode ?? (runState.source === "gps" ? "outdoor" : "treadmill") : "manual";
  const practice = measured ? runState.practice : plan?.name;
  const courseSlotId = measured ? runState.courseSlotId : manualRunDraft.courseSlotId;
  const goal = R.timeGoal(plan?.goalSeconds);
  const meters = R.distanceGoal(plan?.goalMeters);
  const goalPaceSeconds = R.paceGoal(plan?.goalPaceSeconds);
  const intervalPlan = R.intervalPlan(plan?.intervalPlan);
  const courseRun = currentProgram()?.slots.find(slot => slot.id === courseSlotId && slot.kind === "run")?.run;
  const intervalElapsed = measured ? Math.min(runState.seconds, validated.seconds) : validated.seconds;
  const interval = intervalPlan ? R.intervalAt(intervalPlan, intervalElapsed) : null;
  const confirmedIntervals = !measured && fields.has("intervals-completed");
  let completedIntervals = 0;
  if (interval && (measured || confirmedIntervals)) completedIntervals = interval.complete ? interval.total : interval.index - 1;
  const effort = fields.get("effort");
  const manualLaps = measured ? R.laps(runState.manualLaps, runState.seconds) : null;
  const route = measured && fields.has("route") ? tracker.finishedRoute(id) : null;
  const date = measured ? runState.date : validated.date;
  const entry = { id, date, activityDay: T.activityDay({ activityDay: measured ? runState.activityDay : null, date }),
    duration: validated.seconds, distance: validated.distanceKm, source: gps ? "gps" : "manual", mode,
    ...(practice ? { practice, name: practice } : {}),
    ...(courseSlotId ? { courseSlotId } : {}),
    ...(courseSlotId ? { prescribedRun: courseRun ?? { goalSeconds: goal, goalMeters: meters, goalPaceSeconds, intervalPlan } } : {}),
    ...(Object.hasOwn(effortNames, effort) ? { effort } : {}),
    ...(goal ? { goalSeconds: goal } : {}),
    ...(meters ? { goalMeters: meters } : {}),
    ...(goalPaceSeconds ? { goalPaceSeconds } : {}),
    ...(interval ? { intervalPlan, intervalElapsed, completedIntervals } : {}),
    ...(manualLaps?.length ? { manualLaps } : {}),
    ...(route ? { route, routeTruncated: runState.routeTruncated === true } : {}),
    ...(corrected ? { edited: true } : {}), ...(runEvidence ? { runEvidence } : {}),
    ...(gps && runState.lapSeconds?.length ? { lapSeconds: runState.lapSeconds } : {}) };
  const comparison = T.compareRun(entry, data.runs);
  runSaving = true;
  let changes = [];
  try {
    const running = { ...runningPrefs(), last: R.preset({ ...entry, name: practice }) };
    const next = adaptedData(addSharedDay({ ...data, runs: [...data.runs, entry], running }, entry.activityDay), data.draft);
    changes = next.adjustments !== data.adjustments ? next.adjustments.changes : [];
    if (!await saveData(next)) return;
  } finally {
    runSaving = false;
  }
  flushSharedDays();
  if (measured) tracker.acknowledgeSaved(id);
  selectedCourseSlotId = "";
  manualRunDraft = null;
  result = { ...entry, kind: "run", title: practice || "ラン",
    subtitle: `${R.formatTime(entry.duration)}${entry.distance ? ` · ${number(entry.distance, 3)} km` : ""}`, comparison, changes };
  closeDialog();
  go("result");
}

const metric = (label, value, suffix = "") => `<div class="metric"><span>${label}</span><strong>${value}</strong>${suffix ? `<small>${suffix}</small>` : ""}</div>`;
function runBests(run) {
  if (!run.distance && !run.duration) return empty("trophy", "ランの記録はまだありません", "最初に保存したランが自己ベストになります。");
  return `<div class="metric-grid">
  ${metric("最長距離", run.distance ? number(run.distance, 3) : "—", "km")}
  ${metric("最長時間", run.duration ? R.formatTime(run.duration) : "—")}</div>
  <h3>距離別ベスト</h3><p class="form-note">スタートから各距離に到達したタイム</p>
  <div class="metric-grid">${T.runBestDistances.map(distance => metric(`${distance} km`,
    run.times?.[distance] ? R.formatTime(run.times[distance]) : "—")).join("")}</div>
  <h3>途中区間の最速</h3><p class="form-note">GPSが連続した区間のタイム</p>
  <div class="metric-grid">${T.runBestDistances.map(distance => metric(`途中 ${distance} km`,
    run.rollingTimes?.[distance] ? R.formatTime(run.rollingTimes[distance]) : "—")).join("")}</div>`;
}

function entryList() {
  const entries = [
    ...(historyFilter !== "runs" ? data.workouts.map((item) => ({ ...item, type: "workout" })) : []),
    ...(historyFilter !== "workouts" ? data.runs.map((item) => ({ ...item, type: "run" })) : []),
  ].filter(entry => {
    const day = T.activityDay(entry);
    if (historyDetails.from && (!day || day < historyDetails.from) || historyDetails.to && (!day || day > historyDetails.to)) return false;
    if (historyDetails.place && (entry.placeId ?? "none") !== historyDetails.place) return false;
    if (!(historyDetails.exercise || historyDetails.device)) return true;
    if (entry.type === "run") return !historyDetails.exercise && historyDetails.device === "treadmill" && entry.mode === "treadmill";
    return entry.items.some(item => {
      const exercise = T.catalog[item.id];
      return (!historyDetails.exercise || item.id === historyDetails.exercise) && (!historyDetails.device ||
        (historyDetails.device === "body" ? exercise && !exercise.devices.length : exercise?.devices.includes(historyDetails.device)));
    });
  }).sort((a, b) => new Date(b.date) - new Date(a.date));
  if (!entries.length && (historyFilter !== "all" || Object.values(historyDetails).some(Boolean))) {
    return empty("history", "条件に合う記録がありません", "期間や種目を変えると、ほかの記録を確認できます。");
  }
  return recordRows(entries);
}

function historyFilters() {
  const fields = historyDetails;
  return `<details class="history-filters" ${Object.values(fields).some(Boolean) ? "open" : ""}><summary>種目・器具・場所・期間で絞る</summary>
    <form data-form="history-details" class="setup-form"><div class="form-grid">
      ${select("exercise", "種目", { "": "すべて", ...Object.fromEntries(Object.values(T.catalog).map(ex => [ex.id, escape(ex.name)])) }, fields.exercise ?? "")}
      ${select("device", "器具", { "": "すべて", body: "器具なし", ...C.deviceNames, treadmill: "ランニングマシン" }, fields.device ?? "")}
      ${select("place", "場所", { "": "すべて", none: "場所の記録なし", ...Object.fromEntries(data.places.map(place => [place.id, escape(place.name)])) }, fields.place ?? "")}
      <label class="field"><span>開始日</span><input name="from" type="date" value="${escape(fields.from ?? "")}"></label>
      <label class="field"><span>終了日</span><input name="to" type="date" value="${escape(fields.to ?? "")}"></label>
    </div><p class="field-error" data-field-error="dates" role="alert" hidden></p><div class="action-row">
      <button type="submit" class="button primary">この条件で表示</button>${button("絞り込みを解除", "clear-history-details", { kind: "ghost" })}</div></form></details>`;
}

function applyHistoryDetails(form) {
  const fields = Object.fromEntries(new FormData(form));
  if (fields.from && fields.to && fields.from > fields.to) return showFieldError(form, "dates", "終了日は開始日以降を選んでください。");
  historyDetails = fields;
  paint();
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
    const sideValues = Object.entries(record.bySide ?? {}).map(([side, best]) => `${side === "left" ? "左" : "右"}${best.best}回`);
    const value = sideValues.length ? sideValues.join(" · ") : record.seconds ? `${record.seconds}秒` : record.weight ?
      `${number(record.weight)} kg · ${record.repsByWeight[record.weight]}回` : `${record.reps}回`;
    return `<button class="record-row record-button" type="button" data-action="history-exercise" data-id="${ex.id}"><span class="tile-icon">${icon("train")}</span><span class="record-content"><strong>${escape(ex.name)}</strong><small>${escape(ex.group)} · 推移を見る</small></span><b>${value}</b></button>`;
  }).join("") || empty("trophy", "筋トレの記録はまだありません", "保存した筋トレから最高のセットを表示します。");
}

function historyView() {
  const records = T.bests(data.workouts, data.runs);
  const tabs = `<div class="segmented records-top-tabs" role="group" aria-label="記録の表示">
    ${[["weekly", "集計"], ["activity", "履歴"], ["trends", "推移"], ["bests", "自己ベスト"]].map(([value, label]) => button(label, "history-tab", {
      kind: historyTab === value ? "primary" : "ghost", extra: `data-value="${value}" aria-pressed="${historyTab === value}"`,
    })).join("")}</div>`;
  const body = historyTab === "weekly" ? weeklyReportView() : historyTab === "trends" ? historyTrendsView() : `<div class="subgrid history-grid">
    <section class="card">
      ${section(historyTab === "activity" ? "運動の履歴" : "筋トレの自己ベスト")}
      ${historyTab === "activity" ? historyFilters() : ""}
      ${historyTab === "activity" ? `<div class="filter-row" role="group" aria-label="運動の種類">${[["all", "すべて"], ["workouts", "筋トレ"], ["runs", "ラン"]].map(([value, label]) => `<button class="chip ${historyFilter === value ? "active" : ""}" data-action="history-filter" data-value="${value}" aria-pressed="${historyFilter === value}">${label}</button>`).join("")}</div><div>${entryList()}</div>` : `<div>${exercisesBests(records.exercises)}</div>`}
    </section>
    <div class="stack">${weeklyCard()}<section class="card">${section("ランの自己ベスト")}${runBests(records.run)}</section></div>
  </div>`;
  return `${titleBlock("進捗", "")}${goalProgressSummary()}${data.recordUndo ? `<div class="action-row">${button("直前の記録変更を取り消す", "record-undo", { kind: "ghost" })}</div>` : ""}
    <div class="records-workspace">${tabs}${body}</div>`;
}

const dayDisplay = (day, options) => formatDate(`${day}T12:00:00`, options);

function recordChart(rows, format) {
  const maximum = Math.max(1, ...rows.map(({ value }) => value));
  return `<ol class="records-chart">${rows.map(({ day, value, id }) => `<li><time datetime="${day}">${dayDisplay(day, { month: "numeric", day: "numeric" })}</time>
      <span class="records-chart-track" aria-hidden="true"><i style="width:${Math.max(0, 100 * value / maximum)}%"></i></span>
      ${id ? button(format(value), "record", { kind: "ghost", extra: `data-type="workout" data-id="${escape(id)}" aria-label="${dayDisplay(day)}、${escape(format(value))}の記録を見る"` }) : `<strong>${format(value)}</strong>`}</li>`).join("")}</ol>`;
}

function planActualChart(index, month, today) {
  const program = currentProgram();
  const week = C.offset(today, -((new Date(`${today}T12:00:00`).getDay() + 6) % 7));
  const first = historyPlanScale === "month" ? month : week;
  const last = historyPlanScale === "month" ? C.offset(recordsModel.monthDate(month, 1), -1) : C.offset(week, 6);
  const rows = [];
  for (let day = first; day && day <= last; day = C.offset(day, 1)) {
    const slot = program?.slots.find(row => row.day === day && !row.skipped);
    const record = index.get(day);
    const count = (record?.workouts ?? 0) + (record?.runs ?? 0);
    if (!count && !slot) continue;
    const progress = slot && C.slotProgress(program, slot, data.workouts, data.runs);
    const reduction = progress?.status === "partial" ? "・一部実施" : progress?.status === "complete" ? "・完了" : "";
    rows.push({ day, slot, count, reduction });
  }
  const max = Math.max(1, ...rows.map(row => row.count));
  const bars = rows.map(({ day, slot, count, reduction }) => `<li><button type="button" class="plan-actual-day" data-action="${count ? "history-day" : "open-planned-day"}" data-day="${day}">
    <time datetime="${day}">${dayDisplay(day, { month: "numeric", day: "numeric" })}</time><span>
      <span class="plan-actual-label">予定 ${slot ? "1" : "0"}件 · 実績 ${count}件${reduction}</span>
      <span class="plan-actual-bars" aria-hidden="true"><i style="width:${slot ? 100 / max : 0}%"></i><b style="width:${count * 100 / max}%"></b></span></span></button></li>`).join("");
  return `<section class="card plan-actual">${section("予定と実績", `${displayDay(first)}〜${displayDay(last)}`)}
    <div class="segmented" role="group" aria-label="予定と実績の期間">${Object.entries({ week: "今週", month: "選択中の月" }).map(([value, label]) =>
      button(label, "history-plan-scale", { kind: historyPlanScale === value ? "primary" : "ghost", extra: `data-value="${value}" aria-pressed="${historyPlanScale === value}"` })).join("")}</div>
    ${bars ? `<ol>${bars}</ol>` : '<p class="form-note">この期間の予定と記録はありません。</p>'}</section>`;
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
    </section>${planActualChart(index, month, today)}</div>`;
}

function openRecordDay(day) {
  const entries = recordsModel.activityIndex(data.workouts, data.runs).get(day)?.entries;
  if (!entries) return;
  openDialog(dayDisplay(day), recordRows(entries.sort((left, right) => new Date(right.date) - new Date(left.date))));
}

function historyExercise(id, preferredWeight, preferredSide) {
  if (!Object.hasOwn(T.catalog, id)) return;
  const ex = T.catalog[id];
  const setBest = T.bests(data.workouts, []).exercises[id];
  const side = usesSides(ex) && ["left", "right"].includes(preferredSide) ? preferredSide : "";
  const matchingWeights = side ? setBest?.bySide?.[side]?.repsByWeight : setBest?.repsByWeight;
  const recordedWeights = Object.keys(matchingWeights ?? {}).map(Number);
  const weights = (recordedWeights.length ? recordedWeights : [...new Set(Object.values(setBest?.bySide ?? {})
    .flatMap(best => Object.keys(best.repsByWeight).map(Number)))]).sort((a, b) => b - a);
  const weight = ex.load && weights.includes(preferredWeight) ? preferredWeight : weights[0] ?? 0;
  const progress = recordsModel.exerciseProgress(id, weight, data.workouts, data.profile, new Date(), side);
  const label = value => value === null ? "—" : `${number(value)}${unit(ex)}`;
  const delta = prior => prior === null ? "—" : `${progress.latest - prior > 0 ? "+" : ""}${number(progress.latest - prior)}${unit(ex)}`;
  const weightSelector = ex.load ? `<label class="field"><span>比較する重量</span><select data-history-exercise="${id}">
    ${weights.map(value => `<option value="${value}" ${value === weight ? "selected" : ""}>${number(value, 3)} kg</option>`).join("")}</select></label>` : "";
  const sideSelector = usesSides(ex) ? `<label class="field"><span>比較する側</span><select name="history-side" data-exercise="${id}" data-weight="${weight}">
    ${Object.entries({ "": "両側", left: "左", right: "右" }).map(([value, label]) =>
      `<option value="${value}" ${side === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>` : "";
  if (!progress) return openDialog(`${escape(ex.name)}の推移`, `${weightSelector}${sideSelector}<p>この条件で比較できる本番セットはありません。</p>`);
  openDialog(`${escape(ex.name)}の推移`, `${weightSelector}${sideSelector}<div class="records-exercise-summary">
    <dl class="progress-numbers"><div><dt>前回</dt><dd>${label(progress.previous)}</dd></div><div><dt>自己ベスト</dt><dd>${label(progress.best)}</dd></div><div><dt>今回</dt><dd>${label(progress.latest)}</dd></div></dl>
    <p class="form-note">前回との差 ${delta(progress.previous)} · 自己ベストとの差 ${delta(progress.best)}</p>
    </div>${recordChart(progress.timeline.slice(0, 8).reverse(), label)}
    ${button("比較元の実績を見る", "record", { extra: `data-type="workout" data-id="${escape(progress.timeline[0].id)}"` })}`);
}

function comparisonMarkup(comparison) {
  return comparison.length ? workoutComparisonMarkup(comparison.map(item => ({
    ...item, previous: item.latest, best: item.previous, running: true,
  }))) : empty("history", "運動を記録しました", "履歴から今回の内容を確認できます。");
}

function workoutComparisonMarkup(comparison) {
  return `<div class="result-list">${comparison.map((item) => {
    const label = (value) => value == null ? "—" : item.running && item.unit === "秒" ? R.formatTime(value) :
      `${number(value, 3)}${item.unit === "km" || item.unit === "kg" ? " " : ""}${item.unit}`;
    const gain = item.delta > 0 ? item.fixedDistance ? `自己ベストを${number(item.delta)}秒短縮` :
      `自己ベスト＋${number(item.delta, 3)}${item.unit}` : item.delta === null ? "初記録" : item.delta === 0 ? "自己ベストと同じ" : "";
    const difference = item.previous == null ? null : Math.round((item.value - item.previous) * 1000) / 1000;
    const previousChange = difference == null ? "" : difference === 0 ? "前回と同じ" : item.fixedDistance ?
      `前回より${number(Math.abs(difference))}秒${difference < 0 ? "短縮" : "長い"}` :
      `前回比 ${difference > 0 ? "＋" : "−"}${number(Math.abs(difference), 3)}${item.unit}`;
    return `<article class="progress-row">
      <div class="progress-row-title"><strong>${escape(item.label)}</strong>${gain ? chip(gain, item.delta > 0 ? "trophy" : "") : ""}</div>
      <dl class="progress-numbers"><div><dt>前回</dt><dd>${label(item.previous)}</dd></div>
        <div><dt>自己ベスト</dt><dd>${label(item.best)}</dd></div>
        <div><dt>今回</dt><dd>${label(item.value)}</dd></div></dl>
      ${previousChange ? `<p class="form-note">${previousChange}</p>` : ""}
      </article>`;
  }).join("")}</div>`;
}

function lapMarkup(entry) {
  const automatic = T.runStartLapSeconds(entry);
  const manual = R.laps(entry.manualLaps) ?? [];
  const gaps = T.runGpsGaps(entry);
  const proof = T.readRunEvidence(entry.runEvidence);
  const elapsed = time => R.formatTime(Math.floor(time / 1000));
  const timing = proof ? `<section class="run-timing"><h3>計測時の内訳</h3><dl class="form-grid">${[
    ["経過時間", elapsed(proof.elapsedMillis)], ["移動時間", proof.trustedMillis ? elapsed(proof.movingMillis) : "不明"],
    ["停止時間", proof.trustedMillis ? elapsed(proof.trustedMillis - proof.movingMillis) : "不明"],
    ["手動一時停止", elapsed(proof.manualPausedMillis)], ["GPSで判断できない時間", elapsed(proof.activeMillis - proof.trustedMillis)],
  ].map(([label, time]) => `<div><dt>${label}</dt><dd>${time}</dd></div>`).join("")}</dl></section>` : "";
  const manualRows = manual.map(([seconds, meters], index) => {
    const [beforeTime, beforeDistance] = manual[index - 1] ?? [0, 0];
    const distance = Math.max(0, meters - beforeDistance);
    return `<li><span>${index + 1}周目${distance ? ` · ${number(distance / 1000, 3)} km` : ""}</span>
      <strong>${R.formatTime(seconds - beforeTime)}</strong></li>`;
  });
  return timing + (automatic.length ? `<details class="run-laps"><summary>1 kmごとの自動ラップ</summary><ol>${automatic.map((seconds, index) =>
    `<li><span>${index + 1} km</span><strong>${R.formatTime(seconds)}</strong></li>`).join("")}</ol></details>` : "") +
    (manualRows.length ? `<details class="run-laps"><summary>手動ラップ ${manualRows.length}件</summary><ol>${manualRows.join("")}</ol></details>` : "") +
    (gaps.length ? `<details class="run-laps"><summary>GPSが途切れた区間 ${gaps.length}件</summary><ol>${gaps.map(gap =>
      `<li><span>${number(gap.meters / 1000, 3)} km付近</span><strong>${elapsed(gap.from)}〜${elapsed(gap.to)}</strong></li>`).join("")}</ol></details>` : "");
}

function recordRunGoal(entry) {
  const goal = R.timeGoal(entry.goalSeconds);
  const meters = R.distanceGoal(entry.goalMeters);
  const pace = R.paceGoal(entry.goalPaceSeconds);
  const plan = R.intervalPlan(entry.intervalPlan);
  const actualPace = entry.distance > 0 ? Math.round(entry.duration / entry.distance) : null;
  return (goal ? `<p class="form-note">${runTimeGoalLabel(goal)}の時間目標 · ${entry.duration >= goal ? "達成" : `${R.formatTime(entry.duration)}で終了`}</p>` : "") +
    (meters ? `<p class="form-note">${meters / 1000} kmの距離目標 · ${Math.round(entry.distance * 1000) >= meters ? "達成" : entry.distance ? `${number(entry.distance, 3)} kmで終了` : "距離の記録なし"}</p>` : "") +
    (pace ? `<p class="form-note">目標ペース ${R.formatPace(pace)}/km · ${actualPace ? `平均 ${R.formatPace(actualPace)}/km` : "距離の記録なし"}</p>` : "") +
    (plan ? intervalRecord(entry, plan) : "");
}

function intervalRecord(entry, plan) {
  let elapsed = entry.intervalElapsed ?? entry.duration;
  const rows = [];
  for (let round = 0; round < plan.rounds && elapsed > 0; round += 1) {
    for (const step of plan.steps) {
      const done = Math.min(elapsed, step.seconds);
      if (done <= 0) break;
      rows.push(`<li><span>${rows.length + 1} · ${runIntervalNames[step.type]}</span>
        <strong>${R.formatTime(done)}${done < step.seconds ? ` / ${R.formatTime(step.seconds)}` : ""}</strong></li>`);
      elapsed -= done;
    }
  }
  const total = plan.steps.length * plan.rounds;
  return `<details class="run-interval-report"><summary>区間練習 · ${entry.completedIntervals ?? 0}/${total}区間完了</summary><ul>${rows.join("")}</ul></details>`;
}

function runRouteMarkup(entry) {
  const route = R.route(entry.route);
  if (!route) return "";
  const points = [];
  let longitude = route[0][1];
  const longitudeScale = Math.max(.0001, Math.cos(route[0][0] * Math.PI / 180));
  for (const [index, [lat, lon, , beginsSegment]] of route.entries()) {
    longitude += ((lon - (route[index - 1]?.[1] ?? lon) + 540) % 360) - 180;
    points.push({ x: (longitude - route[0][1]) * longitudeScale, y: route[0][0] - lat, beginsSegment });
  }
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min(280 / Math.max(1e-8, maxX - minX), 145 / Math.max(1e-8, maxY - minY));
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  const project = point => [((point.x - centerX) * scale + 152).toFixed(1), ((point.y - centerY) * scale + 84).toFixed(1)];
  const paths = [];
  const stride = Math.ceil(points.length / 1200);
  points.forEach((point, index) => {
    if (point.beginsSegment) paths.push([]);
    if (point.beginsSegment || points[index + 1]?.beginsSegment || index === points.length - 1 || index % stride === 0) {
      paths.at(-1).push(project(point).join(","));
    }
  });
  const [startX, startY] = project(points[0]);
  return `<section class="run-route"><h3>経路</h3>
    <svg class="run-route-map" viewBox="0 0 304 168" role="img" aria-label="保存したランの軌跡。破線は計測が途切れた箇所">
      ${paths.slice(1).map((segment, index) => `<polyline class="run-route-gap" points="${paths[index].at(-1)} ${segment[0]}"></polyline>`).join("")}
      ${paths.map(path => `<polyline points="${path.join(" ")}"></polyline>`).join("")}
      <circle cx="${startX}" cy="${startY}" r="4"></circle>
    </svg>
    ${paths.length > 1 ? '<p class="form-note">破線はGPSの途切れや一時停止で、軌跡が途切れた箇所です。</p>' : ""}
    ${entry.routeTruncated ? '<p class="form-note">保存できる範囲までの経路を表示しています。</p>' : ""}
    <div class="action-row">
      ${button("GPXを書き出す", "export-run-route", { glyph: "download", extra: `data-id="${escape(entry.id)}"` })}
      ${button("経路だけ削除", "delete-run-route", { kind: "ghost", extra: `data-id="${escape(entry.id)}"` })}
    </div></section>`;
}

function exportRunRoute(id) {
  const entry = data.runs.find(item => item.id === id);
  const gpx = R.gpx(entry?.route);
  if (gpx) downloadDocument("application/gpx+xml", `rep-lift-${T.activityDay(entry)}.gpx`, gpx);
}

function deleteRunRoute(id) {
  if (!data.runs.some(entry => entry.id === id && entry.route)) return;
  const inResult = view === "result" && result?.id === id;
  openDialog("ランの経路を削除しますか？", `<div class="dialog-actions">
    ${button("削除する", "confirm")}${button("キャンセル", "close", { kind: "primary" })}</div>`, async () => {
    const stripRoute = entry => {
      const { route, routeTruncated, ...metrics } = entry;
      return metrics;
    };
    if (!await saveData({ ...data, runs: data.runs.map(entry => entry.id === id ? stripRoute(entry) : entry) })) return;
    if (inResult) {
      result = stripRoute(result);
      closeDialog();
      paint();
    } else openRecord("run", id);
    notify("経路を削除しました。");
  });
}

function resultView() {
  if (!result) return historyView();
  const renewed = result.comparison.some((item) => item.delta > 0);
  const workout = result.kind === "workout";
  const entry = resultEntry();
  const slot = entry && linkedRecordSlot(entry, data);
  const progress = slot ? C.slotProgress(currentProgram(), slot, data.workouts, data.runs) : null;
  const association = entry && resultPlanSlot(entry, result.kind);
  return `${titleBlock(renewed ? "自己ベスト更新！" : "運動を記録しました", `${escape(result.title)} · ${result.subtitle}`)}
    <section class="card result-card">
      ${section("今回の結果", workout ? "" : "距離別タイムはスタートから計測", `<span class="section-icon">${icon(renewed ? "trophy" : "check")}</span>`)}
      ${workout ? workoutComparisonMarkup(result.comparison) : recordRunGoal(result) + comparisonMarkup(result.comparison) + lapMarkup(result) + runRouteMarkup(result)}
      ${progress ? `<p class="form-note">予定の実施状況　${plannedRecordLabel(progress.status)}${progress.totalSets ? ` · ${progress.completedSets}/${progress.totalSets}セット` : ""}</p>` : ""}
      ${association ? `<div class="action-row">${button("今日の予定にひもづける", "associate-result-plan", { glyph: "calendar" })}</div>` : ""}
      ${entry ? resultNextMarkup(entry, workout) : ""}
      ${result.changes?.length ? `<div class="plan-section"><h2>次の予定の変更</h2>${adaptationRows(result.changes)}</div>` : ""}
      <div class="action-row">${linkButton("記録を見る", "history", "history")}${linkButton("今日の画面へ", "today")}</div>
    </section>`;
}

function resultEntry() {
  if (!result) return null;
  return (result.kind === "workout" ? data.workouts : data.runs).find(entry => entry.id === result.id) ?? null;
}

function plannedRecordState(slot, entry) {
  return slot.kind === "run" ? recordsModel.plannedRunState(entry, slot.run) : recordsModel.plannedWorkoutState(entry, slot.items);
}

function plannedRecordLabel(state) {
  return { complete: "実施完了", partial: "一部実施", unknown: "完了状況不明" }[state];
}

function resultNextMarkup(entry, workout) {
  const program = currentProgram();
  const today = T.localDate();
  const slotId = entry.slotId ?? entry.courseSlotId;
  const slot = program?.slots.filter(item => item.id !== slotId && item.day >= today && (item.kind === "run") !== workout &&
    ["today", "planned"].includes(C.slotStatus(program, item, data.workouts, today, planDraftSnapshot(), data.runs)))
    .sort((left, right) => left.day.localeCompare(right.day))[0];
  const plan = slot ? C.programSession(program, slot, {}, data.workouts, new Date(`${slot.day}T12:00:00`)) : null;
  const changes = (result.changes ?? []).filter(change => change.slotId === slot?.id);
  let content = "";
  if (workout && plan?.items.length) {
    const reason = changes.map(change => change.reason).filter(Boolean).join(" ") ||
      "今の予定の目安で続け、同じ種目の実績を比べます。";
    content = `<p class="form-note">${displayDay(slot.day)}　${escape(reason)}</p><div class="exercise-list">${workoutList(plan.items)}</div>`;
  } else if (workout) {
    const suggestions = result.comparison.filter(item => item.nextTarget > 0);
    content = suggestions.length ? `<ul class="report-facts">${suggestions.map(item => `<li><div><strong>${escape(item.label)}</strong>
      <p class="form-note">${escape(item.nextReason || "今回と同じ条件で実績を比べます。")}</p></div>
      <span>${number(item.nextTarget)}${item.unit}</span></li>`).join("")}</ul>` :
      `<p class="form-note">次は本番セットを記録すると、実績と目安を比べられます。</p>
      <ul class="report-facts">${entry.items.filter(item => T.catalog[item.id] && item.planned?.target > 0).map(item =>
        `<li><strong>${escape(T.catalog[item.id].name)}</strong><span>${number(item.planned.target)}${unit(T.catalog[item.id])}</span></li>`).join("")}</ul>`;
  } else {
    const run = plan?.run ?? entry;
    const description = describeCourseRun(run);
    const intervals = R.intervalPlan(run.intervalPlan);
    const detail = intervals ? intervals.steps.map(step =>
      `${step.type === "walk" ? "歩く" : "走る"} ${compactSeconds(step.seconds)}`).join("・") + ` × ${intervals.rounds}周` :
      description !== "距離・時間を計測" ? description :
      entry.distance > 0 ? `${number(entry.distance, 3)} km` : compactSeconds(entry.duration);
    const reason = changes.map(change => change.reason).filter(Boolean).join(" ") ||
      (slot ? "予定の目安を続け、完了状況を比べます。" : "今回と同じ目安なら、次の記録と比べられます。");
    content = `<p><strong>${slot ? `${displayDay(slot.day)}　` : ""}${escape(detail)}</strong></p><p class="form-note">${escape(reason)}</p>`;
  }
  return `<div class="plan-section"><h2>次回の目安</h2>${content}</div>`;
}

function linkedRecordSlot(entry, state = data) {
  return state.program?.slots.find(slot =>
    slot.id === entry.courseSlotId || (entry.programId === state.program.id && slot.id === entry.slotId)) ?? null;
}

function recordPlanCandidates(entry, kind, day = T.activityDay(entry)) {
  const program = currentProgram();
  if (!program || !entry) return [];
  return program.slots.filter(slot => !slot.skipped && slot.day === day &&
    (slot.kind === "run") === (kind === "run") &&
    ![activeDraft()?.slotId, currentRun() ? runState?.courseSlotId : null].includes(slot.id) &&
    (slot.kind !== "run" || !C.slotRecords(program, slot, data.workouts, data.runs).some(row => row.id !== entry.id)));
}

function resultPlanSlot(entry, kind) {
  return !entry.slotId && !entry.courseSlotId ? recordPlanCandidates(entry, kind)[0] ?? null : null;
}

function associateResultPlan() {
  const entry = resultEntry();
  const slot = entry && resultPlanSlot(entry, result.kind);
  if (slot) openRecordPlan(result.kind, entry, slot, true);
}

function openRecordPlan(kind, entry, slot, inResult = false) {
  const manualIntervals = slot.kind === "run" && slot.run?.intervalPlan && !entry.intervalPlan;
  openDialog(inResult ? "今日の予定にひもづける" : "記録を予定にひもづける",
    `<form data-form="record-plan" data-type="${kind}" data-id="${escape(entry.id)}" data-slot="${escape(slot.id)}" data-result="${inResult}">
    <p>${displayDay(slot.day)}の${slot.kind === "run" ? "ラン" : "筋トレ"}にこの記録を使います。</p>
    ${manualIntervals ? '<label class="check-line"><input type="checkbox" name="intervals">予定の全区間を実施した</label>' : ""}
    <div class="dialog-actions"><button type="submit" class="button primary">ひもづける</button>${button("キャンセル", "close")}</div></form>`);
}

function recordWithoutPlan(entry, kind) {
  const { programId, slotId, courseSlotId, plannedWork, plannedSetCount, prescribedRun, confirmedIntervals, ...rest } = entry;
  return kind === "workout" ? { ...rest, items: rest.items.map(({ plannedItemId, ...item }) => item) } : rest;
}

function linkRecord(entry, kind, slot, confirmedIntervals = false) {
  const clean = recordWithoutPlan(entry, kind);
  if (!slot) return { entry: clean, program: currentProgram() };
  if (kind === "run") return { program: currentProgram(), entry: { ...clean, courseSlotId: slot.id, prescribedRun: slot.run,
    ...(confirmedIntervals ? { confirmedIntervals: true } : {}) } };
  const current = currentProgram();
  const projection = C.slotProgress(current, slot, data.workouts, data.runs);
  const options = slot.day === T.localDate() ? resolvedTodayOptions() : {};
  const planned = C.programSession(current, slot, options, data.workouts, new Date(`${slot.day}T12:00:00`));
  const prescription = projection.planned.length ? projection.planned : C.planWorkoutItems(planned.items);
  const program = C.capturePrescription(current, slot.id, prescription, projection.rest ?? planned.rest);
  return { program, entry: { ...clean, programId: current.id, slotId: slot.id, plannedWork: prescription,
    plannedSetCount: prescription.reduce((sum, item) => sum + item.sets, 0) } };
}

async function confirmAssociateResultPlan(form) {
  const { type, id, slot: slotId, result: fromResult } = form.dataset;
  const entry = storedActivity(type, id);
  const slot = entry && recordPlanCandidates(entry, type).find(item => item.id === slotId);
  if (!slot) return;
  const linked = linkRecord(entry, type, slot, new FormData(form).has("intervals"));
  const next = recordMutation(type, entry, linked.entry, linked.program);
  if (!await saveData(next)) return;
  flushSharedDays();
  closeDialog();
  if (fromResult === "true" && result?.id === id) {
    result = { ...result, changes: activeAdjustmentChanges() };
    paint();
  } else {
    paint();
    openRecord(type, id);
  }
  notify("記録を予定にひもづけました。");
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
    return `<div class="record-row"><div class="record-content"><strong>${escape(ex.name)}</strong>${sets.map(set =>
      `<small>${set.kind === "warmup" ? "ウォームアップ · " : ""}${setValue(ex, set)}${set.note ? ` · ${escape(set.note)}` : ""}</small>`).join("")}</div></div>`;
  }).join("")}</div>`;
  const plan = linkedRecordSlot(entry);
  const association = recordPlanCandidates(entry, type).find(slot => slot.id !== plan?.id);
  const reference = `data-type="${type}" data-id="${escape(id)}"`;
  openDialog(type === "run" ? escape(entry.practice || "ラン") : escape(entry.title), time + content +
    (type === "run" ? recordRunGoal(entry) + comparisonMarkup(T.compareRun(entry, prior)) + lapMarkup(entry) + runRouteMarkup(entry) : workoutComparisonMarkup(T.compareWorkout(entry, prior))) +
    `${plan ? `<p class="form-note">${displayDay(plan.day)}の予定にひもづけ済み</p>` : ""}
    <div class="action-row">${button("記録を修正", "edit-record", { glyph: "edit", extra: reference })}
      ${association ? button("予定にひもづける", "record-link", { kind: "ghost", extra: `${reference} data-slot="${escape(association.id)}"` }) : ""}
      ${button("記録を削除", "record-delete", { kind: "ghost", extra: reference })}
      ${data.recordUndo ? button("直前の記録操作を取り消す", "record-undo", { kind: "ghost" }) : ""}
    </div>`);
}

function storedActivity(type, id, state = data) {
  const entries = type === "run" ? state.runs : type === "workout" ? state.workouts : [];
  return entries.find(item => item.id === id) ?? null;
}

function recordLinkFields(entry, type, day) {
  const plan = linkedRecordSlot(entry);
  const candidates = recordPlanCandidates(entry, type, day);
  const unchanged = day === T.activityDay(entry);
  const historical = unchanged && !plan && (entry.slotId || entry.courseSlotId);
  const options = { "": "ひもづけない",
    ...(historical ? { keep: "以前の予定とのひもづけを維持" } : {}),
    ...Object.fromEntries(candidates.map(slot => [slot.id, `${displayDay(slot.day)}の${type === "run" ? "ラン" : "筋トレ"}`])) };
  if (unchanged && plan && !Object.hasOwn(options, plan.id)) options.keep = "現在の予定とのひもづけを維持";
  const value = unchanged && plan && Object.hasOwn(options, plan.id) ? plan.id : options.keep ? "keep" : "";
  return `${!unchanged && (entry.slotId || entry.courseSlotId) ? '<p class="form-note">日付を変更すると、元の予定とのひもづけを外します。変更先に予定があれば選べます。</p>' : ""}
    ${select("record-slot", "運動の予定", options, value)}`;
}

function updateRecordEditChoices(form) {
  const entry = storedActivity(form.dataset.type, form.dataset.id);
  const container = form.querySelector("[data-record-plan-fields]");
  if (!entry || !container) return;
  container.innerHTML = recordLinkFields(entry, form.dataset.type, form.elements.namedItem("activityDay").value);
}

function editRecord(type, id) {
  const entry = storedActivity(type, id);
  if (!entry) return;
  const fields = type === "run" ? `<div class="form-grid">
      <label class="field"><span>時間（分）</span><input name="minutes" type="number" inputmode="numeric" min="0" max="1439" value="${Math.floor(entry.duration / 60)}" required></label>
      <label class="field"><span>時間（秒）</span><input name="seconds" type="number" inputmode="numeric" min="0" max="59" value="${Math.floor(entry.duration % 60)}" required></label>
      <label class="field"><span>距離（km）</span><input name="distance" type="number" inputmode="decimal" min="0" max="500" step="0.001" value="${entry.distance}" required></label>
    </div>${entry.lapSeconds?.length || entry.runEvidence ? '<p class="form-note">計測済みのラップは残ります。修正後の距離や時間を超える区間は、自己ベストの判定から外れます。</p>' : ""}` :
    entry.items.map((item, group) => {
      const ex = T.catalog[item.id];
      if (!ex || !item.sets.length) return "";
      const key = ex.unit === "sec" ? "seconds" : "reps";
      return `<fieldset class="records-edit-item"><legend>${escape(ex.name)}</legend>${item.sets.map((set, index) =>
        `<div class="records-edit-values">${Number.isInteger(set.left) && Number.isInteger(set.right) ?
          ["left", "right"].map(side => `<label class="field"><span>${index + 1}セット目 ${side === "left" ? "左" : "右"}</span>
            <input name="${side}-${group}-${index}" type="number" inputmode="numeric" min="0" max="9999" value="${set[side]}" required></label>`).join("") :
          `<label class="field"><span>${index + 1}セット目（${unit(ex)}）</span><input name="value-${group}-${index}" type="number" inputmode="numeric" min="1" max="9999" value="${escape(set[key])}" required></label>`}
        ${ex.load ? `<label class="field"><span>重量（kg）</span><input name="weight-${group}-${index}" type="number" inputmode="decimal" min="0" max="500" step="0.1" value="${escape(set.weight ?? 0)}" required></label>` : ""}
        <label class="check-line"><input type="checkbox" name="remove-${group}-${index}">${index + 1}セット目を削除</label></div>`).join("")}</fieldset>`;
    }).join("");
  openDialog("記録を修正", `<form data-form="edit-record" data-type="${type}" data-id="${escape(id)}">
    <label class="field"><span>記録日</span><input name="activityDay" type="date" max="${T.localDate()}" value="${escape(T.activityDay(entry))}" required></label>
    <div data-record-plan-fields>${recordLinkFields(entry, type, T.activityDay(entry))}</div>${fields}
    <div class="dialog-actions"><button type="submit" class="button primary">修正内容を確認</button>${button("戻る", "record", { extra: `data-type="${type}" data-id="${escape(id)}"` })}</div>
  </form>`);
}

async function saveRecordEdit(form) {
  const { id, type } = form.dataset;
  const entry = storedActivity(type, id);
  if (!entry) return;
  const fields = new FormData(form);
  const day = fields.get("activityDay");
  if (!day || T.localDate(day) !== day || day > T.localDate()) return notify("記録日を確認してください。");
  let revised = { ...entry };
  if (type === "run") {
    const seconds = Number(fields.get("minutes")) * 60 + Number(fields.get("seconds"));
    const distanceKm = Number(fields.get("distance"));
    const valid = R.manual({ seconds, distanceKm });
    if (!valid || distanceKm > 500) return notify("時間と距離を確認してください。");
    if (entry.duration !== valid.seconds || entry.distance !== valid.distanceKm) {
      revised = { ...revised, duration: valid.seconds, distance: valid.distanceKm, edited: true };
      const interval = R.intervalPlan(entry.intervalPlan);
      if (interval) {
        const elapsed = Math.min(entry.intervalElapsed ?? entry.duration, valid.seconds);
        const state = R.intervalAt(interval, elapsed);
        revised.intervalElapsed = elapsed;
        revised.completedIntervals = Math.min(entry.completedIntervals ?? 0, state.complete ? state.total : state.index - 1);
      }
    }
  } else {
    let changed = false;
    let invalid = false;
    const items = entry.items.map((item, group) => {
      const ex = T.catalog[item.id];
      if (!ex) return item;
      const sets = item.sets.flatMap((set, index) => {
        if (fields.has(`remove-${group}-${index}`)) { changed = true; return []; }
        const field = ex.unit === "sec" ? "seconds" : "reps";
        const sides = fields.has(`left-${group}-${index}`) ? {
          left: Number(fields.get(`left-${group}-${index}`)), right: Number(fields.get(`right-${group}-${index}`)),
        } : null;
        const value = sides ? sides.left + sides.right : Number(fields.get(`value-${group}-${index}`));
        const weight = ex.load ? Number(fields.get(`weight-${group}-${index}`)) : 0;
        if (value === set[field] && (!sides || sides.left === set.left && sides.right === set.right) && (!ex.load || weight === (set.weight ?? 0))) return set;
        const valid = validatedSet(ex, value, weight, sides);
        if (!valid) { invalid = true; return set; }
        changed = true;
        return { ...set, ...valid };
      });
      return { ...item, sets };
    });
    if (invalid) return notify("回数・秒数・重量を確認してください。");
    if (changed) revised = { ...revised, items: items.filter(item => item.sets.length), edited: true };
    if (!revised.items.length) return previewRecordMutation(type, entry, null, currentProgram());
  }
  const current = T.activityDay(entry);
  if (day !== current) {
    const from = new Date(entry.date);
    const date = new Date(`${day}T12:00:00`);
    if (Number.isFinite(from.getTime())) date.setHours(from.getHours(), from.getMinutes(), from.getSeconds(), from.getMilliseconds());
    revised = { ...revised, activityDay: day, date: date.toISOString(), edited: true };
  }
  const selected = fields.get("record-slot");
  const previous = linkedRecordSlot(entry);
  let program = currentProgram();
  if (selected === "keep" && day !== current) return notify("変更先の予定を確認してください。");
  if (selected && selected !== "keep" && selected !== previous?.id) {
    const slot = recordPlanCandidates(entry, type, day).find(item => item.id === selected);
    if (!slot) return notify("ひもづける予定を選び直してください。");
    const linked = linkRecord(revised, type, slot);
    revised = linked.entry;
    program = linked.program;
  } else if ((day !== current || selected === "") && (entry.slotId || entry.courseSlotId)) revised = recordWithoutPlan(revised, type);
  if (JSON.stringify(revised) === JSON.stringify(entry)) return openRecord(type, id);
  previewRecordMutation(type, entry, revised, program);
}

function recordMutation(type, previous, revised, program = currentProgram(), undo = null) {
  const key = type === "run" ? "runs" : "workouts";
  const id = previous?.id ?? revised?.id;
  const found = data[key].findIndex(item => item.id === id);
  const records = data[key].slice();
  const revision = Math.max(previous?.revision ?? 0, revised?.revision ?? 0) + 1;
  const updated = revised ? { ...revised, revision } : null;
  if (found >= 0) records.splice(found, 1, ...(updated ? [updated] : []));
  else if (updated) records.splice(Math.max(0, Math.min(undo?.index ?? records.length, records.length)), 0, updated);
  const next = { ...data, [key]: records, recordUndo: undo ? null : {
    type, id, before: previous, afterRevision: updated?.revision ?? null, index: found,
  } };
  const draft = planDraftSnapshot(next.draft);
  next.program = C.rebuildAfterRecordChange(program, previous ?? updated, next.workouts, next.runs, T.localDate(), draft);
  if (next.program !== program && next.adjustments) {
    const keys = new Set(next.program.autoChanges.filter(change => !change.undone).map(change => change.key));
    const changes = next.adjustments.changes.filter(change => keys.has(change.key));
    next.adjustments = changes.length ? { ...next.adjustments, changes } : null;
  }
  return adaptedData(next, draft);
}

function previewRecordMutation(type, entry, revised, program) {
  const origin = data;
  const next = recordMutation(type, entry, revised, program);
  const affected = new Set([linkedRecordSlot(entry, origin)?.id, revised ? linkedRecordSlot(revised, next)?.id : null].filter(Boolean));
  const slotNotes = [...affected].flatMap(id => {
    const before = origin.program?.slots.find(item => item.id === id);
    const after = next.program?.slots.find(item => item.id === id);
    if (!before || !after) return [];
    const old = C.slotProgress(origin.program, before, origin.workouts, origin.runs).status;
    const updated = C.slotProgress(next.program, after, next.workouts, next.runs).status;
    return [`<li>${displayDay(before.day)}の予定　${plannedRecordLabel(old) ?? "未実施"} → ${plannedRecordLabel(updated) ?? "未実施"}</li>`];
  });
  const beforeBest = T.bests(origin.workouts, origin.runs);
  const afterBest = T.bests(next.workouts, next.runs);
  const bestChange = JSON.stringify(beforeBest) !== JSON.stringify(afterBest);
  const trainingChange = JSON.stringify(origin.program?.autoChanges) !== JSON.stringify(next.program?.autoChanges);
  openDialog(revised ? "記録の修正内容を確認" : "運動の記録を削除しますか？",
    `<p>${displayDay(T.activityDay(entry))}${revised && T.activityDay(revised) !== T.activityDay(entry) ? ` → ${displayDay(T.activityDay(revised))}` : ""}</p>
    <ul class="report-facts">${slotNotes.join("")}<li>自己ベスト　${bestChange ? "訂正後の結果に更新" : "変更なし"}</li>
    <li>次回のメニュー　${trainingChange ? "現在の実績を使って再調整" : "変更なし"}</li></ul>
    <div class="dialog-actions">${button(revised ? "修正を保存" : "記録を削除する", "confirm", { kind: "primary" })}
      ${button("戻る", revised ? "edit-record" : "record", { extra: `data-type="${type}" data-id="${escape(entry.id)}"` })}</div>`,
    async () => {
      if (origin.workouts !== data.workouts || origin.runs !== data.runs || origin.program !== data.program || origin.draft !== data.draft) {
        notify("記録や予定が変わりました。修正内容をもう一度確認してください。");
        return openRecord(type, entry.id);
      }
      if (!await saveData(recordMutation(type, entry, revised, program))) return;
      flushSharedDays();
      closeDialog();
      paint();
      if (revised) openRecord(type, entry.id);
      else go("history");
      notify(revised ? "運動の記録を修正しました。" : "運動の記録を削除しました。");
    });
}

async function undoRecordMutation() {
  const undo = data.recordUndo;
  if (!undo?.before || !["workout", "run"].includes(undo.type)) return;
  const current = storedActivity(undo.type, undo.id);
  if ((current?.revision ?? null) !== undo.afterRevision || (!current && undo.afterRevision != null)) {
    notify("この記録はさらに変更されています。");
    return;
  }
  if (!await saveData(recordMutation(undo.type, current, undo.before, currentProgram(), undo))) return;
  flushSharedDays();
  closeDialog();
  paint();
  notify("直前の記録操作を取り消しました。");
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
    ${experienceSettings()}
    <section class="card">${section("トレーニングの条件")}${profileForm()}</section>
    <section class="card">${section("トレーニングの合図")}
      <label class="settings-sound-option"><input type="checkbox" id="camera-sounds" ${data.cameraSounds ? "checked" : ""}>開始・目標到達・休憩終了の音を鳴らす</label>
      <label class="settings-sound-option"><input type="checkbox" id="camera-hands-free" ${data.cameraHandsFree ? "checked" : ""}>カメラで手放し記録を使う</label>
      ${nativeApp?.updateWorkoutRest ? `<label class="settings-sound-option"><input type="checkbox" id="rest-notices" ${data.restNotices ? "checked" : ""}>ロック画面に休憩を表示する</label>
      ${button("休憩通知の許可を確認", "request-rest-notice", { kind: "ghost" })}` : ""}
    </section>
    <section class="card">${section("記録の保存先", "この端末内に保存。アプリの機能はすべて無料です。")}
      <div class="action-row">${button("バックアップを保存", "export", { glyph: "download" })}${button("読み込む", "import", { glyph: "refresh" })}${button("記録をCSVで保存", "export-csv", { glyph: "download" })}
        ${data.importUndo ? button("直近の読み込みを取り消す", "undo-backup-import", { kind: "ghost" }) : ""}<input type="file" id="import-file" accept=".json,application/json" hidden></div>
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
  openDialog(escape(ex.name), `<p class="form-note">${escape(ex.group)} · ${escape(C.equipmentLabel(ex.id))}</p>
    ${T.movementDiagram?.(id) ?? ""}
    <p>${escape(ex.description)}</p>
    <h3>フォームのポイント</h3>
    <ol class="cue-list">${ex.cues.map((cue) => `<li>${escape(cue)}</li>`).join("")}</ol>
    ${alternativePreview(ex.id)}
    <div class="dialog-actions">${isCurrent ? button("セットに戻る", "close", { kind: "primary" }) : button("この種目を記録", "single", { kind: "primary", glyph: "play", extra: `data-id="${escape(id)}"` })}
      ${nativeApp?.openCameraPractice && nativeApp?.supportsCameraRepCount?.(ex.id)
        ? button("カメラで練習", "camera-practice", { glyph: "camera", extra: `data-id="${escape(id)}"` }) : ""}</div>`);
}

function todayDialog() {
  const profile = { ...(currentProgram() ?? coachProfile()), ...todayOptions() };
  openDialog("今日の条件", `<form data-form="today-options"><div class="form-grid">
    ${select("readiness", "今日の調子", readinessNames, todayReadiness())}
    ${timeField(profile)}
    </div><div class="dialog-actions">${button("いつもの条件に戻す", "reset-today", { kind: "ghost" })}
    <button class="button primary" type="submit">今日のメニューを更新</button></div></form>`);
}

function todayMenuDialog(options = null) {
  const profile = currentProgram() ?? coachProfile();
  const settings = C.readCoachProfile({ ...profile, ...resolvedTodayOptions(options ?? {}) }, profile);
  const plan = displayedPlan(options ?? {});
  const candidates = C.availableExercises(settings, resolvedTodayOptions(options ?? {}));
  const exercises = Object.fromEntries(candidates.map(exercise => [exercise.id, escape(exercise.name)]));
  const replacementFields = plan.items.map((item, index) =>
    select(`exercise-${index}`, `種目 ${index + 1}`, Object.hasOwn(exercises, item.id) ? exercises :
      { [item.id]: escape(T.catalog[item.id].name), ...exercises }, item.id)).join("");
  openDialog("今日のメニューを変更", `<form data-form="today-menu-options" class="setup-form">
    ${selectionFields(settings)}
    ${select("readiness", "今日の調子", readinessNames, plan.readiness ?? "normal")}
    <button class="button" type="submit">この条件で種目を選ぶ</button>
    </form><form data-form="today-menu-save" class="setup-form today-menu-edit">
    <fieldset class="choice-field"><legend>今日の種目</legend>${replacementFields || '<p class="form-note">この条件に合う種目がありません。部位か器具を変更してください。</p>'}</fieldset>
    ${replacementFields ? '<p class="field-error" data-field-error="menu" role="alert" hidden></p><button class="button primary" type="submit">今日のメニューに反映</button>' : ""}
    </form>`);
  todayMenuDraft = { options, plan, candidates };
  if (options) $("[data-form='today-menu-save'] select")?.focus();
}

let todayMenuDraft = null;

function previewTodayMenu(form) {
  const values = readSetupFields(form);
  if (values.regionMode === "only" && !values.regions.length) return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
  todayMenuDialog({ regions: values.regions, devices: values.devices, regionMode: values.regionMode,
    readiness: values.readiness, placeId: null, menuItems: null });
}

function saveTodayMenu(form) {
  if (!todayMenuDraft) return;
  const { options, plan, candidates } = todayMenuDraft;
  const fields = new FormData(form);
  const ids = plan.items.map((_, index) => fields.get(`exercise-${index}`));
  if (new Set(ids).size !== ids.length) return showFieldError(form, "menu", "同じ種目が複数あります。種目を選び直してください。");
  if (ids.some((id, index) => id !== plan.items[index].id && !candidates.some(exercise => exercise.id === id))) {
    return showFieldError(form, "menu", "今の条件で選べる種目を選んでください。");
  }
  const items = plan.items.map((item, index) => {
    const id = ids[index];
    if (item.id === id) return item;
    const target = T.exerciseTarget(id, { ...data.profile, equipment: plan.equipment }, plan.readiness, data.workouts);
    return { id, sets: item.sets, target: target.target, weight: target.weight ?? 0 };
  });
  return updateToday({ ...options, menuItems: items });
}

function startPlan(short = false) {
  const program = currentProgram();
  const day = T.localDate();
  const slot = program?.slots.find(entry => !entry.skipped && entry.day === day);
  const progress = slot && C.slotProgress(program, slot, data.workouts, data.runs, planDraftSnapshot());
  if (progress?.status === "complete") return openRecordDay(day);
  if (slot?.kind === "run") return startCourseRun(slot);
  const plan = displayedPlan({}, slot);
  const start = prepared => beginSession(short ? { ...prepared,
    items: prepared.items.slice(0, 2).map(item => ({ ...item, sets: 1 })) } : prepared);
  if (progress?.status !== "unknown") return start(plan);
  const predicted = C.slotProgress(program, { ...slot, prescription: plan.fullPrescription }, data.workouts, data.runs);
  openDialog("残りの種目を確認", `<p>以前の記録をもとに、今日の予定を復元します。</p>
    <div class="exercise-list">${workoutList(predicted.remaining)}</div><div class="dialog-actions">
    ${button(predicted.remaining.length ? "この内容で再開" : "予定を確定", "confirm", { kind: "primary" })}
    ${button("戻る", "close")}</div>`, async () => {
    if (predicted.remaining.length) return start({ ...plan, items: predicted.remaining });
    if (await saveData({ ...data, program: C.capturePrescription(program, slot.id, plan.fullPrescription, plan.rest) })) {
      closeDialog(); paint();
    }
  });
}

const weekDayLabels = ["月", "火", "水", "木", "金", "土", "日"];
const programStates = { recorded: "実施完了", partial: "一部実施", unknown: "完了状況不明", draft: "途中",
  skipped: "スキップ", missed: "未記録", today: "今日", planned: "予定" };
const displayDay = (day) => formatDate(`${day}T12:00:00`);

function adaptedData(next, draft = planDraftSnapshot(next.draft)) {
  if (!next.program) return next;
  const profile = C.readCoachProfile(next.coachProfile, next.profile);
  const place = next.places.find(row => row.id === (next.workouts.at(-1)?.placeId ?? next.today?.placeId));
  const update = C.scheduleWeek(next.program, { ...profile, ...(place ? C.placeOptions?.(place) : {}) },
    next.workouts, next.runs, T.localDate(), draft, { moveMissed: false });
  const program = C.updateGoal(update.program, next.workouts, next.runs);
  if (program === next.program && !update.changes.length) return next;
  return { ...next, program, ...(update.changes.length ? { adjustments: { programId: program.id, changes: update.changes } } : {}) };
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
  if (["today", "history", "plans"].includes(view)) paint();
}

function activeAdjustmentChanges() {
  const batch = data.adjustments;
  return batch?.programId === data.program?.id ? batch?.changes ?? [] : [];
}

async function undoAdjustments() {
  const changes = activeAdjustmentChanges();
  if (!changes.length) return;
  const program = C.undoWeek(data.program, changes, planDraftSnapshot(), data.workouts, data.runs);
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
  const status = new Map((currentProgram()?.autoChanges ?? []).map(change => [change.key, change]));
  return `<ul class="adaptation-list">${changes.map(change => status.get(change.key) ?? change).filter(change => !change.undone).map(change => `<li><strong>${change.kind === "move" ? `${displayDay(change.before)} → ${displayDay(change.after)}`
    : `${displayDay(change.day)} ・ ${escape(change.kind === "run" ? "ラン" : T.catalog[change.exerciseId]?.name ?? "")}`}</strong>
    <small>${escape(change.reason)}</small>
    ${change.kind === "weight" && !change.accepted ? `<div class="action-row">
      ${button(`${number(change.after)} kgに変更`, "confirm-course-weight", { extra: `data-key="${escape(change.key)}" data-accept="true"` })}
      ${button("今の重量を続ける", "confirm-course-weight", { kind: "ghost", extra: `data-key="${escape(change.key)}"` })}</div>` : ""}</li>`).join("")}</ul>`;
}

async function confirmCourseWeight(key, accepted) {
  const program = C.confirmWeight(currentProgram(), key, accepted, { workouts: data.workouts, runs: data.runs, draft: planDraftSnapshot(), today: T.localDate() });
  if (!program) return notify("予定が変わりました。対象の日を確認してください。");
  if (await saveData({ ...data, program })) { paint(); notify(accepted ? "次回の重量を変更しました。" : "今の重量を続けます。"); }
}

function adjustmentsCard() {
  const changes = activeAdjustmentChanges();
  if (!changes.length) return "";
  return `<section class="card">${section("次の7日間の変更", "", button("元に戻す", "undo-adjustments", { kind: "ghost" }))}
    ${adaptationRows(changes)}</section>`;
}

function weeklyReportView() {
  const end = T.localDate();
  const start = C.offset(end, 1 - reportDays);
  const within = entry => { const day = T.activityDay(entry); return day >= start && day <= end; };
  const workouts = data.workouts.filter(entry => within(entry) && (reportPlace === "all" || (entry.placeId ?? "none") === reportPlace));
  const runs = reportPlace === "all" ? data.runs.filter(within) : [];
  const program = currentProgram();
  const slots = reportPlace === "all" ? (program?.slots ?? []).filter(slot => slot.day >= start && slot.day <= end && !slot.skipped) : [];
  const execution = slots.map(slot => C.slotProgress(program, slot, data.workouts, data.runs).status);
  const completed = execution.filter(state => state === "complete").length;
  const partial = execution.filter(state => state === "partial").length;
  const unknown = execution.filter(state => state === "unknown").length;
  const regions = {};
  for (const { items } of workouts) for (const item of items) {
    const region = C.exerciseRegion(item.id);
    if (region) regions[region] = (regions[region] ?? 0) + item.sets.filter(set => set.kind !== "warmup").length;
  }
  const measuredRuns = runs.filter(entry => entry.distance >= 0.1);
  const distance = measuredRuns.reduce((sum, entry) => sum + entry.distance, 0);
  const pace = distance ? measuredRuns.reduce((sum, entry) => sum + entry.duration, 0) / distance : null;
  const { exercises, run } = T.bests(workouts, runs);
  const next = program?.slots.filter(slot => slot.day >= end && !slot.skipped &&
    C.slotProgress(program, slot, data.workouts, data.runs).status !== "complete").sort((a, b) => a.day.localeCompare(b.day))[0];
  const mainRegion = Object.entries(regions).sort((a, b) => b[1] - a[1])[0];
  const nextPlan = next && next.kind !== "run" ? C.programSession(program, next, {}, data.workouts) : null;
  return `<div class="subgrid">
    <section class="plan-day">
      ${section("運動の集計", `${displayDay(start)}〜${displayDay(end)}`)}
      <div class="segmented" role="group" aria-label="集計期間">${[7, 28, 84].map(days => button(`${days}日`, "report-days", {
        kind: days === reportDays ? "primary" : "ghost", extra: `data-days="${days}" aria-pressed="${days === reportDays}"`,
      })).join("")}</div>
      ${select("report-place", "記録した場所", { all: "すべて", none: "指定なし", ...Object.fromEntries(data.places.map(row => [row.id, escape(row.name)])) }, reportPlace)}
      <ul class="report-facts">
        ${reportPlace === "all" ? `<li><strong>予定の実施完了</strong><span>${slots.length ? `${Math.round(completed * 100 / slots.length)}%（${completed}／${slots.length}日）` : "予定なし"}</span></li>
        ${partial ? `<li><strong>一部実施</strong><span>${partial}日</span></li>` : ""}
        ${unknown ? `<li><strong>完了状況不明</strong><span>${unknown}日</span></li>` : ""}` : ""}
        <li><strong>筋トレ</strong><span>${workouts.length}回</span></li>
        ${reportPlace === "all" ? `<li><strong>ラン</strong><span>${runs.length}回 · ${number(distance, 3)} km</span></li>
        <li><strong>平均ペース</strong><span>${pace ? `${R.formatPace(pace)}/km` : "—"}</span></li>` : ""}
      </ul>
    </section>
    ${next ? `<section class="plan-day">${section("次にやること")}
      ${mainRegion ? `<p class="form-note">この期間で最も多い部位は${C.regionNames[mainRegion[0]]}でした。</p>` : ""}
      <p>${displayDay(next.day)} · ${next.kind === "run" ? "ラン" : escape(nextPlan?.title ?? "筋トレ")}</p>
      ${button("次の予定へ", "open-planned-day", { kind: "secondary", extra: `data-day="${next.day}"` })}</section>` : ""}
    <section class="plan-day">${section("部位別の本番セット")}
      <ul class="report-facts">${Object.entries(regions).filter(([, count]) => count).map(([id, count]) =>
        `<li><strong>${C.regionNames[id] ?? ""}</strong><span>${count}セット</span></li>`).join("") || "<li>この期間のセット記録はありません。</li>"}</ul>
    </section>
    <section class="plan-day">${section("この期間の自己ベスト")}${exercisesBests(exercises)}${reportPlace === "all" ? runBests(run) : ""}</section>
    ${measurementsView()}${adjustmentsCard()}</div>`;
}

function coachCard() {
  const program = currentProgram();
  if (!program) return `<section class="card routine-card">
    ${section("運動プラン", "目的と通える曜日から、筋トレとランの予定を組みます。")}
    ${button("プランを作る", "coach-setup", { glyph: "calendar" })}
  </section>`;
  const today = T.localDate();
  const planned = program.slots.filter(slot => !slot.skipped);
  const completed = planned.filter(slot => C.slotProgress(program, slot, data.workouts, data.runs).status === "complete").length;
  const next = planned.filter(slot => slot.day >= today && ["today", "planned", "partial", "unknown"].includes(
    C.slotStatus(program, slot, data.workouts, today, planDraftSnapshot(), data.runs)))
    .sort((left, right) => left.day.localeCompare(right.day))[0];
  const finished = C.programEnd(program) < today;
  const weeks = program.weeks ?? 4;
  const options = resolvedTodayOptions();
  const goalsUnavailable = [program.goalTarget, program.secondaryTarget].some(goal => !C.goalAvailable(goal, program, options));
  return `<section class="card routine-card">
    ${section(`${weeks}週間プラン`, `${completed} / ${planned.length}日完了`)}
    <p class="form-note">${next ? `次の予定 ${displayDay(next.day)}` : finished ? "プランが終了しました。" : "残りの予定はありません。"}</p>
    ${goalsUnavailable ? '<p class="form-note">今日の器具・部位で実施できない目標があります。場所または目標の種目を変えられます。</p>' : ""}
    <div class="action-row">${button("予定を見る", "go", { glyph: "calendar", extra: 'data-page="plans"' })}
    ${goalsUnavailable ? button("目標を見直す", "edit-course-goal", { kind: "ghost" }) : ""}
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
    ...(fields.has("weeks") ? { weeks: Number(fields.get("weeks")), mode: fields.get("mode"),
      goalTarget: readCourseTarget(fields), secondaryTarget: readCourseTarget(fields, "secondary-"),
      targetInput: Object.fromEntries([...fields].filter(([key]) => /^(?:secondary-)?target-/.test(key))) } : {}),
  };
}

function startCoachSetup() {
  planReturn = ["train", "plans"].includes(view) ? view : "today";
  const profile = coachProfile();
  const program = currentProgram();
  coachSetupDraft = { ...profile, ...(program?.primaryGoal ? program : {}),
    weeks: program?.weeks ?? 8, mode: program?.mode ?? "strength",
    weekdays: program?.flexibleWeekdays ? [] : program?.weekdays ?? profile.weekdays, startDay: T.localDate() };
  coachPreviewDraft = null;
  go("plan-setup");
}

function coachSetupView() {
  const today = T.localDate();
  const monday = C.nextMonday(today);
  const values = coachSetupDraft ?? coachProfile();
  return `<div class="work-screen-head">${button("戻る", "plan-exit", { kind: "ghost" })}</div>
    ${titleBlock("運動のプランを作る", "")}
    <form class="setup-form" data-form="coach-setup" novalidate>${goalFields(values)}${selectionFields(values)}
    <div class="form-grid">
      ${select("days", "週の運動日数", Object.fromEntries(Array.from({ length: 7 }, (_, index) => [index + 1, `週${index + 1}日`])), values.days ?? 2)}
    </div>
    <fieldset class="coach-weekday-field"><legend>曜日を指定する（任意）</legend>
      <p class="form-note">曜日を選ぶと、選んだ曜日の数が週の日数になります。</p>
      <div class="coach-weekdays">${weekDayLabels.map((label, index) => `<label><input type="checkbox" name="weekday" value="${index}" ${values.weekdays.includes(index) ? "checked" : ""}><span>${label}</span></label>`).join("")}</div>
    </fieldset>
    <div class="form-grid">
      ${select("startDay", "開始日", { [today]: `今日（${displayDay(today)}）`, [monday]: `次の月曜（${displayDay(monday)}）` }, values.startDay === monday ? monday : today)}
      ${timeField(values)}
    </div>
    ${courseFormFields(values)}
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="screen-actions"><button class="button primary" type="submit">プランを確認する</button></div>
  </form>`;
}

function showFieldError(form, field, message) {
  const error = form.querySelector(`[data-field-error="${field}"]`);
  if (!error) return;
  const disclosure = error.closest("details");
  if (disclosure) disclosure.open = true;
  error.hidden = false;
  error.textContent = message;
  error.tabIndex = -1;
  error.focus({ preventScroll: true });
  error.scrollIntoView({ block: "nearest" });
}

function previewCoachSetup(form) {
  const values = readSetupFields(form);
  coachSetupDraft = values;
  if (values.mode !== "run" && values.regionMode === "only" && !values.regions.length) return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
  if (!validateCourseTargets(form, values, values.goalTarget, values.secondaryTarget)) return;
  if (values.minutes != null && (!Number.isInteger(values.minutes) || values.minutes < 1)) return showFieldError(form, "form", "時間は1分以上で入力するか、空欄にしてください。");
  const program = C.makeProgram(newId(), values.startDay, { ...values, plannerVersion: 2, goalSetAt: Date.now() }, data.runs);
  if (!program) return showFieldError(form, "form", "開始日と日数を確認してください。");
  coachPreviewDraft = { program, options: C.readCoachProfile(values) };
  go("plan-preview");
}

function coachPreviewView() {
  if (!coachPreviewDraft) return coachSetupView();
  const { program, options } = coachPreviewDraft;
  const selected = program.weekdays.map(day => weekDayLabels[day]).join("・");
  const samplePlans = ["A", "B"].map(variant => {
    const slot = program.slots.find(item => item.kind !== "run" && item.variant === variant);
    if (!slot) return null;
    const plan = C.programSession(program, slot, {}, data.workouts, new Date(`${slot.day}T12:00:00`));
    return { variant, plan };
  }).filter(Boolean);
  const runExample = program.slots.find(item => item.kind === "run");
  const ready = program.slots.length && samplePlans.every(({ plan }) => plan.items.length);
  const weeks = program.weeks ?? 4;
  const supported = C.availableExercises({ ...options, regionMode: "prefer" });
  const emptyMenu = `<section class="plan-issue" role="status"><h2>この条件に合う種目がありません</h2>
    <p>選んだ部位と使える器具を確認してください。${supported.length ? ` 今の器具でできる種目には${supported.slice(0, 3).map(ex => escape(ex.name)).join("、")}があります。` : ""}</p>
    <div class="action-row">${button("部位・器具を選び直す", "coach-back-to-setup")}
    ${options.regionMode === "only" && supported.length ? button("選んだ部位を優先に変える", "coach-relax") : ""}</div></section>`;
  return `<div class="work-screen-head">${button("条件に戻る", "coach-back-to-setup", { kind: "ghost" })}</div>
    ${titleBlock(`${weeks}週間プランの確認`, "")}
    <p class="plan-summary">${courseModes[program.mode ?? "strength"]} · ${C.goalNames[options.primaryGoal]}${options.secondaryGoal ? ` ＋ ${C.goalNames[options.secondaryGoal]}` : ""} ・ 週${program.weekdays.length}日（${selected}）
      ${options.minutes ? ` ・ 約${options.minutes}分が目安` : ""}</p>
    ${ready ? courseGoalPreview(program) : ""}
    ${ready ? `<section class="plan-section"><h2>日程</h2>
    <ol class="coach-preview">${Array.from({ length: weeks }, (_, index) => index + 1).map(week => `<li><strong>${week}週目</strong><span>
      ${program.slots.filter(slot => slot.week === week).map(slot => `${displayDay(slot.day)} ${dayTypes[slot.kind ?? "strength"]}`).join("・")}</span></li>`).join("")}</ol>
    </section><section class="plan-section"><h2>メニュー</h2><div class="coach-menu-previews">${samplePlans.map(({ variant, plan }) =>
      `<section class="coach-menu-preview"><h3>メニュー ${variant}</h3><p>セット間 ${compactSeconds(plan.rest)}</p>
      <div class="exercise-list">${workoutList(plan.items)}</div></section>`).join("")}${runExample ? `<section class="coach-menu-preview"><h3>ラン</h3><p>${describeCourseRun(runExample.run)}</p></section>` : ""}</div></section>
      <div class="screen-actions">${button("このプランを始める", "coach-confirm", { kind: "primary" })}</div>` : emptyMenu}`;
}

async function confirmCoachSetup() {
  if (view !== "plan-preview" || !coachPreviewDraft) return;
  const { program, options } = coachPreviewDraft;
  const slot = program.slots.find(item => item.kind !== "run");
  if (!program.slots.length || (slot && !C.programSession(program, slot, {}, data.workouts).items.length)) return;
  const at = Date.now();
  let prepared = C.setGoal(program, program.goalTarget, at);
  if (program.secondaryTarget) prepared = C.setSecondaryGoal(prepared, program.secondaryTarget, at);
  const activated = C.updateGoal(prepared, data.workouts, data.runs);
  if (!await saveData({ ...data, program: activated, coachProfile: options, configured: true, adjustments: null })) return;
  coachPreviewDraft = null;
  coachSetupDraft = null;
  selectedPlanDay = null;
  go("plans");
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
    const option = (exercise) => `<option value="${escape(exercise.id)}" ${exercise.id === item.id ? "selected" : ""}>${escape(exercise.name)}（${escape(C.equipmentLabel(exercise.id))}）</option>`;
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
    ${select("mode", "メニューの進め方", sessionModes, routine.mode ?? "straight")}
    ${select("rest", "セット・周回の休憩", restChoices, routine.rest)}</div>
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
    id: form.dataset.id, name: form.elements["routine-name"].value, rest: Number(form.elements.rest.value), mode: form.elements.mode.value,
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
  const { sharedSync, pendingSharedDays, recordUndo, importUndo, ...portable } = committedData;
  const backup = JSON.stringify({ ...portable, app: "REP LIFT", version: 5 }, null, 2);
  if (nativeApp) {
    nativeApp.saveBackup(backup);
    return;
  }
  downloadDocument("application/json", `rep-lift-${localDay(Date.now())}.json`, backup);
}

function downloadDocument(mime, name, content) {
  if (nativeApp?.saveDocument) {
    nativeApp.saveDocument(mime, name, content);
    return;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function csvExport() {
  await writes;
  const rows = [["種類", "日付", "メニュー", "種目", "セット", "区分", "回数", "左", "右", "秒数", "重量 kg", "きつさ", "メモ", "距離 km", "場所"]];
  for (const entry of committedData.workouts) {
    const place = committedData.places.find(row => row.id === entry.placeId)?.name;
    for (const item of entry.items) item.sets.forEach((set, index) => rows.push(["筋トレ", T.activityDay(entry), entry.title,
      T.catalog[item.id]?.name ?? item.id, index + 1, set.kind === "warmup" ? "ウォームアップ" : "本番",
      set.reps, set.left, set.right, set.seconds, set.weight, set.effort ?? entry.effort, set.note, "", place]));
  }
  for (const run of committedData.runs) rows.push(["ラン", T.activityDay(run), run.name, "", "", "", "", "", "", run.duration, "", "", "", run.distance, ""]);
  for (const row of committedData.measurements) {
    if (row.kg != null) rows.push(["体重", row.day, "", "", "", "", "", "", "", "", row.kg]);
    if (row.cm != null) rows.push(["腹囲", row.day, `${row.cm} cm`]);
  }
  const quote = value => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\s\uFEFF]*[=+\-@]/u.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const csv = "\uFEFF" + rows.map(row => rows[0].map((_, index) => quote(row[index])).join(",")).join("\r\n");
  downloadDocument("text/csv", `rep-lift-${T.localDate()}.csv`, csv);
}

function backupPreviewData(parsed, base) {
  if (parsed?.app !== "REP LIFT" || ![1, 2, 3, 4, 5].includes(parsed.version)) throw new Error("backup");
  const customRows = T.readCustomExercises(parsed.customExercises);
  if (!customRows) throw new Error("backup exercises");
  const mergedCustom = backupModel.merge(base.customExercises, customRows);
  const customExercises = mergedCustom.entries;
  try {
    // Domain validators share the exercise catalog. This synchronous scope restores it before any UI or writes.
    if (!T.setCustomExercises(customExercises)) throw new Error("backup exercise limit");
    const experience = readExperience(parsed, customExercises);
    const validBase = (entry) => entry && typeof entry.id === "string" && Number.isFinite(new Date(entry.date).getTime()) &&
      Number.isFinite(entry.duration) && entry.duration > 0;
    const validSet = (set, ex) => set && Number.isInteger(set[ex.unit === "sec" ? "seconds" : "reps"]) &&
      set[ex.unit === "sec" ? "seconds" : "reps"] > 0 && (set.weight == null || (Number.isFinite(set.weight) && set.weight >= 0)) &&
      (set.kind == null || ["warmup", "work"].includes(set.kind)) &&
      (set.note == null || typeof set.note === "string" && set.note.length <= 500) &&
      (set.left == null && set.right == null || Number.isSafeInteger(set.left) && set.left >= 0 &&
        Number.isSafeInteger(set.right) && set.right >= 0 && set.left + set.right === set.reps);
    const validWorkout = (entry) => validBase(entry) && typeof entry.title === "string" && Array.isArray(entry.items) &&
      entry.items.every((item) => item && Object.hasOwn(T.catalog, item.id) && Array.isArray(item.sets) && item.sets.every((set) => validSet(set, T.catalog[item.id])));
    const validRun = (entry) => {
      const plan = entry?.intervalPlan == null ? null : R.intervalPlan(entry.intervalPlan);
      return validBase(entry) && Number.isFinite(entry.distance) && entry.distance >= 0 &&
        (entry.goalSeconds == null || R.timeGoal(entry.goalSeconds) !== null) &&
        (entry.goalMeters == null || R.distanceGoal(entry.goalMeters) !== null) &&
        (entry.intervalPlan == null || (plan && Number.isInteger(entry.completedIntervals) &&
          entry.completedIntervals >= 0 && entry.completedIntervals <= plan.steps.length * plan.rounds)) &&
        (R.validRunningRecordExtras?.(entry) ?? true);
    };
    if (!Array.isArray(parsed.workouts) ||
      !Array.isArray(parsed.runs) || !parsed.workouts.every(validWorkout) || !parsed.runs.every(validRun)) throw new Error("backup");
    const program = parsed.version >= 2 ? readStoredProgram(parsed.program) : null;
    const routines = parsed.version >= 2 ? C.readRoutines(parsed.routines) : [];
    const cameraSounds = parsed.version >= 2 ? parsed.cameraSounds : null;
    if ((parsed.version >= 2 && parsed.program != null && !program) || !routines ||
        (cameraSounds != null && typeof cameraSounds !== "boolean")) throw new Error("backup settings");
    const chronological = (a, b) => new Date(a.date) - new Date(b.date);
    const mergedRoutines = backupModel.merge(base.routines, routines);
    const merged = {
      workouts: backupModel.merge(base.workouts, parsed.workouts),
      runs: backupModel.merge(base.runs, parsed.runs),
      routines: mergedRoutines,
      customExercises: mergedCustom,
      places: backupModel.merge(base.places, experience.places),
      measurements: backupModel.merge(base.measurements, experience.measurements),
    };
    const draft = readDraft(parsed.draft, T.profile(parsed.profile));
    const next = {
      ...base,
      workouts: merged.workouts.entries.sort(chronological), runs: merged.runs.entries.sort(chronological),
      draft: base.draft ?? (draft && !merged.workouts.entries.some(entry => entry.id === draft.id) ? draft : null),
      program: base.program ?? program, routines: mergedRoutines.entries.slice(0, C.MAX_ROUTINES),
      customExercises, places: merged.places.entries,
      favorites: [...new Set([...base.favorites, ...experience.favorites])],
      measurements: merged.measurements.entries,
      appearance: base.configured ? base.appearance : experience.appearance,
      reminders: base.configured ? base.reminders : experience.reminders,
      running: base.configured && base.running ? base.running : experience.running,
      weeklyGoal: base.weeklyGoal ?? parsed.weeklyGoal ?? null,
      today: base.today ?? (parsed.today?.day === T.localDate() ? parsed.today : null),
      adjustments: base.adjustments ?? (base.program == null && program ? parsed.adjustments ?? null : null),
      cameraSounds: base.cameraSounds ?? cameraSounds ?? null,
      cameraHandsFree: base.configured ? base.cameraHandsFree : Boolean(parsed.cameraHandsFree),
      coachProfile: base.coachProfile ?? (parsed.coachProfile ? C.readCoachProfile(parsed.coachProfile) : null),
      profile: base.configured ? base.profile : { ...T.profile(parsed.profile), manualDays: Boolean(parsed.profile?.manualDays) },
      configured: base.configured || Boolean(parsed.configured),
    };
    const changed = backupModel.inverse(base, next);
    const days = [...parsed.workouts.map(T.activityDay), ...parsed.runs.map(T.activityDay), ...experience.measurements.map(row => row.day)]
      .filter(Boolean).sort();
    return { base, next, merged, changed, days, parsed };
  } finally {
    T.setCustomExercises(data.customExercises);
  }
}

function showBackupPreview(preview, refreshed = false) {
  const summary = { workouts: "筋トレ", runs: "ラン", measurements: "体重・腹囲", routines: "マイメニュー", customExercises: "種目", places: "場所" };
  const range = preview.days.length ? `${dayDisplay(preview.days[0])}〜${dayDisplay(preview.days.at(-1))}` : "日付付きの記録はありません。";
  const limited = preview.merged.routines.added.length > preview.changed.added.routines.length;
  openDialog("バックアップの内容を確認", `<p>${range}</p>
    ${refreshed ? '<p class="form-note" role="status">端末の記録が変わったので、件数を更新しました。</p>' : ""}
    <ul class="report-facts backup-preview">${Object.entries(summary).map(([key, label]) => {
      const { duplicates, conflicts } = preview.merged[key];
      return `<li><strong>${label}</strong><span>新規 ${preview.changed.added[key].length}件・重複 ${duplicates}件・内容違い ${conflicts}件</span></li>`;
    }).join("")}</ul>
    <p class="form-note">同じ記録は端末の内容を優先します。${limited ? "マイメニューは空いている枠まで読み込みます。" : ""}</p>
    <div class="dialog-actions">${button("この内容を読み込む", "confirm", { kind: "primary" })}${button("閉じる", "close")}</div>`,
  () => applyBackupPreview(preview));
}

async function applyBackupPreview(preview) {
  await writes;
  let refreshed;
  try {
    refreshed = backupPreviewData(preview.parsed, data);
  } catch {
    closeDialog();
    return notify("端末の記録が変わりました。ファイルを選び直してください。");
  }
  const contentKeys = ["workouts", "runs", "program", "draft", "routines", "customExercises", "places", "measurements", "today",
    "coachProfile", "profile", "favorites", "configured", "appearance", "reminders", "running", "weeklyGoal", "cameraSounds",
    "cameraHandsFree", "adjustments"];
  if (contentKeys.some(key => data[key] !== preview.base[key])) return showBackupPreview(refreshed, true);
  const { next, changed } = refreshed;
  const hasChanges = Object.values(changed.added).some(rows => rows.length) || Object.keys(changed.settings).length;
  if (!hasChanges) {
    closeDialog();
    return notify("新しく読み込む記録はありません。");
  }
  T.setCustomExercises(next.customExercises);
  if (!await saveData({ ...next, importUndo: changed })) {
    T.setCustomExercises(data.customExercises);
    return;
  }
  if (!nativeApp?.syncWakeGuardActivityDay) nativeApp?.restoreActivityDays?.(JSON.stringify(globalThis.repLiftActivityDays()));
  closeDialog();
  paint();
  notify("バックアップを読み込みました。");
}

function undoBackupImport() {
  if (!data.importUndo) return;
  openDialog("直近の読み込みを取り消す", '<p>この読み込みで加わった記録を戻します。あとから編集した記録と新しい記録は残ります。</p>' +
    `<div class="dialog-actions">${button("読み込みを取り消す", "confirm", { kind: "primary" })}${button("閉じる", "close")}</div>`, async () => {
    await writes;
    if (!data.importUndo) return closeDialog();
    const { next, removed, preserved } = backupModel.undo(data, data.importUndo);
    T.setCustomExercises(next.customExercises);
    if (!await saveData(next)) {
      T.setCustomExercises(data.customExercises);
      return;
    }
    closeDialog();
    paint();
    const total = removed.workouts + removed.runs + removed.measurements;
    const kept = preserved.workouts + preserved.runs + preserved.measurements;
    notify(`読み込みを取り消しました。${total}件を戻し、編集した${kept}件を残しました。`);
  });
}

async function importFile(file) {
  if (!file) return;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error("size");
    const parsed = JSON.parse(await file.text());
    await writes;
    showBackupPreview(backupPreviewData(parsed, data));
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
  if (/^rest-[a-zA-Z0-9_-]{1,100}$/.test(page)) return globalThis.__repliftOpenSurface(page);
  if (view === "session" && activeMilliseconds) updateDraft({}, false);
  sessionTick = 0;
  const acceptable = [...nav.map((item) => item.id), "run", "session", "result", "settings", "plan-setup", "plan-preview", "focus", "library"];
  view = acceptable.includes(page) ? page : "today";
  if (view === "session" && !activeDraft()) view = "train";
  if (view === "result" && !result) view = "history";
  if (view === "plan-preview" && !coachPreviewDraft) view = "plan-setup";
  closeDialog();
  paint();
  root.focus({ preventScroll: true });
  scrollTo(0, 0);
  $(".workspace").scrollTo(0, 0);
  openPendingRunRecord();
}

function paint() {
  shell();
  const views = { today: todayView, plans: weekPlanView, train: trainView, run: runView, session: sessionView, history: historyView,
    result: resultView, settings: settingsView, library: exerciseLibraryView, "plan-setup": coachSetupView, "plan-preview": coachPreviewView, focus: focusView };
  root.innerHTML = views[view]();
  if (view === "plans") {
    const strip = root.querySelector(".schedule-strip");
    const selected = strip?.querySelector('[aria-pressed="true"]');
    if (selected) {
      const bounds = strip.getBoundingClientRect();
      const day = selected.getBoundingClientRect();
      strip.scrollLeft += Math.max(0, day.right - bounds.right);
    }
  }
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
    const count = formatSetTime(counterValue(draft));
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
  ...experienceActions,
  "today-menu": () => todayMenuDialog(),
  "open-planned-day": ({ day }) => { selectedPlanDay = day; go("plans"); },
  "associate-result-plan": () => associateResultPlan(),
  "record-link": ({ type, id, slot: slotId }) => {
    const record = storedActivity(type, id);
    const slot = record && recordPlanCandidates(record, type).find(item => item.id === slotId);
    if (slot) openRecordPlan(type, record, slot);
  },
  "record-delete": ({ type, id }) => {
    const record = storedActivity(type, id);
    if (record) previewRecordMutation(type, record, null, currentProgram());
  },
  "record-undo": undoRecordMutation,
  "report-days": ({ days }) => { if ([7, 28, 84].includes(Number(days))) { reportDays = Number(days); paint(); } },
  "confirm-course-weight": ({ key, accept }) => confirmCourseWeight(key, accept === "true"),
  profile: () => openDialog("トレーニング設定", profileForm(true)),
  "today-options": todayDialog,
  "reset-today": async () => {
    if (await saveData({ ...data, today: null })) { closeDialog(); paint(); }
  },
  "start-plan": () => startPlan(),
  "start-plan-short": () => startPlan(true),
  "today-slot-results": () => openRecordDay(T.localDate()),
  "copy-last-set": copyLastWorkoutSet,
  "defer-exercise": deferExercise,
  "request-rest-notice": () => nativeApp?.requestReminderPermissions?.(),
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
  "session-mode": sessionModeDialog,
  "count-side": ({ side }) => {
    const draft = activeDraft();
    if (!draft || !usesSides(T.catalog[currentItem(draft).id]) || !["left", "right"].includes(side)) return;
    updateDraft({ countSide: side }, false);
    document.querySelectorAll("[data-action=count-side]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.side === side)));
    document.querySelectorAll("[data-action=adjust-count]").forEach(button => button.setAttribute("aria-label",
      `${side === "left" ? "左" : "右"}の回数を1${Number(button.dataset.delta) > 0 ? "増やす" : "減らす"}`));
    updateSetBest();
  },
  "adjust-count": ({ delta }) => {
    const draft = activeDraft();
    if (!draft || !["-1", "1"].includes(delta)) return;
    const key = usesSides(T.catalog[currentItem(draft).id]) ? draft.countSide ?? "left" : "count";
    const input = $(`#${key}-input`);
    if (!input) return;
    const value = Math.max(0, Math.min(9999, Math.round((Number(input.value) || 0) + Number(delta))));
    input.value = value;
    updateDraft({ [key]: value, countEdited: true }, false);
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
  "run-mode": ({ mode }) => {
    if (!Object.hasOwn(runModeLabels, mode)) return;
    selectedRunMode = mode;
    if (mode !== "outdoor") saveRunRoute = false;
    paint();
  },
  "run-goal": ({ seconds, meters }) => {
    selectedRunGoal = R.timeGoal(Number(seconds));
    selectedRunDistance = R.distanceGoal(Number(meters));
    paint();
  },
  "run-practice": ({ practice }) => { runPractice = practice; paint(); },
  "edit-run-goals": editRunGoals,
  "save-run-preset": nameRunPreset,
  "start-last-run": () => startPlannedRun(runningPrefs().last, { start: true }),
  "select-run-preset": ({ id }) => startPlannedRun(runningPrefs().presets.find(plan => plan.id === id)),
  "remove-run-preset": ({ id }) => removeRunPreset(id),
  "export-run-route": ({ id }) => exportRunRoute(id),
  "delete-run-route": ({ id }) => deleteRunRoute(id),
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
  "mark-run-lap": () => { tracker.markLap(); },
  "manual-run": () => runForm(false),
  "discard-run": () => openDialog("この計測を破棄しますか？", `<div class="dialog-actions">${button("破棄する", "confirm")}${button("計測を残す", "close", { kind: "primary" })}</div>`, () => { tracker.reset(); selectedCourseSlotId = ""; closeDialog(); paint(); }),
  "history-tab": ({ value }) => { historyTab = value; paint(); },
  "history-plan-scale": ({ value }) => { if (value === "week" || value === "month") { historyPlanScale = value; paint(); } },
  "clear-history-details": () => { historyDetails = {}; paint(); },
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
  "export-csv": csvExport,
  import: () => { if (nativeApp?.openBackup) nativeApp.openBackup(); else $("#import-file")?.click(); },
  "undo-backup-import": undoBackupImport,
};

document.addEventListener("click", (event) => {
  const control = event.target.closest("[data-action]");
  if (control && !control.disabled && Object.hasOwn(actions, control.dataset.action)) actions[control.dataset.action](control.dataset, control);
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
    $("#library-items").innerHTML = catalogRows();
  }
  if (["count-input", "left-input", "right-input"].includes(input.id)) {
    const parsed = Number(input.value);
    const count = Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 9999 ? parsed : 0;
    updateDraft({ [input.id.replace("-input", "")]: count, countEdited: true }, false);
    updateSetBest();
  }
  if (input.id === "set-note") updateDraft({ setNote: input.value.slice(0, 500) }, false);
  if (input.id === "weight-input" && input.validity.valid) {
    updateDraft({ weight: Number(input.value) }, false);
    updateSetBest();
  }
});
document.addEventListener("change", async (event) => {
  experienceChange(event.target);
  if (event.target.name === "activityDay" && event.target.form?.dataset.form === "edit-record") {
    updateRecordEditChoices(event.target.form);
  }
  if (event.target.id === "save-run-route") saveRunRoute = event.target.checked;
  const runPref = event.target.dataset.runPref;
  if (["sound", "vibration", "paceCue", "paceCueSound", "paceCueVibration"].includes(runPref)) {
    const attribute = runPref === "paceCue" ? "value" : "checked";
    if (!await saveData({ ...data, running: { ...runningPrefs(), [runPref]: event.target[attribute] } })) {
      event.target[attribute] = runningPrefs()[runPref];
    }
  }
  if (event.target.name === "report-place") { reportPlace = event.target.value; paint(); }
  if (event.target.id === "import-file") {
    const file = event.target.files[0];
    event.target.value = "";
    importFile(file);
  }
  const cameraSetting = { "camera-sounds": "cameraSounds", "camera-hands-free": "cameraHandsFree", "rest-notices": "restNotices" }[event.target.id];
  if (cameraSetting && !await saveData({ ...data, [cameraSetting]: event.target.checked })) {
    event.target.checked = Boolean(data[cameraSetting]);
  }
  if (event.target.name === "set-effort") updateDraft({ setEffort: event.target.value || null }, false);
  if (event.target.name === "set-reserve") updateDraft({ setReserve: event.target.value === "" ? null : Number(event.target.value) }, false);
  if (event.target.name === "set-kind" && ["work", "warmup"].includes(event.target.value)) updateDraft({ setKind: event.target.value });
  if (event.target.dataset.historyExercise) historyExercise(event.target.dataset.historyExercise, Number(event.target.value), $('[name="history-side"]')?.value);
  if (event.target.name === "history-side") historyExercise(event.target.dataset.exercise, Number(event.target.dataset.weight), event.target.value);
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
  if (Object.hasOwn(experienceForms, form.dataset.form)) return experienceForms[form.dataset.form](form);
  if (form.dataset.form === "save-workout") return saveWorkout(form);
  if (form.dataset.form === "history-details") return applyHistoryDetails(form);
  if (form.dataset.form === "edit-record") return saveRecordEdit(form);
  if (form.dataset.form === "record-plan") return confirmAssociateResultPlan(form);
  if (form.dataset.form === "save-run") return saveRun(form);
  if (form.dataset.form === "run-goals") return saveRunGoals(form);
  if (form.dataset.form === "run-preset") return saveRunPreset(form);
  if (form.dataset.form === "edit-set") return saveSetEdit(form);
  if (form.dataset.form === "session-mode") return saveSessionMode(form);
  if (form.dataset.form === "coach-setup") return previewCoachSetup(form);
  if (form.dataset.form === "today-menu-options") return previewTodayMenu(form);
  if (form.dataset.form === "today-menu-save") return saveTodayMenu(form);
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
    sharingAttempts.clear();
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
  if (nativeApp?.syncWakeGuardActivityDay) {
    const today = T.localDate();
    const sharedSync = sharingModel.reconcile(data.sharedSync, activityDays(data), data.pendingSharedDays.includes(today) ? today : null);
    if (sharedSync !== data.sharedSync || data.pendingSharedDays.length) {
      await saveData({ ...data, sharedSync, pendingSharedDays: [] });
    }
  }
  updateSystemSurfaces(data);
  flushSharedDays();
  if (runState.phase === "finished" && data.runs.some(({ id }) => id === runState.id)) tracker.acknowledgeSaved(runState.id);
  route();
  openPendingSurface();
  await receiveCameraRepResult();
  await refreshSchedule();
}).catch(error => {
  console.error("REP LIFT migration", error);
  root.innerHTML = `<section class="card"><h1>記録を読み込めませんでした</h1><p>アプリを開き直してください。</p></section>`;
});
