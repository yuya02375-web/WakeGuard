(function () {
  "use strict";

  const node = typeof module !== "undefined" && module.exports;
  const T = node ? require("./training.js") : globalThis.Training;
  const nodeRecords = node ? require("./records.js") : null;
  const MAX_ROUTINES = 32;
  const MAX_ITEMS = 12;
  const MAX_SETS = 30;
  const MAX_TARGET = 9999;
  const MAX_PLANNED_SETS = MAX_ITEMS * MAX_SETS;
  const secondsChoices = [0, 15, 30, 45, 60, 90, 120, 150, 180, 240, 300];
  const minutesChoices = [10, 20, 30, 45];
  const goalNames = Object.freeze({
    strength: "筋力", hypertrophy: "筋肉量", tone: "引き締め", endurance: "筋持久力",
    fitness: "体力づくり", mobility: "動きやすさ", running: "ランの補強", habit: "運動習慣",
  });
  const { regionNames, deviceNames } = T;
  const legacyGymDevices = ["dumbbell", "legPress", "latPulldown", "chestPress", "legCurl"];
  const originalIds = new Set(Object.keys(T.catalog).slice(0, 25));
  const courseModes = Object.freeze({ strength: "筋トレ中心", run: "ラン中心", hybrid: "筋トレとラン" });
  const routineModes = ["straight", "alternating", "circuit", "emom"];
  const levels = { beginner: 0, regular: 1, advanced: 2 };
  const exerciseRegion = id => T.catalog[id]?.region ?? "";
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
    const legacyDevices = settings.equipment === "gym" ? legacyGymDevices :
      settings.equipment === "dumbbell" ? ["dumbbell"] : [];
    const devices = Array.isArray(values?.devices) ? readChoices(values.devices, deviceNames) : legacyDevices;
    const weekdays = Array.isArray(values?.weekdays) ? [...new Set(values.weekdays.filter(day => boundedInteger(day, 0, 6)))].sort((a, b) => a - b) : [];
    const days = weekdays.length || (boundedInteger(values?.days, 1, 7) ? values.days : settings.days);
    const course = [4, 8, 12].includes(values?.weeks) || Object.hasOwn(courseModes, values?.mode);
    return {
      primaryGoal, secondaryGoal: Object.hasOwn(goalNames, values?.secondaryGoal) && values.secondaryGoal !== primaryGoal ? values.secondaryGoal : null,
      regions: readChoices(values?.regions, regionNames), regionMode: values?.regionMode === "only" ? "only" : "prefer",
      devices, days, weekdays, minutes: Number.isSafeInteger(values?.minutes) && values.minutes > 0 ? values.minutes : null,
      level: Object.hasOwn(T.labels.level, values?.level) ? values.level : settings.level,
      ...(course ? {
        weeks: [4, 8, 12].includes(values.weeks) ? values.weeks : 8,
        mode: Object.hasOwn(courseModes, values.mode) ? values.mode : "strength",
        goalTarget: readGoalTarget(values.goalTarget),
        secondaryTarget: readGoalTarget(values.secondaryTarget),
        weights: readWeights(values.weights, devices),
      } : {}),
    };
  }

  function readGoalTarget(goal) {
    if (!goal || !["reps", "seconds", "weight", "distance", "frequency"].includes(goal.kind)) return null;
    const value = Number(goal.value);
    const exercise = T.catalog[goal.exerciseId];
    if (["reps", "seconds", "weight"].includes(goal.kind) && (!exercise || exercise.mobility || (goal.kind === "weight" && !exercise.load))) return null;
    if (goal.kind === "weight" && !validWeight(value)) return null;
    if (goal.kind === "weight" && value === 0) return null;
    if (goal.kind === "reps" && (!boundedInteger(value, 1, MAX_TARGET) || exercise.unit !== "reps")) return null;
    if (goal.kind === "seconds" && (!boundedInteger(value, 1, MAX_TARGET) || exercise.unit !== "sec")) return null;
    if (goal.kind === "frequency" && !boundedInteger(value, 1, 7)) return null;
    if (goal.kind === "distance" && !boundedInteger(value, 100, 500000)) return null;
    const weight = Number(goal.weight);
    if (goal.kind === "reps" && exercise.load && goal.weight != null && !validWeight(weight)) return null;
    return {
      kind: goal.kind, value,
      ...(["reps", "seconds", "weight"].includes(goal.kind) ? { exerciseId: exercise.id } : {}),
      ...(goal.kind === "reps" && exercise.load && goal.weight != null ? { weight } : {}),
    };
  }

  function goalAvailable(goal, profile, options = {}) {
    if (!goal || goal.kind === "frequency") return true;
    if (goal.kind === "distance") return profile?.mode !== "strength";
    return profile?.mode !== "run" && availableExercises(profile, options).some(exercise => exercise.id === goal.exerciseId);
  }

  function validWeight(value) {
    return Number.isFinite(value) && value >= 0 && value <= 500 && Math.abs(value * 10 - Math.round(value * 10)) <= 1e-7;
  }

  function readWeights(value, devices) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(devices.flatMap(id => {
      const values = value[id];
      if (!Array.isArray(values)) return [];
      const weights = [...new Set(values.filter(weight => validWeight(weight) && weight > 0))].sort((a, b) => a - b);
      return weights.length ? [[id, weights]] : [];
    }));
  }

  function readPlaces(rows) {
    if (rows == null) return [];
    if (!Array.isArray(rows) || rows.length > 24) return null;
    const ids = new Set();
    const places = [];
    for (const row of rows) {
      const name = typeof row?.name === "string" ? row.name.trim() : "";
      if (!isId(row?.id) || ids.has(row.id) || !name || name.length > 40 ||
          !Array.isArray(row.devices) || !row.devices.every(id => Object.hasOwn(deviceNames, id))) return null;
      const devices = readChoices(row.devices, deviceNames);
      places.push({ id: row.id, name, devices, weights: readWeights(row.weights, devices) });
      ids.add(row.id);
    }
    return places;
  }

  function placeOptions(place) {
    const valid = place && readPlaces([place])?.[0];
    return valid ? { placeId: valid.id, devices: valid.devices, weights: valid.weights, expandedCatalog: true } : {};
  }

  function availableExercises(profile, options = {}) {
    const settings = readCoachProfile({ ...profile, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) }, profile);
    const excluded = readChoices(options.excludedRegions ?? profile?.excludedRegions, regionNames);
    const includeMobility = options.includeMobility === true;
    return Object.values(T.catalog).filter(exercise =>
      (!exercise.mobility || includeMobility) && exercise.devices.every(device => settings.devices.includes(device)) &&
      !excluded.includes(exercise.region) &&
      (settings.regionMode !== "only" || settings.regions.includes(exercise.region)));
  }

  function equipmentLabel(id) {
    return T.catalog[id]?.devices.map(device => deviceNames[device]).join("・") || "器具なし";
  }

  function substitutions(id, profile, options = {}) {
    const exercise = T.catalog[id];
    if (!exercise) return [];
    const settings = readCoachProfile({ ...profile, ...options }, profile);
    const rank = candidate => (candidate.unit === exercise.unit ? 8 : 0) + (candidate.unilateral === exercise.unilateral ? 4 : 0) +
      (candidate.diagram === exercise.diagram ? 3 : 0) + (levels[candidate.difficulty] <= levels[settings.level] ? 2 : 0);
    return availableExercises(profile, options).filter(candidate => candidate.id !== id && candidate.region === exercise.region && Boolean(candidate.mobility) === Boolean(exercise.mobility))
      .sort((a, b) => rank(b) - rank(a));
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
        const set = item.sets?.findLast(T.workingSet);
        if (set && Number.isFinite(set.weight) && set.weight >= 0) return set.weight;
      }
    }
    return 0;
  }

  function regionHistory(workouts, today = T.localDate()) {
    const weekStart = offset(today, -6);
    const recentStart = offset(today, -1);
    const rows = Object.fromEntries(Object.entries(regionNames).map(([id, name]) =>
      [id, { id, name, week: 0, recent: 0, last: "", hard: false }]));
    for (const entry of workouts) {
      const day = T.activityDay(entry);
      if (!day || day > today || day < weekStart) continue;
      for (const item of entry.items ?? []) {
        const exercise = T.catalog[item.id];
        const row = rows[exercise?.region];
        if (!row || exercise.mobility) continue;
        const sets = (item.sets ?? []).filter(T.workingSet);
        if (!sets.length) continue;
        row.week += sets.length;
        if (day > row.last) row.last = day;
        if (day >= recentStart) {
          row.recent += sets.length;
          row.hard ||= sets.some(set => set.effort === "hard" || set.reserve === 0);
        }
      }
    }
    return rows;
  }

  function buildToday(profile, options = {}, workouts = [], now = new Date()) {
    const settings = readCoachProfile({ ...profile, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) }, profile);
    const readiness = Object.hasOwn(T.labels.readiness, options.readiness) ? options.readiness : "normal";
    const mobilityGoal = settings.primaryGoal === "mobility";
    const expanded = Boolean(settings.weeks || options.expandedCatalog || mobilityGoal);
    const goalItemId = settings.goalTarget?.exerciseId;
    const secondaryId = settings.secondaryTarget?.exerciseId;
    const candidates = availableExercises(settings, { ...options, includeMobility: mobilityGoal }).filter(exercise =>
      (!exercise.custom || [goalItemId, secondaryId].includes(exercise.id)) &&
      (mobilityGoal ? exercise.mobility : !exercise.mobility) && (expanded || originalIds.has(exercise.id)));
    const recipe = prescriptions[settings.primaryGoal];
    const history = chronological(workouts, T.localDate(now));
    const equipment = settings.devices.some(device => device !== "dumbbell" && device !== "bench") ? "gym" :
      settings.devices.includes("dumbbell") ? "dumbbell" : "body";
    const levelBonus = { beginner: 0, regular: 1, advanced: 2 }[settings.level];
    const rest = mobilityGoal ? 0 : readiness === "light" ? Math.min(recipe.rest, 60) : recipe.rest;
    const sets = mobilityGoal ? 1 : readiness === "light" ? Math.max(1, recipe.sets - 1) :
      settings.level === "beginner" ? Math.max(1, recipe.sets - 1) : recipe.sets;
    const secondary = secondaryChoices[settings.secondaryGoal] ?? [];
    const preferred = new Set(settings.regions);
    const regionsUsed = new Set();
    const variant = options.variant === "B";
    const weights = readWeights(options.weights ?? settings.weights, settings.devices);
    const groups = variant ? ["back", "glutes", "core", "chest", "quads", "hamstrings", "shoulders", "calves", "arms"] :
      ["quads", "chest", "back", "core", "glutes", "shoulders", "hamstrings", "arms", "calves"];
    const loads = options.balanceRecent && !mobilityGoal ? regionHistory(history, T.localDate(now)) : {};
    const rank = exercise => {
      const region = exercise.region;
      const load = loads[region];
      const penalty = load ? Math.min(20, load.recent * 3 + (load.hard ? 6 : 0) + load.week / 4) : 0;
      const priority = secondary.indexOf(exercise.id);
      const difficulty = settings.level === "beginner" && exercise.id === "kneePushup" ? 2 : 0;
      const mobility = settings.primaryGoal === "mobility" && exercise.unit === "sec" ? 2 : 0;
      const mismatchedLevel = expanded && levels[exercise.difficulty] > levels[settings.level] + 1 ? 16 : 0;
      return (exercise.id === goalItemId ? 100 : exercise.id === secondaryId ? 85 : 0) + (preferred.has(region) ? 40 : 0) + (priority >= 0 ? 13 - priority : 0) +
        exercise.devices.length * 3 + difficulty + mobility - penalty - mismatchedLevel + (groups.length - groups.indexOf(region)) / 10;
    };
    const ranked = candidates.map((exercise, index) => ({ exercise, index, score: rank(exercise) }))
      .sort((a, b) => b.score - a.score || (variant ? b.index - a.index : a.index - b.index))
      .map(({ exercise }) => exercise);
    const ordered = [];
    const repeats = [];
    for (const exercise of ranked) {
      const region = exercise.region;
      if (regionsUsed.has(region)) repeats.push(exercise);
      else {
        ordered.push(exercise);
        regionsUsed.add(region);
      }
    }
    // Keep each selected region ahead of general work, even with a short time suggestion.
    const focusItems = ordered.filter(exercise => preferred.has(exercise.region));
    const focus = focusItems.length;
    const count = settings.regionMode === "only" ? Math.max(focus, settings.level === "beginner" ? 2 : 3) :
      Math.max(focus, settings.level === "beginner" ? 4 : 5);
    const goals = [goalItemId, secondaryId].filter(Boolean);
    const goalItems = goals.map(id => ranked.find(exercise => exercise.id === id)).filter(Boolean);
    const requiredItems = [...new Set([...goalItems, ...focusItems.filter(exercise =>
      !goalItems.some(goal => goal.region === exercise.region))])];
    const items = [...new Set([...requiredItems, ...ordered, ...repeats])]
      .slice(0, Math.max(count, requiredItems.length)).map(exercise => {
      const timed = exercise.unit === "sec";
      const startingTarget = timed ? recipe.hold + (exercise.base - 15) + levelBonus * 5 :
        recipe.reps + Math.max(-3, Math.min(3, exercise.base - 8)) + levelBonus;
      const previousWeight = completedWeight(exercise, history);
      const availableWeights = exercise.load ? weights[exercise.devices[0]] : null;
      const weight = availableWeights?.length && previousWeight > 0 ?
        availableWeights.filter(value => value <= previousWeight).at(-1) ?? 0 : previousWeight;
      const baselineHistory = profile?.startDay ? history.filter(entry => T.activityDay(entry) < profile.startDay) : history;
      const recentItem = expanded && baselineHistory.map(entry => entry.items?.find(item =>
        exercise.id === item.id && item.sets?.some(set => T.workingSet(set) && (set.weight ?? 0) === weight))).find(Boolean);
      const recentRecord = recentItem?.sets?.findLast(set => T.workingSet(set) && (set.weight ?? 0) === weight);
      const provenTarget = recentRecord && (!exercise.unilateral || exercise.unit === "sec" || (recentRecord.left != null && recentRecord.right != null)) ?
        T.setValue(recentRecord, exercise) : 0;
      const baseTarget = exercise.mobility ? exercise.base : provenTarget || startingTarget;
      const target = Math.min(MAX_TARGET, Math.max(timed ? 5 : 1, Math.round(baseTarget * (readiness === "light" ? 0.8 : 1))));
      const reduce = loads[exercise.region]?.hard && readiness !== "light";
      return { id: exercise.id, sets: reduce ? Math.max(1, sets - 1) : sets, target, weight, ...(expanded ? {
        targetMin: target, targetMax: Math.min(MAX_TARGET, target + (timed ? 10 : 2)),
        ...(exercise.unilateral ? { unilateral: true } : {}),
      } : {}) };
    });

    if (settings.minutes && items.length) {
      const budget = settings.minutes * 60;
      const required = Math.max(1, Math.min(requiredItems.length, items.length));
      while (T.estimatedSeconds(items, rest) > budget) {
        const reducible = items.findLast(item => item.sets > 1);
        if (reducible) reducible.sets -= 1;
        else if (items.length > required) items.pop();
        else break;
      }
    }
    const estimatedSeconds = items.length ? T.estimatedSeconds(items, rest) : 0;
    const title = mobilityGoal ? "ストレッチ・準備運動" : settings.regions.length === 1 ? `${regionNames[settings.regions[0]]}のトレーニング` :
      settings.regions.length ? "部位別トレーニング" : "全身トレーニング";
    const reason = items.length ?
      (settings.regionMode === "only" ? "選んだ部位の種目を組みました。" : `${goalNames[settings.primaryGoal]}を目的に種目を組みました。`) :
      "選んだ部位と器具に合う種目がありません。";
    return {
      title, reason, description: reason, readiness, equipment, devices: settings.devices,
      regions: settings.regions, regionMode: settings.regionMode, isRecovery: readiness === "light",
      ...(expanded ? { weights } : {}),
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

  function readRunPlan(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const meters = value.goalMeters == null ? null : Number(value.goalMeters);
    const seconds = value.goalSeconds == null ? null : Number(value.goalSeconds);
    const pace = value.goalPaceSeconds ?? value.paceTargetSeconds ?? null;
    if (meters != null && !boundedInteger(meters, 100, 500000) || seconds != null && !boundedInteger(seconds, 1, 86400) ||
        pace != null && !boundedInteger(pace, 120, 1800)) return null;
    const intervalPlan = value.intervalPlan ?? null;
    if (intervalPlan && (!Array.isArray(intervalPlan.steps) || !boundedInteger(intervalPlan.steps.length, 1, 12) ||
        !boundedInteger(intervalPlan.rounds, 1, 20) || !intervalPlan.steps.every(step =>
          ["run", "walk"].includes(step?.type) && boundedInteger(step.seconds, 5, 3600)))) return null;
    return { goalMeters: meters, goalSeconds: seconds, goalPaceSeconds: pace,
      ...(["outdoor", "treadmill", "manual"].includes(value.mode) ? { mode: value.mode } : {}),
      intervalPlan: intervalPlan && { rounds: intervalPlan.rounds, steps: intervalPlan.steps.map(({ type, seconds }) => ({ type, seconds })) } };
  }

  function sameRunPlan(left, right) {
    return JSON.stringify(readRunPlan(left)) === JSON.stringify(readRunPlan(right));
  }

  function legacyRunForCourse(preferences, weekIndex, order) {
    const distance = preferences.goalTarget?.kind === "distance" ? preferences.goalTarget.value : null;
    const finalWeek = weekIndex === preferences.weeks - 1;
    const minutes = preferences.minutes ?? 20;
    if (distance && finalWeek) return readRunPlan({ goalMeters: Math.max(100, distance) });
    if (preferences.level === "beginner" || order % 2 === 0) {
      const rounds = Math.max(1, Math.min(20, Math.round(minutes / 2)));
      return readRunPlan({ intervalPlan: { steps: [{ type: "run", seconds: 60 }, { type: "walk", seconds: 60 }], rounds } });
    }
    return readRunPlan({ goalSeconds: Math.min(86400, minutes * 60) });
  }

  const runningStages = [[60, 5], [90, 5], [120, 5], [180, 4], [300, 3]];
  const continuousStart = 15 * 60;

  function intervalStage(index) {
    const [seconds, rounds] = index < 0 ? [60, 4] : runningStages[index];
    return readRunPlan({ intervalPlan: { steps: [{ type: "run", seconds }, { type: "walk", seconds: 60 }], rounds } });
  }

  function runningGoalCap(program) {
    return [program.goalTarget, program.secondaryTarget].find(goal => goal?.kind === "distance")?.value ?? 500000;
  }

  function continuousDistance(entries, program) {
    if (entries.length < 2) return null;
    const distances = entries.slice(0, 2).map(entry => {
      if (entry.source !== "gps" || entry.intervalPlan || !Number.isFinite(entry.distance) || entry.distance < 0.1) return 0;
      const segments = T.readRunEvidence(entry.runEvidence)?.segments;
      if (!segments) return !entry.edited && Array.isArray(entry.lapSeconds) && entry.lapSeconds.length
        ? Math.round(entry.distance * 1000) : 0;
      const first = segments[0];
      const last = segments.at(-1);
      return first && last && first[0] <= 15000 && first[4] === last[4] &&
        last[3] / 1000 >= Math.round(entry.distance * 1000) - 1 ? Math.round(entry.distance * 1000) : 0;
    });
    if (!distances.every(distance => distance >= 100)) return null;
    return readRunPlan({ goalMeters: Math.min(runningGoalCap(program), ...distances) });
  }

  function initialRunPlan(preferences, runs = [], day = T.localDate()) {
    const eligible = chronological(runs, day).filter(run => T.activityDay(run) >= offset(day, -28) &&
      !run.intervalPlan && run.effort !== "hard" && boundedInteger(run.duration, continuousStart, 86400));
    const measured = continuousDistance(eligible, preferences);
    if (measured) return measured;
    if (eligible.length) return readRunPlan({ goalSeconds: Math.min(continuousStart, eligible[0].duration) });
    return intervalStage(0);
  }

  function makeProgram(id, startDay, values, runs = [], legacy = false) {
    if (!values || !isId(id) || id.length > 120 || !parseDay(startDay)) return null;
    const modern = Object.hasOwn(values, "primaryGoal");
    const preferences = modern ? readCoachProfile(values) : readPreferences(values);
    if (!preferences) return null;
    const startWeekday = weekday(startDay);
    const offsets = preferences.weekdays.length ? preferences.weekdays.map(day => (day - startWeekday + 7) % 7).sort((a, b) => a - b) :
      Array.from({ length: preferences.days }, (_, index) => Math.floor(7 * index / preferences.days));
    const run = preferences.weeks && preferences.mode !== "strength" && !legacy ? initialRunPlan(preferences, runs, startDay) : null;
    const slots = Array.from({ length: preferences.weeks ?? 4 }, (_, weekIndex) => offsets.map((days, index) => {
      const order = weekIndex * offsets.length + index;
      const kind = preferences.mode === "run" || (preferences.mode === "hybrid" && order % 2 === 1) ? "run" : "strength";
      const strengthOrder = preferences.mode === "hybrid" && kind === "strength" && !legacy ? Math.floor(order / 2) : order;
      return {
        id: `${id}:${weekIndex + 1}:${index}`, day: offset(startDay, weekIndex * 7 + days), week: weekIndex + 1,
        variant: strengthOrder % 2 === 0 ? "A" : "B",
        ...(preferences.weeks ? { kind, ...(kind === "run" ? (legacy ? { run: legacyRunForCourse(preferences, weekIndex, order) } : { run, runAuto: true }) : {}) } : {}),
      };
    })).flat();
    const weekdays = preferences.weekdays.length ? preferences.weekdays : offsets.map(days => (startWeekday + days) % 7).sort((a, b) => a - b);
    return { id, startDay, ...preferences, weekdays, ...(modern ? { flexibleWeekdays: !preferences.weekdays.length || values.flexibleWeekdays === true } : {}),
      ...(preferences.weeks && !legacy ? { plannerVersion: 2 } : {}),
      ...(validGoalSetAt(values.goalSetAt) ? { goalSetAt: values.goalSetAt } : {}),
      ...(validGoalSetAt(values.secondaryGoalSetAt) ? { secondaryGoalSetAt: values.secondaryGoalSetAt } : {}),
      ...(preferences.weeks ? { restDays: [] } : {}), slots };
  }

  function programEnd(program) {
    return offset(program.startDay, (program.weeks ?? 4) * 7 - 1);
  }

  function readCourseSlot(entry, base, startDay, endDay, weeks) {
    const kind = entry?.kind ?? "strength";
    if (!isId(entry?.id) || !["strength", "run"].includes(kind) || !parseDay(entry.day) || entry.day < startDay || entry.day > endDay ||
        !boundedInteger(entry.week, 1, weeks) || !["A", "B"].includes(entry.variant) ||
        (base && (entry.week !== base.week || entry.variant !== base.variant)) ||
        (entry.skipped != null && typeof entry.skipped !== "boolean") || (entry.locked != null && typeof entry.locked !== "boolean")) return null;
    const items = entry.items == null ? null : readItems(entry.items);
    const run = kind === "run" ? readRunPlan(entry.run) : null;
    const prescription = kind === "strength" ? planWorkoutItems(entry.prescription) : [];
    if (entry.items != null && (!items || kind !== "strength") || kind === "run" && !run ||
        entry.rest != null && !boundedInteger(entry.rest, 0, 3600)) return null;
    return { id: entry.id, day: entry.day, week: entry.week, variant: entry.variant, kind,
      ...(entry.locked ? { locked: true } : {}), ...(entry.skipped ? { skipped: true } : {}),
      ...(items ? { items } : {}), ...(entry.rest != null ? { rest: entry.rest } : {}),
      ...(prescription.length ? { prescription } : {}),
      ...(boundedInteger(entry.prescriptionRest, 0, 3600) ? { prescriptionRest: entry.prescriptionRest } : {}),
      ...(run ? { run, ...(typeof entry.runAuto === "boolean" ? { runAuto: entry.runAuto } : {}),
        ...(entry.runAuto === true && entry.runNeedsUpgrade === true ? { runNeedsUpgrade: true } : {}) } : {}) };
  }

  function readProgram(value) {
    const legacy = value?.plannerVersion !== 2;
    const expected = value && makeProgram(value.id, value.startDay, value, [], legacy);
    if (!expected || !Array.isArray(value.slots) || (expected.weeks ? value.slots.length > expected.weeks * 7 * 2 :
        value.slots.length !== expected.slots.length)) return null;
    const originalSlots = new Map(expected.slots.map(slot => [slot.id, slot]));
    const ids = new Set();
    const occupiedDays = new Set();
    const slots = [];
    const endDay = programEnd(expected);
    for (const entry of value.slots) {
      const slot = originalSlots.get(entry?.id);
      if (expected.weeks) {
        if ((!slot && !entry?.id?.startsWith(`${expected.id}:day:`)) || ids.has(entry.id)) return null;
        const valid = readCourseSlot(entry, slot, expected.startDay, endDay, expected.weeks);
        if (!valid || (!valid.skipped && occupiedDays.has(valid.day))) return null;
        if (valid.kind === "run" && valid.runAuto == null) {
          const isLegacyAuto = legacy && slot?.kind === "run" && sameRunPlan(slot.run, valid.run);
          valid.runAuto = Boolean(isLegacyAuto);
          if (isLegacyAuto) valid.runNeedsUpgrade = true;
        }
        ids.add(valid.id);
        if (!valid.skipped) occupiedDays.add(valid.day);
        slots.push(valid);
        continue;
      }
      if (!slot || ids.has(slot.id) || !parseDay(entry.day) || entry.day < expected.startDay || entry.day > endDay ||
          entry.week !== slot.week || entry.variant !== slot.variant ||
          (entry.skipped != null && typeof entry.skipped !== "boolean") ||
          (!entry.skipped && occupiedDays.has(entry.day))) return null;
      ids.add(slot.id);
      if (!entry.skipped) occupiedDays.add(entry.day);
      slots.push({ ...slot, day: entry.day, ...(entry.skipped ? { skipped: true } : {}) });
    }
    if (expected.weeks && !Array.isArray(value.restDays ?? [])) return null;
    const restDays = expected.weeks ? [...new Set(value.restDays ?? [])] : null;
    if (restDays?.some(day => !parseDay(day) || day < expected.startDay || day > endDay || occupiedDays.has(day))) return null;
    const autoGoal = !expected.goalTarget && readAutoGoal(value.autoGoal);
    const program = { ...expected, slots, ...(restDays ? { restDays: restDays.sort() } : {}),
      ...(autoGoal ? { autoGoal } : {}) };
    if (!Array.isArray(value.autoChanges)) return program;
    const keys = new Set();
    const autoChanges = value.autoChanges.filter(change => {
      if (!change || typeof change.key !== "string" || !change.key || keys.has(change.key) || !ids.has(change.slotId) ||
          !parseDay(change.at) || !parseDay(change.day)) return false;
      const valid = change.kind === "move" ? parseDay(change.before) && parseDay(change.after) :
        change.kind === "run" ? ["increase", "decrease", "continue"].includes(change.direction) && readRunPlan(change.before) && readRunPlan(change.after) :
        Object.hasOwn(T.catalog, change.exerciseId) && validWeight(change.weight) &&
        (change.kind === "weight" ? validWeight(change.before) && validWeight(change.after) && change.after > change.before &&
          boundedInteger(change.resetTarget, 1, MAX_TARGET) : ["target", "sets", "restoreSets"].includes(change.kind) &&
          boundedInteger(change.before, 1, MAX_TARGET) && boundedInteger(change.after, 1, MAX_TARGET));
      if (valid) keys.add(change.key);
      return valid;
    }).map(change => ({ ...change, reason: changeReason(change) }));
    return { ...program, autoChanges };
  }

  function validGoalSetAt(value) {
    return Number.isSafeInteger(value) && value > 0 && Number.isFinite(new Date(value).getTime());
  }

  function readAutoGoal(value) {
    const target = readGoalTarget(value);
    return target && ["reps", "seconds", "distance"].includes(target.kind) ? target : null;
  }

  function setGoal(program, target, setAt = Date.now()) {
    const { autoGoal, ...rest } = upgradeProgramForEditing(program) ?? program;
    return { ...rest, goalTarget: readGoalTarget(target), goalSetAt: setAt };
  }

  function setSecondaryGoal(program, target, setAt = Date.now()) {
    const current = upgradeProgramForEditing(program) ?? program;
    return { ...current, secondaryTarget: readGoalTarget(target), secondaryGoalSetAt: setAt };
  }

  function effectiveStrengthVariant(program, slot, workouts = []) {
    if (program.plannerVersion === 2 || program.mode !== "hybrid" || !program.weeks || slot.locked || slot.items || slot.rest != null ||
        slot.day < T.localDate() || slotRecord(program, slot, workouts)) return slot.variant;
    const prefix = `${program.id}:${slot.week}:`;
    const index = slot.id.startsWith(prefix) ? Number(slot.id.slice(prefix.length)) : NaN;
    if (!boundedInteger(index, 0, program.weekdays.length - 1)) return slot.variant;
    const order = (slot.week - 1) * program.weekdays.length + index;
    return Math.floor(order / 2) % 2 ? "B" : "A";
  }

  function goalCandidate(program, workouts, today) {
    if (program.goalTarget) return program.goalTarget;
    if (program.autoGoal) {
      const { weight, ...target } = program.autoGoal;
      if (weight == null || observationsForGoal(program.autoGoal, workouts, [])
          .some(({ entry }) => T.activityDay(entry) <= programEnd(program) && T.activityDay(entry) <= today)) return program.autoGoal;
      const correctedWeight = referenceGoalWeight(program, T.catalog[target.exerciseId], workouts, today);
      return correctedWeight == null ? target : { ...target, weight: correctedWeight };
    }
    if (program.mode === "run" || (program.mode === "hybrid" && program.primaryGoal === "running")) return { kind: "distance" };
    if (program.primaryGoal === "habit") return { kind: "frequency", value: program.weekdays.length };
    const slot = program.slots.find(slot => slot.kind !== "run" && !slot.skipped);
    if (!slot) return { kind: "frequency", value: program.weekdays.length };
    const menu = programSession(program, slot, {}, workouts, dateAnchor(slot.day)).items;
    const unit = program.primaryGoal === "mobility" ? "sec" : "reps";
    const item = menu.find(item => T.catalog[item.id]?.unit === unit) ?? menu[0];
    if (!item) return { kind: "frequency", value: program.weekdays.length };
    const exercise = T.catalog[item.id];
    const weight = exercise.load && exercise.unit === "reps" ? referenceGoalWeight(program, exercise, workouts, today) : null;
    return { kind: exercise.unit === "sec" ? "seconds" : "reps", exerciseId: item.id,
      ...(weight != null ? { weight } : {}) };
  }

  function referenceGoalWeight(program, exercise, workouts, today) {
    const previous = chronological(workouts, today).flatMap(entry => {
      const set = entry.items?.filter(item => item.id === exercise.id).flatMap(item => item.sets ?? [])
        .findLast(set => T.setValue(set, exercise) > 0 && validWeight(set.weight ?? 0) &&
          (!exercise.unilateral || (Number.isInteger(set.left) && Number.isInteger(set.right))));
      return set ? [{ entry, weight: set.weight ?? 0 }] : [];
    });
    const before = previous.find(({ entry }) => T.activityDay(entry) < program.startDay || Date.parse(entry.date) < (program.goalSetAt ?? 0));
    const first = previous.findLast(({ entry }) => T.activityDay(entry) <= programEnd(program));
    return (before ?? first)?.weight ?? null;
  }

  function observationsForGoal(goal, workouts, runs) {
    if (goal.kind === "frequency") return [...workouts, ...runs].map(entry => ({ entry, value: 1 }));
    if (goal.kind === "distance") return runs.flatMap(entry => Number.isFinite(entry.distance) && entry.distance >= 0.1
      ? [{ entry, value: Math.round(entry.distance * 1000) }] : []);
    const exercise = T.catalog[goal.exerciseId];
    if (!exercise) return [];
    return workouts.flatMap(entry => {
      const sets = entry.items?.filter(item => item.id === exercise.id).flatMap(item => item.sets ?? []) ?? [];
      const value = sets.reduce((best, set) => {
        if (!T.workingSet(set) || (goal.weight != null && (set.weight ?? 0) !== goal.weight)) return best;
        if (exercise.unilateral && exercise.unit !== "sec" && !(Number.isInteger(set.left) && Number.isInteger(set.right))) return best;
        return Math.max(best, goal.kind === "weight" ? (set.weight ?? 0) : T.setValue(set, exercise));
      }, 0);
      return value > 0 ? [{ entry, value }] : [];
    });
  }

  function stepGoal(goal, value, program) {
    if (goal.kind === "distance") return Math.min(500000, value + Math.min(500, Math.max(1, Math.floor(value / 10))));
    if (goal.kind === "weight") {
      const device = T.catalog[goal.exerciseId]?.devices?.[0];
      return program.weights?.[device]?.find(weight => weight > value) ?? value;
    }
    if (goal.kind === "frequency") return goal.value;
    return Math.min(MAX_TARGET, value + (goal.kind === "seconds" ? 5 : 1));
  }

  function nextGoalStage(goal, target, current, baseline, achieved, program) {
    if (target == null) return { next: null, nextReason: "最初の記録から次の段階を決めます。" };
    if (goal.kind === "frequency") {
      return { next: Math.min(target, (current?.value ?? 0) + 1),
        nextReason: achieved ? "今週の運動日数の目標に届きました。" : "今週はあと1日から積み上げます。" };
    }
    const recorded = current ?? baseline;
    if (!recorded) return { next: target, nextReason: "最初の実績が入ると、次の段階を計算できます。" };
    const step = stepGoal(goal, recorded.value, program);
    const next = achieved || goal.kind === "weight" && step > recorded.value ? step : Math.min(target, step);
    if (next <= recorded.value) {
      return goal.kind === "weight" && target > recorded.value ?
        { next: null, nextReason: "使える重量を設定すると、次に使う重量を選べます。" } :
        { next, nextReason: "これまでに到達した水準を、次の記録で目指します。" };
    }
    const increase = next - recorded.value;
    const nextReason = goal.kind === "weight" ? "実績の次に使える重量です。" :
      goal.kind === "distance" ? `実績の距離に${increase}m足した値です。` :
      goal.kind === "seconds" ? `実績より${increase}秒長い時間です。` :
      `${goal.weight == null ? "同じ種目" : "同じ重量"}の実績に${increase}回足した値です。`;
    return { next, nextReason };
  }

  function goalProgress(program, workouts = [], runs = [], today = T.localDate()) {
    if (!program) return null;
    const candidate = goalCandidate(program, workouts, today);
    const setAt = validGoalSetAt(program.goalSetAt) ? program.goalSetAt : 0;
    const startDay = T.localDate(setAt) > program.startDay ? T.localDate(setAt) : program.startDay;
    const lastDay = programEnd(program);
    const before = [];
    const during = [];
    const beforeCourse = [];
    const wholeCourse = [];
    for (const observation of observationsForGoal(candidate, workouts, runs)) {
      const day = T.activityDay(observation.entry);
      const time = Date.parse(observation.entry.date);
      if (!day || day > today || !Number.isFinite(time)) continue;
      const row = { ...observation, day, time };
      if (day < program.startDay) beforeCourse.push(row);
      else if (day <= lastDay) wholeCourse.push(row);
      if (day < program.startDay || time < setAt) before.push(row);
      else if (day <= lastDay) during.push(row);
    }
    const maximum = rows => rows.reduce((best, row) => !best || best.value < row.value || best.value === row.value && best.time < row.time ? row : best, null);
    const earliest = rows => rows.reduce((first, row) => !first || first.time > row.time ? row : first, null);
    let baseline = maximum(before);
    let current = maximum(during);
    let courseBaseline = maximum(beforeCourse) ?? earliest(wholeCourse);
    let courseFinal = maximum(wholeCourse);
    if (candidate.kind === "frequency") {
      const baselineWeek = offset(startDay, -weekday(startDay) - 7);
      const visibleWeek = today < startDay ? startDay : today > lastDay ? lastDay : today;
      const currentWeek = offset(visibleWeek, -weekday(visibleWeek));
      const countDays = (rows, from) => {
        const days = [...new Set(rows.filter(row => row.day >= from && row.day <= offset(from, 6)).map(row => row.day))].sort();
        return { value: days.length, day: days.at(-1) ?? null };
      };
      baseline = countDays(before, baselineWeek);
      current = countDays(during, currentWeek);
      courseBaseline = countDays(beforeCourse, offset(program.startDay, -7));
      courseFinal = countDays(wholeCourse, offset(lastDay, -6));
    } else if (!baseline && !program.goalTarget) {
      baseline = earliest(during);
    }
    const target = program.goalTarget?.value ?? (candidate.kind === "frequency" ? candidate.value :
      baseline ? stepGoal(candidate, baseline.value, program) : null);
    const achieved = target != null && current != null && current.value >= target;
    const programProgress = candidate.kind === "frequency" ?
      { value: new Set(wholeCourse.map(row => row.day)).size } : maximum(wholeCourse);
    return { goal: { ...candidate, value: target }, startDay, baseline, current, programProgress, achieved,
      courseBaseline, courseFinal, ...nextGoalStage(candidate, target, current, baseline, achieved, program) };
  }

  function secondaryGoalProgress(program, workouts, runs, today) {
    if (!program?.secondaryTarget) return null;
    return goalProgress({ ...program, goalTarget: program.secondaryTarget, goalSetAt: program.secondaryGoalSetAt }, workouts, runs, today);
  }

  function updateGoal(program, workouts = [], runs = [], today = T.localDate()) {
    if (!program || program.goalTarget || !program.weeks) return program;
    const progress = goalProgress(program, workouts, runs, today);
    const autoGoal = readAutoGoal(progress.goal);
    return autoGoal && JSON.stringify(autoGoal) !== JSON.stringify(program.autoGoal)
      ? { ...program, autoGoal } : program;
  }

  function reference(value) {
    if (!value) return {};
    const plan = isId(value.programId) && isId(value.slotId) ? { programId: value.programId, slotId: value.slotId } : {};
    const routine = isId(value.routineId) ? { routineId: value.routineId } : {};
    const planned = boundedInteger(value.plannedSetCount, 1, MAX_PLANNED_SETS) ? { plannedSetCount: value.plannedSetCount } : {};
    return { ...plan, ...routine, ...planned };
  }

  function planWorkoutItems(items, evidence = []) {
    if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) return [];
    const used = new Set();
    const planned = [];
    for (const [index, item] of items.entries()) {
      const exercise = T.catalog[item?.id];
      const sets = item?.plannedSets ?? item?.sets;
      const plannedItemId = isId(item?.plannedItemId) ? item.plannedItemId : `item:${index + 1}`;
      if (!exercise || !boundedInteger(sets, 1, MAX_SETS) || used.has(plannedItemId)) return [];
      used.add(plannedItemId);
      const previous = evidence.find(record => record.id === item.id)?.planned;
      const target = item.target ?? previous?.target ?? exercise.base;
      const weight = item.weight ?? previous?.weight ?? 0;
      if (!boundedInteger(target, 1, MAX_TARGET) || !validWeight(weight)) return [];
      planned.push({ id: item.id, plannedItemId, sets, target, weight });
    }
    return planned;
  }

  function capturePrescription(program, slotId, items, rest) {
    const slot = program?.slots.find(entry => entry.id === slotId);
    if (!slot || slot.kind === "run" || slot.skipped || slot.prescription?.length) return program;
    const prescription = planWorkoutItems(items);
    if (!prescription.length) return program;
    return { ...program, slots: program.slots.map(entry => entry.id !== slotId ? entry : {
      ...entry, prescription, ...(boundedInteger(rest, 0, 3600) ? { prescriptionRest: rest } : {}),
    }) };
  }

  function slotRecords(program, slot, workouts = [], runs = []) {
    if (!program || !slot) return [];
    if (slot.kind === "run") return runs.filter(entry => entry.courseSlotId === slot.id ||
      (entry.programId === program.id && entry.slotId === slot.id));
    return workouts.filter(entry => entry.programId === program.id && entry.slotId === slot.id &&
      entry.items?.some(item => item.sets?.length));
  }

  function slotRecord(program, slot, workouts = [], runs = []) {
    return slotRecords(program, slot, workouts, runs)[0];
  }

  function slotIsDraft(program, slot, draft) {
    return (draft?.programId === program.id && draft?.slotId === slot.id) ||
      draft?.courseSlotId === slot.id || draft?.run?.courseSlotId === slot.id;
  }

  function slotProgress(program, slot, workouts = [], runs = [], draft = null) {
    const records = slotRecords(program, slot, workouts, runs);
    const inProgress = Boolean(program && slot && slotIsDraft(program, slot, draft));
    const record = records.at(-1) ?? null;
    const initial = { records, record, planned: [], remaining: [], completedSets: 0, totalSets: 0,
      status: inProgress ? "draft" : "open" };
    if (!slot) return initial;
    if (slot.kind === "run") {
      const model = nodeRecords ?? globalThis.RepLiftRecords;
      const status = records.map(entry => model.plannedRunState(entry, slot.run));
      return { ...initial, status: inProgress ? "draft" : status.includes("complete") ? "complete" :
        status.includes("partial") ? "partial" : records.length ? "unknown" : "open",
        record: records.find((_, index) => status[index] === "complete") ?? record };
    }
    const first = records[0];
    let planned = planWorkoutItems(slot.prescription);
    if (!planned.length && first) planned = planWorkoutItems(first.plannedWork, first.items);
    if (!planned.length && inProgress) planned = planWorkoutItems(draft?.plannedWork, draft?.items);
    if (!planned.length) planned = planWorkoutItems(slot.items);
    if (!planned.length && first) {
      const original = planWorkoutItems(first.items.map(({ id, planned }) => ({ id, ...planned })));
      if (original.length && original.reduce((sum, item) => sum + item.sets, 0) === first.plannedSetCount) planned = original;
    }
    const rest = slot.prescriptionRest ?? first?.rest ?? slot.rest;
    if (!planned.length) return { ...initial, rest, status: inProgress ? "draft" : records.length ? "unknown" : "open" };
    const counts = new Map(planned.map(item => [item.plannedItemId, item.sets]));
    for (const entry of records) for (const item of entry.items) {
      let actual = item.sets.filter(T.workingSet).length;
      if (!actual || item.plannedItemId === null) continue;
      for (const expected of planned) {
        const matches = item.plannedItemId ? item.plannedItemId === expected.plannedItemId : item.id === expected.id;
        if (!matches) continue;
        const available = counts.get(expected.plannedItemId);
        const used = Math.min(available, actual);
        counts.set(expected.plannedItemId, available - used);
        actual -= used;
        if (!actual || item.plannedItemId) break;
      }
    }
    const remaining = planned.flatMap(item => {
      const sets = counts.get(item.plannedItemId);
      return sets > 0 ? [{ ...item, sets }] : [];
    });
    const totalSets = planned.reduce((sum, item) => sum + item.sets, 0);
    const completedSets = totalSets - remaining.reduce((sum, item) => sum + item.sets, 0);
    return { ...initial, planned, remaining, totalSets, completedSets, rest,
      status: inProgress ? "draft" : records.length ? remaining.length ? "partial" : "complete" : "open" };
  }

  function slotStatus(program, slot, workouts, today, draft, runs = []) {
    const progress = slotProgress(program, slot, workouts, runs, draft);
    if (progress.status === "complete") return "recorded";
    if (progress.status !== "open") return progress.status;
    if (slot.skipped) return "skipped";
    if (slot.day < today) return "missed";
    if (slot.day === today) return "today";
    return "planned";
  }

  function slotForToday(program, workouts, today, runs = []) {
    return program?.slots.find(slot => {
      if (slot.skipped || slot.day !== today) return false;
      const status = slotStatus(program, slot, workouts, today, null, runs);
      return status === "today" || (slot.kind !== "run" && ["partial", "unknown"].includes(status));
    }) ?? null;
  }

  function alterSlot(program, slotId, workouts, draft, today, nextDay, runs = []) {
    const slot = program?.slots.find(entry => entry.id === slotId);
    if (!slot || slot.skipped || slot.locked || slotRecord(program, slot, workouts, runs) || slotIsDraft(program, slot, draft)) return null;
    if (nextDay !== undefined) {
      const end = programEnd(program);
      if (!parseDay(nextDay) || nextDay < today || nextDay < program.startDay || nextDay > end ||
          program.restDays?.includes(nextDay) ||
          program.slots.some(entry => entry.id !== slotId && !entry.skipped && entry.day === nextDay)) return null;
    }
    return {
      ...program,
      slots: program.slots.map(entry => entry.id === slotId
        ? nextDay === undefined ? { ...entry, skipped: true } : { ...entry, day: nextDay }
        : entry),
    };
  }

  function rescheduleOptions(program, workouts = [], runs = [], draft = null, today = T.localDate(), specificId = null) {
    if (!program) return null;
    const slot = program.slots.filter(row => (!specificId || specificId === row.id) && row.day >= offset(today, -7) &&
      row.day < today && !row.skipped && !row.locked && !row.items && row.rest == null && !row.prescription &&
      slotStatus(program, row, workouts, today, draft, runs) === "missed")
      .sort((a, b) => b.day.localeCompare(a.day))[0];
    if (!slot) return null;
    const occupied = new Set([...workouts, ...runs, ...(draft ? [draft] : [])].map(T.activityDay));
    const days = Array.from({ length: 7 }, (_, index) => offset(today, index)).filter(day =>
      !occupied.has(day) && alterSlot(program, slot.id, workouts, draft, today, day, runs));
    return days.length ? { slot, days } : null;
  }

  function reentryDue(program, workouts = [], runs = [], today = T.localDate()) {
    if (!program || today < program.startDay || today > programEnd(program)) return false;
    const last = [...workouts, ...runs].map(T.activityDay).filter(day => day && day <= today).sort().at(-1);
    return (last ?? program.startDay) <= offset(today, -14);
  }

  function daysForWeek(program, firstDay, workouts = [], runs = [], draft = null, today = T.localDate()) {
    const lastDay = program && programEnd(program);
    return Array.from({ length: 7 }, (_, index) => {
      const day = offset(firstDay, index);
      const slot = program?.slots.find(entry => entry.day === day && !entry.skipped) ?? null;
      const locked = slot?.locked ?? Boolean(program?.restDays?.includes(day));
      const inCourse = Boolean(program && day >= program.startDay && day <= lastDay);
      const status = slot ? slotStatus(program, slot, workouts, today, draft, runs) : "rest";
      return { day, slot, kind: slot?.kind ?? (slot ? "strength" : "rest"), locked, status, inCourse,
        editable: inCourse && day >= today && !["recorded", "draft", "partial", "unknown"].includes(status),
        changes: (program?.autoChanges ?? []).filter(change => !change.undone && (change.day === day || change.slotId === slot?.id)) };
    });
  }

  function upgradeProgramForEditing(program) {
    if (program.weeks) return program;
    const coach = readCoachProfile(program.primaryGoal ? { ...program, weeks: 4 } : { weeks: 4, weekdays: program.weekdays }, program);
    return readProgram({ ...program, ...coach, slots: program.slots.map(slot => ({ ...slot, kind: "strength" })) });
  }

  function editDay(original, day, patch, { workouts = [], runs = [], draft = null, today = T.localDate() } = {}) {
    if (!original || !patch || !parseDay(day) || day < today || day < original.startDay || day > programEnd(original)) return null;
    const program = upgradeProgramForEditing(original);
    if (!program) return null;
    const existing = program.slots.find(slot => slot.day === day && !slot.skipped);
    const kind = patch.kind ?? existing?.kind ?? "rest";
    if (!["strength", "run", "rest"].includes(kind) || (patch.locked != null && typeof patch.locked !== "boolean")) return null;
    if (existing && (slotRecord(program, existing, workouts, runs) || slotIsDraft(program, existing, draft))) return null;
    if (kind === "rest") {
      const restDays = program.restDays.filter(date => date !== day);
      if (patch.locked ?? program.restDays.includes(day)) restDays.push(day);
      return { ...program, restDays: restDays.sort(), slots: program.slots.map(slot => slot.id === existing?.id ? { ...slot, skipped: true } : slot),
        ...(program.autoChanges ? { autoChanges: program.autoChanges.map(change => change.slotId === existing?.id ? { ...change, undone: true } : change) } : {}) };
    }
    const newDay = patch.nextDay ?? day;
    if (!parseDay(newDay) || newDay < today || newDay < program.startDay || newDay > programEnd(program) ||
        (newDay !== day && (program.restDays.includes(newDay) ||
          program.slots.some(slot => slot.id !== existing?.id && slot.day === newDay && !slot.skipped)))) return null;
    const week = Math.round((dateAnchor(day) - dateAnchor(program.startDay)) / 86400000);
    const prior = existing ?? program.slots.find(slot => slot.day === day && slot.skipped);
    const prefix = `${program.id}:day:${day}`;
    const usedIds = new Set(program.slots.map(slot => slot.id));
    let id = prior?.id ?? prefix;
    if (!prior) for (let index = 2; usedIds.has(id); index += 1) id = `${prefix}:${index}`;
    const seed = prior ?? { id, week: Math.floor(week / 7) + 1, variant: "A" };
    const edited = seed.kind === kind && !seed.skipped ? { ...seed } : { id, week: seed.week, variant: seed.variant };
    Object.assign(edited, { day: newDay, kind, locked: patch.locked ?? seed.locked ?? false });
    if (kind === "run") {
      edited.run = patch.run ?? existing?.run ?? initialRunPlan(program, runs, today);
      if (!existing || existing.kind !== "run" || Object.hasOwn(patch, "run")) edited.runAuto = false;
    } else {
      if (Object.hasOwn(patch, "items")) edited.items = patch.items;
      if (Object.hasOwn(patch, "rest")) edited.rest = patch.rest;
    }
    const validated = readCourseSlot(edited, null, program.startDay, programEnd(program), program.weeks);
    if (!validated) return null;
    const restDays = program.restDays.filter(date => date !== newDay);
    const slots = prior ? program.slots.map(slot => slot.id === id ? validated : slot) : [...program.slots, validated];
    const autoChanges = program.autoChanges?.map(change => change.slotId === id ? { ...change, undone: true } : change);
    return { ...program, restDays, slots, ...(autoChanges ? { autoChanges } : {}) };
  }

  function programSession(program, slot, options, workouts, now = new Date()) {
    if (slot.kind === "run") return {
      title: "ラン", items: [], rest: 0, programId: program.id, slotId: slot.id, courseSlotId: slot.id, kind: "run", run: slot.run,
      estimatedSeconds: slot.run.goalSeconds ?? (slot.run.intervalPlan ? slot.run.intervalPlan.rounds *
        slot.run.intervalPlan.steps.reduce((total, step) => total + step.seconds, 0) : 0),
    };
    const modern = Boolean(program.primaryGoal);
    const variant = effectiveStrengthVariant(program, slot, workouts);
    const plan = modern ? buildToday(program, { ...options, variant, goalTarget: program.goalTarget ?? program.autoGoal }, workouts, now) :
      T.plan({ ...program, ...options }, options?.readiness, workouts, now, slot.variant);
    const equipmentOptions = { ...options, includeMobility: true };
    const allowed = new Set(availableExercises(program, equipmentOptions).map(exercise => exercise.id));
    const reserved = new Set(slot.items?.filter(item => allowed.has(item.id)).map(item => item.id));
    const history = chronological(workouts, T.localDate(now));
    const fixedItems = slot.items?.flatMap(item => {
      if (allowed.has(item.id)) return [item];
      const original = T.catalog[item.id];
      if (!original) return [];
      const substitute = substitutions(item.id, program, equipmentOptions)
        .find(candidate => !reserved.has(candidate.id) && candidate.unit === original.unit);
      if (!substitute) return [];
      reserved.add(substitute.id);
      const weight = completedWeight(substitute, history);
      const { target } = T.exerciseTarget(substitute.id, program, "normal", history, { weight, now });
      return [{ id: substitute.id, sets: item.sets, target, weight, unilateral: substitute.unilateral }];
    });
    const items = (fixedItems ?? plan.items).map(item => {
      let sets = slot.week === 4 ? Math.max(1, item.sets - 1) : item.sets;
      let target = item.target;
      let weight = item.weight;
      if (fixedItems) return plan.readiness === "light" ?
        { ...item, sets: Math.max(1, item.sets - 1), target: Math.max(1, Math.round(item.target * 0.8)) } : { ...item };
      for (const change of program.autoChanges ?? []) {
        const matchesWeight = change.weight === weight || (change.kind === "weight" && change.accepted && change.after === weight);
        if (change.undone || change.exerciseId !== item.id || !matchesWeight) continue;
        const earlierSlot = program.slots.find(entry => entry.id === change.slotId);
        if (change.slotId !== slot.id && !(earlierSlot && earlierSlot.day < slot.day && slotRecord(program, earlierSlot, workouts))) continue;
        if (change.kind === "target" && plan.readiness !== "light") target = change.after;
        if (change.kind === "sets") sets = Math.min(sets, change.after);
        if (change.kind === "restoreSets") sets = Math.min(item.sets, Math.max(sets, change.after));
        if (change.kind === "weight" && change.accepted && plan.readiness !== "light") {
          weight = change.after;
          target = change.resetTarget;
        }
      }
      return { ...item, target, sets, weight };
    });
    const rest = slot.rest ?? plan.rest;
    const estimatedSeconds = items.length ? T.estimatedSeconds(items, rest) : 0;
    if (modern) {
      return { ...plan, items, rest, estimatedSeconds, minutes: Math.ceil(estimatedSeconds / 60), programId: program.id, slotId: slot.id };
    }
    const title = plan.timeBudgetMinutes === 5 ? "5分メニュー" : plan.isRecovery ? "軽めの全身トレーニング" : `全身トレーニング ${slot.variant}`;
    return {
      ...plan, title, items, estimatedSeconds, minutes: Math.ceil(estimatedSeconds / 60),
      reason: slot.week === 4 && !plan.isRecovery && plan.timeBudgetMinutes !== 5 ? "4週目はセット数を抑えます。" : plan.reason,
      programId: program.id, slotId: slot.id,
    };
  }

  function changeReason(change) {
    if (change.kind === "move") return `未実施の${change.activity === "run" ? "ラン" : "筋トレ"}を次の空き日に移しました。`;
    if (change.kind === "run") {
      if (change.direction === "increase") return "同じメニューを2回続けて完了したため、次のランを一段進めました。";
      if (change.direction === "decrease") return "途中終了か、きついランが2回続いたため、次のランを一段軽くしました。";
      return "前回のメニューを次の自動予定にも引き継ぎました。";
    }
    const exercise = T.catalog[change.exerciseId];
    if (change.kind === "weight") return `${exercise.name}は目安の上限を2回達成できたため、${change.after} kgを${change.accepted ? "次回に設定しました" : "次の重量に提案します"}。`;
    if (change.kind === "sets") return `${exercise.name}は目安に届かないか、きつい回が2回続いたため、次回を${change.after}セットにしました。`;
    if (change.kind === "restoreSets") return `${exercise.name}は減らしたセット数で2回達成したため、次回を${change.after}セットに戻しました。`;
    const increment = exercise.unit === "sec" ? "5秒" : "1回";
    return `${exercise.name}は同じ重量で2回続けて全セットを余裕をもって達成したため、次回の目安を${increment}増やしました。`;
  }

  function setResult(exercise, set) {
    const value = T.setValue(set, exercise);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function workoutsForAdjustment(program, workouts, today) {
    const history = chronological(workouts, today);
    const slots = new Map(program.slots.filter(slot => slot.kind !== "run").map(slot => [slot.id, slot]));
    const groups = new Map();
    for (const entry of history) if (entry.programId === program.id && slots.has(entry.slotId)) {
      const group = groups.get(entry.slotId) ?? [];
      group.push(entry);
      groups.set(entry.slotId, group);
    }
    const seen = new Set();
    return history.flatMap(entry => {
      if (entry.programId !== program.id || !groups.has(entry.slotId)) return [entry];
      if (seen.has(entry.slotId)) return [];
      seen.add(entry.slotId);
      const group = groups.get(entry.slotId);
      const slot = slots.get(entry.slotId);
      const progress = slotProgress(program, slot, group.slice().reverse());
      if (slot.day === today && progress.status === "partial") return [];
      if (group.length === 1) return [entry];
      const items = new Map();
      for (const part of group.slice().reverse()) for (const item of part.items ?? []) {
        const key = JSON.stringify([item.id, item.plannedItemId ?? ""]);
        const target = items.get(key);
        const sets = item.sets.map(set => set.effort || !part.effort ? set : { ...set, effort: part.effort });
        if (target) target.sets.push(...sets);
        else {
          const prescribed = progress.planned.find(expected => item.plannedItemId ?
            expected.plannedItemId === item.plannedItemId : expected.id === item.id);
          const planned = prescribed ? {
            ...item.planned, sets: prescribed.sets,
            target: item.id === prescribed.id ? prescribed.target : item.planned?.target,
          } : item.planned;
          items.set(key, { ...item, planned, sets: sets.slice() });
        }
      }
      return [{ ...entry, items: [...items.values()], sourceRecordIds: group.map(row => row.id) }];
    });
  }

  function evidenceByExercise(workouts, course = false) {
    const evidence = new Map();
    for (const workout of workouts) {
      const considered = new Set();
      for (const item of workout.items ?? []) {
        const exercise = T.catalog[item.id];
        if (!exercise || exercise.mobility || considered.has(item.id) || (evidence.get(item.id)?.length ?? 0) >= 2 ||
            !Array.isArray(item.sets) || !item.sets.length) continue;
        const sets = item.sets.filter(set => setResult(exercise, set) &&
          (!course || !exercise.unilateral || exercise.unit === "sec" || (set.left != null && set.right != null)));
        if (!sets.length) continue;
        const planned = item.planned;
        const hasTarget = boundedInteger(planned?.sets, 1, MAX_TARGET) && boundedInteger(planned?.target, 1, MAX_TARGET);
        const attempted = hasTarget ? sets.slice(0, planned.sets) : sets;
        const weight = exercise.load ? (attempted[0].weight ?? 0) : 0;
        const sameWeight = attempted.every(set => !exercise.load || (set.weight ?? 0) === weight);
        const effort = set => set.effort || workout.effort || workout.difficulty;
        const complete = hasTarget && attempted.length === planned.sets && attempted.every(set => setResult(exercise, set) >= planned.target);
        const attempt = {
          id: workout.id, recordIds: workout.sourceRecordIds ?? [workout.id],
          day: T.activityDay(workout), weight, coveredSets: attempted.length, plannedSets: planned?.sets,
          minimum: attempted.reduce((minimum, set) => Math.min(minimum, setResult(exercise, set)), Infinity),
          complete: complete && sameWeight,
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

  function automaticRunSlot(slot) {
    return slot.kind === "run" && slot.runAuto === true && !slot.locked && !slot.skipped;
  }

  function stepRunPlan(plan, direction, program, attempts) {
    const adjust = (value, amount, min, max) => Math.min(Math.max(max, min), Math.max(min, value + amount * direction));
    if (!direction) return plan;
    if (plan.intervalPlan) {
      const running = plan.intervalPlan.steps.find(step => step.type === "run")?.seconds ?? 60;
      const stage = running === 60 && plan.intervalPlan.rounds < 5 ? -1 :
        Math.max(0, runningStages.findLastIndex(([seconds]) => seconds <= running));
      if (direction > 0 && stage === runningStages.length - 1) return readRunPlan({ goalSeconds: continuousStart });
      return intervalStage(Math.max(-1, stage + direction));
    }
    if (plan.goalMeters) {
      const cap = runningGoalCap(program);
      const amount = Math.min(500, Math.floor(plan.goalMeters / 10));
      return { ...plan, goalMeters: adjust(plan.goalMeters, amount, 100, Math.max(cap, plan.goalMeters)) };
    }
    if (plan.goalSeconds) {
      if (direction < 0 && plan.goalSeconds <= continuousStart) return intervalStage(runningStages.length - 1);
      if (direction > 0) {
        const measured = continuousDistance(attempts.map(attempt => attempt.entry), program);
        if (measured) return measured;
      }
      return { ...plan, goalSeconds: adjust(plan.goalSeconds, 120, continuousStart, 86400) };
    }
    return plan;
  }

  function nextRunAdjustment(program, workouts, runs, today, draft, known) {
    const available = program.slots.filter(slot => automaticRunSlot(slot) && slot.day >= today &&
      ["today", "planned"].includes(slotStatus(program, slot, workouts, today, draft, runs))).sort((a, b) => a.day.localeCompare(b.day));
    const slot = available[0];
    if (!slot) return null;
    const attempts = chronological(runs, today).flatMap(entry => {
      const completed = program.slots.find(candidate => automaticRunSlot(candidate) && slotRecord(program, candidate, workouts, [entry]));
      if (!completed) return [];
      const plan = readRunPlan(entry.prescribedRun ?? entry);
      if (!plan || !(plan.intervalPlan || plan.goalMeters || plan.goalSeconds)) return [];
      const state = (nodeRecords ?? globalThis.RepLiftRecords).plannedRunState(entry, plan);
      return [{ entry, plan, complete: state === "complete" && entry.effort !== "hard", hard: state === "partial" || entry.effort === "hard" }];
    });
    const [latest, prior] = attempts;
    if (!latest || !prior || latest.entry.id === prior.entry.id) return null;
    const key = JSON.stringify(["run", prior.entry.id, latest.entry.id]);
    if (known.has(key)) return null;
    const comparable = sameRunPlan(latest.plan, prior.plan);
    let direction = "continue";
    if (latest.hard && prior.hard) direction = "decrease";
    else if (comparable && latest.complete && prior.complete) direction = "increase";
    const after = stepRunPlan(latest.plan, direction === "increase" ? 1 : direction === "decrease" ? -1 : 0, program, attempts);
    if (sameRunPlan(slot.run, after)) return null;
    return { kind: "run", key, direction, recordIds: [prior.entry.id, latest.entry.id],
      slotId: slot.id, day: slot.day, before: slot.run, after };
  }

  function scheduleWeek(program, profile, workouts = [], runs = [], today = T.localDate(), draft = null, { moveMissed = true } = {}) {
    if (!program || !parseDay(today)) return { program, changes: [] };
    const endDay = offset(today, 6);
    const pastLimit = offset(today, -7);
    const changes = [];
    let updated = program;
    const known = new Set((program.autoChanges ?? []).map(change => change.key));
    const source = new Map([...workouts, ...runs].map(record => [record.id, record.revision ?? 0]));
    const add = change => {
      const ids = change.recordIds ?? change.evidence?.map(item => item.id) ?? [];
      const evidence = [...new Set(ids)].filter(id => source.has(id)).map(id => ({ id, revision: source.get(id) }));
      const entry = { ...change, ...(evidence.length ? { evidence } : {}), at: today, reason: changeReason(change) };
      changes.push(entry);
      known.add(entry.key);
      updated = { ...updated, autoChanges: [...(updated.autoChanges ?? []), entry] };
    };
    const weekStart = offset(today, -weekday(today));
    const existingMove = (program.autoChanges ?? []).some(change => change.kind === "move" && change.at >= weekStart && change.at <= today);
    if (moveMissed && !existingMove) {
      const missed = updated.slots.filter(slot => (slot.kind !== "run" || automaticRunSlot(slot)) && !slot.locked && !slot.items && slot.rest == null &&
        slot.day >= pastLimit && slotStatus(program, slot, workouts, today, draft, runs) === "missed" &&
        !known.has(JSON.stringify(["move", slot.id]))).sort((a, b) => b.day.localeCompare(a.day))[0];
      const occupied = new Set([...workouts, ...runs, ...(draft ? [draft] : [])].map(T.activityDay));
      const freeDays = Array.from({ length: 7 }, (_, index) => offset(today, index))
        .filter(day => !occupied.has(day));
      for (const day of missed ? freeDays : []) {
        const moved = alterSlot(updated, missed.id, workouts, draft, today, day, runs);
        if (!moved) continue;
        updated = moved;
        add({ kind: "move", slotId: missed.id, day, activity: missed.kind ?? "strength", before: missed.day, after: day,
          key: JSON.stringify(["move", missed.id]) });
        break;
      }
    }
    const upgrades = new Set(updated.slots.filter(slot => slot.runNeedsUpgrade && automaticRunSlot(slot) && slot.day >= today &&
      ["today", "planned"].includes(slotStatus(updated, slot, workouts, today, draft, runs))).map(slot => slot.id));
    if (upgrades.size) {
      const run = initialRunPlan(updated, runs, today);
      updated = { ...updated, slots: updated.slots.map(slot => {
        if (!upgrades.has(slot.id)) return slot;
        const { runNeedsUpgrade, ...saved } = slot;
        return { ...saved, run };
      }) };
    }
    const eligible = updated.slots.filter(slot => slot.kind !== "run" && !slot.locked && !slot.items && slot.rest == null && !slot.prescription &&
      slot.day >= today && slot.day <= endDay &&
      ["today", "planned"].includes(slotStatus(updated, slot, workouts, today, draft, runs))).sort((a, b) => a.day.localeCompare(b.day));
    const evidence = evidenceByExercise(workoutsForAdjustment(updated, workouts, today), Boolean(updated.weeks));
    for (const [exerciseId, [latest, previous]] of evidence) {
      if (!latest?.id || !previous?.id || latest.id === previous.id) continue;
      const progress = latest.easy && previous.easy && latest.weight === previous.weight;
      const reduce = latest.hard && previous.hard;
      const completed = latest.complete && previous.complete && latest.weight === previous.weight && !latest.hard && !previous.hard;
      if (!progress && !reduce && !(updated.weeks && completed)) continue;
      for (const slot of eligible) {
        const plan = programSession(updated, slot, {}, workouts, dateAnchor(slot.day));
        const item = plan.items.find(item => item.id === exerciseId);
        if (!item) continue;
        const exercise = T.catalog[exerciseId];
        const coversPlan = item.weight === latest.weight && [latest, previous].every(attempt =>
          attempt.coveredSets >= item.sets && attempt.minimum >= item.target);
        const reduction = updated.weeks && completed && coversPlan && (updated.autoChanges ?? []).findLast(change =>
          !change.undone && change.exerciseId === exerciseId && change.weight === item.weight &&
          ["sets", "restoreSets"].includes(change.kind) && change.after === item.sets &&
          change.day <= previous.day && change.day <= latest.day && change.slotId !== slot.id);
        const recover = reduction?.kind === "sets" && latest.plannedSets === item.sets && previous.plannedSets === item.sets;
        if (!recover && !reduce && !(progress && coversPlan)) continue;
        const raiseTo = updated.weeks && progress && coversPlan && exercise.load && item.target >= item.targetMax ?
          (updated.weights?.[exercise.devices[0]] ?? profile?.weights?.[exercise.devices[0]])?.find(weight => weight > item.weight) : null;
        if (updated.weeks && !raiseTo && !recover && !reduce && exercise.load && item.target >= item.targetMax) continue;
        const kind = recover ? "restoreSets" : reduce ? "sets" : raiseTo ? "weight" : "target";
        const key = JSON.stringify([kind, exerciseId, previous.id, latest.id]);
        if (known.has(key)) break;
        if (kind === "weight" && (updated.autoChanges ?? []).some(change => !change.undone && !change.accepted &&
          change.kind === "weight" && change.slotId === slot.id && change.exerciseId === exerciseId)) break;
        const step = exercise.unit === "sec" ? 5 : 1;
        const before = kind === "target" ? item.target : kind === "weight" ? item.weight : item.sets;
        const after = recover ? Math.min(reduction.before, before + 1) : reduce ? Math.max(1, before - 1) :
          raiseTo ?? Math.min(MAX_TARGET, before + step);
        if (before === after) break;
        add({ kind, key, slotId: slot.id, day: slot.day, exerciseId, weight: item.weight, before, after,
          recordIds: [...previous.recordIds, ...latest.recordIds],
          ...(kind === "weight" ? { resetTarget: item.targetMin, accepted: false } : {}) });
        break;
      }
    }
    const runChange = nextRunAdjustment(updated, workouts, runs, today, draft, known);
    if (runChange) {
      updated = { ...updated, slots: updated.slots.map(slot => slot.id === runChange.slotId ? { ...slot, run: runChange.after } : slot) };
      add(runChange);
    }
    return { program: updated, changes };
  }

  function confirmWeight(program, key, accepted, { workouts = [], runs = [], draft = null, today = T.localDate() } = {}) {
    const change = program?.autoChanges?.find(entry => entry.key === key && entry.kind === "weight" && !entry.undone && !entry.accepted);
    const slot = program?.slots.find(entry => entry.id === change?.slotId);
    if (!slot || slot.day < today || slot.locked || slot.items || slot.skipped ||
        slotRecord(program, slot, workouts, runs) || slotIsDraft(program, slot, draft)) return null;
    const updated = { ...change, accepted: accepted === true, ...(accepted ? {} : { undone: true }) };
    updated.reason = changeReason(updated);
    return { ...program, autoChanges: program.autoChanges.map(entry => entry.key === key ? updated : entry) };
  }

  function undoWeek(program, changes, draft = null, workouts = [], runs = []) {
    if (!program?.autoChanges?.length || !changes?.length) return program;
    const requested = new Set(changes.map(change => change.key));
    const remove = new Set();
    let slots = program.slots;
    for (const change of program.autoChanges.slice().reverse()) {
      if (change.undone || !requested.has(change.key)) continue;
      const slot = slots.find(entry => entry.id === change.slotId);
      if (!slot || slot.skipped || slot.locked || slotIsDraft(program, slot, draft) || slotRecord(program, slot, workouts, runs)) continue;
      if (change.kind === "move") {
        if (slot.day !== change.after || program.restDays?.includes(change.before) ||
            slots.some(entry => entry.id !== slot.id && !entry.skipped && entry.day === change.before)) continue;
        slots = slots.map(entry => entry.id === slot.id ? { ...entry, day: change.before } : entry);
      }
      if (change.kind === "run") {
        if (!automaticRunSlot(slot) || !sameRunPlan(slot.run, change.after)) continue;
        slots = slots.map(entry => entry.id === slot.id ? { ...entry, run: change.before } : entry);
      }
      remove.add(change.key);
    }
    if (!remove.size) return program;
    return { ...program, slots, autoChanges: program.autoChanges.map(change => remove.has(change.key) ? { ...change, undone: true } : change) };
  }

  function rebuildAfterRecordChange(program, record, workouts, runs, today, draft) {
    if (!program?.autoChanges?.length) return program;
    const affectedExercises = new Set((record.items ?? []).map(item => item.id));
    const sourceIds = change => {
      if (Array.isArray(change.evidence)) return change.evidence.map(item => item.id);
      try {
        const parts = JSON.parse(change.key);
        return Array.isArray(parts) && parts.length >= 3 ? parts.slice(-2) : [];
      } catch {
        return [];
      }
    };
    const adjustable = program.autoChanges.filter(change => {
      if (change.undone || change.accepted || change.kind === "move") return false;
      const slot = program.slots.find(item => item.id === change.slotId);
      return slot && slot.day >= today && !slot.locked && !slot.items && slot.rest == null && !slot.prescription &&
        !slot.skipped && !slotRecord(program, slot, workouts, runs) && !slotIsDraft(program, slot, draft);
    });
    const affected = adjustable.filter(change => sourceIds(change).includes(record.id));
    if (!affected.length) return program;
    const affectedSlots = new Set(affected.map(change => change.slotId));
    const later = adjustable.filter(change => affectedSlots.has(change.slotId) ||
      (affected.some(original => original.exerciseId === change.exerciseId) && affectedExercises.has(change.exerciseId)));
    const rollback = undoWeek(program, later, draft, workouts, runs);
    if (rollback === program) return program;
    const superseded = new Set(rollback.autoChanges.filter((change, index) => change.undone && !program.autoChanges[index].undone)
      .map(change => change.key));
    return { ...rollback, autoChanges: rollback.autoChanges.filter(change => !superseded.has(change.key)) };
  }

  function weeklyReport(profile, program, workouts = [], runs = [], today = T.localDate()) {
    const startDay = offset(today, -weekday(today));
    const endDay = offset(startDay, 6);
    const thisWeek = day => day >= startDay && day <= endDay;
    const relevantSlots = program?.slots.filter(slot => !slot.skipped && slot.kind !== "run" && thisWeek(slot.day)) ?? [];
    const orderedWorkouts = chronological(workouts, today).reverse();
    const weeklyWorkouts = orderedWorkouts.filter(workout => thisWeek(T.activityDay(workout)) &&
      !(workout.items?.length && workout.items.every(item => T.catalog[item.id]?.mobility)));
    const regionSets = Object.entries(regionNames).map(([id, name]) => ({ id, name, sets: 0 }));
    const previous = new Map();
    const gains = new Map();
    let actualSets = 0;
    for (const workout of orderedWorkouts) {
      const inWeek = thisWeek(T.activityDay(workout));
      const results = new Map();
      for (const item of workout.items ?? []) {
        const exercise = T.catalog[item.id];
        if (!exercise || exercise.mobility) continue;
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
            const region = regionSets.find(region => region.id === exercise.region);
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
      const exercise = T.catalog[item.id];
      result.push({ id: item.id, sets: item.sets, target: item.target, weight: exercise.load ? item.weight : 0,
        ...(exercise.unilateral ? { unilateral: true } : {}) });
    }
    return result;
  }

  function readRoutine(value) {
    if (!value || !isId(value.id) || typeof value.name !== "string" || !value.name.trim() ||
        value.name.trim().length > 60 || !secondsChoices.includes(value.rest)) return null;
    const items = readItems(value.items);
    if (!items) return null;
    return { id: value.id, name: value.name.trim(), equipment: equipmentFor(items), rest: value.rest, items,
      ...(routineModes.includes(value.mode) ? { mode: value.mode } : {}) };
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
    return {
      title: short ? `${routine.name} · 各1セット` : routine.name, items, rest, readiness: short ? "light" : "normal",
      equipment: equipmentFor(items), estimatedSeconds: T.estimatedSeconds(items, rest), routineId: routine.id,
      ...(routine.mode ? { mode: routine.mode } : {}),
    };
  }

  function fromWorkout(entry, id, name = entry?.title || "前回の筋トレ") {
    if (!entry || !Array.isArray(entry.items)) return null;
    const items = [];
    for (const item of entry.items ?? []) {
      if (!item || !Object.hasOwn(T.catalog, item.id) || !Array.isArray(item.sets)) continue;
      const exercise = T.catalog[item.id];
      const sets = item.sets.map(set => ({ set, target: Number(T.setValue(set, exercise)) }))
        .filter(({ target }) => boundedInteger(target, 1, MAX_TARGET));
      const last = sets.at(-1);
      if (!last) continue;
      const weight = exercise.load && Number.isFinite(last.set.weight) ? Math.min(500, Math.max(0, Math.round(last.set.weight * 10) / 10)) : 0;
      items.push({ id: item.id, sets: Math.min(sets.length, MAX_SETS), target: last.target, weight });
      if (items.length === MAX_ITEMS) break;
    }
    const title = typeof name === "string" ? name.trim().slice(0, 60) : "";
    return readRoutine({ id, name: title || "前回の筋トレ", rest: secondsChoices.includes(entry.rest) ? entry.rest : 60, items, mode: entry.mode });
  }

  // セット数と目安は種目ごとに設定。重量は実際に使った値を記録する。
  const starterRoutines = [
    ["body-start", "全身の入門", "body", 60, "straight", [["squat", 2, 8], ["wallPushup", 2, 8], ["birdDog", 2, 5], ["bridge", 2, 8]]],
    ["body-push", "胸と腕の自重トレーニング", "body", 90, "straight", [["kneePushup", 3, 8], ["closePushup", 2, 5], ["pikePushup", 2, 5]]],
    ["body-legs", "脚とお尻の自重トレーニング", "body", 60, "straight", [["squat", 3, 10], ["splitSquat", 2, 6], ["bridge", 3, 10], ["calfRaise", 2, 12]]],
    ["body-core", "体幹の安定", "body", 45, "circuit", [["deadBug", 2, 6], ["plank", 2, 20], ["birdDog", 2, 6]]],
    ["body-posture", "背中と肩を動かす", "body", 45, "alternating", [["proneY", 2, 8], ["reverseSnowAngel", 2, 8], ["birdDog", 2, 6]]],
    ["body-short", "4種目の自重サーキット", "body", 60, "circuit", [["squat", 2, 8], ["kneePushup", 2, 6], ["mountainClimber", 2, 6], ["bridge", 2, 10]]],
    ["dumbbell-start", "ダンベル1組で全身", "dumbbell", 90, "straight", [["dumbbellSquat", 2, 8], ["floorPress", 2, 8], ["dumbbellRow", 2, 8], ["dumbbellHinge", 2, 8]]],
    ["dumbbell-upper", "胸と背中の交互セット", "dumbbell", 90, "alternating", [["floorPress", 3, 8], ["dumbbellRow", 3, 8], ["lateralRaise", 2, 10], ["rearDeltFly", 2, 10]]],
    ["dumbbell-lower", "ダンベルで脚とお尻", "dumbbell", 90, "straight", [["dumbbellSquat", 3, 8], ["dumbbellHinge", 3, 8], ["splitSquat", 2, 8], ["calfRaise", 2, 12]]],
    ["dumbbell-shoulders", "肩を前・横・後ろから鍛える", "dumbbell", 60, "straight", [["dumbbellShoulderPress", 3, 8], ["lateralRaise", 3, 10], ["rearDeltFly", 2, 10]]],
    ["dumbbell-arms", "腕の表と裏を交互に鍛える", "dumbbell", 60, "alternating", [["dumbbellCurl", 3, 8], ["overheadExtension", 3, 8], ["hammerCurl", 2, 10]]],
    ["dumbbell-balance", "片脚バランスと体幹", "dumbbell", 60, "straight", [["singleLegRdl", 3, 6], ["dumbbellRow", 2, 8], ["deadBug", 2, 6], ["singleLegBridge", 2, 8]]],
    ["gym-start", "マシンで全身", "gym", 90, "straight", [["legPress", 2, 10], ["chestPress", 2, 10], ["latPulldown", 2, 10], ["legCurl", 2, 10]]],
    ["gym-pull", "マシンで背中", "gym", 90, "straight", [["latPulldown", 3, 8], ["seatedMachineRow", 3, 8], ["rearDeltFly", 2, 10]]],
    ["gym-push", "ジムで胸と肩", "gym", 90, "straight", [["chestPress", 3, 8], ["dumbbellShoulderPress", 3, 8], ["cableFly", 2, 10]]],
    ["gym-lower", "マシンで脚", "gym", 90, "straight", [["legPress", 3, 8], ["legCurl", 3, 8], ["machineLegExtension", 2, 10]]],
    ["gym-barbell", "バーベルで全身", "gym", 150, "straight", [["barbellBackSquat", 3, 6], ["barbellBenchPress", 3, 6], ["barbellRow", 3, 8]]],
    ["gym-hips", "お尻ともも裏を重点的に", "gym", 120, "straight", [["barbellHipThrust", 3, 8], ["barbellRdl", 3, 8], ["legCurl", 2, 10]]],
  ];
  const templates = Object.freeze(starterRoutines.map(([id, name, category, rest, mode, sets]) => {
    const routine = readRoutine({ id: `template:${id}`, name, rest, mode,
      items: sets.map(([id, sets, target]) => ({ id, sets, target, weight: 0 })) });
    return Object.freeze({ ...routine, category, items: Object.freeze(routine.items.map(Object.freeze)) });
  }));

  const coach = Object.freeze({
    MAX_ROUTINES, MAX_ITEMS, MAX_SETS, MAX_TARGET, alterSlot, fromWorkout, makeProgram, minutesChoices, nextMonday,
    offset, programSession, readPreferences, readProgram, readRoutine, readRoutines, reference, routineSession,
    secondsChoices, slotForToday, slotRecord, slotRecords, slotStatus, slotProgress, planWorkoutItems, capturePrescription, goalNames, regionNames, deviceNames,
    availableExercises, alternatives: substitutions, regionHistory, buildToday, equipmentLabel, readCoachProfile, scheduleWeek, undoWeek, weeklyReport,
    readPlaces, placeOptions, programEnd, readRunPlan, daysForWeek, editDay, confirmWeight, exerciseRegion, templates,
    setGoal, setSecondaryGoal, readGoalTarget, goalAvailable, goalProgress, secondaryGoalProgress, updateGoal,
    effectiveStrengthVariant, rebuildAfterRecordChange, rescheduleOptions, reentryDue,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = coach;
  else globalThis.RepLiftCoach = coach;
})();
