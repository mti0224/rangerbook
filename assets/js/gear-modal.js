/* Equipment detail popup for pages outside /gear/. Any [data-gear-code] inside a
   usage popup opens it. The gear page's own renderer, styles and data are only
   requested on the first click. */
(() => {
  const root = new URL("../../", document.currentScript.src).pathname;
  const DATA_URL = `${root}res/${encodeURIComponent("裝備資料庫.json")}`;
  const TRIGGER = ".pvp-usage-modal [data-gear-code]";
  // Same files, versions and order as gear/index.html.
  const STYLES = [
    "ranger.css",
    "gear.css?v=20261225-gear-stars1",
    "gear-specplus.css",
    "gear-page-mode.css",
    "gear-upgrade-levels.css",
    "gear-detail-level-controls-only.css",
    "gear-advanced-divider-width.css",
    "gear-skillplus-ranger-filters.css?v=20261225-gear-skill-filters1"
  ];
  const SCRIPTS = ["gear-detail.js?v=20261225-gear-skill-filters1", "gear-page-mode.js?v=20261013-v2.5"];

  const UNIT_ICONS = "ranger-unit-icons.js?v=20261225-gear-icons";

  let modal = null;
  let content = null;
  let opener = null;
  let sequence = 0;
  let assetsPromise = null;
  let gearPromise = null;

  function loadStyle(file, before) {
    return new Promise((resolve) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `${root}assets/css/${file}`;
      // A missing stylesheet must not block the data itself.
      link.onload = link.onerror = resolve;
      document.head.insertBefore(link, before);
    });
  }

  function loadScript(file) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `${root}assets/js/${file}`;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error(`Failed to load ${file}`)); };
      document.body.appendChild(script);
    });
  }

  function loadAssets() {
    if (!assetsPromise) {
      // Shared theme styles must keep overriding the gear styles.
      const before = document.head.querySelector('link[href*="header-responsive.css"]');
      const styles = Promise.all(STYLES.map((file) => loadStyle(file, before)));
      // The guild war page has no unit icons of its own.
      const scripts = window.RangerbookUnitIcons ? SCRIPTS : [UNIT_ICONS, ...SCRIPTS];
      assetsPromise = scripts.reduce((ready, file) => ready.then(() => loadScript(file)), Promise.resolve())
        .then(() => styles);
      assetsPromise.catch(() => { assetsPromise = null; });
    }
    return assetsPromise;
  }

  function loadGear() {
    if (!gearPromise) {
      gearPromise = fetch(DATA_URL).then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      });
      gearPromise.catch(() => { gearPromise = null; });
    }
    return gearPromise;
  }

  function ensureModal() {
    if (modal) return;
    modal = document.createElement("div");
    modal.id = "gearModal";
    modal.className = "modal-backdrop";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="modal-panel ranger-modal-panel" role="dialog" aria-modal="true" aria-labelledby="gearModalTitle">
        <button id="gearModalCloseBtn" class="modal-close" type="button" aria-label="關閉裝備詳細資料">×</button>
        <div id="gearModalContent"></div>
      </div>`;
    window.RangerbookModalFrame.frame(modal.firstElementChild);
    document.body.appendChild(modal);
    content = modal.querySelector("#gearModalContent");
    modal.querySelector("#gearModalCloseBtn").addEventListener("click", close);
    modal.addEventListener("click", (event) => { if (event.target === modal) close(); });
  }

  function showMessage(message) {
    const box = document.createElement("div");
    box.className = "empty-state";
    box.id = "gearModalTitle";
    box.textContent = message;
    content.replaceChildren(box);
  }

  async function open(id, trigger) {
    ensureModal();
    const request = ++sequence;
    opener = trigger;
    showMessage("裝備資料載入中…");
    modal.hidden = false;
    document.body.classList.add("modal-open");
    modal.querySelector(".modal-panel").scrollTop = 0;
    modal.querySelector("#gearModalCloseBtn").focus();

    try {
      const [rows] = await Promise.all([loadGear(), loadAssets()]);
      if (request !== sequence) return;
      const gear = rows.find((row) => row.id === id);
      if (!gear) {
        showMessage(window.RangerbookI18n?.format("site.gear.missing", [id], `找不到裝備 ID：${id}`) || `找不到裝備 ID：${id}`);
        return;
      }
      await window.RangerbookGearDetail.render({
        root: content, gear, id, allGear: [], shouldCommit: () => request === sequence
      });
      if (request !== sequence) return;
      // gear-page-mode.js trims the popup and adds the detail page link.
      document.dispatchEvent(new CustomEvent("rangerbook:gear-rendered", {
        detail: { id, gear, modalContent: content }
      }));
    } catch (error) {
      console.error("Gear popup failed", error);
      if (request === sequence) showMessage("裝備資料載入失敗，請稍後再試。");
    }
  }

  function close() {
    if (!modal || modal.hidden) return;
    sequence += 1;
    modal.hidden = true;
    content.replaceChildren();
    // Return to the Ranger popup underneath, which still needs the scroll lock.
    const parentOpen = Boolean(document.querySelector(".pvp-usage-modal:not([hidden])"));
    document.body.classList.toggle("modal-open", parentOpen);
    if (parentOpen && opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest(TRIGGER);
    if (trigger) open(trigger.dataset.gearCode, trigger);
  });

  // Capture on window: Escape must close only this popup, not the one below it.
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal && !modal.hidden) {
      event.stopImmediatePropagation();
      close();
      return;
    }
    const trigger = event.key === "Enter" || event.key === " " ? event.target.closest?.(TRIGGER) : null;
    if (trigger) {
      event.preventDefault();
      open(trigger.dataset.gearCode, trigger);
    }
  }, true);
})();
