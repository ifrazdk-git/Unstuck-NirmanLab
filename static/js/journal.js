(() => {
  const storageKey = "unstuck_journal_entries_v1";
  let activeCleanup = null;

  function initializeJournal(root) {
    if (typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const newEntryButtons = Array.from(root.querySelectorAll("[data-new-entry], [data-empty-new]"));
    const searchInput = root.querySelector("[data-journal-search]");
    const clearSearchButton = root.querySelector("[data-clear-search]");
    const clearResultsButton = root.querySelector("[data-clear-results]");
    const entryCount = root.querySelector("[data-entry-count]");
    const storageWarning = root.querySelector("[data-storage-warning]");
    const emptyState = root.querySelector("[data-empty-state]");
    const noResults = root.querySelector("[data-no-results]");
    const entryGrid = root.querySelector("[data-entry-grid]");
    const toast = root.querySelector("[data-journal-toast]");
    const editorDialog = root.querySelector("[data-editor-dialog]");
    const editorHeading = root.querySelector("[data-editor-heading]");
    const editorDate = root.querySelector("[data-editor-date]");
    const editorTitle = root.querySelector("[data-editor-title]");
    const editorContent = root.querySelector("[data-editor-content]");
    const wordCount = root.querySelector("[data-word-count]");
    const editorError = root.querySelector("[data-editor-error]");
    const editorSaveButton = root.querySelector("[data-editor-save]");
    const editorCloseButton = root.querySelector("[data-editor-close]");
    const editorCancelButton = root.querySelector("[data-editor-cancel]");
    const readingDialog = root.querySelector("[data-reading-dialog]");
    const readingTitle = root.querySelector("[data-reading-title]");
    const readingDate = root.querySelector("[data-reading-date]");
    const readingEdited = root.querySelector("[data-reading-edited]");
    const readingContent = root.querySelector("[data-reading-content]");
    const readingEditButton = root.querySelector("[data-reading-edit]");
    const readingDeleteButton = root.querySelector("[data-reading-delete]");
    const readingCloseButtons = Array.from(root.querySelectorAll("[data-reading-close]"));
    const deleteDialog = root.querySelector("[data-delete-dialog]");
    const deleteError = root.querySelector("[data-delete-error]");
    const deleteCancelButton = root.querySelector("[data-delete-cancel]");
    const deleteConfirmButton = root.querySelector("[data-delete-confirm]");
    const discardDialog = root.querySelector("[data-discard-dialog]");
    const discardCancelButton = root.querySelector("[data-discard-cancel]");
    const discardConfirmButton = root.querySelector("[data-discard-confirm]");

    if (
      !newEntryButtons.length ||
      !searchInput ||
      !clearSearchButton ||
      !clearResultsButton ||
      !entryCount ||
      !storageWarning ||
      !emptyState ||
      !noResults ||
      !entryGrid ||
      !toast ||
      !editorDialog ||
      !editorHeading ||
      !editorDate ||
      !editorTitle ||
      !editorContent ||
      !wordCount ||
      !editorError ||
      !editorSaveButton ||
      !editorCloseButton ||
      !editorCancelButton ||
      !readingDialog ||
      !readingTitle ||
      !readingDate ||
      !readingEdited ||
      !readingContent ||
      !readingEditButton ||
      !readingDeleteButton ||
      !readingCloseButtons.length ||
      !deleteDialog ||
      !deleteError ||
      !deleteCancelButton ||
      !deleteConfirmButton ||
      !discardDialog ||
      !discardCancelButton ||
      !discardConfirmButton
    ) {
      return undefined;
    }

    let entries = [];
    let storageWritable = true;
    let storageProblem = "";
    let editorEntryId = null;
    let editorCreatedAt = "";
    let editorOriginal = { title: "", content: "" };
    let readingEntryId = null;
    let pendingDeleteId = null;
    let deleteFromReading = false;
    let pendingNavigation = null;
    let toastTimer = null;
    const closeTimers = new Map();
    const closeCallbacks = new Map();
    const dialogs = [editorDialog, readingDialog, deleteDialog, discardDialog];

    function formatDateTime(timestamp) {
      return new Date(timestamp).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    }

    function isValidEntry(entry) {
      return Boolean(
        entry &&
        typeof entry === "object" &&
        typeof entry.id === "string" &&
        entry.id.length > 0 &&
        typeof entry.title === "string" &&
        typeof entry.content === "string" &&
        typeof entry.createdAt === "string" &&
        Number.isFinite(Date.parse(entry.createdAt)) &&
        typeof entry.updatedAt === "string" &&
        Number.isFinite(Date.parse(entry.updatedAt)),
      );
    }

    function loadEntries() {
      let rawValue;
      try {
        rawValue = window.localStorage.getItem(storageKey);
      } catch (error) {
        storageWritable = false;
        storageProblem = "Journal storage is unavailable in this browser. Your writing has not been changed.";
        return [];
      }

      if (rawValue === null) {
        return [];
      }

      try {
        const savedEntries = JSON.parse(rawValue);
        const ids = new Set();
        const valid = Array.isArray(savedEntries) && savedEntries.every((entry) => {
          if (!isValidEntry(entry) || ids.has(entry.id)) {
            return false;
          }
          ids.add(entry.id);
          return true;
        });

        if (valid) {
          return savedEntries;
        }
      } catch (error) {
        // Keep malformed data intact so it can never be silently overwritten.
      }

      storageWritable = false;
      storageProblem = "Saved journal data could not be read. It has not been changed, and saving is paused to protect it.";
      return [];
    }

    function showToast(message, kind = "success") {
      if (toastTimer !== null) {
        window.clearTimeout(toastTimer);
      }
      toast.textContent = message;
      toast.dataset.kind = kind;
      toast.setAttribute("role", kind === "error" ? "alert" : "status");
      toast.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
      toast.hidden = false;
      toastTimer = window.setTimeout(() => {
        toast.hidden = true;
        toast.textContent = "";
        toastTimer = null;
      }, kind === "error" ? 6000 : 3200);
    }

    function updateStorageWarning() {
      storageWarning.textContent = storageProblem;
      storageWarning.hidden = !storageProblem;
      editorSaveButton.disabled = !storageWritable;
      readingDeleteButton.disabled = !storageWritable;
    }

    function syncModalScrollLock() {
      const hasOpenDialog = dialogs.some((dialog) => dialog.open);
      document.body.classList.toggle("journal-modal-open", hasOpenDialog);
    }

    function openDialog(dialog) {
      const timer = closeTimers.get(dialog);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        closeTimers.delete(dialog);
        closeCallbacks.delete(dialog);
        dialog.classList.remove("is-closing");
      }
      if (!dialog.open) {
        dialog.showModal();
      }
      syncModalScrollLock();
    }

    function closeDialog(dialog, afterClose = null) {
      if (!dialog.open || closeTimers.has(dialog)) {
        return;
      }
      if (afterClose) {
        closeCallbacks.set(dialog, afterClose);
      }
      dialog.classList.add("is-closing");
      const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160;
      const timer = window.setTimeout(() => {
        closeTimers.delete(dialog);
        if (dialog.open) {
          dialog.close();
        }
      }, delay);
      closeTimers.set(dialog, timer);
    }

    function handleDialogClosed(dialog) {
      const timer = closeTimers.get(dialog);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        closeTimers.delete(dialog);
      }
      dialog.classList.remove("is-closing");
      syncModalScrollLock();

      const callback = closeCallbacks.get(dialog);
      closeCallbacks.delete(dialog);
      if (callback) {
        callback();
      }
      if (dialog === readingDialog) {
        readingEntryId = null;
      }
    }

    function createIcon(pathData) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 20 20");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "1.35");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.append(path);
      return svg;
    }

    function generateEntryId() {
      let id;
      do {
        id = window.crypto && typeof window.crypto.randomUUID === "function"
          ? window.crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      } while (entries.some((entry) => entry.id === id));
      return id;
    }

    function generateTitle(content) {
      const words = content.trim().replace(/\s+/gu, " ").split(" ");
      const title = words.slice(0, 7).join(" ");
      return words.length > 7 ? `${title}...` : title;
    }

    function sortedEntries(list) {
      return [...list].sort(
        (first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt),
      );
    }

    function openReading(entry) {
      readingEntryId = entry.id;
      readingTitle.textContent = entry.title;
      readingDate.textContent = `Written ${formatDateTime(entry.createdAt)}`;
      const edited = Date.parse(entry.updatedAt) > Date.parse(entry.createdAt);
      readingEdited.hidden = !edited;
      readingEdited.textContent = edited
        ? `Last edited ${formatDateTime(entry.updatedAt)}`
        : "";
      readingContent.textContent = entry.content;
      readingDeleteButton.disabled = !storageWritable;
      openDialog(readingDialog);
      const closeButton = readingDialog.querySelector("[data-reading-close]");
      if (closeButton) {
        closeButton.focus();
      }
    }

    function updateReading(entry) {
      if (!entry || !readingDialog.open || readingEntryId !== entry.id) {
        return;
      }
      readingTitle.textContent = entry.title;
      readingDate.textContent = `Written ${formatDateTime(entry.createdAt)}`;
      const edited = Date.parse(entry.updatedAt) > Date.parse(entry.createdAt);
      readingEdited.hidden = !edited;
      readingEdited.textContent = edited
        ? `Last edited ${formatDateTime(entry.updatedAt)}`
        : "";
      readingContent.textContent = entry.content;
    }

    function createEntryCard(entry) {
      const card = document.createElement("article");
      card.className = "journal-entry-card";

      const openButton = document.createElement("button");
      openButton.className = "journal-entry-open";
      openButton.type = "button";
      openButton.dataset.entryAction = "open";
      openButton.dataset.entryId = entry.id;
      openButton.setAttribute("aria-label", `Read journal entry: ${entry.title}`);

      const title = document.createElement("span");
      title.className = "journal-entry-title";
      title.textContent = entry.title;

      const date = document.createElement("time");
      date.className = "journal-entry-date";
      date.dateTime = entry.createdAt;
      date.textContent = formatDateTime(entry.createdAt);

      const preview = document.createElement("p");
      preview.className = "journal-entry-preview";
      preview.textContent = entry.content;
      openButton.append(title, date, preview);

      const actions = document.createElement("div");
      actions.className = "journal-entry-actions";

      const editButton = document.createElement("button");
      editButton.className = "journal-icon-button";
      editButton.type = "button";
      editButton.dataset.entryAction = "edit";
      editButton.dataset.entryId = entry.id;
      editButton.disabled = !storageWritable;
      editButton.setAttribute("aria-label", `Edit entry: ${entry.title}`);
      editButton.append(createIcon("m12.8 4.2 3 3M5 15l.7-3.2 8.5-8.5a1.4 1.4 0 0 1 2 2l-8.5 8.5L5 15Z"));

      const deleteButton = document.createElement("button");
      deleteButton.className = "journal-icon-button";
      deleteButton.type = "button";
      deleteButton.dataset.entryAction = "delete";
      deleteButton.dataset.entryId = entry.id;
      deleteButton.disabled = !storageWritable;
      deleteButton.setAttribute("aria-label", `Delete entry: ${entry.title}`);
      deleteButton.append(createIcon("M4.5 6h11m-9.5 0 .6 10h7.8L15 6M8 6V4h4v2m-3 3v4m2-4v4"));

      actions.append(editButton, deleteButton);
      card.append(openButton, actions);
      return card;
    }

    function renderEntries() {
      const query = searchInput.value.trim().toLowerCase();
      const ordered = sortedEntries(entries);
      const matching = query
        ? ordered.filter((entry) =>
          `${entry.title}\n${entry.content}`.toLowerCase().includes(query),
        )
        : ordered;
      const count = entries.length;
      const cardFragment = document.createDocumentFragment();
      matching.forEach((entry) => cardFragment.append(createEntryCard(entry)));

      entryCount.textContent = `${count} ${count === 1 ? "entry" : "entries"}`;
      clearSearchButton.hidden = !searchInput.value;
      emptyState.hidden = count > 0 || Boolean(query);
      noResults.hidden = !query || matching.length > 0;
      entryGrid.hidden = matching.length === 0;
      entryGrid.replaceChildren(cardFragment);
    }

    function commitEntries(nextEntries) {
      if (!storageWritable) {
        showToast(storageProblem || "Journal storage is unavailable. Your changes have not been saved.", "error");
        return false;
      }

      const ordered = sortedEntries(nextEntries);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(ordered));
      } catch (error) {
        showToast(
          "Unable to save this entry. Your writing is still here; check this browser's available storage and try again.",
          "error",
        );
        return false;
      }

      entries = ordered;
      renderEntries();
      return true;
    }

    function countWords(text) {
      const trimmed = text.trim();
      return trimmed ? trimmed.split(/\s+/u).length : 0;
    }

    function updateWordCount() {
      const count = countWords(editorContent.value);
      wordCount.textContent = `${count} ${count === 1 ? "word" : "words"}`;
    }

    function setEditorError(message) {
      editorError.textContent = message;
      editorError.hidden = !message;
    }

    function openEditor(entry = null) {
      editorEntryId = entry ? entry.id : null;
      editorCreatedAt = entry ? entry.createdAt : new Date().toISOString();
      editorOriginal = entry
        ? { title: entry.title, content: entry.content }
        : { title: "", content: "" };
      editorTitle.value = editorOriginal.title;
      editorContent.value = editorOriginal.content;
      editorHeading.textContent = entry ? "Edit Entry" : "New Entry";
      editorSaveButton.textContent = entry ? "Save Changes" : "Save Entry";
      editorDate.textContent = formatDateTime(editorCreatedAt);
      setEditorError("");
      updateWordCount();
      updateStorageWarning();
      if (!storageWritable) {
        setEditorError(storageProblem);
      }
      openDialog(editorDialog);
      editorTitle.focus();
    }

    function editorHasUnsavedChanges() {
      return editorTitle.value !== editorOriginal.title ||
        editorContent.value !== editorOriginal.content;
    }

    function requestEditorClose() {
      if (!editorDialog.open) {
        return;
      }
      if (editorHasUnsavedChanges()) {
        openDialog(discardDialog);
        return;
      }
      closeDialog(editorDialog);
    }

    function requestNavigation(proceed, cancel = () => {}) {
      if (typeof proceed !== "function") {
        throw new TypeError("A navigation callback is required.");
      }
      if (editorDialog.open && editorHasUnsavedChanges()) {
        pendingNavigation = { proceed, cancel };
        openDialog(discardDialog);
        return;
      }
      proceed();
    }

    function cancelPendingNavigation() {
      const navigation = pendingNavigation;
      pendingNavigation = null;
      if (navigation) {
        navigation.cancel();
      }
    }

    function confirmPendingNavigation() {
      const navigation = pendingNavigation;
      pendingNavigation = null;
      if (navigation) {
        navigation.proceed();
      }
    }

    function guardBrowserUnload(event) {
      if (editorDialog.open && editorHasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = "";
      }
    }

    function saveEditor() {
      if (!editorDialog.open) {
        return;
      }
      const content = editorContent.value;
      if (!content.trim()) {
        setEditorError("Write something before saving your entry.");
        editorContent.focus();
        return;
      }

      const title = editorTitle.value.trim() || generateTitle(content);
      const updatedAt = new Date().toISOString();
      let nextEntries;
      let successMessage;
      let savedEntry;

      if (editorEntryId) {
        const existing = entries.find((entry) => entry.id === editorEntryId);
        if (!existing) {
          setEditorError("This entry is no longer available. Close the editor and try again.");
          return;
        }
        savedEntry = {
          ...existing,
          title,
          content,
          updatedAt,
        };
        nextEntries = entries.map((entry) =>
          entry.id === editorEntryId ? savedEntry : entry,
        );
        successMessage = "Entry updated.";
      } else {
        savedEntry = {
          id: generateEntryId(),
          title,
          content,
          createdAt: editorCreatedAt,
          updatedAt: editorCreatedAt,
        };
        nextEntries = [...entries, savedEntry];
        successMessage = "Entry saved.";
      }

      if (!commitEntries(nextEntries)) {
        setEditorError(
          "Unable to save this entry. Your writing is still here; check this browser's available storage and try again.",
        );
        return;
      }

      setEditorError("");
      updateReading(savedEntry);
      closeDialog(editorDialog);
      showToast(successMessage);
    }

    function requestDelete(entryId, fromReading = false) {
      if (!storageWritable || !entries.some((entry) => entry.id === entryId)) {
        return;
      }
      pendingDeleteId = entryId;
      deleteFromReading = fromReading;
      deleteError.textContent = "";
      deleteError.hidden = true;
      openDialog(deleteDialog);
    }

    function confirmDelete() {
      if (!pendingDeleteId) {
        closeDialog(deleteDialog);
        return;
      }
      const entry = entries.find((item) => item.id === pendingDeleteId);
      const nextEntries = entries.filter((item) => item.id !== pendingDeleteId);
      if (!entry) {
        closeDialog(deleteDialog);
        return;
      }
      if (!commitEntries(nextEntries)) {
        deleteError.textContent =
          "Unable to delete this entry because browser storage could not be updated. Your entry is unchanged.";
        deleteError.hidden = false;
        return;
      }

      const shouldCloseReader = deleteFromReading && readingDialog.open;
      pendingDeleteId = null;
      deleteFromReading = false;
      closeDialog(deleteDialog, () => {
        if (shouldCloseReader) {
          closeDialog(readingDialog, () => {
            newEntryButtons[0].focus();
          });
        }
      });
      showToast("Entry deleted.");
    }

    function clearSearch() {
      searchInput.value = "";
      renderEntries();
      searchInput.focus();
    }

    function handleActionClick(event) {
      const actionButton = event.target.closest("[data-entry-action]");
      if (!actionButton || !root.contains(actionButton) || actionButton.disabled) {
        return;
      }
      const entry = entries.find((item) => item.id === actionButton.dataset.entryId);
      if (!entry) {
        return;
      }

      if (actionButton.dataset.entryAction === "open") {
        openReading(entry);
      } else if (actionButton.dataset.entryAction === "edit") {
        openEditor(entry);
      } else if (actionButton.dataset.entryAction === "delete") {
        requestDelete(entry.id);
      }
    }

    newEntryButtons.forEach((button) => {
      button.addEventListener("click", () => openEditor(), { signal });
    });
    searchInput.addEventListener("input", renderEntries, { signal });
    clearSearchButton.addEventListener("click", clearSearch, { signal });
    clearResultsButton.addEventListener("click", clearSearch, { signal });
    editorContent.addEventListener(
      "input",
      () => {
        updateWordCount();
        setEditorError("");
      },
      { signal },
    );
    editorTitle.addEventListener("input", () => setEditorError(""), { signal });
    editorSaveButton.addEventListener("click", saveEditor, { signal });
    editorCloseButton.addEventListener("click", requestEditorClose, { signal });
    editorCancelButton.addEventListener("click", requestEditorClose, { signal });
    readingCloseButtons.forEach((button) => {
      button.addEventListener("click", () => closeDialog(readingDialog), { signal });
    });
    readingEditButton.addEventListener(
      "click",
      () => {
        const entry = entries.find((item) => item.id === readingEntryId);
        if (entry) {
          openEditor(entry);
        }
      },
      { signal },
    );
    readingDeleteButton.addEventListener(
      "click",
      () => requestDelete(readingEntryId, true),
      { signal },
    );
    deleteCancelButton.addEventListener("click", () => closeDialog(deleteDialog), { signal });
    deleteConfirmButton.addEventListener("click", confirmDelete, { signal });
    discardCancelButton.addEventListener(
      "click",
      () => {
        cancelPendingNavigation();
        closeDialog(discardDialog);
      },
      { signal },
    );
    discardConfirmButton.addEventListener(
      "click",
      () => closeDialog(
        discardDialog,
        () => closeDialog(editorDialog, confirmPendingNavigation),
      ),
      { signal },
    );
    root.addEventListener("click", handleActionClick, { signal });
    root.addEventListener(
      "keydown",
      (event) => {
        if (
          editorDialog.open &&
          !discardDialog.open &&
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "s"
        ) {
          event.preventDefault();
          saveEditor();
        }
      },
      { signal },
    );

    editorDialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        requestEditorClose();
      },
      { signal },
    );
    readingDialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        closeDialog(readingDialog);
      },
      { signal },
    );
    deleteDialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        closeDialog(deleteDialog);
      },
      { signal },
    );
    discardDialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        cancelPendingNavigation();
        closeDialog(discardDialog);
      },
      { signal },
    );
    window.addEventListener("beforeunload", guardBrowserUnload, { signal });
    dialogs.forEach((dialog) => {
      dialog.addEventListener("close", () => handleDialogClosed(dialog), { signal });
    });

    entries = sortedEntries(loadEntries());
    updateStorageWarning();
    renderEntries();

    window.UnstuckJournal = Object.freeze({ requestNavigation });

    const cleanup = () => {
      controller.abort();
      closeTimers.forEach((timer) => window.clearTimeout(timer));
      closeTimers.clear();
      closeCallbacks.clear();
      if (toastTimer !== null) {
        window.clearTimeout(toastTimer);
        toastTimer = null;
      }
      dialogs.forEach((dialog) => {
        if (dialog.open) {
          dialog.close();
        }
        dialog.classList.remove("is-closing");
      });
      document.body.classList.remove("journal-modal-open");
      pendingNavigation = null;
      if (window.UnstuckJournal?.requestNavigation === requestNavigation) {
        delete window.UnstuckJournal;
      }
      if (activeCleanup === cleanup) {
        activeCleanup = null;
      }
    };

    activeCleanup = cleanup;
    return cleanup;
  }

  window.Unstuck.registerPageInitializer("journal", initializeJournal);
  window.Unstuck.initializePage();
})();
