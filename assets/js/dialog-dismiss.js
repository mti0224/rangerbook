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
  window.RangerbookDialog = { dismissOutside };
})();
