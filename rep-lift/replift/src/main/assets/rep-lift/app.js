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
    strengthFeedback: readStrengthFeedback(saved),
    handedness: saved?.handedness === "left" ? "left" : "right",
    keepAwake: saved?.keepAwake === true,
    cameraVibration: saved?.cameraVibration === true,
    nextStrengthTarget: readNextStrengthTarget(saved?.nextStrengthTarget),
    restNotices: saved?.restNotices !== false,
    cameraHandsFree: Boolean(saved?.cameraHandsFree), pendingSharedDays: saved?.pendingSharedDays ?? [],
    sharedSync: sharingModel.read(saved?.sharedSync), importUndo: saved?.importUndo ?? null,
    ...readExperience(saved, customExercises),
  };
}

function readStrengthFeedback(saved) {
  return { sound: typeof saved?.strengthFeedback?.sound === "boolean" ? saved.strengthFeedback.sound : saved?.cameraSounds === true,
    vibration: saved?.strengthFeedback?.vibration === true };
}

function readNextStrengthTarget(value) {
  if (!value || typeof value.sourceId !== "string" || typeof value.exercise !== "string" ||
      !Number.isFinite(value.weight) || value.weight < 0 || value.weight > 500 ||
      !Number.isSafeInteger(value.target) || value.target < 1 || value.target > 9999) return null;
  return { sourceId: value.sourceId, exercise: value.exercise, weight: value.weight, target: value.target };
}

function withNextStrengthTarget(plan) {
  const suggestion = data.nextStrengthTarget;
  if (!plan || plan.manualPreview || !suggestion || plan.programId || plan.slotId || !data.workouts.some(row => row.id === suggestion.sourceId)) return plan;
  if (!plan.items.some(item => item.id === suggestion.exercise && (Number(item.weight) || 0) === suggestion.weight)) return plan;
  return { ...plan, items: plan.items.map(item => item.id === suggestion.exercise && (Number(item.weight) || 0) === suggestion.weight ?
    { ...item, target: suggestion.target } : item) };
}

