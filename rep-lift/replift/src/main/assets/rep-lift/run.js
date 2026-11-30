(function (global) {
  'use strict';

  const EARTH_RADIUS_METERS = 6_371_000;
  const MAX_ACCURACY_METERS = 45;
  const MAX_FIX_AGE_MS = 20_000;
  const MAX_FIX_GAP_MS = 30_000;
  const MAX_SPEED_METERS_PER_SECOND = 12;
  const SPLIT_METERS = 1_000;
  const MAX_INTERVAL_STEPS = 12;
  const MAX_INTERVAL_ROUNDS = 20;
  const INTERVAL_MODES = new Set(['run', 'walk']);
  const TIMER_CHECKPOINT = 'rep-lift-timer-run';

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
        source: this.nativeStarting ? 'gps' : this.source,
        date: this.date,
        id: this.id,
        activityDay: this.activityDay,
        recovered: this.recovered,
        ...(this.goalSeconds ? { goalSeconds: this.goalSeconds } : {}),
        ...(this.goalMeters ? { goalMeters: this.goalMeters } : {}),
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
        this.goalSeconds = null;
        this.goalMeters = null;
        this.intervalPlan = null;
        this.nativeRun = state;
        this.emit();
        if (state.phase === 'finished' && this.finishRequest?.id === state.id) this.settleFinish(state);
      } else if (this.nativeStarting && ['denied', 'unavailable', 'error'].includes(state.gps)) {
        this.nativeStarting = false;
        this.start({ gps: false, fallback: state.gps, goalSeconds: this.goalSeconds,
          goalMeters: this.goalMeters, intervalPlan: this.intervalPlan });
      } else if (this.nativeRun) {
        this.nativeRun = null;
        this.settleFinish(null);
        this.emit();
      }
    }

    start({ gps = true, fallback = 'off', goalSeconds = null, goalMeters = null, intervalPlan = null } = {}) {
      if (this.nativeRun || this.nativeStarting || this.phase !== 'idle') return this.snapshot();
      const goal = RunTracker.timeGoal(goalSeconds);
      const distanceGoal = goal ? null : RunTracker.distanceGoal(goalMeters);
    const plan = RunTracker.intervalPlan(intervalPlan);
    const configuredBridge = typeof this.native?.startConfiguredGpsRun === 'function';
    if (gps && this.native && (distanceGoal || plan) && !configuredBridge) {
      gps = false;
      fallback = 'unavailable';
    }
    this.clearSession();
    this.goalSeconds = goal;
    this.goalMeters = distanceGoal;
    this.intervalPlan = plan;
      if (gps && this.native) {
        this.nativeStarting = true;
        this.emit();
      if (configuredBridge) {
        this.native.startConfiguredGpsRun(JSON.stringify({ goalSeconds: goal, goalMeters: distanceGoal, intervalPlan: plan }));
      } else {
        this.native.startGpsRun(goal ?? 0);
      }
        return this.snapshot();
      }
    this.source = gps && this.canGps ? 'gps' : 'manual';
    this.gps = this.source === 'gps' ? 'searching' : gps ? 'unavailable' : fallback;
      this.startedAt = this.now();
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

    pause() {
      if (this.nativeRun) {
        if (this.nativeRun.phase === 'running') this.native.pauseGpsRun(this.nativeRun.id);
        return this.snapshot();
      }
      if (this.phase !== 'running') return this.snapshot();
      this.accumulatedMs += this.currentIntervalMs();
      this.startedAt = null;
      this.phase = 'paused';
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
      } catch { }
    }

    saveTimer(force = false) {
      if (!this.storage || !this.id || this.source !== 'manual' || this.nativeRun) return;
      const elapsed = Math.floor(this.accumulatedMs + this.currentIntervalMs());
      const seconds = Math.floor(elapsed / 1000);
      if (!force && seconds - this.savedSecond < 5) return;
      const { id, date, activityDay, phase, gps, goalSeconds, goalMeters, intervalPlan } = this;
      try {
        this.storage.setItem(TIMER_CHECKPOINT, JSON.stringify({
          id, date, activityDay, phase, gps, elapsed, goalSeconds, goalMeters, intervalPlan,
        }));
        this.savedSecond = seconds;
      } catch { }
    }

    emit(state = this.snapshot()) {
      this.lastEmittedSecond = state.seconds;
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
    }

    handleGpsError(error) {
      const denied = error.code === 1 || error.name === 'NotAllowedError' || error.name === 'SecurityError';
    if (denied) {
      this.stopWatch();
      if (this.distanceMeters === 0) this.source = 'manual';
    }
      this.gps = denied ? 'denied' : error.code === 3 ? 'weak' : 'error';
      this.saveTimer(true);
      this.emit();
    }

    acceptPosition(position) {
      if (this.phase !== 'running' || this.document?.hidden) return;
      if (position.restarted) this.lastFix = null;
      const fix = readFix(position, this.now());
      if (!fix) {
        this.gps = 'weak';
        this.accuracyMeters = null;
        this.emit();
        return;
      }
      if (fix.timestamp < this.watchStartedAt - 1000) return;

      this.gps = 'active';
      this.accuracyMeters = Math.round(fix.accuracy);
      const previous = this.lastFix;
      const elapsed = previous ? fix.timestamp - previous.timestamp : 0;
      if (!previous || elapsed >= MAX_FIX_GAP_MS) {
        this.lastFix = fix;
      } else if (elapsed > 0) {
        const distance = distanceBetween(previous, fix);
        const noiseFloor = Math.max(5, (previous.accuracy + fix.accuracy) * 0.55);
        const speed = distance / (elapsed / 1000);
        if (speed > MAX_SPEED_METERS_PER_SECOND) {
          this.gps = 'weak';
        } else if (distance >= noiseFloor) {
          this.distanceMeters += distance;
          this.addSplitSegment(distance, elapsed / 1000);
          this.lastFix = fix;
        }
      }
      this.emit();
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
      return seconds === 600 || seconds === 1200 || seconds === 1800 ? seconds : null;
    }

  static distanceGoal(meters) {
    return meters === 3000 || meters === 5000 ? meters : null;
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
