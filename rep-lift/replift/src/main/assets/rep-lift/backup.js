"use strict";

globalThis.RepLiftBackup = (() => {
  const groups = ["workouts", "runs", "routines", "customExercises", "places", "measurements"];

  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
  }

  function merge(current, incoming) {
    const entries = new Map(current.map(entry => [entry.id, entry]));
    const added = [];
    let duplicates = 0;
    let conflicts = 0;
    for (const entry of incoming) {
      if (!entries.has(entry.id)) {
        entries.set(entry.id, entry);
        added.push(entry);
      } else if (equal(entries.get(entry.id), entry)) {
        duplicates++;
      } else {
        conflicts++;
      }
    }
    return { entries: [...entries.values()], added, duplicates, conflicts };
  }

  function inverse(before, after) {
    const added = {};
    for (const key of groups) {
      const oldIds = new Set(before[key].map(record => record.id));
      added[key] = after[key].filter(record => !oldIds.has(record.id));
    }
    const settings = Object.fromEntries(Object.keys(after)
      .filter(key => !groups.includes(key) && key !== "importUndo" && after[key] !== before[key] && !equal(after[key], before[key]))
      .map(key => [key, { before: before[key], after: after[key] }]));
    return { added, settings };
  }

  function undo(state, patch) {
    const next = { ...state, importUndo: null };
    const removed = {};
    const preserved = {};
    const removeAdded = (key, keep = () => false) => {
      const imported = new Map((patch.added?.[key] ?? []).map(row => [row.id, row]));
      removed[key] = 0;
      preserved[key] = 0;
      next[key] = state[key].filter(row => {
        if (!imported.has(row.id)) return true;
        if (!equal(row, imported.get(row.id)) || keep(row)) {
          preserved[key]++;
          return true;
        }
        removed[key]++;
        return false;
      });
    };
    for (const key of ["workouts", "runs", "routines", "measurements"]) removeAdded(key);
    const referencesProgram = program => program && ([...next.workouts, ...next.runs, state.draft].some(row =>
      row?.programId === program.id || program.slots?.some(slot => row?.courseSlotId === slot.id)));
    for (const [key, values] of Object.entries(patch.settings ?? {})) {
      if (equal(next[key], values.after) && (key !== "program" || !referencesProgram(next.program))) next[key] = values.before;
    }
    const equipmentSources = [...next.workouts, ...next.runs, next.draft, next.today];
    removeAdded("places", row => equipmentSources.some(value => value?.placeId === row.id));
    const exerciseIds = new Set([...next.workouts, ...next.routines, next.draft, next.today, ...(next.program?.slots ?? [])]
      .flatMap(row => (row?.items ?? row?.menuItems ?? []).map(item => item.id)));
    for (const goal of [next.program?.goalTarget, next.program?.autoGoal, next.program?.secondaryGoalTarget]) {
      if (goal?.exerciseId) exerciseIds.add(goal.exerciseId);
    }
    removeAdded("customExercises", row => exerciseIds.has(row.id) || next.favorites.includes(row.id));
    return { next, removed, preserved };
  }

  return Object.freeze({ groups, equal, merge, inverse, undo });
})();

if (typeof module !== "undefined" && module.exports) module.exports = globalThis.RepLiftBackup;
