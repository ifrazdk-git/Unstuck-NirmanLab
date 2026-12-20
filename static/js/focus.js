(() => {
  const focusStylesheet = document.querySelector("[data-focus-stylesheet]");
  if (focusStylesheet) {
    focusStylesheet.media = "all";
  }

  const introductionStorageKey = "hasSeenPomodoroInfo";
  const timerStorageKey = "unstuckFocusTimerV1";
  const millisecondsPerMinute = 60 * 1000;
  const sessionState = {
    task: "",
    focusMinutes: 25,
    sessionCount: 4,
    breakMinutes: 5,
  };
  const initializedRoots = new WeakMap();
  let activeRoot = null;
  let timerState = null;
  let timerFrameId = null;

  function readIntroductionPreference() {
    try {
      return window.localStorage.getItem(introductionStorageKey) === "true";
    } catch (error) {
      return false;
    }
  }

  function saveIntroductionPreference() {
    try {
      window.localStorage.setItem(introductionStorageKey, "true");
    } catch (error) {
      // The introduction remains usable when browser storage is unavailable.
    }
  }

  function collectSessionConfiguration() {
    if (!activeRoot) {
      return null;
    }

    const controls = Array.from(activeRoot.querySelectorAll("[data-focus-control]"));
    const values = controls.map((control) => Number(control.dataset.value));
    const task = activeRoot.querySelector("#focus-task")?.value.trim() || "";

    if (
      controls.length !== 3 ||
      ![25, 30, 45, 50].includes(values[0]) ||
      !Number.isInteger(values[1]) ||
      values[1] < 1 ||
      values[1] > 10 ||
      !Number.isInteger(values[2]) ||
      values[2] < 1 ||
      values[2] > 60 ||
      task.length > 120
    ) {
      return null;
    }

    Object.assign(sessionState, {
      task,
      focusMinutes: values[0],
      sessionCount: values[1],
      breakMinutes: values[2],
    });

    return { ...sessionState };
  }

  function formatDuration(minutes) {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    if (hours && remainingMinutes) {
      return `${hours}h ${remainingMinutes}m`;
    }
    if (hours) {
      return `${hours}h`;
    }
    return `${minutes} minutes`;
  }

  function createTimerState(configuration, now = Date.now()) {
    const phaseDurationMs = configuration.focusMinutes * millisecondsPerMinute;
    return {
      selectedTask: configuration.task,
      focusDurationMinutes: configuration.focusMinutes,
      breakDurationMinutes: configuration.breakMinutes,
      totalSessions: configuration.sessionCount,
      currentSession: 1,
      completedFocusSessions: 0,
      completedFocusMinutes: 0,
      phase: "focus",
      remainingTimeMs: phaseDurationMs,
      phaseDeadline: now + phaseDurationMs,
      phaseStartedAt: now,
      phaseDurationMs,
      isRunning: true,
      status: "running",
    };
  }

  function remainingTimeFor(state, now = Date.now()) {
    if (!state.isRunning || !Number.isFinite(state.phaseDeadline)) {
      return Math.max(0, state.remainingTimeMs);
    }
    return Math.max(0, state.phaseDeadline - now);
  }

  function advanceExpiredPhases(state, now = Date.now()) {
    let phaseChanged = false;

    while (state.isRunning && state.phaseDeadline <= now) {
      const previousDeadline = state.phaseDeadline;
      if (state.phase === "focus") {
        state.completedFocusSessions += 1;
        state.completedFocusMinutes += state.focusDurationMinutes;

        if (state.completedFocusSessions >= state.totalSessions) {
          state.isRunning = false;
          state.status = "completed";
          state.phaseDeadline = null;
          state.remainingTimeMs = 0;
          phaseChanged = true;
          break;
        }

        state.phase = "break";
        state.phaseDurationMs = state.breakDurationMinutes * millisecondsPerMinute;
      } else {
        state.phase = "focus";
        state.currentSession += 1;
        state.phaseDurationMs = state.focusDurationMinutes * millisecondsPerMinute;
      }

      state.phaseStartedAt = previousDeadline;
      state.phaseDeadline = previousDeadline + state.phaseDurationMs;
      state.remainingTimeMs = Math.max(0, state.phaseDeadline - now);
      phaseChanged = true;
    }

    if (state.isRunning) {
      state.remainingTimeMs = remainingTimeFor(state, now);
    }
    return phaseChanged;
  }

  function isValidSavedTimer(state) {
    if (
      !state ||
      typeof state !== "object" ||
      state.version !== 1 ||
      typeof state.selectedTask !== "string" ||
      state.selectedTask.length > 120 ||
      ![25, 30, 45, 50].includes(state.focusDurationMinutes) ||
      !Number.isInteger(state.breakDurationMinutes) ||
      state.breakDurationMinutes < 1 ||
      state.breakDurationMinutes > 60 ||
      !Number.isInteger(state.totalSessions) ||
      state.totalSessions < 1 ||
      state.totalSessions > 10 ||
      !Number.isInteger(state.currentSession) ||
      state.currentSession < 1 ||
      state.currentSession > state.totalSessions ||
      !Number.isInteger(state.completedFocusSessions) ||
      state.completedFocusSessions < 0 ||
      state.completedFocusSessions >= state.totalSessions ||
      state.completedFocusMinutes !== state.completedFocusSessions * state.focusDurationMinutes ||
      !["focus", "break"].includes(state.phase) ||
      (state.phase === "break" && state.currentSession >= state.totalSessions) ||
      !Number.isFinite(state.phaseDurationMs) ||
      !Number.isFinite(state.remainingTimeMs) ||
      state.remainingTimeMs < 0 ||
      state.remainingTimeMs > state.phaseDurationMs ||
      typeof state.isRunning !== "boolean" ||
      !["running", "paused"].includes(state.status) ||
      state.isRunning !== (state.status === "running")
    ) {
      return false;
    }

    const expectedDuration = state.phase === "focus"
      ? state.focusDurationMinutes * millisecondsPerMinute
      : state.breakDurationMinutes * millisecondsPerMinute;
    if (state.phaseDurationMs !== expectedDuration) {
      return false;
    }

    return state.isRunning
      ? Number.isFinite(state.phaseDeadline) && Number.isFinite(state.phaseStartedAt)
      : state.phaseDeadline === null && Number.isFinite(state.phaseStartedAt);
  }

  function readSavedTimer() {
    try {
      const saved = window.sessionStorage.getItem(timerStorageKey);
      if (!saved) {
        return null;
      }
      const state = JSON.parse(saved);
      if (isValidSavedTimer(state)) {
        return state;
      }
      window.sessionStorage.removeItem(timerStorageKey);
    } catch (error) {
      // Session storage is optional; the timer can still run for this visit.
    }
    return null;
  }

  function saveTimer(state) {
    try {
      if (state && ["running", "paused"].includes(state.status)) {
        const saved = { ...state, version: 1 };
        window.sessionStorage.setItem(timerStorageKey, JSON.stringify(saved));
      } else {
        window.sessionStorage.removeItem(timerStorageKey);
      }
    } catch (error) {
      // Keep the live timer usable if browser storage is unavailable.
    }
  }

  function initializeFocusPage(root) {
    const existingCleanup = initializedRoots.get(root);
    if (existingCleanup) {
      existingCleanup();
    }

    const controller = new AbortController();
    const { signal } = controller;
    const dialog = root.querySelector("#focus-intro-dialog");
    const helpButton = root.querySelector("#focus-help-button");
    const closeButton = root.querySelector("#focus-dialog-close");
    const dialogAction = root.querySelector("#focus-dialog-action");
    const startButton = root.querySelector("#focus-start-button");
    const headingRow = root.querySelector(".focus-heading-row");
    const configuration = root.querySelector(".focus-configuration");
    const summary = root.querySelector("#focus-summary");
    const totalSummary = root.querySelector("[data-summary-total]");
    const breakdownSummary = root.querySelector("[data-summary-breakdown]");
    const timerScreen = root.querySelector("#focus-timer-screen");
    const completionScreen = root.querySelector("#focus-completion-screen");
    const phaseHeading = root.querySelector("#focus-phase-heading");
    const sessionMeta = root.querySelector("#focus-session-meta");
    const pausedLabel = root.querySelector("#focus-paused-label");
    const clockTicks = root.querySelector("[data-clock-ticks]");
    const clockMarker = root.querySelector("#focus-clock-marker");
    const countdown = root.querySelector("#focus-countdown");
    const minuteDisplay = root.querySelector("#focus-minutes");
    const secondDisplay = root.querySelector("#focus-seconds");
    const clockTask = root.querySelector("#focus-clock-task");
    const pauseButton = root.querySelector("#focus-pause-button");
    const pauseIcon = root.querySelector("#focus-pause-icon");
    const playIcon = root.querySelector("#focus-play-icon");
    const pauseLabel = root.querySelector("#focus-pause-label");
    const resetButton = root.querySelector("#focus-reset-button");
    const skipBreakButton = root.querySelector("#focus-skip-break-button");
    const endSessionButton = root.querySelector("#focus-end-session-button");
    const resetDialog = root.querySelector("#focus-reset-dialog");
    const resetCancelButton = root.querySelector("#focus-reset-cancel");
    const resetConfirmButton = root.querySelector("#focus-reset-confirm");
    const endDialog = root.querySelector("#focus-end-dialog");
    const endCancelButton = root.querySelector("#focus-end-cancel");
    const endConfirmButton = root.querySelector("#focus-end-confirm");
    const endCompletedSessions = root.querySelector("#focus-end-completed-sessions");
    const endCompletedMinutes = root.querySelector("#focus-end-completed-minutes");
    const completionHeading = root.querySelector("#focus-completion-heading");
    const completionSessions = root.querySelector("#focus-completed-sessions");
    const completionMinutes = root.querySelector("#focus-completed-minutes");
    const completionTaskRow = root.querySelector("#focus-completion-task-row");
    const completionTask = root.querySelector("#focus-completion-task");
    const anotherSessionButton = root.querySelector("#focus-another-session-button");

    if (
      !dialog ||
      !helpButton ||
      !closeButton ||
      !dialogAction ||
      !startButton ||
      !headingRow ||
      !configuration ||
      !summary ||
      !totalSummary ||
      !breakdownSummary ||
      !timerScreen ||
      !completionScreen ||
      !phaseHeading ||
      !sessionMeta ||
      !pausedLabel ||
      !clockTicks ||
      !clockMarker ||
      !countdown ||
      !minuteDisplay ||
      !secondDisplay ||
      !clockTask ||
      !pauseButton ||
      !pauseIcon ||
      !playIcon ||
      !pauseLabel ||
      !resetButton ||
      !skipBreakButton ||
      !endSessionButton ||
      !resetDialog ||
      !resetCancelButton ||
      !resetConfirmButton ||
      !endDialog ||
      !endCancelButton ||
      !endConfirmButton ||
      !endCompletedSessions ||
      !endCompletedMinutes ||
      !completionHeading ||
      !completionSessions ||
      !completionMinutes ||
      !completionTaskRow ||
      !completionTask ||
      !anotherSessionButton
    ) {
      return undefined;
    }

    activeRoot = root;
    let modalOpener = null;
    let modalCloseTimer = null;
    let summaryFrame = null;
    let phaseChangeTimer = null;
    let modeTransitionTimer = null;
    let completionTimer = null;
    let lastDisplayedSecond = null;
    const transitionTimers = new Set();
    const scheduledFrames = new Set();
    const dropdownCloseTimers = new Map();
    const dropdownOpenFrames = new Map();

    function openIntroduction(opener = null) {
      modalOpener = opener;
      if (modalCloseTimer !== null) {
        window.clearTimeout(modalCloseTimer);
        modalCloseTimer = null;
      }

      if (!dialog.open) {
        dialog.showModal();
      } else if (dialog.classList.contains("is-closing")) {
        dialog.classList.remove("is-closing");
        void dialog.offsetWidth;
      }
    }

    function dismissIntroduction() {
      if (!dialog.open || dialog.classList.contains("is-closing")) {
        return;
      }

      saveIntroductionPreference();
      dialog.classList.add("is-closing");
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      modalCloseTimer = window.setTimeout(
        () => {
          if (dialog.open) {
            dialog.close();
          }
        },
        reduceMotion ? 0 : 250,
      );
    }

    function restoreModalFocus() {
      const focusTarget = modalOpener && modalOpener.isConnected ? modalOpener : helpButton;
      modalOpener = null;
      if (focusTarget && focusTarget.isConnected) {
        focusTarget.focus();
      }
    }

    function scheduleTransition(callback, delay) {
      const timer = window.setTimeout(() => {
        transitionTimers.delete(timer);
        callback();
      }, delay);
      transitionTimers.add(timer);
      return timer;
    }

    function scheduleFrame(callback) {
      let frameId;
      frameId = window.requestAnimationFrame(() => {
        scheduledFrames.delete(frameId);
        callback();
      });
      scheduledFrames.add(frameId);
      return frameId;
    }

    function cancelTimerFrame() {
      if (timerFrameId !== null) {
        window.cancelAnimationFrame(timerFrameId);
        timerFrameId = null;
      }
    }

    function stopTimerLoop() {
      cancelTimerFrame();
    }

    function renderClockTicks() {
      clockTicks.replaceChildren();
      for (let index = 0; index < 60; index += 1) {
        const isMajor = index % 5 === 0;
        const tick = document.createElementNS("http://www.w3.org/2000/svg", "line");
        tick.classList.add("focus-clock-tick");
        if (isMajor) {
          tick.classList.add("is-major");
        }
        tick.setAttribute("x1", "200");
        tick.setAttribute("y1", "27");
        tick.setAttribute("x2", "200");
        tick.setAttribute("y2", isMajor ? "48" : "39");
        tick.setAttribute("transform", `rotate(${index * 6} 200 200)`);
        tick.style.animationDelay = `${index * 4}ms`;
        clockTicks.append(tick);
      }
    }

    function renderPhaseDetails() {
      if (!timerState) {
        return;
      }

      const isBreak = timerState.phase === "break";
      timerScreen.classList.toggle("is-break", isBreak);
      phaseHeading.textContent = isBreak ? "BREAK" : "FOCUS";
      sessionMeta.textContent = isBreak
        ? `Before session ${timerState.currentSession + 1} of ${timerState.totalSessions}`
        : `Session ${timerState.currentSession} of ${timerState.totalSessions}`;
      clockTask.textContent = isBreak
        ? "Take a moment for yourself."
        : timerState.selectedTask || "One thing at a time.";
      skipBreakButton.hidden = !isBreak;
      endSessionButton.hidden = isBreak;
      lastDisplayedSecond = null;
    }

    function renderTimerControls() {
      if (!timerState) {
        return;
      }

      const isPaused = !timerState.isRunning;
      pauseIcon.hidden = isPaused;
      playIcon.hidden = !isPaused;
      pauseLabel.textContent = isPaused ? "Resume" : "Pause";
      pauseButton.setAttribute("aria-label", isPaused ? "Resume timer" : "Pause timer");
      pausedLabel.hidden = !isPaused;
    }

    function renderCountdownAndMarker(now, forceProgressUpdate = false) {
      if (!timerState) {
        return;
      }

      const remainingMs = remainingTimeFor(timerState, now);
      timerState.remainingTimeMs = remainingMs;
      const remainingSeconds = Math.ceil(remainingMs / 1000);
      const displayedSecondChanged = remainingSeconds !== lastDisplayedSecond;
      if (displayedSecondChanged) {
        const minutes = Math.floor(remainingSeconds / 60);
        const seconds = remainingSeconds % 60;
        minuteDisplay.textContent = String(minutes).padStart(2, "0");
        secondDisplay.textContent = String(seconds).padStart(2, "0");
        countdown.setAttribute(
          "aria-label",
          `${minutes} minute${minutes === 1 ? "" : "s"} and ${seconds} second${seconds === 1 ? "" : "s"} remaining`,
        );
        lastDisplayedSecond = remainingSeconds;
      }

      const remainingRatio = Math.min(
        1,
        Math.max(0, remainingMs / timerState.phaseDurationMs),
      );
      const progress = 1 - remainingRatio;
      if (
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        displayedSecondChanged ||
        forceProgressUpdate
      ) {
        clockMarker.setAttribute("transform", `rotate(${progress * 360} 200 200)`);
      }
    }

    function transitionToCompletion(title, instant = false) {
      if (!timerState) {
        return;
      }

      stopTimerLoop();
      timerState.isRunning = false;
      timerState.status = title === "Session complete." ? "completed" : "ended";
      timerState.phaseDeadline = null;
      timerState.remainingTimeMs = 0;
      saveTimer(null);
      completionHeading.textContent = title;
      completionSessions.textContent = String(timerState.completedFocusSessions);
      completionMinutes.textContent = String(timerState.completedFocusMinutes);
      completionTask.textContent = timerState.selectedTask;
      completionTaskRow.hidden = !timerState.selectedTask;

      if (completionTimer !== null) {
        window.clearTimeout(completionTimer);
        transitionTimers.delete(completionTimer);
        completionTimer = null;
      }

      if (instant) {
        headingRow.hidden = true;
        configuration.hidden = true;
        root.classList.remove("is-starting", "is-returning");
        root.classList.add("is-timer-mode");
        timerScreen.hidden = true;
        timerScreen.classList.remove("is-visible", "is-restored", "is-leaving");
        completionScreen.hidden = false;
        completionScreen.classList.add("is-visible");
        return;
      }

      timerScreen.classList.remove("is-visible", "is-restored");
      timerScreen.classList.add("is-leaving");
      const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280;
      completionTimer = scheduleTransition(() => {
        timerScreen.hidden = true;
        timerScreen.classList.remove("is-leaving");
        completionScreen.hidden = false;
        scheduleFrame(() => completionScreen.classList.add("is-visible"));
        completionTimer = null;
      }, delay);
    }

    function synchronizeTimer(now = Date.now()) {
      if (!timerState) {
        return false;
      }

      const phaseChanged = advanceExpiredPhases(timerState, now);
      if (timerState.status === "completed") {
        renderCountdownAndMarker(now, true);
        transitionToCompletion("Session complete.");
        return true;
      }

      if (phaseChanged) {
        renderPhaseDetails();
        renderTimerControls();
        saveTimer(timerState);
        timerScreen.classList.add("focus-phase-changing");
        if (phaseChangeTimer !== null) {
          window.clearTimeout(phaseChangeTimer);
          transitionTimers.delete(phaseChangeTimer);
        }
        phaseChangeTimer = scheduleTransition(() => {
          timerScreen.classList.remove("focus-phase-changing");
          phaseChangeTimer = null;
        }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260);
      }

      renderCountdownAndMarker(now);
      return phaseChanged;
    }

    function runTimerFrame() {
      timerFrameId = null;
      if (!timerState || !timerState.isRunning) {
        return;
      }
      synchronizeTimer(Date.now());
      if (timerState && timerState.isRunning) {
        timerFrameId = window.requestAnimationFrame(runTimerFrame);
      }
    }

    function startTimerLoop() {
      if (timerFrameId === null && timerState && timerState.isRunning) {
        timerFrameId = window.requestAnimationFrame(runTimerFrame);
      }
    }

    function enterTimerMode(restored = false) {
      if (modeTransitionTimer !== null) {
        window.clearTimeout(modeTransitionTimer);
        transitionTimers.delete(modeTransitionTimer);
        modeTransitionTimer = null;
      }
      root.classList.remove("is-returning", "is-starting");
      headingRow.hidden = false;
      configuration.hidden = false;
      completionScreen.hidden = true;
      completionScreen.classList.remove("is-visible");
      timerScreen.hidden = false;

      if (restored) {
        root.classList.add("is-timer-mode");
        headingRow.hidden = true;
        configuration.hidden = true;
        timerScreen.classList.add("is-visible", "is-restored");
        return;
      }

      timerScreen.classList.remove("is-restored", "is-leaving");
      root.classList.add("is-starting");
      scheduleFrame(() => timerScreen.classList.add("is-visible"));
      modeTransitionTimer = scheduleTransition(() => {
        headingRow.hidden = true;
        configuration.hidden = true;
        root.classList.remove("is-starting");
        root.classList.add("is-timer-mode");
        modeTransitionTimer = null;
      }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 360);
    }

    function returnToConfiguration() {
      stopTimerLoop();
      timerState = null;
      saveTimer(null);
      lastDisplayedSecond = null;
      if (modeTransitionTimer !== null) {
        window.clearTimeout(modeTransitionTimer);
        transitionTimers.delete(modeTransitionTimer);
        modeTransitionTimer = null;
      }

      headingRow.hidden = false;
      configuration.hidden = false;
      root.classList.remove("is-starting");
      root.classList.add("is-returning");
      root.classList.remove("is-timer-mode");
      timerScreen.classList.remove("is-visible", "is-restored");
      timerScreen.classList.add("is-leaving");
      completionScreen.classList.remove("is-visible");

      scheduleFrame(() => root.classList.remove("is-returning"));
      modeTransitionTimer = scheduleTransition(() => {
        timerScreen.hidden = true;
        timerScreen.classList.remove("is-leaving");
        completionScreen.hidden = true;
        modeTransitionTimer = null;
      }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 420);
    }

    function pauseTimer() {
      if (!timerState || timerState.status !== "running") {
        return;
      }
      const now = Date.now();
      synchronizeTimer(now);
      if (!timerState || !timerState.isRunning) {
        return;
      }
      timerState.remainingTimeMs = remainingTimeFor(timerState, now);
      timerState.phaseStartedAt =
        now - (timerState.phaseDurationMs - timerState.remainingTimeMs);
      timerState.phaseDeadline = null;
      timerState.isRunning = false;
      timerState.status = "paused";
      stopTimerLoop();
      renderTimerControls();
      renderCountdownAndMarker(now, true);
      saveTimer(timerState);
    }

    function resumeTimer() {
      if (!timerState || timerState.status !== "paused") {
        return;
      }
      const now = Date.now();
      timerState.isRunning = true;
      timerState.status = "running";
      timerState.phaseStartedAt =
        now - (timerState.phaseDurationMs - timerState.remainingTimeMs);
      timerState.phaseDeadline = now + timerState.remainingTimeMs;
      renderTimerControls();
      saveTimer(timerState);
      startTimerLoop();
    }

    function toggleTimerPause() {
      if (!timerState || !["running", "paused"].includes(timerState.status)) {
        return;
      }
      if (timerState.isRunning) {
        pauseTimer();
      } else {
        resumeTimer();
      }
    }

    function startConfiguredSession() {
      if (timerState && ["running", "paused"].includes(timerState.status)) {
        return;
      }
      const configurationValue = collectSessionConfiguration();
      if (!configurationValue) {
        return;
      }

      timerState = createTimerState(configurationValue);
      renderPhaseDetails();
      renderTimerControls();
      saveTimer(timerState);
      enterTimerMode();
      synchronizeTimer(Date.now());
      startTimerLoop();
    }

    function openResetConfirmation() {
      if (!timerState) {
        return;
      }
      synchronizeTimer(Date.now());
      if (timerState && ["running", "paused"].includes(timerState.status)) {
        resetDialog.showModal();
      }
    }

    function resetSession() {
      if (resetDialog.open) {
        resetDialog.close();
      }
      returnToConfiguration();
    }

    function openEndConfirmation() {
      if (!timerState) {
        return;
      }
      synchronizeTimer(Date.now());
      if (!timerState || !["running", "paused"].includes(timerState.status)) {
        return;
      }
      endCompletedSessions.textContent = String(timerState.completedFocusSessions);
      endCompletedMinutes.textContent = String(timerState.completedFocusMinutes);
      endDialog.showModal();
    }

    function endSession() {
      if (endDialog.open) {
        endDialog.close();
      }
      if (timerState) {
        transitionToCompletion("Session ended.");
      }
    }

    function skipBreak() {
      if (!timerState || timerState.phase !== "break") {
        return;
      }
      const now = Date.now();
      synchronizeTimer(now);
      if (!timerState || timerState.status === "completed" || timerState.phase !== "break") {
        return;
      }

      timerState.phase = "focus";
      timerState.currentSession += 1;
      timerState.phaseDurationMs = timerState.focusDurationMinutes * millisecondsPerMinute;
      timerState.remainingTimeMs = timerState.phaseDurationMs;
      timerState.phaseStartedAt = now;
      timerState.phaseDeadline = now + timerState.phaseDurationMs;
      timerState.isRunning = true;
      timerState.status = "running";
      renderPhaseDetails();
      renderTimerControls();
      renderCountdownAndMarker(now);
      saveTimer(timerState);
      startTimerLoop();
    }

    function restoreTimerState() {
      timerState = readSavedTimer();
      if (!timerState) {
        return false;
      }

      const restoredValues = [
        timerState.focusDurationMinutes,
        timerState.totalSessions,
        timerState.breakDurationMinutes,
      ];
      const configurationControls = Array.from(root.querySelectorAll("[data-focus-control]"));
      configurationControls.forEach((control, index) => {
        const value = restoredValues[index];
        control.dataset.value = String(value);
        const label = control.querySelector("[data-selected-label]");
        if (label) {
          label.textContent = index === 1
            ? `${value} session${value === 1 ? "" : "s"}`
            : `${value} minute${value === 1 ? "" : "s"}`;
        }
        getControlOptions(control).forEach((option) => {
          option.setAttribute("aria-selected", String(Number(option.dataset.value) === value));
        });
      });
      const taskInput = root.querySelector("#focus-task");
      if (taskInput) {
        taskInput.value = timerState.selectedTask;
      }
      Object.assign(sessionState, {
        task: timerState.selectedTask,
        focusMinutes: timerState.focusDurationMinutes,
        sessionCount: timerState.totalSessions,
        breakMinutes: timerState.breakDurationMinutes,
      });
      updateSummary();

      if (timerState.isRunning) {
        advanceExpiredPhases(timerState, Date.now());
      }
      if (timerState.status === "completed") {
        transitionToCompletion("Session complete.", true);
        return true;
      }

      renderPhaseDetails();
      renderTimerControls();
      renderCountdownAndMarker(Date.now());
      enterTimerMode(true);
      if (timerState.isRunning) {
        saveTimer(timerState);
        startTimerLoop();
      }
      return true;
    }

    function synchronizeVisibleTimer() {
      if (!timerState) {
        return;
      }
      synchronizeTimer(Date.now());
      if (timerState && timerState.isRunning) {
        startTimerLoop();
      }
    }

    function getControlOptions(control) {
      return Array.from(control.querySelectorAll("[data-dropdown-option]"));
    }

    function focusOption(control, index) {
      const options = getControlOptions(control);
      if (!options.length) {
        return;
      }
      const boundedIndex = Math.min(options.length - 1, Math.max(0, index));
      options[boundedIndex].focus();
      options[boundedIndex].scrollIntoView({ block: "nearest" });
    }

    function closeDropdown(control, restoreFocus = false) {
      const trigger = control.querySelector("[data-dropdown-trigger]");
      const options = control.querySelector("[data-dropdown-options]");
      if (!trigger || !options || options.hidden) {
        return;
      }

      const closeTimer = dropdownCloseTimers.get(options);
      if (closeTimer !== undefined) {
        window.clearTimeout(closeTimer);
        dropdownCloseTimers.delete(options);
      }
      const openFrame = dropdownOpenFrames.get(options);
      if (openFrame !== undefined) {
        window.cancelAnimationFrame(openFrame);
        dropdownOpenFrames.delete(options);
      }
      if (restoreFocus) {
        trigger.focus();
      }
      trigger.setAttribute("aria-expanded", "false");
      options.setAttribute("aria-hidden", "true");
      options.inert = true;
      options.dataset.open = "false";
      const timer = window.setTimeout(() => {
        if (options.dataset.open !== "true") {
          options.hidden = true;
        }
        dropdownCloseTimers.delete(options);
      }, 340);
      dropdownCloseTimers.set(options, timer);
    }

    function closeAllDropdowns(except = null) {
      root.querySelectorAll("[data-focus-control]").forEach((control) => {
        if (control !== except) {
          closeDropdown(control);
        }
      });
    }

    function openDropdown(control, edge = "selected") {
      const trigger = control.querySelector("[data-dropdown-trigger]");
      const options = control.querySelector("[data-dropdown-options]");
      if (!trigger || !options) {
        return;
      }

      closeAllDropdowns(control);
      const closeTimer = dropdownCloseTimers.get(options);
      if (closeTimer !== undefined) {
        window.clearTimeout(closeTimer);
        dropdownCloseTimers.delete(options);
      }
      const openFrame = dropdownOpenFrames.get(options);
      if (openFrame !== undefined) {
        window.cancelAnimationFrame(openFrame);
      }
      options.hidden = false;
      options.inert = false;
      options.setAttribute("aria-hidden", "false");
      trigger.setAttribute("aria-expanded", "true");
      const selectedIndex = getControlOptions(control).findIndex(
        (option) => option.getAttribute("aria-selected") === "true",
      );
      const optionsList = getControlOptions(control);
      let focusIndex = selectedIndex < 0 ? 0 : selectedIndex;
      if (edge === "first") {
        focusIndex = 0;
      } else if (edge === "last") {
        focusIndex = optionsList.length - 1;
      }
      const frame = window.requestAnimationFrame(() => {
        dropdownOpenFrames.delete(options);
        if (trigger.getAttribute("aria-expanded") !== "true") {
          return;
        }
        options.dataset.open = "true";
        focusOption(control, focusIndex);
      });
      dropdownOpenFrames.set(options, frame);
    }

    function createOptions(control, values, formatValue) {
      const options = control.querySelector("[data-dropdown-options]");
      if (!options) {
        return;
      }

      options.replaceChildren();
      const selectedValue = Number(control.dataset.value);
      values.forEach((value) => {
        const option = document.createElement("button");
        option.className = "focus-dropdown-option";
        option.type = "button";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", String(value === selectedValue));
        option.setAttribute("tabindex", "-1");
        option.dataset.dropdownOption = "";
        option.dataset.value = String(value);
        option.textContent = formatValue(value);

        const check = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        check.classList.add("focus-option-check");
        check.setAttribute("viewBox", "0 0 16 16");
        check.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "m3 8 3.2 3.2L13 4.8");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.5");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        check.append(path);
        option.append(check);
        options.append(option);
      });
    }

    function updateSummary() {
      const controls = Array.from(root.querySelectorAll("[data-focus-control]"));
      if (controls.length !== 3) {
        return;
      }

      const focusMinutes = Number(controls[0].dataset.value);
      const sessionCount = Number(controls[1].dataset.value);
      const breakMinutes = Number(controls[2].dataset.value);
      const totalFocusMinutes = focusMinutes * sessionCount;
      const totalRestMinutes = breakMinutes * (sessionCount - 1);
      const plannedMinutes = totalFocusMinutes + totalRestMinutes;

      summary.classList.add("is-updating");
      totalSummary.textContent = `${formatDuration(plannedMinutes)} total`;
      breakdownSummary.textContent =
        `${totalFocusMinutes} minutes of focus · ${totalRestMinutes} minutes of rest`;
      if (summaryFrame !== null) {
        window.cancelAnimationFrame(summaryFrame);
      }
      summaryFrame = scheduleFrame(() => {
        summary.classList.remove("is-updating");
        summaryFrame = null;
      });
    }

    function chooseOption(option) {
      const control = option.closest("[data-focus-control]");
      if (!control) {
        return;
      }
      const value = Number(option.dataset.value);
      const label = control.querySelector("[data-selected-label]");
      if (!Number.isInteger(value) || !label) {
        return;
      }

      control.dataset.value = String(value);
      const labelType = control.id || control.querySelector(".focus-dropdown-options")?.id;
      if (labelType === "focus-duration-options" || labelType === "break-duration-options") {
        label.textContent = `${value} minute${value === 1 ? "" : "s"}`;
      } else {
        label.textContent = `${value} session${value === 1 ? "" : "s"}`;
      }
      getControlOptions(control).forEach((item) => {
        item.setAttribute("aria-selected", String(item === option));
      });
      closeDropdown(control, true);
      updateSummary();
    }

    const controls = Array.from(root.querySelectorAll("[data-focus-control]"));
    if (controls.length === 3) {
      createOptions(controls[0], [25, 30, 45, 50], (value) => `${value} minutes`);
      createOptions(
        controls[1],
        Array.from({ length: 10 }, (_, index) => index + 1),
        (value) => `${value} session${value === 1 ? "" : "s"}`,
      );
      createOptions(
        controls[2],
        Array.from({ length: 60 }, (_, index) => index + 1),
        (value) => `${value} minute${value === 1 ? "" : "s"}`,
      );
      updateSummary();
    }
    renderClockTicks();

    helpButton.addEventListener("click", () => openIntroduction(helpButton), { signal });
    closeButton.addEventListener("click", dismissIntroduction, { signal });
    dialogAction.addEventListener("click", dismissIntroduction, { signal });
    dialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        dismissIntroduction();
      },
      { signal },
    );
    dialog.addEventListener(
      "close",
      () => {
        if (modalCloseTimer !== null) {
          window.clearTimeout(modalCloseTimer);
          modalCloseTimer = null;
        }
        dialog.classList.remove("is-closing");
        restoreModalFocus();
      },
      { signal },
    );

    root.addEventListener(
      "click",
      (event) => {
        const trigger = event.target.closest("[data-dropdown-trigger]");
        if (trigger && root.contains(trigger)) {
          const control = trigger.closest("[data-focus-control]");
          if (trigger.getAttribute("aria-expanded") === "true") {
            closeDropdown(control);
          } else {
            openDropdown(control);
          }
          return;
        }

        const option = event.target.closest("[data-dropdown-option]");
        if (option && root.contains(option)) {
          chooseOption(option);
        }
      },
      { signal },
    );

    root.addEventListener(
      "keydown",
      (event) => {
        const trigger = event.target.closest("[data-dropdown-trigger]");
        if (trigger) {
          const control = trigger.closest("[data-focus-control]");
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openDropdown(control, event.key === "ArrowUp" ? "last" : "first");
          } else if (event.key === "Home" && trigger.getAttribute("aria-expanded") === "true") {
            event.preventDefault();
            focusOption(control, 0);
          } else if (event.key === "End" && trigger.getAttribute("aria-expanded") === "true") {
            event.preventDefault();
            focusOption(control, getControlOptions(control).length - 1);
          } else if (event.key === "Escape" && trigger.getAttribute("aria-expanded") === "true") {
            event.preventDefault();
            closeDropdown(control, true);
          }
          return;
        }

        const option = event.target.closest("[data-dropdown-option]");
        if (!option) {
          return;
        }
        const control = option.closest("[data-focus-control]");
        const options = getControlOptions(control);
        const currentIndex = options.indexOf(option);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const direction = event.key === "ArrowDown" ? 1 : -1;
          focusOption(control, (currentIndex + direction + options.length) % options.length);
        } else if (event.key === "Home") {
          event.preventDefault();
          focusOption(control, 0);
        } else if (event.key === "End") {
          event.preventDefault();
          focusOption(control, options.length - 1);
        } else if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
          event.preventDefault();
          chooseOption(option);
        } else if (event.key === "Escape") {
          event.preventDefault();
          closeDropdown(control, true);
        } else if (event.key === "Tab") {
          const trigger = control.querySelector("[data-dropdown-trigger]");
          const focusableElements = Array.from(
            root.querySelectorAll(
              'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter(
            (element) =>
              element.tabIndex >= 0 &&
              !element.closest("[hidden], [inert], dialog:not([open])"),
          );
          const triggerIndex = focusableElements.indexOf(trigger);
          const targetIndex = triggerIndex + (event.shiftKey ? 0 : 1);
          const target = focusableElements[targetIndex];
          closeDropdown(control);
          if (target) {
            event.preventDefault();
            target.focus();
          }
        }
      },
      { signal },
    );

    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!event.target.closest("[data-focus-control]")) {
          closeAllDropdowns();
        }
      },
      { signal },
    );

    startButton.addEventListener("click", startConfiguredSession, { signal });
    pauseButton.addEventListener("click", toggleTimerPause, { signal });
    resetButton.addEventListener("click", openResetConfirmation, { signal });
    skipBreakButton.addEventListener("click", skipBreak, { signal });
    endSessionButton.addEventListener("click", openEndConfirmation, { signal });
    resetCancelButton.addEventListener("click", () => resetDialog.close(), { signal });
    resetConfirmButton.addEventListener("click", resetSession, { signal });
    endCancelButton.addEventListener("click", () => endDialog.close(), { signal });
    endConfirmButton.addEventListener("click", endSession, { signal });
    anotherSessionButton.addEventListener("click", returnToConfiguration, { signal });

    document.addEventListener(
      "keydown",
      (event) => {
        if (
          event.code !== "Space" ||
          event.repeat ||
          !timerState ||
          dialog.open ||
          resetDialog.open ||
          endDialog.open ||
          event.target.closest("button, input, textarea, select, [role='option'], [contenteditable='true']")
        ) {
          return;
        }
        event.preventDefault();
        toggleTimerPause();
      },
      { signal },
    );

    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "visible") {
          synchronizeVisibleTimer();
        }
      },
      { signal },
    );
    window.addEventListener("focus", synchronizeVisibleTimer, { signal });
    window.addEventListener("pageshow", synchronizeVisibleTimer, { signal });
    window.addEventListener(
      "pagehide",
      () => {
        if (timerState && timerState.isRunning) {
          timerState.remainingTimeMs = remainingTimeFor(timerState, Date.now());
          saveTimer(timerState);
        }
      },
      { signal },
    );

    const restoredTimer = restoreTimerState();
    if (!restoredTimer && !readIntroductionPreference()) {
      openIntroduction();
    }

    const cleanup = () => {
      if (dialog.open) {
        dialog.close();
      }
      if (resetDialog.open) {
        resetDialog.close();
      }
      if (endDialog.open) {
        endDialog.close();
      }
      if (timerState && ["running", "paused"].includes(timerState.status)) {
        if (timerState.isRunning) {
          timerState.remainingTimeMs = remainingTimeFor(timerState, Date.now());
        }
        saveTimer(timerState);
      }
      stopTimerLoop();
      controller.abort();
      if (modalCloseTimer !== null) {
        window.clearTimeout(modalCloseTimer);
      }
      if (summaryFrame !== null) {
        window.cancelAnimationFrame(summaryFrame);
      }
      transitionTimers.forEach((timer) => window.clearTimeout(timer));
      transitionTimers.clear();
      scheduledFrames.forEach((frame) => window.cancelAnimationFrame(frame));
      scheduledFrames.clear();
      dropdownCloseTimers.forEach((timer) => window.clearTimeout(timer));
      dropdownCloseTimers.clear();
      dropdownOpenFrames.forEach((frame) => window.cancelAnimationFrame(frame));
      dropdownOpenFrames.clear();
      if (activeRoot === root) {
        activeRoot = null;
      }
      initializedRoots.delete(root);
    };

    initializedRoots.set(root, cleanup);
    return cleanup;
  }

  window.UnstuckFocus = Object.freeze({
    state: sessionState,
    collectSessionConfiguration,
    getTimerState: () => (timerState ? { ...timerState } : null),
  });

  window.Unstuck.registerPageInitializer("focus", initializeFocusPage);
  window.Unstuck.initializePage();
})();
