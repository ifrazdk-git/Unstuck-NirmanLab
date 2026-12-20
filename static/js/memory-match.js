(() => {
  const difficultySettings = {
    easy: { pairs: 6, columns: 4, icons: ["cat", "headphones", "pen", "notepad", "clock", "coffee"] },
    medium: { pairs: 8, columns: 4, icons: ["cat", "headphones", "pen", "notepad", "clock", "coffee", "plant", "bulb"] },
    hard: { pairs: 10, columns: 5, icons: ["cat", "headphones", "pen", "notepad", "clock", "coffee", "plant", "bulb", "croissant", "books"] },
  };
  let activeCleanup = null;

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function makeBackMotif() {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    svg.setAttribute("viewBox", "0 0 48 48");
    svg.setAttribute("aria-hidden", "true");
    const center = document.createElementNS(namespace, "circle");
    center.setAttribute("cx", "24");
    center.setAttribute("cy", "24");
    center.setAttribute("r", "15");
    center.setAttribute("fill", "none");
    center.setAttribute("stroke", "currentColor");
    center.setAttribute("stroke-width", "1.5");
    const leaves = document.createElementNS(namespace, "path");
    leaves.setAttribute(
      "d",
      "M24 33V17m0 9c-7 0-10-4-10-10 6 0 10 3 10 10Zm0-4c0-6 4-10 10-10 0 6-3 10-10 10Z",
    );
    leaves.setAttribute("fill", "none");
    leaves.setAttribute("stroke", "currentColor");
    leaves.setAttribute("stroke-width", "1.6");
    leaves.setAttribute("stroke-linecap", "round");
    leaves.setAttribute("stroke-linejoin", "round");
    svg.append(center, leaves);
    return svg;
  }

  function initializeMemoryMatch(root) {
    if (typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }

    const dialogApi = window.UnstuckGameDialogs;
    const board = root.querySelector("[data-memory-board]");
    const difficultySelect = root.querySelector("[data-memory-difficulty]");
    const movesLabel = root.querySelector("[data-memory-moves]");
    const pairsLabel = root.querySelector("[data-memory-pairs]");
    const status = root.querySelector("[data-memory-status]");
    const restartButton = root.querySelector("[data-memory-restart]");
    const newGameButton = root.querySelector("[data-memory-new]");
    const infoDialog = root.querySelector("#memory-info");
    const completeDialog = root.querySelector("#memory-complete");
    const playAgainButton = root.querySelector("[data-memory-play-again]");

    if (
      !dialogApi || !board || !difficultySelect || !movesLabel || !pairsLabel ||
      !status || !restartButton || !newGameButton || !infoDialog ||
      !completeDialog || !playAgainButton
    ) {
      return undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const infoController = dialogApi.createDialogController(
      infoDialog,
      root.querySelector('[data-dialog-trigger="memory-info"]'),
      Array.from(infoDialog.querySelectorAll("[data-dialog-close]")),
    );
    const completeController = dialogApi.createDialogController(completeDialog);
    const illustrationTemplates = new Map(
      Array.from(root.querySelectorAll("template[data-illustration]"))
        .map((template) => [template.dataset.illustration, template]),
    );

    let difficulty = difficultySelect.value;
    let arrangement = [];
    let revealed = [];
    let matched = new Set();
    let moves = 0;
    let matchCount = 0;
    let mismatchTimeout = null;
    let boardGeneration = 0;
    let complete = false;

    function updateCounters() {
      movesLabel.textContent = String(moves);
      pairsLabel.textContent = `${matchCount} / ${difficultySettings[difficulty].pairs}`;
    }

    function updateCard(button, faceUp, isMatched) {
      button.classList.toggle("is-revealed", faceUp);
      button.classList.toggle("is-matched", isMatched);
      button.setAttribute("aria-pressed", String(faceUp || isMatched));
      button.setAttribute(
        "aria-label",
        isMatched
          ? `Matched ${button.dataset.illustrationName}`
          : faceUp
            ? `Revealed ${button.dataset.illustrationName}`
            : `Card ${Number(button.dataset.cardIndex) + 1}, face down`,
      );
    }

    function createCard(iconName, index) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "memory-card";
      button.dataset.cardIndex = String(index);
      button.dataset.illustrationName = iconName.replace(/-/g, " ");
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", `Card ${index + 1}, face down`);

      const inner = document.createElement("span");
      inner.className = "memory-card-inner";
      const back = document.createElement("span");
      back.className = "memory-card-face memory-card-back";
      back.append(makeBackMotif());
      const front = document.createElement("span");
      front.className = "memory-card-face memory-card-front";
      front.setAttribute("aria-hidden", "true");
      const template = illustrationTemplates.get(iconName);
      if (template?.content.firstElementChild) {
        front.append(template.content.firstElementChild.cloneNode(true));
      }
      inner.append(back, front);
      button.append(inner);
      return button;
    }

    function clearMismatchTimeout() {
      if (mismatchTimeout !== null) {
        window.clearTimeout(mismatchTimeout);
        mismatchTimeout = null;
      }
    }

    function renderBoard() {
      board.replaceChildren(...arrangement.map(createCard));
      board.classList.remove("memory-easy", "memory-medium", "memory-hard");
      board.classList.add(`memory-${difficulty}`);
      board.setAttribute(
        "aria-label",
        `${difficultySettings[difficulty].columns} columns, ${arrangement.length / difficultySettings[difficulty].columns} rows, Memory Match cards`,
      );
    }

    function resetBoard(nextArrangement = arrangement) {
      clearMismatchTimeout();
      boardGeneration += 1;
      arrangement = nextArrangement.slice();
      revealed = [];
      matched = new Set();
      moves = 0;
      matchCount = 0;
      complete = false;
      status.textContent = "";
      updateCounters();
      renderBoard();
    }

    function shuffledArrangement() {
      const icons = difficultySettings[difficulty].icons;
      const next = shuffle(icons.flatMap((icon) => [icon, icon]));
      if (next.join("|") === arrangement.join("|") && next.length > 1) {
        next.push(next.shift());
      }
      return next;
    }

    function finishGame(opener) {
      if (complete || matchCount !== difficultySettings[difficulty].pairs) {
        return;
      }
      complete = true;
      status.textContent = "Every pair matched.";
      root.querySelector("[data-memory-complete-difficulty]").textContent =
        difficulty[0].toUpperCase() + difficulty.slice(1);
      root.querySelector("[data-memory-complete-moves]").textContent = String(moves);
      root.querySelector("[data-memory-complete-pairs]").textContent =
        `${matchCount} / ${difficultySettings[difficulty].pairs}`;
      completeController.open(opener);
    }

    function selectCard(index) {
      if (complete || mismatchTimeout !== null || matched.has(index) || revealed.includes(index)) {
        return;
      }

      const button = board.children[index];
      if (!button) {
        return;
      }
      updateCard(button, true, false);
      revealed.push(index);

      if (revealed.length < 2) {
        return;
      }

      moves += 1;
      updateCounters();
      const [firstIndex, secondIndex] = revealed;
      const firstCard = board.children[firstIndex];
      const secondCard = board.children[secondIndex];

      if (arrangement[firstIndex] === arrangement[secondIndex]) {
        matched.add(firstIndex);
        matched.add(secondIndex);
        updateCard(firstCard, true, true);
        updateCard(secondCard, true, true);
        matchCount += 1;
        revealed = [];
        updateCounters();
        status.textContent = "A matching pair.";
        finishGame(secondCard);
        return;
      }

      const generation = boardGeneration;
      status.textContent = "Those cards do not match. Take a moment to remember them.";
      mismatchTimeout = window.setTimeout(() => {
        mismatchTimeout = null;
        if (generation !== boardGeneration || !root.isConnected) {
          return;
        }
        updateCard(firstCard, false, false);
        updateCard(secondCard, false, false);
        revealed = [];
        status.textContent = "";
      }, 850);
    }

    board.addEventListener("click", (event) => {
      const card = event.target.closest("[data-card-index]");
      if (card && board.contains(card)) {
        selectCard(Number(card.dataset.cardIndex));
      }
    }, { signal });

    difficultySelect.addEventListener("change", () => {
      difficulty = difficultySelect.value;
      completeController.close();
      resetBoard(shuffledArrangement());
    }, { signal });

    restartButton.addEventListener("click", () => {
      completeController.close();
      resetBoard(arrangement);
    }, { signal });

    newGameButton.addEventListener("click", () => {
      completeController.close();
      resetBoard(shuffledArrangement());
    }, { signal });

    playAgainButton.addEventListener("click", () => {
      completeController.close();
      resetBoard(shuffledArrangement());
    }, { signal });

    difficultySelect.value = difficulty;
    resetBoard(shuffledArrangement());

    const cleanup = () => {
      clearMismatchTimeout();
      boardGeneration += 1;
      infoController.cleanup();
      completeController.cleanup();
      controller.abort();
      if (activeCleanup === cleanup) {
        activeCleanup = null;
      }
    };
    activeCleanup = cleanup;
    return cleanup;
  }

  window.Unstuck.registerPageInitializer("memory-match", initializeMemoryMatch);
  window.Unstuck.initializePage();
})();
