(() => {
  function createDialogController(dialog, trigger = null, closeButtons = []) {
    if (!dialog) {
      throw new TypeError("A dialog element is required.");
    }

    const controller = new AbortController();
    const { signal } = controller;
    let opener = null;
    let closeTimer = null;

    function open(focusTarget = trigger) {
      opener = focusTarget;
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (!dialog.open) {
        dialog.showModal();
      } else if (dialog.classList.contains("is-closing")) {
        dialog.classList.remove("is-closing");
        void dialog.offsetWidth;
      }
    }

    function close() {
      if (!dialog.open || dialog.classList.contains("is-closing")) {
        return;
      }
      dialog.classList.add("is-closing");
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      closeTimer = window.setTimeout(
        () => {
          if (dialog.open) {
            dialog.close();
          }
        },
        reducedMotion ? 0 : 250,
      );
    }

    trigger?.addEventListener("click", () => open(trigger), { signal });
    closeButtons.forEach((button) => {
      button.addEventListener("click", close, { signal });
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      close();
    }, { signal });
    dialog.addEventListener("close", () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
      dialog.classList.remove("is-closing");
      const focusTarget = opener && opener.isConnected ? opener : trigger;
      opener = null;
      if (focusTarget && focusTarget.isConnected) {
        focusTarget.focus();
      }
    }, { signal });

    return {
      open,
      close,
      cleanup() {
        if (closeTimer !== null) {
          window.clearTimeout(closeTimer);
          closeTimer = null;
        }
        controller.abort();
        if (dialog.open) {
          dialog.close();
        }
        dialog.classList.remove("is-closing");
      },
    };
  }

  window.UnstuckGameDialogs = Object.freeze({ createDialogController });
})();
