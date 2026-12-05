"use strict";

globalThis.RepLiftSharing = (() => {
  const statuses = new Set(["pending", "reflected", "legacy", "needsUpdate"]);

  function isDay(day) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const time = Date.parse(day);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
  }

  function read(value) {
    return Object.fromEntries(Object.entries(value ?? {}).filter(([day, row]) =>
      isDay(day) && row && Number.isSafeInteger(row.revision) && row.revision > 0 &&
      typeof row.present === "boolean" && statuses.has(row.status)
    ).map(([day, row]) => [day, {
      revision: row.revision, present: row.present, reward: row.reward === true,
      status: row.status, legacyPresent: row.legacyPresent === true,
    }]));
  }

  function reconcile(previous, days, rewardDay) {
    let next = previous;
    for (const day of new Set([...Object.keys(previous), ...days])) {
      const existing = previous[day];
      const present = days.has(day);
      if (existing?.present === present) continue;
      if (next === previous) next = { ...previous };
      next[day] = { revision: (existing?.revision ?? 0) + 1, present,
        reward: present && day === rewardDay, status: "pending", legacyPresent: existing?.legacyPresent ?? false };
    }
    return next;
  }

  function acknowledge(rows, ack) {
    if (!isDay(ack?.day)) return rows;
    const row = rows[ack.day];
    if (!row || row.revision !== ack.requestRevision || ack.status === "pending") return rows;
    const savedRevision = Number.isSafeInteger(ack.savedRevision) && ack.savedRevision >= row.revision
      ? ack.savedRevision : row.revision;
    if (ack.status === "conflict" && savedRevision < Number.MAX_SAFE_INTEGER) {
      return { ...rows, [ack.day]: { ...row, revision: savedRevision + 1, status: "pending" } };
    }
    if (!statuses.has(ack.status)) return rows;
    return { ...rows, [ack.day]: { ...row, revision: savedRevision, status: ack.status,
      reward: false, legacyPresent: ack.legacyPresent === true || ack.status === "legacy" } };
  }

  function needsDelivery(row, version) {
    return row.status === "pending" || (version >= 2 && (row.status === "legacy" || row.status === "needsUpdate"));
  }

  return Object.freeze({ isDay, read, reconcile, acknowledge, needsDelivery });
})();

if (typeof module !== "undefined" && module.exports) module.exports = globalThis.RepLiftSharing;
