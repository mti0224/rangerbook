(() => {
  // Give the information popups the title bar of modal-frame.css. The title is the heading
  // the page renders into the content, so pages do not have to know about the bar.
  function frame(panel) {
    const close = panel?.querySelector(':scope > :is(.modal-close,.pvp-usage-modal-close)');
    if (!close) return;
    const body = close.nextElementSibling;
    const head = document.createElement('header'), title = document.createElement('div');
    head.className = 'modal-frame-head';
    title.className = 'modal-frame-title';
    title.setAttribute('aria-hidden', 'true'); // The dialog is labelled by the heading itself.
    title.setAttribute('data-i18n-ignore', '');
    close.classList.add('modal-frame-close');
    body.classList.add('modal-frame-body');
    head.append(title, close);
    panel.prepend(head);
    const update = () => {
      const html = body.querySelector('h2[id$="ModalTitle"]')?.innerHTML || '';
      if (title.innerHTML !== html) title.innerHTML = html;
    };
    new MutationObserver(update).observe(body, { childList: true, characterData: true, subtree: true });
    update();
  }
  document.querySelectorAll('.modal-panel,.pvp-usage-modal-panel').forEach(frame);
  window.RangerbookModalFrame = { frame };
})();
