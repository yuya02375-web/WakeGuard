(() => {
  "use strict";

  const defaults = Object.freeze({
    equipment: "body",
    level: "beginner",
    goal: "habit",
    days: 2,
    minutes: 20,
    manualDays: false,
  });

  const labels = Object.freeze({
    equipment: { body: "自重のみ", dumbbell: "ダンベルあり", gym: "ジム" },
    level: { beginner: "初心者", regular: "経験あり", advanced: "上級者" },
    goal: { strength: "筋力・筋肉をつける", habit: "運動を習慣にする", endurance: "持久力をつける" },
    readiness: { light: "軽め", normal: "いつも通り", strong: "調子がいい" },
  });

  function exercise(id, name, group, equipment, unit, base, description, cues, load = false) {
    return Object.freeze({ id, name, group, equipment, unit, base, description, cues: Object.freeze(cues), load });
  }

  const catalog = Object.freeze({
    pushup: exercise("pushup", "腕立て伏せ", "胸・腕", "body", "reps", 6,
      "胸と腕で床を押す自重トレーニングです。",
      ["頭からかかとまでを一直線にする。", "肘を真横に開きすぎず、胸をゆっくり下ろす。"]),
    kneePushup: exercise("kneePushup", "膝つき腕立て伏せ", "胸・腕", "body", "reps", 8,
      "膝をついて腕立て伏せの動きを練習します。",
      ["肩から膝までを一直線に保つ。", "胸を床に近づけ、手のひら全体で押し戻す。"]),
    squat: exercise("squat", "スクワット", "脚・お尻", "body", "reps", 10,
      "太ももとお尻を使って、しゃがむ動きを練習します。",
      ["足裏全体で床を踏み、膝をつま先と同じ方向に向ける。", "動きをコントロールできる深さから始める。"]),
    crunch: exercise("crunch", "クランチ", "体幹", "body", "reps", 8,
      "肩甲骨を少し持ち上げて、お腹に力を入れます。",
      ["膝を曲げて仰向けになる。", "息を吐きながら、お腹を縮めて肩を持ち上げる。"]),
    bridge: exercise("bridge", "ヒップリフト", "お尻・もも裏", "body", "reps", 10,
      "仰向けの姿勢からお尻を持ち上げます。",
      ["両足を床につけ、膝を曲げる。", "腰を反らせすぎず、お尻に力を入れて持ち上げる。"]),
    birdDog: exercise("birdDog", "バードドッグ", "体幹・背中", "body", "reps", 8,
      "四つんばいで、体幹の安定を練習します。左右交互に行い、両側の合計を記録します。",
      ["手は肩の下、膝は股関節の下に置く。", "腰をひねらず、対角の手と脚を伸ばす。"]),
    proneY: exercise("proneY", "うつ伏せYレイズ", "肩・背中", "body", "reps", 8,
      "うつ伏せで両腕を斜め前に上げ、肩甲骨を動かします。",
      ["両腕でY字を作り、親指を上に向ける。", "首を伸ばしたまま両手を少し浮かせ、ゆっくり戻す。"]),
    reverseLunge: exercise("reverseLunge", "リバースランジ", "脚・お尻", "body", "reps", 8,
      "片足ずつ後ろへ踏み出します。左右交互に行い、両側の合計を記録します。",
      ["上体を起こし、前足の足裏全体で床を踏む。", "前足の膝をつま先と同じ方向に向ける。"]),
    plank: exercise("plank", "プランク", "体幹", "body", "sec", 15,
      "前腕とつま先で体を支えます。",
      ["肘を肩の下に置く。", "呼吸を続け、腰を反らさず姿勢を保つ。"]),
    calfRaise: exercise("calfRaise", "カーフレイズ", "ふくらはぎ", "body", "reps", 12,
      "足首をゆっくり伸ばして、かかとを上げ下ろしします。",
      ["必要なら壁に手を添えて、体を安定させる。", "足の親指の付け根を床から離さず、反動をつけない。"]),
    hamstringWalkout: exercise("hamstringWalkout", "ハムストリング・ウォークアウト", "もも裏・お尻", "body", "reps", 5,
      "ヒップリフトの姿勢から、かかとを小さく歩かせます。往復を1回と数えます。",
      ["お尻を少し浮かせ、かかとを一歩ずつ遠ざける。", "腰を反らせず、かかとを元の位置に戻す。"]),
    benchPushup: exercise("benchPushup", "ベンチ腕立て伏せ", "胸・腕", "body", "reps", 7,
      "動かないベンチに手を置き、上体を支えて押します。",
      ["平らな床に固定されたベンチを使う。", "肩から脚までを一直線にして、胸をベンチに近づける。"]),
    benchPress: exercise("benchPress", "ダンベルベンチプレス", "胸・腕", "dumbbell", "reps", 8,
      "ベンチに仰向けになり、ダンベルを胸の上に押し上げます。片手分の重さを記録します。",
      ["肩甲骨をベンチにつけ、足裏を床につける。", "手首を反らしすぎず、左右の重りを同じ速さで動かす。"], true),
    lateralRaise: exercise("lateralRaise", "ダンベルサイドレイズ", "肩", "dumbbell", "reps", 10,
      "腕を横に広げて肩を使います。片手分の重さを記録します。",
      ["軽く肘を曲げたまま、肩の高さを目安に上げる。", "肩をすくめず、重りをゆっくり戻す。"], true),
    dumbbellCurl: exercise("dumbbellCurl", "ダンベルカール", "腕", "dumbbell", "reps", 10,
      "肘を曲げ、ダンベルを持ち上げます。片手分の重さを記録します。",
      ["肘を体の脇に置く。", "体を反らさず、下ろす動きもコントロールする。"], true),
    closePushup: exercise("closePushup", "ナロー腕立て伏せ", "腕・胸", "body", "reps", 5,
      "手幅を肩幅より少し狭め、腕の裏側を使います。",
      ["手の上に肩を乗せ、肘を斜め後ろへ曲げる。", "難しい場合は膝を床につき、無理のない深さで行う。"]),
    reverseSnowAngel: exercise("reverseSnowAngel", "リバーススノーエンジェル", "背中・肩", "body", "reps", 8,
      "うつ伏せで腕を腰の方から頭の方へ伸ばし、肩甲骨を動かします。",
      ["首を伸ばし、視線は床へ向ける。", "腰を反らせず、腕を無理のない範囲でゆっくり動かす。"]),
    dumbbellSquat: exercise("dumbbellSquat", "ゴブレットスクワット", "脚・お尻", "dumbbell", "reps", 8,
      "ダンベルを胸の前に抱えてしゃがみます。ダンベル1個分の重さを記録します。",
      ["ダンベルを体の近くに保つ。", "足裏全体を床につけたまま、ゆっくりしゃがむ。"], true),
    dumbbellRow: exercise("dumbbellRow", "ワンハンドダンベルロー", "背中・腕", "dumbbell", "reps", 8,
      "片手で重りを引きます。左右同じ回数を行い、片側の回数と重さを記録します。",
      ["空いている手を安定した台か太ももに置く。", "上体の向きを保ち、肘を腰に向けて引く。"], true),
    floorPress: exercise("floorPress", "ダンベルフロアプレス", "胸・腕", "dumbbell", "reps", 8,
      "床に仰向けになって重りを押します。ダンベル片手分の重さを記録します。",
      ["膝を立て、重りの真下に肘を置く。", "上腕を床にそっとつけてから押し戻す。"], true),
    dumbbellHinge: exercise("dumbbellHinge", "ダンベルルーマニアンデッドリフト", "お尻・もも裏", "dumbbell", "reps", 8,
      "股関節を曲げ伸ばしします。ダンベル片手分の重さを記録します。",
      ["膝を軽く曲げたまま、お尻を後ろへ引く。", "背中の姿勢を保ち、重りを脚の近くで動かす。"], true),
    legPress: exercise("legPress", "レッグプレス", "脚・お尻", "gym", "reps", 8,
      "マシンで脚を伸ばし、プレートを押します。",
      ["背中と骨盤をシートにつける。", "膝とつま先を同じ方向に向けて、ゆっくり戻す。"], true),
    latPulldown: exercise("latPulldown", "ラットプルダウン", "背中・腕", "gym", "reps", 8,
      "マシンのバーを胸の上部に引きます。",
      ["足を床につけ、バーを手のひらで握る。", "体を大きく揺らさず、肘を下げて引く。"], true),
    chestPress: exercise("chestPress", "マシンチェストプレス", "胸・腕", "gym", "reps", 8,
      "座った姿勢でハンドルを前に押します。",
      ["グリップが胸の高さになるように調整する。", "肩をすくめず、ゆっくり押してゆっくり戻す。"], true),
    legCurl: exercise("legCurl", "レッグカール", "もも裏", "gym", "reps", 8,
      "マシンに合わせた姿勢で膝を曲げ、もも裏を使います。",
      ["膝をマシンの回転軸に合わせる。", "胴体を安定させ、戻す動作もゆっくり行う。"], true),
  });

  const movements = {
    knee: { label: "脚", ids: ["squat", "reverseLunge", "dumbbellSquat", "legPress"] },
    push: { label: "胸・腕", ids: ["kneePushup", "pushup", "floorPress", "chestPress"] },
    pull: { label: "背中", ids: ["proneY", "dumbbellRow", "latPulldown"] },
    hip: { label: "お尻・もも裏", ids: ["bridge", "dumbbellHinge", "legCurl"] },
    core: { label: "体幹", ids: ["birdDog", "crunch", "plank"] },
  };
  const movementFor = Object.fromEntries(Object.values(movements).flatMap(group =>
    group.ids.map(id => [id, group])));

  function oneOf(values, value, fallback) {
    return Object.hasOwn(values, value) ? value : fallback;
  }

  function profile(values = {}) {
    values = values || {};
    const goal = oneOf(labels.goal, values.goal, defaults.goal);
    return {
      equipment: oneOf(labels.equipment, values.equipment, defaults.equipment),
      level: oneOf(labels.level, values.level, defaults.level),
      goal,
      days: [2, 3, 4, 5].includes(Number(values.days)) ? Number(values.days) : defaults.days,
      minutes: [5, 10, 20, 30, 45].includes(Number(values.minutes)) ? Number(values.minutes) : defaults.minutes,
      manualDays: values.manualDays === true,
    };
  }

  function available(values) {
    const { equipment } = profile(values);
    return Object.values(catalog).filter(item => !["benchPushup", "benchPress"].includes(item.id) &&
      (item.equipment === "body" || item.equipment === equipment || (equipment === "gym" && item.equipment === "dumbbell")));
  }

  function alternatives(id, equipment) {
    if (!Object.hasOwn(movementFor, id)) return [];
    const settings = typeof equipment === "string" ? { equipment } : equipment;
    const allowed = new Set(available(settings).map(item => item.id));
    return movementFor[id].ids.filter(option => option !== id && allowed.has(option))
      .map(option => catalog[option]);
  }

  function isDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const day = new Date(`${value}T12:00:00`);
    return !Number.isNaN(day.getTime()) && day.getFullYear() === Number(value.slice(0, 4)) &&
      day.getMonth() + 1 === Number(value.slice(5, 7)) && day.getDate() === Number(value.slice(8));
  }

  function localDate(date = new Date()) {
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return isDateKey(date) ? date : "";
    const value = new Date(date);
    if (Number.isNaN(value.getTime())) return "";
    return [value.getFullYear(), value.getMonth() + 1, value.getDate()]
      .map(part => String(part).padStart(2, "0")).join("-");
  }

  function activityDay(entry) {
    return isDateKey(entry?.activityDay) ? entry.activityDay : entry?.date ? localDate(entry.date) : "";
  }

  function dateAtOffset(date, offset) {
    const day = new Date(`${localDate(date)}T12:00:00`);
    day.setDate(day.getDate() + offset);
    return localDate(day);
  }

  function positiveNumber(value) {
    const result = Number(value);
    return Number.isFinite(result) && result > 0 ? result : 0;
  }

  function setValue(set, exercise) {
    return positiveNumber(exercise.unit === "sec" ? set?.seconds : set?.reps);
  }

  function setsFor(workout, id) {
    return (workout.items || []).filter(item => item?.id === id)
      .flatMap(item => Array.isArray(item.sets) ? item.sets.filter(Boolean) : []);
  }

  function latestFirst(workouts, day = "9999-12-31") {
    return workouts.filter(workout => {
      const recordedDay = activityDay(workout);
      return recordedDay && recordedDay <= day;
    }).sort((left, right) => {
      const leftTime = new Date(left.date || activityDay(left)).getTime();
      const rightTime = new Date(right.date || activityDay(right)).getTime();
      return rightTime - leftTime || activityDay(right).localeCompare(activityDay(left));
    });
  }

  function setWeight(exercise, set) {
    return exercise.load ? round(positiveNumber(set?.weight), 3) : 0;
  }

  function comparableSession(workout, exercise, weight) {
    const items = (workout.items || []).filter(item => item?.id === exercise.id);
    const valuesAtWeight = item => (item.sets || []).filter(set => setWeight(exercise, set) === weight)
      .map(set => setValue(set, exercise)).filter(Boolean);
    const values = items.flatMap(valuesAtWeight);
    if (!values.length) return null;

    const plannedItem = items.find(item => {
      const planned = item.planned;
      return Number.isSafeInteger(planned?.sets) && planned.sets > 0 &&
        Number.isSafeInteger(planned.target) && planned.target > 0 &&
        setWeight(exercise, planned) === weight && valuesAtWeight(item).length > 0;
    });
    const planned = plannedItem?.planned;
    const completed = plannedItem ? valuesAtWeight(plannedItem).slice(0, planned.sets) : values;
    return {
      workout, planned, minimum: Math.min(...completed), maximum: Math.max(...values),
      hitsTarget: Boolean(planned && completed.length === planned.sets && completed.every(value => value >= planned.target)),
    };
  }

  function performance(id, workouts = [], weight = 0) {
    if (!Object.hasOwn(catalog, id)) return { latest: null, best: null };
    const exercise = catalog[id];
    const chosenWeight = setWeight(exercise, { weight });
    const sessions = latestFirst(workouts).map(workout => comparableSession(workout, exercise, chosenWeight))
      .filter(Boolean);
    return {
      latest: sessions[0]?.maximum ?? null,
      best: sessions.length ? Math.max(...sessions.map(session => session.maximum)) : null,
    };
  }

  function boundedTarget(exercise, value) {
    const minimum = exercise.unit === "sec" ? 5 : 1;
    const maximum = exercise.unit === "sec" ? 90 : 24;
    return Math.max(minimum, Math.min(maximum, Math.floor(value)));
  }

  function exerciseTarget(id, values, readiness = "normal", workouts = [], options = {}) {
    if (!Object.hasOwn(catalog, id)) return null;
    const exercise = catalog[id];
    const settings = profile(values);
    const history = latestFirst(workouts, localDate(options.now));
    const previous = history.flatMap(workout => setsFor(workout, id).slice().reverse())
      .find(set => setValue(set, exercise));
    const weight = setWeight(exercise, options.weight === undefined ? previous : { weight: options.weight });
    const sessions = history.map(workout => comparableSession(workout, exercise, weight)).filter(Boolean);
    const [latest, earlier] = sessions;
    const reference = sessions.find(session => session.workout.readiness !== "light") ?? latest;
    const step = exercise.unit === "sec" ? 5 : 1;
    const levelBonus = { beginner: 0, regular: 2, advanced: 4 }[settings.level];
    const enduranceBonus = settings.goal === "endurance" ? 2 : 0;
    const initial = exercise.base + (levelBonus + enduranceBonus) * step;
    let target = reference ? Math.min(reference.planned?.target ?? Infinity, reference.minimum) : initial;
    let reason = reference ? "同じ条件での実績をもとに設定しました。" : "経験と目的に合わせた最初の目安です。";

    if (["hard", "heavy"].includes(latest?.workout.effort)) {
      target = Math.min(target, latest.minimum, latest.planned?.target ?? Infinity) - step;
      reason = "前回はきつかったので、目安を一段軽くしました。";
    } else if (readiness !== "light" && latest?.hitsTarget && earlier?.hitsTarget &&
      latest.workout.effort === "easy" && earlier.workout.effort === "easy" &&
      latest.workout.readiness !== "light" && earlier.workout.readiness !== "light" &&
      latest.planned.sets === earlier.planned.sets && latest.planned.target === earlier.planned.target) {
      target = latest.planned.target + step;
      reason = target === boundedTarget(exercise, target) ? "同じ条件で2回余裕をもって達成できたので、目安を一段上げました。"
        : "目安の上限に達したので、今のペースを維持します。";
    }
    if (readiness === "light") {
      target *= 0.75;
      reason = "今日は軽めの目安にしました。";
    }
    return { target: boundedTarget(exercise, target), weight, reason };
  }

  function estimatedSeconds(items, rest) {
    const workingSeconds = items.reduce((total, item) => {
      const exercise = catalog[item.id];
      const secondsPerUnit = exercise.unit === "sec" ? 1 : item.id === "dumbbellRow" ? 8 : 4;
      return total + item.target * secondsPerUnit * item.sets;
    }, 0);
    const sets = items.reduce((total, item) => total + item.sets, 0);
    return 30 + items.length * 20 + workingSeconds + Math.max(0, sets - 1) * rest;
  }

  function planCandidates(settings, history, useBodyweight, variant) {
    const equipment = useBodyweight ? "body" : settings.equipment;
    const allowed = new Set(available({ equipment }).map(item => item.id));
    const latestUse = new Map();
    for (const workout of history) for (const item of workout.items || []) {
      if (!Object.hasOwn(catalog, item?.id) || !item.sets?.some(set => setValue(set, catalog[item.id]))) continue;
      const group = movementFor[item.id];
      const day = activityDay(workout);
      if (day > (latestUse.get(group) ?? "")) latestUse.set(group, day);
    }
    const programOrders = { A: ["knee", "push", "pull", "hip", "core"], B: ["hip", "pull", "core", "knee", "push"] };
    const groups = Object.hasOwn(programOrders, variant)
      ? programOrders[variant].map(key => movements[key])
      : Object.values(movements).sort((a, b) => (latestUse.get(a) ?? "").localeCompare(latestUse.get(b) ?? ""));
    return groups.map(group => {
        const possible = group.ids.filter(id => allowed.has(id));
        const equivalentEquipment = possible.filter(id => catalog[id].equipment === equipment);
        const options = equivalentEquipment.length ? equivalentEquipment : possible;
        if (variant === "B" && options.length > 1 && !(group === movements.push && settings.level === "beginner")) return options.at(-1);
        const familiar = history.flatMap(workout => workout.items || [])
          .find(item => options.includes(item?.id) && item.sets?.some(set => setValue(set, catalog[item.id])));
        if (familiar) return familiar.id;
        if (!useBodyweight && settings.level !== "beginner") {
          if (group === movements.push && options.includes("pushup")) return "pushup";
          if (group === movements.core) return "plank";
        }
        return options[0];
      });
  }

  function shortenToFit(items, budget, rest) {
    while (estimatedSeconds(items, rest) > budget) {
      const reduce = items.reduce((highest, item) => {
        const step = catalog[item.id].unit === "sec" ? 5 : 1;
        return item.target > step && (!highest || item.target > highest.target) ? item : highest;
      }, null);
      if (!reduce) break;
      const exercise = catalog[reduce.id];
      const step = exercise.unit === "sec" ? 5 : 1;
      reduce.target = boundedTarget(exercise, reduce.target - step);
    }
  }

  function plan(values, readiness = "normal", workouts = [], now = new Date(), variant) {
    const settings = profile(values);
    const history = latestFirst(workouts, localDate(now));
    const loadedDates = new Set(history.filter(workout => workout.readiness !== "light")
      .map(activityDay));
    const needsRecovery = loadedDates.has(dateAtOffset(now, -1)) && loadedDates.has(dateAtOffset(now, -2));
    const intensity = needsRecovery ? "light" : oneOf(labels.readiness, readiness, "normal");
    const isRecovery = intensity === "light";
    const budgetMinutes = isRecovery ? Math.min(20, settings.minutes) : settings.minutes;
    const rest = budgetMinutes === 5 || isRecovery ? 45 : settings.goal === "strength" ? 90 : 60;
    const budget = budgetMinutes * 60;
    const maxMovements = { 5: 2, 10: 3, 20: 4, 30: 4, 45: 5 }[budgetMinutes];
    const maxSets = isRecovery ? 1 : { 5: 1, 10: 2, 20: 2, 30: 3, 45: 4 }[budgetMinutes];
    const ids = planCandidates(settings, history, isRecovery, variant);
    const choices = ids.slice(0, maxMovements).map(id => {
      const { target, weight } = exerciseTarget(id, settings, intensity, history, { now });
      return { id, sets: 1, target, weight };
    });
    const items = choices.slice(0, 2);
    shortenToFit(items, budget, rest);
    for (const item of choices.slice(2)) {
      if (estimatedSeconds([...items, item], rest) <= budget) items.push(item);
    }
    for (let round = 2; round <= maxSets; round += 1) for (const item of items) {
      item.sets += 1;
      if (estimatedSeconds(items, rest) > budget) item.sets -= 1;
    }

    const title = budgetMinutes === 5 ? "5分メニュー" : isRecovery ? "軽めの全身トレーニング" : "全身トレーニング";
    const reason = needsRecovery ? "筋トレが2日続いたので、今日は自重で軽めに動きます。" :
      isRecovery ? "各種目を軽めに1セットずつ、無理なく進めます。" :
      variant ? `今日は${movementFor[items[0].id].label}から始め、全身を鍛えます。` :
      history.length ? `記録をもとに、最近の出番が少ない${movementFor[items[0].id].label}から始めます。` :
      "使える器具と経験に合わせて、始めやすい種目を組みました。";
    const estimate = estimatedSeconds(items, rest);
    return {
      title, reason, description: reason, readiness: intensity, equipment: isRecovery ? "body" : settings.equipment,
      minutes: Math.ceil(estimate / 60), timeBudgetMinutes: budgetMinutes, estimatedSeconds: estimate,
      rest, isRecovery, items,
    };
  }

  function mondayOf(value) {
    const date = new Date(`${localDate(value)}T12:00:00`);
    return dateAtOffset(value, -((date.getDay() + 6) % 7));
  }

  function weeklyTarget(values, workouts = [], runs = [], now = new Date()) {
    const settings = profile(values);
    if (settings.manualDays) return settings.days;

    const monday = mondayOf(now);
    const earliest = dateAtOffset(monday, -14);
    const oldestWeekEnd = dateAtOffset(monday, -8);
    const recordedDays = [...workouts, ...runs].map(activityDay).filter(Boolean);
    if (!recordedDays.some(day => day <= oldestWeekEnd)) return defaults.days;
    const previousDays = new Set(recordedDays.filter(day => day >= earliest && day < monday));
    return Math.max(2, Math.min(4, Math.round(previousDays.size / 2)));
  }

  function week(workouts = [], runs = [], now = new Date()) {
    const monday = mondayOf(now);
    const today = localDate(now);
    const sessions = Array.from({ length: 7 }, (_, day) => ({
      date: dateAtOffset(monday, day),
      count: 0,
      minutes: 0,
      distance: 0,
    }));
    const daily = new Map(sessions.filter(session => session.date <= today).map(session => [session.date, session]));
    for (const workout of workouts) {
      const session = daily.get(activityDay(workout));
      if (session) {
        session.count += 1;
        session.minutes += positiveNumber(workout.duration) / 60;
      }
    }
    for (const run of runs) {
      const session = daily.get(activityDay(run));
      if (session) {
        session.count += 1;
        session.minutes += positiveNumber(run.duration) / 60;
        session.distance += positiveNumber(run.distance);
      }
    }
    return {
      count: sessions.filter(session => session.count > 0).length,
      minutes: Math.round(sessions.reduce((total, session) => total + session.minutes, 0)),
      sessions,
      distance: round(sessions.reduce((total, session) => total + session.distance, 0), 3),
    };
  }

  function round(value, decimals) {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  }

  function movementBests(workouts) {
    const exercises = {};
    for (const workout of workouts) {
      const volumes = {};
      for (const item of workout.items || []) {
        if (!Object.hasOwn(catalog, item.id)) continue;
        const movement = catalog[item.id];
        for (const set of item.sets || []) {
          if (!set) continue;
          const value = setValue(set, movement);
          if (!value) continue;
          const weight = setWeight(movement, set);
          const record = exercises[item.id] ||= { reps: 0, seconds: 0, weight: 0, volume: 0, repsByWeight: {} };
          if (movement.unit === "sec") record.seconds = Math.max(record.seconds, value);
          else record.reps = Math.max(record.reps, value);
          if (movement.load) {
            record.weight = Math.max(record.weight, weight);
            record.repsByWeight[weight] = Math.max(record.repsByWeight[weight] || 0, value);
            volumes[item.id] = (volumes[item.id] || 0) + weight * value;
          }
        }
      }
      for (const [id, volume] of Object.entries(volumes)) {
        exercises[id].volume = Math.max(exercises[id].volume, round(volume, 2));
      }
    }
    return exercises;
  }

  function runningBests(runs) {
    const result = { distance: 0, duration: 0, pace: 0 };
    for (const run of runs) {
      const distance = round(positiveNumber(run.distance), 3);
      const duration = positiveNumber(run.duration);
      result.distance = Math.max(result.distance, distance);
      result.duration = Math.max(result.duration, duration);
      if (distance >= 1 && duration > 0) {
        const pace = Math.round(duration / distance);
        if (pace > 0 && (!result.pace || pace < result.pace)) result.pace = pace;
      }
    }
    return result;
  }

  function bests(workouts = [], runs = []) {
    return { exercises: movementBests(workouts), run: runningBests(runs) };
  }

  function difference(label, previous, value, unit, lowerIsBetter = false) {
    if (!value) return [];
    const delta = previous ? round(lowerIsBetter ? previous - value : value - previous, 3) : null;
    return [{ label, previous: previous || null, value, delta, unit }];
  }

  function compareWorkout(workout, priorWorkouts = [], settings) {
    const results = movementBests([workout]);
    const history = latestFirst(priorWorkouts.filter(entry => entry !== workout && (!workout.id || entry.id !== workout.id)));
    const records = movementBests(history);
    const nextHistory = [workout, ...history];
    return Object.entries(results).flatMap(([id, result]) => {
      const exercise = catalog[id];
      const weights = exercise.load ? Object.keys(result.repsByWeight).map(Number).sort((a, b) => b - a) : [0];
      const comparisons = weights.map(weight => {
        const { latest: previous, best } = performance(id, history, weight);
        const value = exercise.load ? result.repsByWeight[weight] : exercise.unit === "sec" ? result.seconds : result.reps;
        const next = exerciseTarget(id, settings, "normal", nextHistory, { weight, now: workout.date });
        return {
          id, weight, label: exercise.load ? `${exercise.name}（${weight} kg）` : exercise.name,
          previous, best, value, delta: best === null ? null : value - best,
          unit: exercise.unit === "sec" ? "秒" : "回", nextTarget: next.target, nextReason: next.reason,
        };
      });
      if (result.weight > 0) {
        const lastWeightedSession = history.find(entry => setsFor(entry, id)
          .some(set => setValue(set, exercise) && setWeight(exercise, set)));
        const previous = lastWeightedSession ? movementBests([lastWeightedSession])[id].weight : null;
        const best = records[id]?.weight || null;
        comparisons.push({
          id, weight: result.weight, label: `${exercise.name}・最高重量`, unit: "kg",
          previous, best, value: result.weight, delta: best === null ? null : round(result.weight - best, 3),
          nextTarget: null, nextReason: "",
        });
      }
      return comparisons;
    });
  }

  function compareRun(run, priorRuns = []) {
    const previous = runningBests(priorRuns);
    const value = runningBests([run]);
    return [
      ...difference("最長距離", previous.distance, value.distance, "km"),
      ...difference("最長時間", previous.duration, value.duration, "秒"),
      ...difference("最速ペース", previous.pace, value.pace, "秒/km", true),
    ];
  }

  const training = Object.freeze({
    activityDay, alternatives, available, bests, catalog, compareRun, compareWorkout, defaults,
    estimatedSeconds, exerciseTarget, labels, localDate, performance, plan, profile, shortenToFit, week, weeklyTarget,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = training;
  else globalThis.Training = training;
})();
