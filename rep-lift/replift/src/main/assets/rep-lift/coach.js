(function () {
  "use strict";

  const T = typeof module !== "undefined" && module.exports ? require("./training.js") : globalThis.Training;
  const MAX_ROUTINES = 32;
  const MAX_ITEMS = 12;
  const MAX_SETS = 30;
  const MAX_TARGET = 9999;
  const MAX_PLANNED_SETS = MAX_ITEMS * MAX_SETS;
  const secondsChoices = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300];
  const minutesChoices = [10, 20, 30, 45];
  const goalNames = Object.freeze({
    strength: "筋力", hypertrophy: "筋肉量", tone: "引き締め", endurance: "筋持久力",
    fitness: "体力づくり", mobility: "動きやすさ", running: "ランの補強", habit: "運動習慣",
  });
  const regionNames = Object.freeze({
    chest: "胸", back: "背中", shoulders: "肩", arms: "腕", core: "腹", glutes: "尻",
    quads: "太もも前", hamstrings: "太もも裏", calves: "ふくらはぎ",
  });
  const deviceNames = Object.freeze({
    dumbbell: "ダンベル", bench: "ベンチ", legPress: "レッグプレス", latPulldown: "ラットプルダウン",
    chestPress: "チェストプレス", legCurl: "レッグカール",
  });
  const regionByExercise = {
    pushup: "chest", kneePushup: "chest", squat: "quads", crunch: "core", bridge: "glutes",
    birdDog: "core", proneY: "shoulders", reverseLunge: "glutes", plank: "core",
    calfRaise: "calves", hamstringWalkout: "hamstrings", benchPushup: "chest", benchPress: "chest",
    lateralRaise: "shoulders", dumbbellCurl: "arms", closePushup: "arms", reverseSnowAngel: "back",
    dumbbellSquat: "quads", dumbbellRow: "back", floorPress: "chest", dumbbellHinge: "hamstrings",
    legPress: "quads", latPulldown: "back", chestPress: "chest", legCurl: "hamstrings",
  };
  const devicesByExercise = {
    benchPushup: ["bench"], benchPress: ["dumbbell", "bench"], lateralRaise: ["dumbbell"], dumbbellCurl: ["dumbbell"],
    dumbbellSquat: ["dumbbell"], dumbbellRow: ["dumbbell"], floorPress: ["dumbbell"], dumbbellHinge: ["dumbbell"],
    legPress: ["legPress"], latPulldown: ["latPulldown"], chestPress: ["chestPress"], legCurl: ["legCurl"],
  };
  const prescriptions = {
    strength: { reps: 5, hold: 15, sets: 3, rest: 120 },
    hypertrophy: { reps: 9, hold: 25, sets: 4, rest: 90 },
    tone: { reps: 12, hold: 30, sets: 3, rest: 45 },
    endurance: { reps: 16, hold: 40, sets: 3, rest: 45 },
    fitness: { reps: 10, hold: 25, sets: 3, rest: 60 },
    mobility: { reps: 6, hold: 25, sets: 2, rest: 30 },
    running: { reps: 10, hold: 30, sets: 3, rest: 60 },
    habit: { reps: 8, hold: 20, sets: 2, rest: 60 },
  };
  const secondaryChoices = {
    strength: ["pushup", "dumbbellSquat", "dumbbellRow", "legPress", "dumbbellHinge", "benchPress"],
    hypertrophy: ["benchPress", "floorPress", "lateralRaise", "dumbbellCurl", "chestPress", "legCurl", "latPulldown"],
    tone: ["reverseLunge", "pushup", "squat", "crunch", "closePushup"],
    endurance: ["plank", "calfRaise", "hamstringWalkout", "reverseLunge", "crunch"],
    fitness: ["squat", "pushup", "reverseLunge", "birdDog", "dumbbellRow"],
    mobility: ["birdDog", "bridge", "proneY", "reverseSnowAngel", "calfRaise"],
    running: ["calfRaise", "reverseLunge", "hamstringWalkout", "squat", "plank"],
    habit: ["kneePushup", "benchPushup", "squat", "bridge", "birdDog"],
  };
  const boundedInteger = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const isId = (value) => typeof value === "string" && /^[\w:-]{1,128}$/.test(value);
  const parseDay = (day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? T.localDate(day) : "";
  const dateAnchor = (day) => new Date(`${day}T12:00:00`);
  const weekday = (day) => (dateAnchor(day).getDay() + 6) % 7;

  function offset(day, days) {
    const date = dateAnchor(day);
    date.setDate(date.getDate() + days);
    return T.localDate(date);
  }

  function nextMonday(day = T.localDate()) {
    return offset(day, 7 - weekday(day));
  }

  function readChoices(values, choices) {
    return Array.isArray(values) ? [...new Set(values.filter(value => Object.hasOwn(choices, value)))] : [];
  }

  function readCoachProfile(values, legacy) {
    const settings = T.profile(legacy);
    const primaryGoal = Object.hasOwn(goalNames, values?.primaryGoal) ? values.primaryGoal : settings.goal;
    const legacyDevices = settings.equipment === "gym" ? Object.keys(deviceNames).filter(id => id !== "bench") :
      settings.equipment === "dumbbell" ? ["dumbbell"] : [];
    const devices = Array.isArray(values?.devices) ? readChoices(values.devices, deviceNames) : legacyDevices;
    const weekdays = Array.isArray(values?.weekdays) ? [...new Set(values.weekdays.filter(day => boundedInteger(day, 0, 6)))].sort((a, b) => a - b) : [];
    const days = weekdays.length || (boundedInteger(values?.days, 1, 7) ? values.days : settings.days);
    return {
      primaryGoal, secondaryGoal: Object.hasOwn(goalNames, values?.secondaryGoal) && values.secondaryGoal !== primaryGoal ? values.secondaryGoal : null,
      regions: readChoices(values?.regions, regionNames), regionMode: values?.regionMode === "only" ? "only" : "prefer",
      devices, days, weekdays, minutes: Number.isSafeInteger(values?.minutes) && values.minutes > 0 ? values.minutes : null,
      level: Object.hasOwn(T.labels.level, values?.level) ? values.level : settings.level,
    };
  }

  function availableExercises(profile, options = {}) {
    const settings = readCoachProfile({ ...profile, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) }, profile);
    return Object.values(T.catalog).filter(exercise =>
      (devicesByExercise[exercise.id] ?? []).every(device => settings.devices.includes(device)) &&
      (settings.regionMode !== "only" || settings.regions.includes(regionByExercise[exercise.id])));
  }

  function equipmentLabel(id) {
    return (devicesByExercise[id] ?? []).map(device => deviceNames[device]).join("・") || "器具なし";
  }

  function chronological(workouts, today) {
    return workouts.filter(entry => entry && T.activityDay(entry) && T.activityDay(entry) <= today)
      .sort((a, b) => new Date(b.date || T.activityDay(b)) - new Date(a.date || T.activityDay(a)));
  }

  function completedWeight(exercise, workouts) {
    if (!exercise.load) return 0;
    for (const workout of workouts) {
      for (const item of (workout.items ?? []).slice().reverse()) {
        if (item.id !== exercise.id) continue;
        const set = item.sets?.at(-1);
        if (set && Number.isFinite(set.weight) && set.weight >= 0) return set.weight;
      }
    }
    return 0;
  }

  function buildToday(profile, options = {}, workouts = [], now = new Date()) {
    const settings = readCoachProfile({ ...profile, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) }, profile);
    const readiness = Object.hasOwn(T.labels.readiness, options.readiness) ? options.readiness : "normal";
    const candidates = availableExercises(settings);
    const recipe = prescriptions[settings.primaryGoal];
    const history = chronological(workouts, T.localDate(now));
    const equipment = settings.devices.some(device => device !== "dumbbell" && device !== "bench") ? "gym" :
      settings.devices.includes("dumbbell") ? "dumbbell" : "body";
    const levelBonus = { beginner: 0, regular: 1, advanced: 2 }[settings.level];
    const rest = readiness === "light" ? Math.min(recipe.rest, 60) : recipe.rest;
    const sets = readiness === "light" ? Math.max(1, recipe.sets - 1) :
      settings.level === "beginner" ? Math.max(1, recipe.sets - 1) : recipe.sets;
    const secondary = secondaryChoices[settings.secondaryGoal] ?? [];
    const preferred = new Set(settings.regions);
    const regionsUsed = new Set();
    const variant = options.variant === "B";
    const groups = variant ? ["back", "glutes", "core", "chest", "quads", "hamstrings", "shoulders", "calves", "arms"] :
      ["quads", "chest", "back", "core", "glutes", "shoulders", "hamstrings", "arms", "calves"];
    const rank = exercise => {
      const region = regionByExercise[exercise.id];
      const priority = secondary.indexOf(exercise.id);
      const difficulty = settings.level === "beginner" && exercise.id === "kneePushup" ? 2 : 0;
      return (preferred.has(region) ? 40 : 0) + (priority >= 0 ? 13 - priority : 0) +
        (devicesByExercise[exercise.id]?.length ?? 0) * 3 + difficulty + (groups.length - groups.indexOf(region)) / 10;
    };
    const ranked = candidates.map((exercise, index) => ({ exercise, index, score: rank(exercise) }))
      .sort((a, b) => b.score - a.score || (variant ? b.index - a.index : a.index - b.index))
      .map(({ exercise }) => exercise);
    const ordered = [];
    const repeats = [];
    for (const exercise of ranked) {
      const region = regionByExercise[exercise.id];
      if (regionsUsed.has(region)) repeats.push(exercise);
      else {
        ordered.push(exercise);
        regionsUsed.add(region);
      }
    }
    // Keep each selected region ahead of general work, even with a short time suggestion.
    const focus = Math.min(9, settings.regions.length);
    const count = settings.regionMode === "only" ? Math.max(focus, settings.level === "beginner" ? 2 : 3) :
      Math.max(focus, settings.level === "beginner" ? 4 : 5);
    const items = [...ordered, ...repeats].slice(0, count).map(exercise => {
      const timed = exercise.unit === "sec";
      const target = (timed ? recipe.hold + (exercise.base - 15) + levelBonus * 5 :
        recipe.reps + Math.max(-3, Math.min(3, exercise.base - 8)) + levelBonus) * (readiness === "light" ? 0.8 : 1);
      return { id: exercise.id, sets, target: Math.max(timed ? 5 : 1, Math.round(target)), weight: completedWeight(exercise, history) };
    });

    if (settings.minutes && items.length) {
      const budget = settings.minutes * 60;
      const required = Math.max(1, Math.min(focus, items.length));
      while (T.estimatedSeconds(items, rest) > budget) {
        const reducible = items.findLast(item => item.sets > 1);
        if (reducible) reducible.sets -= 1;
        else if (items.length > required) items.pop();
        else break;
      }
    }
    const estimatedSeconds = items.length ? T.estimatedSeconds(items, rest) : 0;
    const title = settings.regions.length === 1 ? `${regionNames[settings.regions[0]]}のトレーニング` :
      settings.regions.length ? "部位別トレーニング" : "全身トレーニング";
    const reason = items.length ?
      (settings.regionMode === "only" ? "選んだ部位の種目を組みました。" : `${goalNames[settings.primaryGoal]}を目的に種目を組みました。`) :
      "選んだ部位と器具に合う種目がありません。";
    return {
      title, reason, description: reason, readiness, equipment, devices: settings.devices,
      regions: settings.regions, regionMode: settings.regionMode, isRecovery: readiness === "light",
      minutes: Math.ceil(estimatedSeconds / 60), timeBudgetMinutes: settings.minutes, estimatedSeconds, rest, items,
    };
  }

  function readPreferences(value) {
    if (!value || !Array.isArray(value.weekdays) || !boundedInteger(value.weekdays.length, 2, 4) ||
        !value.weekdays.every(day => boundedInteger(day, 0, 6)) || new Set(value.weekdays).size !== value.weekdays.length ||
        !minutesChoices.includes(value.minutes) || !Object.hasOwn(T.labels.goal, value.goal) ||
        !Object.hasOwn(T.labels.equipment, value.equipment) || !Object.hasOwn(T.labels.level, value.level)) return null;
    return { goal: value.goal, equipment: value.equipment, level: value.level, minutes: value.minutes, weekdays: value.weekdays.slice().sort((a, b) => a - b) };
  }

  function makeProgram(id, startDay, values) {
    if (!values || !isId(id) || id.length > 120 || !parseDay(startDay)) return null;
    const modern = Object.hasOwn(values, "primaryGoal");
    const preferences = modern ? readCoachProfile(values) : readPreferences(values);
    if (!preferences) return null;
    const startWeekday = weekday(startDay);
    const offsets = preferences.weekdays.length ? preferences.weekdays.map(day => (day - startWeekday + 7) % 7).sort((a, b) => a - b) :
      Array.from({ length: preferences.days }, (_, index) => Math.floor(7 * index / preferences.days));
    const slots = Array.from({ length: 4 }, (_, weekIndex) => offsets.map((days, index) => ({
      id: `${id}:${weekIndex + 1}:${index}`,
      day: offset(startDay, weekIndex * 7 + days),
      week: weekIndex + 1,
      variant: (weekIndex * offsets.length + index) % 2 === 0 ? "A" : "B",
    }))).flat();
    const weekdays = preferences.weekdays.length ? preferences.weekdays : offsets.map(days => (startWeekday + days) % 7).sort((a, b) => a - b);
    return { id, startDay, ...preferences, weekdays, ...(modern ? { flexibleWeekdays: !preferences.weekdays.length || values.flexibleWeekdays === true } : {}), slots };
  }

  function readProgram(value) {
    const expected = value && makeProgram(value.id, value.startDay, value);
    if (!expected || !Array.isArray(value.slots) || value.slots.length !== expected.slots.length) return null;
    const originalSlots = new Map(expected.slots.map(slot => [slot.id, slot]));
    const ids = new Set();
    const occupiedDays = new Set();
    const slots = [];
    const endDay = offset(expected.startDay, 27);
    for (const entry of value.slots) {
      const slot = originalSlots.get(entry?.id);
      if (!slot || ids.has(slot.id) || !parseDay(entry.day) || entry.day < expected.startDay || entry.day > endDay ||
          entry.week !== slot.week || entry.variant !== slot.variant ||
          (entry.skipped != null && typeof entry.skipped !== "boolean") ||
          (!entry.skipped && occupiedDays.has(entry.day))) return null;
      ids.add(slot.id);
      if (!entry.skipped) occupiedDays.add(entry.day);
      slots.push({ ...slot, day: entry.day, ...(entry.skipped ? { skipped: true } : {}) });
    }
    const program = { ...expected, slots };
    if (!Array.isArray(value.autoChanges)) return program;
    const keys = new Set();
    const autoChanges = value.autoChanges.filter(change => {
      if (!change || typeof change.key !== "string" || !change.key || keys.has(change.key) || !ids.has(change.slotId) ||
          !parseDay(change.at) || !parseDay(change.day)) return false;
      const valid = change.kind === "move" ? parseDay(change.before) && parseDay(change.after) :
        ["target", "sets"].includes(change.kind) && Object.hasOwn(T.catalog, change.exerciseId) &&
        boundedInteger(change.before, 1, MAX_TARGET) && boundedInteger(change.after, 1, MAX_TARGET) &&
        Number.isFinite(change.weight) && change.weight >= 0;
      if (valid) keys.add(change.key);
      return valid;
    }).map(change => ({ ...change, reason: changeReason(change) }));
    return { ...program, autoChanges };
  }

  function reference(value) {
    if (!value) return {};
    const plan = isId(value.programId) && isId(value.slotId) ? { programId: value.programId, slotId: value.slotId } : {};
    const routine = isId(value.routineId) ? { routineId: value.routineId } : {};
    const planned = boundedInteger(value.plannedSetCount, 1, MAX_PLANNED_SETS) ? { plannedSetCount: value.plannedSetCount } : {};
    return { ...plan, ...routine, ...planned };
  }

  function slotRecord(program, slot, workouts) {
    return workouts.find(entry => entry.programId === program.id && entry.slotId === slot.id &&
      entry.items?.some(item => item.sets?.length));
  }

  function slotIsDraft(program, slot, draft) {
    return draft?.programId === program.id && draft?.slotId === slot.id;
  }

  function slotStatus(program, slot, workouts, today, draft) {
    if (slotRecord(program, slot, workouts)) return "recorded";
    if (slotIsDraft(program, slot, draft)) return "draft";
    if (slot.skipped) return "skipped";
    if (slot.day < today) return "missed";
    if (slot.day === today) return "today";
    return "planned";
  }

  function slotForToday(program, workouts, today) {
    return program?.slots.find(slot => slotStatus(program, slot, workouts, today) === "today") ?? null;
  }

  function alterSlot(program, slotId, workouts, draft, today, nextDay) {
    const slot = program?.slots.find(entry => entry.id === slotId);
    if (!slot || slot.skipped || slotRecord(program, slot, workouts) || slotIsDraft(program, slot, draft)) return null;
    if (nextDay !== undefined) {
      const end = offset(program.startDay, 27);
      if (!parseDay(nextDay) || nextDay < today || nextDay < program.startDay || nextDay > end ||
          program.slots.some(entry => entry.id !== slotId && !entry.skipped && entry.day === nextDay)) return null;
    }
    return {
      ...program,
      slots: program.slots.map(entry => entry.id === slotId
        ? nextDay === undefined ? { ...entry, skipped: true } : { ...entry, day: nextDay }
        : entry),
    };
  }

  function programSession(program, slot, options, workouts, now = new Date()) {
    const modern = Boolean(program.primaryGoal);
    const plan = modern ? buildToday(program, { ...options, variant: slot.variant }, workouts, now) :
      T.plan({ ...program, ...options }, options?.readiness, workouts, now, slot.variant);
    const items = plan.items.map(item => {
      let sets = slot.week === 4 ? Math.max(1, item.sets - 1) : item.sets;
      let target = item.target;
      for (const change of program.autoChanges ?? []) {
        if (change.undone || change.exerciseId !== item.id || change.weight !== item.weight) continue;
        const earlierSlot = program.slots.find(entry => entry.id === change.slotId);
        if (change.slotId !== slot.id && !(earlierSlot && earlierSlot.day < slot.day && slotRecord(program, earlierSlot, workouts))) continue;
        if (change.kind === "target" && plan.readiness !== "light") target = change.after;
        if (change.kind === "sets") sets = Math.min(sets, change.after);
      }
      return { ...item, target, sets };
    });
    const estimatedSeconds = items.length ? T.estimatedSeconds(items, plan.rest) : 0;
    if (modern) {
      return { ...plan, items, estimatedSeconds, minutes: Math.ceil(estimatedSeconds / 60), programId: program.id, slotId: slot.id };
    }
    const title = plan.timeBudgetMinutes === 5 ? "5分メニュー" : plan.isRecovery ? "軽めの全身トレーニング" : `全身トレーニング ${slot.variant}`;
    return {
      ...plan, title, items, estimatedSeconds, minutes: Math.ceil(estimatedSeconds / 60),
      reason: slot.week === 4 && !plan.isRecovery && plan.timeBudgetMinutes !== 5 ? "4週目はセット数を抑えます。" : plan.reason,
      programId: program.id, slotId: slot.id,
    };
  }

  function changeReason(change) {
    if (change.kind === "move") return "未実施のトレーニングを次の空き日に移しました。";
    const exercise = T.catalog[change.exerciseId];
    if (change.kind === "sets") return `${exercise.name}は目安に届かないか、きつい回が2回続いたため、次回を${change.after}セットにしました。`;
    const increment = exercise.unit === "sec" ? "5秒" : "1回";
    return `${exercise.name}は同じ重量で2回続けて全セットを余裕をもって達成したため、次回の目安を${increment}増やしました。`;
  }

  function setResult(exercise, set) {
    const value = exercise.unit === "sec" ? set?.seconds : set?.reps;
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function evidenceByExercise(workouts) {
    const evidence = new Map();
    for (const workout of workouts) {
      const considered = new Set();
      for (const item of workout.items ?? []) {
        const exercise = T.catalog[item.id];
        if (!exercise || considered.has(item.id) || (evidence.get(item.id)?.length ?? 0) >= 2 ||
            !Array.isArray(item.sets) || !item.sets.length) continue;
        const sets = item.sets.filter(set => setResult(exercise, set));
        if (!sets.length) continue;
        const planned = item.planned;
        const hasTarget = boundedInteger(planned?.sets, 1, MAX_TARGET) && boundedInteger(planned?.target, 1, MAX_TARGET);
        const attempted = hasTarget ? sets.slice(0, planned.sets) : sets;
        const weight = exercise.load ? (attempted[0].weight ?? 0) : 0;
        const sameWeight = attempted.every(set => !exercise.load || (set.weight ?? 0) === weight);
        const effort = set => set.effort || workout.effort || workout.difficulty;
        const complete = hasTarget && attempted.length === planned.sets && attempted.every(set => setResult(exercise, set) >= planned.target);
        const attempt = {
          id: workout.id, weight, coveredSets: attempted.length,
          minimum: attempted.reduce((minimum, set) => Math.min(minimum, setResult(exercise, set)), Infinity),
          easy: complete && sameWeight && attempted.every(set => effort(set) === "easy"),
          hard: (hasTarget && !complete) || attempted.some(set => ["hard", "heavy"].includes(effort(set))),
        };
        const history = evidence.get(item.id) ?? [];
        evidence.set(item.id, [...history, attempt]);
        considered.add(item.id);
      }
    }
    return evidence;
  }

  function scheduleWeek(program, profile, workouts = [], runs = [], today = T.localDate(), draft = null) {
    if (!program || !parseDay(today)) return { program, changes: [] };
    const endDay = offset(today, 6);
    const pastLimit = offset(today, -7);
    const changes = [];
    let updated = program;
    const known = new Set((program.autoChanges ?? []).map(change => change.key));
    const add = change => {
      const entry = { ...change, at: today, reason: changeReason(change) };
      changes.push(entry);
      known.add(entry.key);
      updated = { ...updated, autoChanges: [...(updated.autoChanges ?? []), entry] };
    };
    const existingMove = (program.autoChanges ?? []).some(change => change.kind === "move" && change.at >= pastLimit && change.at <= endDay);
    if (!existingMove) {
      const missed = program.slots.filter(slot => slot.day >= pastLimit && slotStatus(program, slot, workouts, today, draft) === "missed" &&
        !known.has(JSON.stringify(["move", slot.id]))).sort((a, b) => b.day.localeCompare(a.day))[0];
      const occupied = new Set([...workouts, ...runs, ...(draft ? [draft] : [])].map(T.activityDay));
      const freeDays = Array.from({ length: 7 }, (_, index) => offset(today, index))
        .filter(day => !occupied.has(day));
      for (const day of missed ? freeDays : []) {
        const moved = alterSlot(updated, missed.id, workouts, draft, today, day);
        if (!moved) continue;
        updated = moved;
        add({ kind: "move", slotId: missed.id, day, before: missed.day, after: day, key: JSON.stringify(["move", missed.id]) });
        break;
      }
    }
    const eligible = updated.slots.filter(slot => slot.day >= today && slot.day <= endDay &&
      ["today", "planned"].includes(slotStatus(updated, slot, workouts, today, draft))).sort((a, b) => a.day.localeCompare(b.day));
    const evidence = evidenceByExercise(chronological(workouts, today));
    for (const [exerciseId, [latest, previous]] of evidence) {
      if (!latest?.id || !previous?.id || latest.id === previous.id) continue;
      const progress = latest.easy && previous.easy && latest.weight === previous.weight;
      const reduce = latest.hard && previous.hard;
      if (!progress && !reduce) continue;
      const kind = progress ? "target" : "sets";
      const key = JSON.stringify([kind, exerciseId, previous.id, latest.id]);
      if (known.has(key)) continue;
      for (const slot of eligible) {
        const plan = programSession(updated, slot, {}, workouts, dateAnchor(slot.day));
        const item = plan.items.find(item => item.id === exerciseId);
        if (!item || (progress && (item.weight !== latest.weight ||
            [latest, previous].some(attempt => attempt.coveredSets < item.sets || attempt.minimum < item.target)))) continue;
        const step = T.catalog[exerciseId].unit === "sec" ? 5 : 1;
        const before = progress ? item.target : item.sets;
        const after = progress ? Math.min(MAX_TARGET, before + step) : Math.max(1, before - 1);
        if (before === after) break;
        add({ kind, key, slotId: slot.id, day: slot.day, exerciseId, weight: item.weight, before, after });
        break;
      }
    }
    return { program: updated, changes };
  }

  function undoWeek(program, changes, draft = null, workouts = []) {
    if (!program?.autoChanges?.length || !changes?.length) return program;
    const requested = new Set(changes.map(change => change.key));
    const remove = new Set();
    let slots = program.slots;
    for (const change of program.autoChanges.slice().reverse()) {
      if (change.undone || !requested.has(change.key)) continue;
      const slot = slots.find(entry => entry.id === change.slotId);
      if (!slot || slot.skipped || slotIsDraft(program, slot, draft) || slotRecord(program, slot, workouts)) continue;
      if (change.kind === "move") {
        if (slot.day !== change.after || slots.some(entry => entry.id !== slot.id && !entry.skipped && entry.day === change.before)) continue;
        slots = slots.map(entry => entry.id === slot.id ? { ...entry, day: change.before } : entry);
      }
      remove.add(change.key);
    }
    if (!remove.size) return program;
    return { ...program, slots, autoChanges: program.autoChanges.map(change => remove.has(change.key) ? { ...change, undone: true } : change) };
  }

  function weeklyReport(profile, program, workouts = [], runs = [], today = T.localDate()) {
    const startDay = offset(today, -weekday(today));
    const endDay = offset(startDay, 6);
    const thisWeek = day => day >= startDay && day <= endDay;
    const relevantSlots = program?.slots.filter(slot => !slot.skipped && thisWeek(slot.day)) ?? [];
    const orderedWorkouts = chronological(workouts, today).reverse();
    const weeklyWorkouts = orderedWorkouts.filter(workout => thisWeek(T.activityDay(workout)));
    const regionSets = Object.entries(regionNames).map(([id, name]) => ({ id, name, sets: 0 }));
    const previous = new Map();
    const gains = new Map();
    let actualSets = 0;
    for (const workout of orderedWorkouts) {
      const inWeek = thisWeek(T.activityDay(workout));
      const results = new Map();
      for (const item of workout.items ?? []) {
        const exercise = T.catalog[item.id];
        if (!exercise) continue;
        for (const set of item.sets ?? []) {
          const result = setResult(exercise, set);
          if (!result) continue;
          const weight = exercise.load ? (set.weight ?? 0) : 0;
          const key = `${item.id}:${weight}`;
          if ((results.get(key)?.current ?? 0) < result) {
            results.set(key, { id: item.id, name: exercise.name, weight, current: result, unit: exercise.unit === "sec" ? "秒" : "回" });
          }
          if (inWeek) {
            actualSets += 1;
            const region = regionSets.find(region => region.id === regionByExercise[item.id]);
            if (region) region.sets += 1;
          }
        }
      }
      for (const [key, result] of results) {
        const prior = previous.get(key);
        if (inWeek && prior && result.current > prior) {
          const base = gains.get(key)?.previous ?? prior;
          gains.set(key, { ...result, previous: base, delta: result.current - base, day: T.activityDay(workout) });
        }
        previous.set(key, Math.max(prior || 0, result.current));
      }
    }
    const plannedSets = relevantSlots.reduce((sets, slot) => {
      const record = slotRecord(program, slot, workouts);
      if (Number.isSafeInteger(record?.plannedSetCount)) return sets + record.plannedSetCount;
      return sets + programSession(program, slot, {}, workouts, dateAnchor(slot.day)).items.reduce((count, item) => count + item.sets, 0);
    }, 0);
    return {
      startDay, endDay, plannedSessions: relevantSlots.length, actualSessions: weeklyWorkouts.length,
      actualRuns: runs.filter(run => thisWeek(T.activityDay(run)) && T.activityDay(run) <= today).length,
      plannedSets, actualSets, regionSets, improvements: [...gains.values()],
      changes: (program?.autoChanges ?? []).filter(change => !change.undone && (thisWeek(change.day) || thisWeek(change.at))),
    };
  }

  function equipmentFor(items) {
    const levels = ["body", "dumbbell", "gym"];
    return levels[Math.max(...items.map(item => levels.indexOf(T.catalog[item.id].equipment)))];
  }

  function readItems(items) {
    if (!Array.isArray(items) || !boundedInteger(items.length, 1, MAX_ITEMS)) return null;
    const result = [];
    for (const item of items) {
      if (!item || !Object.hasOwn(T.catalog, item.id) || !boundedInteger(item.sets, 1, MAX_SETS) ||
          !boundedInteger(item.target, 1, MAX_TARGET) ||
          (T.catalog[item.id].load && (!Number.isFinite(item.weight) || item.weight < 0 || item.weight > 500 ||
            Math.abs(item.weight * 10 - Math.round(item.weight * 10)) > 1e-7))) return null;
      result.push({ id: item.id, sets: item.sets, target: item.target, weight: T.catalog[item.id].load ? item.weight : 0 });
    }
    return result;
  }

  function readRoutine(value) {
    if (!value || !isId(value.id) || typeof value.name !== "string" || !value.name.trim() ||
        value.name.trim().length > 60 || !secondsChoices.includes(value.rest)) return null;
    const items = readItems(value.items);
    if (!items) return null;
    return { id: value.id, name: value.name.trim(), equipment: equipmentFor(items), rest: value.rest, items };
  }

  function readRoutines(value) {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > MAX_ROUTINES) return null;
    const result = [];
    const ids = new Set();
    for (const item of value) {
      const routine = readRoutine(item);
      if (!routine || ids.has(routine.id)) return null;
      ids.add(routine.id);
      result.push(routine);
    }
    return result;
  }

  function routineSession(routine, short = false) {
    const rest = short ? Math.min(routine.rest, 45) : routine.rest;
    const items = (short ? routine.items.slice(0, 2) : routine.items).map(item => ({ ...item, sets: short ? 1 : item.sets }));
    if (short) T.shortenToFit(items, 5 * 60, rest);
    return {
      title: short ? `${routine.name} · 5分` : routine.name, items, rest, readiness: short ? "light" : "normal",
      equipment: equipmentFor(items), estimatedSeconds: T.estimatedSeconds(items, rest), routineId: routine.id,
    };
  }

  function fromWorkout(entry, id, name = entry?.title || "前回の筋トレ") {
    if (!entry || !Array.isArray(entry.items)) return null;
    const items = [];
    for (const item of entry.items ?? []) {
      if (!item || !Object.hasOwn(T.catalog, item.id) || !Array.isArray(item.sets)) continue;
      const exercise = T.catalog[item.id];
      const field = exercise.unit === "sec" ? "seconds" : "reps";
      const sets = item.sets.filter(set => boundedInteger(set?.[field], 1, MAX_TARGET));
      const last = sets.at(-1);
      if (!last) continue;
      const weight = exercise.load && Number.isFinite(last.weight) ? Math.min(500, Math.max(0, Math.round(last.weight * 10) / 10)) : 0;
      items.push({ id: item.id, sets: Math.min(sets.length, MAX_SETS), target: last[field], weight });
      if (items.length === MAX_ITEMS) break;
    }
    const title = typeof name === "string" ? name.trim().slice(0, 60) : "";
    return readRoutine({ id, name: title || "前回の筋トレ", rest: secondsChoices.includes(entry.rest) ? entry.rest : 60, items });
  }

  const coach = Object.freeze({
    MAX_ROUTINES, MAX_ITEMS, MAX_SETS, MAX_TARGET, alterSlot, fromWorkout, makeProgram, minutesChoices, nextMonday,
    offset, programSession, readPreferences, readProgram, readRoutine, readRoutines, reference, routineSession,
    secondsChoices, slotForToday, slotRecord, slotStatus, goalNames, regionNames, deviceNames,
    availableExercises, buildToday, equipmentLabel, readCoachProfile, scheduleWeek, undoWeek, weeklyReport,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = coach;
  else globalThis.RepLiftCoach = coach;
})();
