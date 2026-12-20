(() => {
  const pageInitializers = new Map();
  let cleanupActivePage = null;
  let activePageContent = null;
  let activePageName = null;
  let activePageInitializer = null;

  function registerPageInitializer(pageName, initialize) {
    if (typeof pageName !== "string" || typeof initialize !== "function") {
      throw new TypeError("A page name and initializer function are required.");
    }

    pageInitializers.set(pageName, initialize);
  }

  function initializePage(root = document) {
    const pageContent = root.id === "page-content"
      ? root
      : root.querySelector("#page-content");

    if (!pageContent) {
      if (typeof cleanupActivePage === "function") {
        cleanupActivePage();
        cleanupActivePage = null;
      }
      activePageContent = null;
      activePageName = null;
      activePageInitializer = null;
      return;
    }

    const pageName = pageContent.dataset.page;
    const initialize = pageInitializers.get(pageName);
    if (
      pageContent === activePageContent &&
      pageName === activePageName &&
      initialize === activePageInitializer
    ) {
      return;
    }

    if (typeof cleanupActivePage === "function") {
      cleanupActivePage();
      cleanupActivePage = null;
    }

    activePageContent = pageContent;
    activePageName = pageName;
    activePageInitializer = initialize || null;
    if (initialize) {
      const cleanup = initialize(pageContent);
      cleanupActivePage = typeof cleanup === "function" ? cleanup : null;
    }
  }

  const unstuck = {
    registerPageInitializer,
    initializePage,
    hasPageInitializer: (pageName) => pageInitializers.has(pageName),
  };
  window.Unstuck = Object.freeze(unstuck);

  const pageModuleLoads = new Map();
  let activeHistoryIndex = 0;
  let activeNavigationController = null;
  let navigationSequence = 0;
  let restoringHistoryIndex = null;
  let activePageTransition = null;
  let pageEntryTimer = null;

  const transitionColors = new Map([
    ["/focus", "#c87950"],
    ["/breathe", "#dce2d2"],
    ["/breathe/room", "#dce2d2"],
    ["/games", "#e8d7c2"],
    ["/games/sudoku", "#e8d7c2"],
    ["/games/memory-match", "#e8d7c2"],
    ["/journal", "#f0e5d3"],
    ["/", "#30241d"],
  ]);

  function clearPageEntryAnimation() {
    if (pageEntryTimer !== null) {
      window.clearTimeout(pageEntryTimer);
      pageEntryTimer = null;
    }
    document.getElementById("page-content")?.classList.remove("page-transition-entering");
  }

  function startPageTransition(url, origin, signal) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return null;
    }
    activePageTransition?.cancel();
    clearPageEntryAnimation();

    const overlay = document.getElementById("page-transition");
    const currentPage = document.getElementById("page-content");
    if (!overlay || !currentPage) {
      return null;
    }

    const x = Number.isFinite(origin?.x) ? origin.x : window.innerWidth / 2;
    const y = Number.isFinite(origin?.y) ? origin.y : window.innerHeight / 2;
    overlay.style.setProperty("--transition-x", `${x}px`);
    overlay.style.setProperty("--transition-y", `${y}px`);
    overlay.style.setProperty("--transition-color", transitionColors.get(url.pathname) || "#e8d7c2");
    currentPage.classList.add("page-transition-leaving");

    let coverTimer = null;
    let revealTimer = null;
    let resolveCovered;
    let resolveReveal;
    let incomingPage = null;
    const covered = new Promise((resolve) => {
      resolveCovered = resolve;
    });

    const removeOverlay = (preserveEntry = false) => {
      if (coverTimer !== null) {
        window.clearTimeout(coverTimer);
        coverTimer = null;
      }
      if (revealTimer !== null) {
        window.clearTimeout(revealTimer);
        revealTimer = null;
      }
      overlay.classList.remove("is-expanding", "is-covered", "is-revealing");
      overlay.style.removeProperty("--transition-x");
      overlay.style.removeProperty("--transition-y");
      overlay.style.removeProperty("--transition-color");
      currentPage.classList.remove("page-transition-leaving");
      if (!preserveEntry) {
        incomingPage?.classList.remove("page-transition-entering");
      }
      signal?.removeEventListener("abort", transition.cancel);
      if (activePageTransition === transition) {
        activePageTransition = null;
      }
      resolveCovered?.();
      resolveReveal?.();
      resolveReveal = null;
    };

    const transition = {
      covered,
      beginEntry(page) {
        incomingPage = page;
        page.classList.add("page-transition-entering");
      },
      reveal() {
        if (activePageTransition !== transition) {
          return Promise.resolve();
        }
        return new Promise((resolve) => {
          resolveReveal = resolve;
          overlay.classList.remove("is-expanding");
          overlay.classList.add("is-revealing");
          pageEntryTimer = window.setTimeout(() => {
            incomingPage?.classList.remove("page-transition-entering");
            pageEntryTimer = null;
          }, 620);
          revealTimer = window.setTimeout(() => {
            removeOverlay(true);
            resolve();
          }, 300);
        });
      },
      cancel: removeOverlay,
    };
    activePageTransition = transition;
    signal?.addEventListener("abort", transition.cancel, { once: true });
    window.requestAnimationFrame(() => {
      if (activePageTransition === transition) {
        overlay.classList.add("is-expanding");
      }
    });
    coverTimer = window.setTimeout(() => {
      if (activePageTransition === transition) {
        overlay.classList.add("is-covered");
      }
      resolveCovered?.();
      resolveCovered = null;
    }, 300);
    return transition;
  }

  function isPageStylesheet(link) {
    try {
      const url = new URL(link.href, window.location.href);
      return url.origin === window.location.origin &&
        url.pathname.startsWith("/static/css/") &&
        url.pathname !== "/static/css/style.css";
    } catch (error) {
      return false;
    }
  }

  function stylesheetKey(href) {
    return new URL(href, window.location.href).href;
  }

  function currentPageStylesheets() {
    return Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'))
      .filter(isPageStylesheet);
  }

  function findPageAssets(parsedDocument) {
    const stylesheets = Array.from(
      parsedDocument.querySelectorAll('link[rel~="stylesheet"][href]'),
    ).filter(isPageStylesheet);

    const scripts = Array.from(parsedDocument.querySelectorAll("script[data-page-module][src]"))
      .map((script) => {
        try {
          const url = new URL(script.getAttribute("src"), window.location.href);
          const name = url.pathname.split("/").pop();
          if (
            url.origin === window.location.origin &&
            url.pathname.startsWith("/static/js/") &&
            /^[a-z0-9][a-z0-9-]*\.js$/i.test(name) &&
            !["main.js", "audio-mixer.js"].includes(name)
          ) {
            return { url: url.href, name };
          }
        } catch (error) {
          return null;
        }
        return null;
      })
      .filter(Boolean);

    return { stylesheets, scripts };
  }

  function ensureStylesheets(stylesheets, pageName) {
    const existing = new Map(
      currentPageStylesheets().map((link) => [stylesheetKey(link.href), link]),
    );
    const ready = [];

    stylesheets.forEach((source) => {
      const key = stylesheetKey(source.href);
      let link = existing.get(key);
      if (!link) {
        link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = key;
        if (source.media && !(pageName === "focus" && source.hasAttribute("data-focus-stylesheet"))) {
          link.media = source.media;
        }
        if (source.hasAttribute("data-focus-stylesheet")) {
          link.dataset.focusStylesheet = "";
        }
        link.dataset.unstuckPageStylesheet = "";
        const loadPromise = new Promise((resolve) => {
          link.addEventListener("load", resolve, { once: true });
          link.addEventListener("error", () => {
            console.error(`Unable to load page stylesheet: ${link.href}`);
            resolve();
          }, { once: true });
        });
        document.head.append(link);
        ready.push(loadPromise);
      }

      if (pageName === "focus" && source.hasAttribute("data-focus-stylesheet")) {
        link.media = "all";
      }
    });

    return Promise.all(ready);
  }

  function removeUnusedStylesheets(stylesheets) {
    const desiredKeys = new Set(stylesheets.map((link) => stylesheetKey(link.href)));
    currentPageStylesheets().forEach((link) => {
      if (link.dataset.unstuckPageStylesheet !== undefined && !desiredKeys.has(stylesheetKey(link.href))) {
        link.remove();
      }
    });
  }

  function ensurePageScript(scriptInfo) {
    const pageName = document.querySelector("#page-content")?.dataset.page;
    if (pageName && unstuck.hasPageInitializer(pageName)) {
      return Promise.resolve();
    }

    if (pageModuleLoads.has(scriptInfo.url)) {
      return pageModuleLoads.get(scriptInfo.url);
    }

    const existing = Array.from(document.querySelectorAll("script[src]")).find((script) => {
      try {
        return new URL(script.src, window.location.href).href === scriptInfo.url;
      } catch (error) {
        return false;
      }
    });

    const loadPromise = new Promise((resolve, reject) => {
      const script = existing || document.createElement("script");
      const onLoad = () => {
        script.dataset.unstuckPageModule = "loaded";
        resolve();
      };
      const onError = () => reject(new Error(`Unable to load page module: ${scriptInfo.name}`));

      script.addEventListener("load", onLoad, { once: true });
      script.addEventListener("error", onError, { once: true });
      if (!existing) {
        script.src = scriptInfo.url;
        script.dataset.unstuckPageModule = "loading";
        document.head.append(script);
      }
    });
    pageModuleLoads.set(scriptInfo.url, loadPromise);
    return loadPromise;
  }

  function requestJournalNavigation(proceed, cancel) {
    const guard = window.UnstuckJournal?.requestNavigation;
    if (typeof guard === "function") {
      guard(proceed, cancel);
    } else {
      proceed();
    }
  }

  async function renderPage(url, mode, targetState, sequence, signal, pageTransition) {
    const previousScrollY = window.scrollY;
    const response = await fetch(url.href, {
      headers: { "X-Requested-With": "XMLHttpRequest" },
      credentials: "same-origin",
      signal,
    });
    if (!response.ok) {
      throw new Error(`Page request failed with status ${response.status}.`);
    }

    const parsedDocument = new DOMParser().parseFromString(await response.text(), "text/html");
    const incomingPage = parsedDocument.querySelector("#page-content");
    if (!incomingPage) {
      throw new Error("The requested page did not contain the Unstuck page content.");
    }

    const pageName = incomingPage.dataset.page;
    const assets = findPageAssets(parsedDocument);
    if (sequence !== navigationSequence) {
      return;
    }
    await ensureStylesheets(assets.stylesheets, pageName);
    if (sequence !== navigationSequence) {
      return;
    }
    if (pageTransition) {
      await pageTransition.covered;
      if (sequence !== navigationSequence) {
        return;
      }
    }
    removeUnusedStylesheets(assets.stylesheets);

    if (mode === "push") {
      const currentState = history.state && typeof history.state === "object" ? history.state : {};
      history.replaceState(
        { ...currentState, unstuckNavigation: true, index: activeHistoryIndex, scrollY: previousScrollY },
        "",
        location.href,
      );
      const nextIndex = activeHistoryIndex + 1;
      history.pushState(
        { unstuckNavigation: true, index: nextIndex, scrollY: 0 },
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
      activeHistoryIndex = nextIndex;
    } else {
      activeHistoryIndex = targetState.index;
    }

    incomingPage.querySelectorAll("script").forEach((script) => script.remove());
    const nextPage = document.importNode(incomingPage, true);
    pageTransition?.beginEntry(nextPage);
    const currentPage = document.querySelector("#page-content");
    currentPage.replaceWith(nextPage);
    document.title = parsedDocument.title || document.title;
    unstuck.initializePage();
    updateNavigationState(url);

    await Promise.all(assets.scripts.map(ensurePageScript));
    if (sequence !== navigationSequence) {
      return;
    }

    if (mode === "pop" && Number.isFinite(targetState.scrollY)) {
      window.scrollTo(0, targetState.scrollY);
    } else if (url.hash) {
      document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    } else {
      window.scrollTo(0, 0);
    }
    document.getElementById("page-content")?.focus({ preventScroll: true });
    await pageTransition?.reveal();
  }

  function updateNavigationState(url) {
    document.querySelectorAll(".site-navigation a, .brand").forEach((link) => {
      const linkUrl = new URL(link.href, window.location.href);
      if (linkUrl.pathname === url.pathname) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function navigate(url, mode, targetState, origin) {
    if (activeNavigationController) {
      activeNavigationController.abort();
    }
    const sequence = ++navigationSequence;
    const controller = new AbortController();
    activeNavigationController = controller;
    const pageTransition = startPageTransition(url, origin, controller.signal);
    renderPage(url, mode, targetState, sequence, controller.signal, pageTransition).catch((error) => {
      if (sequence !== navigationSequence) {
        return;
      }
      pageTransition?.cancel();
      activeNavigationController = null;
      console.error("Unstuck navigation failed; loading the requested URL normally.", error);
      window.location.assign(url.href);
    });
  }

  function isInternalNavigationLink(link, event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.target ||
      link.hasAttribute("download")
    ) {
      return false;
    }

    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || !["http:", "https:"].includes(url.protocol)) {
      return false;
    }
    if (
      url.pathname === window.location.pathname &&
      url.search === window.location.search &&
      url.hash
    ) {
      return false;
    }
    if (url.href === window.location.href) {
      return false;
    }
    return url.pathname.startsWith("/") && !url.pathname.startsWith("/static/");
  }

  function initializeNavigation() {
    currentPageStylesheets().forEach((link) => {
      link.dataset.unstuckPageStylesheet = "";
    });
    const existingState = history.state && typeof history.state === "object" ? history.state : {};
    activeHistoryIndex = existingState.unstuckNavigation && Number.isInteger(existingState.index)
      ? existingState.index
      : 0;
    history.replaceState(
      {
        ...existingState,
        unstuckNavigation: true,
        index: activeHistoryIndex,
        scrollY: window.scrollY,
      },
      "",
      location.href,
    );
    updateNavigationState(new URL(location.href));

    document.addEventListener("click", (event) => {
      const link = event.target.closest("a[href]");
      if (
        !link ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        link.target ||
        link.hasAttribute("download")
      ) {
        return;
      }
      const url = new URL(link.href, window.location.href);
      if (
        url.origin === window.location.origin &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        if (url.hash && url.hash !== window.location.hash) {
          return;
        }
        event.preventDefault();
        return;
      }
      if (!isInternalNavigationLink(link, event)) {
        return;
      }
      event.preventDefault();
      const origin = event.detail === 0
        ? null
        : { x: event.clientX, y: event.clientY };
      requestJournalNavigation(() => navigate(url, "push", undefined, origin), () => {});
    });

    window.addEventListener("popstate", (event) => {
      const targetState = event.state;
      if (
        restoringHistoryIndex !== null &&
        targetState?.unstuckNavigation &&
        targetState.index === restoringHistoryIndex
      ) {
        activeHistoryIndex = targetState.index;
        restoringHistoryIndex = null;
        return;
      }

      const url = new URL(window.location.href);
      if (!targetState?.unstuckNavigation || !Number.isInteger(targetState.index)) {
        requestJournalNavigation(
          () => window.location.assign(url.href),
          () => window.history.forward(),
        );
        return;
      }

      const restoreCurrentEntry = () => {
        const difference = activeHistoryIndex - targetState.index;
        if (difference) {
          restoringHistoryIndex = activeHistoryIndex;
          history.go(difference);
        }
      };
      requestJournalNavigation(
        () => navigate(url, "pop", targetState),
        restoreCurrentEntry,
      );
    });
  }

  function initializeMenu() {
    const header = document.querySelector(".site-header");
    const toggle = document.getElementById("site-menu-toggle");
    const navigation = document.getElementById("site-navigation");
    if (!header || !toggle || !navigation || header.dataset.menuBound === "true") {
      return;
    }

    header.dataset.menuBound = "true";
    const setOpen = (open, returnFocus = false) => {
      toggle.setAttribute("aria-expanded", String(open));
      navigation.hidden = !open;
      if (!open && returnFocus) {
        toggle.focus();
      }
    };

    toggle.addEventListener("click", () => {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    navigation.addEventListener("click", (event) => {
      if (event.target.closest("a[href]")) {
        setOpen(false, true);
      }
    });
    document.addEventListener("click", (event) => {
      if (toggle.getAttribute("aria-expanded") === "true" && !header.contains(event.target)) {
        setOpen(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        event.preventDefault();
        setOpen(false, true);
      }
    });
  }

  function start() {
    initializeMenu();
    initializeNavigation();
    initializePage();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
