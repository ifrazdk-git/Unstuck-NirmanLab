(() => {
  const puzzles = {
    easy: [
      { puzzle: "173600840500480007040172090000060001908031204261048700700016300009327400320800006", solution: "173659842592483617846172593437265981958731264261948735784516329619327458325894176" },
      { puzzle: "002300409460580207090400060020005030384600000051703928000054176005136890000008345", solution: "572361489463589217198427563927815634384692751651743928839254176745136892216978345" },
      { puzzle: "027058014003709800486020900095170008000000700370400620109580043002904006030216089", solution: "927658314513749862486321957695172438241863795378495621169587243852934176734216589" },
    ],
    medium: [
      { puzzle: "400003005020100040005200010007000162009680574040510000900000030000800701512706490", solution: "481973625723165849695248317857394162139682574246517983978451236364829751512736498" },
      { puzzle: "006002009002051070401960500000080710090000068008000004213008645060100827704000000", solution: "856472139932851476471963582645289713197345268328617954213798645569134827784526391" },
      { puzzle: "001430008000008000030200600006802090010796380290053700005087400003060100407300800", solution: "651439278742618935839275614376842591514796382298153746125987463983564127467321859" },
    ],
    hard: [
      { puzzle: "609308405010490000003200009000030000000009000400005708360020000900001070050970600", solution: "679318425215496387843257169586732914731849256492165738367524891924681573158973642" },
      { puzzle: "109000006080070100600000800200105600000008090000096305001003027760000003503900000", solution: "139482756485679132672351849297135684356748291814296375941863527768524913523917468" },
      { puzzle: "000700003000001900021000807000000050030506200957000030000004300095023000002807160", solution: "489762513573481926621935847216379458834516279957248631768154392195623784342897165" },
    ],
  };
  const difficultyNames = { easy: "Easy", medium: "Medium", hard: "Hard" };
  let activeCleanup = null;

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function transformedPuzzle(base) {
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const digitMap = new Map(digits.map((digit, index) => [index + 1, digit]));
    let rows = Array.from({ length: 3 }, (_, band) => {
      const innerRows = shuffle([0, 1, 2]);
      return innerRows.map((row) => band * 3 + row);
    }).flat();
    rows = shuffle([0, 1, 2]).flatMap((band) => rows.slice(band * 3, band * 3 + 3));
    let columns = Array.from({ length: 3 }, (_, stack) => {
      const innerColumns = shuffle([0, 1, 2]);
      return innerColumns.map((column) => stack * 3 + column);
    }).flat();
    columns = shuffle([0, 1, 2]).flatMap((stack) => columns.slice(stack * 3, stack * 3 + 3));
    const transpose = Math.random() < 0.5;

    const transform = (flat) => {
      let grid = rows.map((row) =>
        columns.map((column) => {
          const value = Number(flat[row * 9 + column]);
          return value ? digitMap.get(value) : 0;
        }),
      );
      if (transpose) {
        grid = grid[0].map((_, column) => grid.map((row) => row[column]));
      }
      return grid.flat();
    };

    return {
      puzzle: transform(base.puzzle),
      solution: transform(base.solution),
    };
  }

  function initializeSudoku(root) {
    if (typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }

    const dialogApi = window.UnstuckGameDialogs;
    const board = root.querySelector("[data-sudoku-board]");
    const numberToolbar = root.querySelector("[data-sudoku-numbers]");
    const difficultySelect = root.querySelector("[data-sudoku-difficulty]");
    const mistakesLabel = root.querySelector("[data-sudoku-mistakes]");
    const status = root.querySelector("[data-sudoku-status]");
    const hintButton = root.querySelector("[data-sudoku-hint]");
    const eraseButton = root.querySelector("[data-sudoku-erase]");
    const undoButton = root.querySelector("[data-sudoku-undo]");
    const newGameButton = root.querySelector("[data-sudoku-new]");
    const infoDialog = root.querySelector("#sudoku-info");
    const completeDialog = root.querySelector("#sudoku-complete");
    const playAgainButton = root.querySelector("[data-sudoku-play-again]");

    if (
      !dialogApi || !board || !numberToolbar || !difficultySelect || !mistakesLabel ||
      !status || !hintButton || !eraseButton || !undoButton || !newGameButton ||
      !infoDialog || !completeDialog || !playAgainButton
    ) {
      return undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const infoController = dialogApi.createDialogController(
      infoDialog,
      root.querySelector('[data-dialog-trigger="sudoku-info"]'),
      Array.from(infoDialog.querySelectorAll("[data-dialog-close]")),
    );
    const completeController = dialogApi.createDialogController(
      completeDialog,
      null,
      [],
    );

    let puzzle = [];
    let solution = [];
    let values = [];
    let hinted = [];
    let selectedIndex = 0;
    let mistakeCount = 0;
    let hintsUsed = 0;
    let completed = false;
    let previousPuzzle = "";
    const history = [];

    for (let index = 0; index < 81; index += 1) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "sudoku-cell";
      cell.dataset.cellIndex = String(index);
      cell.setAttribute("role", "gridcell");
      cell.tabIndex = index === 0 ? 0 : -1;
      board.append(cell);
    }
    for (let number = 1; number <= 9; number += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "sudoku-number-button";
      button.dataset.number = String(number);
      button.textContent = String(number);
      button.setAttribute("aria-label", `Enter ${number}`);
      numberToolbar.append(button);
    }

    function currentCellButton(index = selectedIndex) {
      return board.children[index] || null;
    }

    function updateCellDisplay(index) {
      const cell = board.children[index];
      const row = Math.floor(index / 9);
      const column = index % 9;
      const value = values[index];
      const selectedValue = values[selectedIndex];
      const selectedRow = Math.floor(selectedIndex / 9);
      const selectedColumn = selectedIndex % 9;
      const inPeerRegion =
        Math.floor(row / 3) === Math.floor(selectedRow / 3) &&
        Math.floor(column / 3) === Math.floor(selectedColumn / 3);

      cell.textContent = value ? String(value) : "";
      cell.classList.toggle("is-given", Boolean(puzzle[index]));
      cell.classList.toggle("is-incorrect", Boolean(value && !puzzle[index] && value !== solution[index]));
      cell.classList.toggle("is-hinted", Boolean(hinted[index] && !puzzle[index]));
      cell.classList.toggle("is-selected", index === selectedIndex);
      cell.classList.toggle(
        "is-peer",
        index !== selectedIndex &&
          (row === selectedRow || column === selectedColumn || inPeerRegion),
      );
      cell.classList.toggle(
        "is-same-number",
        index !== selectedIndex && selectedValue > 0 && value === selectedValue,
      );
      cell.disabled = completed;
      cell.tabIndex = index === selectedIndex ? 0 : -1;

      const kind = puzzle[index] ? "fixed" : hinted[index] ? "hinted" : "editable";
      cell.setAttribute(
        "aria-label",
        `Row ${row + 1}, column ${column + 1}, ${value || "empty"}, ${kind}`,
      );
    }

    function renderBoard() {
      for (let index = 0; index < 81; index += 1) {
        updateCellDisplay(index);
      }
      mistakesLabel.textContent = String(mistakeCount);
      undoButton.disabled = completed || history.length === 0;
      hintButton.disabled = completed;
      eraseButton.disabled = completed || Boolean(puzzle[selectedIndex]) || !values[selectedIndex];
      newGameButton.disabled = false;
      numberToolbar.querySelectorAll("button").forEach((button) => {
        button.disabled = completed || Boolean(puzzle[selectedIndex]);
      });
    }

    function setSelection(index, focus = false) {
      selectedIndex = Math.max(0, Math.min(80, index));
      renderBoard();
      if (focus) {
        currentCellButton()?.focus();
      }
    }

    function hasProgress() {
      return completed || mistakeCount > 0 || hintsUsed > 0 ||
        values.some((value, index) => !puzzle[index] && value !== 0);
    }

    function checkCompletion() {
      if (completed || !values.every((value, index) => value === solution[index])) {
        return;
      }
      completed = true;
      status.textContent = "Puzzle complete.";
      root.querySelector("[data-complete-difficulty]").textContent =
        difficultyNames[difficultySelect.value];
      root.querySelector("[data-complete-mistakes]").textContent = String(mistakeCount);
      root.querySelector("[data-complete-hints]").textContent = String(hintsUsed);
      renderBoard();
      completeController.open(newGameButton);
    }

    function recordAction(index, newValue, isHint = false) {
      if (completed || puzzle[index] || values[index] === newValue) {
        return false;
      }
      history.push({
        index,
        value: values[index],
        hinted: hinted[index],
        mistakes: mistakeCount,
        hints: hintsUsed,
      });
      values[index] = newValue;
      hinted[index] = isHint;
      if (isHint) {
        hintsUsed += 1;
      } else if (newValue && newValue !== solution[index]) {
        mistakeCount += 1;
      }
      status.textContent = "";
      renderBoard();
      checkCompletion();
      return true;
    }

    function enterNumber(value, focusCell = false) {
      if (completed || puzzle[selectedIndex]) {
        return;
      }
      const changed = recordAction(selectedIndex, value);
      if (changed && focusCell) {
        currentCellButton()?.focus();
      }
    }

    function eraseSelected() {
      if (completed || puzzle[selectedIndex] || !values[selectedIndex]) {
        return;
      }
      recordAction(selectedIndex, 0);
      currentCellButton()?.focus();
    }

    function revealHint() {
      if (completed) {
        return;
      }
      let target = selectedIndex;
      const isUnresolved = (index) =>
        !puzzle[index] && values[index] !== solution[index];
      if (!isUnresolved(target)) {
        target = values.findIndex((_, index) => isUnresolved(index));
      }
      if (target < 0) {
        status.textContent = "There are no cells left to hint.";
        return;
      }
      selectedIndex = target;
      recordAction(target, solution[target], true);
      if (!completed) {
        status.textContent = `Hint revealed for row ${Math.floor(target / 9) + 1}, column ${target % 9 + 1}.`;
      }
      currentCellButton()?.focus();
    }

    function undoMove() {
      if (completed || history.length === 0) {
        return;
      }
      const move = history.pop();
      values[move.index] = move.value;
      hinted[move.index] = move.hinted;
      mistakeCount = move.mistakes;
      hintsUsed = move.hints;
      selectedIndex = move.index;
      status.textContent = "Last move undone.";
      renderBoard();
      currentCellButton()?.focus();
    }

    function getPuzzle(difficulty) {
      let candidate;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const base = puzzles[difficulty][Math.floor(Math.random() * puzzles[difficulty].length)];
        candidate = transformedPuzzle(base);
        const signature = candidate.puzzle.join("");
        if (signature !== previousPuzzle) {
          previousPuzzle = signature;
          return candidate;
        }
      }
      const alternate = puzzles[difficulty].find((item) => item.puzzle !== previousPuzzle);
      candidate = transformedPuzzle(alternate || puzzles[difficulty][0]);
      if (candidate.puzzle.join("") === previousPuzzle) {
        const presentDigits = Array.from(new Set(candidate.puzzle.filter(Boolean)));
        const [first, second] = presentDigits;
        const swap = (values) => values.map((value) =>
          value === first ? second : value === second ? first : value,
        );
        candidate = {
          puzzle: swap(candidate.puzzle),
          solution: swap(candidate.solution),
        };
      }
      previousPuzzle = candidate.puzzle.join("");
      return candidate;
    }

    function startNewGame(difficulty = difficultySelect.value) {
      const selectedPuzzle = getPuzzle(difficulty);
      puzzle = selectedPuzzle.puzzle;
      solution = selectedPuzzle.solution;
      values = puzzle.slice();
      hinted = Array(81).fill(false);
      selectedIndex = values.findIndex((value, index) => !value && !puzzle[index]);
      if (selectedIndex < 0) {
        selectedIndex = 0;
      }
      mistakeCount = 0;
      hintsUsed = 0;
      completed = false;
      history.length = 0;
      status.textContent = "";
      difficultySelect.value = difficulty;
      renderBoard();
    }

    board.addEventListener("click", (event) => {
      const cell = event.target.closest("[data-cell-index]");
      if (cell && board.contains(cell)) {
        setSelection(Number(cell.dataset.cellIndex));
      }
    }, { signal });

    board.addEventListener("keydown", (event) => {
      const key = event.key;
      if (/^[1-9]$/.test(key)) {
        event.preventDefault();
        enterNumber(Number(key));
        return;
      }
      if (key === "Backspace" || key === "Delete") {
        event.preventDefault();
        eraseSelected();
        return;
      }
      const row = Math.floor(selectedIndex / 9);
      const column = selectedIndex % 9;
      const moves = {
        ArrowUp: row > 0 ? selectedIndex - 9 : selectedIndex,
        ArrowDown: row < 8 ? selectedIndex + 9 : selectedIndex,
        ArrowLeft: column > 0 ? selectedIndex - 1 : selectedIndex,
        ArrowRight: column < 8 ? selectedIndex + 1 : selectedIndex,
      };
      if (Object.hasOwn(moves, key)) {
        event.preventDefault();
        setSelection(moves[key], true);
      }
    }, { signal });

    numberToolbar.addEventListener("click", (event) => {
      const button = event.target.closest("[data-number]");
      if (button && numberToolbar.contains(button)) {
        enterNumber(Number(button.dataset.number), true);
      }
    }, { signal });

    hintButton.addEventListener("click", revealHint, { signal });
    eraseButton.addEventListener("click", eraseSelected, { signal });
    undoButton.addEventListener("click", undoMove, { signal });
    newGameButton.addEventListener("click", () => {
      if (hasProgress() && !window.confirm("Start a new Sudoku puzzle? Your current progress will be lost.")) {
        return;
      }
      startNewGame();
    }, { signal });

    difficultySelect.addEventListener("change", () => {
      const nextDifficulty = difficultySelect.value;
      const currentDifficulty = difficultySelect.dataset.current || "easy";
      if (hasProgress() && !window.confirm("Change difficulty and discard your current puzzle progress?")) {
        difficultySelect.value = currentDifficulty;
        return;
      }
      difficultySelect.dataset.current = nextDifficulty;
      startNewGame(nextDifficulty);
    }, { signal });

    playAgainButton.addEventListener("click", () => {
      completeController.close();
      startNewGame();
    }, { signal });

    difficultySelect.dataset.current = "easy";
    startNewGame("easy");

    const cleanup = () => {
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

  window.Unstuck.registerPageInitializer("sudoku", initializeSudoku);
  window.Unstuck.initializePage();
})();
