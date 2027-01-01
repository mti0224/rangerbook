/* Equipment usage in PvP defense teams. The league switcher picks the data file. */
(() => {
  const REFRESH_MS = 60 * 60 * 1000;
  const PAGE_SIZE = 10;
  const stats = window.RangerbookGearStats;
  const RANGER_IMAGE = (id) => `https://rangers.lerico.net/res/${encodeURIComponent(id)}/${encodeURIComponent(id)}-thum.png`;
  const $ = (id) => document.getElementById(id);
  const elements = {
    updated: $("pvpUsageUpdated"), sampleCount: $("pvpUsageSampleCount"), rankingCount: $("pvpUsageRankingCount"),
    status: $("pvpUsageStatus"), body: $("pvpUsageBody"),
    search: $("pvpUsageSearch"), topN: $("pvpUsageTopN"), slot: $("pvpGearSlot"),
    modal: $("pvpUsageModal"), modalContent: $("pvpUsageModalContent"), modalClose: $("pvpUsageModalClose"),
  };

  let metadata = {}, players = [], scoped = [], rows = [], items = {}, rangerByCode = {};
  let detail = null, page = 0;

  const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  const formatNumber = (value) => Number.isFinite(Number(value)) ? Number(value).toLocaleString("zh-Hant", { maximumFractionDigits: 2 }) : "-";
  const oneLine = (value) => String(value).replace(/\s+/g, " ").trim();
  const render = (key, locale = window.RangerbookV2.locale) => oneLine(window.RangerbookV2.render(key, locale));
  const gearName = (code) => items[code] ? render(items[code].nameKey) : code;
  const rangerName = (code) => rangerByCode[code] ? render(rangerByCode[code].nameKey) : code;
  const searchText = (code) => [code, ...(items[code] ? ["zh_TW", "en", "th", "jp"].map((locale) => render(items[code].nameKey, locale)) : [])].join("\n").toLowerCase();

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return new Intl.DateTimeFormat("zh-Hant", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(date);
  }

  function setStatus(message = "", error = false) {
    elements.status.hidden = !message;
    elements.status.classList.toggle("error", error);
    elements.status.textContent = message;
  }

  // Element or type that activates the advanced effect, before the name as on the equipment page.
  function conditionIcon(code) {
    const trigger = items[code]?.trigger, icons = window.RangerbookUnitIcons;
    const image = trigger && (icons.element(trigger) || icons.type(trigger));
    return image ? `<span class="pvp-gear-condition">${image}</span>` : "";
  }

  function renderRows() {
    const query = elements.search.value.trim().toLowerCase(), slot = elements.slot.value;
    const visible = rows.filter((row) => (!slot || row.slot === slot) && (!query || row.search.includes(query)));
    elements.body.innerHTML = visible.map((row) => {
      const name = escapeHtml(gearName(row.gearId));
      return `
        <tr>
          <td class="pvp-rank-cell"><span class="pvp-rank-medal">${row.rank}</span></td>
          <td>
            <button class="pvp-ranger-main pvp-ranger-trigger" type="button" data-gear-id="${escapeHtml(row.gearId)}" data-i18n-ignore>
              ${stats.icon(row.gearId, "pvp-ranger-thumb pvp-gear-thumb")}
              <span><span class="pvp-ranger-name">${conditionIcon(row.gearId)}${name}</span></span>
            </button>
          </td>
          <td class="pvp-usage-cell">
            <span class="pvp-usage-stat-label" aria-hidden="true">使用率</span>
            <div class="pvp-usage-number"><strong>${formatNumber(row.usageRate)}%</strong><span>${formatNumber(row.playerCount)} 人</span></div>
            <div class="pvp-usage-bar" aria-hidden="true"><span style="--usage-rate:${row.usageRate}%"></span></div>
          </td>
          <td><span class="pvp-usage-stat-label" aria-hidden="true">使用次數</span>${formatNumber(row.appearanceCount)}</td>
        </tr>`;
    }).join("") || `<tr class="pvp-empty-row"><td colspan="4">找不到符合條件的裝備。</td></tr>`;
  }

  function applyScope() {
    const scope = elements.topN.value || "all";
    scoped = stats.inScope(players, scope);
    rows = stats.gearRows(scoped).map((row) => ({ ...row, search: searchText(row.gearId) }));
    elements.updated.textContent = formatDate(metadata.generatedAtUtc);
    elements.sampleCount.textContent = formatNumber(scoped.length);
    elements.rankingCount.textContent = formatNumber(scope === "all" ? metadata.rankingCount : Math.min(Number(scope), metadata.rankingCount));
    closeModal();
    renderRows();
  }

  const statCells = (row) => `
    <div class="pvp-option-stats"><strong>${formatNumber(row.rate)}%</strong><span>${formatNumber(row.count)} 次</span></div>`;
  const bar = (row) => `<div class="pvp-option-bar" aria-hidden="true"><span style="--option-rate:${row.rate}%"></span></div>`;

  function rangerCard() {
    const pages = Math.max(1, Math.ceil(detail.rangers.length / PAGE_SIZE));
    page = Math.max(0, Math.min(pages - 1, page));
    const list = detail.rangers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((row, i) => {
      const ranger = rangerByCode[row.code];
      return `
        <a class="pvp-option-row pvp-option-row--ranked" href="../../ranger/ranger/${encodeURIComponent(row.code)}">
          <span class="pvp-option-rank">${page * PAGE_SIZE + i + 1}</span>
          <span class="ranger-icon-portrait pvp-option-portrait"><img class="pvp-option-icon" src="${RANGER_IMAGE(row.code)}" alt="" loading="lazy" onerror="this.remove();">${ranger ? window.RangerbookUnitIcons.element(ranger) : ""}</span>
          <div class="pvp-option-main">
            <div class="pvp-option-title" data-i18n-ignore>${ranger ? window.RangerbookUnitIcons.type(ranger) : ""}${escapeHtml(rangerName(row.code))}</div>
            ${bar(row)}
          </div>${statCells(row)}
        </a>`;
    }).join("");
    const pagination = pages > 1 ? `
      <div class="pvp-option-pagination">
        <button type="button" data-ranger-page="${page - 1}" aria-label="上一頁" ${page === 0 ? "disabled" : ""}>‹</button>
        <span>${page + 1} / ${pages}</span>
        <button type="button" data-ranger-page="${page + 1}" aria-label="下一頁" ${page === pages - 1 ? "disabled" : ""}>›</button>
      </div>` : "";
    return `<section class="pvp-equipment-card" data-gear-rangers><h4>角色使用排名</h4><div class="pvp-option-list">${list}</div>${pagination}</section>`;
  }

  // The stage icon is the title of each row; its alternative text names the stage.
  function upgradeCard() {
    const names = { main: "基本效果", unlimit: "高級效果", skillplus: "Skill+", specialized: "Spec+" };
    const list = detail.upgrades.map((row, i) => {
      const [kind, level] = row.code.split("_");
      const label = `${window.RangerbookI18n.uiText(names[kind])} ${level === "max" ? "MAX" : "+" + level}`;
      return `
        <div class="pvp-option-row pvp-option-row--ranked">
          <span class="pvp-option-rank">${i + 1}</span>
          <img class="pvp-upgrade-icon" src="../../assets/main_icon/gear_${kind}_upgrade_${level}.png" alt="${escapeHtml(label)}" title="${escapeHtml(label)}" decoding="async">
          <div class="pvp-option-main">${bar(row)}</div>${statCells(row)}
        </div>`;
    }).join("");
    return `<section class="pvp-equipment-card"><h4>強化排名</h4>${list ? `<div class="pvp-option-list">${list}</div>` : `<div class="pvp-modal-empty">目前沒有可顯示的統計資料。</div>`}</section>`;
  }

  function openModal(row) {
    detail = stats.gearDetail(scoped, row.gearId, window.RangerbookPlayerEquipment.upgradeInfo);
    page = 0;
    elements.modalContent.innerHTML = `
      <header class="pvp-modal-ranger-header">
        ${stats.icon(row.gearId, "pvp-modal-ranger-image pvp-modal-gear-image")}
        <div class="pvp-modal-ranger-copy">
          <h2 id="pvpUsageModalTitle" data-i18n-ignore>${conditionIcon(row.gearId)}${escapeHtml(gearName(row.gearId))}</h2>
          <div class="pvp-modal-summary">
            <span><strong>${formatNumber(row.usageRate)}%</strong> 使用率</span>
            <span><strong>${formatNumber(row.playerCount)}</strong> 名玩家</span>
            <span><strong>${formatNumber(row.appearanceCount)}</strong> 使用次數</span>
          </div>
        </div>
        <a class="pvp-modal-detail-link" href="../../gear/?detail=${encodeURIComponent(row.gearId)}">查看裝備詳細資料</a>
      </header>
      <div class="pvp-equipment-grid pvp-gear-rankings">${rangerCard()}${upgradeCard()}</div>`;
    elements.modal.hidden = false;
    document.body.classList.add("modal-open");
    elements.modalClose.focus();
  }

  function closeModal() {
    if (elements.modal.hidden) return;
    elements.modal.hidden = true;
    document.body.classList.remove("modal-open");
  }

  async function load() {
    if (!rows.length) setStatus("裝備使用率資料載入中…");
    try {
      stats.reset();
      const [data, labels, units] = await Promise.all([stats.load(), window.RangerbookV2.usageLabels(), window.RangerbookV2.units(), window.RangerbookI18n.ready]);
      stats.useLabels(labels);
      items = labels.items;
      rangerByCode = Object.fromEntries(units.rangers.map((row) => [row.rangerCode, row]));
      ({ metadata, players } = data);
      setStatus();
      applyScope();
    } catch (error) {
      console.error("PvP gear usage load failed", error);
      // A failed refresh keeps the statistics already shown.
      if (!rows.length) setStatus("裝備使用率資料尚未產生或目前無法載入。", true);
    }
  }

  elements.search.addEventListener("input", renderRows);
  elements.slot.addEventListener("change", renderRows);
  elements.topN.addEventListener("change", applyScope);
  elements.body.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-gear-id]");
    const row = trigger && rows.find((item) => item.gearId === trigger.dataset.gearId);
    if (row) openModal(row);
  });
  elements.modalContent.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ranger-page]");
    if (!button || button.disabled) return;
    page = Number(button.dataset.rangerPage);
    elements.modalContent.querySelector("[data-gear-rangers]").outerHTML = rangerCard();
  });
  elements.modalClose.addEventListener("click", closeModal);
  elements.modal.addEventListener("click", (event) => { if (event.target.closest("[data-pvp-modal-close]")) closeModal(); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeModal(); });

  load();
  window.setInterval(load, REFRESH_MS);
})();
