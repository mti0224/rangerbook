/* Tabs of the Ranger and equipment detail pages. The styles show the panel that
   matches data-detail-tab on the container, so panels may be redrawn at any time.
   Callers leave out the tabs of empty panels, which then stay hidden. */
(() => {
  "use strict";

  function render(tabs) {
    const buttons = tabs.map(([id, label]) => {
      const key = `site.detail.tab.${id}`;
      return `<button type="button" role="tab" data-detail-tab-id="${id}" data-i18n="${key}">${window.RangerbookI18n?.t(key, label) || label}</button>`;
    }).join("");
    return `<div class="detail-tabs" role="tablist">${buttons}</div>`;
  }

  const buttonsOf = (root) => [...root.querySelectorAll(".detail-tabs > button")];

  function select(root, chosen) {
    // Without any tab the empty value keeps every panel hidden.
    root.dataset.detailTab = chosen?.dataset.detailTabId || "";
    buttonsOf(root).forEach((button) => {
      button.setAttribute("aria-selected", String(button === chosen));
      button.tabIndex = button === chosen ? 0 : -1;
    });
  }

  // Redrawing the page, for example in another language, keeps the open tab.
  function restore(root) {
    const buttons = buttonsOf(root);
    select(root, buttons.find((button) => button.dataset.detailTabId === root.dataset.detailTab) || buttons[0]);
    const list = root.querySelector(".detail-tabs");
    if (list) list.hidden = !buttons.length;
  }

  // For a panel that turns out to be empty after the tabs were drawn.
  function remove(root, id) {
    const button = buttonsOf(root).find((item) => item.dataset.detailTabId === id);
    if (!button) return;
    button.remove();
    restore(root);
  }

  function setup(root) {
    const list = root.querySelector(".detail-tabs");
    if (!list) return;
    restore(root);
    list.addEventListener("click", (event) => {
      const button = event.target.closest("[data-detail-tab-id]");
      if (button) select(root, button);
    });
    list.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const buttons = buttonsOf(root);
      const next = buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length];
      select(root, next);
      next.focus();
    });
  }

  window.RangerbookDetailTabs = { render, setup, remove };
})();
