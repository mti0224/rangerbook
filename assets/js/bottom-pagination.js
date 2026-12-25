(() => {
  const TOP = ".pagination-bar:not(.pagination-bar-bottom)";
  const LIST = ".ranger-list-layout, .layout.modal-list-layout, .ranger-list, .ability-list, .gear-list, .ranking-list";
  let topBar = null;
  let bottomBar = null;
  let sizeFace = null;
  let pagesMarkup = null;
  let queued = false;

  function getListAnchor(top) {
    let node = top.nextElementSibling;
    while (node) {
      if (node.matches(LIST) || node.querySelector(LIST)) return node;
      node = node.nextElementSibling;
    }
    return document.querySelector(".ranger-list-layout, .layout.modal-list-layout, .ranking-list") || top;
  }

  function createBottomBar(top) {
    const bar = document.createElement("section");
    bar.id = "bottomPaginationBar";
    bar.className = "pagination-bar pagination-bar-bottom";
    bar.innerHTML = `
      <div class="pagination-info bottom-pagination-info"></div>
      <div class="pagination-actions">
        <label class="pagination-size">
          <span>每頁顯示</span>
          <select id="bottomPaginationSize"></select>
        </label>
        <button id="bottomPaginationPrev" type="button">上一頁</button>
        <div id="bottomPaginationPages" class="pagination-pages"></div>
        <button id="bottomPaginationNext" type="button">下一頁</button>
      </div>`;
    bar.addEventListener("change", (event) => {
      if (event.target.id !== "bottomPaginationSize") return;
      const size = topBar?.querySelector("#paginationSize");
      if (!size || size.disabled) return;
      size.value = event.target.value;
      size.dispatchEvent(new Event("change", { bubbles: true }));
      scheduleSync();
    });
    bar.addEventListener("click", (event) => {
      const button = event.target.closest?.("button");
      if (!button || button.disabled || !topBar) return;
      let target;
      if (button.id === "bottomPaginationPrev") target = topBar.querySelector("#paginationPrev");
      else if (button.id === "bottomPaginationNext") target = topBar.querySelector("#paginationNext");
      else if (button.matches("#bottomPaginationPages .pagination-page[data-page]")) {
        target = [...topBar.querySelectorAll("#paginationPages .pagination-page[data-page]")]
          .find((candidate) => candidate.dataset.page === button.dataset.page);
      }
      if (!target || target.disabled) return;
      event.preventDefault();
      target.click();
      scheduleSync();
    });
    getListAnchor(top).insertAdjacentElement("afterend", bar);
    // Pages with compact page bars (Gear) use the same look for both.
    const compact = top.classList.contains("ranger-pagination");
    bar.classList.toggle("ranger-pagination", compact);
    sizeFace = compact ? window.RangerbookFilterSelect?.face(bar.querySelector("#bottomPaginationSize")) : null;
    pagesMarkup = null;
    return bar;
  }

  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  const topObserver = new MutationObserver(scheduleSync);
  function syncBottomPagination() {
    queued = false;
    const currentTop = document.querySelector(TOP);
    if (currentTop !== topBar) {
      topObserver.disconnect();
      topBar = currentTop;
      pagesMarkup = null;
      if (topBar) topObserver.observe(topBar, { childList: true, subtree: true, characterData: true, attributes: true });
    }
    if (!topBar || topBar.hidden) {
      if (bottomBar && !bottomBar.hidden) bottomBar.hidden = true;
      return;
    }
    if (!bottomBar?.isConnected) bottomBar = createBottomBar(topBar);
    if (bottomBar.hidden) bottomBar.hidden = false;
    const topSize = topBar.querySelector("#paginationSize");
    const size = bottomBar.querySelector("#bottomPaginationSize");
    if (topSize && size) {
      // Keep the select itself stable, including while the native menu is open.
      const sourceOptions = [...topSize.options].map((option) => [option.value, option.textContent, option.disabled]);
      const bottomOptions = [...size.options].map((option) => [option.value, option.textContent, option.disabled]);
      if (JSON.stringify(sourceOptions) !== JSON.stringify(bottomOptions)) {
        size.replaceChildren(...sourceOptions.map(([value, label, disabled]) => {
          const option = new Option(label, value);
          option.disabled = disabled;
          return option;
        }));
      }
      if (size.value !== topSize.value) size.value = topSize.value;
      sizeFace?.sync();
      if (size.disabled !== topSize.disabled) size.disabled = topSize.disabled;
    }
    setText(bottomBar.querySelector(".bottom-pagination-info"), topBar.querySelector("#paginationInfo")?.textContent || "");
    setText(bottomBar.querySelector(".pagination-size span"), topBar.querySelector(".pagination-size span")?.textContent || "每頁顯示");
    for (const [id, fallback] of [["Prev", "上一頁"], ["Next", "下一頁"]]) {
      const source = topBar.querySelector(`#pagination${id}`);
      const target = bottomBar.querySelector(`#bottomPagination${id}`);
      setText(target, source?.textContent || fallback);
      const disabled = !source || source.disabled;
      if (target.disabled !== disabled) target.disabled = disabled;
    }
    const nextMarkup = topBar.querySelector("#paginationPages")?.innerHTML || "";
    if (nextMarkup !== pagesMarkup) {
      bottomBar.querySelector("#bottomPaginationPages").innerHTML = nextMarkup;
      pagesMarkup = nextMarkup;
    }
  }

  function scheduleSync() {
    if (queued) return;
    queued = true;
    queueMicrotask(syncBottomPagination);
  }

  // Observe only structural changes that can add/remove the top bar itself.
  // Unrelated cards, lazy-loaded images, and footer updates must not rebuild it.
  const structureObserver = new MutationObserver((mutations) => {
    if (topBar && !topBar.isConnected) return scheduleSync();
    if (mutations.some((record) => [...record.addedNodes, ...record.removedNodes].some((node) =>
      node.nodeType === 1 && (node.matches(TOP) || node.querySelector(TOP))))) scheduleSync();
  });
  structureObserver.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("change", (event) => {
    if (event.target.id === "paginationSize") scheduleSync();
  });
  scheduleSync();
})();
