"use strict";

((global) => {
  const training = global.Training ?? (typeof require === "function" ? require("./training.js") : null);
  const sortedNewest = (left, right) => new Date(right.date) - new Date(left.date);

  function offsetDay(day, offset) {
    const date = new Date(`${day}T12:00:00`);
    date.setDate(date.getDate() + offset);
    return training.localDate(date);
  }

  function activityIndex(workouts, runs) {
    const index = new Map();
    for (const [type, records] of [["workout", workouts], ["run", runs]]) {
      for (const entry of records) {
        const day = training.activityDay(entry);
        if (!day) continue;
        if (!index.has(day)) index.set(day, { entries: [], sets: 0, distance: 0, workouts: 0, runs: 0 });
        const data = index.get(day);
        data.entries.push({ ...entry, type });
        if (type === "workout") {
          data.workouts += 1;
          data.sets += entry.items.reduce((sum, item) => sum + (training.catalog[item.id]?.mobility ? 0 : item.sets.filter(training.workingSet).length), 0);
        } else {
          data.runs += 1;
          data.distance += Number(entry.distance) || 0;
        }
      }
    }
    return index;
  }

  function monthDate(month, offset = 0) {
    const date = new Date(`${month.slice(0, 7)}-01T12:00:00`);
    date.setMonth(date.getMonth() + offset);
    return training.localDate(date);
  }

  function monthCalendar(index, month) {
    const first = monthDate(month);
    const thisMonth = first.slice(0, 7);
    const date = new Date(`${first}T12:00:00`);
    const offset = (date.getDay() + 6) % 7;
    const endOfMonth = Number(offsetDay(monthDate(first, 1), -1).slice(-2));
    const size = Math.ceil((endOfMonth + offset) / 7) * 7;
    return Array.from({ length: size }, (_, position) => {
      const day = offsetDay(first, position - offset);
      return day.startsWith(thisMonth) ? { day, ...(index.get(day) ?? {}) } : null;
    });
  }

  function weeklyTrends(index, weeks, now = new Date()) {
    const today = training.localDate(now);
    const weekday = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
    return Array.from({ length: weeks }, (_, position) => {
      const monday = offsetDay(today, -weekday - 7 * (weeks - 1 - position));
      const record = { monday, days: 0, sets: 0, distance: 0 };
      for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
        const day = offsetDay(monday, dayOfWeek);
        const data = index.get(day);
        if (!data || day > today) continue;
        record.days += 1;
        record.sets += data.sets;
        record.distance += data.distance;
      }
      return record;
    });
  }

  function exerciseProgress(id, weight, workouts, profile, now = new Date(), side) {
    if (!Object.hasOwn(training.catalog, id)) return null;
    const data = workouts.filter(entry => training.activityDay(entry) && training.activityDay(entry) <= training.localDate(now)).sort(sortedNewest);
    const timeline = data.flatMap((entry) => {
      const value = training.performance(id, [entry], weight, side).best;
      return value > 0 ? [{ day: training.activityDay(entry), value, id: entry.id }] : [];
    });
    if (!timeline.length) return null;
    const [latest, prior] = timeline;
    const best = timeline.reduce((maximum, entry) => Math.max(maximum, entry.value), 0);
    const next = training.exerciseTarget(id, profile, "normal", data, { weight, now });
    return { latest: latest.value, previous: prior?.value ?? null, best, next, timeline };
  }

  function planWorkoutItems(items) {
    if (!Array.isArray(items) || !items.length) return [];
    const plan = [];
    for (const item of items) {
      const sets = item?.plannedSets ?? item?.sets;
      if (typeof item?.id !== "string" || !Number.isSafeInteger(sets) || sets < 1) return [];
      plan.push({ id: item.id, sets });
    }
    return plan;
  }

  function plannedWorkoutState(entry, fallbackItems) {
    if (!entry || !Array.isArray(entry.items)) return "unknown";
    const planned = planWorkoutItems(entry.plannedWork);
    const actual = new Map();
    for (const item of entry.items) {
      const count = item.sets.filter(training.workingSet).length;
      actual.set(item.id, (actual.get(item.id) ?? 0) + count);
    }
    if (!actual.size || ![...actual.values()].some(Boolean)) return "partial";

    if (!planned.length) {
      const historical = planWorkoutItems(entry.items.map(item => ({ id: item.id, sets: item.planned?.sets })));
      const expected = entry.plannedSetCount;
      if (Number.isSafeInteger(expected) && expected > 0) {
        if ([...actual.values()].reduce((sum, count) => sum + count, 0) < expected) return "partial";
        if (historical.length === entry.items.length && historical.reduce((sum, item) => sum + item.sets, 0) === expected) {
          planned.push(...historical);
        }
      }
      if (!planned.length) planned.push(...planWorkoutItems(fallbackItems));
      if (!planned.length) return "unknown";
    }
    const required = new Map();
    for (const { id, sets } of planned) required.set(id, (required.get(id) ?? 0) + sets);
    return [...required].every(([id, count]) => (actual.get(id) ?? 0) >= count) ? "complete" : "partial";
  }

  function intervalMatches(left, right) {
    return Boolean(left?.rounds === right?.rounds && Array.isArray(left?.steps) && Array.isArray(right?.steps) &&
      left.steps.length === right.steps.length && left.steps.every((step, index) =>
        step.type === right.steps[index].type && step.seconds === right.steps[index].seconds));
  }

  function plannedRunState(entry, fallback) {
    if (!entry || !(entry.duration > 0)) return "unknown";
    const prescription = entry.prescribedRun ?? fallback ?? entry;
    const { goalSeconds, goalMeters, intervalPlan } = prescription;
    const meters = Math.round(entry.distance * 1000);
    if ((goalSeconds && entry.duration < goalSeconds) || (goalMeters && (!Number.isFinite(meters) || meters < goalMeters))) return "partial";
    if (intervalPlan) {
      if (!Array.isArray(intervalPlan.steps) || !Number.isSafeInteger(intervalPlan.rounds) || intervalPlan.rounds < 1) return "unknown";
      const duration = intervalPlan.steps.reduce((total, step) => total + step.seconds, 0) * intervalPlan.rounds;
      if (!(entry.duration >= duration)) return "partial";
      if (entry.confirmedIntervals === true) return "complete";
      const startedPlan = intervalMatches(entry.intervalPlan, intervalPlan);
      return startedPlan && entry.completedIntervals === intervalPlan.steps.length * intervalPlan.rounds ? "complete" : "partial";
    }
    return "complete";
  }

  const records = Object.freeze({ activityIndex, exerciseProgress, monthCalendar, monthDate, weeklyTrends,
    planWorkoutItems, plannedWorkoutState, plannedRunState });
  if (typeof module !== "undefined" && module.exports) module.exports = records;
  else global.RepLiftRecords = records;
})(globalThis);
