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
  }
  // Personal teams embed the analysis in a same-origin frame that is as tall as its content.
  // A dialog in there could neither be centred on the screen nor dim the page around the
  // frame, so it opens in the page itself. That page loads team-analysis.css for it.
  function show(dialog) {
    let page = window;
    try { if (window.frameElement) page = window.parent; } catch { /* Cross-origin parent. */ }
    const body = page.document.body;
    if (dialog.ownerDocument !== page.document) {
      body.append(dialog);
      window.addEventListener('pagehide', () => { dialog.close(); dialog.remove(); body.classList.remove('modal-open'); });
    }
    dialog.addEventListener('close', () => body.classList.remove('modal-open'), { once: true });
    body.classList.add('modal-open');
    dialog.showModal();
  }
  window.RangerbookDialog = { dismissOutside, show };
})();
