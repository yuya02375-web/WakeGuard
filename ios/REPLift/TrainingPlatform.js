(() => {
  const post = request => globalThis.webkit.messageHandlers.replift.postMessage(request);
  const watchers = new Map();
  let nextWatch = 0;
  let run = { phase: "idle" };
  let route = [];
  let cameraResult;
  let vibration = false;
  const supported = new Set(["pushup", "kneePushup", "closePushup", "squat", "dumbbellSquat", "crunch", "bridge", "plank", "reverseLunge"]);
  const send = request => post(request).catch(error => console.warn("REP LIFT native", request.op, error));
  const start = options => {
    const parsed = JSON.parse(options);
    post({ op: "runStart", options: parsed }).catch(() => globalThis.__repliftGpsRun?.({
      phase: "idle", gps: "error", failedStartId: parsed.startRequestId,
    }));
  };
  globalThis.RepLiftNative = Object.freeze({
    restEndOnly: true,
    updateWorkoutRest: (id, until, count) => send({op:"restNotice", id, until, count}),
    updateHomeSummary: json => send({op:"scheduleTraining", ...JSON.parse(json)}),
    requestReminderPermissions: () => post({op:"notificationPermission"})
      .then(granted => globalThis.__repliftNotice?.(granted ? "通知を利用できます。" : "iPhoneの設定でREP LIFTの通知を許可してください。"))
      .catch(() => globalThis.__repliftNotice?.("通知設定を確認できませんでした。")),
    playStrengthCue: (sound, vibration) => send({op:"setCue", sound, vibration}),
    getGpsRun: () => JSON.stringify(run),
    startConfiguredGpsRun: start,
    startTimerRun: start,
    pauseGpsRun: id => send({ op: "runPause", id }),
    resumeGpsRun: id => send({ op: "runResume", id }),
    finishGpsRun: id => send({ op: "runFinish", id }),
    clearGpsRun: id => send({ op: "runClear", id }),
    markGpsLap: id => send({ op: "runLap", id }),
    switchGpsRunToIndoor: id => send({ op: "runIndoor", id }),
    getFinishedRunRoute: id => JSON.stringify(id === run.id && run.phase === "finished" ? route : null),
    supportsCameraRepCount: id => supported.has(id),
    openCameraRepCount: (exercise, setKey, target, sound) => post({ op: "cameraOpen", exercise, setKey, target, sound })
      .catch(() => globalThis.__repliftCameraUnavailable?.()),
    updateCameraFeedback: enabled => { vibration = !!enabled; },
    openCameraPractice: exercise => post({op:"cameraOpen", exercise, setKey:"practice", practice:true, vibration})
      .catch(()=>globalThis.__repliftCameraUnavailable?.()),
    openCameraWorkout: json => post({op:"cameraOpen", ...JSON.parse(json), vibration})
      .catch(()=>globalThis.__repliftCameraUnavailable?.()),
    getCameraRepResult: () => cameraResult ? JSON.stringify(cameraResult) : null,
    acknowledgeCameraRepResult(id) {
      if (id === cameraResult?.id) cameraResult = null;
      send({ op: "cameraAcknowledge", id });
    },
  });
  const restore = () => send({ op: "nativeRestore" });
  document.addEventListener("DOMContentLoaded", restore);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) restore(); });

  globalThis.RepLiftIOS = Object.freeze({
    load: () => post({ op: "load" }),
    save: value => post({ op: "save", json: JSON.stringify(value) }),
    setKeepScreenAwake: enabled => post({ op: "awake", enabled }).catch(() => {}),
    export: (name, text) => post({ op: "export", name, text }),
    shareActivity: (days, enabled) => post({ op: "activityShare", days, ...(typeof enabled === "boolean" ? { enabled } : {}) }).then(JSON.parse),
    receive(type, value) {
      if (type === "surface") {
        if (globalThis.__repliftOpenSurface) globalThis.__repliftOpenSurface(value.destination);
        else globalThis.__repliftInitialDestination = value.destination;
        return;
      }
      if (type === "run") {
        run = value.state;
        route = value.route;
        if (run.intervalPlan) run.interval = globalThis.RunTracker?.intervalAt(run.intervalPlan, run.seconds);
        globalThis.__repliftGpsRun?.(run);
        return;
      }
      if (type === "camera") {
        cameraResult = value;
        globalThis.__repliftCameraRepResult?.();
        return;
      }
      for (const watch of watchers.values()) {
        clearTimeout(watch.timeout);
        if (type === "position") watch.position(value);
        else watch.error(value);
      }
    },
    geolocation: {
      watchPosition(position, error, options = {}) {
        const id = ++nextWatch;
        const timeout = setTimeout(() => error({ code: 3, message: "位置情報の取得を待っています" }), options.timeout ?? 20000);
        watchers.set(id, { position, error, timeout });
        post({ op: "watch" }).catch(() => error({ code: 2 }));
        return id;
      },
      clearWatch(id) {
        clearTimeout(watchers.get(id)?.timeout);
        watchers.delete(id);
        if (!watchers.size) post({ op: "stop" }).catch(() => {});
      },
    },
  });
})();
