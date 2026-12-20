(() => {
  function initializeHome(root) {
    const motion = root.querySelector(".u3-motion");
    const stage = motion?.querySelector(".u3-stage");
    const intro = motion?.querySelector(".u3-intro");
    const focus = motion?.querySelector(".u3-focus");
    const title = motion?.querySelector(".u3-letterhead");
    const word = motion?.querySelector(".u3-title h1");
    const paint = motion?.querySelector(".u3-paint");
    const tag = motion?.querySelector(".u3-tag");
    const copy = motion?.querySelector(".u3-copy");
    const art = motion?.querySelector(".u3-timepiece");
    const dust = motion?.querySelector(".u3-dust");
    const scenes = Array.from(root.querySelectorAll(".journey-scene"));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");
    const records = scenes.map((element) => ({
      element,
      cursorLayer: element.querySelector(".scene-cursor-layer"),
      depthLayers: Array.from(element.querySelectorAll("[data-pointer-depth]")),
      top: 0,
      height: 0,
      visible: false,
    }));
    const recordByScene = new Map(records.map((record) => [record.element, record]));
    const controller = new AbortController();
    const signal = controller.signal;
    const on = (target, type, listener, options = {}) => {
      target?.addEventListener(type, listener, { ...options, signal });
    };
    const clamp = (value) => Math.min(1, Math.max(0, value));
    const ease = (value) => {
      const progress = clamp(value);
      return progress * progress * (3 - 2 * progress);
    };

    let active = true;
    let frameId = 0;
    let motionVisible = true;
    let focusSceneActive = null;
    let progress = 0;
    let lastFrameTime = 0;
    let visualScrollY = window.scrollY;
    let motionStart = 0;
    let motionRange = 1;
    let pointerRecord = null;
    let pointerX = 0;
    let pointerY = 0;
    let pointerDirty = false;
    let seed = 1567;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const animations = [];

    const drawPaint = () => {
      const context = paint?.getContext("2d");
      if (!context) {
        return;
      }

      for (let index = 0; index < 670; index += 1) {
        const offset = random() * 2 - 1;
        const start = 0.12 + random() ** 3 * 0.064 + offset * 0.012 +
          0.021 * Math.sin(offset * 6) + 0.006 * Math.sin(offset * 36);
        const end = 0.931 - 0.092 * offset * offset - random() ** 1.8 * 0.13 +
          0.028 * Math.sin(12 * offset) + 0.016 * Math.sin(19 * offset);
        const colours = ["#cd6137", "#cd7147", "#c25c33", "#db7846", "#e78e58", "#ae532e"];
        context.strokeStyle = colours[Math.floor(random() * colours.length)];
        context.globalAlpha = 0.19 + random() * 0.6;
        context.lineWidth = 0.5 + random() * 1.6;
        const wobble = random() * 16;
        const phase = random() * 6.28;
        context.beginPath();

        for (let point = 0; point <= 94; point += 1) {
          const t = start + (end - start) * point / 94;
          const x = t * 2000;
          const y = 551 - 344 * t - 50 * Math.sin(t * 3.8) +
            offset * (38 + 23 * Math.sin(t * 4)) + wobble * Math.sin(phase + 4 * t) +
            random() * 2.5 + 7 * Math.sin(t * 15 + offset * 4);
          if (point === 0 || (random() < 0.06 + 0.5 * offset * offset && t > 0.51)) {
            context.moveTo(x, y);
          } else {
            context.lineTo(x, y);
          }
        }
        context.stroke();
      }
    };

    const addDust = () => {
      if (!dust) {
        return;
      }
      const flecks = document.createDocumentFragment();
      for (let index = 0; index < 24; index += 1) {
        const fleck = document.createElement("i");
        const size = 1 + random() * 3;
        fleck.className = "u3-fleck";
        fleck.style.cssText = `width:${size}px;height:${size}px;left:${random() * 99}%;top:${random() * 100}%;animation-duration:${6 + random() * 9}s;animation-delay:-${random() * 12}s`;
        flecks.append(fleck);
      }
      dust.append(flecks);
    };

    const reveal = () => {
      animations.forEach((animation) => animation.cancel());
      animations.length = 0;
      if (reducedMotion.matches || typeof word?.animate !== "function" || !paint) {
        return;
      }
      const sweep = [
        { clipPath: "polygon(-30% 0,-15% 0,-29% 100%,-40% 100%)" },
        { clipPath: "polygon(-30% 0,138% 0,124% 100%,-40% 100%)" },
      ];
      const options = { duration: 1300, easing: "cubic-bezier(.38,.1,.22,1)" };
      animations.push(word.animate(sweep, options), paint.animate(sweep, options));
      if (tag) {
        animations.push(tag.animate(
          [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
          { delay: 640, duration: 520, fill: "backwards" },
        ));
      }
    };

    const setSceneAccessibility = (focusIsActive) => {
      if (!intro || !focus || focusSceneActive === focusIsActive) {
        return;
      }
      focusSceneActive = focusIsActive;
      const activeElement = document.activeElement;
      if (focusIsActive) {
        focus.inert = false;
        focus.setAttribute("aria-hidden", "false");
        if (intro.contains(activeElement)) {
          focus.querySelector(".u3-again")?.focus({ preventScroll: true });
        }
        intro.inert = true;
        intro.setAttribute("aria-hidden", "true");
      } else {
        intro.inert = false;
        intro.setAttribute("aria-hidden", "false");
        if (focus.contains(activeElement)) {
          intro.querySelector(".u3-jump")?.focus({ preventScroll: true });
        }
        focus.inert = true;
        focus.setAttribute("aria-hidden", "true");
      }
    };

    const renderMotion = (value) => {
      if (!motion || !intro || !focus || !title || !copy || !art) {
        return;
      }
      const focusProgress = ease((value - 0.25) / 0.68);
      focus.style.transform = `translate3d(0,${(1 - value) * 119}%,0)`;
      title.style.transform = `translate3d(0,${-value * window.innerHeight * 0.24}px,0) scale(${1 - value * 0.13})`;
      title.style.opacity = String(1 - ease((value - 0.1) / 0.61));
      art.style.transform = `translate3d(0,${(1 - focusProgress) * 0.15 * window.innerHeight}px,0) rotate(${(1 - focusProgress) * -9}deg)`;
      copy.style.transform = `translate3d(0,${(1 - focusProgress) * 0.085 * window.innerHeight}px,0)`;
      copy.style.opacity = String(ease((value - 0.27) / 0.46));
      intro.classList.toggle("u3-sleep", value > 0.97);
      focus.classList.toggle("u3-sleep", value < 0.015);
      setSceneAccessibility(value > 0.56);
    };

    const updatePointerLayers = () => {
      if (!pointerRecord?.visible) {
        return;
      }
      const x = (pointerX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const y = (pointerY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      pointerRecord.cursorLayer?.style.setProperty("--pointer-x", `${x * 5}px`);
      pointerRecord.cursorLayer?.style.setProperty("--pointer-y", `${y * 5}px`);
      pointerRecord.cursorLayer?.style.setProperty("--pointer-tilt", `${x * 2}deg`);
      pointerRecord.depthLayers.forEach((layer) => {
        const depth = Number(layer.dataset.pointerDepth) || 0;
        layer.style.setProperty("--depth-x", `${x * depth * 8}px`);
        layer.style.setProperty("--depth-y", `${y * depth * 8}px`);
      });
    };

    const resetPointerRecord = (record) => {
      if (!record) {
        return;
      }
      record.cursorLayer?.style.setProperty("--pointer-x", "0px");
      record.cursorLayer?.style.setProperty("--pointer-y", "0px");
      record.cursorLayer?.style.setProperty("--pointer-tilt", "0deg");
      record.depthLayers.forEach((layer) => {
        layer.style.setProperty("--depth-x", "0px");
        layer.style.setProperty("--depth-y", "0px");
      });
    };

    const updateJourneyScenes = (scrollY) => {
      const viewportHeight = window.innerHeight || 1;
      records.forEach((record) => {
        if (!record.visible) {
          return;
        }
        const top = record.top - scrollY;
        const sceneProgress = clamp((viewportHeight - top) / (viewportHeight + record.height));
        const centered = sceneProgress - 0.5;
        const scene = record.element;
        scene.style.setProperty("--scene-progress", sceneProgress.toFixed(3));
        scene.style.setProperty("--edge-shift", `${(sceneProgress - 0.5) * 8}px`);
        scene.style.setProperty("--art-shift", `${Math.round(centered * -34)}px`);
        scene.style.setProperty("--copy-shift", `${Math.round(centered * 14)}px`);
        scene.style.setProperty("--art-scale", (1.018 - Math.abs(centered) * 0.036).toFixed(3));
        scene.style.setProperty("--art-tilt", `${centered * (scene.classList.contains("breathe-scene") ? 2 : 3)}deg`);
        scene.style.setProperty("--copy-opacity", String(1 - Math.abs(centered) * 0.22));

        if (scene.classList.contains("breathe-scene")) {
          scene.style.setProperty("--board-lift", `${Math.round((1 - sceneProgress) * 24)}px`);
        } else if (scene.classList.contains("journal-scene")) {
          scene.style.setProperty("--page-turn", `${-12 * (1 - sceneProgress)}deg`);
          scene.style.setProperty("--ink-progress", sceneProgress.toFixed(3));
          scene.style.setProperty("--pen-x", `${-73 * (1 - sceneProgress)}px`);
          scene.style.setProperty("--pen-y", `${19 * (1 - sceneProgress)}px`);
        }
      });
    };

    const updateFrame = (time) => {
      frameId = 0;
      if (!active) {
        return;
      }

      const scrollY = window.scrollY;
      const target = clamp((scrollY - motionStart) / motionRange);
      const delta = Math.max(1, Math.min(60, time - lastFrameTime || 16));
      lastFrameTime = time;
      if (reducedMotion.matches) {
        visualScrollY = scrollY;
      } else {
        visualScrollY += (scrollY - visualScrollY) * (1 - Math.exp(-delta / 70));
        if (Math.abs(visualScrollY - scrollY) < 0.25) {
          visualScrollY = scrollY;
        }
      }
      if (motion && motionVisible && !reducedMotion.matches) {
        progress += (target - progress) * (1 - Math.exp(-delta / 70));
        if (Math.abs(progress - target) < 0.0003) {
          progress = target;
        }
        renderMotion(progress);
      }

      if (pointerDirty) {
        updatePointerLayers();
        pointerDirty = false;
      }
      updateJourneyScenes(visualScrollY);

      if (
        (!reducedMotion.matches && Math.abs(visualScrollY - scrollY) >= 0.25) ||
        (motion && motionVisible && !reducedMotion.matches && progress !== target)
      ) {
        frameId = window.requestAnimationFrame(updateFrame);
      }
    };

    const scheduleUpdate = () => {
      if (frameId === 0) {
        frameId = window.requestAnimationFrame(updateFrame);
      }
    };

    const measure = () => {
      if (!active) {
        return;
      }
      if (motion && stage) {
        motionStart = motion.getBoundingClientRect().top + window.scrollY;
        motionRange = Math.max(1, motion.offsetHeight - stage.offsetHeight);
        visualScrollY = window.scrollY;
        lastFrameTime = 0;
        if (reducedMotion.matches) {
          resetPointerRecord(pointerRecord);
          pointerRecord = null;
          pointerDirty = false;
          [title, focus, copy, art].forEach((element) => element?.removeAttribute("style"));
          setSceneAccessibility(false);
          progress = 0;
        } else {
          progress = clamp((window.scrollY - motionStart) / motionRange);
          renderMotion(progress);
        }
      }
      const scrollY = window.scrollY;
      records.forEach((record) => {
        const bounds = record.element.getBoundingClientRect();
        record.top = bounds.top + scrollY;
        record.height = bounds.height;
      });
      scheduleUpdate();
    };

    const goToFocus = () => {
      if (!focus || !motion) {
        return;
      }
      if (reducedMotion.matches) {
        focus.scrollIntoView({ behavior: "auto", block: "start" });
      } else {
        window.scrollTo({ top: motionStart + motionRange, behavior: "smooth" });
      }
    };

    const onScroll = () => scheduleUpdate();
    const onPointerMove = (event) => {
      if (event.pointerType !== "mouse" || !finePointer.matches || reducedMotion.matches) {
        resetPointerRecord(pointerRecord);
        pointerRecord = null;
        return;
      }
      const scene = event.target instanceof Element ? event.target.closest(".journey-scene") : null;
      const nextRecord = scene ? recordByScene.get(scene) : null;
      if (nextRecord !== pointerRecord) {
        resetPointerRecord(pointerRecord);
        pointerRecord = nextRecord?.visible ? nextRecord : null;
      }
      pointerX = event.clientX;
      pointerY = event.clientY;
      pointerDirty = true;
      scheduleUpdate();
    };
    const onPointerLeave = () => {
      resetPointerRecord(pointerRecord);
      pointerRecord = null;
      pointerDirty = false;
    };
    const onMotionPreferenceChange = () => measure();

    drawPaint();
    addDust();
    intro?.querySelector(".u3-jump")?.addEventListener("click", goToFocus, { signal });
    on(window, "scroll", onScroll, { passive: true });
    on(window, "pageshow", measure);
    on(window, "resize", measure, { passive: true });
    on(window, "pointermove", onPointerMove, { passive: true });
    on(window, "pointerleave", onPointerLeave);
    reducedMotion.addEventListener?.("change", onMotionPreferenceChange, { signal });

    const observer = "IntersectionObserver" in window
      ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.target === motion) {
            motionVisible = entry.isIntersecting;
            motion?.classList.toggle("u3-is-away", !motionVisible);
          } else {
            const record = recordByScene.get(entry.target);
            if (record) {
              record.visible = entry.isIntersecting;
              record.element.classList.toggle("is-visible", entry.isIntersecting);
            }
          }
        });
        scheduleUpdate();
      }, { rootMargin: "50% 0px", threshold: 0 })
      : null;

    if (observer) {
      if (motion) {
        observer.observe(motion);
      }
      records.forEach((record) => observer.observe(record.element));
    } else {
      records.forEach((record) => {
        record.visible = true;
        record.element.classList.add("is-visible");
      });
    }

    setSceneAccessibility(false);
    measure();
    if (!reducedMotion.matches && window.scrollY < 5) {
      reveal();
    }
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) {
          measure();
        }
      });
    }

    return () => {
      active = false;
      controller.abort();
      observer?.disconnect();
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
      }
      animations.forEach((animation) => animation.cancel());
      dust?.replaceChildren();
      resetPointerRecord(pointerRecord);
    };
  }

  window.Unstuck.registerPageInitializer("home", initializeHome);
  window.Unstuck.initializePage();
})();
