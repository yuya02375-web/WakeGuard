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

  function readPreferences(value) {
    if (!value || !Array.isArray(value.weekdays) || !boundedInteger(value.weekdays.length, 2, 4) ||
        !value.weekdays.every(day => boundedInteger(day, 0, 6)) || new Set(value.weekdays).size !== value.weekdays.length ||
        !minutesChoices.includes(value.minutes) || !Object.hasOwn(T.labels.goal, value.goal) ||
        !Object.hasOwn(T.labels.equipment, value.equipment) || !Object.hasOwn(T.labels.level, value.level)) return null;
    return { goal: value.goal, equipment: value.equipment, level: value.level, minutes: value.minutes, weekdays: value.weekdays.slice().sort((a, b) => a - b) };
  }

  function makeProgram(id, startDay, values) {
    const preferences = readPreferences(values);
    if (!preferences || !isId(id) || id.length > 120 || !parseDay(startDay)) return null;
    const startWeekday = weekday(startDay);
    const offsets = preferences.weekdays.map(day => (day - startWeekday + 7) % 7).sort((a, b) => a - b);
    const slots = Array.from({ length: 4 }, (_, weekIndex) => offsets.map((days, index) => ({
      id: `${id}:${weekIndex + 1}:${index}`,
      day: offset(startDay, weekIndex * 7 + days),
      week: weekIndex + 1,
      variant: (weekIndex * offsets.length + index) % 2 === 0 ? "A" : "B",
    }))).flat();
    return { id, startDay, ...preferences, slots };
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
    return { ...expected, slots };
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
      const originalWeekEnd = offset(program.startDay, slot.week * 7 - 1);
      const end = originalWeekEnd < today ? offset(program.startDay, 27) : originalWeekEnd;
      if (!parseDay(nextDay) || nextDay < today || nextDay < program.startDay || nextDay > end ||
          (originalWeekEnd >= today && nextDay < offset(program.startDay, (slot.week - 1) * 7)) ||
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
    const plan = T.plan({ ...program, ...options }, options?.readiness, workouts, now, slot.variant);
    const items = slot.week === 4 ? plan.items.map(item => ({ ...item, sets: Math.max(1, item.sets - 1) })) : plan.items;
    const estimatedSeconds = T.estimatedSeconds(items, plan.rest);
    const title = plan.timeBudgetMinutes === 5 ? "5分メニュー" : plan.isRecovery ? "軽めの全身トレーニング" : `全身トレーニング ${slot.variant}`;
    return {
      ...plan, title, items, estimatedSeconds, minutes: Math.ceil(estimatedSeconds / 60),
      reason: slot.week === 4 && !plan.isRecovery && plan.timeBudgetMinutes !== 5 ? "4週目はセット数を抑えます。" : plan.reason,
      programId: program.id, slotId: slot.id,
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
    secondsChoices, slotForToday, slotRecord, slotStatus,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = coach;
  else globalThis.RepLiftCoach = coach;
})();
