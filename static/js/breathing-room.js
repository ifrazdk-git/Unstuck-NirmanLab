(() => {
  const phaseDurationMs = 4000;
  const cycleDurationMs = phaseDurationMs * 4;
  const minimumCycles = 3;
  const maximumCycles = 10;
  const contractedRadius = 58;
  const expandedRadius = 94;
  let activeCleanup = null;

  function initializeBreathingRoom(root) {
    if (typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const path = root.querySelector("[data-breathing-path]");
    const marker = root.querySelector("[data-breathing-marker]");
    const orb = root.querySelector("[data-breathing-orb]");
    const instruction = root.querySelector("[data-breathing-instruction]");
    const countdown = root.querySelector("[data-breathing-countdown]");
    const completionMessage = root.querySelector("[data-session-complete-message]");
    const cycleCountLabel = root.querySelector("[data-cycle-count]");
    const durationLabel = root.querySelector("[data-estimated-duration]");
    const cycleStatus = root.querySelector("[data-cycle-status]");
    const cycleProgress = root.querySelector("[data-cycle-progress]");
    const decreaseButton = root.querySelector("[data-cycle-decrease]");
    const increaseButton = root.querySelector("[data-cycle-increase]");
    const startButton = root.querySelector("[data-session-start]");
    const pauseButton = root.querySelector("[data-session-pause]");
    const resumeButton = root.querySelector("[data-session-resume]");
    const resetButton = root.querySelector("[data-session-reset]");
    const againButton = root.querySelector("[data-session-again]");
    const infoDialog = root.querySelector("#breathing-info-dialog");
    const helpButton = root.querySelector("[data-breathing-help]");
    const closeInfoButton = root.querySelector("[data-breathing-dialog-close]");
    const infoActionButton = root.querySelector("[data-breathing-dialog-action]");

    if (
      !path ||
      !marker ||
      !orb ||
      !instruction ||
      !countdown ||
      !completionMessage ||
      !cycleCountLabel ||
      !durationLabel ||
      !cycleStatus ||
      !cycleProgress ||
      !decreaseButton ||
      !increaseButton ||
      !startButton ||
      !pauseButton ||
      !resumeButton ||
      !resetButton ||
      !againButton ||
      !infoDialog ||
      !helpButton ||
      !closeInfoButton ||
      !infoActionButton
    ) {
      return undefined;
    }

    const pathLength = path.getTotalLength();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cycleCount = 5;
    let status = "ready";
    let startedAt = 0;
    let elapsedBeforePause = 0;
    let frameId = null;
    let previousPhase = -1;
    let previousCycle = -1;
    let previousCountdown = -1;
    let infoDialogOpener = null;
    let infoDialogCloseTimer = null;

    function formatDuration(seconds) {
      const minutes = Math.floor(seconds / 60);
      const remainingSeconds = seconds % 60;
      if (minutes === 0) {
        return `${seconds} seconds`;
      }
      if (remainingSeconds === 0) {
        return `${minutes} minute${minutes === 1 ? "" : "s"}`;
      }
      return `${minutes} minute${minutes === 1 ? "" : "s"} ${remainingSeconds} seconds`;
    }

    function updateDuration() {
      durationLabel.textContent = formatDuration(cycleCount * 16);
    }

    function updateCycleProgress(completedCount = 0, currentCycle = 0) {
      cycleProgress.replaceChildren();
      for (let index = 1; index <= cycleCount; index += 1) {
        const markerItem = document.createElement("li");
        const complete = index <= completedCount;
        const current = index === currentCycle && !complete;
        markerItem.classList.toggle("is-complete", complete);
        markerItem.classList.toggle("is-current", current);
        markerItem.setAttribute(
          "aria-label",
          `Cycle ${index}, ${complete ? "complete" : current ? "current" : "upcoming"}`,
        );
        cycleProgress.append(markerItem);
      }
    }

    function updateControls() {
      const active = status === "running" || status === "paused";
      decreaseButton.disabled = active || cycleCount <= minimumCycles;
      increaseButton.disabled = active || cycleCount >= maximumCycles;
      startButton.hidden = status !== "ready";
      pauseButton.hidden = status !== "running";
      resumeButton.hidden = status !== "paused";
      resetButton.hidden = !active;
      againButton.hidden = status !== "complete";
    }

    function placeMarker(progress) {
      const point = path.getPointAtLength(pathLength * progress);
      marker.setAttribute("cx", String(point.x));
      marker.setAttribute("cy", String(point.y));
    }

    function updateBreathingVisual(phaseIndex, phaseProgress) {
      if (reducedMotion) {
        return;
      }

      let radius = contractedRadius;
      const easedProgress = phaseProgress * phaseProgress * (3 - 2 * phaseProgress);
      if (phaseIndex === 0) {
        radius += (expandedRadius - contractedRadius) * easedProgress;
      } else if (phaseIndex === 1) {
        radius = expandedRadius;
      } else if (phaseIndex === 2) {
        radius = expandedRadius - (expandedRadius - contractedRadius) * easedProgress;
      }
      orb.setAttribute("r", radius.toFixed(2));
    }

    function renderAtElapsed(elapsedMs) {
      const elapsedInCycle = elapsedMs % cycleDurationMs;
      const cycleIndex = Math.floor(elapsedMs / cycleDurationMs);
      const phaseIndex = Math.floor(elapsedInCycle / phaseDurationMs);
      const phaseElapsed = elapsedInCycle - phaseIndex * phaseDurationMs;
      const phaseProgress = phaseElapsed / phaseDurationMs;
      const secondsRemaining = Math.ceil((phaseDurationMs - phaseElapsed) / 1000);
      const cycleNumber = cycleIndex + 1;

      if (!reducedMotion) {
        placeMarker(elapsedInCycle / cycleDurationMs);
      }
      updateBreathingVisual(phaseIndex, phaseProgress);

      if (phaseIndex !== previousPhase) {
        instruction.textContent = ["Inhale", "Hold", "Exhale", "Hold"][phaseIndex];
        previousPhase = phaseIndex;
      }
      if (secondsRemaining !== previousCountdown) {
        countdown.textContent = String(secondsRemaining);
        countdown.hidden = false;
        previousCountdown = secondsRemaining;
      }
      if (cycleIndex !== previousCycle) {
        cycleStatus.textContent = `Cycle ${cycleNumber} of ${cycleCount}`;
        updateCycleProgress(cycleIndex, cycleNumber);
        previousCycle = cycleIndex;
      }
    }

    function renderReadyState() {
      instruction.textContent = "Ready?";
      completionMessage.hidden = true;
      countdown.textContent = "";
      countdown.hidden = true;
      cycleStatus.textContent = `0 of ${cycleCount} cycles complete`;
      previousPhase = -1;
      previousCycle = -1;
      previousCountdown = -1;
      orb.setAttribute("r", String(contractedRadius));
      placeMarker(0);
      updateCycleProgress();
    }

    function completeSession() {
      status = "complete";
      frameId = null;
      elapsedBeforePause = cycleCount * cycleDurationMs;
      instruction.textContent = "Session Complete";
      completionMessage.hidden = false;
      countdown.textContent = "";
      countdown.hidden = true;
      cycleStatus.textContent = `${cycleCount} of ${cycleCount} cycles complete`;
      orb.setAttribute("r", String(contractedRadius));
      placeMarker(0);
      updateCycleProgress(cycleCount);
      updateControls();
    }

    function animationFrame(timestamp) {
      frameId = null;
      if (status !== "running") {
        return;
      }

      const elapsed = Math.max(0, timestamp - startedAt);
      const totalDuration = cycleCount * cycleDurationMs;
      if (elapsed >= totalDuration) {
        completeSession();
        return;
      }

      elapsedBeforePause = elapsed;
      renderAtElapsed(elapsed);
      frameId = window.requestAnimationFrame(animationFrame);
    }

    function startSession() {
      if (status === "running" || status === "paused") {
        return;
      }
      status = "running";
      elapsedBeforePause = 0;
      startedAt = performance.now();
      previousPhase = -1;
      previousCycle = -1;
      previousCountdown = -1;
      updateControls();
      completionMessage.hidden = true;
      renderAtElapsed(0);
      if (frameId === null) {
        frameId = window.requestAnimationFrame(animationFrame);
      }
    }

    function pauseSession() {
      if (status !== "running") {
        return;
      }
      elapsedBeforePause = Math.min(
        cycleCount * cycleDurationMs,
        Math.max(0, performance.now() - startedAt),
      );
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      status = "paused";
      renderAtElapsed(elapsedBeforePause);
      updateControls();
    }

    function resumeSession() {
      if (status !== "paused") {
        return;
      }
      status = "running";
      startedAt = performance.now() - elapsedBeforePause;
      updateControls();
      if (frameId === null) {
        frameId = window.requestAnimationFrame(animationFrame);
      }
    }

    function resetSession() {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      status = "ready";
      startedAt = 0;
      elapsedBeforePause = 0;
      updateControls();
      renderReadyState();
    }

    function changeCycleCount(amount) {
      if (status === "running" || status === "paused") {
        return;
      }
      status = "ready";
      cycleCount = Math.min(maximumCycles, Math.max(minimumCycles, cycleCount + amount));
      cycleCountLabel.textContent = String(cycleCount);
      updateDuration();
      renderReadyState();
      updateControls();
    }

    function openInfoDialog() {
      infoDialogOpener = helpButton;
      if (infoDialogCloseTimer !== null) {
        window.clearTimeout(infoDialogCloseTimer);
        infoDialogCloseTimer = null;
      }
      if (!infoDialog.open) {
        infoDialog.showModal();
      } else if (infoDialog.classList.contains("is-closing")) {
        infoDialog.classList.remove("is-closing");
        void infoDialog.offsetWidth;
      }
    }

    function dismissInfoDialog() {
      if (!infoDialog.open || infoDialog.classList.contains("is-closing")) {
        return;
      }
      infoDialog.classList.add("is-closing");
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      infoDialogCloseTimer = window.setTimeout(
        () => {
          if (infoDialog.open) {
            infoDialog.close();
          }
        },
        reduceMotion ? 0 : 250,
      );
    }

    function restoreInfoDialogFocus() {
      const focusTarget = infoDialogOpener && infoDialogOpener.isConnected
        ? infoDialogOpener
        : helpButton;
      infoDialogOpener = null;
      if (focusTarget.isConnected) {
        focusTarget.focus();
      }
    }

    decreaseButton.addEventListener("click", () => changeCycleCount(-1), { signal });
    increaseButton.addEventListener("click", () => changeCycleCount(1), { signal });
    startButton.addEventListener("click", startSession, { signal });
    pauseButton.addEventListener("click", pauseSession, { signal });
    resumeButton.addEventListener("click", resumeSession, { signal });
    resetButton.addEventListener("click", resetSession, { signal });
    againButton.addEventListener("click", startSession, { signal });
    helpButton.addEventListener("click", openInfoDialog, { signal });
    closeInfoButton.addEventListener("click", dismissInfoDialog, { signal });
    infoActionButton.addEventListener("click", dismissInfoDialog, { signal });
    infoDialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        dismissInfoDialog();
      },
      { signal },
    );
    infoDialog.addEventListener(
      "close",
      () => {
        if (infoDialogCloseTimer !== null) {
          window.clearTimeout(infoDialogCloseTimer);
          infoDialogCloseTimer = null;
        }
        infoDialog.classList.remove("is-closing");
        restoreInfoDialogFocus();
      },
      { signal },
    );

    updateDuration();
    renderReadyState();
    updateControls();

    const cleanup = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      if (infoDialogCloseTimer !== null) {
        window.clearTimeout(infoDialogCloseTimer);
        infoDialogCloseTimer = null;
      }
      if (infoDialog.open) {
        infoDialog.close();
      }
      controller.abort();
      if (activeCleanup === cleanup) {
        activeCleanup = null;
      }
    };

    activeCleanup = cleanup;
    return cleanup;
  }

  window.Unstuck.registerPageInitializer("breathing-room", initializeBreathingRoom);
  window.Unstuck.initializePage();
})();
