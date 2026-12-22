(() => {
  // Close a native <dialog> when the user presses and releases outside its box.
  // Requiring both keeps a text selection dragged out of an input from closing it.
  function dismissOutside(dialog, close = () => dialog.close()) {
    let pressedOutside = false;
    const isOutside = event => {
      if (event.target !== dialog) return false;
      const box = dialog.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    };
    dialog.addEventListener('pointerdown', event => { pressedOutside = isOutside(event); });
    dialog.addEventListener('click', event => {
      if (pressedOutside && isOutside(event)) close();
      pressedOutside = false;
    });
    // Personal teams embed the analysis in a same-origin frame, so the page
    // around that frame is outside the dialog too.
    if (window.parent !== window) {
      try {
        window.parent.document.addEventListener('pointerdown', () => { if (dialog.open) close(); });
      } catch { /* A cross-origin parent cannot be observed. */ }
    }
  }
  window.RangerbookDialog = { dismissOutside };
})();
