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
          data.sets += entry.items.reduce((sum, item) => sum + item.sets.length, 0);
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

  function exerciseProgress(id, weight, workouts, profile, now = new Date()) {
    const exercise = training.catalog[id];
    if (!Object.hasOwn(training.catalog, id)) return null;
    const data = workouts.filter(entry => training.activityDay(entry) && training.activityDay(entry) <= training.localDate(now)).sort(sortedNewest);
    const valueKey = exercise.unit === "sec" ? "seconds" : "reps";
    const weightKey = (value) => Math.round((Number(value) || 0) * 1000) / 1000;
    const timeline = data.flatMap((entry) => {
      const sets = entry.items.filter(item => item.id === id).flatMap(item => item.sets);
      const values = sets.filter(set => !exercise.load || weightKey(set.weight) === weightKey(weight))
        .map(set => set[valueKey]).filter(value => Number.isFinite(value) && value > 0);
      return values.length ? [{ day: training.activityDay(entry), value: Math.max(...values) }] : [];
    });
    if (!timeline.length) return null;
    const [latest, prior] = timeline;
    const best = timeline.reduce((maximum, entry) => Math.max(maximum, entry.value), 0);
    const next = training.exerciseTarget(id, profile, "normal", data, { weight, now });
    return { latest: latest.value, previous: prior?.value ?? null, best, next, timeline };
  }

  const records = Object.freeze({ activityIndex, exerciseProgress, monthCalendar, monthDate, weeklyTrends });
  if (typeof module !== "undefined" && module.exports) module.exports = records;
  else global.RepLiftRecords = records;
})(globalThis);
