(function (global) {
  'use strict';

  const EARTH_RADIUS_METERS = 6_371_000;
  const MAX_ACCURACY_METERS = 45;
  const MAX_FIX_AGE_MS = 20_000;
  const MAX_FIX_GAP_MS = 30_000;
  const MAX_SPEED_METERS_PER_SECOND = 12;
  const STATIONARY_CONFIRM_MS = 5_000;
  const STATIONARY_RADIUS_METERS = 1.5;
  const SPLIT_METERS = 1_000;
  const MAX_INTERVAL_STEPS = 12;
  const MAX_INTERVAL_ROUNDS = 20;
  const INTERVAL_MODES = new Set(['run', 'walk']);
  const TIMER_CHECKPOINT = 'rep-lift-timer-run';
  const RUN_MODES = new Set(['outdoor', 'treadmill', 'manual']);
  const NATIVE_ROUTE_POINTS = 16000;
  const MAX_PRESETS = 50;
  const training = typeof module !== 'undefined' && module.exports ? require('./training.js') : global.Training;
  const readEvidence = value => training?.readRunEvidence(value) ?? null;

  function cleanText(value, length) {
    return typeof value === 'string' ? value.trim().slice(0, length) : '';
  }

  function distanceBetween(from, to) {
    const radians = Math.PI / 180;
    const latitudeDelta = (to.latitude - from.latitude) * radians;
    const longitudeDelta = (to.longitude - from.longitude) * radians;
    const square = Math.sin(latitudeDelta / 2) ** 2
      + Math.cos(from.latitude * radians) * Math.cos(to.latitude * radians)
      * Math.sin(longitudeDelta / 2) ** 2;
    return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, square)));
  }

  function readFix(position, now) {
    const { latitude, longitude, accuracy } = position.coords ?? {};
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
      || !Number.isFinite(longitude) || Math.abs(longitude) > 180
      || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > MAX_ACCURACY_METERS) {
      return null;
    }

    const timestamp = Number.isFinite(position.timestamp) ? position.timestamp : now;
    if (timestamp < now - MAX_FIX_AGE_MS || timestamp > now + 1000) return null;
    return { latitude, longitude, accuracy, timestamp };
  }

  function pace(seconds, distanceKm) {
    const result = Math.round(seconds / distanceKm);
    return seconds > 0 && result > 0 && Number.isFinite(result) ? result : null;
  }

  function localDay(timestamp) {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function newId() {
    return global.crypto?.randomUUID?.() ?? `run-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function timerStorage() {
    try {
      return global.document ? global.localStorage : null;
    } catch {
      return null;
    }
  }

  class RunTracker {
    constructor({
      onChange = () => {},
      geolocation = global.navigator?.geolocation,
      secureContext = global.isSecureContext !== false || typeof global.RepLiftNative?.requestLocation === "function",
      document = global.document,
      now = Date.now,
      native = global.RepLiftNative,
      storage = timerStorage(),
    } = {}) {
      this.onChange = onChange;
      this.geolocation = secureContext ? geolocation : null;
      this.document = document;
      this.now = now;
      this.storage = storage;
      this.savedSecond = -1;
      this.recovered = false;
      this.native = typeof native?.getGpsRun === 'function' ? native : null;
      this.nativeRun = null;
      this.nativeStarting = false;
      this.nativeStartId = null;
      this.finishRequest = null;
      this.phase = 'idle';
      this.gps = 'off';
      this.source = 'manual';
      this.date = null;
      this.id = null;
      this.activityDay = null;
      this.goalSeconds = null;
      this.goalMeters = null;
      this.intervalPlan = null;
      this.goalPaceSeconds = null;
      this.mode = 'outdoor';
      this.practice = '';
      this.courseSlotId = '';
      this.manualLaps = [];
      this.sound = false;
      this.vibration = false;
      this.paceGuide = RunTracker.paceGuide();
      this.resetEvidence();
      this.nativeStartingTrack = false;
      this.routeEnabled = false;
      this.paceLegs = [];
      this.paceStep = null;
      this.paceMeters = 0;
      this.paceTime = 0;
      this.distanceMeters = 0;
      this.splitDistanceMeters = 0;
      this.splitSeconds = 0;
      this.splitPaceSeconds = null;
      this.accumulatedMs = 0;
      this.startedAt = null;
      this.timer = null;
      this.lastEmittedSecond = null;
      this.watchId = null;
      this.watchGeneration = 0;
      this.watchStartedAt = null;
      this.lastFix = null;
      this.accuracyMeters = null;
      this.onVisibility = this.onVisibility.bind(this);
      if (this.native) {
        const snapshot = JSON.parse(this.native.getGpsRun());
        if (snapshot.id) this.nativeRun = snapshot;
        global.__repliftGpsRun = (state) => this.acceptNative(state);
      }
      if (!this.nativeRun) this.restoreTimer();
    }

    get isNativeGps() { return Boolean(this.native); }

    get canGps() {
      return this.isNativeGps || typeof this.geolocation?.watchPosition === 'function';
    }

    snapshot() {
      if (this.nativeRun) return this.nativeRun;
      const elapsed = this.accumulatedMs + this.currentIntervalMs();
      const seconds = Math.floor(elapsed / 1000);
      const distanceKm = Math.round(this.distanceMeters) / 1000;
      return {
        phase: this.nativeStarting ? 'starting' : this.phase,
        seconds,
        distanceKm,
        distanceMeters: Math.floor(this.distanceMeters),
        paceSeconds: pace(seconds, distanceKm),
        splitPaceSeconds: this.splitPaceSeconds,
        gps: this.gps,
        canGps: this.canGps,
        source: this.nativeStarting && this.nativeStartingTrack ? 'gps' : this.source,
        mode: this.mode,
        practice: this.practice,
        courseSlotId: this.courseSlotId,
        manualLaps: this.manualLaps.map(mark => [...mark]),
        recentPaceSeconds: this.recentPace(seconds),
        ...(this.phase === 'finished' ? { runEvidence: this.evidence(elapsed) } : {}),
        date: this.date,
        id: this.id,
        activityDay: this.activityDay,
        recovered: this.recovered,
        ...(this.goalSeconds ? { goalSeconds: this.goalSeconds } : {}),
        ...(this.goalMeters ? { goalMeters: this.goalMeters } : {}),
        ...(this.goalPaceSeconds ? { goalPaceSeconds: this.goalPaceSeconds } : {}),
        ...(this.intervalPlan && {
          intervalPlan: this.intervalPlan,
          interval: RunTracker.intervalAt(this.intervalPlan, seconds),
        }),
        accuracyMeters: this.accuracyMeters,
        foreground: !this.document?.hidden,
      };
    }

    acceptNative(state) {
      if (!state || typeof state.phase !== 'string') return;
      if (state.id) {
        this.nativeStarting = false;
        this.nativeStartId = null;
        this.goalSeconds = null;
        this.goalMeters = null;
        this.intervalPlan = null;
        this.nativeRun = state;
        this.emit();
        if (state.phase === 'finished' && this.finishRequest?.id === state.id) this.settleFinish(state);
      } else if (this.nativeStarting && ['denied', 'unavailable', 'error'].includes(state.gps) &&
        (this.nativeStartId === null || state.failedStartId === this.nativeStartId)) {
        const tryNativeTimer = this.nativeStartingTrack;
        this.nativeStarting = false;
        this.nativeStartId = null;
        this.start({ gps: false, fallback: state.gps, goalSeconds: this.goalSeconds,
          goalMeters: this.goalMeters, intervalPlan: this.intervalPlan, goalPaceSeconds: this.goalPaceSeconds,
          mode: this.mode, practice: this.practice, courseSlotId: this.courseSlotId, sound: this.sound,
           vibration: this.vibration, ...this.paceGuide, nativeTimer: tryNativeTimer });
      } else if (this.nativeRun) {
        this.nativeRun = null;
        this.settleFinish(null);
        this.emit();
      }
    }

    start({ gps = true, fallback = 'off', goalSeconds = null, goalMeters = null, intervalPlan = null,
      goalPaceSeconds = null, mode = 'outdoor', practice, courseSlotId,
       sound = false, vibration = false, saveRoute = false, nativeTimer = true, paceCue, paceCueSound, paceCueVibration } = {}) {
      if (this.nativeRun || this.nativeStarting || this.phase !== 'idle') return this.snapshot();
      const goal = RunTracker.timeGoal(goalSeconds);
      const distanceGoal = goal ? null : RunTracker.distanceGoal(goalMeters);
      const plan = RunTracker.intervalPlan(intervalPlan);
      const configuredBridge = typeof this.native?.startConfiguredGpsRun === 'function';
      const validMode = RUN_MODES.has(mode) ? mode : 'outdoor';
      gps = Boolean(gps) && validMode === 'outdoor';
      if (gps && this.native && (distanceGoal || plan || goalPaceSeconds || saveRoute) && !configuredBridge) {
        gps = false;
        fallback = 'unavailable';
      }
      this.clearSession();
      this.goalSeconds = goal;
      this.goalMeters = distanceGoal;
      this.intervalPlan = plan;
      this.goalPaceSeconds = RunTracker.paceGoal(goalPaceSeconds);
      this.mode = validMode;
      this.practice = cleanText(practice, 60);
      this.courseSlotId = cleanText(courseSlotId, 128);
      this.sound = sound === true;
      this.vibration = vibration === true;
      this.paceGuide = RunTracker.paceGuide({ paceCue, paceCueSound, paceCueVibration });
      this.routeEnabled = saveRoute === true && gps;
      const canStartNativeTimer = nativeTimer && typeof this.native?.startTimerRun === 'function';
      if (gps && this.native || !gps && canStartNativeTimer) {
        this.nativeStarting = true;
        this.nativeStartingTrack = gps;
        if (configuredBridge && typeof this.native.startTimerRun === 'function') this.nativeStartId = newId();
        this.emit();
        const options = JSON.stringify({ goalSeconds: goal, goalMeters: distanceGoal, intervalPlan: plan,
          goalPaceSeconds: this.goalPaceSeconds, mode: this.mode, practice: this.practice, courseSlotId: this.courseSlotId,
           sound: this.sound, vibration: this.vibration, ...this.paceGuide, saveRoute: this.routeEnabled, trackGps: gps, fallback,
          startRequestId: this.nativeStartId });
        if (!gps) this.native.startTimerRun(options);
        else if (configuredBridge) this.native.startConfiguredGpsRun(options);
        else this.native.startGpsRun(goal ?? 0);
        return this.snapshot();
      }
      this.source = gps && this.canGps ? 'gps' : 'manual';
      this.gps = this.source === 'gps' ? 'searching' : gps ? 'unavailable' : fallback;
      this.startedAt = this.now();
      this.wallStarted = this.startedAt;
      this.date = new Date(this.startedAt).toISOString();
      this.id = newId();
      this.activityDay = localDay(this.startedAt);
      this.phase = 'running';
      this.saveTimer(true);
      this.document?.addEventListener('visibilitychange', this.onVisibility);
      this.startTicker();
      this.startWatch();
      return this.emit();
    }

    markLap() {
      if (this.nativeRun) {
        if (this.nativeRun.phase === 'running') this.native.markGpsLap?.(this.nativeRun.id);
        return this.snapshot();
      }
      const state = this.snapshot();
      if (state.phase !== 'running' || state.seconds < 1 || this.manualLaps.length >= 500 ||
          state.seconds <= (this.manualLaps.at(-1)?.[0] ?? 0)) return state;
      this.manualLaps.push([state.seconds, Math.round(this.distanceMeters)]);
      this.saveTimer(true);
      return this.emit();
    }

    switchToIndoor() {
      const state = this.snapshot();
      if (!['running', 'paused'].includes(state.phase) || state.mode !== 'outdoor' || state.distanceMeters > 0) return state;
      if (this.nativeRun) {
        this.native.switchGpsRunToIndoor?.(state.id);
        return this.snapshot();
      }
      this.stopWatch();
      this.mode = 'treadmill';
      this.source = 'manual';
      this.gps = 'off';
      this.routeEnabled = false;
      this.saveTimer(true);
      return this.emit();
    }

    finishedRoute(id) {
      if (!this.nativeRun || this.nativeRun.id !== id || this.nativeRun.phase !== 'finished') return null;
      try { return RunTracker.route(JSON.parse(this.native.getFinishedRunRoute?.(id) ?? 'null')); }
      catch { return null; }
    }

    pause() {
      if (this.nativeRun) {
        if (this.nativeRun.phase === 'running') this.native.pauseGpsRun(this.nativeRun.id);
        return this.snapshot();
      }
      if (this.phase !== 'running') return this.snapshot();
      this.accumulatedMs += this.currentIntervalMs();
      this.startedAt = null;
      this.phase = 'paused';
      this.pausedSince = this.now();
      this.saveTimer(true);
      this.stopTicker();
      this.stopWatch();
      return this.emit();
    }

    resume() {
      if (this.nativeRun) {
        if (this.nativeRun.phase === 'paused') this.native.resumeGpsRun(this.nativeRun.id);
        return this.snapshot();
      }
      if (this.phase !== 'paused') return this.snapshot();
      this.closeManualPause();
      this.startedAt = this.now();
      this.phase = 'running';
      this.recovered = false;
      this.saveTimer(true);
      this.startTicker();
      this.startWatch();
      return this.emit();
    }

    finish() {
      if (this.nativeRun) {
        const { id, phase } = this.nativeRun;
        if (phase === 'finished') return this.nativeRun;
        if (this.finishRequest) return this.finishRequest.promise;
        let resolve;
        const promise = new Promise((done) => { resolve = done; });
        this.finishRequest = { id, promise, resolve, timeout: setTimeout(() => this.settleFinish(null), 8000) };
        this.native.finishGpsRun(id);
        return promise;
      }
      if (this.phase === 'idle') return null;
      if (this.phase === 'running') this.accumulatedMs += this.currentIntervalMs();
      this.startedAt = null;
      this.phase = 'finished';
      this.closeManualPause();
      this.wallFinished = this.now();
      this.saveTimer(true);
      this.stopTicker();
      this.stopWatch();
      this.document?.removeEventListener('visibilitychange', this.onVisibility);
      return this.emit();
    }

    settleFinish(state) {
      if (!this.finishRequest) return;
      const request = this.finishRequest;
      this.finishRequest = null;
      clearTimeout(request.timeout);
      request.resolve(state);
    }

    acknowledgeSaved(id) {
      const snapshot = this.snapshot();
      if (snapshot.phase === 'finished' && snapshot.id === id) this.reset();
    }

    reset() {
      if (this.nativeRun) {
        this.native.clearGpsRun(this.nativeRun.id);
        return this.snapshot();
      }
      try { this.storage?.removeItem(TIMER_CHECKPOINT); } catch { }
      this.clearSession();
      return this.emit();
    }

    clearSession() {
      this.stopTicker();
      this.stopWatch();
      this.document?.removeEventListener('visibilitychange', this.onVisibility);
      this.phase = 'idle';
      this.gps = 'off';
      this.source = 'manual';
      this.date = null;
      this.id = null;
      this.activityDay = null;
      this.goalSeconds = null;
      this.goalMeters = null;
      this.intervalPlan = null;
      this.goalPaceSeconds = null;
      this.mode = 'outdoor';
      this.practice = '';
      this.courseSlotId = '';
      this.manualLaps = [];
      this.sound = false;
      this.vibration = false;
      this.paceGuide = RunTracker.paceGuide();
      this.resetEvidence();
      this.nativeStartingTrack = false;
      this.routeEnabled = false;
      this.clearPace();
      this.recovered = false;
      this.savedSecond = -1;
      this.distanceMeters = 0;
      this.splitDistanceMeters = 0;
      this.splitSeconds = 0;
      this.splitPaceSeconds = null;
      this.accumulatedMs = 0;
      this.startedAt = null;
    }

    restoreTimer() {
      try {
        const saved = JSON.parse(this.storage?.getItem(TIMER_CHECKPOINT) ?? 'null');
        if (!saved || typeof saved.id !== 'string' || !saved.id
          || !Number.isFinite(Date.parse(saved.date)) || !/^\d{4}-\d{2}-\d{2}$/.test(saved.activityDay)
          || !Number.isSafeInteger(saved.elapsed) || saved.elapsed < 0
          || !['running', 'paused', 'finished'].includes(saved.phase)) return;
        this.id = saved.id;
        this.date = saved.date;
        this.activityDay = saved.activityDay;
        this.accumulatedMs = saved.elapsed;
        this.phase = saved.phase === 'finished' ? 'finished' : 'paused';
        this.recovered = saved.phase !== 'finished';
        this.gps = ['unavailable', 'denied', 'error'].includes(saved.gps) ? saved.gps : 'off';
        this.goalSeconds = RunTracker.timeGoal(saved.goalSeconds);
        this.goalMeters = RunTracker.distanceGoal(saved.goalMeters);
        this.intervalPlan = RunTracker.intervalPlan(saved.intervalPlan);
        this.goalPaceSeconds = RunTracker.paceGoal(saved.goalPaceSeconds);
        this.mode = RUN_MODES.has(saved.mode) ? saved.mode : 'outdoor';
        this.practice = cleanText(saved.practice, 60);
        this.courseSlotId = cleanText(saved.courseSlotId, 128);
        this.manualLaps = RunTracker.laps(saved.manualLaps, Math.floor(this.accumulatedMs / 1000)) ?? [];
        this.source = saved.source === 'gps' ? 'gps' : 'manual';
        this.distanceMeters = Number.isFinite(saved.distanceMeters) && saved.distanceMeters >= 0 ? saved.distanceMeters : 0;
        this.paceGuide = RunTracker.paceGuide(saved);
        this.lastPaceBucket = Number.isSafeInteger(saved.lastPaceBucket) ? Math.max(0, saved.lastPaceBucket) : 0;
        this.paceDriftNotified = saved.paceDriftNotified === true;
        this.wallStarted = Number.isSafeInteger(saved.wallStarted) ? saved.wallStarted : Date.parse(saved.date);
        this.wallFinished = Number.isSafeInteger(saved.wallFinished) ? saved.wallFinished : 0;
        this.pausedSince = Number.isSafeInteger(saved.pausedSince) ? saved.pausedSince : 0;
        this.manualPausedMillis = Number.isSafeInteger(saved.manualPausedMillis) ? saved.manualPausedMillis : 0;
        const proof = readEvidence(saved.runEvidence);
        if (proof) {
          this.segments = proof.segments;
          this.trustedMillis = proof.trustedMillis;
          this.movingMillis = proof.movingMillis;
          this.segmentSpan = (this.segments.at(-1)?.[4] ?? -1) + 1;
          this.evidenceTruncated = proof.truncated === true;
          this.evidenceGaps = proof.gaps ?? [];
          this.gapStarted = this.accumulatedMs;
          this.gapDistance = Math.round(this.distanceMeters * 1000);
          this.everTrusted = this.trustedMillis > 0 || this.distanceMeters > 0;
        }
      } catch { }
    }

    saveTimer(force = false) {
      if (!this.storage || !this.id || this.nativeRun) return;
      const elapsed = Math.floor(this.accumulatedMs + this.currentIntervalMs());
      const seconds = Math.floor(elapsed / 1000);
      if (!force && seconds - this.savedSecond < 5) return;
      const { id, date, activityDay, phase, gps, goalSeconds, goalMeters, intervalPlan,
        goalPaceSeconds, mode, practice, courseSlotId, manualLaps, source, distanceMeters, wallStarted,
        wallFinished, pausedSince, manualPausedMillis, lastPaceBucket, paceDriftNotified } = this;
      try {
        this.storage.setItem(TIMER_CHECKPOINT, JSON.stringify({
          id, date, activityDay, phase, gps, elapsed, goalSeconds, goalMeters, intervalPlan,
          goalPaceSeconds, mode, practice, courseSlotId, manualLaps, source, distanceMeters, wallStarted,
          wallFinished, pausedSince, manualPausedMillis, lastPaceBucket, paceDriftNotified, ...this.paceGuide,
          runEvidence: this.evidence(elapsed),
        }));
        this.savedSecond = seconds;
      } catch { }
    }

    emit(state = this.snapshot()) {
      this.lastEmittedSecond = state.seconds;
      if (!this.nativeRun) this.maybePaceCue(state);
      this.onChange(state);
      return state;
    }

    currentIntervalMs() {
      return this.startedAt === null ? 0 : Math.max(0, this.now() - this.startedAt);
    }

    startTicker() {
      this.stopTicker();
      this.timer = global.setInterval(() => {
        const state = this.snapshot();
        this.saveTimer();
        if (state.seconds !== this.lastEmittedSecond) this.emit(state);
      }, 250);
    }

    stopTicker() {
      if (this.timer !== null) global.clearInterval(this.timer);
      this.timer = null;
    }

    onVisibility() {
      if (this.phase !== 'running') return;
      this.saveTimer(true);
      if (this.document.hidden) {
        this.stopWatch();
        if (this.gps === 'active' || this.gps === 'weak') this.gps = 'searching';
      } else {
        this.startWatch();
      }
      this.emit();
    }

    startWatch() {
      if (this.source !== 'gps' || !this.canGps || this.document?.hidden
        || this.gps === 'denied' || this.watchId !== null) return;

      this.gps = 'searching';
      this.watchStartedAt = this.now();
      const generation = ++this.watchGeneration;
      try {
        const watchId = this.geolocation.watchPosition(
          (position) => {
            if (generation === this.watchGeneration) this.acceptPosition(position);
          },
          (error) => {
            if (generation === this.watchGeneration) this.handleGpsError(error);
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
        );
        if (generation === this.watchGeneration) {
          this.watchId = watchId;
        } else {
          this.geolocation.clearWatch?.(watchId);
        }
      } catch (error) {
        this.handleGpsError(error);
      }
    }

    stopWatch() {
      this.watchGeneration += 1;
      if (this.watchId !== null) this.geolocation?.clearWatch?.(this.watchId);
      this.watchId = null;
      this.watchStartedAt = null;
      this.lastFix = null;
      this.accuracyMeters = null;
      this.clearPace();
      this.breakEvidence();
    }

    handleGpsError(error) {
      const denied = error.code === 1 || error.name === 'NotAllowedError' || error.name === 'SecurityError';
    if (denied) {
      this.stopWatch();
      if (this.distanceMeters === 0) this.source = 'manual';
    } else {
      this.lastFix = null;
      this.clearPace();
      this.breakEvidence();
    }
      this.gps = denied ? 'denied' : error.code === 3 ? 'weak' : 'error';
      this.saveTimer(true);
      this.emit();
    }

    acceptPosition(position) {
      if (this.phase !== 'running' || this.document?.hidden) return;
      if (position.restarted) {
        this.lastFix = null;
        this.breakEvidence();
      }
      const fix = readFix(position, this.now());
      if (!fix) {
        this.gps = 'weak';
        this.accuracyMeters = null;
        this.lastFix = null;
        this.clearPace();
        this.breakEvidence();
        this.emit();
        return;
      }
      if (fix.timestamp < this.watchStartedAt - 1000) return;
      if (this.lastTrustedFix !== null && fix.timestamp - this.lastTrustedFix >= MAX_FIX_GAP_MS) this.breakEvidence();
      const active = Math.max(0, this.accumulatedMs + Math.min(this.now(), fix.timestamp) - this.startedAt);

      this.gps = 'active';
      this.accuracyMeters = Math.round(fix.accuracy);
      const previous = this.lastFix;
      const elapsed = previous ? fix.timestamp - previous.timestamp : 0;
      if (!previous || elapsed >= MAX_FIX_GAP_MS) {
        this.observeEvidence(fix.timestamp, active);
        this.lastFix = fix;
        this.stationaryThroughActiveMillis = active;
        this.clearPace();
      } else if (elapsed > 0) {
        const distance = distanceBetween(previous, fix);
        const noiseFloor = Math.max(5, (previous.accuracy + fix.accuracy) * 0.55);
        const speed = distance / (elapsed / 1000);
        if (speed > MAX_SPEED_METERS_PER_SECOND) {
          this.gps = 'weak';
          this.lastFix = null;
          this.clearPace();
          this.breakEvidence();
        } else {
          this.observeEvidence(fix.timestamp, active);
          if (distance >= noiseFloor) {
            const start = Math.max(0, active - elapsed);
            const from = Math.round(this.distanceMeters * 1000);
            this.distanceMeters += distance;
            if (active > start) {
              this.movingMillis += Math.max(0, active - this.stationaryThroughActiveMillis);
              if (this.segments.length < 30000) {
                this.segments.push([start, active, from, Math.round(this.distanceMeters * 1000), this.segmentSpan]);
              } else this.evidenceTruncated = true;
            }
            this.addSplitSegment(distance, elapsed / 1000);
            const stepAtEnd = this.stepAt(this.snapshot().seconds);
            const stepAtStart = this.stepAt(Math.floor(start / 1000));
            this.addPaceSegment(distance, elapsed / 1000, stepAtStart, stepAtEnd);
            this.lastFix = fix;
            this.stationaryThroughActiveMillis = active;
          } else if (elapsed >= STATIONARY_CONFIRM_MS && distance <= STATIONARY_RADIUS_METERS) {
            this.stationaryThroughActiveMillis = active;
          }
        }
      }
      this.emit();
    }

    resetEvidence() {
      this.segments = [];
      this.evidenceTruncated = false;
      this.evidenceGaps = [];
      this.gapStarted = 0;
      this.gapDistance = 0;
      this.everTrusted = false;
      this.trustedMillis = 0;
      this.movingMillis = 0;
      this.stationaryThroughActiveMillis = 0;
      this.lastTrustedFix = null;
      this.lastTrustedActive = null;
      this.segmentSpan = 0;
      this.wallStarted = 0;
      this.wallFinished = 0;
      this.pausedSince = 0;
      this.manualPausedMillis = 0;
      this.lastPaceBucket = 0;
      this.paceDriftNotified = false;
      this.paceDriftSince = null;
    }

    closeManualPause() {
      if (this.pausedSince) this.manualPausedMillis += Math.max(0, this.now() - this.pausedSince);
      this.pausedSince = 0;
    }

    breakEvidence() {
      if (this.lastTrustedFix !== null) {
        this.segmentSpan += 1;
        this.gapStarted = this.lastTrustedActive;
        this.gapDistance = Math.round(this.distanceMeters * 1000);
      }
      this.lastTrustedFix = null;
      this.lastTrustedActive = null;
      this.paceDriftSince = null;
    }

    observeEvidence(fixTime, active) {
      if (this.lastTrustedFix !== null && fixTime > this.lastTrustedFix) {
        this.trustedMillis += Math.max(0, active - this.lastTrustedActive);
      } else if (this.lastTrustedFix === null && (this.everTrusted || active >= 15000) &&
          active > this.gapStarted && this.evidenceGaps.length < 30000) {
        this.evidenceGaps.push([this.gapStarted, active, this.gapDistance]);
      }
      this.lastTrustedFix = fixTime;
      this.lastTrustedActive = active;
      this.everTrusted = true;
    }

    evidence(active) {
      const manualPausedMillis = this.manualPausedMillis + (this.pausedSince ? Math.max(0, this.now() - this.pausedSince) : 0);
      const trustedMillis = Math.min(active, this.trustedMillis);
      const end = this.wallFinished || this.now();
      const elapsedMillis = Math.max(active + manualPausedMillis, this.wallStarted ? end - this.wallStarted : 0);
      const gapTail = this.lastTrustedActive ?? this.gapStarted;
      const gaps = this.source === 'gps' && active - gapTail > 15000 && this.evidenceGaps.length < 30000
        ? [...this.evidenceGaps, [gapTail, active, Math.round(this.distanceMeters * 1000)]] : this.evidenceGaps;
      return { version: 1, activeMillis: active, elapsedMillis, manualPausedMillis, trustedMillis,
        movingMillis: Math.min(trustedMillis, this.movingMillis), truncated: this.evidenceTruncated,
        segments: this.segments, gaps };
    }

    recentPace(seconds) {
      return this.gps === 'active' && this.paceMeters >= 299.999 && this.paceStep === this.stepAt(seconds)
        ? Math.round(1000 * this.paceTime / this.paceMeters) : null;
    }

    maybePaceCue(state) {
      const { paceCue, paceCueSound, paceCueVibration } = this.paceGuide;
      if (state.phase !== 'running' || state.gps !== 'active' || paceCue === 'off' || this.document?.hidden ||
          (!paceCueSound && !paceCueVibration)) return;
      let message;
      if (paceCue === 'target') {
        const recent = state.recentPaceSeconds;
        if (!recent || !state.goalPaceSeconds) { this.paceDriftSince = null; return; }
        const difference = recent - state.goalPaceSeconds;
        if (Math.abs(difference) <= 15) {
          this.paceDriftSince = null;
          if (this.paceDriftNotified) { this.paceDriftNotified = false; this.saveTimer(true); }
          return;
        }
        if (this.paceDriftNotified) return;
        this.paceDriftSince ??= state.seconds;
        if (state.seconds - this.paceDriftSince < 30) return;
        this.paceDriftNotified = true;
        message = difference > 0 ? '目標ペースよりゆっくりです' : '目標ペースより速いです';
      } else {
        const every = paceCue === '500m' ? 500 : 1000;
        const bucket = Math.floor(state.distanceMeters / every);
        if (bucket <= this.lastPaceBucket) return;
        this.lastPaceBucket = bucket;
        const meters = bucket * every;
        message = meters % 1000 === 0 ? `${meters / 1000}キロ` : `${meters}メートル`;
        if (state.recentPaceSeconds) message += `、1キロあたり${Math.floor(state.recentPaceSeconds / 60)}分${state.recentPaceSeconds % 60}秒`;
      }
      this.saveTimer(true);
      if (paceCueSound && typeof global.SpeechSynthesisUtterance === 'function') {
        try {
          const voice = global.speechSynthesis?.getVoices().find(item => item.localService &&
            item.lang.toLowerCase().split("-")[0] === "ja");
          if (voice) {
            const utterance = new global.SpeechSynthesisUtterance(message);
            utterance.voice = voice;
            global.speechSynthesis.speak(utterance);
          }
        } catch { }
      }
      if (paceCueVibration) global.navigator?.vibrate?.([130, 65, 130]);
    }

    clearPace() {
      this.paceLegs = [];
      this.paceStep = null;
      this.paceMeters = 0;
      this.paceTime = 0;
    }

    stepAt(seconds) {
      const step = this.intervalPlan ? RunTracker.intervalAt(this.intervalPlan, seconds) : null;
      return !step || step.complete ? 0 : step.type === 'run' ? step.index : -1;
    }

    addPaceSegment(meters, seconds, stepAtStart, stepAtEnd) {
      if (stepAtStart < 0 || stepAtStart !== stepAtEnd) {
        this.clearPace();
        return;
      }
      if (this.paceStep !== stepAtEnd) {
        this.clearPace();
        this.paceStep = stepAtEnd;
      }
      this.paceLegs.push([meters, seconds]);
      this.paceMeters += meters;
      this.paceTime += seconds;
      while (this.paceMeters > 300 && this.paceLegs.length) {
        const oldest = this.paceLegs[0];
        const discard = Math.min(this.paceMeters - 300, oldest[0]);
        const elapsed = oldest[1] * discard / oldest[0];
        this.paceMeters -= discard;
        this.paceTime -= elapsed;
        if (discard === oldest[0]) this.paceLegs.shift();
        else {
          this.paceLegs[0] = [oldest[0] - discard, oldest[1] - elapsed];
          break;
        }
      }
    }

    addSplitSegment(distance, seconds) {
      const remaining = SPLIT_METERS - this.splitDistanceMeters;
      if (distance < remaining) {
        this.splitDistanceMeters += distance;
        this.splitSeconds += seconds;
        return;
      }
      // Each accepted GPS fix spans less than one kilometer under the time and speed limits.
      const secondsToBoundary = seconds * (remaining / distance);
      this.splitPaceSeconds = Math.round(this.splitSeconds + secondsToBoundary);
      this.splitDistanceMeters = distance - remaining;
      this.splitSeconds = seconds - secondsToBoundary;
    }

    static timeGoal(seconds) {
      return Number.isInteger(seconds) && seconds > 0 && seconds <= 86400 ? seconds : null;
    }

  static distanceGoal(meters) {
    return Number.isInteger(meters) && meters > 0 && meters <= 500000 ? meters : null;
  }

  static paceGoal(seconds) {
    return Number.isInteger(seconds) && seconds >= 60 && seconds <= 3600 ? seconds : null;
  }

  static preset(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const mode = RUN_MODES.has(raw.mode) ? raw.mode : 'outdoor';
    const name = cleanText(raw.name, 60);
    const id = cleanText(raw.id, 128);
    const goalSeconds = RunTracker.timeGoal(raw.goalSeconds);
    return { id, name, mode, goalSeconds, goalMeters: goalSeconds ? null : RunTracker.distanceGoal(raw.goalMeters),
      goalPaceSeconds: RunTracker.paceGoal(raw.goalPaceSeconds), intervalPlan: RunTracker.intervalPlan(raw.intervalPlan) };
  }

  static readRunningSettings(raw) {
    const seen = new Set();
    const presets = [];
    for (const value of Array.isArray(raw?.presets) ? raw.presets : []) {
      const preset = RunTracker.preset(value);
      if (!preset?.id || !preset.name || seen.has(preset.id)) continue;
      seen.add(preset.id);
      presets.push(preset);
      if (presets.length === MAX_PRESETS) break;
    }
    return { presets, last: RunTracker.preset(raw?.last), sound: raw?.sound === true, vibration: raw?.vibration === true,
      ...RunTracker.paceGuide(raw) };
  }

  static paceGuide(raw) {
    return { paceCue: ['500m', '1km', 'target'].includes(raw?.paceCue) ? raw.paceCue : 'off',
      paceCueSound: raw?.paceCueSound !== false, paceCueVibration: raw?.paceCueVibration === true };
  }

  static laps(values, duration = Infinity) {
    if (!Array.isArray(values) || values.length > 500) return null;
    let previous = 0;
    const result = [];
    for (const pair of values) {
      if (!Array.isArray(pair) || pair.length !== 2 || !Number.isInteger(pair[0]) || pair[0] <= previous ||
          pair[0] > duration || !Number.isSafeInteger(pair[1]) || pair[1] < 0) return null;
      previous = pair[0];
      result.push([...pair]);
    }
    return result;
  }

  static route(value) {
    if (!Array.isArray(value) || value.length < 2 || value.length > NATIVE_ROUTE_POINTS) return null;
    const result = [];
    for (const [index, point] of value.entries()) {
      if (!Array.isArray(point) || point.length !== 4 || !Number.isFinite(point[0]) || Math.abs(point[0]) > 90 ||
          !Number.isFinite(point[1]) || Math.abs(point[1]) > 180 || !Number.isSafeInteger(point[2]) ||
          point[2] < 1 || point[2] > 8640000000000000 || typeof point[3] !== 'boolean') return null;
      result.push([point[0], point[1], point[2], index === 0 || point[3]]);
    }
    return result;
  }

  static validRunningRecordExtras(entry) {
    const prescription = entry.prescribedRun;
    return (entry.mode == null || RUN_MODES.has(entry.mode)) &&
      (entry.goalPaceSeconds == null || RunTracker.paceGoal(entry.goalPaceSeconds) !== null) &&
      (entry.practice == null || typeof entry.practice === 'string' && entry.practice.length <= 60) &&
      (entry.name == null || typeof entry.name === 'string' && entry.name.length <= 60) &&
      (entry.courseSlotId == null || typeof entry.courseSlotId === 'string' && entry.courseSlotId.length <= 128) &&
      (entry.effort == null || ['easy', 'normal', 'hard'].includes(entry.effort)) &&
      (entry.confirmedIntervals == null || typeof entry.confirmedIntervals === 'boolean') &&
      (prescription == null || typeof prescription === 'object' && !Array.isArray(prescription) &&
        (prescription.goalSeconds == null || RunTracker.timeGoal(prescription.goalSeconds) !== null) &&
        (prescription.goalMeters == null || RunTracker.distanceGoal(prescription.goalMeters) !== null) &&
        (prescription.goalPaceSeconds == null || RunTracker.paceGoal(prescription.goalPaceSeconds) !== null) &&
        (prescription.intervalPlan == null || RunTracker.intervalPlan(prescription.intervalPlan) !== null)) &&
      (entry.intervalElapsed == null || Number.isSafeInteger(entry.intervalElapsed) && entry.intervalElapsed >= 0) &&
      (entry.manualLaps == null || RunTracker.laps(entry.manualLaps) !== null) &&
      (entry.route == null || RunTracker.route(entry.route) !== null) &&
       (entry.routeTruncated == null || typeof entry.routeTruncated === 'boolean') &&
       (entry.runEvidence == null || readEvidence(entry.runEvidence) !== null);
  }

  static gpx(value) {
    const route = RunTracker.route(value);
    if (!route) return null;
    const parts = [];
    for (const [latitude, longitude, time, beginsSegment] of route) {
      if (beginsSegment) parts.push([]);
      parts.at(-1).push(`<trkpt lat="${latitude.toFixed(6)}" lon="${longitude.toFixed(6)}"><time>${new Date(time).toISOString()}</time></trkpt>`);
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="REP LIFT" xmlns="http://www.topografix.com/GPX/1/1"><trk>' +
      parts.map(segment => '<trkseg>' + segment.join('') + '</trkseg>').join('') + '</trk></gpx>\n';
  }

  static get maxIntervalSteps() { return MAX_INTERVAL_STEPS; }

  static get maxIntervalRounds() { return MAX_INTERVAL_ROUNDS; }

  static get walkRunPlan() {
    return { steps: [{ type: 'run', seconds: 60 }, { type: 'walk', seconds: 60 }], rounds: 8 };
  }

  static intervalPlan(plan) {
    if (!plan || !Array.isArray(plan.steps) || plan.steps.length < 1 || plan.steps.length > MAX_INTERVAL_STEPS
      || !Number.isInteger(plan.rounds) || plan.rounds < 1 || plan.rounds > MAX_INTERVAL_ROUNDS) return null;
    const steps = [];
    for (const step of plan.steps) {
      if (!INTERVAL_MODES.has(step?.type) || !Number.isInteger(step.seconds) || step.seconds < 5 || step.seconds > 3600) return null;
      steps.push({ type: step.type, seconds: step.seconds });
    }
    return { steps, rounds: plan.rounds };
  }

  static intervalAt({ steps, rounds }, seconds) {
    const roundSeconds = steps.reduce((total, step) => total + step.seconds, 0);
    const total = steps.length * rounds;
    const elapsed = Math.max(0, Math.floor(seconds));
    if (elapsed >= roundSeconds * rounds) {
      return { index: total, total, type: null, nextType: null, remainingSeconds: 0, complete: true };
    }
    const round = Math.floor(elapsed / roundSeconds);
    let elapsedInRound = elapsed - roundSeconds * round;
    for (const [stepIndex, step] of steps.entries()) {
      if (elapsedInRound < step.seconds) {
        const index = round * steps.length + stepIndex + 1;
        return { index, total, type: step.type, nextType: index < total ? steps[(stepIndex + 1) % steps.length].type : null,
          remainingSeconds: step.seconds - elapsedInRound, complete: false };
      }
      elapsedInRound -= step.seconds;
    }
  }

    static manual({ seconds, distanceKm } = {}) {
      if (!Number.isFinite(seconds) || seconds < 1
        || !Number.isFinite(distanceKm) || distanceKm < 0) return null;
      const wholeSeconds = Math.floor(seconds);
      const roundedKm = Math.round(distanceKm * 1000) / 1000;
      if (!Number.isFinite(roundedKm)) return null;
      return {
        seconds: wholeSeconds,
        distanceKm: roundedKm,
        paceSeconds: pace(wholeSeconds, roundedKm),
        source: 'manual',
        date: new Date().toISOString(),
      };
    }

    static formatTime(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) return '—';
      const total = Math.floor(seconds);
      const minutes = Math.floor(total / 60);
      const rest = String(total % 60).padStart(2, '0');
      if (minutes < 60) return `${String(minutes).padStart(2, '0')}:${rest}`;
      return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}`;
    }

    static formatPace(paceSeconds) {
      if (!(paceSeconds > 0) || !Number.isFinite(paceSeconds)) return '—';
      const total = Math.round(paceSeconds);
      return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    }
  }

  global.RunTracker = RunTracker;
  if (typeof module === 'object' && module.exports) module.exports = RunTracker;
})(globalThis);
