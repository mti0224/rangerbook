(() => {
  const DATA_URL = "https://pvp-data.warmycat.com/usage.json";
  const HISTORY_BASE_URL = "https://pvp-data.warmycat.com/history/";
  const ID_DICT_URL = "../../res/id_dict.json";
  const ABILITY_DATA_URL = "../../res/%E8%83%BD%E5%8A%9B.json";
  const REFRESH_MS = 60 * 60 * 1000;
  const OPTION_PAGE_SIZE = 5;
  const NONE_CODE = "__NONE__";
  const UNKNOWN_CODE = "__UNKNOWN__";
  const RANGER_IMAGE = (id) => `https://rangers.lerico.net/res/${encodeURIComponent(id)}/${encodeURIComponent(id)}-thum.png`;
  const RANGER_DETAIL = (id) => `../../ranger/ranger/${encodeURIComponent(id)}`;
  const ABILITY_ICON = (icon) => `https://rangers.lerico.net/res/ability_icon/${encodeURIComponent(icon)}`;
  const NO_AWAKE_ICON = "../../assets/main_icon/skill_icon_unawake.png";
  const TALENT_ICON = (grade) => `../../assets/tlt_icon/tlt${encodeURIComponent(grade)}.png${Number(grade) === 0 ? '?v=20261222-icons1' : ''}`;
  const SLOT_LABELS = {
    WEAPON: "武器",
    ARMOR: "防具",
    ACC: "飾品",
  };

  const elements = {
    updated: document.getElementById("pvpUsageUpdated"),
    league: document.getElementById("pvpUsageLeague"),
    sampleCount: document.getElementById("pvpUsageSampleCount"),
    rankingCount: document.getElementById("pvpUsageRankingCount"),
    status: document.getElementById("pvpUsageStatus"),
    body: document.getElementById("pvpUsageBody"),
    search: document.getElementById("pvpUsageSearch"),
    topN: document.getElementById("pvpUsageTopN"),
    type: document.getElementById("pvpUsageType"),
    element: document.getElementById("pvpUsageElement"),
    deltaMode: document.getElementById("pvpUsageDeltaMode"),
    deltaField: document.getElementById("pvpUsageDeltaField"),
    deltaHelp: document.getElementById("pvpUsageDeltaHelp"),
    deltaHelpText: document.getElementById("pvpUsageDeltaHelpText"),
    modal: document.getElementById("pvpUsageModal"),
    modalContent: document.getElementById("pvpUsageModalContent"),
    modalClose: document.getElementById("pvpUsageModalClose"),
  };

  let dataSet = {};
  let rows = [];
  let weeklySnapshot = null;
  let weeklyDate = "";
  let weeklyLoading = true;
  let deltaHelpPinned = false;
  let gearNameByCode = {};
  let abilityMap = {};
  let rangerByCode = {};
  let labelsPromise;
  let modalRequest=0;
  function prepareLabels() {
    return labelsPromise ||= window.RangerbookV2.usageLabels().catch(async () => {
      labelsPromise=null;
      const [ids,abilities]=await Promise.all([optionalJson(ID_DICT_URL),optionalJson(ABILITY_DATA_URL)]);
      return {gear:Object.fromEntries(Object.entries(ids).map(([name,code])=>[code,name])),abilities};
    }).then(labels=>{
      const {gear,abilities}=labels;
      gearNameByCode=gear;
      abilityMap=abilities;
      window.RangerbookGearStats.useLabels(labels);
      window.dispatchEvent(new CustomEvent("rangerbook:usage-gear",{detail:gear}));
    });
  }
  const modalState = {
    rangerId: "",
    gearPages: { WEAPON: 0, ARMOR: 0, ACC: 0 },
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "-";
    return number.toLocaleString("zh-Hant", { maximumFractionDigits: 2 });
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return new Intl.DateTimeFormat("zh-Hant", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(date);
  }

  function fillSelect(select, values, firstLabel) {
    if (!select) return;
    const previous = select.value;
    const unique = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
    select.innerHTML = `<option value="">${escapeHtml(firstLabel)}</option>`
      + unique.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
    if (unique.includes(previous)) select.value = previous;
  }

  // The comparison uses the previous Saturday, strictly before the current Taiwan date.
  function previousSaturday(now = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(now).map(({ type, value }) => [type, value]));
    const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
    const days = (date.getUTCDay() + 1) % 7 || 7;
    date.setUTCDate(date.getUTCDate() - days);
    return date.toISOString().slice(0, 10);
  }

  async function loadWeeklySnapshot(date, league) {
    // The published history archive is documented as LEGEND-only.
    if (league !== "LEGEND") return null;
    const index = await optionalJson(HISTORY_BASE_URL + "index.json");
    const files = Array.isArray(index.files) ? index.files.filter(file => typeof file === "string") : [];
    const monthFiles = files.filter(file => file.includes(date.slice(0, 7)));
    for (const file of monthFiles.length ? monthFiles : files) {
      const monthly = await optionalJson(HISTORY_BASE_URL + encodeURIComponent(file));
      const snapshot = Array.isArray(monthly.snapshots) ? monthly.snapshots.find(item => item.date === date) : null;
      if (snapshot) return snapshot;
    }
    return null;
  }

  const deltaLabels = {
    zh: ["顯示差異", "無", "顯示差異數量", "顯示差異百分比", "次", "對照資料的時間", "：", "載入中…", "暫無對照資料"],
    en: ["Show difference", "None", "Show count difference", "Show percentage difference", " times", "Comparison data date", ": ", "Loading…", "Comparison data unavailable"],
    th: ["แสดงความแตกต่าง", "ไม่แสดง", "แสดงผลต่างจำนวนครั้ง", "แสดงผลต่างเป็นเปอร์เซ็นต์", " ครั้ง", "วันที่ของข้อมูลที่ใช้เปรียบเทียบ", ": ", "กำลังโหลด…", "ไม่มีข้อมูลเปรียบเทียบ"],
    jp: ["差分表示", "なし", "回数の差分を表示", "変動率を表示", "回", "比較データの日付", "：", "読み込み中…", "比較データなし"],
  };

  function currentDeltaLabels() {
    const locale = String(window.RangerbookI18n?.locale || "").toLowerCase().split(/[-_]/)[0];
    return deltaLabels[locale === "ja" ? "jp" : locale] || deltaLabels.zh;
  }

  function isLegendLeague() {
    return (window.RANGERBOOK_PVP_LEAGUE || dataSet.metadata?.league || "LEGEND") === "LEGEND";
  }

  function setDeltaHelpOpen(open) {
    const visible = Boolean(open && isLegendLeague());
    if (elements.deltaHelpText) elements.deltaHelpText.hidden = !visible;
    elements.deltaHelp?.setAttribute("aria-expanded", String(visible));
  }

  function closeDeltaHelp() {
    deltaHelpPinned = false;
    setDeltaHelpOpen(false);
  }

  function updateDeltaHelp() {
    const legend = isLegendLeague();
    if (elements.deltaField) elements.deltaField.hidden = !legend;
    if (elements.deltaMode) elements.deltaMode.disabled = !legend;
    if (!legend) closeDeltaHelp();
    const labels = currentDeltaLabels();
    const value = weeklySnapshot?.date === weeklyDate && weeklyDate
      ? weeklyDate.replaceAll("-", "/")
      : weeklyLoading ? labels[7] : labels[8];
    if (elements.deltaHelpText) elements.deltaHelpText.textContent = labels[5] + labels[6] + value;
    elements.deltaHelp?.setAttribute("aria-label", labels[5]);
  }

  function localizeDeltaMode() {
    const labels = currentDeltaLabels();
    const label = document.getElementById("pvpUsageDeltaLabel");
    if (label) label.textContent = labels[0];
    const options = elements.deltaMode?.options;
    if (options) for (let i = 0; i < options.length; i++) options[i].textContent = labels[i + 1];
    updateDeltaHelp();
    if (rows.length) renderRows();
  }

  function weeklyChange(current, previous, mode = "percent", countUnit = "次") {
    if (mode !== "count" && mode !== "percent") return null;
    if (current == null || previous == null || current === "" || previous === "") return null;
    const a = Number(current), b = Number(previous);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return null;
    const difference = a - b;
    if (mode === "percent" && b === 0) return null;
    const value = mode === "count" ? difference : difference / b * 100;
    if (!Number.isFinite(value)) return null;
    const amount = mode === "count" ? formatNumber(Math.abs(value)) : Math.abs(value).toFixed(1);
    const unit = mode === "count" ? countUnit : "%";
    const direction = Number(amount.replaceAll(",", "")) === 0 ? "flat" : value > 0 ? "up" : "down";
    const arrow = direction === "up" ? "▲" : direction === "down" ? "▼" : "";
    return { direction, label: "(" + arrow + amount + unit + ")" };
  }

  function renderWeeklyChange(row) {
    const mode = elements.deltaMode?.value || "percent";
    if (!isLegendLeague() || mode === "none") return "";
    const scopeKey = elements.topN?.value || "all";
    const previous = weeklySnapshot?.scopes?.[scopeKey]?.rangers?.[String(row.rangerId)];
    const change = weeklyChange(row.appearanceCount, previous?.appearanceCount, mode, currentDeltaLabels()[4]);
    if (!change) return "";
    return `<span class="pvp-appearance-delta pvp-appearance-delta--${change.direction}" title="${escapeHtml(weeklyDate)}">${escapeHtml(change.label)}</span>`;
  }

  function renderRows() {
    if (!elements.body) return;
    const query = elements.search?.value.trim().toLowerCase() || "";
    const type = elements.type?.value || "";
    const element = elements.element?.value || "";

    const filtered = rows.filter((row) => {
      if (type && row.type !== type) return false;
      if (element && row.element !== element) return false;
      if (!query) return true;
      return [row.name, row.rangerId, row.star, row.type, row.element]
        .some((value) => String(value ?? "").toLowerCase().includes(query));
    });

    if (!filtered.length) {
      elements.body.innerHTML = `<tr class="pvp-empty-row"><td colspan="4">找不到符合條件的角色。</td></tr>`;
      return;
    }

    elements.body.innerHTML = filtered.map((row) => {
      const usageRate = Math.max(0, Math.min(100, Number(row.usageRate) || 0));
      const rank = Number(row.rank) || "-";
      const weeklyChangeHtml = renderWeeklyChange(row);
      return `
        <tr>
          <td class="pvp-rank-cell"><span class="pvp-rank-medal">${rank}</span></td>
          <td>
            <button class="pvp-ranger-main pvp-ranger-trigger" type="button" data-ranger-id="${escapeHtml(row.rangerId)}" aria-label="${escapeHtml(window.RangerbookI18n.format("site.pvp.viewBuild",[window.RangerbookI18n.uiText(row.name || row.rangerId)],`查看 ${row.name || row.rangerId} 的配裝、覺醒能力與才能解放狀態`))}">
              <span class="pvp-ranger-portrait ranger-icon-portrait"><img class="pvp-ranger-thumb" src="${RANGER_IMAGE(row.rangerId)}" alt="" loading="lazy" onerror="this.remove();">${window.RangerbookUnitIcons.element(rangerByCode[row.rangerId] || row)}</span>
              <span>
                <span class="pvp-ranger-name">${window.RangerbookUnitIcons.type(rangerByCode[row.rangerId] || row)}${escapeHtml(row.name || row.rangerId)}</span>
              </span>
            </button>
          </td>
          <td class="pvp-usage-cell">
            <span class="pvp-usage-stat-label" aria-hidden="true">使用率</span>
            <div class="pvp-usage-number"><strong>${escapeHtml(formatNumber(usageRate))}%</strong><span>${escapeHtml(formatNumber(row.playerCount))} 人</span></div>
            <div class="pvp-usage-bar" aria-hidden="true"><span style="--usage-rate:${usageRate}%"></span></div>
          </td>
          <td><span class="pvp-usage-stat-label" aria-hidden="true">出場次數</span>${escapeHtml(formatNumber(row.appearanceCount))}${weeklyChangeHtml ? " " + weeklyChangeHtml : ""}</td>
        </tr>`;
    }).join("");
  }

  function renderMetadata(metadata) {
    if (elements.updated) elements.updated.textContent = formatDate(metadata.generatedAtUtc);
    if (elements.league) elements.league.textContent = metadata.league || "LEGEND";
    if (elements.sampleCount) elements.sampleCount.textContent = formatNumber(metadata.sampleCount);
    if (elements.rankingCount) elements.rankingCount.textContent = formatNumber(metadata.rankingCount);
  }

  function setStatus(message = "", error = false) {
    if (!elements.status) return;
    elements.status.hidden = !message;
    elements.status.classList.toggle("error", error);
    elements.status.textContent = message;
  }

  function applyScope() {
    const scopeKey = elements.topN?.value || "all";
    const baseMetadata = dataSet.metadata || {};

    if (scopeKey === "all") {
      rows = Array.isArray(dataSet.rangers) ? dataSet.rangers : [];
      renderMetadata(baseMetadata);
      setStatus();
    } else {
      const scope = dataSet.scopes?.[scopeKey];
      if (!scope || !Array.isArray(scope.rangers)) {
        rows = [];
        renderMetadata({
          ...baseMetadata,
          rankingCount: Number(scopeKey),
          sampleCount: 0,
        });
        setStatus("此前 N 名統計尚未產生，需等待下一次完整 PvP 資料更新。", true);
      } else {
        rows = scope.rangers;
        renderMetadata({
          ...baseMetadata,
          rankingCount: scope.rankingCount,
          sampleCount: scope.sampleCount,
          playerDataFailureCount: scope.playerDataFailureCount,
        });
        setStatus();
      }
    }

    fillSelect(elements.type, rows.map((row) => row.type), "全部類型");
    fillSelect(elements.element, rows.map((row) => row.element), "全部屬性");
    renderRows();
    closeModal();
  }

  function gearName(code) {
    if (code === NONE_CODE) return "未裝備";
    return gearNameByCode[code] || code;
  }

  function abilityInfo(code) {
    if (code === NONE_CODE) {
      return { name: "未設定覺醒能力", icon: "" };
    }
    const info = abilityMap[code] || {};
    return {
      name: window.RangerbookI18n?.display?.(info,"nameKey",info["名稱"] || code) || info["名稱"] || code,
      icon: info.icon || "",
    };
  }

  function talentInfo(code) {
    if (code === UNKNOWN_CODE) return { name: "才能解放狀態無資料", icon: "", badge: "?" };
    const grade = Number(code);
    if (!Number.isInteger(grade) || grade < 0 || grade > 4) {
      return { name: `才能解放階段 ${code}`, icon: "", badge: String(code) };
    }
    return {
      name: grade === 0 ? "未解放才能" : `才能解放階段 ${grade}`,
      icon: TALENT_ICON(grade),
      badge: String(grade),
    };
  }

  function usageOptionList(items, kind) {
    if (!Array.isArray(items) || !items.length) {
      return `<div class="pvp-modal-empty">目前沒有可顯示的統計資料。</div>`;
    }

    return `<div class="pvp-option-list">${items.map((item) => {
      const code = String(item.code ?? NONE_CODE) || NONE_CODE;
      const rate = Math.max(0, Math.min(100, Number(item.rate) || 0));
      const isNone = code === NONE_CODE;
      let name;
      let icon = "";
      let badge = "";

      if (kind === "ability") {
        const info = abilityInfo(code);
        name = info.name;
        if (isNone) icon = NO_AWAKE_ICON;
        else if (info.icon) icon = ABILITY_ICON(info.icon);
      } else if (kind === "talent") {
        const info = talentInfo(code);
        name = info.name;
        icon = info.icon;
        badge = info.badge;
      } else {
        name = gearName(code);
      }

      const iconHtml = kind === "gear" && !isNone ? window.RangerbookGearStats.icon(code, "pvp-option-icon") : icon
        ? `<img class="pvp-option-icon" src="${icon}" alt="" loading="lazy" onerror="this.remove();">`
        : `<span class="pvp-option-icon pvp-option-icon-empty${kind === "talent" ? " pvp-option-icon-talent" : ""}" aria-hidden="true">${escapeHtml(badge || "—")}</span>`;

      return `
        <div class="pvp-option-row"${kind === "gear" && !isNone ? ` data-gear-code="${escapeHtml(code)}" role="button" tabindex="0"` : ""}>
          ${iconHtml}
          <div class="pvp-option-main">
            <div class="pvp-option-title">${escapeHtml(name)}</div>
            <div class="pvp-option-bar" aria-hidden="true"><span style="--option-rate:${rate}%"></span></div>
          </div>
          <div class="pvp-option-stats">
            <strong>${escapeHtml(formatNumber(rate))}%</strong>
            <span>${escapeHtml(formatNumber(item.count))} 次</span>
          </div>
        </div>`;
    }).join("")}</div>`;
  }

  function renderEquipmentCard(row, slot, label) {
    const items = Array.isArray(row.equipmentUsage?.[slot]) ? row.equipmentUsage[slot] : [];
    const totalPages = Math.max(1, Math.ceil(items.length / OPTION_PAGE_SIZE));
    const page = Math.max(0, Math.min(totalPages - 1, Number(modalState.gearPages[slot]) || 0));
    modalState.gearPages[slot] = page;
    const start = page * OPTION_PAGE_SIZE;
    const visibleItems = items.slice(start, start + OPTION_PAGE_SIZE);
    const pagination = totalPages > 1 ? `
      <div class="pvp-option-pagination" aria-label="${escapeHtml(window.RangerbookI18n.format("site.pvp.gearPages",[window.RangerbookI18n.uiText(label)],`${label}使用率分頁`))}">
        <button type="button" data-gear-page-slot="${slot}" data-gear-page="${page - 1}" ${page <= 0 ? "disabled" : ""}>‹</button>
        <span>${page + 1} / ${totalPages}</span>
        <button type="button" data-gear-page-slot="${slot}" data-gear-page="${page + 1}" ${page >= totalPages - 1 ? "disabled" : ""}>›</button>
      </div>` : "";

    return `
      <section class="pvp-equipment-card" data-equipment-slot="${slot}">
        <h4>${escapeHtml(label)}</h4>
        ${usageOptionList(visibleItems, "gear")}
        ${pagination}
      </section>`;
  }

  function renderEquipment(row) {
    const equipment = row.equipmentUsage;
    if (!equipment || typeof equipment !== "object") {
      return `<div class="pvp-modal-empty">配裝統計尚未產生，需等待下一次完整 PvP 資料更新。</div>`;
    }

    return `<div class="pvp-equipment-grid">${Object.entries(SLOT_LABELS)
      .map(([slot, label]) => renderEquipmentCard(row, slot, label))
      .join("")}</div>`;
  }

  function openModal(row) {
    if (!elements.modal || !elements.modalContent || !row) return;
    modalState.rangerId = String(row.rangerId || "");
    modalState.gearPages = { WEAPON: 0, ARMOR: 0, ACC: 0 };
    const awakening = Array.isArray(row.awakeningUsage)
      ? usageOptionList(row.awakeningUsage, "ability")
      : `<div class="pvp-modal-empty">覺醒能力統計尚未產生，需等待下一次完整 PvP 資料更新。</div>`;
    const talent = Array.isArray(row.talentUsage)
      ? usageOptionList(row.talentUsage, "talent")
      : `<div class="pvp-modal-empty">才能解放狀態尚未產生，需等待下一次完整 PvP 資料更新。</div>`;

    elements.modalContent.innerHTML = `
      <header class="pvp-modal-ranger-header">
        <span class="pvp-modal-ranger-portrait ranger-icon-portrait"><img class="pvp-modal-ranger-image" src="${RANGER_IMAGE(row.rangerId)}" alt="" onerror="this.remove();">${window.RangerbookUnitIcons.element(rangerByCode[row.rangerId] || row)}</span>
        <div class="pvp-modal-ranger-copy">
          <p class="eyebrow">PvP 角色分析</p>
          <h2 id="pvpUsageModalTitle">${window.RangerbookUnitIcons.type(rangerByCode[row.rangerId] || row)}${escapeHtml(row.name || row.rangerId)}</h2>
          <div class="pvp-modal-summary">
            <span><strong>${escapeHtml(formatNumber(row.usageRate))}%</strong> 使用率</span>
            <span><strong>${escapeHtml(formatNumber(row.playerCount))}</strong> 名玩家</span>
            <span><strong>${escapeHtml(formatNumber(row.appearanceCount))}</strong> 次出場</span>
          </div>
        </div>
        <a class="pvp-modal-detail-link" href="${RANGER_DETAIL(row.rangerId)}">查看角色詳細資料</a>
      </header>

      <section class="pvp-modal-section" data-pvp-section="equipment">
        <div class="pvp-modal-section-heading">
          <h3>配裝情況</h3>
        </div>
        ${renderEquipment(row)}
      </section>
      ${window.RangerbookGearStats.effectSection(null)}

      <section class="pvp-modal-section pvp-modal-section--no-divider">
        <div class="pvp-modal-section-heading">
          <h3>覺醒能力使用情況</h3>
          <p>顯示各覺醒能力在此角色出場資料中的使用比例。</p>
        </div>
        ${awakening}
      </section>

      <section class="pvp-modal-section">
        <div class="pvp-modal-section-heading">
          <h3>才能解放狀態</h3>
          <p>顯示各才能解放階段在此角色出場資料中的使用比例。</p>
        </div>
        ${talent}
      </section>`;

    elements.modal.hidden = false;
    document.body.classList.add("modal-open");
    elements.modalClose?.focus();
    loadEffects(row);
  }

  // Not part of usage.json, so the rest of the popup does not wait for it.
  async function loadEffects(row) {
    const request = modalRequest, stats = window.RangerbookGearStats;
    const units = await stats.load().then(({ players }) => stats.inScope(players, elements.topN?.value || "all").flatMap((player) => player.units))
      .catch((error) => { console.error("PvP gear usage load failed", error); return null; });
    const section = elements.modalContent.querySelector('[data-pvp-section="effects"]');
    if (request === modalRequest && section) section.outerHTML = stats.effectSection(units, rangerByCode[row.rangerId], !units);
  }

  function closeModal() {
    modalRequest++;
    if (!elements.modal || elements.modal.hidden) return;
    elements.modal.hidden = true;
    document.body.classList.remove("modal-open");
    modalState.rangerId = "";
  }

  async function optionalJson(url) {
    try {
      const response = await fetch(url);
      return response.ok ? await response.json() : {};
    } catch {
      return {};
    }
  }

  async function load() {
    setStatus("角色使用率資料載入中…");
    try {
      const request=fetch(DATA_URL);
      window.RangerbookGearStats.reset();
      // The league switcher shares this exact fetch with the combination panel.
      const shared=window.RANGERBOOK_PVP_USAGE_DATA_PROMISE;
      const [response,rangerCatalog]=await Promise.all([
        request,window.RangerbookV2.units().catch(()=>({})),window.RangerbookI18n?.ready
      ]);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      dataSet = await shared || await response.json();
      weeklyDate = previousSaturday();
      const league = window.RANGERBOOK_PVP_LEAGUE || dataSet.metadata?.league || "LEGEND";
      weeklySnapshot = null;
      weeklyLoading = true;
      updateDeltaHelp();
      const requestedWeeklyDate = weeklyDate;
      const weeklyRequest = loadWeeklySnapshot(requestedWeeklyDate, league);
      rangerByCode = Object.fromEntries((rangerCatalog.rangers || []).map(row => [row.rangerCode, row]));
      applyScope();
      const snapshot = await weeklyRequest;
      if (weeklyDate === requestedWeeklyDate && requestedWeeklyDate === previousSaturday()) {
        weeklySnapshot = snapshot;
        weeklyLoading = false;
        updateDeltaHelp();
        renderRows();
      } else if (weeklyDate === requestedWeeklyDate) {
        weeklyLoading = false;
        updateDeltaHelp();
      }
    } catch (error) {
      weeklyLoading = false;
      updateDeltaHelp();
      console.error("PvP usage load failed", error);
      setStatus("角色使用率資料尚未產生或目前無法載入。", true);
      if (elements.body) elements.body.innerHTML = "";
    }
  }

  [elements.search, elements.type, elements.element].forEach((element) => {
    element?.addEventListener("input", renderRows);
    // The search field already filters on input. Its change event fires while the first click after typing is still
    // pressed; redrawing the list there removes the pressed item, so that click is lost.
    if (element !== elements.search) element?.addEventListener("change", renderRows);
  });

  elements.topN?.addEventListener("change", applyScope);
  elements.deltaMode?.addEventListener("change", renderRows);
  elements.deltaHelp?.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") setDeltaHelpOpen(true);
  });
  elements.deltaHelp?.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && !deltaHelpPinned) setDeltaHelpOpen(false);
  });
  elements.deltaHelp?.addEventListener("click", () => {
    deltaHelpPinned = !deltaHelpPinned;
    setDeltaHelpOpen(deltaHelpPinned);
  });
  document.addEventListener("click", (event) => {
    if (!elements.deltaHelpText?.hidden && !elements.deltaField?.contains(event.target)) closeDeltaHelp();
  });
  window.addEventListener("rangerbook:locale-ready", localizeDeltaMode);
  localizeDeltaMode();

  elements.body?.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-ranger-id]");
    if (!trigger) return;
    const row = rows.find((item) => String(item.rangerId) === trigger.dataset.rangerId);
    if(!row)return;
    const request=++modalRequest;
    prepareLabels().then(()=>{if(request===modalRequest)openModal(row);});
  });

  elements.modalContent?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-gear-page-slot]");
    if (!button || button.disabled) return;
    const slot = button.dataset.gearPageSlot;
    const nextPage = Number(button.dataset.gearPage);
    if (!(slot in SLOT_LABELS) || !Number.isFinite(nextPage)) return;
    const row = rows.find((item) => String(item.rangerId) === modalState.rangerId);
    if (!row) return;
    modalState.gearPages[slot] = nextPage;
    const card = elements.modalContent.querySelector(`[data-equipment-slot="${slot}"]`);
    if (card) card.outerHTML = renderEquipmentCard(row, slot, SLOT_LABELS[slot]);
  });

  elements.modalClose?.addEventListener("click", closeModal);
  elements.modal?.addEventListener("click", (event) => {
    if (event.target.closest("[data-pvp-modal-close]")) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (elements.deltaHelpText && !elements.deltaHelpText.hidden) {
        closeDeltaHelp();
        elements.deltaHelp?.focus();
      } else closeModal();
    }
  });

  load();
  window.setInterval(load, REFRESH_MS);
})();