function nextStrengthTargetAfterWorkout(workout) {
  const suggestion = data.nextStrengthTarget;
  return suggestion && workout.items.some(item => item.id === suggestion.exercise && item.sets.some(set =>
    T.workingSet(set) && (Number(set.weight) || 0) === suggestion.weight)) ? null : suggestion;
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
let lastHealthyGpsRun = null;
let gpsReturnNoticeUntil = 0;
let waitingForGps = false;
let sessionTick = 0;
let activeMilliseconds = 0;
const iosPlatform = globalThis.RepLiftIOS;
const tracker = new R({ ...(iosPlatform ? { geolocation: iosPlatform.geolocation, secureContext: true } : {}), onChange: (value) => {
  const previous = runState;
  runState = value;
  if (database && view === "today" && previous && (previous.phase !== value.phase || previous.id !== value.id)) paint();
  if (previous && (previous.id !== value.id || previous.mode !== value.mode || value.gps === "active")) waitingForGps = false;
  if (value.id && value.gps === "active") {
    if (previous?.id === value.id && previous.gps !== "active" &&
        (lastHealthyGpsRun === value.id || previous.distanceMeters > 0)) gpsReturnNoticeUntil = value.seconds + 4;
    lastHealthyGpsRun = value.id;
  }
  if (previous?.id !== value.id) gpsReturnNoticeUntil = 0;
  if (database && previous?.phase !== value.phase) updateSystemSurfaces(committedData);
  if (view === "run" && previous) {
    if (previous.phase !== value.phase || previous.source !== value.source || previous.mode !== value.mode || previous.recovered !== value.recovered) paint();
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
let iosActivity = null;
let iosActivityQueue = Promise.resolve();
let iosActivityError = false;
const dragonNames = { egg: "竜の卵", ember: "火種", hatchling: "幼炎竜", flame: "小さな炎", adult: "天炎竜", stellar: "恒星炎竜", infinite: "無限炎竜" };

function refreshIOSActivity(enabled) {
  if (!iosPlatform || !database) return;
  iosActivityQueue = iosActivityQueue.then(async () => {
    const wasEnabled = iosActivity?.enabled;
    try {
      const updated = await iosPlatform.shareActivity(globalThis.repLiftActivityDays(), enabled);
      if (JSON.stringify(iosActivity) === JSON.stringify(updated) && !iosActivityError) return;
      iosActivity = updated;
      iosActivityError = false;
    } catch {
      if (iosActivityError) return;
      iosActivityError = true;
    }
    if (view === "settings-wakeguard" || view === "today" && (wasEnabled || iosActivity?.enabled)) paint();
  });
}

function activityBreakdown(state) {
  const values = state.historySources;
  if (!Array.isArray(values) || values.length !== 84 || !values.every(n=>Number.isInteger(n)&&n>=0&&n<=3)) return "";
  const names = ["なし","起床","運動","両方"];
  const count = (rows,n) => rows.filter(v=>v===n).length;
  const weeks = Array.from({length:12},(_,i) => {
    const chunk = values.slice(i*7,i*7+7);
    const start = C.offset(state.weekEnd,i*7-83);
    return `<details class="source-history-week"><summary><span>${displayDay(start)}〜${displayDay(C.offset(start,6))}</span>
      <strong>${chunk.filter(Boolean).length}日</strong><span aria-hidden="true">${chunk.map(n=>`<i data-source="${n}"></i>`).join("")}</span></summary>
      <ul>${chunk.map((n,j)=>{
        const day = C.offset(start,j);
        const canOpen = (n&2) && activityDays(committedData).has(day);
        return `<li><span>${dayDisplay(day,{month:"numeric",day:"numeric",weekday:"short"})}</span><strong>${names[n]}</strong>
          ${canOpen ? button("記録を開く","history-day",{kind:"ghost",extra:`data-day="${day}"`}) : ""}</li>`;
      }).join("")}</ul></details>`;
  });
  const total = Number.isSafeInteger(state.uniqueDays) ? state.uniqueDays : values.filter(Boolean).length;
  return `<details class="source-history"><summary>日別内訳を見る　累計 ${total}日</summary>
    <p>直近12週間に記録した日　${values.filter(Boolean).length}日</p>
    <div class="source-totals">${["起床のみ","運動のみ","両方"].map((name,i)=>`<span><i data-source="${i+1}"></i>${name}<b>${count(values,i+1)}日</b></span>`).join("")}</div>
    ${weeks.reverse().join("")}</details>`;
}

globalThis.repLiftSharedWeek = function(state){
  const sources=state?.weekSources;
  if(!Array.isArray(sources) || sources.length!==7 || !sharingModel.isDay(state.weekEnd) ||
    !sources.every(n=>Number.isInteger(n)&&n>=0&&n<=3))return "";
  const names=["—","起床","運動","両方"];
  const dates=sources.map((_,i)=>C.offset(state.weekEnd,i-6));
  const logged=sources.filter(Boolean).length;
  const today=T.localDate();
  return `<div class="shared-calendar"><p>直近7日間　<strong>${logged}日</strong>記録</p>
    <ol>${sources.map((n,i)=>`<li data-mark="${n}" aria-label="${dates[i]} ${n ? names[n] : "記録なし"}">
       <time datetime="${dates[i]}">${today===dates[i]?"今日":Number(dates[i].slice(-2))}</time><b>${names[n]}</b>
    </li>`).join("")}</ol>
    <small>${today===state.weekEnd ? "同じ日に起床と運動を記録しても1日です。" : escape(state.weekEnd)+" 時点"}</small>${activityBreakdown(state)}</div>`;
};

function iosActivityCard(settings = false) {
  const state = iosActivity;
  if (!settings && !state?.enabled) return "";
  const stage = state && Object.hasOwn(dragonNames, state.stage) ? state.stage : "egg";
  const base = "wakeguard-art/ignido_stage_" + stage;
  const nextStage=[7,14,30,60,180,600].find(value=>value>state?.level);
  const range = (start, end) => start && end ? '<small>' + escape(start) + ' 〜 ' + escape(end) + '</small>' : "";
  return '<section class="link-card">' + section("IGNIDO Wake 連携") +
    (state?.linked ? '<div class="link-companion"><picture class="link-portrait">' +
      '<source media="(prefers-reduced-motion: reduce)" srcset="' + base + '_still.webp">' +
      '<img width="64" height="64" src="' + base + '_motion.webp" alt="共有ドラゴン"></picture>' +
      '<div class="link-companion-copy"><strong>' + dragonNames[stage] + ' · Lv. ' + state.level + '</strong>' +
      '<p>起床 ' + state.wake + '日 ・ 運動 ' + state.training + '日</p></div></div>' +
      '<p>共有の現在 <strong>' + state.current + '日</strong> ' + range(state.currentStart, state.currentEnd) + '</p>' +
      '<p>共有の最長 <strong>' + state.best + '日</strong> ' + range(state.bestStart, state.bestEnd) + '</p>' +
      (nextStage ? '<p class="form-note">次の姿は Lv.' + nextStage + '　あと' + (nextStage-state.level) + '日分</p>' : '') +
      globalThis.repLiftSharedWeek(state)
      : '<p class="form-note">' + (state?.enabled ? 'IGNIDO Wakeのストリーク画面でも共有を有効にしてください。' : '起床日と運動日をこのiPhone上で共有します。両方のアプリで有効にするとドラゴンが育ちます。') + '</p>') +
    (iosActivityError ? '<p class="form-note" role="status">共有を更新できませんでした。</p>' : '') +
    (settings ? button(state?.enabled ? "共有を解除" : "共有する", "ios-share-toggle", { kind: "secondary" })
      + (state?.enabled ? button("最新の記録を確認", "ios-share-refresh", { kind: "ghost" }) : "")
      : linkButton("連携設定", "settings-wakeguard", "link")) + '</section>';
}

globalThis.__repliftNotice = message => notify(message);
globalThis.__repliftCameraUnavailable = () => notify("カメラを開けませんでした。手動で回数を入力できます。");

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
    const recordsChanged = next.workouts !== committedData.workouts || next.runs !== committedData.runs;
    committedData = next;
    if (recordsChanged) refreshIOSActivity();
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
    !options.devices?.length && !options.regions?.length && !options.minutes && options.readiness === "normal";
  if (!starter) return C.buildToday(profile, { ...options, expandedCatalog: true, balanceRecent: true }, data.workouts);
  const items = ["squat", "kneePushup", "bridge"].map(id => ({ id, sets: 1, target: 6, weight: 0 }));
  return { title: "器具なしの全身メニュー", equipment: "body", readiness: "normal", rest: 45, items };
}

const displayedPlan = (override = {}, slot = todayProgramSlot()) => {
  const options = resolvedTodayOptions(override);
  const program = currentProgram();
  const plan = slot && slot.kind !== "run" ? C.programSession(program, slot, options, data.workouts) : todayPlan(options);
  const available = new Set(C.availableExercises(program ?? coachProfile(), options).map(exercise => exercise.id));
  const validOverrides = Array.isArray(options.menuItems) && options.menuItems.length && options.menuItems.every(item =>
    item && available.has(item.id) && Number.isSafeInteger(item.sets) && item.sets > 0 &&
    Number.isSafeInteger(item.target) && item.target > 0 && Number.isFinite(item.weight) && item.weight >= 0);
  const planned = validOverrides ? options.menuItems : plan.items;
  if (!slot || slot.kind === "run") return withNextStrengthTarget({ ...plan, items: planned, placeId: options.placeId ?? null });
  const progress = C.slotProgress(program, slot, data.workouts, data.runs, planDraftSnapshot());
  const fullPrescription = progress.planned.length ? progress.planned : C.planWorkoutItems(planned);
  const remaining = progress.planned.length ? progress.remaining : fullPrescription;
  const items = remaining.flatMap(item => {
    const replacement = validOverrides && planned.find(value => value.plannedItemId && value.plannedItemId === item.plannedItemId);
    if (replacement && T.catalog[replacement.id]?.unit === T.catalog[item.id]?.unit) {
      return [{ ...item, id: replacement.id, target: replacement.target, weight: replacement.weight,
        ...(replacement.id !== item.id ? { replacementFor: item.id } : {}) }];
    }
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
  if (!await saveData({ ...data, today: { ...todayOptions(), ...fields, day: localDay(Date.now()) } })) return false;
  closeDialog();
  paint();
  return true;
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
  const immersive = ["session", "plan-setup", "plan-preview", "plan-day-edit", "focus", "today-menu"].includes(view) ||
    (view === "run" && ["running", "paused"].includes(runState?.phase));
  document.body.dataset.screen = view;
  document.body.classList.toggle("immersive", immersive);
  document.documentElement.dataset.appearance = data.appearance;
  syncThemeColor();
  document.documentElement.dataset.handedness = data.handedness;
  $(".topbar").hidden = immersive;
  $(".bottom-nav").hidden = immersive;
  const activeId = view === "result" ? "history" : ["run", "library"].includes(view) ? "train" : view;
  const links = nav.map(({ id, label, icon: glyph }) =>
    `<a class="nav-item ${id === activeId ? "active" : ""}" href="#${id}" ${id === activeId ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span></a>`).join("");
  $(".side-nav").innerHTML = links;
  $(".bottom-nav").innerHTML = links;
  $(".topbar-date").innerHTML = `<a class="mobile-brand brand-lockup" href="#today" aria-label="IGNIDO REP LIFT ホーム"><span class="brand-mark" aria-hidden="true"><img src="icon-192.png" alt="" width="34" height="34"></span><span class="brand-copy"><strong class="brand-product">REP LIFT</strong><small class="brand-name">IGNIDO</small></span></a>`;
  $(".topbar-actions").innerHTML = `<a class="icon-button profile-button" href="#settings" aria-label="設定" title="設定">${icon("settings")}</a>`;
  syncTrainingScreenWake();
}

function syncThemeColor() {
  const dark = data.appearance === "dark" || (data.appearance === "system" &&
    Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches));
  $("meta[name='theme-color']")?.setAttribute("content", dark ? "#181013" : "#f8f5ec");
}

let trainingScreenAwake = false;
function syncTrainingScreenWake(force = false) {
  const active = data.keepAwake && !document.hidden &&
    ((view === "session" && Boolean(activeDraft()) && !activeDraft().reviewing) ||
      (view === "run" && runState?.phase === "running"));
  if (active === trainingScreenAwake && !force) return;
  trainingScreenAwake = active;
  if (iosPlatform) iosPlatform.setKeepScreenAwake(active);
  else nativeApp?.setKeepWorkoutScreenAwake?.(active);
}
globalThis.__repliftSyncTrainingScreenWake = () => syncTrainingScreenWake(true);

function weeklyCard() {
  const week = T.week(data.workouts, data.runs);
  const program = currentProgram();
  const inCourse = program && week.sessions.some(row => row.date >= program.startDay && row.date <= C.programEnd(program));
  const scheduled = new Map(inCourse ? program.slots.filter(slot=>!slot.skipped).map(slot=>[slot.day,slot]) : []);
  const planDays = week.sessions.filter(row=>scheduled.has(row.date)).length;
  const target = inCourse ? planDays : Math.max(1,T.weeklyTarget(data.profile, data.workouts, data.runs));
  const days = ["月", "火", "水", "木", "金", "土", "日"];
  const today = localDay(Date.now());
  return `<section class="week-card card">
    ${section("今週の運動日", inCourse ? "今週の予定日数と実際に運動した日数" : data.profile.manualDays ? "設定した日数" : "これまでの運動ペースから自動設定")}
    <div class="week-core"><div class="week-ring" style="--progress:${target ? Math.min(100, 100 * week.count / target) : 0}%"><span><strong>${week.count}</strong><small>${target ? ` / ${target}日` : "日"}</small></span></div>
    <p>${!target ? "今週は予定なし" : week.count >= target ? "運動日数の目標を達成" : `あと <strong>${target - week.count}日</strong> で達成`}<small>${week.minutes}分の運動${week.distance > 0 ? ` · ${number(week.distance, 2)} km` : ""}</small></p></div>
    <div class="week-days weekly-calendar" aria-label="今週の運動日">${week.sessions.map((day,index)=>{
      const slot=scheduled.get(day.date);
      const label=day.count ? "記録" : slot ? slot.kind==="run" ? "ラン" : "筋トレ" : "—";
      const action=day.count ? "history-day" : inCourse && day.date>=program.startDay && day.date<=C.programEnd(program) ? "open-planned-day" : "";
      const tag=action?"button":"div";
      return `<${tag} ${action ? `type="button" data-action="${action}" data-day="${day.date}"` : ""} class="week-day ${day.count?"done":""} ${day.date===today?"current":""}" aria-label="${day.date} ${days[index]}曜日 ${label}">
        <span>${days[index]}</span><b>${Number(day.date.slice(-2))}</b><small>${day.count?icon("check"):label}</small></${tag}>`;
    }).join("")}</div>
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

function todayAvailableAlternative(options = resolvedTodayOptions()) {
  const profile = currentProgram() ?? coachProfile();
  const relaxed = { ...options, regions: [], regionMode: "prefer" };
  const alternatives = C.availableExercises(profile, relaxed).slice(0, 3);
  const selected = options.regions?.length ? options.regions : profile.regions ?? [];
  const moreDevices = [...new Set(Object.values(T.catalog).filter(exercise =>
    selected.includes(C.exerciseRegion(exercise.id))).flatMap(exercise => exercise.devices ?? []))]
    .filter(id => !(options.devices ?? profile.devices ?? []).includes(id)).slice(0, 3);
  return `<div class="home33-unavailable">
    <h2>部位や器具を調整</h2>
    ${alternatives.length ? `<p>今の器具で始められる種目</p><div class="action-row">${alternatives.map(exercise =>
      button(escape(exercise.name), "single", { kind: "ghost", extra: `data-id="${escape(exercise.id)}"` })).join("")}</div>` : ""}
    ${moreDevices.length ? `<p>${moreDevices.map(id => escape(C.deviceNames[id] ?? id)).join("・")}を選ぶと、指定した部位の候補が増えます。</p>` : ""}
  </div>`;
}

function todayView() {
  const draft = activeDraft();
  const run = currentRun();
  const runFirst = run && (!draft || ["starting", "running"].includes(runState.phase));
  const program = currentProgram();
  const day = T.localDate();
  const slot = program?.slots.find(item => item.day === day && !item.skipped);
  const progress = slot ? C.slotProgress(program, slot, data.workouts, data.runs, planDraftSnapshot()) : null;
  const complete = progress?.status === "complete" || !program &&
    [...data.workouts.filter(entry => !isMobilitySession(entry)), ...data.runs].some(entry => T.activityDay(entry) === day);
  const partial = ["partial", "unknown"].includes(progress?.status);
  const scheduledRun = slot?.kind === "run";
  const restLocked = program?.restDays?.includes(day);
  const restDay = restLocked || Boolean(program && !slot && day >= program.startDay && day <= C.programEnd(program));
  const showExtraMenu = complete && !program && todayOptions().menuItems?.length;
  const plan = !draft && !run && !scheduledRun && !restDay && (!complete || showExtraMenu) ? displayedPlan({}, slot) : null;
  const next = restDay ? program.slots.filter(item => !item.skipped && item.day > day)
    .sort((first, second) => first.day.localeCompare(second.day))[0] : null;
  const runCommand = (kind = "primary") => button(runState.phase === "finished" ? "ランの結果を保存" : "ランの続きを開く", "resume-existing-run", { kind, glyph: "run" });
  const workoutCommand = (kind = "primary") => button(isMobilitySession(draft) ? "ストレッチを再開" : "筋トレを再開", "resume-session", { kind, glyph: "play" });
  const command = runFirst ? runCommand() : draft ? workoutCommand()
    : complete ? button("結果を見る", "today-slot-results", { kind: "primary", glyph: "history" })
    : restDay ? button(next ? "次の予定を見る" : "予定を見る", "open-planned-day", { kind: "primary", glyph: "calendar", extra: `data-day="${next?.day ?? day}"` })
    : scheduledRun ? button(partial ? "予定のランをもう一度始める" : "ランを始める", "start-plan", { kind: "primary", glyph: "play" })
    : plan?.items.length ? button(partial ? "残りを再開" : "始める", "start-plan", { kind: "primary", glyph: "play" })
    : plan ? button("部位・器具を選び直す", "today-menu", { kind: "primary", glyph: "edit" }) : "";
  const plannedSets = plan?.items.reduce((total, item) => total + item.sets, 0) ?? 0;
  const draftExercise = draft && T.catalog[currentItem(draft).id]?.name;
  const draftRemaining = draft?.items.reduce((total, item, index) => total + (draft.skippedGroups?.includes(index) ? 0 :
    Math.max(0, item.sets - (draft.sets[index] ?? []).filter(T.workingSet).length)), 0);
  const heading = runFirst ? ({ running: "計測中のラン", starting: "計測を準備中", paused: "一時停止中のラン", finished: "ランを保存できます" })[runState.phase]
    : draft ? `${draftExercise ? `${draftExercise}から再開` : "筋トレを再開"}`
    : complete ? (slot ? "今日の予定を完了" : "今日の運動を記録済み")
    : restDay ? "今日は休み" : scheduledRun ? "今日のラン" : plan?.title ?? "今日の筋トレ";
  const currentDetails = runFirst ? (runState.phase === "paused" ? `計測 ${R.formatTime(runState.seconds)}` : "")
    : draft ? `${loggedSets(draft)}セット保存済み${draftRemaining ? ` · 残り${draftRemaining}セット` : ""}`
    : complete ? ""
    : next ? `次は${displayDay(next.day)} · ${next.kind === "run" ? "ラン" : "筋トレ"}`
    : scheduledRun ? describeCourseRun(slot.run)
    : partial ? (progress.status === "unknown" ? "記録を確認して続きから再開できます" : `本番 ${progress.completedSets}／${progress.totalSets}セット実施 · 残り${plannedSets}セット`)
    : plan?.items.length ? menuEstimate(plan.items, plan.rest) : plan ? "この部位でできる種目がありません" : "";
  const menu = plan?.items.map(item => {
    const exercise = T.catalog[item.id];
    return `<li><strong><button class="today-exercise-link" type="button" data-action="detail" data-id="${escape(item.id)}">${escape(exercise.name)} ›</button>${item.replacementFor ? `<small> ${escape(T.catalog[item.replacementFor].name)}の代わり</small>` : ""}</strong><span>${usesSides(exercise) ? "片側 " : ""}${item.target}${unit(exercise)} × ${item.sets}${item.weight ? ` · ${number(item.weight)} kg` : ""}</span></li>`;
  }) ?? [];
  const shortItems = plan?.items.slice(0, 2) ?? [];
  const showShort = shortItems.length > 0 && (plan.items.length > 2 || plan.items.some(item => item.sets > 1));
  const previous = !draft && !run && !restDay ? latestRoutine() : null;
  return `<div class="dashboard-grid home33">
      <article class="home33-lead">
        <header class="home33-dateline"><span>今日</span><time datetime="${day}">${formatDate(Date.now())}</time></header>
        <h1>${escape(heading)}</h1>
        ${currentDetails ? `<p class="home33-facts">${escape(currentDetails)}</p>` : ""}
        ${command ? `<div class="home33-command">${command}</div>` : ""}
        ${draft && run ? `<div class="home33-continuation">${runFirst ? workoutCommand("ghost") : runCommand("ghost")}</div>` : ""}
        ${plan && program ? goalAvailabilityNote(program) : ""}
        ${!draft && !run && (!complete || !program) && !restDay ? `<div class="home33-context action-row">
          ${scheduledRun ? button("内容を変える", "edit-plan-day", { kind: "ghost", glyph: "edit", extra: `data-day="${day}"` })
          : button("内容を変える", "today-menu", { kind: "ghost", glyph: "edit" })}
          ${!scheduledRun ? button(selectedPlace() ? escape(selectedPlace().name) : "場所を変える", "today-place", { kind: "ghost", glyph: "pin" }) : ""}
          ${complete && !program ? button(plan?.items.length ? "このメニューを始める" : "筋トレを追加", "start-plan", { kind: "ghost", glyph: "add" }) : ""}
        </div>` : ""}
        ${!draft&&!run&&!scheduledRun&&!restDay&&!complete ? button("目的・部位から組み直す","focus-setup",{kind:"ghost"}) : ""}
        ${showShort || previous ? `<div class="home33-start-options" aria-label="始め方を選ぶ">
          ${showShort ? `<div class="home33-option"><p>${shortItems.map(item => escape(T.catalog[item.id].name)).join("・")}を各1セット</p>${button("短縮版で始める", "start-plan-short", { kind: "ghost" })}</div>` : ""}
          ${previous ? `<div class="home33-option"><p>${escape(previous.name)} · ${previous.items.length}種目</p>${button("前回と同じ", "routine-previous", { kind: "ghost" })}</div>` : ""}
        </div>` : ""}
        ${plan ? `<div class="home33-menu">${menu.length ? `<h2>${showExtraMenu ? "次の筋トレ" : "今日のメニュー"}</h2><ul class="today-menu">${menu.join("")}</ul>` : todayAvailableAlternative()}</div>` : ""}
        ${!run && !draft ? `<div class="home33-quick-actions">${linkButton("ランの準備", "run", "run")}
          ${button("ストレッチを選ぶ", "today-mobility", { kind: "ghost" })}</div>` : ""}
      </article>
      ${weeklyCard()}
      ${data.workouts.length ? `<details class="home-load"><summary>部位別の運動量と前週比</summary>${regionBoard()}</details>` : ""}
      ${mobilityMenu(true)}
      ${coachCard()}
      ${iosPlatform ? iosActivityCard() : globalThis.RepLiftLink?.card("today") ?? ""}
    </div>`;
}

function regionBoard() {
  const today = T.localDate();
  const rows = Object.values(C.regionHistory(data.workouts,today));
  const prior = C.regionHistory(data.workouts,C.offset(today,-7));
  const total = rows.reduce((n,row)=>n+row.week,0);
  const priorTotal = Object.values(prior).reduce((n,row)=>n+row.week,0);
  const deltaLabel = n => n === 0 ? "±0" : n > 0 ? "+" + n : String(n);
  const max = Math.max(1, ...rows.map(row => row.week));
  const options = resolvedTodayOptions();
  const choices = C.availableExercises(coachProfile(), options);
  const used = rows.filter(row => row.week > 0);
  const recent = rows.filter(row => row.recent > 0);
  const summary = recent.length ? "今日・昨日に使った部位　" + recent.map(row => row.name).join("、") : "部位を選ぶと、使える器具に合う種目を確認できます。";
  return `<section class="load-board">
    <div class="load-heading"><h2>部位別の運動量</h2><span>直近7日</span></div>
    ${total || priorTotal ? `<div class="load-compare"><strong>${total} セット</strong><span>前の7日間　${priorTotal} セット（${deltaLabel(total-priorTotal)}）</span></div>` : ""}
    <p>${summary}</p>
    <div class="load-grid">${rows.map(row => {
      const available = choices.some(ex => ex.region === row.id);
      const note = row.hard ? "高負荷" : row.last === T.localDate() ? "今日" :
        row.recent ? "昨日" : row.last ? row.last.slice(5).replace("-", "/") : "記録なし";
      return `<button type="button" data-action="region-options" data-region="${row.id}" class="load-cell" data-recent="${row.recent > 0}">
        <span>${row.name}</span><strong>${row.week}<small> セット</small></strong>
        <i style="--load:${100 * row.week / max}%"></i>
        <small>${note}${available ? "　›" : ""}</small>
        ${priorTotal ? `<small>前週比 ${deltaLabel(row.week-prior[row.id].week)}</small>` : ""}</button>`;
    }).join("")}</div>
    <p>主に使う部位ごとの本番セット数です。高負荷は今日・昨日に「きつい」か、残り0回を記録した部位です。</p>
    ${button("鍛える部位・休む部位を選ぶ", "choose-load", { kind: "primary" })}
    ${used.length && recent.length ? button("使っていない部位で組む", "fresh-plan", { kind: "secondary" }) : ""}
  </section>`;
}

function regionOptions({ region }) {
  const row = C.regionHistory(data.workouts)[region];
  if (!row) return;
  const items = C.availableExercises(coachProfile(), resolvedTodayOptions()).filter(ex => ex.region === region);
  const history = data.workouts.flatMap(entry => (entry.items ?? []).filter(item =>
    T.catalog[item.id]?.region === region && !T.catalog[item.id]?.mobility && item.sets?.some(T.workingSet))
    .map(item => ({ day: T.activityDay(entry), item }))).filter(x => x.day && x.day <= T.localDate())
    .sort((a,b) => b.day.localeCompare(a.day)).slice(0, 5);
  openDialog(row.name + "のトレーニング", `<p>直近7日で${row.week}セット　今日・昨日は${row.recent}セット</p>
    ${history.length ? "<h3>最近の記録</h3>" + history.map(({day,item}) =>
      `<p>${escape(day)}　${escape(T.catalog[item.id].name)}　${item.sets.filter(T.workingSet).length}セット</p>`).join("") : ""}
    <h3>今日の条件でできる種目</h3>
    ${items.map(ex => button(escape(ex.name), "detail", { kind:"ghost", extra: `data-id="${escape(ex.id)}"` })).join("") ||
      '<p>部位や器具の条件を変更すると選べる種目が増えます。</p>'}`);
}

function chooseLoad() {
  const rows = Object.values(C.regionHistory(data.workouts));
  const profile = coachProfile();
  const options = resolvedTodayOptions();
  const locked = new Set(options.excludedRegions ?? profile.excludedRegions ?? []);
  const available = C.availableExercises(profile, { ...options, regions: [], regionMode: "prefer",
    includeMobility: profile.primaryGoal === "mobility" });
  let plan;
  openDialog("今日の部位を選ぶ", `<p class="form-note">「鍛える」を選ぶと、その部位だけで組みます。変更は今回だけです。</p>
    <div class="load-picker">${rows.map(row => {
      const enabled = !locked.has(row.id) && available.some(ex => ex.region === row.id);
      return `<label><span>${row.name}<small>${row.hard ? "直近に高負荷" : "7日間で " + row.week + " セット"}</small></span>
        <select data-muscle="${row.id}" ${enabled ? "" : "disabled"}>
          ${enabled ? `<option value="auto">おまかせ</option><option value="focus">鍛える</option>
          <option value="off" ${row.hard ? "selected" : ""}>休む</option>` : '<option value="off">対象外</option>'}
        </select></label>`;
    }).join("")}
    <label>強度<select id="load-intensity"><option value="normal">いつも通り</option>
      <option value="light" ${options.readiness === "light" ? "selected" : ""}>軽め</option></select></label>
    </div><div id="load-preview" aria-live="polite"></div>
    ${button("この内容で始める", "confirm", {kind:"primary"})}`, () => {
      if (plan?.items.length) return beginSession(plan);
    });
  const picker = dialog.querySelector(".load-picker");
  const refresh = () => {
    const ids = value => Array.from(picker.querySelectorAll("[data-muscle]"))
      .filter(select => select.value === value).map(select => select.dataset.muscle);
    const regions = ids("focus");
    const excludedRegions = [...new Set([...locked, ...ids("off")])];
    plan = withNextStrengthTarget(C.buildToday(profile, { ...options, regions, excludedRegions,
      regionMode: regions.length ? "only" : "prefer", readiness: picker.querySelector("#load-intensity").value,
      expandedCatalog: true, balanceRecent: true }, data.workouts));
    const feasible = plan.items.length && plan.items.every(item => {
      const group = T.catalog[item.id].region;
      return !excludedRegions.includes(group) && (!regions.length || regions.includes(group));
    });
    dialog.querySelector('[data-action="confirm"]').disabled = !feasible;
    dialog.querySelector("#load-preview").innerHTML = feasible ?
      `<strong>${plan.items.length}種目　合計${plan.items.reduce((n,item)=>n+item.sets,0)}セット</strong>
      ${plan.items.map(item => { const ex = T.catalog[item.id]; return `<div><b>${escape(ex.name)}</b><span>${usesSides(ex) ? "片側 " : ""}${item.target}${unit(ex)} × ${item.sets}${item.weight ? ` · ${number(item.weight)} kg` : ""}</span></div>`; }).join("")}` : "<p>今の器具と部位に合う種目がありません。部位の選択を変えてください。</p>";
    if (!feasible) plan = null;
  };
  picker.addEventListener("change",refresh);
  refresh();
}

function freshPlan() {
  const rows = Object.values(C.regionHistory(data.workouts));
  const excludedRegions = rows.filter(row => row.recent).map(row => row.id);
  const profile = coachProfile();
  const plan = C.buildToday(profile, { ...resolvedTodayOptions(), excludedRegions, expandedCatalog: true,
    balanceRecent: true, readiness: "light" }, data.workouts);
  if (!plan.items.length) {
    openDialog("今日の条件", '<p>今日・昨日に使った部位を除くと、候補がありません。</p>' +
      button("ストレッチを選ぶ", "open-mobility-menu", { kind: "primary" }));
    return;
  }
  openDialog("部位を替えて軽めに", `<p>今日・昨日の${rows.filter(row => row.recent).map(row => row.name).join("・")}を除いたメニュー</p>
    <ol>${plan.items.map(item => `<li>${escape(T.catalog[item.id].name)}　${item.target}${unit(T.catalog[item.id])} × ${item.sets}セット</li>`).join("")}</ol>
    ${button("この内容で始める", "confirm", {kind:"primary"})}`, () => beginSession(plan));
}

function paceReport(laps) {
  if (!laps.length) return "";
  const fastest = Math.min(...laps);
  const slowest = Math.max(...laps);
  const half = Math.max(1,Math.floor(laps.length / 2));
  let elapsed = 0;
  const average = values => values.reduce((sum,n) => sum+n,0) / values.length;
  const delta = Math.round(average(laps.slice(-half)) - average(laps.slice(0,half)));
  return `<section class="pace-report"><h3>1 kmごとのペース</h3>
    <p>最速 ${laps.indexOf(fastest)+1} km目　${R.formatTime(fastest)} /km</p>
    <p>平均 ${R.formatTime(Math.round(average(laps)))} /km　最速と最遅の差 ${R.formatTime(slowest-fastest)}</p>
    ${laps.length > 1 ? `<p>最初と最後の各${half} kmを比較　${delta ? "終盤が1 kmあたり" + R.formatTime(Math.abs(delta)) + (delta < 0 ? "速い" : "遅い") : "同じペース"}</p>` : ""}
    <table class="split-detail"><thead><tr><th>距離</th><th>区間</th><th>前区間比</th><th>通過</th></tr></thead>
    <tbody>${laps.map((time,i) => {
      elapsed += time;
      const gap = time - laps[i-1];
      return `<tr class="${time===fastest ? "fastest" : ""}"><th scope="row">${i+1} km</th>
        <td>${R.formatTime(time)}</td><td>${!i ? "—" : gap === 0 ? "±0" : (gap<0?"−":"+")+R.formatTime(Math.abs(gap))}</td><td>${R.formatTime(elapsed)}</td></tr>`;
    }).join("")}</tbody></table>
    <p>通過は各区間の合計。前区間比のマイナスはペースアップです。</p>
  </section>`;
}

function trainView() {
  const recent = data.workouts.filter(workout => T.activityDay(workout) <= T.localDate())
    .sort((left, right) => Date.parse(right.date) - Date.parse(left.date));
  const recentIds = [...new Set(recent.flatMap(workout => workout.items.map(item => item.id)))].filter(id => T.catalog[id] && !T.catalog[id].mobility).slice(0, 4);
  const options = resolvedTodayOptions();
  const available = C.availableExercises(coachProfile(),options);
  const allowed = new Set(available.map(ex=>ex.id));
  const starters = [...new Set([...recentIds, ...data.favorites, "pushup", "squat", "crunch", "plank", ...allowed])]
    .filter(id=>allowed.has(id)).slice(0,4);
  const compatible = routine => routine && !isMobilitySession(routine) && routine.items.every(item=>allowed.has(item.id));
  const last = latestRoutine();
  const previous = compatible(last) ? last : null;
  const routine = currentRoutines().find(compatible);
  return `${titleBlock("運動", "")}
  ${exerciseTabs("train")}
  <div class="subgrid">
    <section class="workout-entry home33-train">${section("筋トレ")}
    <div class="action-row train-start">${activeDraft() ? button("再開", "resume-session", { kind: "primary", glyph: "play" }) : button("部位を選んで始める", "focus-setup", { kind: "primary", glyph: "play" })}</div>
    <div class="section-head train-quick-heading"><h3>${starters.some(id=>recentIds.includes(id)) ? "最近の種目と候補" : "今の条件でできる種目"}</h3>
      ${linkButton("種目を探す", "library", "search")}</div>
    <div class="direct-exercises train-choices">${starters.map(id => {
      const ex=T.catalog[id];
      const past=latestWorkoutSetReference(ex,"",()=>true);
      const info=past ? "前回 "+setValue(ex,past.sets[0]) : C.equipmentLabel(id);
      return button(`<strong>${escape(ex.name)}</strong><small>${escape(info)}</small>`, "single", { kind:"ghost", extra:`data-id="${escape(id)}"` });
    }).join("") || button("部位や器具を選び直す","today-menu",{kind:"secondary"})}</div>
    ${previous || routine ? `<div class="home33-start-options" aria-label="使ったメニューから始める">
      ${previous ? `<div class="home33-option"><p>${escape(previous.name)} · ${previous.items.length}種目</p>${button("前回と同じ", "routine-previous", { kind: "ghost" })}</div>` : ""}
      ${routine ? `<div class="home33-option"><p>${escape(routine.name)}</p>${button("マイメニューを開始", "routine-start", { kind: "ghost", extra: `data-id="${escape(routine.id)}"` })}</div>` : ""}
    </div>` : ""}</section>
    ${regionBoard()}
    ${mobilityMenu()}
    ${data.favorites.length ? `<section class="plan-day">${section("お気に入り")}
      <div class="shelf-list">${data.favorites.filter(id => T.catalog[id]).slice(0, 6).map(id => `<button type="button" class="exercise-row"
        data-action="detail" data-id="${escape(id)}"><span><strong>${escape(T.catalog[id].name)}</strong><small>${escape(C.equipmentLabel(id))}</small></span><span>開く</span></button>`).join("")}</div>
    </section>` : ""}
    ${routinesCard()}
    ${templatesShelf()}
  </div>`;
}

const mobilityRoutines = {
  morning: { name: "朝の準備運動", focus: "全身を少しずつ動かす", ids: ["marchInPlace", "shoulderRoll", "standingChestStretch", "standingSideReach"] },
  upperBody: { name: "肩・胸・肋骨まわり", focus: "肩回し・胸ひらき・体側", ids: ["shoulderRoll", "standingChestStretch", "standingSideReach", "thoracicRotation"] },
  deskBreak: { name: "座りっぱなしから動く", focus: "背中・胸・股関節", ids: ["marchInPlace", "catCow", "standingChestStretch", "standingHipFlexorStretch"] },
  cooldown: { name: "運動後のストレッチ", focus: "もも裏・ふくらはぎ・肩", ids: ["standingHamstringStretch", "standingCalfStretch", "supineKneeStretch", "crossBodyShoulderStretch"] },
  standing: { name: "立ったまま全身", focus: "床に座らず、肩から脚まで", ids: ["shoulderRoll","standingSideReach","standingHamstringStretch","standingCalfStretch"] },
  afterRun: { name: "ランのあと", focus: "ふくらはぎ・もも裏・股関節", ids: ["standingCalfStretch","standingHamstringStretch","standingHipFlexorStretch","supineKneeStretch"] },
  floor: { name: "床でゆったり", focus: "背中・胸・お尻", ids: ["catCow","thoracicRotation","supineKneeStretch"] },
};

function mobilityMenu(compact = false) {
  const routines = Object.entries(mobilityRoutines);
  const visible = compact ? routines.filter(([key]) => ["morning", "upperBody"].includes(key)) : routines;
  return `<section id="mobility-menu" class="workout-entry mobility-menu" aria-labelledby="mobility-menu-heading">
    <div class="section-head"><h2 id="mobility-menu-heading">体をほぐす</h2>${compact
      ? button("ストレッチを探す", "open-stretch-library", { kind: "ghost" })
      : button("種目を見る", "open-stretch-library", { kind: "ghost" })}</div>
    <p class="form-note">${compact ? "朝の準備や肩・胸まわりを、短い流れで。" : "動かしたい場所から選べます。"}</p>
    <div class="mobility-menu-list">${visible.map(([key, routine]) => {
      const exercises = routine.ids.map(id => T.catalog[id]);
      const duration = exercises.reduce((total, exercise) => total + exercise.base, 0);
      return button(`<span class="mobility-menu-title"><strong>${routine.name}</strong><small>${compactSeconds(duration)}</small></span>
        <small>${escape(routine.focus)}</small>`, "mobility-start",
        { kind: "ghost", extra: `data-menu="${key}" aria-label="${routine.name}を始める"` });
    }).join("")}</div>
    ${savedStretches(compact)}
    ${compact ? button("すべてのストレッチメニュー", "open-mobility-menu", { kind: "ghost" }) : button("種目と秒数を自分で選ぶ","stretch-builder",{kind:"secondary"})}
  </section>`;
}

function savedStretches(compact) {
  const matches = currentRoutines().filter(isMobilitySession);
  if(!matches.length) return "";
  return `<details class="saved-stretches" ${compact ? "" : "open"}><summary>保存したストレッチ　${matches.length}件</summary>
    ${matches.map(row => `<article><span><strong>${escape(row.name)}</strong>
      <small>${row.items.length}種目 · 運動 ${compactSeconds(row.items.reduce((t,item)=>t+item.target*item.sets,0))}</small></span>
      ${button("編集","routine-edit",{kind:"ghost",extra:`data-id="${escape(row.id)}"`})}
      ${button("開始","routine-start",{extra:`data-id="${escape(row.id)}"`})}</article>`).join("")}</details>`;
}

function stretchBuilder(){
  const catalog = Object.values(T.catalog).filter(ex=>ex.mobility && ex.unit==="sec" && !ex.custom);
  const key="replift.stretch.last.v1";
  let previous=[];
  try { const saved=JSON.parse(localStorage.getItem(key)); if(Array.isArray(saved)) previous=saved; } catch {}
  const defaults = previous.length ? previous : mobilityRoutines.morning.ids.map(id=>({id,target:T.catalog[id].base}));
  const selected = new Map(defaults.filter(item=>item && catalog.some(ex=>ex.id===item.id) && Number.isInteger(item.target) && item.target>=5 && item.target<=600).map(item=>[item.id,item.target]));
  const choose = () => Array.from(selected,([id,target])=>({id,target,weight:0,sets:1}));
  openDialog("ストレッチを組む",`<p>選んだ順に進みます。左右を替える種目は両側の合計秒数です。</p>
    <div class="rest-choices">${[15,30,45,60].map(n=>`<button type="button" data-stretch-all="${n}">各${n}秒</button>`).join("")}
      <button type="button" data-stretch-all="0">選択解除</button></div>
    <div id="stretch-selection" class="stretch-selection">${catalog.map(ex=>`<div data-stretch-id="${escape(ex.id)}">
      <label><input type="checkbox" ${selected.has(ex.id)?"checked":""}><span>${escape(ex.name)}${ex.switchAtHalf?"<small>左右で半分ずつ</small>":""}</span></label>
      <input type="number" aria-label="${escape(ex.name)}の秒数" min="5" max="600" step="1" inputmode="numeric" value="${selected.get(ex.id)??ex.base}"><span>秒</span>
    </div>`).join("")}</div>
    <div role="status" id="stretch-summary"></div>
    <ol id="stretch-order"></ol>
    <label class="field"><span>メニュー名</span><input id="stretch-name" maxlength="60" placeholder="例　朝の肩と胸"></label>
    <button class="button secondary" type="button" id="stretch-store">マイメニューに保存</button>
    ${button("この順番で始める","confirm",{kind:"primary"})}`,()=>{
    const items=choose();
    if (!items.length || items.some(i=>!Number.isInteger(i.target)||i.target<5||i.target>600))return;
    try{localStorage.setItem(key,JSON.stringify(items));}catch{}
    return beginSession({title:dialog.querySelector("#stretch-name").value.trim() || "マイストレッチ",readiness:"normal",equipment:"body",devices:[],rest:0,items});
  });
  const rows=dialog.querySelectorAll("[data-stretch-id]");
  const refresh=()=>{
    const items=choose();
    const valid=items.every(i=>Number.isInteger(i.target)&&i.target>=5&&i.target<=600);
    dialog.querySelector('[data-action="confirm"]').disabled=!valid||!items.length;
    dialog.querySelector("#stretch-store").disabled=!valid||!items.length||items.length>C.MAX_ITEMS;
    dialog.querySelector("#stretch-order").innerHTML=items.map((item,i)=>`<li><span>${i+1}　${escape(T.catalog[item.id].name)}　${Number.isInteger(item.target)?item.target:"—"}秒</span>
      <button type="button" data-from="${i}" data-step="-1" aria-label="${escape(T.catalog[item.id].name)}を上へ" ${i===0?"disabled":""}>↑</button>
      <button type="button" data-from="${i}" data-step="1" aria-label="${escape(T.catalog[item.id].name)}を下へ" ${i===items.length-1?"disabled":""}>↓</button></li>`).join("");
    dialog.querySelector("#stretch-summary").textContent=valid?
      items.length+"種目 · "+compactSeconds(items.reduce((n,i)=>n+i.target,0))+(items.length>C.MAX_ITEMS?"　保存は"+C.MAX_ITEMS+"種目まで":""):"各種目は5〜600秒で指定してください。";
  };
  dialog.querySelector("#stretch-order").addEventListener("click",event=>{
    const control=event.target.closest("[data-from]");
    if(!control || control.disabled)return;
    const index=Number(control.dataset.from),to=index+Number(control.dataset.step);
    const items=choose();
    if(!items[index]||!items[to])return;
    [items[index],items[to]]=[items[to],items[index]];
    selected.clear();
    for(const item of items)selected.set(item.id,item.target);
    refresh();
    dialog.querySelector(`[data-from="${to}"]:not(:disabled)`)?.focus({preventScroll:true});
  });
  dialog.querySelector("#stretch-store").addEventListener("click",async event=>{
    const name=dialog.querySelector("#stretch-name");
    const summary=dialog.querySelector("#stretch-summary");
    if(!name.value.trim()){summary.textContent="保存するメニュー名を入力してください。";name.focus();return;}
    const current=currentRoutines();
    if(current.length>=C.MAX_ROUTINES){summary.textContent="マイメニューが上限です。不要なものを整理してください。";return;}
    if(current.some(item=>item.name===name.value.trim())){summary.textContent="同じ名前があります。別の名前を入力してください。";name.focus();return;}
    const routine=C.readRoutine({id:newId(),name:name.value.trim(),items:choose(),rest:0});
    if(!routine)return;
    const control=event.currentTarget;
    control.disabled=true;
    if(await saveData({...data,routines:[routine,...current]})){
      try{localStorage.setItem(key,JSON.stringify(routine.items));}catch{}
      if(control.isConnected){closeDialog();paint();notify("ストレッチを保存しました。");}
    }else{control.disabled=false;summary.textContent="保存できませんでした。もう一度お試しください。";}
  });
  for(const row of rows){
    const id=row.dataset.stretchId;
    const [box,field]=row.querySelectorAll("input");
    box.addEventListener("change",()=>{if(box.checked)selected.set(id,field.valueAsNumber);else selected.delete(id);refresh();});
    field.addEventListener("input",()=>{box.checked=true;selected.set(id,field.valueAsNumber);refresh();});
  }
  dialog.querySelectorAll("[data-stretch-all]").forEach(chip=>chip.addEventListener("click",()=>{
    const value=Number(chip.dataset.stretchAll);
    for(const row of rows){
      const [box,field]=row.querySelectorAll("input");
      if(!value){box.checked=false;selected.delete(row.dataset.stretchId);}
      else {field.value=value;if(box.checked)selected.set(row.dataset.stretchId,value);}
    }
    refresh();
  }));
  refresh();
}

function startMobilityRoutine({ menu }) {
  if (!Object.hasOwn(mobilityRoutines, menu)) return;
  const routine = mobilityRoutines[menu];
  return beginSession({ title: routine.name, readiness: "normal", equipment: "body", devices: [], rest: 0,
    items: routine.ids.map(id => ({ id, sets: 1, target: T.catalog[id].base, weight: 0 })) });
}

let switchingWorkout = false;
let pendingWorkoutSet = null;
let workoutSetRecovery = null;
let pendingWorkoutSave = false;
let workoutReviewMessage = "";

function beginSession(plan, single = false) {
  if (!plan?.items.length || switchingWorkout || pendingWorkoutSet || pendingWorkoutSave) return false;
  plan = withNextStrengthTarget(plan);
  const previous = activeDraft();
  if (!previous) {
    switchingWorkout = true;
    return startSession(plan, single).finally(() => { switchingWorkout = false; });
  }
  const sets = loggedSets(previous);
  return openDialog(isMobilitySession(previous) ? "途中のストレッチ" : "途中の筋トレ", `<p><strong>${escape(previous.title)}</strong> · ${sets}セット</p>
    <div class="dialog-actions">${button("続きを行う", "resume-session", { kind: "primary" })}
    ${button(sets ? "保存して別の運動へ" : "この下書きを閉じて始める", "replace-session")}</div>`, async () => {
    const draft = activeDraft();
    if (draft?.id !== previous.id || switchingWorkout || pendingWorkoutSave) return;
    switchingWorkout = true;
    try {
      const saved = loggedSets(draft) ? await persistWorkout(draft, "normal") : null;
      if (saved === false) {
        notify("途中の筋トレを保存できませんでした。もう一度お試しください。");
        return;
      }
      if (!await startSession(plan, single) && saved) {
        result = saved;
        closeDialog();
        go("result");
      }
    } finally {
      switchingWorkout = false;
    }
  });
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
  workoutReviewMessage = "";
  workoutSetRecovery = null;
  sessionTick = 0;
  closeDialog();
  go("session");
  return true;
}

function singleSession(id) {
  const ex = T.catalog[id];
  if (!ex) return;
  if (ex.mobility) return beginSession({ title: ex.name, readiness: "normal", equipment: "body", devices: [], rest: 0,
    items: [{ id, sets: 1, target: ex.base, weight: 0 }] });
  const profile = dayProfile();
  const readiness = todayReadiness();
  const { target, weight } = T.exerciseTarget(id, profile, readiness, data.workouts);
  const equipment = T.available(profile).some((item) => item.id === id) ? profile.equipment : ex.equipment;
  beginSession({ title: ex.name, readiness, equipment, rest: 45, items: [{ id, sets: 1, target, weight }] }, true);
}

const currentItem = (draft) => draft.items[draft.index];
const isMobilitySession = entry => Boolean(entry?.items?.length && entry.items.every(item => T.catalog[item.id]?.mobility));
const mobilitySeconds = (draft, value = counterValue(draft)) => Math.max(0, Math.min(currentItem(draft).target, value || 0));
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
  if (!alternatingMode(draft)) {
    const next = draft.items.findIndex((item, index) => index >= group && eligible(item, index));
    return next >= 0 ? next : draft.items.findIndex(eligible);
  }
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
        target: group === draft.index ? sessionTarget(draft, item, T.catalog[item.id]) : item.target, restSeconds: exerciseRest(draft,item), group };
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
  const sessionElapsed = activeMilliseconds;
  const elapsed = (draft.activeMilliseconds ?? 0) + sessionElapsed + addedMilliseconds;
  activeMilliseconds = 0;
  if (!await saveData({ ...data, draft: { ...draft, ...fields, activeMilliseconds: elapsed } })) {
    if (activeDraft()?.id === draft.id) activeMilliseconds += sessionElapsed;
    return false;
  }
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

function workoutProgress(draft) {
  const program = currentProgram();
  const slot = program && program.id === draft.programId && program.slots.find(item => item.id === draft.slotId);
  if (slot) {
    const pending = { id: draft.id, date: new Date(draft.started).toISOString(), activityDay: draft.activityDay,
      ...C.reference(draft), items: workoutDraftItems(draft), plannedWork: draft.plannedWork, rest: draft.rest };
    const { totalSets, completedSets } = C.slotProgress(program, slot, [...data.workouts, pending], data.runs, draft);
    if (totalSets) return { total: totalSets, completed: completedSets, label: "今日の本番" };
  }
  const total = draft.items.reduce((sum, item) => sum + item.sets, 0);
  return { total, completed: draft.sets.reduce((sum, group) => sum + workSetCount(group), 0), label: "今回の本番" };
}

function workoutRecovery(draft) {
  if (!draft || !workoutSetRecovery) return null;
  return workoutSetRecovery.draftId === draft.id && workoutSetRecovery.key === setCommitKey(draft) ? workoutSetRecovery : null;
}

function workoutCommitLabel(ex, draft) {
  if (usesSides(ex)) {
    const left = draft.left ?? 0;
    const right = draft.right ?? 0;
    return left + right ? `左${left}・右${right}回を記録` : "セットを記録";
  }
  const actual = counterValue(draft);
  return actual ? `${number(actual, 0)}${unit(ex)}を記録` : "セットを記録";
}

function restReference(draft,ex,weight) {
  const comparable = set => !ex.load || (set.weight ?? 0) === weight;
  const prior = previousWorkoutSets(ex,weight,draft.id);
  if (!prior.length) return "";
  const completed = currentGroup(draft).filter(set => T.workingSet(set) && comparable(set)).length;
  const next = prior[completed];
  return next ? `<p class="rest-form-cue">前回の同条件・${completed+1}セット目　<strong>${escape(setValue(ex,next))}</strong></p>` : "";
}

function sessionView() {
  const draft = activeDraft();
  if (!draft) return trainView();
  if (draft.reviewing) return reviewView(draft);
  if (isMobilitySession(draft) && !(draft.restUntil > Date.now())) return mobilitySessionView(draft);

  const recovery = workoutRecovery(draft);
  const input = recovery ? { ...draft, ...recovery.inputs } : draft;
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  const groups = currentGroup(draft);
  const last = recentSet(draft);
  const logged = loggedSets(draft);
  const sides = usesSides(ex);
  const timed = ex.unit === "sec";
  const resting = Boolean(draft.restUntil && draft.restUntil > Date.now());
  const restCopy = resting ? restCopyOption(draft) : null;
  const actual = counterValue(input);
  const canUseCamera = nativeApp?.supportsCameraRepCount?.(ex.id);
  const setNumber = Math.min(item.sets, workSetCount(groups) + 1);
  const previousWorking = groups.findLast(T.workingSet);
  const pastSet = !resting && !draft.elapsedStart && input.setKind !== "warmup" ? reusablePriorSet(draft, ex) : null;
  const canDefer = draft.items.some((row, index) => index !== draft.index && !draft.skippedGroups?.includes(index) && workSetCount(draft.sets[index]) < row.sets);
  const target = sessionTarget(input, item, ex);
  const hand = data.handedness === "left" ? "left" : "right";
  const inputSide = input.countSide ?? "left";
  const progress = workoutProgress(draft);
  const control = (delta, character) => button(character, "adjust-count", { kind: "secondary", extra:
    `data-delta="${delta}" aria-label="${sides ? inputSide === "left" ? "左の" : "右の" : ""}回数を1${delta > 0 ? "増やす" : "減らす"}"` });
  const countInput = (id, label, value) => `<label class="strength-number-field">
    <span class="strength-input-label">${label}</span>
    <input id="${id}" class="strength-number" type="number" inputmode="numeric" min="0" max="9999" step="1"
      value="${escape(value)}" ${input.elapsedStart ? "disabled" : ""} ${sides ? `data-strength-side="${id === "left-input" ? "left" : "right"}"` : ""}>
    </label>`;
  const targetLabel = target !== item.target ? "今回の目安" : "目標";
  const reference = `<div class="strength-reference">
    <span id="set-condition" hidden></span>
    <span>前回 <strong id="set-previous">—</strong></span><span>最高 <strong id="set-best">—</strong></span>
    <span><span id="set-target-label">${targetLabel}</span> <strong id="set-target">${sides ? "片側 " : ""}${number(target)}${unit(ex)}</strong></span>
    </div>`;
  const stepper = `<div class="strength-stepper ${sides ? "strength-stepper-sides" : ""}">
    ${control(-1, "−")}
    ${sides ? `<div class="strength-side-inputs">${countInput("left-input", "左の回数", input.left ?? 0)}
      ${countInput("right-input", "右の回数", input.right ?? 0)}</div>`
      : `<div class="strength-counter-value" style="--strength-character-width:${String(actual).length + 0.7}ch">
        ${countInput("count-input", "実績の回数", actual)}<span aria-hidden="true">回</span></div>`}
    ${control(1, "＋")}</div>
    ${sides ? `<div class="strength-side-picker" role="group" aria-label="カウントする側">
      ${["left", "right"].map(side => `<button type="button" data-action="count-side" data-side="${side}" aria-pressed="${inputSide === side}">
       ${side === "left" ? "左を操作" : "右を操作"}</button>`).join("")}
      </div>` : ""}`;
  const timer = `<div class="strength-timer">
    <output id="rep-count" aria-label="運動の経過時間" aria-live="off">${formatSetTime(actual)}</output>
    ${button(input.elapsedStart ? "タイマーを停止" : "タイマー開始", "set-timer", { glyph: "clock" })}
    ${countInput("count-input", "実績の秒数", actual)}
    </div>`;
  const writeMessage = recovery?.failed ? "保存できませんでした。入力は残っています。" : "";
  return `<div class="strength-console" data-handedness="${hand}">
    <div class="work-screen-head strength-top">
      ${button("筋トレに戻る", "leave-session", { kind: "ghost" })}
      ${button("終了・保存", "review", { kind: "ghost", glyph: "check" })}</div>
    <section class="strength-stage" aria-labelledby="strength-exercise">
      <div class="strength-workload">
        <span>${draft.setKind === "warmup" ? "ウォームアップ" : "この種目"} <strong>${setNumber} / ${item.sets}セット</strong></span>
        <span>${progress.label} <strong>${progress.completed} / ${progress.total}セット</strong></span>
      </div>
      <progress class="strength-progress" max="${Math.max(1, progress.total)}" value="${Math.min(progress.total, progress.completed)}"
        aria-label="${progress.label}の進み具合"></progress>
      <details class="workout-order">
        <summary>${!alternatingMode(draft) && !resting && !input.elapsedStart ? "種目を切り替える・進み具合" : "種目の進み具合"}</summary>
        <ol>${draft.items.map((exercise, index) => {
          const current = draft.index === index;
          const count = workSetCount(draft.sets[index] ?? []);
          return `<li ${current ? 'aria-current="step"' : ""}><span>${escape(T.catalog[exercise.id]?.name ?? "")}</span>
            <strong>${draft.skippedGroups?.includes(index) ? "スキップ" : `${count}／${exercise.sets}セット`}</strong>
            ${!current && !alternatingMode(draft) && !resting && !input.elapsedStart && count<exercise.sets ?
              button(draft.skippedGroups?.includes(index) ? "復帰" : "移動","move-exercise",{kind:"ghost",extra:`data-index="${index}" data-key="${escape(setCommitKey(draft))}" aria-label="${escape(T.catalog[exercise.id].name)}に移動"`}) : ""}</li>`;
        }).join("")}</ol>
      </details>
      <header class="strength-movement">
        <div><h1 id="strength-exercise">${escape(ex.name)}</h1>
          ${item.replacementFor ? `<p>${escape(T.catalog[item.replacementFor]?.name ?? "")}の代わり</p>` : ""}
        </div>
        ${canDefer && !resting && !draft.elapsedStart ? button("あとで戻る", "defer-exercise", { kind: "ghost" }) : ""}
      </header>
      ${resting ? `<div class="strength-meter strength-rest">
          <span>セット間の休憩</span>
          <strong id="rest-left" aria-live="off">${R.formatTime(Math.ceil((draft.restUntil - Date.now()) / 1000))}</strong>
          <p class="rest-next"><strong>次は ${escape(ex.name)}</strong><span>${ex.load ? `${number(input.weight ?? item.weight ?? 0)} kg · ` : ""}${sides ? "片側 " : ""}${number(target)}${unit(ex)}</span></p>
          ${ex.cues?.length ? `<p class="rest-form-cue">${escape(ex.cues[(setNumber - 1) % ex.cues.length])}</p>` : ""}
          ${restReference(draft,ex,input.weight ?? item.weight ?? 0)}
          <div class="strength-rest-adjust">
            ${button("−15秒", "adjust-rest", { kind: "ghost", extra: 'data-delta="-15" aria-label="休憩を15秒短くする"' })}
            ${button("＋15秒", "adjust-rest", { kind: "ghost", extra: 'data-delta="15" aria-label="休憩を15秒長くする"' })}
          </div>
          ${restCopy ? `<div class="strength-rest-copy">
            <p id="rest-copy-value">${restCopy.source} · <strong>${setValue(ex, restCopy.set)}</strong></p>
            ${button(`${restCopy.sameWorkout ? "前セット" : "前回"}の値で再開`, "resume-rest-values", {
              kind: "secondary", extra: 'aria-describedby="rest-copy-value"',
            })}</div>` : ""}
        </div>` : `<div class="strength-meter">
          ${timed ? timer : stepper}
        </div>
        <div class="strength-set-options">
         ${ex.load ? `<label class="strength-weight-field"><span>使用重量（kg）</span><input id="weight-input" type="number"
          min="0" max="500" step="0.1" inputmode="decimal" value="${escape(input.weight ?? 0)}"></label>` : ""}
         ${ex.load && ex.devices?.includes("barbell") && !draft.elapsedStart ? button("プレートの組み方","plate-guide",{kind:"ghost"}) : ""}
         ${previousWorking && !draft.elapsedStart ? button("前セットと同じ値を入力", "copy-last-set", { kind: "ghost" }) : ""}
         ${pastSet ? button(`<strong>前回の${pastSet.ordinal}セット目を入力</strong><small>${escape(setValue(ex, pastSet.set))} · ${displayDay(T.activityDay(pastSet.entry))}</small>`,
           "copy-prior-set", { kind: "ghost", extra: `data-key="${escape(setCommitKey(draft))}" data-signature="${escape(priorSetSignature(pastSet))}"` }) : ""}
        </div>
        ${reference}
        ${!alternatingMode(draft) && !input.elapsedStart ? `<div class="set-tools">${button("休憩 " + formatSetTime(exerciseRest(draft)),"rest-picker",{kind:"ghost"})}${priorMemo(draft,ex)}</div>` : ""}
        <p id="set-delta" class="strength-delta" hidden></p>`}
      <div class="strength-dock">
        <p id="strength-save-message" role="status" ${writeMessage ? "" : "hidden"}>${writeMessage}</p>
        ${resting ? button("休憩を終了", "skip-rest", { kind: "primary" }) : button(
          recovery?.failed ? "もう一度記録" : workoutCommitLabel(ex, input), "log-set", { kind: "primary", glyph: "check", extra:
            `data-key="${escape(setCommitKey(draft))}" aria-label="${recovery?.failed ? "もう一度記録" : "セットを記録"}"` })}
      </div>
      ${!resting ? `<div class="strength-movement-actions strength-quick-actions">
        ${sessionAlternatives(draft).length ? button("種目を変更", "replace-exercise", { kind: "ghost", glyph: "refresh" }) : ""}
        ${button("セットを追加", "add-set", { kind: "ghost", glyph: "add" })}
      </div>` : ""}
      ${last ? `<div class="strength-receipt"><span>${escape(T.catalog[draft.items[last.group].id].name)} ${setValue(T.catalog[draft.items[last.group].id], last.set)} を記録</span>
        ${button("取り消す", "undo-set", { kind: "ghost" })}</div>` : ""}
      ${!resting && canUseCamera ? `<div class="strength-camera-actions">
        ${button("カメラで計測", "camera-reps", { kind: "ghost", glyph: "camera" })}
        ${nativeApp?.openCameraWorkout && !draft.single && !draft.elapsedStart && cameraWorkoutSets(draft).length > 1
          ? button("カメラで続けて計測", "camera-workout", { kind: "ghost", glyph: "layers" }) : ""}</div>` : ""}
      ${!resting ? `<details class="strength-detail"${input.setKind === "warmup" || input.setNote || input.setEffort || input.setReserve != null ? " open" : ""}>
          <summary>セットの区分・きつさ・メモ</summary>
          <div class="form-grid">
            ${select("set-kind", "セットの区分", { work: "本番", warmup: "ウォームアップ" }, input.setKind ?? "work")}
            ${select("set-effort", "セットのきつさ", { "": "あとで選ぶ", ...effortNames }, input.setEffort ?? "")}
            ${ex.unit === "reps" && input.setKind !== "warmup" ? select("set-reserve", "あと何回できそうだったか（任意）", { "": "選ばない", 0: "0回", 1: "1回", 2: "2回", 3: "3回", 4: "4回", 5: "5回以上" }, input.setReserve ?? "") : ""}
            <label class="field"><span>メモ</span><input id="set-note" type="text" maxlength="500" value="${escape(input.setNote ?? "")}"></label>
          </div></details>` : ""}
      <details class="strength-detail"><summary>フォームのポイント</summary>
        <ul class="cue-list">${ex.cues.map(cue => `<li>${escape(cue)}</li>`).join("")}</ul></details>
      <div class="strength-movement-actions">
        ${resting ? button("セットを追加", "add-set", { kind: "ghost", glyph: "add" }) : ""}
        ${button("種目を追加", "add-exercise", { kind: "ghost" })}
        ${button("進め方を変更", "session-mode", { kind: "ghost" })}
        ${button("種目をスキップ", "skip-exercise", { kind: "ghost" })}
      </div>
    </section>
    <section class="strength-log">
      <h2>セットの記録 <span>${logged}件</span></h2>
      ${logged ? setLog(draft) : '<p class="form-note">完了したセットがここに並びます。</p>'}
      ${button("セッションを破棄", "discard-session", { kind: "ghost" })}
    </section></div>`;
}

function mobilityRemaining(draft,left) {
  return draft.items.reduce((time,item,index)=>{
    if(draft.skippedGroups?.includes(index))return time;
    const remaining = Math.max(0,item.sets-workSetCount(draft.sets[index] ?? []));
    if(index!==draft.index)return time+remaining*item.target;
    return time+Math.max(0,left)+Math.max(0,remaining-1)*item.target;
  },0);
}

let stretchAutoId = null;
let stretchCountdown = null;
function stopStretchFlow() {
  stretchAutoId = null;
  stretchCountdown = null;
  const option = $("#stretch-flow");
  if(option) option.checked=false;
  const note = $("#stretch-transfer");
  if(note) note.textContent="";
}

async function nextStretch(draft) {
  if(stretchAutoId !== draft.id || document.hidden || dialog.open || workoutRecovery(draft) || draft.single) return;
  if(draft.elapsedStart && mobilitySeconds(draft) === currentItem(draft).target) {
    const key = setCommitKey(draft);
    await logSet({key});
    const next=activeDraft();
    if(!next || next.id!==stretchAutoId || next.reviewing || next.restUntil || view!=="session" ||
       setCommitKey(next)===key || workoutRecovery(next) || document.hidden) { stopStretchFlow(); return; }
    stretchCountdown={key:setCommitKey(next),until:performance.now()+5000};
  } else if(stretchCountdown) {
    if(stretchCountdown.key!==setCommitKey(draft) || draft.elapsedStart || draft.countEdited) {
      stretchCountdown=null;
      return;
    }
    const left=Math.ceil((stretchCountdown.until-performance.now())/1000);
    if(left>0) {
      const note=$("#stretch-transfer");
      if(note) note.textContent=left+"秒後に開始 · 自動送りをオフにすると止まります";
      return;
    }
    stretchCountdown=null;
    if(left < -1){stopStretchFlow();return;}
    if(await updateWorkoutInput({count:0,countEdited:true,elapsedStart:Date.now()},true))playWorkoutFeedback(true);
    else stopStretchFlow();
  }
}

function mobilitySessionView(draft) {
  const recovery = workoutRecovery(draft);
  const input = recovery ? { ...draft, ...recovery.inputs } : draft;
  const item = currentItem(draft);
  const exercise = T.catalog[item.id];
  const actual = mobilitySeconds(input);
  const left = item.target - actual;
  const groups = [...draft.sets];
  groups[draft.index] = [...currentGroup(draft), { kind: "work" }];
  const following = T.catalog[draft.items[nextSessionGroup(draft, groups)]?.id];
  const message = recovery?.failed ? "保存できませんでした。秒数は残っています。" : "";
  return `<div class="strength-console mobility-session">
    <div class="work-screen-head strength-top">${button("運動に戻る", "leave-session", { kind: "ghost" })}
      ${button("終了・保存", "review", { kind: "ghost", glyph: "check" })}</div>
    <section aria-labelledby="mobility-active-move" class="mobility-active">
      <p class="mobility-position">${escape(draft.title)} <span>${draft.index + 1} / ${draft.items.length}種目</span></p>
      <h1 id="mobility-active-move">${escape(exercise.name)}</h1>
      <progress id="stretch-progress" style="width:100%;height:6px;accent-color:var(--accent)" aria-label="この種目の進み具合" max="${item.target}" value="${actual}"></progress>
      <div class="mobility-clock"><span>残り時間</span>
        <output id="mobility-left" data-seconds="${left}" aria-label="残り時間" aria-live="off">${formatSetTime(left)}</output>
        <span>目安 ${item.target}秒</span>
        ${button(left === 0 ? "タイマー終了" : input.elapsedStart ? "タイマーを一時停止" : actual ? "タイマーを再開" : "タイマー開始",
          "set-timer", { glyph: "clock", extra: left ? "" : "disabled" })}
        <p class="mobility-phase" data-mobility-phase>${mobilityPhase(exercise, item.target, left)}</p>
      </div>
      ${!draft.single && !draft.rest && !alternatingMode(draft) ? `<label class="check-line">
        <input type="checkbox" id="stretch-flow" ${stretchAutoId===draft.id?"checked":""}>
        時間が来たら記録し、5秒後に次を開始</label><p id="stretch-transfer" role="status"></p>` : ""}
      <ol class="cue-list">${exercise.cues.map(cue => `<li>${escape(cue)}</li>`).join("")}</ol>
      <p class="mobility-next">全体の残り目安 <strong id="stretch-total">${formatSetTime(mobilityRemaining(draft,left))}</strong>
      ${following ? `　次は ${escape(following.name)}` : "　最後の種目"}</p>
      <div class="action-row mobility-extra">${button("この種目を飛ばす", "skip-exercise", { kind: "ghost" })}
        <details${recovery?.failed && !input.elapsedStart ? " open" : ""}><summary>秒数を手入力</summary>
          <label class="field"><span>実績の秒数</span><input id="count-input" type="number" inputmode="numeric" min="0" max="${item.target}" step="1"
            value="${escape(input.count ?? 0)}" ${input.elapsedStart ? "disabled" : ""}></label>
        </details></div>
      <div class="strength-dock"><p id="strength-save-message" role="status" ${message ? "" : "hidden"}>${message}</p>
        ${button(recovery?.failed ? "もう一度記録" : following ? "記録して次へ" : "記録して終了", "log-set", { kind: "primary", glyph: "check",
          extra: `data-key="${escape(setCommitKey(draft))}" ${actual ? "" : "disabled"}` })}</div>
    </section></div>`;
}

function mobilityPhase(exercise, target, left) {
  if (!left) return "時間です。記録して進めます。";
  if (!exercise.switchAtHalf || target < 2) return "";
  const secondHalf = Math.floor(target / 2);
  return left > secondHalf ? `最初の側 · 残り${secondHalf}秒で左右を替える` : "反対側に替える";
}

function updateMobilityClock(draft, signal = false) {
  const clock = $("#mobility-left");
  if (!clock || !draft) return;
  const recovery = workoutRecovery(draft);
  const input = recovery ? { ...draft, ...recovery.inputs } : draft;
  const item = currentItem(draft);
  const exercise = T.catalog[item.id];
  const field = $("#count-input");
  const elapsed = input.elapsedStart ? mobilitySeconds(input) : mobilitySeconds(input, field?.valueAsNumber);
  const previous = Number(clock.dataset.seconds);
  const left = item.target - elapsed;
  if (left !== previous) {
    clock.dataset.seconds = left;
    const total = $("#stretch-total");
    if(total)total.textContent = formatSetTime(mobilityRemaining(draft,left));
    const bar = $("#stretch-progress");
    if(bar)bar.value = elapsed;
    clock.textContent = formatSetTime(left);
    const phase = $("[data-mobility-phase]");
    const message = mobilityPhase(exercise, item.target, left);
    if (phase.textContent !== message) phase.textContent = message;
  }
  const timer = $('[data-action="set-timer"]');
  timer.disabled = left === 0;
  const timerText = timer.querySelector("span");
  const label = !left ? "タイマー終了" : input.elapsedStart ? "タイマーを一時停止" : elapsed ? "タイマーを再開" : "タイマー開始";
  if (timerText.textContent !== label) timerText.textContent = label;
  $('[data-action="log-set"]').disabled = !elapsed;
  if (!signal || !input.elapsedStart || document.hidden || left === previous) return;
  if (!left) {
    playWorkoutFeedback(true);
    announceWorkout("時間です。記録して進めます。");
  } else if (exercise.switchAtHalf && previous > Math.floor(item.target / 2) && left <= Math.floor(item.target / 2)) {
    playWorkoutFeedback(true);
    announceWorkout("反対側に替えてください。");
  }
}

function setLog(draft) {
  const rows = draft.items.flatMap((entry, group) => (draft.sets[group] ?? []).map((set, index) => ({
    entry, group, set, index, workIndex: workSetCount(draft.sets[group].slice(0, index + 1)),
  }))).sort((a, b) => (a.set.order ?? 0) - (b.set.order ?? 0));
  const priorSets = new Map(), counts = new Map();
  return `<ol class="set-log strength-set-log">${rows.map(({ entry, group, set, index, workIndex }) => {
    const ex = T.catalog[entry.id];
    const label = set.kind === "warmup" ? "ウォームアップ" : `${workIndex}セット目`;
    const key = ex.id + ":" + (ex.load ? set.weight ?? 0 : 0);
    const ordinal = counts.get(key) ?? 0;
    let prior;
    if (T.workingSet(set) && !ex.mobility) {
      if (!priorSets.has(key)) priorSets.set(key, previousWorkoutSets(ex,set.weight ?? 0,draft.id));
      prior = priorSets.get(key)[ordinal];
      counts.set(key,ordinal + 1);
    }
    const compare = (value,old) => {
      const diff = value-old;
      return diff === 0 ? "同じ" : (diff > 0 ? "+" : "−")+number(Math.abs(diff))+unit(ex);
    };
    const delta = !prior ? "" : usesSides(ex) ? "左 "+compare(set.left,prior.left)+"・右 "+compare(set.right,prior.right) :
      ex.unit === "sec" ? compare(set.seconds,prior.seconds) : compare(set.reps,prior.reps);
    return `<li class="strength-set-row" data-set-kind="${set.kind === "warmup" ? "warmup" : "work"}">
      <span class="record-content"><strong>${escape(ex.name)}</strong><small>${label} · ${setValue(ex, set)}</small>
        ${prior ? `<small class="matched-set">前回の同条件 ${ordinal+1}本目　${escape(setSummary(ex,prior))} · ${delta}</small>` : ""}
        ${set.effort ? `<small>${escape(effortNames[set.effort] ?? "")}</small>` : ""}
        ${set.note ? `<small>${escape(set.note)}</small>` : ""}</span>
      ${button("修正", "edit-set", { kind: "ghost", extra: `data-group="${group}" data-index="${index}" aria-label="${escape(ex.name)}の${label}を修正"` })}</li>`;
  }).join("")}</ol>`;
}

function updateSetBest(draft = activeDraft()) {
  const latest = $("#set-previous");
  const best = $("#set-best");
  const delta = $("#set-delta");
  if (!latest || !best || !draft || view !== "session") return;
  const recovery = workoutRecovery(draft);
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  const side = usesSides(ex) ? draft.countSide ?? "left" : null;
  const fieldNumber = id => {
    const input = $(id);
    return input?.validity.valid && Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
  };
  const weight = ex.load ? fieldNumber("#weight-input") : null;
  const effective = { ...draft, ...recovery?.inputs, countSide: side,
    ...(ex.load && weight != null ? { weight } : {}) };
  const target = sessionTarget(effective, item, ex);
  $("#set-target-label").textContent = target !== item.target ? "今回の目安" : "目標";
  $("#set-target").textContent = `${side ? "片側 " : ""}${number(target)}${unit(ex)}`;
  const comparable = !ex.load || weight != null;
  const prior = comparable ? T.performance(ex.id, data.workouts, effective.weight, side) : { latest: null, best: null };
  const valueLabel = value => value == null ? "—" : `${number(value)}${unit(ex)}`;
  latest.textContent = valueLabel(prior.latest);
  best.textContent = valueLabel(prior.best);
  const condition = $("#set-condition");
  const conditionText = [ex.load && weight != null ? `${number(weight)}kg` : "", side ? side === "left" ? "左" : "右" : ""]
    .filter(Boolean).join(" · ");
  condition.hidden = !conditionText;
  condition.textContent = conditionText;
  const actual = side ? fieldNumber(`#${side}-input`) : effective.elapsedStart ? counterValue(effective) : fieldNumber("#count-input");
  $(".strength-counter-value")?.style.setProperty("--strength-character-width", `${String(actual ?? 0).length + 0.7}ch`);
  const commit = $('[data-action="log-set"] > span');
  if (commit && !recovery?.failed && !pendingWorkoutSet) {
    const visible = { ...effective, left: fieldNumber("#left-input"), right: fieldNumber("#right-input"),
      ...(!effective.elapsedStart ? { count: fieldNumber("#count-input") ?? 0 } : {}) };
    commit.textContent = workoutCommitLabel(ex, visible);
  }
  if (!delta) return;
  const diff = actual - (prior.latest ?? 0);
  delta.hidden = effective.setKind === "warmup" || prior.latest == null || !(actual > 0);
  if (!delta.hidden) {
    const bestDiff = prior.best == null ? 0 : actual - prior.best;
    delta.textContent = bestDiff > 0 ? `このセットで最高を＋${bestDiff}${unit(ex)}` :
      diff < 0 ? `前回まであと${-diff}${unit(ex)}` : diff > 0 ? `前回より＋${diff}${unit(ex)}` : "前回と同じ";
  }
}

function validatedSet(ex, value, weight, sides = null, showError = notify) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 9999) {
    showError("1以上の回数または秒数を入力してください。");
    return null;
  }
  if (ex.load && (!Number.isFinite(weight) || weight < 0 || weight > 500 || Math.abs(weight * 10 - Math.round(weight * 10)) > 1e-7)) {
    showError("使用重量は0〜500 kgの範囲で、小数第1位まで入力してください。");
    return null;
  }
  if (sides && ![sides.left, sides.right].every(n => Number.isSafeInteger(n) && n >= 0)) {
    showError("左右それぞれの回数を入力してください。");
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
  const rest = alternatingMode(draft) ? draft.rest : exerciseRest(draft);
  return rest ? now + rest * 1000 : null;
}

async function logSet({ key }) {
  const draft = activeDraft();
  if (!draft || draft.reviewing || pendingWorkoutSet || switchingWorkout || pendingWorkoutSave ||
      key !== setCommitKey(draft) || (draft.restUntil ?? 0) > Date.now() ||
      performance.now() - lastSetCommit < 350) return;
  const previousRecovery = workoutRecovery(draft);
  const effective = previousRecovery ? { ...draft, ...previousRecovery.inputs } : draft;
  const item = currentItem(draft);
  const ex = T.catalog[item.id];
  const sides = usesSides(ex) ? { left: $("#left-input")?.valueAsNumber, right: $("#right-input")?.valueAsNumber } : null;
  const actual = sides ? sides.left + sides.right : effective.elapsedStart ? counterValue(effective) : $("#count-input")?.valueAsNumber;
  const value = isMobilitySession(draft) ? mobilitySeconds(effective, actual) : actual;
  const weight = ex.load ? $("#weight-input")?.valueAsNumber : 0;
  const set = validatedSet(ex, value, weight, sides, strengthSaveMessage);
  if (!set) return;
  set.order = (recentSet(draft)?.set.order ?? 0) + 1;
  set.kind = effective.setKind === "warmup" ? "warmup" : "work";
  saveSetContext(effective, set);
  const sets = [...draft.sets];
  sets[draft.index] = [...currentGroup(draft), set];
  const next = set.kind === "warmup" || draft.single ? draft.index : nextSessionGroup(draft, sets);
  const ended = next < 0;
  const index = ended ? draft.index : next;
  const now = Date.now();
  const restUntil = sessionRestEnd(effective, next, now);
  const attempt = { draftId: draft.id, key, failed: false, inputs: { count: value, ...sides, weight, countEdited: true,
    countSide: effective.countSide, setKind: effective.setKind, setEffort: effective.setEffort, setReserve: effective.setReserve,
    setNote: effective.setNote, elapsedStart: null } };
  pendingWorkoutSet = attempt;
  workoutSetRecovery = attempt;
  const commit = $('[data-action="log-set"]');
  commit?.setAttribute("aria-disabled", "true");
  strengthSaveMessage("");
  try {
    if (await updateDraft({
      ...nextSetInputs, sets, index, setStarted: restUntil ?? now,
      weight: index === draft.index ? weight : draft.items[index].weight || 0,
      reviewing: ended, restUntil,
    })) {
      workoutSetRecovery = null;
      lastSetCommit = performance.now();
      announceWorkout(`${ex.name}、${setValue(ex, set)}を記録しました。`);
      playWorkoutFeedback(false);
    } else if (activeDraft()?.id === attempt.draftId) {
      attempt.failed = true;
      if (view === "session") {
        $(".toast").hidden = true;
        paint();
        $('[data-action="log-set"]')?.focus({ preventScroll: true });
      }
    }
  } finally {
    pendingWorkoutSet = null;
    commit?.removeAttribute("aria-disabled");
  }
}

function strengthSaveMessage(message) {
  const status = $("#strength-save-message");
  if (!status) return;
  status.hidden = !message;
  status.textContent = message;
}

function announceWorkout(message) {
  const announcement = $("#workout-announcement");
  if (!announcement) return;
  announcement.textContent = "";
  setTimeout(() => { announcement.textContent = message; }, 60);
}

function playWorkoutFeedback(restEnded) {
  if (document.hidden) return;
  const sound = restEnded && (data.strengthFeedback?.sound ?? data.cameraSounds === true);
  const vibration = data.strengthFeedback?.vibration === true;
  if (!sound && !vibration) return;
  if (nativeApp?.playStrengthCue) nativeApp.playStrengthCue(sound, vibration);
  else {
    if (sound) nativeApp?.playRestCue?.();
    if (vibration) navigator.vibrate?.(20);
  }
}

function updateWorkoutInput(fields, render = false) {
  const draft = activeDraft();
  if (!draft || pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
  const recovery = workoutRecovery(draft);
  if (recovery) Object.assign(recovery.inputs, fields);
  return updateDraft(fields, render);
}

function latestWorkoutSetReference(ex, excludeId, accepts) {
  let latest = -Infinity;
  let reference = null;
  for (const entry of data.workouts) {
    const at = Date.parse(entry.date);
    if (entry.id === excludeId || !Number.isFinite(at) || at <= latest) continue;
    const sets = entry.items.filter(item => item.id === ex.id).flatMap(item => item.sets.filter(set => T.workingSet(set) &&
      (!usesSides(ex) || Number.isInteger(set.left) && Number.isInteger(set.right))));
    if (sets.some(accepts)) { latest = at; reference = { entry, sets }; }
  }
  return reference;
}

function previousWorkoutSets(ex, weight, excludeId) {
  const matchesLoad = set => !ex.load || (set.weight ?? 0) === weight;
  return latestWorkoutSetReference(ex, excludeId, matchesLoad)?.sets.filter(matchesLoad) ?? [];
}

function priorSetSignature({entry,set,ordinal}) {
  return JSON.stringify([entry.id,ordinal,set.weight,set.reps,set.seconds,set.left,set.right]);
}

function reusablePriorSet(draft, ex) {
  const eligible = set => {
    const sides = usesSides(ex) ? { left: set.left, right: set.right } : null;
    const count = sides ? sides.left + sides.right : ex.unit === "sec" ? set.seconds : set.reps;
    return Boolean(validatedSet(ex, count, set.weight ?? 0, sides, () => {}));
  };
  const weight = draft.weight ?? 0;
  const matches = set => !ex.load || (set.weight ?? 0) === weight;
  const group = currentGroup(draft).filter(T.workingSet);
  const index = group.filter(matches).length;
  const reference = latestWorkoutSetReference(ex,draft.id,set => matches(set) && eligible(set));
  if (!reference && !group.length) {
    const fallback = latestWorkoutSetReference(ex,draft.id,eligible);
    if (!fallback) return null;
    const ordinal = fallback.sets.findIndex(eligible);
    return { entry:fallback.entry, set:fallback.sets[ordinal], ordinal:ordinal+1 };
  }
  const set = reference?.sets.filter(matches)[index];
  return set && eligible(set) ? { entry:reference.entry, set, ordinal:index+1 } : null;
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
  if (!set || draft.elapsedStart || draft.reviewing || pendingWorkoutSet || (draft.restUntil ?? 0) > Date.now()) return;
  return copyWorkoutSetValues(set, draft.weight);
}

async function copyPriorWorkoutSet({ key, signature }) {
  const draft = activeDraft();
  if (!draft || key !== setCommitKey(draft) || draft.setKind === "warmup" || draft.elapsedStart || draft.reviewing ||
      pendingWorkoutSet || pendingWorkoutSave || switchingWorkout || (draft.restUntil ?? 0) > Date.now()) return;
  const ex = T.catalog[currentItem(draft).id];
  const reference = reusablePriorSet(draft, ex);
  if (!reference || signature !== priorSetSignature(reference)) {
    paint();
    return notify("重量が変わりました。前回のセットを再確認してください。");
  }
  if (await copyWorkoutSetValues(reference.set, 0)) announceWorkout(`${setValue(ex, reference.set)}を入力しました。`);
}

function copyWorkoutSetValues(set, defaultWeight) {
  if (pendingWorkoutSave || switchingWorkout) return;
  const values = { count: set.reps ?? set.seconds, left: set.left ?? 0, right: set.right ?? 0, weight: set.weight ?? defaultWeight };
  for (const [field, value] of Object.entries(values)) {
    const input = $(`#${field}-input`);
    if (input) input.value = value;
  }
  const save = updateWorkoutInput({ ...values, countEdited: true });
  if ($("#rep-count")) $("#rep-count").textContent = formatSetTime(values.count);
  updateSetBest();
  return save;
}

function exerciseRest(draft, item = currentItem(draft)) {
  const seconds = draft.exerciseRest?.[item.id];
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 3600 ? seconds : draft.rest;
}

function plateGuide() {
  const draft=activeDraft();
  if(!draft||draft.reviewing||draft.elapsedStart||!T.catalog[currentItem(draft).id].devices?.includes("barbell"))return;
  const key=setCommitKey(draft);
  const sizes=[25,20,15,10,5,2.5,1.25,1,0.5,0.25];
  let saved={};
  try{saved=JSON.parse(localStorage.getItem("replift.plates.v1"))??{};}catch{}
  const bar=Number.isFinite(saved.bar)&&saved.bar>=0&&saved.bar<=100?saved.bar:20;
  const pairs=sizes.map((size,i)=>Number.isInteger(saved.pairs?.[i])?Math.min(12,Math.max(0,saved.pairs[i])):size===20?6:size>1&&size<20?1:0);
  const weight=$("#weight-input")?.valueAsNumber;
  let actual=null;
  openDialog("プレートの組み方",`<p class="form-note">バー込みの総重量から、左右に同じ枚数を付ける組み合わせを計算します。</p>
    <div class="focus-fields">
      <label><span>総重量 kg</span><input id="plate-goal" type="number" inputmode="decimal" min="0" max="500" required step="0.1" value="${Number.isFinite(weight)&&weight>0?weight:bar}"></label>
      <label><span>バー kg</span><input id="plate-bar" type="number" inputmode="decimal" min="0" max="100" required step="0.1" value="${bar}"></label>
    </div>
    <div id="plate-result" class="pace-preview" aria-live="polite"></div>
    <details><summary>使えるプレートを変更（片側の枚数）</summary>
      <div class="plate-options">${sizes.map((size,i)=>`<label>${size} kg<input data-plate-pairs type="number" inputmode="numeric" min="0" max="12" step="1" required value="${pairs[i]}"></label>`).join("")}</div>
    </details><p class="form-note">表示は片側分です。使用できる枚数を確認してください。設定はこの端末に保存します。</p>
    ${button("この重量を入力","confirm",{kind:"primary"})}`, async()=>{
      const live=activeDraft();
      if(!live||key!==setCommitKey(live)||actual==null||pendingWorkoutSet||pendingWorkoutSave)return;
      const current=dialog.querySelector("#plate-bar").valueAsNumber;
      try{localStorage.setItem("replift.plates.v1",JSON.stringify({bar:current,pairs}));}catch{}
      if(await updateWorkoutInput({weight:actual},true))closeDialog();
    });
  const fields=[...dialog.querySelectorAll("[data-plate-pairs]")];
  const refresh=()=>{
    const result=dialog.querySelector("#plate-result");
    const apply=dialog.querySelector('[data-action="confirm"]');
    actual=null;apply.disabled=true;
    if(dialog.querySelector("input:invalid")){result.textContent="重量と枚数を確認してください。";return;}
    const base=dialog.querySelector("#plate-bar").valueAsNumber;
    const goal=dialog.querySelector("#plate-goal").valueAsNumber;
    fields.forEach((field,i)=>pairs[i]=field.valueAsNumber);
    const capacity=Math.round((goal-base)*10);
    if(capacity<0){result.textContent="総重量がバーの重さを下回っています。";return;}
    // Weights are tenths of a kilogram for a pair. Prefer fewer plates.
    const dp=Array(capacity+1).fill(null);
    dp[0]=[];
    for(const [index,size] of sizes.entries()){
      const step=Math.round(size*20);
      for(let n=0;n<pairs[index];n++){
        for(let sum=capacity;sum>=step;sum--){
          const prev=dp[sum-step];
          if(prev&&(!dp[sum]||dp[sum].length>prev.length+1))dp[sum]=[...prev,size];
        }
      }
    }
    let sum=capacity;
    while(sum>0&&!dp[sum])sum--;
    const selected=dp[sum];
    const plates=sizes.map(size=>[size,selected.filter(value=>value===size).length]).filter(([,count])=>count);
    actual=Math.round(base*10+sum)/10;
    result.innerHTML=`<strong>${number(actual)} kg</strong><small>${sum===capacity?"指定した重量":"指定重量以下で最も近い組み合わせ"}</small>
      <p>片側 ${number(sum/20,2)} kg　${selected.length}枚</p>
      ${plates.map(([size,count])=>`<b class="plate-piece">${size} kg × ${count}</b>`).join("")||"バーのみ"}`;
    apply.disabled=false;
    apply.textContent=number(actual)+" kg を入力";
  };
  dialog.querySelectorAll("input").forEach(field=>field.addEventListener("input",refresh));
  refresh();
}

function restPicker() {
  const draft = activeDraft();
  if (!draft || draft.reviewing || alternatingMode(draft) || draft.elapsedStart) return;
  const key = setCommitKey(draft);
  const id = currentItem(draft).id;
  const seconds = exerciseRest(draft);
  openDialog("この種目の休憩", `<p>${escape(T.catalog[id].name)}を記録した後の休憩です。今回の運動にだけ適用します。</p>
    <div class="rest-choices">${[0,30,45,60,90,120,180].map(n => `<button type="button" data-rest-value="${n}" aria-pressed="${n === seconds}">${n ? formatSetTime(n) : "なし"}</button>`).join("")}</div>
    <label class="field"><span>秒数（0〜3600）</span><input id="rest-specific" type="number" inputmode="numeric" required min="0" max="3600" step="1" value="${seconds}"></label>
    <div class="action-row">${button("反映する","confirm",{kind:"primary"})}
    <button type="button" class="button ghost" data-rest-value="${draft.rest}">共通の${draft.rest}秒に戻す</button></div>`,async () => {
      const field = dialog.querySelector("#rest-specific");
      if (!field.reportValidity()) return;
      const live = activeDraft();
      if (!live || setCommitKey(live)!==key || pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
      const exerciseRest = { ...live.exerciseRest };
      if (field.valueAsNumber === live.rest) delete exerciseRest[id];
      else exerciseRest[id] = field.valueAsNumber;
      if (await updateDraft({exerciseRest})) closeDialog();
    });
  const field = dialog.querySelector("#rest-specific");
  const chips = dialog.querySelectorAll("[data-rest-value]");
  const update = () => chips.forEach(chip => chip.setAttribute("aria-pressed",String(field.value === chip.dataset.restValue)));
  chips.forEach(chip => chip.addEventListener("click",()=>{field.value=chip.dataset.restValue;update();}));
  field.addEventListener("input",update);
}

function moveToExercise({ index, key }) {
  const draft = activeDraft();
  const dest = Number(index);
  if (!draft || draft.reviewing || setCommitKey(draft)!==key || draft.elapsedStart || alternatingMode(draft) ||
      pendingWorkoutSet || pendingWorkoutSave || switchingWorkout || (draft.restUntil ?? 0)>Date.now() ||
      !Number.isInteger(dest) || dest===draft.index || !draft.items[dest]) return;
  const item = draft.items[dest];
  const done = draft.sets[dest] ?? [];
  if (workSetCount(done)>=item.sets) return;
  if (workoutRecovery(draft)) return notify("未保存の入力を記録してから移動してください。");
  const go = async () => {
    const live = activeDraft();
    if (!live || setCommitKey(live)!==key || pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
    const weight = done.findLast(T.workingSet)?.weight ?? item.weight ?? 0;
    const skippedGroups = (live.skippedGroups ?? []).filter(group=>group!==dest);
    if (await updateDraft({...nextSetInputs, index:dest, weight, skippedGroups, setStarted:Date.now(),restUntil:null})) {
      closeDialog();
      notify(T.catalog[item.id].name+"に移動しました");
    }
  };
  if (draft.count || draft.left || draft.right || draft.setNote || draft.setReserve!=null || draft.setEffort || draft.setKind==="warmup") {
    return openDialog("入力中のセットがあります",`<p>記録済みのセットは残ります。入力中の値を破棄して${escape(T.catalog[item.id].name)}へ移動しますか？</p>
      ${button("入力に戻る","close",{kind:"primary"})}${button("破棄して移動","confirm",{kind:"ghost"})}`,go);
  }
  return go();
}

function priorMemo(draft,ex) {
  const ref = latestWorkoutSetReference(ex,draft.id,set=>Boolean(set.note?.trim()));
  const note = ref?.sets.findLast(set=>set.note?.trim())?.note;
  if (!note) return "";
  return `<details class="last-memo"><summary>${displayDay(T.activityDay(ref.entry))}のメモ</summary><p>${escape(note)}</p></details>`;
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
  if (!draft || pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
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

let replacingSessionExercise = false;

function canReplaceSessionExercise(draft) {
  return draft && !draft.reviewing && !pendingWorkoutSet && !pendingWorkoutSave && !replacingSessionExercise &&
    !draft.elapsedStart && (draft.restUntil ?? 0) <= Date.now();
}

function replaceExercise() {
  const draft = activeDraft();
  if (!canReplaceSessionExercise(draft)) return;
  const current = currentItem(draft);
  const choices = sessionAlternatives(draft);
  const original = choices.find(ex => ex.id === current.replacementFor);
  const remaining = Math.max(1, current.sets - workSetCount(currentGroup(draft)));
  const setKey = escape(cameraSetKey(draft));
  const choice = (ex, restore = false) => {
    const { target, weight } = sessionReplacementTarget(draft, ex.id);
    const label = restore ? `${ex.name}に戻す` : `${ex.name}に変更`;
    const detailsId = `swap-details-${escape(ex.id)}`;
    return `<li><button type="button" class="button ghost strength-swap-choice" data-action="use-exercise"
      data-id="${escape(ex.id)}" data-key="${setKey}" aria-label="${escape(label)}" aria-describedby="${detailsId}">
      <span class="record-content"><strong>${escape(ex.name)}</strong><small id="${detailsId}">
        ${escape(ex.group)} · ${escape(C.equipmentLabel(ex.id))} · ${usesSides(ex) ? "片側 " : ""}${number(target)}${unit(ex)} × ${remaining}セット${ex.load ? ` · ${number(weight)} kg` : ""}</small></span>
      <span class="strength-swap-label" aria-hidden="true">${restore ? "元に戻す" : "変更"}</span></button></li>`;
  };
  openDialog("種目を変更", `<p class="form-note">${escape(T.catalog[current.id].name)}の残り${remaining}セットを入れ替えます。</p>
    <ul class="strength-replacements">${original ? choice(original, true) : ""}${choices.filter(ex => ex !== original).map(ex => choice(ex)).join("")}</ul>`);
}

function sessionOriginalPrescription(draft, item) {
  if (!item.replacementFor) return { target: item.target, weight: item.weight ?? 0 };
  const planned = C.planWorkoutItems(draft.plannedWork).find(entry => entry.id === item.replacementFor && entry.plannedItemId === item.plannedItemId);
  const source = item.replacementOriginal ?? planned;
  if (!Number.isSafeInteger(source?.target) || source.target < 0 || source.target > 9999 ||
      !Number.isFinite(source?.weight) || source.weight < 0 || source.weight > 500) return null;
  return { target: source.target, weight: source.weight };
}

function sessionReplacementTarget(draft, id) {
  const current = currentItem(draft);
  const original = current.replacementFor === id && sessionOriginalPrescription(draft, current);
  if (original) return original;
  return T.exerciseTarget(id, { ...data.profile, equipment: draft.equipment }, draft.readiness, data.workouts);
}

async function useExercise(id, key) {
  const draft = activeDraft();
  if (!canReplaceSessionExercise(draft) || cameraSetKey(draft) !== key) return;
  const current = currentItem(draft);
  if (!sessionAlternatives(draft).some((ex) => ex.id === id)) return;
  const { target, weight } = sessionReplacementTarget(draft, id);
  const sets = [...draft.sets];
  const items = [...draft.items];
  const completed = currentGroup(draft).length;
  const working = workSetCount(currentGroup(draft));
  const plannedItemId = Object.hasOwn(current, "plannedItemId") ? current.plannedItemId :
    C.planWorkoutItems(draft.plannedWork).find(item => item.id === current.id)?.plannedItemId ?? null;
  const restored = current.replacementFor === id;
  const original = restored ? null : sessionOriginalPrescription(draft, current);
  const next = { id, target, weight, sets: Math.max(1, current.sets - working),
    plannedItemId, ...(restored ? {} : { replacementFor: current.replacementFor ?? current.id }),
    ...(original ? { replacementOriginal: original } : {}) };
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
  replacingSessionExercise = true;
  try {
    if (await updateDraft({ ...nextSetInputs, items, sets, index, skippedGroups, weight, setStarted: Date.now() })) {
      closeDialog();
      announceWorkout(restored ? `${T.catalog[id].name}に戻しました。` : `${T.catalog[id].name}に変更しました。`);
    }
  } finally {
    replacingSessionExercise = false;
  }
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

function sessionHighlights(draft) {
  const working = workoutDraftItems(draft).flatMap(item => item.sets.filter(T.workingSet)
    .map(set => ({ ex: T.catalog[item.id], set }))).filter(row => row.ex && !row.ex.mobility);
  if (!working.length) return "";
  const groups = new Map();
  let volume = 0, reps = 0, seconds = 0;
  for (const {ex,set} of working) {
    const count = usesSides(ex) ? (set.left ?? 0) + (set.right ?? 0) : set.reps ?? 0;
    if (ex.unit === "sec") seconds += set.seconds ?? 0;
    else {
      reps += count;
      if (ex.load) volume += count * (set.weight ?? 0);
    }
    for (const side of usesSides(ex) ? ["left","right"] : [null]) {
      const amount = side ? set[side] : ex.unit === "sec" ? set.seconds : set.reps;
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const weight = ex.load ? set.weight ?? 0 : 0;
      const key = JSON.stringify([ex.id,weight,side]);
      if (!groups.has(key)) groups.set(key,{ex,weight,side,values:[]});
      groups.get(key).values.push(amount);
    }
  }
  const metrics = [[working.length,"本番セット"],[reps,"合計回数"],[seconds,"秒"],[Math.round(volume*10)/10,"総負荷量 kg"]];
  let records = 0;
  const summary = Array.from(groups.values()).map(({ex,weight,side,values}) => {
    const current = Math.max(...values);
    const past = T.performance(ex.id,data.workouts,weight,side);
    const diff = past.best == null ? null : current - past.best;
    if (diff > 0) records++;
    const condition = [ex.load ? number(weight)+" kg" : "",side ? side === "left" ? "左" : "右" : ""].filter(Boolean).join(" · ");
    const label = diff === null ? "初記録" : diff === 0 ? "自己ベストタイ" :
      diff > 0 ? "最高を +" + number(diff) + unit(ex) + " 更新" : "最高まで " + number(-diff) + unit(ex);
    return `<li><div><strong>${escape(ex.name)} ${condition}</strong><span>${values.map(value => number(value)).join(" / ")}${unit(ex)}</span></div>
      <div><span>${past.best == null ? "今回 " + number(current) + unit(ex) : "前の最高 " + number(past.best) + unit(ex)}</span>
      <b class="${diff > 0 ? "new-best" : ""}">${label}</b></div></li>`;
  });
  return `<section class="session-highlights"><h2>${records ? "自己ベスト更新　"+records+"件" : "今回の実績"}</h2>
    <div>${metrics.filter(([n])=>n>0).map(([n,label])=>`<span><strong>${number(n)}</strong>${label}</span>`).join("")}</div>
    <ul>${summary.join("")}</ul><small>本番セットの最高値を、同じ重量・同じ側で比較します。</small></section>`;
}

function reviewView(draft) {
  const count = loggedSets(draft);
  if (isMobilitySession(draft)) return mobilityReviewView(draft, count);
  const progress = workoutProgress(draft);
  const remaining = Math.max(0, progress.total - progress.completed);
  const remainingLabel = progress.label === "今日の本番" ? "今日の予定" : "今回のメニュー";
  return `<div class="strength-console strength-review">
    <div class="work-screen-head strength-top">${button("セットに戻る", "back-session", { kind: "ghost" })}</div>
    ${titleBlock("筋トレを保存", escape(draft.title))}
    <section class="strength-review-section">
      <p class="strength-review-amount"><strong>${count}</strong><span>セットを保存</span></p>
      <p class="form-note">${remainingLabel}は ${remaining ? `残り${remaining}セット` : "本番セットをすべて実施"}。</p>
      ${count ? `${sessionHighlights(draft)}${setLog(draft)}<form data-form="save-workout"><fieldset class="effort"><legend>運動のきつさ</legend><div class="segmented">
        <label><input type="radio" name="effort" value="easy"><span>余裕があった</span></label>
        <label><input type="radio" name="effort" value="normal" checked><span>ちょうどいい</span></label>
        <label><input type="radio" name="effort" value="hard"><span>きつかった</span></label>
      </div></fieldset><p class="strength-review-message" role="status" ${workoutReviewMessage ? "" : "hidden"}>${escape(workoutReviewMessage)}</p>
      <div class="action-row"><button class="button primary" type="submit">${icon("check")}保存する</button>
        ${button("直前のセットを取り消す", "undo-set", { kind: "ghost" })}${button("セットを追加", "add-set", { kind: "ghost", glyph: "add" })}${button("種目を追加", "add-exercise", { kind: "ghost", glyph: "add" })}</div></form>`
      : `<p class="form-note">1セットを記録すると、ここから保存できます。</p>${button("セッションを破棄", "discard-session", { kind: "ghost" })}`}
    </section></div>`;
}

function mobilityReviewView(draft, count) {
  const seconds = draft.sets.flat().reduce((sum,set)=>sum+(set?.seconds ?? 0),0);
  const planned = draft.items.reduce((sum,item)=>sum+item.target*item.sets,0);
  const done = draft.sets.filter(group=>group?.some(set=>set.seconds>0)).length;
  return `<div class="strength-console strength-review">
    <div class="work-screen-head strength-top">${button("計測に戻る", "back-session", { kind: "ghost" })}</div>
    ${titleBlock("ストレッチを保存", escape(draft.title))}
    <section class="strength-review-section">
      ${count ? `<div class="session-highlights">
        <h2>${done} / ${draft.items.length}種目を記録</h2>
        <div><span><strong>${formatSetTime(seconds)}</strong>実施時間</span>
        <span><strong>${formatSetTime(planned)}</strong>予定時間</span></div>
        <small>休憩を除く、記録した運動時間の合計です。</small>
      </div>${setLog(draft)}<form data-form="save-workout">
        <p class="strength-review-message" role="status" ${workoutReviewMessage ? "" : "hidden"}>${escape(workoutReviewMessage)}</p>
        <div class="action-row"><button class="button primary" type="submit">${icon("check")}保存する</button>
          ${button("直前の計測を取り消す", "undo-set", { kind: "ghost" })}</div></form>` :
        `<p class="form-note">秒数を記録すると、ここから保存できます。</p>${button("セッションを破棄", "discard-session", { kind: "ghost" })}`}
    </section></div>`;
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

function workoutDraftItems(draft) {
  return draft.items.flatMap((item, index) => {
    const sets = draft.sets[index] ?? [];
    if (!sets.length) return [];
    const working = sets.filter(T.workingSet);
    const [first] = working;
    const singleWeight = working.length && working.every(set => (set.weight ?? 0) === (first.weight ?? 0));
    return [{ id: item.id, sets, ...(Object.hasOwn(item, "plannedItemId") ? { plannedItemId: item.plannedItemId } :
      draft.plannedWork?.some(planned => planned.id === item.id) ? {} : { plannedItemId: null }), planned: {
        sets: item.plannedSets ?? item.sets, target: item.target,
        weight: singleWeight ? (first.weight ?? 0) : (item.weight ?? 0),
      } }];
  });
}

async function persistWorkout(draft, effort) {
  if (!draft || pendingWorkoutSave || pendingWorkoutSet || activeDraft()?.id !== draft.id ||
      !loggedSets(draft) || data.workouts.some(entry => entry.id === draft.id)) return false;
  pendingWorkoutSave = true;
  try {
    const entry = {
      id: draft.id, date: new Date(draft.started).toISOString(), activityDay: draft.activityDay, title: draft.title,
      duration: Math.max(1, Math.floor(((draft.activeMilliseconds ?? 0) + activeMilliseconds) / 1000)),
      readiness: draft.readiness, effort,
      ...C.reference(draft),
      ...(draft.plannedWork?.length ? { plannedWork: draft.plannedWork } : {}),
      rest: draft.rest, mode: draft.mode ?? "straight", ...(draft.placeId ? { placeId: draft.placeId } : {}),
      items: workoutDraftItems(draft),
    };
    const mobility = isMobilitySession(entry);
    const comparison = mobility ? [] : T.compareWorkout(entry, data.workouts, { ...data.profile, equipment: draft.equipment });
    const withEntry = addSharedDay({ ...data, workouts: [...data.workouts, entry], draft: null,
      nextStrengthTarget: nextStrengthTargetAfterWorkout(entry) }, entry.activityDay);
    const next = mobility ? withEntry : adaptedData(withEntry);
    const changes = next.adjustments !== data.adjustments ? next.adjustments?.changes ?? [] : [];
    if (!await saveData(next)) return false;
    flushSharedDays();
    activeMilliseconds = 0;
    workoutSetRecovery = null;
    const recordedSets = entry.items.flatMap(item => item.sets);
    const work = recordedSets.filter(T.workingSet).length;
    const warmup = recordedSets.length - work;
    return { kind: "workout", id: entry.id, title: entry.title,
      subtitle: mobility ? `${entry.items.length}種目 · ${compactSeconds(recordedSets.reduce((total, set) => total + (set.seconds ?? 0), 0))}` :
        `${entry.items.length}種目 · 本番${work}セット${warmup ? `・ウォームアップ${warmup}セット` : ""}`,
      comparison, changes };
  } finally {
    pendingWorkoutSave = false;
  }
}

async function saveWorkout(form) {
  const draft = activeDraft();
  if (!draft || !loggedSets(draft) || pendingWorkoutSave || switchingWorkout) return;
  const choice = new FormData(form).get("effort");
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  workoutReviewMessage = "";
  const saved = await persistWorkout(draft, Object.hasOwn(effortNames, choice) ? choice : "normal");
  if (!saved) {
    if (activeDraft()?.id === draft.id && view === "session") {
      workoutReviewMessage = "保存できませんでした。記録済みのセットは残っています。";
      $(".toast").hidden = true;
      paint();
      const retry = $('[data-form="save-workout"] button[type="submit"]');
      const radio = [...document.querySelectorAll('[data-form="save-workout"] [name="effort"]')].find(input => input.value === choice);
      if (radio) radio.checked = true;
      retry?.focus({ preventScroll: true });
    } else if (button) button.disabled = false;
    return;
  }
  result = saved;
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
  const { last, presets } = runningPrefs();
  return `<div class="run-saved-options">
    ${last ? button("前回と同じ練習を開始", "start-last-run", { kind: "secondary", glyph: "play" }) : ""}
    ${presets.length ? `<section class="app-line-panel run-presets"><h2>保存した練習</h2>
      ${presets.map(plan => `<div class="run-preset"><span><strong>${escape(plan.name)}</strong><small>${escape(runPlanSummary(plan))}</small></span>
        ${button("選択", "select-run-preset", { kind: "ghost", extra: `data-id="${escape(plan.id)}" aria-label="${escape(plan.name)}を選択"` })}
        ${button("削除", "remove-run-preset", { kind: "ghost", extra: `data-id="${escape(plan.id)}" aria-label="${escape(plan.name)}を削除"` })}</div>`).join("")}</section>` : ""}
    ${runCueControls()}
  </div>`;
}

function runCueControls({ open = false } = {}) {
  const { sound, vibration, paceCue, paceCueSound, paceCueVibration } = runningPrefs();
  return `<details class="run-preferences" ${open ? "open" : ""}><summary>${open ? "走歩の合図" : "ロック中の合図"}</summary>
      <label><input type="checkbox" data-run-pref="sound" ${sound ? "checked" : ""}> 走る・歩く・終了を音で知らせる</label>
      <label><input type="checkbox" data-run-pref="vibration" ${vibration ? "checked" : ""}> 走る・歩く・終了を振動で知らせる</label>
    </details>
    <details class="run-preferences" ${open || paceCue !== "off" ? "open" : ""}><summary>ペース案内</summary>
      <label class="field"><span>知らせるタイミング</span><select data-run-pref="paceCue">${Object.entries({ off: "オフ", "500m": "500mごと", "1km": "1kmごと", target: "目標ペースとの差が続いたとき" }).map(([value, label]) => `<option value="${value}" ${paceCue === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label><input type="checkbox" data-run-pref="paceCueSound" ${paceCueSound ? "checked" : ""}> 音声で知らせる</label>
      <label><input type="checkbox" data-run-pref="paceCueVibration" ${paceCueVibration ? "checked" : ""}> 振動で知らせる</label>
      ${paceCue === "target" && !selectedRunPace ? '<p class="form-note">ランの目標でペースを設定すると案内が始まります。</p>' : ""}
    </details>`;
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
      <div class="run-step-order">
        ${button("上へ", "run-move-step", { kind: "ghost", extra: `data-index="${index}" data-direction="-1" aria-label="区間 ${index + 1}を上へ" ${index === 0 ? "disabled" : ""}` })}
        ${button("下へ", "run-move-step", { kind: "ghost", extra: `data-index="${index}" data-direction="1" aria-label="区間 ${index + 1}を下へ" ${index === customIntervals.steps.length - 1 ? "disabled" : ""}` })}
      </div>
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
    <div class="rest-choices" aria-label="距離の候補">${[1,3,5,10,21.098,42.195].map(km=>`<button type="button" data-km-choice="${km}">${km===21.098?"ハーフ":km===42.195?"フル":km+" km"}</button>`).join("")}</div>
    <p class="form-note">距離と時間を入れると必要なペースを計算します。距離とペースならゴール時間、時間とペースなら距離が分かります。</p>
    <div class="pace-preview" role="status" data-pace-preview></div>
    <p class="field-error" data-error role="alert" hidden></p>
    <div class="dialog-actions"><button type="submit" class="button primary">目標を設定する</button></div>
  </form>`);
  const form=dialog.querySelector('form[data-form="run-goals"]');
  const preview=form.querySelector("[data-pace-preview]");
  function update(){
    const {seconds,meters,paceSeconds} = paceInputs(form);
    const pace=R.paceGoal(paceSeconds);
    const distance=R.distanceGoal(meters);
    const duration=R.timeGoal(seconds);
    form.elements.pace.disabled=Boolean(distance && duration);
    form.elements.pace.placeholder=distance && duration ? "自動計算" : "例 6:30";
    if (distance && duration && form.elements.pace.value) form.elements.pace.value="";
    let title="",detail="",finish=0;
    if(distance && duration) {
      title=pace ? R.formatPace(pace)+" /km" : "ペースが設定範囲外です";
      detail=pace ? "距離をゴールにして、目標ペースを秒単位で設定します。" : "1 kmあたり1〜60分になるよう調整してください。";
      finish=duration;
    } else if(distance && pace) {
      finish=Math.round(distance*pace/1000);
      title="ゴール目安　"+R.formatTime(finish);
    } else if(duration && pace) {
      title="距離の目安　"+number(duration/pace,3)+" km";
      finish=duration;
    }
    const km=distance ? distance/1000 : duration && pace ? duration/pace : 0;
    const marks=km>0 && pace ? [...new Set([0.25,0.5,0.75,1].map(ratio=>Math.round(ratio*km*1000)).filter(n=>n>0))] : [];
    preview.innerHTML=title ? `<strong>${title}</strong><small>${detail}</small>
      ${marks.length ? `<ol>${marks.map(m=>`<li><span>${number(m/1000,3)} km</span><b>${R.formatTime(Math.round(finish*m/(1000*km)))}</b></li>`).join("")}</ol>`:""}` : "";
    form.querySelectorAll("[data-km-choice]").forEach(chip=>chip.setAttribute("aria-pressed",String(Number(chip.dataset.kmChoice)*1000===meters)));
  }
  form.querySelectorAll("[data-km-choice]").forEach(chip=>chip.addEventListener("click",()=>{form.elements.km.value=chip.dataset.kmChoice;update();}));
  form.addEventListener("input",update);
  update();
}

function paceInputs(form) {
  const minutes = Number(form.elements.minutes.value);
  const seconds = minutes*60+Number(form.elements.seconds.value);
  const meters = Math.round(Number(form.elements.km.value)*1000);
  const pace = form.elements.pace.value.trim();
  const components = /^(\d{1,2}):([0-5]\d)$/.exec(pace);
  const paceSeconds = seconds && meters ? Math.round(seconds * 1000 / meters) :
    components ? Number(components[1])*60+Number(components[2]) : null;
  return {seconds,meters,pace,paceSeconds};
}

function saveRunGoals(form) {
  const {seconds,meters,pace,paceSeconds} = paceInputs(form);
  let message = "";
  if (seconds && meters && !R.paceGoal(paceSeconds)) message = "距離と時間から計算したペースが1:00〜60:00/kmの範囲外です。";
  else if (seconds && !R.timeGoal(seconds)) message = "時間は24時間まで設定できます。";
  else if (pace && !R.paceGoal(paceSeconds)) message = "ペースは1:00〜60:00の形式で入力してください。";
  if (message) {
    const error = form.querySelector("[data-error]");
    error.textContent = message;
    error.hidden = false;
    return;
  }
  selectedRunGoal = meters ? null : R.timeGoal(seconds);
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
    <p id="run-interval-now" aria-live="polite"></p>
    <strong id="run-interval-time"><span class="run-interval-prefix">残り </span><span id="run-interval-count"></span></strong>
    <div id="run-interval-next"></div>
    <progress id="run-interval-progress" class="session-progress" aria-label="現在の区間の進捗"></progress>
  </div>`;
}

function runFocusMetric(state) {
  const time = R.timeGoal(state.goalSeconds);
  const distance = R.distanceGoal(state.goalMeters);
  if (time) return { label: "残り時間", value: R.formatTime(Math.max(0, time - state.seconds)), unit: "", showElapsed: true };
  if (distance) {
    const remaining = Math.max(0, distance - state.distanceMeters);
    if (state.source === "manual" || (state.gps !== "active" && state.distanceMeters === 0)) {
      return { label: "残り距離", value: "—", unit: "km", showElapsed: true };
    }
    return remaining > 0 && remaining < 1000
      ? { label: "残り距離", value: String(remaining), unit: "m", showElapsed: true }
      : { label: "残り距離", value: (Math.ceil(remaining / 10) / 100).toFixed(2), unit: "km", showElapsed: true };
  }
  if (state.interval && !state.interval.complete) {
    return { label: `${runIntervalNames[state.interval.type]} · 残り`, value: R.formatTime(state.interval.remainingSeconds),
      unit: "", showElapsed: true, interval: true };
  }
  return { label: "経過時間", value: R.formatTime(state.seconds), unit: "", showElapsed: false };
}

function runGpsAlternatives() {
  return `<section class="run-gps-options" id="run-gps-options" aria-label="位置情報を待つときの選択" hidden>
    <p id="run-gps-options-note" class="form-note"></p>
    <div class="run-gps-choices">
      ${button("受信を待つ", "wait-for-run-gps", { kind: "ghost", extra: 'id="run-gps-wait" aria-pressed="false"' })}
      ${button("屋内計測に切り替える", "switch-run-to-indoor", { kind: "ghost", extra: 'id="run-gps-indoor"' })}
      ${button("ここまでを手入力で保存", "finish-run", { kind: "ghost", extra: 'id="run-gps-manual"' })}
    </div>
  </section>`;
}

function runView() {
  const phase = runState.phase;
  if (phase === "idle") {
    return `${titleBlock("ラン", "", button("手入力で記録", "manual-run", { glyph: "edit" }))}
    ${exerciseTabs("run")}
    <div class="run-setup">
      <section class="run-setup-main" aria-label="ランの準備">
      <p class="run-prep-label">計測方法</p>
      <div class="segmented run-modes" role="group" aria-label="計測モード">
        ${Object.entries(runModeLabels).map(([mode, label]) => button(label, "run-mode", { kind: "ghost",
          extra: `data-mode="${mode}" aria-pressed="${selectedRunMode === mode}"` })).join("")}
      </div>
      <p class="run-status">${selectedRunMode === "outdoor" ? (tracker.isNativeGps
        ? "GPSで距離を、画面を閉じている間も計測します。" : "距離を測る間は画面を開いてください。")
        : selectedRunMode === "treadmill" ? "時間を計測。距離は終了後に入力できます。" : "終了したランの時間と距離を記録します。"}</p>
      ${selectedRunGoal || selectedRunDistance || runPractice !== "free" ? `<p class="run-prep-goal">${escape(runPlanSummary(selectedRunOptions(false) ?? {}))}</p>` : ""}
      <div class="run-setup-start">${button(selectedRunMode === "manual" ? "記録を入力する" : "計測を始める", "start-run", { kind: "primary", glyph: "play" })}</div>
      ${selectedRunMode === "outdoor" && nativeApp?.getFinishedRunRoute ? `<label class="check-line">
        <input type="checkbox" id="save-run-route" ${saveRunRoute ? "checked" : ""}>今回の経路を端末に保存する</label>` : ""}
      </section>
      ${selectedRunMode === "manual" ? `<details class="run-manual-options"><summary>目標・練習メニュー</summary>${runOptions()}</details>` : runOptions()}
      ${selectedRunGoal || selectedRunDistance || runPractice !== "free" ? button(selectedRunMode === "manual" ? "この内容で入力" : "この内容で計測開始", "start-run", { kind: "primary", glyph: "play" }) : ""}
      ${runSavedOptions()}
    </div>`;
  }
  const moving = phase === "running" || phase === "paused";
  const goal = R.timeGoal(runState.goalSeconds);
  const meters = R.distanceGoal(runState.goalMeters);
  const targetPace = R.paceGoal(runState.goalPaceSeconds);
  const statusGoal = goal ? `時間目標 ${runTimeGoalLabel(goal)}` : meters ? `距離目標 ${meters / 1000} km` : "";
  const metric = runFocusMetric(runState);
  return `<section class="active-run-screen" data-phase="${phase}">
    <header class="active-run-head">
      <div><h1>${escape(runState.practice || "ラン")}</h1><p class="run-status" role="status" id="run-status"></p></div>
      ${phase === "running" ? button("終了・保存", "finish-run", { kind: "ghost", glyph: "check" }) : ""}
    </header>
    <div class="run-live-time"><span id="run-focus-label">${metric.label}</span><div class="run-metric-number"><strong id="run-focus-value">${metric.value}</strong><small id="run-focus-unit" ${metric.unit ? "" : "hidden"}>${metric.unit}</small></div></div>
    ${runState.interval ? runIntervalPanel() : ""}
    <p id="run-prediction" class="run-prediction" hidden></p>
    <section id="lap-tracker" hidden>
      <strong id="lap-running"></strong>
      <details><summary>区間ごとの記録</summary><ol id="lap-stack"></ol></details>
    </section>
    <div class="run-live-values">
      <div ${metric.showElapsed ? "" : "hidden"}><span>経過時間</span><strong id="run-time">00:00</strong></div>
      <div><span>距離</span><strong id="run-distance">0.00</strong><small> km</small></div>
      <div><span>平均ペース</span><strong id="run-pace">—</strong><small> /km</small></div>
      <p class="form-note" id="run-distance-reception" hidden></p>
    </div>
    ${moving && runState.mode === "outdoor" ? runGpsAlternatives() : ""}
    <div class="run-live-progress" ${goal || meters || targetPace || runState.manualLaps?.length || runState.splitPaceSeconds ? "" : "data-run-progress-empty"}>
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
      ${phase === "paused" ? button("終了・保存", "finish-run", { glyph: "check" }) : ""}
      ${phase === "finished" ? button("この計測を破棄", "discard-run", { kind: "ghost" }) : ""}
    </div>
  </section>`;
}

function updateRun() {
  if (!$("#run-time")) return;
  const metric = runFocusMetric(runState);
  const metricUnit = $("#run-focus-unit");
  const write = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  write($("#run-focus-label"), metric.label);
  write($("#run-focus-value"), metric.value);
  write(metricUnit, metric.unit);
  metricUnit.hidden = !metric.unit;
  $("#run-time").parentElement.hidden = !metric.showElapsed;
  write($("#run-time"), R.formatTime(runState.seconds));
  const lostGps = runState.source === "gps" && runState.phase === "running" && runState.gps !== "active";
  const projection = $("#run-prediction");
  if (projection) {
    const measured = runState.distanceMeters;
    const target = runState.goalMeters;
    const time = runState.seconds;
    const pace = runState.goalPaceSeconds;
    const valid = !lostGps && runState.source !== "manual" && measured >= 100 && time > 0;
    let text = "";
    if (valid && target && measured < target) {
      text = "ゴール予想 " + R.formatTime(Math.round(time*target/measured));
      if (pace) {
        const difference = Math.round(time - measured*pace/1000);
        text += difference ? "　目標より " + R.formatTime(Math.abs(difference)) + (difference > 0 ? " 遅れ" : " 先行") : "　目標どおり";
      }
    } else if (valid && runState.goalSeconds > time) {
      text = "終了時の予想 " + number(measured*runState.goalSeconds/time/1000,2) + " km";
    }
    projection.hidden = !text;
    write(projection,text);
  }
  write($("#run-distance"), (lostGps || runState.source === "manual") && !runState.distanceMeters ? "—" : runState.distanceKm.toFixed(2));
  write($("#run-pace"), runState.paceSeconds ? R.formatPace(runState.paceSeconds) : "—");
  const reception = $("#run-distance-reception");
  reception.hidden = !lostGps && (runState.mode !== "treadmill" || runState.phase === "finished");
  write(reception, lostGps ? runState.distanceMeters > 0 ? "GPSの受信が止まっています。距離は最後の地点まで。" : "GPSを受信すると距離とペースが出ます。"
    : "距離は終了後に入力できます。");
  const goal = R.timeGoal(runState.goalSeconds);
  const meters = R.distanceGoal(runState.goalMeters);
  const goalStatus = $("#run-goal-status");
  if (goalStatus && (goal || meters)) {
    const current = goal ? runState.seconds : runState.distanceMeters;
    const remaining = Math.max(0, (goal ?? meters) - current);
    const message = meters && runState.source === "manual" && runState.phase !== "starting" ? "保存時に距離を入力"
      : meters && metric.value === "—" ? "GPSを受信後に表示" : !remaining ? "目標達成" : goal ? `あと ${R.formatTime(remaining)}`
      : remaining < 1000 ? `あと ${remaining} m` : `あと ${(Math.ceil(remaining / 10) / 100).toFixed(2)} km`;
    if (goalStatus.textContent !== message) goalStatus.textContent = message;
    const progress = $("#run-goal-progress");
    progress.value = Math.min(goal ?? meters, current);
    progress.dataset.complete = String(remaining === 0);
  }
  const interval = runState.interval;
  if (interval && $("#run-interval")) {
    const current = interval.complete ? "区間練習完了"
      : `${metric.interval ? "" : `${runIntervalNames[interval.type]} · `}${interval.index} / ${interval.total} 区間`;
    const steps = runState.intervalPlan?.steps ?? [];
    const step = interval.complete || !steps.length ? null : steps[(interval.index - 1) % steps.length];
    const nextStep = interval.nextType && steps.length ? steps[interval.index % steps.length] : null;
    const next = interval.complete ? "ここから自由に走れます" : nextStep
      ? `次は${runIntervalNames[nextStep.type]} ${nextStep.seconds}秒` : "次は自由走";
    write($("#run-interval-now"), current);
    $("#run-interval-time").hidden = interval.complete || metric.interval;
    write($("#run-interval-count"), R.formatTime(interval.remainingSeconds));
    write($("#run-interval-next"), next);
    const intervalProgress = $("#run-interval-progress");
    intervalProgress.max = step?.seconds ?? 1;
    intervalProgress.value = step ? Math.max(0, step.seconds - interval.remainingSeconds) : 1;
    intervalProgress.dataset.complete = String(interval.complete);
  }
  const split = $("#run-split");
  split.hidden = !runState.splitPaceSeconds;
  if (!split.hidden) split.querySelector("strong").textContent = R.formatPace(runState.splitPaceSeconds);
  const manualLap = $("#run-manual-lap");
  const laps = runState.manualLaps ?? [];
  const panel = $("#lap-tracker");
  if (panel) {
    panel.hidden = !laps.length;
    if (laps.length) {
      const [start, distance] = laps.at(-1);
      const elapsed = Math.max(0,runState.seconds-start);
      const meters = Math.max(0,runState.distanceMeters-distance);
      const live = runState.phase !== "finished";
      write($("#lap-running"), (live ? "計測中 " + (laps.length+1) + "本目　" : "最終区間　") + R.formatTime(elapsed) +
        (meters && !lostGps ? "　"+number(meters)+" m" : ""));
      const fingerprint = JSON.stringify(laps);
      if (panel.dataset.laps !== fingerprint) {
        panel.dataset.laps = fingerprint;
        $("#lap-stack").innerHTML = laps.map(([at,total],i) => {
          const seconds = at-(laps[i-1]?.[0] ?? 0);
          const length = total-(laps[i-1]?.[1] ?? 0);
          return `<li><span>${i+1}本目</span><strong>${R.formatTime(seconds)}</strong>
            <span>${length>0 ? number(length)+" m" : "—"}</span>
            <span>${length>=50 && seconds>0 ? R.formatPace(1000*seconds/length)+"/km" : "—"}</span></li>`;
        }).reverse().join("");
      }
    }
  }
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
  if (runState.gps === "active" && runState.phase === "running" && gpsReturnNoticeUntil > runState.seconds) status = "GPSが戻りました。距離を計測しています。";
  if (waitingForGps && runState.gps === "searching") status = "GPSの受信待ち · 時間は計測中";
  write($("#run-status"), status);
  const options = $("#run-gps-options");
  if (options) {
    const searching = runState.phase === "running" && ["searching", "weak"].includes(runState.gps);
    const canWait = searching && runState.gps === "searching";
    const needsChoice = searching || ["unavailable", "denied", "error"].includes(runState.gps);
    const canSwitch = needsChoice && !runState.distanceMeters;
    options.hidden = !needsChoice;
    $("#run-gps-wait").hidden = !canWait;
    $("#run-gps-wait").setAttribute("aria-pressed", String(waitingForGps));
    $("#run-gps-indoor").hidden = !canSwitch;
    write($("#run-gps-options-note"), canSwitch ? "屋内に切り替えても、ここまでの時間は残ります。" : "計測できた距離と時間を保存できます。");
  }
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

function historyPeriod(days) {
  if (!days) return { from: "", to: "" };
  const start = new Date();
  const to = localDay(start);
  start.setDate(start.getDate() - days + 1);
  return { from: localDay(start), to };
}

function historyRanges() {
  const ranges = [[7, "直近7日"], [30, "30日"], [90, "90日"], [0, "全期間"]];
  return `<div class="history-range" role="group" aria-label="集計期間">${ranges.map(([days, label]) => {
    const range = historyPeriod(days);
    const active = range.from === (historyDetails.from || "") && range.to === (historyDetails.to || "");
    return button(label, "history-range", { kind: "ghost", extra: `data-days="${days}" aria-pressed="${active}"` });
  }).join("")}</div>`;
}

function historyTotals(entries) {
  const days = new Set(entries.map(entry => T.activityDay(entry)).filter(Boolean));
  let seconds=0,sets=0,distance=0,warmups=0,mobility=0,reps=0,volume=0,runSeconds=0;
  for (const entry of entries) {
    seconds += entry.duration || 0;
    if(entry.type==="run"){
      if(entry.distance>0){distance+=entry.distance;runSeconds+=entry.duration||0;}
      continue;
    }
    for(const item of entry.items){
      const ex=T.catalog[item.id];
      for(const set of item.sets){
        if(set.kind==="warmup"){warmups++;continue;}
        if(ex?.mobility){mobility+=set.seconds??0;continue;}
        if(!T.workingSet(set))continue;
        sets++;
        const count=ex?.unilateral && set.left!=null && set.right!=null ? set.left+set.right : set.reps??0;
        reps+=count;
        if(ex?.load)volume+=count*(set.weight??0);
      }
    }
  }
  const values = [["運動日", days.size + "日"], ["合計時間", R.formatTime(seconds)]];
  if(sets)values.push(["本番セット", number(sets)]);
  if(warmups)values.push(["準備セット",number(warmups)]);
  if(reps)values.push(["合計回数",number(reps)+"回"]);
  if(volume)values.push(["総負荷量",number(volume)+" kg"]);
  if(mobility)values.push(["ストレッチ実施",R.formatTime(mobility)]);
  if(distance>0)values.push(["走行距離",number(distance,3)+" km"]);
  if(distance>0 && runSeconds>0)values.push(["平均ペース",R.formatTime(Math.round(runSeconds/distance))+" /km"]);
  return `<section class="history-totals" aria-live="polite"><h3>該当する記録 ${entries.length}件の合計</h3>
    <dl>${values.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl></section>`;
}

function entryList() {
  const entries = [
    ...(historyFilter !== "runs" ? data.workouts.filter(item => historyFilter === "all" ||
      (historyFilter === "stretch" ? isMobilitySession(item) : !isMobilitySession(item))).map((item) => ({ ...item, type: "workout" })) : []),
    ...(["all", "runs"].includes(historyFilter) ? data.runs.map((item) => ({ ...item, type: "run" })) : []),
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
  if (!entries.length) return recordRows(entries);
  const byDay = new Map();
  for (const entry of entries) {
    const day = T.activityDay(entry) || "";
    const list = byDay.get(day) ?? [];
    list.push(entry);
    byDay.set(day, list);
  }
  return historyTotals(entries) + [...byDay].map(([day, records]) => `<section class="record-date-section">
    <h3 class="record-date-heading">${day ? displayDay(day) : "日付不明"}</h3>
    <div class="record-date-group">${recordRows(records)}</div></section>`).join("");
}

function historyFilters() {
  const fields = historyDetails;
  return `<details class="history-filters" ${[fields.exercise, fields.device, fields.place].some(Boolean) ? "open" : ""}><summary>種目・器具・場所・期間で絞る${fields.from || fields.to ? `<small>${escape(fields.from || "開始日なし")} 〜 ${escape(fields.to || "終了日なし")}</small>` : ""}</summary>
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
      ${historyTab === "activity" ? historyRanges() + historyFilters() : ""}
      ${historyTab === "activity" ? `<div class="filter-row" role="group" aria-label="運動の種類">${[["all", "すべて"], ["workouts", "筋トレ"], ["runs", "ラン"], ["stretch", "ストレッチ"]].map(([value, label]) => `<button class="chip ${historyFilter === value ? "active" : ""}" data-action="history-filter" data-value="${value}" aria-pressed="${historyFilter === value}">${label}</button>`).join("")}</div><div>${entryList()}</div>` : `<div>${exercisesBests(records.exercises)}</div>`}
    </section>
    <div class="stack">${weeklyCard()}<section class="card">${section("ランの自己ベスト")}${runBests(records.run)}</section></div>
  </div>`;
  return `${titleBlock("進捗", "")}${historyTab === "weekly" ? goalProgressSummary() : ""}${data.recordUndo ? `<div class="action-row">${button("直前の記録変更を取り消す", "record-undo", { kind: "ghost" })}</div>` : ""}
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
  const counts = {active:0, strength:0, run:0, stretch:0, distance:0, sets:0};
  const monthCells = recordsModel.monthCalendar(index, month).map((cell) => {
    if (!cell) return '<span aria-hidden="true"></span>';
    const day = Number(cell.day.slice(-2));
    const sessions=(cell.entries??[]).filter(entry=>entry.type==="workout");
    const strength=sessions.filter(entry=>!isMobilitySession(entry));
    const stretch=sessions.length-strength.length;
    if(cell.entries?.length)counts.active++;
    if(strength.length)counts.strength++;
    if(stretch)counts.stretch++;
    if(cell.runs)counts.run++;
    counts.distance+=cell.distance??0;
    for(const session of strength)for(const item of session.items)if(!T.catalog[item.id]?.mobility)counts.sets+=item.sets.filter(T.workingSet).length;
    const icons = `<span class="records-day-icons" aria-hidden="true">${strength.length ? '<i></i>' : ""}${cell.runs ? '<i class="run"></i>' : ""}${stretch ? '<i class="stretch"></i>' : ""}</span>`;
    const isToday = cell.day === today ? ' aria-current="date"' : "";
    if (!cell.entries?.length) return `<span class="records-day records-day-empty${isToday ? " today" : ""}"${isToday}>${day}</span>`;
    const label = [dayDisplay(cell.day), strength.length ? `筋トレ${strength.length}件` : "", stretch ? `ストレッチ${stretch}件` : "", cell.runs ? `ラン${cell.runs}件` : ""].filter(Boolean).join("、");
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
      <div class="records-calendar-key"><span><i aria-hidden="true"></i>筋トレ ${counts.strength}日</span><span><i class="run" aria-hidden="true"></i>ラン ${counts.run}日</span><span><i class="stretch" aria-hidden="true"></i>ストレッチ ${counts.stretch}日</span></div>
      <div class="month-stats"><span><b>${counts.active}日</b>運動日</span><span><b>${counts.sets}</b>本番セット</span><span><b>${number(counts.distance,2)}</b>走行 km</span></div>
      ${month!==currentMonth?button("今月へ戻る","current-record-month",{kind:"ghost"}):""}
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
  openDialog(dayDisplay(day), historyTotals(entries) + recordRows(entries.sort((left, right) => new Date(right.date) - new Date(left.date))));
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
  const gps = entry.source === "gps" || entry.mode === "outdoor" && proof?.trustedMillis > 0;
  const timing = proof ? `<section class="run-timing"><h3>計測時の内訳</h3><dl class="form-grid">${[
    ["経過時間", elapsed(proof.elapsedMillis)],
    ...(gps ? [
      ["移動時間", proof.trustedMillis ? elapsed(proof.movingMillis) : "不明"],
      ["停止時間", proof.trustedMillis ? elapsed(proof.trustedMillis - proof.movingMillis) : "不明"],
      ["GPSで判断できない時間", elapsed(proof.activeMillis - proof.trustedMillis)],
    ] : [["計測時間", elapsed(proof.activeMillis)]]),
    ["手動一時停止", elapsed(proof.manualPausedMillis)],
  ].map(([label, time]) => `<div><dt>${label}</dt><dd>${time}</dd></div>`).join("")}</dl></section>` : "";
  const manualRows = manual.map(([seconds, meters], index) => {
    const [beforeTime, beforeDistance] = manual[index - 1] ?? [0, 0];
    const distance = Math.max(0, meters - beforeDistance);
    return `<li><span>${index + 1}周目${distance ? ` · ${number(distance / 1000, 3)} km` : ""}</span>
      <strong>${R.formatTime(seconds - beforeTime)}</strong></li>`;
  });
  return timing + paceReport(automatic) +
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
  const [endX, endY] = project(points.at(-1));
  return `<section class="run-route"><h3>経路</h3>
    <svg class="run-route-map" viewBox="0 0 304 168" role="img" aria-label="保存したランの軌跡。破線は計測が途切れた箇所">
      ${paths.slice(1).map((segment, index) => `<polyline class="run-route-gap" points="${paths[index].at(-1)} ${segment[0]}"></polyline>`).join("")}
      ${paths.map(path => `<polyline points="${path.join(" ")}"></polyline>`).join("")}
      <circle cx="${startX}" cy="${startY}" r="6"></circle>
      <rect x="${endX-3}" y="${endY-3}" width="6" height="6" fill="var(--text)"></rect>
    </svg><p class="form-note">○ スタート　■ ゴール　上が北</p>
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

function recordComparisonRows(rows, workout) {
  return workout ? rows : rows.map(item => ({ ...item, previous: item.latest, best: item.previous, running: true }));
}

function resultComparisonValue(item, value) {
  if (item.running && item.unit === "秒") return R.formatTime(value);
  return `${number(value, 3)}${item.unit === "kg" || item.unit === "km" ? " " : ""}${item.unit}`;
}

function resultComparisonSource(item, entry, workout) {
  if (item.previous == null || !entry) return null;
  const earlier = (workout ? data.workouts : data.runs).filter(row => row.id !== entry.id && Date.parse(row.date) <= Date.parse(entry.date))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (workout && item.unit === "kg") return earlier.find(row => T.bests([row], []).exercises[item.id]?.weight === item.previous);
  if (workout) return earlier.find(row => T.performance(item.id, [row], item.weight, item.side).latest === item.previous);
  if (item.fixedDistance) {
    const measured = item.label.startsWith("途中の最速") ? T.runRollingDistanceTimes : T.runDistanceTimes;
    return earlier.find(row => measured(row)[item.fixedDistance] === item.previous);
  }
  return earlier.find(row => (item.unit === "km" ? row.distance : row.duration) === item.previous);
}

function resultHighlight(rows, entry, workout) {
  const measurable = rows.filter(row => Number.isFinite(row.value) && row.value > 0);
  const comparable = measurable.filter(row => Number.isFinite(row.previous));
  const item = (workout ? comparable.find(row => row.unit !== "kg") : comparable.find(row => row.fixedDistance)) ?? comparable[0] ?? measurable[0];
  if (!item) return `<div class="results-highlight"><p class="comparison-context">${workout ? "本番セットの比較は次回から確認できます。" : "今回の記録を保存しました。"}</p></div>`;
  const source = resultComparisonSource(item, entry, workout);
  const comparableNumber = Number.isFinite(item.previous);
  const change = comparableNumber ? Math.round((item.value - item.previous) * 1000) / 1000 : null;
  const changeText = change == null ? "今回を次回の比較に使います" : change === 0 ? "前回と同じ" : item.fixedDistance ?
    `${number(Math.abs(change), 3)}秒${change < 0 ? "短縮" : "長い"}` : `${change > 0 ? "+" : "−"}${number(Math.abs(change), 3)}${item.unit}`;
  const priorBest = Number.isFinite(item.best);
  const remaining = priorBest ? Math.round(Math.abs(item.best - item.value) * 1000) / 1000 : 0;
  const bestText = item.delta > 0 ? "自己ベスト更新" : priorBest ? remaining === 0 ? "自己ベストと同じ" :
    `自己ベストまで ${number(remaining, 3)}${item.unit}` : "";
  const reference = source && `data-type="${workout ? "workout" : "run"}" data-id="${escape(source.id)}"` +
    (workout ? ` data-exercise="${escape(item.id)}" data-weight="${item.weight}" data-side="${item.side ?? ""}" data-value="${item.previous}" data-unit="${item.unit}"` : "");
  return `<section class="results-highlight" aria-label="前回との比較">
    <p class="comparison-context">${escape(item.label)}</p>
    <div class="result-delta-line"><span>${comparableNumber ? `前回 ${resultComparisonValue(item, item.previous)} →` : "今回"}</span>
      <strong class="${item.delta > 0 ? "earned" : ""}">${resultComparisonValue(item, item.value)}</strong>
      <span class="delta-unit ${change != null && (item.fixedDistance ? change < 0 : change > 0) ? "increase" : ""}">${changeText}</span></div>
    ${bestText ? `<p class="comparison-context">${bestText}</p>` : ""}
    ${reference ? button(workout ? "比較したセットを見る" : "比較したランを見る", "record-source", { kind: "ghost", extra: reference }) : ""}
    </section>`;
}

function resultView() {
  if (!result) return historyView();
  const renewed = result.comparison.some((item) => item.delta > 0);
  const workout = result.kind === "workout";
  const entry = resultEntry();
  if (workout && isMobilitySession(entry)) return `${titleBlock("ストレッチを記録しました", `${escape(result.title)} · ${result.subtitle}`)}
    <div class="action-row">${button("この記録を見る", "record", { glyph: "history", extra: `data-type="workout" data-id="${escape(entry.id)}"` })}
      ${linkButton("今日の画面へ", "today")}</div>`;
  const slot = entry && linkedRecordSlot(entry, data);
  const progress = slot ? C.slotProgress(currentProgram(), slot, data.workouts, data.runs) : null;
  const remainingSets = workout ? resultResumeSets(slot, progress) : 0;
  const association = entry && resultPlanSlot(entry, result.kind);
  const comparisons = recordComparisonRows(result.comparison, workout);
  return `${titleBlock(renewed ? "自己ベスト更新！" : "運動を記録しました", `${escape(result.title)} · ${result.subtitle}`)}
    ${resultHighlight(comparisons, entry, workout)}<div class="result-body">
      ${progress ? `<div class="result-plan-progress"><p class="form-note">予定の実施状況　${plannedRecordLabel(progress.status)}${progress.totalSets ? ` · ${progress.completedSets}/${progress.totalSets}セット` : ""}</p>
      ${remainingSets ? button(`残り${remainingSets}セットを再開`, "resume-result-workout", { kind: "primary", glyph: "play" }) : ""}</div>` : ""}
      ${association ? `<div class="action-row">${button("今日の予定にひもづける", "associate-result-plan", { glyph: "calendar" })}</div>` : ""}
      ${entry ? resultNextMarkup(entry, workout) : ""}
      ${comparisons.length ? `<details class="result-block"><summary>${workout ? "全種目の前回・最高・今回" : "距離と時間の比較"}</summary>${workoutComparisonMarkup(comparisons)}</details>` : ""}
      ${!workout ? recordRunGoal(result) + lapMarkup(entry ?? result) + runRouteMarkup(result) : ""}
      ${result.changes?.length ? `<div class="plan-section"><h2>次の予定の変更</h2>${adaptationRows(result.changes)}</div>` : ""}
      <div class="action-row">${entry ? button("この記録を見る", "record", { glyph: "history", extra: `data-type="${workout ? "workout" : "run"}" data-id="${escape(entry.id)}"` }) : linkButton("記録を見る", "history", "history")}${linkButton("今日の画面へ", "today")}</div>
    </div>`;
}

function resultEntry() {
  if (!result) return null;
  return (result.kind === "workout" ? data.workouts : data.runs).find(entry => entry.id === result.id) ?? null;
}

function resultResumeSets(slot, progress) {
  if (!slot || slot.kind === "run" || progress?.status !== "partial" || activeDraft()) return 0;
  const today = T.localDate();
  const current = currentProgram()?.slots.find(item => !item.skipped && item.day === today);
  if (current?.id !== slot.id) return 0;
  return displayedPlan({}, slot).items.reduce((count, item) => count + item.sets, 0);
}

function resumeResultWorkout() {
  const entry = result?.kind === "workout" ? resultEntry() : null;
  const slot = entry && linkedRecordSlot(entry);
  if (!slot) return paint();
  const progress = C.slotProgress(currentProgram(), slot, data.workouts, data.runs);
  if (resultResumeSets(slot, progress)) return startPlan();
  selectedPlanDay = slot.day;
  go("plans");
}

function plannedRecordState(slot, entry) {
  return slot.kind === "run" ? recordsModel.plannedRunState(entry, slot.run) : recordsModel.plannedWorkoutState(entry, slot.items);
}

function plannedRecordLabel(state) {
  return { complete: "実施完了", partial: "一部実施", unknown: "完了状況不明" }[state];
}

function resultOffer(entry, workout) {
  const program = currentProgram();
  const today = T.localDate();
  const slotId = entry.slotId ?? entry.courseSlotId;
  const slot = program?.slots.filter(item => item.id !== slotId && item.day >= today && (item.kind === "run") !== workout &&
    ["today", "planned"].includes(C.slotStatus(program, item, data.workouts, today, planDraftSnapshot(), data.runs)))
    .sort((left, right) => left.day.localeCompare(right.day))[0];
  const plan = slot ? C.programSession(program, slot, {}, data.workouts, new Date(`${slot.day}T12:00:00`)) : null;
  const changes = (result.changes ?? []).filter(change => change.slotId === slot?.id);
  if (!workout) return { run: plan?.run ?? slot?.run ?? entry, slot, reason: changes.find(change => change.reason)?.reason };
  const planned = plan?.items?.[0];
  const previous = result.comparison.find(item => item.nextTarget > 0 && (!planned || item.id === planned.id));
  const exercise = T.catalog[planned?.id ?? previous?.id];
  if (!exercise) return null;
  return { program, slot, plan, exercise, planned, sourceId: entry.id, weight: planned?.weight ?? previous?.weight ?? 0,
    target: planned?.target ?? previous.nextTarget,
    reason: changes.find(change => change.reason)?.reason || previous?.nextReason || "次の予定に合わせた目安です。" };
}

function resultNextMarkup(entry, workout) {
  if (result.offerDismissed) return "";
  const offer = resultOffer(entry, workout);
  if (!offer) return "";
  const { slot, reason } = offer;
  const nextDate = slot ? `${displayDay(slot.day)}　` : "";
  if (!workout) {
    const { run } = offer;
    const description = describeCourseRun(run);
    const intervals = R.intervalPlan(run.intervalPlan);
    const detail = intervals ? intervals.steps.map(step =>
      `${step.type === "walk" ? "歩く" : "走る"} ${compactSeconds(step.seconds)}`).join("・") + ` × ${intervals.rounds}周` :
      description !== "距離・時間を計測" ? description :
      entry.distance > 0 ? `${number(entry.distance, 3)} km` : compactSeconds(entry.duration);
    return `<section class="result-block"><h2>次回の目安</h2><p><strong>${nextDate}${escape(detail)}</strong></p>
      ${reason ? `<p class="form-note">${escape(reason)}</p>` : ""}
      <div class="action-row">${button("この目安でランの準備", "result-run-offer", { kind: "secondary" })}
      ${button("今回は見送る", "dismiss-result-offer", { kind: "ghost" })}</div></section>`;
  }
  const chosen = result.offerSaved?.sourceId === entry.id ? result.offerSaved.target : null;
  return `<section class="result-block"><h2>次回の目安</h2><p><strong>${nextDate}${escape(offer.exercise.name)} · ${offer.weight ? `${number(offer.weight)} kg · ` : ""}${chosen ?? offer.target}${unit(offer.exercise)}</strong></p>
    <p class="form-note">${chosen ? "次の目安に反映しました。" : escape(reason)}</p>
    <div class="action-row">${chosen ? "" : button("この目安を使う", "accept-result-offer", { kind: "secondary" })}
      ${button("値を調整する", "edit-result-offer", { kind: "ghost" })}
      ${slot ? button("この日の予定を見る", "open-planned-day", { kind: "ghost", glyph: "calendar", extra: `data-day="${slot.day}"` }) : ""}
      ${chosen ? "" : button("今回は見送る", "dismiss-result-offer", { kind: "ghost" })}</div></section>`;
}

async function acceptResultOffer(edited) {
  const entry = resultEntry();
  const offer = entry && result.kind === "workout" ? resultOffer(entry, true) : null;
  if (!offer) return;
  const target = edited ?? offer.target;
  if (!Number.isSafeInteger(target) || target < 1 || target > 9999) return;
  const choice = { sourceId: entry.id, exercise: offer.exercise.id, weight: offer.weight, target };
  let next = { ...data, nextStrengthTarget: choice };
  if (offer.slot) {
    const items = (offer.slot.items ?? offer.plan.items).map((item, index) => index === 0 ? { ...item, target } : item);
    const program = C.editDay(offer.program, offer.slot.day, { kind: "strength", items,
      rest: offer.slot.rest ?? offer.plan.rest, locked: true });
    if (!program) return notify("次の予定を変更できませんでした。予定を開いて確認できます。");
    next = { ...data, program };
  }
  if (!await saveData(next)) return;
  result.offerSaved = choice;
  closeDialog();
  paint();
}

function editResultOffer() {
  const entry = resultEntry();
  const offer = entry && result.kind === "workout" ? resultOffer(entry, true) : null;
  if (!offer) return;
  openDialog("次回の目安を調整", `<form data-form="result-offer" class="setup-form">
    <p>${escape(offer.exercise.name)}${offer.weight ? ` · ${number(offer.weight)} kg` : ""}</p>
    <label class="field"><span>${offer.exercise.unit === "sec" ? "秒数" : "回数"}</span><input name="target" type="number" inputmode="numeric"
      min="1" max="9999" required value="${result.offerSaved?.target ?? offer.target}"></label>
    <div class="dialog-actions"><button class="button primary" type="submit">次回に反映</button></div></form>`);
}

function linkedRecordSlot(entry, state = data) {
  return state.program?.slots.find(slot =>
    slot.id === entry.courseSlotId || (entry.programId === state.program.id && slot.id === entry.slotId)) ?? null;
}

function recordPlanCandidates(entry, kind, day = T.activityDay(entry)) {
  const program = currentProgram();
  if (!program || !entry || kind === "workout" && isMobilitySession(entry)) return [];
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

function savedWorkoutReplacement(entry, item) {
  if (typeof item.plannedItemId !== "string" || !Array.isArray(entry.plannedWork)) return "";
  const original = entry.plannedWork.find(planned => planned?.plannedItemId === item.plannedItemId)?.id;
  return original && original !== item.id && Object.hasOwn(T.catalog, original) ? `${escape(T.catalog[original].name)}の代わり` : "";
}

function repeatRecord({ type, id }) {
  const entry = storedActivity(type, id);
  if (!entry) return;
  if (type === "run") {
    closeDialog();
    if (currentRun()) {
      go("run");
      notify("計測中のランを開きました。");
      return;
    }
    startPlannedRun({ ...entry, name: entry.practice || "", courseSlotId: "",
      mode: entry.mode || (entry.source === "gps" ? "outdoor" : "treadmill") });
    return;
  }
  const routine = C.fromWorkout({ ...entry, items: entry.items.map(item => ({
    ...item, sets: item.sets.filter(set => T.workingSet(set)),
  })) }, "replay");
  if (!routine) return notify("再利用できる本セットがありません。");
  const available = new Set(C.availableExercises(currentProgram() ?? coachProfile(),
    { ...resolvedTodayOptions(), includeMobility: true }).map(ex => ex.id));
  const session = C.routineSession(routine);
  const excluded = session.items.filter(item => !available.has(item.id));
  const items = session.items.filter(item => available.has(item.id));
  const plan = withNextStrengthTarget({ ...session, routineId: undefined, items, readiness: todayReadiness() });
  const omitted = excluded.map(item => escape(T.catalog[item.id].name)).join("、");
  openDialog("今日の内容を確認", `<p>${escape(session.title)}</p>
    ${omitted ? `<p class="form-note">今日の器具・部位設定で外した種目　${omitted}</p>` : ""}
    ${items.length ? `<p class="form-note">本セットをもとにした目安です。実績は新しく記録します。</p>
      <div class="exercise-list">${workoutList(plan.items)}</div>` : "<p>今日の設定でできる種目がありません。</p>"}
    <div class="dialog-actions">${items.length ? button("この内容で始める", "confirm", { kind: "primary" }) : ""}
    ${button("記録に戻る", "record", { extra: `data-type="workout" data-id="${escape(id)}"` })}</div>`,
    () => beginSession(plan));
}

function openRecord(type, id, evidence = null) {
  const entries = type === "run" ? data.runs : data.workouts;
  const entry = entries.find((item) => item.id === id);
  if (!entry) return;
  const prior = entries.filter((item) => item.id !== entry.id && new Date(item.date) < new Date(entry.date));
  const time = `<p>${activityLabel(entry)} · ${R.formatTime(entry.duration)}${type === "run" && entry.source === "gps" ? " · GPS" : ""}${entry.edited ? " · 修正済み" : ""}</p>`;
  let highlighted = false;
  const content = type === "run" ? "" : `<div class="set-log">${entry.items.map(item => {
    const { id: exId, sets } = item;
    const ex = T.catalog[exId];
    if (!ex) return "";
    const replacement = savedWorkoutReplacement(entry, item);
    return `<div class="record-row"><div class="record-content"><strong>${escape(ex.name)}</strong>
      ${replacement ? `<small data-record-replacement>${replacement}</small>` : ""}${sets.map(set => {
      const weight = Math.round((Number(set.weight) || 0) * 1000) / 1000;
      const measured = evidence?.unit === "kg" ? weight : T.setValue(set, ex, evidence?.side || undefined);
      const match = !highlighted && evidence?.exercise === exId && T.workingSet(set) &&
        (!ex.load || weight === Number(evidence.weight)) && measured === Number(evidence.value);
      if (match) highlighted = true;
      return `<small${match ? ' id="comparison-source-set" class="record-evidence-set" tabindex="-1"' : ""}>
        ${match ? "比較元 · " : ""}${set.kind === "warmup" ? "ウォームアップ · " : ""}${setValue(ex, set)}${set.note ? ` · ${escape(set.note)}` : ""}</small>`;
    }).join("")}</div></div>`;
  }).join("")}</div>`;
  const plan = linkedRecordSlot(entry);
  const association = recordPlanCandidates(entry, type).find(slot => slot.id !== plan?.id);
  const reference = `data-type="${type}" data-id="${escape(id)}"`;
  openDialog(type === "run" ? escape(entry.practice || "ラン") : escape(entry.title), time + content +
    (type === "run" ? recordRunGoal(entry) + comparisonMarkup(T.compareRun(entry, prior)) + lapMarkup(entry) + runRouteMarkup(entry) : workoutComparisonMarkup(T.compareWorkout(entry, prior))) +
    `${plan ? `<p class="form-note">${displayDay(plan.day)}の予定にひもづけ済み</p>` : ""}
    <div class="action-row">${button(type === "run" ? "この設定でランを準備" : "このメニューでもう一度", "repeat-record", { kind: "primary", glyph: "play", extra: reference })}</div>
    <div class="action-row">${button("記録を修正", "edit-record", { glyph: "edit", extra: reference })}
      ${association ? button("予定にひもづける", "record-link", { kind: "ghost", extra: `${reference} data-slot="${escape(association.id)}"` }) : ""}
      ${button("記録を削除", "record-delete", { kind: "ghost", extra: reference })}
      ${data.recordUndo ? button("直前の記録操作を取り消す", "record-undo", { kind: "ghost" }) : ""}
    </div>`);
  if (highlighted) {
    const set = dialog.querySelector("#comparison-source-set");
    set?.scrollIntoView({ block: "center" });
    set?.focus({ preventScroll: true });
  }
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
      const replacement = savedWorkoutReplacement(entry, item);
      return `<fieldset class="records-edit-item"><legend>${escape(ex.name)}</legend>
        ${replacement ? `<p class="form-note">${replacement}</p>` : ""}${item.sets.map((set, index) =>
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

function recordSharingImpact(origin, next) {
  const before = activityDays(origin);
  const after = activityDays(next);
  const changes = [];
  const dateLabel = day => `<time datetime="${day}">${dayDisplay(day, { year: "numeric", month: "long", day: "numeric" })}</time>`;
  for (const day of [...before].sort()) {
    if (!after.has(day)) changes.push(`${dateLabel(day)}を外す`);
  }
  for (const day of [...after].sort()) {
    if (!before.has(day)) changes.push(`${dateLabel(day)}を追加`);
  }
  const label = sharedLinkState.enabled ? "IGNIDO Wakeへの共有対象日" : "運動の共有対象日";
  return `<li data-record-sharing-impact><strong>${label}</strong><span>${changes.join("、") || "変更なし"}</span></li>`;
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
    <li>次回のメニュー　${trainingChange ? "現在の実績を使って再調整" : "変更なし"}</li>
    ${recordSharingImpact(origin, next)}</ul>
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

const settingsSections = {
  "settings-training": ["運動の条件", "目的・部位・使える器具", "train"],
  "settings-appearance": ["画面と合図", "表示・利き手・音・振動・通知", "settings"],
  "settings-wakeguard": ["IGNIDO Wake連携", "起床・運動の日別共有とドラゴン", "link"],
  "settings-data": ["記録とバックアップ", "端末への書き出し・復元", "download"],
};
const settingToggle = (id, label, checked) =>
  `<label class="settings-sound-option"><input type="checkbox" id="${id}" ${checked ? "checked" : ""}><span>${label}</span></label>`;

function settingsView(page = "settings") {
  if (page === "settings") return `${titleBlock("設定", "")}
    <ul class="settings-directory">${Object.entries(settingsSections).map(([route, [label, description, glyph]]) =>
      `<li><a href="#${route}" aria-label="${label}">${icon(glyph)}<div><strong>${label}</strong><small>${description}</small></div><span aria-hidden="true">›</span></a></li>`).join("")}</ul>`;
  const header = `<a class="settings-back" href="#settings" aria-label="設定の一覧へ戻る">‹ 設定</a>
    ${titleBlock(settingsSections[page][0], "")}`;
  if (page === "settings-training") return `${header}<section class="settings-page" aria-label="トレーニングの条件">${profileForm()}</section>`;
  if (page === "settings-wakeguard") return `${header}${iosPlatform ? iosActivityCard(true) : globalThis.RepLiftLink?.card("settings") ?? ""}`;
  if (page === "settings-data") return `${header}<section class="settings-page">
    ${section("この端末の記録")}
    <dl class="backup-counts"><div><dt>筋トレ・ストレッチ</dt><dd>${data.workouts.length}件</dd></div>
      <div><dt>ラン</dt><dd>${data.runs.length}件</dd></div></dl>
    <p class="form-note">機種変更時は、保存したバックアップを新しい端末で読み込めます。</p>
    <div class="settings-actions">${button("バックアップを保存", "export", { glyph: "download" })}${button("読み込む", "import", { glyph: "refresh" })}${button("記録をCSVで保存", "export-csv", { glyph: "download" })}
      ${data.importUndo ? button("直近の読み込みを取り消す", "undo-backup-import", { kind: "ghost" }) : ""}</div>
    <p id="backup-file-error" class="field-error" role="alert" hidden></p>
    <input type="file" id="import-file" accept=".json,application/json" hidden></section>`;
  return `${header}<div class="settings-page">
    ${experienceSettings()}
    <section class="plan-day">${section("運動中の操作")}
      ${select("workout-handedness", "利き手", { right: "右", left: "左" }, data.handedness)}
      ${settingToggle("keep-awake", "運動中は画面を点灯したままにする", data.keepAwake)}
    </section>
    <section class="plan-day">${section("筋トレの休憩")}
      ${settingToggle("strength-sound", "休憩が終わったら音を鳴らす", data.strengthFeedback.sound)}
      ${settingToggle("strength-vibration", "休憩が終わったら振動で知らせる", data.strengthFeedback.vibration)}
      ${button("休憩の合図を試す", "preview-strength-cue", { kind: "ghost" })}
      ${nativeApp?.updateWorkoutRest ? `${settingToggle("rest-notices", nativeApp.restEndOnly ? "休憩が終わったら通知する" : "ロック画面に休憩を表示する", data.restNotices)}
        ${button("休憩通知の許可を確認", "request-rest-notice", { kind: "ghost" })}` : ""}
    </section>
    ${typeof runCueControls === "function" ? `<section class="plan-day">${section("ランの合図")}${runCueControls({ open: true })}</section>` : ""}
    ${`<section class="plan-day">${section("カメラ")}
      ${settingToggle("camera-sounds", "カメラの計測音を鳴らす", data.cameraSounds)}
      ${settingToggle("camera-vibration", "カメラの区切りを振動で知らせる", data.cameraVibration)}
      ${settingToggle("camera-hands-free", "カメラで手放し記録を使う", data.cameraHandsFree)}
    </section>`}
  </div>`;
}

let confirmAction = null;
let dialogReturnFocus = null;

function openDialog(title, content, confirm = null) {
  if (!dialog.open) dialogReturnFocus = document.activeElement;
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
  if (dialog.open) { closeDialog(); return true; }
  if (view === "plan-day-edit" && typeof handlePlanDayBack === "function") return handlePlanDayBack();
  if (view === "plan-setup" && typeof handleCoachSetupBack === "function") return handleCoachSetupBack();
  return false;
};

function exerciseSnapshot(ex){
  if(ex.mobility)return "";
  const sessions=data.workouts.filter(entry=>T.activityDay(entry)<=T.localDate())
    .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))
    .flatMap(entry=>{
      const sets=entry.items.filter(item=>item.id===ex.id).flatMap(item=>item.sets.filter(T.workingSet));
      return sets.length?[{entry,sets}]:[];
    });
  if(!sessions.length)return "";
  const current=sessions[0];
  const last=current.sets.at(-1);
  const memo=current.sets.findLast(set=>set.note)?.note;
  const weight=last.weight??0;
  const best=usesSides(ex)?null:T.performance(ex.id,data.workouts,weight).best;
  return `<section class="exercise-snapshot"><div><b>前回　${displayDay(T.activityDay(current.entry))}</b><small>${current.sets.length}セット</small></div>
    <p>${current.sets.map(s=>escape(setValue(ex,s))).join(" ／ ")}</p>
    ${best!=null?`<p>${ex.load?number(weight)+"kgでの":""}自己ベスト　<strong>${number(best)}${unit(ex)}</strong></p>`:""}
    ${memo?`<p class="form-note">${escape(memo)}</p>`:""}
    ${button("この種目の推移","history-exercise",{kind:"ghost",extra:`data-id="${escape(ex.id)}" data-weight="${number(weight)}"`})}</section>`;
}

function detail(id) {
  const ex = T.catalog[id];
  if (!ex) return;
  const isCurrent = view === "session" && activeDraft() && currentItem(activeDraft()).id === id;
  openDialog(escape(ex.name), `<p class="form-note">${escape(ex.group)} · ${escape(C.equipmentLabel(ex.id))}</p>
    ${exerciseSnapshot(ex)}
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

function todayMenuOptions(options = null) {
  const profile = currentProgram() ?? coachProfile();
  const settings = C.readCoachProfile({ ...profile, ...resolvedTodayOptions(options ?? {}) }, profile);
  const plan = displayedPlan(options ?? {});
  const candidates = C.availableExercises(settings, resolvedTodayOptions(options ?? {}));
  return { options, settings, plan, candidates };
}

function menuEstimate(items, rest) {
  const sets = items.reduce((sum, item) => sum + item.sets, 0);
  const time = T.estimatedSeconds(items, rest);
  return `${items.length}種目 · ${sets}セット${time > 0 ? ` · 約${compactSeconds(time)}` : ""}`;
}

function todayMenuChoices({ options, plan, candidates }) {
  const replacementFields = plan.items.map((item, index) => {
    const current = T.catalog[item.id];
    const compatible = item.plannedItemId ? candidates.filter(exercise => exercise.unit === current.unit) : candidates;
    const exercises = { [item.id]: escape(current.name), ...Object.fromEntries(compatible.map(exercise => [exercise.id, escape(exercise.name)])) };
    const prescription = `${item.target}${unit(current)} × ${item.sets}${item.weight ? ` · ${number(item.weight)} kg` : ""}`;
    return `<div class="today-menu-choice">${select(`exercise-${index}`, `種目 ${index + 1}`, exercises, item.id)}<small>${prescription}</small></div>`;
  }).join("");
  return replacementFields ? `<fieldset class="choice-field"><legend>今の条件でできるメニュー</legend>
    <p class="today-menu-estimate">${menuEstimate(plan.items, plan.rest)}</p>${replacementFields}</fieldset>` :
    todayAvailableAlternative(resolvedTodayOptions(options ?? {}));
}

let todayMenuDraft = null;
let savingTodayMenu = false;

function todayMenuTime(minutes) {
  return `<fieldset class="choice-field"><legend>今日は何分くらい？</legend>
    <div class="today-time-presets">${[[0, "指定なし"], [10, "10分"], [20, "20分"], [30, "30分"]].map(([value, label]) =>
      button(label, "today-time-preset", { kind: "ghost", extra: `data-minutes="${value}" aria-pressed="${value === (minutes ?? 0)}"` })).join("")}</div>
    <label class="field"><span>分数を入力</span><input name="minutes" type="number" min="1" step="1" inputmode="numeric" value="${escape(minutes ?? "")}"></label>
    <small>メニューを組むための目安です。運動中もセットを追加できます。</small>
  </fieldset>`;
}

function chooseTodayTime(minutes, control) {
  const form = control.form;
  form.elements.minutes.value = Number(minutes) || "";
  updateTodayMenuPreview(form);
}

function todayMenuPage() {
  todayMenuDraft = todayMenuOptions();
  const { settings, plan } = todayMenuDraft;
  return `${titleBlock("今日のメニューを変更", "", linkButton("今日に戻る", "today"))}
    <form data-form="today-menu-save" class="setup-form today-menu-edit card">
    <div class="today-menu-conditions" data-today-conditions>
      ${button("部位・器具・今日の調子", "today-advanced", { kind: "ghost", extra: 'aria-controls="today-advanced" aria-expanded="false"' })}
      <div class="today-advanced" id="today-advanced" hidden>
        ${selectionFields(settings)}
        ${select("readiness", "今日の調子", readinessNames, plan.readiness ?? "normal")}
      </div>
      ${todayMenuTime(settings.minutes)}
    </div>
    <div data-today-preview class="home33-condition-preview">${todayMenuChoices(todayMenuDraft)}</div>
    <p class="field-error" data-field-error="menu" role="alert" hidden></p>
    <div class="dialog-actions today-menu-commit">
      <button class="button primary" type="submit" value="start" ${plan.items.length ? "" : "disabled"}>この内容で始める</button>
      <button class="button secondary" type="submit" value="apply" ${plan.items.length ? "" : "disabled"}>今日のメニューに反映</button>
    </div>
    </form>`;
}

function updateTodayMenuPreview(form) {
  const values = readSetupFields(form);
  const place = selectedPlace();
  const placeDevices = place ? C.placeOptions(place).devices : [];
  const sameDevices = place && placeDevices.length === values.devices.length &&
    values.devices.every(device => placeDevices.includes(device));
  const options = { regions: values.regions, devices: values.devices, regionMode: values.regionMode,
    readiness: values.readiness, minutes: values.minutes, placeId: sameDevices ? place.id : null, menuItems: null };
  const preview = form.querySelector("[data-today-preview]");
  const submit = form.querySelectorAll('[type="submit"]');
  for (const preset of form.querySelectorAll("[data-action=today-time-preset]")) {
    preset.setAttribute("aria-pressed", String(Number(preset.dataset.minutes) === (values.minutes ?? 0)));
  }
  if (!preview) return;
  if (values.regionMode === "only" && !values.regions.length) {
    todayMenuDraft = null;
    for (const control of submit) control.disabled = true;
    preview.textContent = "鍛えたい部位を選ぶと候補が表示されます。";
    return;
  }
  todayMenuDraft = todayMenuOptions(options);
  for (const control of submit) control.disabled = !todayMenuDraft.plan.items.length;
  preview.innerHTML = todayMenuChoices(todayMenuDraft);
}

async function saveTodayMenu(form, start) {
  if (savingTodayMenu || !todayMenuDraft?.plan.items.length) return;
  const { options, plan, candidates } = todayMenuDraft;
  const fields = new FormData(form);
  const ids = plan.items.map((_, index) => fields.get(`exercise-${index}`));
  if (new Set(ids).size !== ids.length) return showFieldError(form, "menu", "同じ種目が複数あります。種目を選び直してください。");
  if (ids.some((id, index) => {
    const item = plan.items[index];
    return id !== item.id && !candidates.some(exercise => exercise.id === id &&
      (!item.plannedItemId || exercise.unit === T.catalog[item.id].unit));
  })) {
    return showFieldError(form, "menu", "今の条件で選べる種目を選んでください。");
  }
  const items = plan.items.map((item, index) => {
    const id = ids[index];
    if (item.id === id) return item;
    const target = T.exerciseTarget(id, { ...data.profile, equipment: plan.equipment }, plan.readiness, data.workouts);
    return { id, sets: item.sets, target: target.target, weight: target.weight ?? 0,
      ...(item.plannedItemId ? { plannedItemId: item.plannedItemId } : {}) };
  });
  savingTodayMenu = true;
  try {
    if (!await saveData({ ...data, today: { ...todayOptions(), ...options, menuItems: items, day: localDay(Date.now()) } })) return;
    if (start) await startPlan();
    else go("today");
  } finally {
    savingTodayMenu = false;
  }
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
  const dayIndex = recordsModel.activityIndex(workouts, runs);
  const dayRows = Array.from({ length: 7 }, (_, index) => C.offset(end, index - 6)).map(day => {
    const row = dayIndex.get(day);
    const plan = slots.find(slot => slot.day === day);
    const state = plan ? C.slotProgress(program, plan, data.workouts, data.runs).status : null;
    const status = state ? plannedRecordLabel(state) ?? (row ? "記録あり" : "予定") : row ? "記録あり" :
      program && day >= program.startDay && day <= C.programEnd(program) ? "休み" : "予定なし";
    const label = `${dayDisplay(day, { weekday: "short", month: "numeric", day: "numeric" })}　${status}`;
    const count = row ? `${row.workouts + row.runs}件` : "";
    return `<li>${row ? button(`${label}<strong>${count}</strong>`, "history-day", { kind: "ghost", extra: `data-day="${day}"` }) :
      plan ? button(label, "open-planned-day", { kind: "ghost", extra: `data-day="${day}"` }) : `<span class="weekly-empty-day">${label}</span>`}</li>`;
  }).join("");
  return `<div class="subgrid">
    <section class="plan-day">
      ${section("運動の集計", `${displayDay(start)}〜${displayDay(end)}`)}
      <div class="weekly-summary"><strong>${dayIndex.size}日</strong><span>運動した日</span>
        ${reportPlace === "all" ? `<span>予定 ${slots.length}日 · 完了 ${completed}日</span>` : ""}</div>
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
      <h3>${reportDays === 7 ? "日ごとの記録" : "直近7日"}</h3><ul class="weekly-day-list">${dayRows}</ul>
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
let coachSetupStep = 0;
let focusDraft = null;
let planReturn = "today";
let focusReturn = "today";

function choiceField(name, legend, choices, selected) {
  return `<fieldset class="choice-field"><legend>${legend}</legend><div class="choice-grid">${Object.entries(choices).map(([key, label]) =>
    `<label><input type="checkbox" name="${name}" value="${key}" aria-label="${escape(label)}" ${selected.includes(key) ? "checked" : ""}><span aria-hidden="true">${label}</span></label>`).join("")}</div></fieldset>`;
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
  coachSetupStep = 0;
  go("plan-setup");
}

const coachStepNames = ["目的", "部位・器具", "曜日・初週"];

function coachSetupView() {
  const today = T.localDate();
  const monday = C.nextMonday(today);
  const values = coachSetupDraft ?? coachProfile();
  return `<div class="work-screen-head">${button("戻る", "coach-wizard-back", { kind: "ghost" })}</div>
    ${titleBlock("運動のプランを作る", "")}
    <ol class="home33-wizard-steps" aria-label="プラン作成の手順">${coachStepNames.map((name, index) =>
      `<li ${index === coachSetupStep ? 'aria-current="step"' : ""}>${name}</li>`).join("")}</ol>
    <form class="setup-form home33-wizard" data-form="coach-setup" novalidate>
    <section class="home33-step" data-coach-step="0" ${coachSetupStep === 0 ? "" : "hidden"}>
    <h2 tabindex="-1">何を目指す？</h2>
    ${goalFields(values)}${select("mode", "組み合わせ", courseModes, values.mode ?? "strength")}
    <div class="screen-actions">${button("部位・器具へ", "coach-wizard-next", { kind: "primary" })}</div></section>
    <section class="home33-step" data-coach-step="1" ${coachSetupStep === 1 ? "" : "hidden"}>
    <h2 tabindex="-1">鍛える部位と使える器具</h2>
    ${selectionFields(values)}
    <div class="home33-condition-preview" data-coach-candidates>${coachCandidateMarkup(values)}</div>
    <div class="screen-actions">${button("曜日・初週へ", "coach-wizard-next", { kind: "primary" })}</div></section>
    <section class="home33-step" data-coach-step="2" ${coachSetupStep === 2 ? "" : "hidden"}>
    <h2 tabindex="-1">曜日と最初の週を決める</h2><div class="form-grid">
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
    ${courseFormFields(values, false)}
    <div class="home33-initial-week" data-coach-week>${coachFirstWeekMarkup(values)}</div>
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="screen-actions"><button class="button primary" type="submit">プランを確認する</button></div></section>
  </form>`;
}

function coachCandidateMarkup(values) {
  if (values.mode === "run") return "<p>ランの頻度と開始日は次の画面で選べます。</p>";
  if (values.regionMode === "only" && !values.regions?.length) return "<p>鍛えたい部位を選ぶと候補が表示されます。</p>";
  const plan = C.buildToday(values, { expandedCatalog: true }, data.workouts);
  if (plan.items.length) return `<h3>この条件で始めるなら</h3><div class="exercise-list">${workoutList(plan.items.slice(0, 3))}</div>`;
  const available = C.availableExercises({ ...values, regions: [], regionMode: "prefer" }).slice(0, 3);
  const moreDevices = [...new Set(Object.values(T.catalog).filter(exercise => values.regions?.includes(C.exerciseRegion(exercise.id)))
    .flatMap(exercise => exercise.devices ?? []))].filter(id => !values.devices?.includes(id)).slice(0, 3);
  return `<p>指定した部位に合う種目はありません。</p>
    ${available.length ? `<p>今の器具でできる種目 ${available.map(exercise => escape(exercise.name)).join("・")}</p>` : ""}
    ${moreDevices.length ? `<p>候補を増やせる器具 ${moreDevices.map(id => escape(C.deviceNames[id] ?? id)).join("・")}</p>` : ""}`;
}

function coachFirstWeekMarkup(values) {
  const program = C.makeProgram("preview", values.startDay ?? T.localDate(), { ...values, plannerVersion: 2 }, data.runs);
  const week = program?.slots.filter(slot => slot.week === 1) ?? [];
  return `<h3>最初の週</h3>${week.length ? `<ol>${week.map(slot => {
    const next = C.programSession(program, slot, {}, data.workouts, new Date(`${slot.day}T12:00:00`));
    const summary = slot.kind === "run" ? describeCourseRun(slot.run) : next.items.length ? `${next.items.length}種目 · ${next.items.reduce((sum, item) => sum + item.sets, 0)}セット` : "条件に合う種目がありません";
    return `<li><time datetime="${slot.day}">${displayDay(slot.day)}</time><strong>${slot.kind === "run" ? "ラン" : "筋トレ"}</strong><span>${summary}</span></li>`;
  }).join("")}</ol>` : "<p>曜日と開始日を選んでください。</p>"}`;
}

function updateCoachSetupPreview(form) {
  const values = readSetupFields(form);
  coachSetupDraft = values;
  if (coachSetupStep === 1) form.querySelector("[data-coach-candidates]").innerHTML = coachCandidateMarkup(values);
  if (coachSetupStep === 2) form.querySelector("[data-coach-week]").innerHTML = coachFirstWeekMarkup(values);
}

function setCoachSetupStep(step) {
  const form = root.querySelector('[data-form="coach-setup"]');
  if (!form) return;
  const values = readSetupFields(form);
  if (step === 2 && coachSetupStep === 1 && values.mode !== "run" && values.regionMode === "only" && !values.regions.length) {
    showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
    return;
  }
  coachSetupStep = Math.max(0, Math.min(2, step));
  form.querySelectorAll("[data-coach-step]").forEach(section => { section.hidden = Number(section.dataset.coachStep) !== coachSetupStep; });
  root.querySelectorAll(".home33-wizard-steps li").forEach((item, index) => {
    if (index === coachSetupStep) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  updateCoachSetupPreview(form);
  const heading = form.querySelector(`[data-coach-step="${coachSetupStep}"] h2`);
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: "nearest" });
}

function handleCoachSetupBack() {
  if (view !== "plan-setup") return false;
  if (coachSetupStep) setCoachSetupStep(coachSetupStep - 1);
  else go(planReturn);
  return true;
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
  if (coachSetupStep < 2) return setCoachSetupStep(coachSetupStep + 1);
  const values = readSetupFields(form);
  coachSetupDraft = values;
  if (values.mode !== "run" && values.regionMode === "only" && !values.regions.length) {
    setCoachSetupStep(1);
    return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
  }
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
    <div class="action-row">${button("部位・器具を選び直す", "coach-change-equipment")}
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
  focusPlan = null;
  focusDraft = { ...coachProfile(), ...resolvedTodayOptions(), readiness: todayReadiness(), minutes: null };
  go("focus");
}

function focusView() {
  const values = focusDraft ?? coachProfile();
  return `<div class="work-screen-head">${button("戻る", "focus-exit", { kind: "ghost" })}</div>
    ${titleBlock("今日の筋トレ", "")}<form class="setup-form" data-form="focus">
    ${select("primaryGoal","今日の目的",C.goalNames,values.primaryGoal)}
    ${selectionFields(values)}${select("readiness", "今日の調子", readinessNames, values.readiness)}
    ${timeField(values)}
    <p class="field-error" data-field-error="form" role="alert" hidden></p>
    <div class="screen-actions"><button class="button primary" type="submit">メニューを組む</button></div></form><div id="focus-menu"></div>`;
}

let focusPlan = null;
function previewFocus(form) {
  const values = readSetupFields(form);
  const options = { ...coachProfile(), primaryGoal:values.primaryGoal, minutes:values.minutes, regions: values.regions,
    devices: values.devices, regionMode: values.regionMode, readiness: values.readiness };
  focusDraft = options;
  if (values.regionMode === "only" && !values.regions.length) return showFieldError(form, "regions", "鍛えたい部位を1つ以上選んでください。");
  focusPlan = withNextStrengthTarget(C.buildToday(options, { readiness: values.readiness, expandedCatalog:true, balanceRecent:true }, data.workouts));
  focusPlan = {...focusPlan,manualPreview:true};
  if (!focusPlan.items.length) return showFieldError(form, "form", "今の条件で選べる種目がありません。部位または器具を変更してください。");
  renderFocusPlan();
  $("#focus-menu").scrollIntoView({block:"start"});
}

function renderFocusPlan(){
  const menu=$("#focus-menu");
  if(!menu||!focusPlan)return;
  const items=focusPlan.items;
  const prescribed=C.availableExercises(focusDraft,{includeMobility:focusDraft.primaryGoal==="mobility"})
    .filter(ex=>Boolean(ex.mobility)===(focusDraft.primaryGoal==="mobility") && !items.some(item=>item.id===ex.id));
  const itemOptions=ex=>`<option value="${escape(ex.id)}">${escape(ex.name)} · ${escape(C.equipmentLabel(ex.id))}</option>`;
  const field=(label,name,value,min,max,step=1)=>`<label><span>${label}</span><input data-field="${name}" type="number" min="${min}" max="${max}" step="${step}" inputmode="${step===1?"numeric":"decimal"}" value="${escape(value)}" required></label>`;
  menu.innerHTML=`<section class="focus-editor">
    <div class="load-heading"><h2>今日のメニュー</h2><span>${escape(C.goalNames[focusDraft.primaryGoal]??"")}</span></div>
    <p class="form-note">今日の分だけ調整できます。プロフィールはそのままです。</p>
    ${items.map((item,i)=>{
      const ex=T.catalog[item.id];
      const alternatives=prescribed.filter(other=>other.region===ex.region);
      const change=(label,dir,disabled)=>`<button type="button" data-order="${dir}" ${disabled?"disabled":""} aria-label="${escape(ex.name)}を${label}">${label}</button>`;
      return `<div class="focus-row" data-focus-index="${i}">
        <div class="focus-name"><b>${String(i+1).padStart(2,"0")}</b>${button(escape(ex.name),"detail",{kind:"ghost",extra:`data-id="${escape(item.id)}"`})}</div>
        <div class="focus-fields">${field("セット","sets",item.sets,1,C.MAX_SETS)}
          ${field(ex.unit==="sec"?"秒数":usesSides(ex)?"片側の回数":"回数","target",item.target,1,C.MAX_TARGET)}
          ${ex.load?field("重量 kg","weight",item.weight??0,0,500,0.1):""}</div>
        <div class="focus-reorder">${change("上へ",-1,i===0)}${change("下へ",1,i===items.length-1)}${change("外す",0,items.length===1)}</div>
        ${alternatives.length?`<select aria-label="${escape(ex.name)}の入れ替え" data-substitute><option value="">同じ部位の種目に替える</option>${alternatives.map(itemOptions).join("")}</select>`:""}
      </div>`;
    }).join("")}
    ${prescribed.length && items.length<C.MAX_ITEMS ? `<select aria-label="種目を追加" data-add-focus><option value="">＋ 種目を追加</option>${prescribed.map(itemOptions).join("")}</select>`:""}
    <div class="focus-fields">${field("休憩（秒）","rest",focusPlan.rest,0,3600)}</div>
    <p class="focus-estimate" aria-live="polite"></p>
    ${button("このメニューで始める","focus-start",{kind:"primary",glyph:"play"})}
    ${button("マイメニューに保存する","focus-save",{kind:"ghost"})}
    </section>`;
  const estimate=()=>{
    const bad=menu.querySelector("input:invalid");
    menu.querySelector(".focus-estimate").textContent=bad?"入力した数値を確認してください":menuEstimate(items,focusPlan.rest);
    for(const btn of menu.querySelectorAll('[data-action="focus-start"],[data-action="focus-save"]')) btn.disabled=Boolean(bad);
  };
  const replace=(id,index)=>{
    const ex=prescribed.find(x=>x.id===id);
    if(!ex)return;
    const source=items[index];
    const reference=latestWorkoutSetReference(ex,null,()=>true);
    const last=reference?.sets?.[0];
    const amount=ex.mobility?ex.base:ex.unit==="sec"?last?.seconds:usesSides(ex)?Math.min(last?.left??0,last?.right??0):last?.reps;
    const target=Math.min(C.MAX_TARGET,Math.max(1,amount||ex.base||1));
    items.splice(index,source?1:0,{id,sets:source?.sets??1,target,weight:ex.load?last?.weight??0:0, ...(ex.unilateral ? {unilateral:true} : {})});
    renderFocusPlan();
  };
  menu.oninput=event=>{
    const input=event.target;
    if(!input.matches("input[data-field]"))return;
    const field=input.dataset.field;
    if(input.validity.valid){
      if(field==="rest")focusPlan.rest=input.valueAsNumber;
      else {
        const item=items[Number(input.closest("[data-focus-index]").dataset.focusIndex)];
        item[field]=input.valueAsNumber;
        if(field==="target"){delete item.targetMin;delete item.targetMax;}
      }
    }
    estimate();
  };
  menu.onchange=event=>{
    const select=event.target;
    if(!select.matches("select")||!select.value)return;
    const invalid=menu.querySelector("input:invalid");
    if(invalid){select.value="";invalid.reportValidity();return;}
    const row=select.closest("[data-focus-index]");
    replace(select.value,row?Number(row.dataset.focusIndex):items.length);
  };
  menu.onclick=event=>{
    const btn=event.target.closest("button[data-order]");
    if(!btn)return;
    const invalid=menu.querySelector("input:invalid");
    if(invalid){invalid.reportValidity();return;}
    const i=Number(btn.closest("[data-focus-index]").dataset.focusIndex);
    const by=Number(btn.dataset.order);
    if(by===0 && items.length===1)return;
    const [item]=items.splice(i,1);
    if(by)items.splice(i+by,0,item);
    renderFocusPlan();
    menu.querySelectorAll(".focus-name button")[Math.min(items.length-1,i+by)]?.focus();
  };
  estimate();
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
    if (T.activityDay(workout) > T.localDate() || isMobilitySession(workout)) continue;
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
        ${button("各1セットで始める", "routine-start", { kind: "ghost", extra: `data-id="${escape(routine.id)}" data-short="true"` })}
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

function chooseBackupExport() {
  const routes = data.runs.filter(row=>row.route?.length).length;
  if (!routes) return fileExport(false);
  openDialog("走行ルートを含めますか？",`<p>${routes}件のランに位置情報が含まれています。ルートを除いても距離・時間・ラップは残ります。端末の記録は変わりません。</p>
    <div class="dialog-actions">${button("ルートを除いて保存","backup-metrics",{kind:"primary"})}
      ${button("ルートを含めて保存","backup-all",{kind:"ghost"})}
      ${button("戻る","close",{kind:"ghost"})}</div>`);
}

async function fileExport(routes = false) {
  closeDialog();
  await writes;
  const { sharedSync, pendingSharedDays, recordUndo, importUndo, ...portable } = committedData;
  if (!routes) portable.runs = portable.runs.map(({route,routeTruncated,...metrics})=>metrics);
  const backup = JSON.stringify({ ...portable, app: "REP LIFT", version: 5 }, null, 2);
  if (typeof nativeApp?.saveBackup === "function") {
    nativeApp.saveBackup(backup);
    return;
  }
  downloadDocument("application/json", `rep-lift-${localDay(Date.now())}.json`, backup);
}

function downloadDocument(mime, name, content) {
  if (iosPlatform) {
    iosPlatform.export(name, content).catch(() => notify("書き出しを開始できませんでした。"));
    return;
  }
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
  const rows = [["種類", "日付", "メニュー", "種目", "セット", "区分", "回数", "左", "右", "秒数", "重量 kg", "きつさ", "メモ", "距離 km", "場所", "ペース 秒/km", "目標距離 m", "目標時間 秒", "目標ペース 秒/km", "腹囲 cm", "自動1kmラップ 秒", "手動区間 秒", "手動区間 m"]];
  for (const entry of committedData.workouts) {
    const place = committedData.places.find(row => row.id === entry.placeId)?.name;
    for (const item of entry.items) item.sets.forEach((set, index) => rows.push([isMobilitySession(entry) ? "ストレッチ" : "筋トレ", T.activityDay(entry), entry.title,
      T.catalog[item.id]?.name ?? item.id, index + 1, set.kind === "warmup" ? "ウォームアップ" : "本番",
      set.reps, set.left, set.right, set.seconds, set.weight, set.effort ?? entry.effort, set.note, "", place]));
  }
  for (const run of committedData.runs) {
    const laps = R.laps(run.manualLaps) ?? [];
    const intervals = i => laps.map((lap,index)=>lap[i]-(laps[index-1]?.[i] ?? 0)).join(" / ");
    rows.push(["ラン", T.activityDay(run), run.name, "", "", "", "", "", "", run.duration, "", run.effort, run.note, run.distance, "",
      run.distance>0 ? Math.round(run.duration/run.distance) : "",run.goalMeters,run.goalSeconds,run.goalPaceSeconds,"",
      (run.lapSeconds ?? []).join(" / "),intervals(0),intervals(1)]);
  }
  for (const row of committedData.measurements) {
    if (row.kg != null) rows.push(["体重", row.day, "", "", "", "", "", "", "", "", row.kg]);
    if (row.cm != null) rows.push(["腹囲", row.day, ...Array(17).fill(""),row.cm]);
  }
  const quote = value => {
    const text = String(value ?? "");
    const safe = typeof value === "string" && /^[\s\uFEFF]*[=+\-@]/u.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const csv = "\uFEFF" + rows.map(row => rows[0].map((_, index) => quote(row[index])).join(",")).join("\n");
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
    const incomingTarget = readNextStrengthTarget(parsed.nextStrengthTarget);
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
      cameraVibration: base.configured ? base.cameraVibration : parsed.cameraVibration === true,
      strengthFeedback: base.configured ? base.strengthFeedback : readStrengthFeedback(parsed),
      handedness: base.configured ? base.handedness : parsed.handedness === "left" ? "left" : "right",
      keepAwake: base.configured ? base.keepAwake : parsed.keepAwake === true,
      nextStrengthTarget: base.nextStrengthTarget ?? (merged.workouts.entries.some(row => row.id === incomingTarget?.sourceId) ? incomingTarget : null),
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
    "cameraHandsFree", "cameraVibration", "strengthFeedback", "handedness", "keepAwake", "nextStrengthTarget", "adjustments"];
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

function showBackupFileIssue(message) {
  const issue = $("#backup-file-error");
  if (!issue) return notify(message);
  issue.textContent = message;
  issue.hidden = !message;
}

async function importFile(file) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) return showBackupFileIssue("20 MB以内のバックアップを選んでください。");
  let parsed;
  try { parsed = JSON.parse(await file.text()); }
  catch { return showBackupFileIssue("JSONを読めませんでした。REP LIFTで保存したファイルを選び直してください。"); }
  if (parsed?.app !== "REP LIFT" || ![1, 2, 3, 4, 5].includes(parsed.version)) {
    return showBackupFileIssue("対応しているREP LIFTのバックアップを選んでください。");
  }
  await writes;
  try {
    showBackupPreview(backupPreviewData(parsed, data));
    showBackupFileIssue("");
  } catch { showBackupFileIssue("バックアップの記録や設定を読めませんでした。別のバックアップを選んでください。"); }
}
globalThis.__repliftImportBackup = async (path) => {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error("backup file unavailable");
    await importFile(await response.blob());
  } catch {
    showBackupFileIssue("ファイルを開けませんでした。バックアップをもう一度選んでください。");
  }
};

function go(page) {
  if (location.hash !== `#${page}`) location.hash = page;
  else paint();
}

const returnViewPosition = new Map();
const rememberedViews = new Set(["train", "library", "plans", "history"]);

function route() {
  if (!database) return;
  if(location.hash!=="#session")stopStretchFlow();
  const page = location.hash.slice(1);
  if (page === "content") return;
  if (/^rest-[a-zA-Z0-9_-]{1,100}$/.test(page) || page === "home-workout") return globalThis.__repliftOpenSurface(page);
  if (view === "session" && activeMilliseconds) updateDraft({}, false);
  sessionTick = 0;
  if (rememberedViews.has(view) && view !== page) {
    returnViewPosition.set(view, { workspace: $(".workspace").scrollTop, window: scrollY });
  }
  const acceptable = [...nav.map((item) => item.id), "run", "session", "result", "settings", ...Object.keys(settingsSections),
    "plan-setup", "plan-preview", "plan-day-edit", "focus", "library", "today-menu"];
  view = acceptable.includes(page) ? page : "today";
  if (view === "session" && !activeDraft()) view = "train";
  if (view === "result" && !result) view = "history";
  if (view === "plan-preview" && !coachPreviewDraft) view = "plan-setup";
  if (view === "plan-day-edit" && !planDayEditor) view = "plans";
  closeDialog();
  paint();
  root.focus({ preventScroll: true });
  const position = returnViewPosition.get(view);
  scrollTo(0, position?.window ?? 0);
  $(".workspace").scrollTo(0, position?.workspace ?? 0);
  openPendingRunRecord();
}

function paint() {
  shell();
  const views = { today: todayView, plans: weekPlanView, train: trainView, run: runView, session: sessionView, history: historyView,
    result: resultView, settings: settingsView, library: exerciseLibraryView, "plan-setup": coachSetupView, "plan-preview": coachPreviewView,
    "plan-day-edit": () => planDayEditorView(), "today-menu": todayMenuPage, focus: focusView };
  root.innerHTML = (views[view] ?? (() => settingsView(view)))();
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
  if (view === "session") {
    updateSetBest();
    updateMobilityClock(activeDraft());
  }
}

async function updateSessionDOM() {
  if (view !== "session") return;
  const draft = activeDraft();
  if (!draft || draft.reviewing) return;
  const now = performance.now();
  if (!document.hidden && sessionTick) activeMilliseconds += Math.min(1000, Math.max(0, now - sessionTick));
  sessionTick = document.hidden ? 0 : now;
  if (pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
  if (activeMilliseconds >= 15000) updateDraft({}, false);
  if (draft.restUntil) {
    const rest = $("#rest-left");
    const remaining = draft.restUntil - Date.now();
    const seconds = Math.ceil(remaining / 1000);
    if (seconds <= 0) {
      if (await updateDraft({ restUntil: null }, Boolean(rest)) && rest && view === "session" && !document.hidden) {
        if (remaining > -1000) playWorkoutFeedback(true);
        announceWorkout("休憩終了。次のセットを始められます。");
      }
    } else if (rest) rest.textContent = R.formatTime(seconds);
  }
  if (!workoutRecovery(draft)?.failed && draft.elapsedStart && $("#rep-count")) {
    const count = formatSetTime(counterValue(draft));
    if ($("#rep-count").textContent !== count) {
      $("#rep-count").textContent = count;
      updateSetBest(draft);
    }
  }
  if (draft.elapsedStart) updateMobilityClock(draft, true);
  if (stretchAutoId===draft.id && $("#stretch-flow")?.checked && !draft.reviewing && !draft.restUntil) await nextStretch(draft);
}

function adjustSessionRest({ delta }) {
  if (delta !== "-15" && delta !== "15") return;
  const now = Date.now();
  const until = activeDraft()?.restUntil;
  if (view !== "session" || !until || until <= now || pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
  const updated = Math.min(now + 3_600_000, until + Number(delta) * 1000);
  return updated > now ? updateDraft({ restUntil: updated, setStarted: updated }) : finishSessionRest();
}

function restCopyOption(draft) {
  if (draft.setKind === "warmup") return null;
  const ex = T.catalog[currentItem(draft).id];
  const group = currentGroup(draft);
  const setIndex = workSetCount(group);
  const weight = draft.weight ?? 0;
  const fromSet = set => {
    if (!set || !T.workingSet(set) || ex.load && (set.weight ?? 0) !== weight) return null;
    const sides = usesSides(ex) ? { left: set.left, right: set.right } : null;
    const count = sides ? sides.left + sides.right : ex.unit === "sec" ? set.seconds : set.reps;
    if (!validatedSet(ex, count, weight, sides, () => {})) return null;
    return { set, values: { count, ...sides, countEdited: true } };
  };
  const previous = fromSet(group.findLast(T.workingSet));
  if (previous) return { ...previous, sameWorkout: true, source: "今回の前セット" };
  const history = fromSet(previousWorkoutSets(ex, weight, draft.id)[setIndex]);
  return history ? { ...history, source: "前回の記録" } : null;
}

async function finishSessionRest(copyPrevious = false) {
  const draft = activeDraft();
  if (view !== "session" || !draft?.restUntil || pendingWorkoutSet || pendingWorkoutSave || switchingWorkout) return;
  const option = copyPrevious ? restCopyOption(draft) : null;
  if (copyPrevious && !option) return;
  if (!await updateDraft({ ...option?.values, restUntil: null, setStarted: Math.min(draft.restUntil, Date.now()) })) return;
  announceWorkout(option ? `${option.source}を入力しました。次のセットを始められます。` : "休憩を終了しました。");
}

function changeStrengthSide(side) {
  const draft = activeDraft();
  if (!draft || !usesSides(T.catalog[currentItem(draft).id]) || !["left", "right"].includes(side) ||
      (draft.countSide ?? "left") === side) return;
  updateWorkoutInput({ countSide: side });
  document.querySelectorAll("[data-action=count-side]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.side === side)));
  document.querySelectorAll("[data-action=adjust-count]").forEach(button => button.setAttribute("aria-label",
    `${side === "left" ? "左" : "右"}の回数を1${Number(button.dataset.delta) > 0 ? "増やす" : "減らす"}`));
  updateSetBest();
}

document.addEventListener("focusin", event => {
  const side = event.target.dataset?.strengthSide;
  if (side) changeStrengthSide(side);
});

const actions = {
  "region-options": regionOptions,
  "fresh-plan": freshPlan,
  "choose-load": chooseLoad,
  "ios-share-toggle": () => refreshIOSActivity(!iosActivity?.enabled),
  "ios-share-refresh": () => refreshIOSActivity(),
  ...experienceActions,
  "mobility-start": startMobilityRoutine,
  "stretch-builder": stretchBuilder,
  "open-mobility-menu": () => {
    closeDialog();
    go("train");
    requestAnimationFrame(() => $("#mobility-menu")?.scrollIntoView({ block: "start" }));
  },
  "today-menu": () => go("today-menu"),
  "today-time-preset": ({ minutes }, control) => chooseTodayTime(minutes, control),
  "today-advanced": (_, control) => {
    const settings = control.form.querySelector("#today-advanced");
    settings.hidden = !settings.hidden;
    control.setAttribute("aria-expanded", String(!settings.hidden));
  },
  "today-mobility": () => document.querySelector(".mobility-menu")?.scrollIntoView({ block: "start" }),
  "open-planned-day": ({ day }) => { selectedPlanDay = day; go("plans"); },
  "associate-result-plan": () => associateResultPlan(),
  "resume-result-workout": resumeResultWorkout,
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
  "accept-result-offer": () => acceptResultOffer(),
  "edit-result-offer": editResultOffer,
  "dismiss-result-offer": () => { if (result) { result.offerDismissed = true; paint(); } },
  "result-run-offer": () => {
    const entry = resultEntry();
    const offer = entry && result.kind === "run" ? resultOffer(entry, false) : null;
    if (!offer) return;
    const { run, slot } = offer;
    startPlannedRun({ ...run, ...(slot ? { courseSlotId: slot.id } : {}) });
  },
  "preview-strength-cue": () => {
    const { sound, vibration } = data.strengthFeedback;
    if (typeof nativeApp?.playStrengthCue === "function") nativeApp.playStrengthCue(sound, vibration);
    else if (vibration) navigator.vibrate?.(55);
    notify(sound || vibration ? "休憩終了の合図" : "休憩終了は画面でお知らせします。");
  },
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
  "copy-prior-set": copyPriorWorkoutSet,
  "move-exercise": moveToExercise,
  "rest-picker": restPicker,
  "plate-guide": plateGuide,
  "defer-exercise": deferExercise,
  "request-rest-notice": () => nativeApp?.requestReminderPermissions?.(),
  "coach-setup": startCoachSetup,
  "coach-back-to-setup": () => go("plan-setup"),
  "coach-change-equipment": () => { coachSetupStep = 1; go("plan-setup"); },
  "coach-relax": () => { coachSetupDraft = { ...coachSetupDraft, regionMode: "prefer" }; coachSetupStep = 1; go("plan-setup"); },
  "coach-wizard-next": () => setCoachSetupStep(coachSetupStep + 1),
  "coach-wizard-back": handleCoachSetupBack,
  "coach-confirm": confirmCoachSetup,
  "plan-exit": () => go(planReturn),
  "focus-setup": startFocusSetup,
  "focus-exit": () => go(focusReturn),
  "focus-start": () => beginSession(focusPlan),
  "focus-save": () => {
    if(!focusPlan?.items?.length)return;
    if(currentRoutines().length>=C.MAX_ROUTINES)return notify("マイメニューの保存上限に達しました。");
    editRoutine({id:newId(),name:focusPlan.title,rest:focusPlan.rest,mode:"straight",items:focusPlan.items.map(item=>({...item}))});
  },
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
  "count-side": ({ side }) => changeStrengthSide(side),
  "adjust-count": ({ delta }) => {
    const draft = activeDraft();
    if (!draft || pendingWorkoutSet || !["-1", "1"].includes(delta)) return;
    const key = usesSides(T.catalog[currentItem(draft).id]) ? draft.countSide ?? "left" : "count";
    const input = $(`#${key}-input`);
    if (!input) return;
    const value = Math.max(0, Math.min(9999, Math.round((Number(input.value) || 0) + Number(delta))));
    input.value = value;
    updateWorkoutInput({ [key]: value, countEdited: true });
    if (!workoutRecovery(draft)?.failed) strengthSaveMessage("");
    updateSetBest();
  },
  "set-timer": () => {
    const draft = activeDraft();
    if (!draft) return;
    const recovery = workoutRecovery(draft);
    const input = recovery ? { ...draft, ...recovery.inputs } : draft;
    const elapsed = isMobilitySession(draft) ? mobilitySeconds(input) : counterValue(input);
    updateWorkoutInput(input.elapsedStart ? { count: elapsed, countEdited: true, elapsedStart: null } :
      { count: Number($("#count-input")?.value) || 0, countEdited: true, elapsedStart: Date.now() }, true);
  },
  "log-set": logSet,
  "skip-exercise": skipExercise,
  "adjust-rest": adjustSessionRest,
  "skip-rest": () => finishSessionRest(),
  "resume-rest-values": () => finishSessionRest(true),
  "undo-set": undoSet,
  "replace-exercise": replaceExercise,
  "use-exercise": ({ id, key }) => useExercise(id, key),
  "add-set": addSet,
  "add-exercise": addExercise,
  "edit-set": ({ group, index }) => editSet(Number(group), Number(index)),
  review: () => {
    const draft = activeDraft();
    if (!draft || pendingWorkoutSet || pendingWorkoutSave) return;
    const input = workoutRecovery(draft) ? { ...draft, ...workoutRecovery(draft).inputs } : draft;
    workoutReviewMessage = "";
    updateDraft({ reviewing: true, restUntil: null, elapsedStart: null,
      count: isMobilitySession(draft) ? mobilitySeconds(input) : counterValue(input) });
  },
  "back-session": () => {
    workoutReviewMessage = "";
    if (!pendingWorkoutSave) updateDraft({ reviewing: false });
  },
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
  "run-move-step": ({ index, direction }) => {
    const source = Number(index);
    const target = source + Number(direction);
    if (!Number.isInteger(source) || Math.abs(Number(direction)) !== 1 ||
        !customIntervals.steps[source] || !customIntervals.steps[target]) return;
    const [step] = customIntervals.steps.splice(source, 1);
    customIntervals.steps.splice(target, 0, step);
    paint();
    $(`[data-run-step-type="${target}"]`)?.focus();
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
  "wait-for-run-gps": () => { waitingForGps = true; updateRun(); },
  "switch-run-to-indoor": () => tracker.switchToIndoor(),
  "manual-run": () => runForm(false),
  "discard-run": () => openDialog("この計測を破棄しますか？", `<div class="dialog-actions">${button("破棄する", "confirm")}${button("計測を残す", "close", { kind: "primary" })}</div>`, () => { tracker.reset(); selectedCourseSlotId = ""; closeDialog(); paint(); }),
  "history-tab": ({ value }) => { historyTab = value; paint(); },
  "history-plan-scale": ({ value }) => { if (value === "week" || value === "month") { historyPlanScale = value; paint(); } },
  "history-range": ({ days }) => {
    historyDetails = { ...historyDetails, ...historyPeriod(Number(days)) };
    paint();
  },
  "repeat-record": repeatRecord,
  "clear-history-details": () => { historyDetails = {}; paint(); },
  "history-filter": ({ value }) => { historyFilter = value; paint(); },
  "history-weeks": ({ weeks }) => { historyWeeks = Number(weeks) === 12 ? 12 : 4; paint(); },
  "history-metric": ({ metric }) => { if (Object.hasOwn(historyMetrics, metric)) { historyMetric = metric; paint(); } },
  "history-month": ({ offset }) => {
    const now = recordsModel.monthDate(T.localDate());
    const next = recordsModel.monthDate(historyMonth ?? now, Number(offset));
    if (next && next <= now) { historyMonth = next; paint(); }
  },
  "current-record-month": () => { historyMonth=null;paint(); },
  "history-day": ({ day }) => openRecordDay(day),
  "history-exercise": ({ id, weight }) => historyExercise(id, weight == null ? undefined : Number(weight)),
  record: ({ type, id }) => openRecord(type, id),
  "record-source": ({ type, id, ...evidence }) => openRecord(type, id, evidence),
  "edit-record": ({ type, id }) => editRecord(type, id),
  close: closeDialog,
  confirm: () => confirmAction?.(),
  export: chooseBackupExport,
  "backup-metrics": () => fileExport(false),
  "backup-all": () => fileExport(true),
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
  if (input.form?.dataset.form === "today-menu-save" && input.closest("[data-today-conditions]")) updateTodayMenuPreview(input.form);
  if (input.form?.dataset.form === "plan-day-editor") rememberPlanDayEditor(input.form);
  if (input.id === "plan-library-search") updatePlanExerciseSearch(input.value);
  if (input.form?.dataset.form === "coach-setup") updateCoachSetupPreview(input.form);
  if (input.form?.dataset.form === "focus") {
    const values = readSetupFields(input.form);
    focusDraft = { ...focusDraft, primaryGoal:values.primaryGoal,minutes:values.minutes, regions: values.regions, regionMode: values.regionMode, devices: values.devices, readiness: values.readiness };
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
    updateWorkoutInput({ [input.id.replace("-input", "")]: count, countEdited: true });
    if (!workoutRecovery(activeDraft())?.failed) strengthSaveMessage("");
    updateSetBest();
    updateMobilityClock(activeDraft());
  }
  if (input.id === "set-note") updateWorkoutInput({ setNote: input.value.slice(0, 500) });
  if (input.id === "weight-input") {
    if (input.validity.valid && input.value !== "") updateWorkoutInput({ weight: Number(input.value) });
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
  const cameraSetting = { "camera-sounds": "cameraSounds", "camera-vibration": "cameraVibration",
    "camera-hands-free": "cameraHandsFree", "rest-notices": "restNotices" }[event.target.id];
  if (cameraSetting && !await saveData({ ...data, [cameraSetting]: event.target.checked })) {
    event.target.checked = Boolean(data[cameraSetting]);
  }
  if (cameraSetting === "restNotices" && event.target.checked && nativeApp?.restEndOnly) nativeApp.requestReminderPermissions();
  const feedbackKey = { "strength-sound": "sound", "strength-vibration": "vibration" }[event.target.id];
  if (feedbackKey && !await saveData({ ...data, strengthFeedback: { ...data.strengthFeedback, [feedbackKey]: event.target.checked } })) {
    event.target.checked = data.strengthFeedback[feedbackKey];
  }
  if (event.target.id === "keep-awake") {
    if (!await saveData({ ...data, keepAwake: event.target.checked })) event.target.checked = data.keepAwake;
    syncTrainingScreenWake();
  }
  if (event.target.name === "workout-handedness" && ["left", "right"].includes(event.target.value)) {
    if (!await saveData({ ...data, handedness: event.target.value })) event.target.value = data.handedness;
    document.documentElement.dataset.handedness = data.handedness;
  }
  if (event.target.name === "set-effort") updateWorkoutInput({ setEffort: event.target.value || null });
  if (event.target.name === "set-reserve") updateWorkoutInput({ setReserve: event.target.value === "" ? null : Number(event.target.value) });
  if (event.target.name === "set-kind" && ["work", "warmup"].includes(event.target.value)) updateWorkoutInput({ setKind: event.target.value }, true);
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
  if (form.dataset.form === "result-offer") return acceptResultOffer(Number(new FormData(form).get("target")));
  if (form.dataset.form === "edit-record") return saveRecordEdit(form);
  if (form.dataset.form === "record-plan") return confirmAssociateResultPlan(form);
  if (form.dataset.form === "save-run") return saveRun(form);
  if (form.dataset.form === "run-goals") return saveRunGoals(form);
  if (form.dataset.form === "run-preset") return saveRunPreset(form);
  if (form.dataset.form === "edit-set") return saveSetEdit(form);
  if (form.dataset.form === "session-mode") return saveSessionMode(form);
  if (form.dataset.form === "coach-setup") return previewCoachSetup(form);
  if (form.dataset.form === "today-menu-save") return saveTodayMenu(form, event.submitter?.value === "start");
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
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  confirmAction = null;
  if (dialogReturnFocus?.isConnected && !dialogReturnFocus.closest("[hidden]")) dialogReturnFocus.focus({ preventScroll: true });
  dialogReturnFocus = null;
});
window.addEventListener("hashchange", route);
document.addEventListener("change",event=>{
  if(event.target.id !== "stretch-flow")return;
  const draft=activeDraft();
  if(!event.target.checked || !draft || !isMobilitySession(draft)) {stopStretchFlow();return;}
  stretchAutoId=draft.id;
  $("#stretch-transfer").textContent=draft.elapsedStart?"この種目から自動で進みます。":"タイマー開始後、この画面を開いている間だけ自動で進みます。";
});
document.addEventListener("visibilitychange", () => {
  if(document.hidden)stopStretchFlow();
  sessionTick = 0;
  syncTrainingScreenWake(true);
  if (activeMilliseconds && activeDraft()) updateDraft({}, false);
  if (!document.hidden) {
    refreshIOSActivity();
    sharingAttempts.clear();
    flushSharedDays();
    refreshSchedule();
  }
});
window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", () => {
  if (data.appearance === "system") syncThemeColor();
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
  refreshIOSActivity();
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
