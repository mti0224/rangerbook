(() => {
  const DATA_URL = "https://pvp-data.warmycat.com/leaderboard.json";
  const PLAYER_TEAMS_URL = "https://pvp-data.warmycat.com/player_teams.json";
  const ID_DICT_URL = "../../res/id_dict.json";
  const RANGER_DATA_URL = "../../res/Ranger_index.json";
  const GEAR_DATA_URL = "../../res/%E8%A3%9D%E5%82%99%E8%B3%87%E6%96%99%E5%BA%AB.json";
  const ABILITY_DATA_URL = "../../res/%E8%83%BD%E5%8A%9B.json";
  const EFFECT_DICT_URL = "../../res/effect_dict.json";
  const REFRESH_MS = 5 * 60 * 1000;
  const TEAM_REFRESH_MS = 30 * 60 * 1000;
  const EFFECT_VISIBLE_MS = 5000;
  const RANGER_IMAGE = (id) => `https://rangers.lerico.net/res/${encodeURIComponent(id)}/${encodeURIComponent(id)}-thum.png`;
  const GEAR_ICON = (id) => `https://rangers.lerico.net/res/gear_icon/${encodeURIComponent(id)}_icon.png`;
  const ABILITY_ICON = (icon) => `https://rangers.lerico.net/res/ability_icon/${encodeURIComponent(icon)}`;
  const NO_AWAKE_ICON = "../../assets/main_icon/skill_icon_unawake.png";
  const LEONARD_ICON = "../../assets/main_icon/com_icon_leonard_point.png";
  const TALENT_ICON = (grade) => `../../assets/tlt_icon/tlt${encodeURIComponent(grade)}.png${Number(grade) === 0 ? '?v=20261222-icons1' : ''}`;
  const STAR_LAYER = (level, star) => `../../assets/star_layer/com_level${level}_star${String(star).padStart(2, "0")}.png`;
  const NONE_CODE = "__NONE__";
  const SHOW_TEAMS_KEY = "rangerbook-pvp-leaderboard-teams";
  const TEAM_OPTIONS = [
    ["pvpteam", "PvP 防守隊伍"],
    ["team1", "隊伍 1"],
    ["team2", "隊伍 2"],
    ["team3", "隊伍 3"],
    ["team4", "隊伍 4"],
    ["team5", "隊伍 5"],
  ];
  const SLOT_LABELS = { WEAPON: "武器", ARMOR: "防具", ACC: "飾品" };

  const elements = {
    updated: document.getElementById("pvpLeaderboardUpdated"),
    league: document.getElementById("pvpLeaderboardLeague"),
    rankingCount: document.getElementById("pvpLeaderboardCount"),
    totalCount: document.getElementById("pvpLeaderboardTotal"),
    status: document.getElementById("pvpLeaderboardStatus"),
    body: document.getElementById("pvpLeaderboardBody"),
    search: document.getElementById("pvpLeaderboardSearch"),
    showTeams: document.getElementById("pvpLeaderboardShowTeams"),
    teamHead: document.getElementById("pvpLeaderboardTeamHead"),
    modal: document.getElementById("pvpPlayerTeamModal"),
    modalContent: document.getElementById("pvpPlayerTeamModalContent"),
    modalClose: document.getElementById("pvpPlayerTeamModalClose"),
  };

  let players = [];
  let playerTeamPayload = {};
  let playerTeamPromise = null;
  let playerTeamLoadedAt = 0;
  let showTeams = false;
  let renderedTeamPromise = null;
  let rangerDataPromise = null;
  let supportDataPromise = null;
  let gearNameByCode = {};
  let rangerNameByCode = {};
  let rangerStarByCode = {};
  let rangerElementByCode = {};
  let gearStarByCode = {};
  let abilityMap = {};
  let effectMap = {};
  const effectTimers = new WeakMap();

  const modalState = {
    player: null,
    detail: null,
    teamKey: "pvpteam",
    selectedUnitIndex: -1,
  };

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function formatNumber(value) {
    const number = Number(value);
    return Number.isFinite(number)
      ? number.toLocaleString("zh-Hant", { maximumFractionDigits: 2 })
      : "-";
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return new Intl.DateTimeFormat("zh-Hant", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).format(date);
  }

  function setStatus(message = "", error = false) {
    if (!elements.status) return;
    elements.status.hidden = !message;
    elements.status.classList.toggle("error", error);
    elements.status.textContent = message;
  }

  function rankDelta(player) {
    const rank = Number(player.rank) || 0;
    const lastRank = Number(player.lastRank) || 0;
    if (!rank || !lastRank || rank === lastRank) return "";
    const delta = lastRank - rank;
    return delta > 0
      ? `<span class="pvp-rank-delta up">▲ ${delta}</span>`
      : `<span class="pvp-rank-delta down">▼ ${Math.abs(delta)}</span>`;
  }

  function levelBadgeFile(rawLevel) {
    const value = Number(rawLevel);
    if (!Number.isFinite(value)) return "";
    if (value >= 100 && value <= 198) return "level_badge_master.png";
    if (value >= 199 && value <= 297) return "level_badge_super.png";
    if (value >= 298 && value <= 396) return "level_badge_ultra.png";
    if (value >= 397 && value <= 495) return "level_badge_legend.png";
    if (value >= 496 && value <= 594) return "level_badge_superlegend.png";
    return "";
  }

  function levelHtml(rawLevel, displayLevel, nationalFlag) {
    const badgeFile = levelBadgeFile(rawLevel);
    const badge = badgeFile
      ? `<img class="pvp-level-badge" src="../../assets/level_icon/${badgeFile}" alt="" aria-hidden="true">`
      : "";
    const text = `${displayLevel ? `Lv. ${displayLevel}` : "Lv. -"}${nationalFlag ? ` · ${nationalFlag}` : ""}`;
    return `<span class="pvp-player-level-line">${badge}<span>${escapeHtml(text)}</span></span>`;
  }

  function playerName(player) {
    return player?.availableName && player?.displayName ? player.displayName : "未公開名稱";
  }

  function renderMetadata(metadata) {
    if (elements.updated) elements.updated.textContent = formatDate(metadata.generatedAtUtc);
    if (elements.league) elements.league.textContent = metadata.league || "LEGEND";
    if (elements.rankingCount) elements.rankingCount.textContent = formatNumber(metadata.rankingCount);
    if (elements.totalCount) elements.totalCount.textContent = metadata.totalCount ? formatNumber(metadata.totalCount) : "-";
  }

  function renderRows() {
    if (!elements.body) return;
    const query = elements.search?.value.trim().toLowerCase() || "";
    const filtered = players.filter((player) => !query || [
      player.displayName, player.nationalFlag, player.rank, player.score,
    ].some((value) => String(value ?? "").toLowerCase().includes(query)));

    if (!filtered.length) {
      elements.body.innerHTML = `<tr class="pvp-empty-row"><td colspan="${showTeams ? 5 : 4}">找不到符合條件的玩家。</td></tr>`;
      return;
    }

    elements.body.innerHTML = filtered.map((player) => {
      const name = playerName(player);
      return `
        <tr class="pvp-player-row" data-player-rank="${escapeHtml(player.rank)}" data-player-key="${escapeHtml(player.detailKey || "")}" tabindex="0" role="button" aria-label="${escapeHtml(window.RangerbookI18n.format("site.pvp.viewTeam",[name],`查看 ${name} 的隊伍`))}">
          <td class="pvp-rank-cell"><span class="pvp-rank-medal">${escapeHtml(player.rank)}</span>${rankDelta(player)}</td>
          <td><div class="pvp-player-main"><div><div class="pvp-player-name">${escapeHtml(name)}</div><div class="pvp-player-sub">${levelHtml(player.level, player.displayLevel, player.nationalFlag)}</div></div></div></td>
          ${showTeams ? defenseTeamCell(player) : ""}
          <td class="pvp-score">${escapeHtml(formatNumber(player.score))}</td>
          <td class="pvp-country">${escapeHtml(player.nationalFlag || "-")}</td>
        </tr>`;
    }).join("");
  }

  function defenseUnitHtml(unit) {
    const code = String(unit.unitCode || "");
    const name = rangerName(code);
    return `<span class="pvp-defense-member"><span class="pvp-defense-unit ranger-icon-portrait" title="${escapeHtml(name)}"><img class="pvp-defense-unit-image" src="${RANGER_IMAGE(code)}" alt="${escapeHtml(name)}" loading="lazy" decoding="async">${window.RangerbookUnitIcons.element(rangerElementByCode[code] || unit.unitElement)}${unitTalentCorner(unit)}</span>${unitLevelLine(unit, "pvp-defense-level")}</span>`;
  }

  // pvpteam lists defense team A first, then team B; keep that order.
  function defenseTeamCell(player) {
    const units = teamUnits(findPlayerDetail(player), "pvpteam");
    const content = units.length
      ? units.map(defenseUnitHtml).join("")
      : `<span class="pvp-defense-empty">${playerTeamLoadedAt ? "—" : ""}</span>`;
    return `<td class="pvp-defense-cell"><div class="pvp-defense-team">${content}</div></td>`;
  }

  // The team file and portraits are heavy, so nothing is requested until the player asks for them.
  async function loadDefenseTeams() {
    if (!showTeams) return;
    const request = loadPlayerTeams();
    if (request === renderedTeamPromise) return;
    const firstLoad = !renderedTeamPromise;
    if (firstLoad) setStatus("玩家隊伍資料載入中…");
    try {
      await Promise.all([request, loadRangerData()]);
      renderedTeamPromise = request;
      if (!showTeams) return;
      renderRows();
      if (firstLoad) setStatus();
    } catch (error) {
      console.error("PvP defense teams load failed", error);
      if (showTeams && firstLoad) setStatus("玩家隊伍詳細資料目前無法載入。", true);
    }
  }

  function applyShowTeams(value) {
    showTeams = value;
    if (elements.showTeams) elements.showTeams.checked = value;
    if (elements.teamHead) elements.teamHead.hidden = !value;
  }

  function normalizeUnits(value) {
    if (Array.isArray(value)) return value.filter((item) => item && typeof item === "object");
    if (!value || typeof value !== "object") return [];
    if (value.unitCode) return [value];
    return Object.keys(value)
      .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
      .flatMap((key) => normalizeUnits(value[key]));
  }

  function teamUnits(detail, teamKey) {
    return normalizeUnits(detail?.teams?.[teamKey] ?? detail?.[teamKey]);
  }

  function rangerName(code) {
    return rangerNameByCode[code] || code || "未知角色";
  }

  function starNumber(value) {
    const match = String(value ?? "").match(/\d+/);
    const star = match ? Number(match[0]) : 0;
    return Number.isInteger(star) && star >= 1 && star <= 9 ? star : 0;
  }

  function rangerStarLayer(value) {
    const raw = String(value ?? "");
    const star = starNumber(raw);
    if (!star) return "";
    if (star === 8 && /超進化|超進|ultra/i.test(raw)) return STAR_LAYER("04", star);
    if (star >= 6 && star <= 8 && /終極|究極|究進|ultimate|hyper/i.test(raw)) return STAR_LAYER("02", star);
    return STAR_LAYER("01", star);
  }

  function normalStarLayer(value) {
    const star = starNumber(value);
    return star ? STAR_LAYER("01", star) : "";
  }

  function unitTalentCorner(unit) {
    const grade = Number(unit?.talentGrade);
    if (!Number.isInteger(grade) || grade <= 0 || grade > 4) return "";
    return `<img class="pvp-player-unit-talent-corner" src="${TALENT_ICON(grade)}" alt="" title="才能解放階段 ${grade}" aria-hidden="true" decoding="async" onerror="this.remove();">`;
  }

  function unitLevel(unit) {
    const value = [unit?.level, unit?.unitLevel, unit?.unitLv, unit?.rangerLevel]
      .find((item) => item !== undefined && item !== null && item !== "");
    return value === undefined ? "-" : formatNumber(value);
  }

  // Cards show no line at all when the level is missing or invalid.
  function unitLevelLine(unit, className) {
    const level = Number([unit?.level, unit?.unitLevel, unit?.unitLv, unit?.rangerLevel]
      .find((item) => item !== undefined && item !== null && item !== ""));
    return Number.isInteger(level) && level > 0 ? `<span class="${className}">Lv. ${level}</span>` : "";
  }

  function equipmentObject(unit, slot) {
    const map = unit?.equipMap && typeof unit.equipMap === "object"
      ? unit.equipMap
      : (unit?.equipment && typeof unit.equipment === "object" ? unit.equipment : {});
    const value = map?.[slot];
    return value && typeof value === "object" ? value : null;
  }

  function equipmentCode(unit, slot) {
    const value = equipmentObject(unit, slot) ?? unit?.equipMap?.[slot] ?? unit?.equipment?.[slot];
    if (!value) return NONE_CODE;
    if (typeof value === "string") return value || NONE_CODE;
    return String(value.equipItemCode || value.itemCode || value.code || NONE_CODE);
  }

  function teamStarImage(src, className) {
    return src
      ? `<img class="${className}" src="${src}" alt="" aria-hidden="true" decoding="async" onerror="this.remove();">`
      : `<span class="${className}-space" aria-hidden="true"></span>`;
  }

  function teamEquipmentSlot(unit, slot) {
    const code = equipmentCode(unit, slot);
    const isNone = !code || code === NONE_CODE;
    const name = isNone ? "未裝備" : (gearNameByCode[code] || code);
    const starSrc = isNone ? "" : normalStarLayer(gearStarByCode[code]);
    const icon = isNone
      ? `<span class="pvp-player-unit-equipment-image pvp-player-unit-equipment-empty" aria-hidden="true">—</span>`
      : `<img class="pvp-player-unit-equipment-image" src="${GEAR_ICON(code)}" alt="" decoding="async" onerror="this.remove();">`;
    return `<span class="pvp-player-unit-equipment-slot" title="${escapeHtml(SLOT_LABELS[slot])}：${escapeHtml(name)}">${icon}${teamStarImage(starSrc, "pvp-player-unit-equipment-star")}${isNone ? "" : window.RangerbookPlayerEquipment.upgradeBadge(equipmentObject(unit, slot))}</span>`;
  }

  function advancedEffectName(unit, slot) {
    return window.RangerbookPlayerEquipment.effectText(equipmentObject(unit, slot), effectMap);
  }

  function equipmentItem(unit, slot) {
    const code = equipmentCode(unit, slot);
    const isNone = !code || code === NONE_CODE;
    const name = isNone ? "未裝備" : (gearNameByCode[code] || code);
    const effect = isNone ? "" : advancedEffectName(unit, slot);
    const icon = isNone
      ? `<span class="pvp-player-equipment-empty-icon" aria-hidden="true">—</span>`
      : `<span class="pvp-player-unit-equipment-slot pvp-player-equipment-detail-slot"><img class="pvp-player-unit-equipment-image" src="${GEAR_ICON(code)}" alt="" decoding="async" onerror="this.remove();">${teamStarImage(normalStarLayer(gearStarByCode[code]), "pvp-player-unit-equipment-star")}${window.RangerbookPlayerEquipment.upgradeBadge(equipmentObject(unit, slot))}</span>`;
    return `<div class="pvp-player-equipment-item" data-slot="${slot}" data-effect="${escapeHtml(effect)}">${icon}<div><span>${escapeHtml(SLOT_LABELS[slot])}</span><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong></div></div>`;
  }

  function abilityInfo(unit) {
    const code = String(unit?.awakeAbilityCode || "").trim();
    if (!code || code === NONE_CODE) return { name: "未設定覺醒能力", icon: "" };
    const info = abilityMap[code] || {};
    return { name: window.RangerbookI18n?.display?.(info,"nameKey",info["名稱"] || code) || info["名稱"] || code, icon: info.icon || String(unit?.awakeAbilityIcon || "").trim() };
  }

  function talentInfo(unit) {
    const raw = unit?.talentGrade;
    if (raw === undefined || raw === null || raw === "") return { name: "才能解放狀態無資料", icon: "", badge: "?" };
    const grade = Number(raw);
    if (!Number.isInteger(grade) || grade < 0 || grade > 4) return { name: `才能解放階段 ${raw}`, icon: "", badge: String(raw) };
    return { name: grade === 0 ? "未解放才能" : `才能解放階段 ${grade}`, icon: TALENT_ICON(grade), badge: String(grade) };
  }

  function extraDetailItem(label, value, icon = "", badge = "") {
    const iconHtml = icon
      ? `<img class="pvp-player-extra-icon" src="${icon}" alt="" decoding="async" onerror="this.remove();">`
      : `<span class="pvp-player-extra-icon pvp-player-extra-icon-empty" aria-hidden="true">${escapeHtml(badge || "—")}</span>`;
    return `<div class="pvp-player-extra-item" data-detail-label="${escapeHtml(label)}">${iconHtml}<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div></div>`;
  }

  function hideEffect(item) {
    const timer = effectTimers.get(item);
    if (timer) window.clearTimeout(timer);
    effectTimers.delete(item);
    item.querySelector(".pvp-player-equipment-effect")?.remove();
  }

  function showEffect(item) {
    const text = item.dataset.effect || "";
    hideEffect(item);
    if (!text) return;
    const body = item.querySelector(":scope > div");
    if (!body) return;
    const effect = document.createElement("span");
    effect.className = "pvp-player-equipment-effect";
    effect.textContent = `${window.RangerbookPlayerEquipment.label()}：${text}`;
    effect.style.display = "block";
    effect.style.marginTop = "0.2rem";
    effect.style.fontSize = "0.78rem";
    effect.style.fontWeight = "700";
    effect.style.lineHeight = "1.35";
    effect.style.whiteSpace = "normal";
    body.appendChild(effect);
    effectTimers.set(item, window.setTimeout(() => hideEffect(item), EFFECT_VISIBLE_MS));
  }

  function renderUnitDetail(unit) {
    const target = document.getElementById("pvpPlayerUnitDetail");
    if (!target) return;
    if (!unit) {
      target.innerHTML = `<div class="pvp-player-unit-detail-empty">點擊左側角色查看等級、Leonard 點數、覺醒能力、解放才能與裝備。</div>`;
      return;
    }
    const code = String(unit.unitCode || "");
    const leonardPoint = unit.leonardPoint === undefined || unit.leonardPoint === null || unit.leonardPoint === ""
      ? "-" : formatNumber(unit.leonardPoint);
    const ability = abilityInfo(unit);
    const talent = talentInfo(unit);
    const abilityCode = String(unit?.awakeAbilityCode || "").trim();
    const abilityIcon = !abilityCode || abilityCode === NONE_CODE ? NO_AWAKE_ICON : (ability.icon ? ABILITY_ICON(ability.icon) : "");
    target.innerHTML = `
      <div class="pvp-player-unit-detail-card">
        <div class="pvp-player-unit-detail-head">
          <span class="pvp-player-detail-portrait ranger-icon-portrait"><img src="${RANGER_IMAGE(code)}" alt="" decoding="async" onerror="this.remove();">${window.RangerbookUnitIcons.element(rangerElementByCode[code] || unit.unitElement)}</span>
          <div><strong>${escapeHtml(rangerName(code))}</strong><span>等級：Lv. ${escapeHtml(unitLevel(unit))}</span></div>
        </div>
        <div class="pvp-player-extra-list">
          ${extraDetailItem("Leonard 點數", leonardPoint, LEONARD_ICON, "L")}
          ${extraDetailItem("覺醒能力", ability.name, abilityIcon)}
          ${extraDetailItem("解放才能", talent.name, talent.icon, talent.badge)}
        </div>
        <div class="pvp-player-equipment-list">
          ${equipmentItem(unit, "WEAPON")}${equipmentItem(unit, "ARMOR")}${equipmentItem(unit, "ACC")}
        </div>
      </div>`;
  }

  function renderTeamGrid() {
    const target = document.getElementById("pvpPlayerTeamGrid");
    if (!target) return;
    const units = teamUnits(modalState.detail, modalState.teamKey);
    modalState.selectedUnitIndex = -1;
    if (!units.length) {
      target.innerHTML = `<div class="pvp-player-team-empty">這個隊伍目前沒有可顯示的角色資料。</div>`;
      renderUnitDetail(null);
      return;
    }
    target.innerHTML = units.map((unit, index) => {
      const code = String(unit.unitCode || "");
      const rangerStar = rangerStarLayer(rangerStarByCode[code]);
      return `<button class="pvp-player-unit-button pvp-player-unit-button--level" type="button" data-unit-index="${index}" title="${escapeHtml(rangerName(code))}">
        <span class="pvp-player-unit-image-wrap ranger-icon-portrait"><img class="pvp-player-unit-image" src="${RANGER_IMAGE(code)}" alt="" decoding="async" onerror="this.remove();">${window.RangerbookUnitIcons.element(rangerElementByCode[code] || unit.unitElement)}${unitTalentCorner(unit)}${teamStarImage(rangerStar, "pvp-player-unit-star")}</span>
        <span class="pvp-player-unit-equipment-row">${teamEquipmentSlot(unit, "WEAPON")}${teamEquipmentSlot(unit, "ARMOR")}${teamEquipmentSlot(unit, "ACC")}</span>
        <span class="pvp-player-unit-name">${escapeHtml(rangerName(code))}</span>
        ${unitLevelLine(unit, "pvp-player-unit-level")}
      </button>`;
    }).join("");
    renderUnitDetail(null);
  }

  function renderModal() {
    if (!elements.modalContent || !modalState.player || !modalState.detail) return;
    const player = modalState.player;
    const options = TEAM_OPTIONS.map(([value, label]) => `<option value="${value}" ${value === modalState.teamKey ? "selected" : ""}>${escapeHtml(label)}</option>`).join("");
    elements.modalContent.innerHTML = `
      <header class="pvp-player-team-header" data-player-rank="${escapeHtml(player.rank)}">
        <h2 id="pvpPlayerTeamModalTitle">${escapeHtml(playerName(player))}</h2>
        <p>排名 #${escapeHtml(player.rank)} · ${escapeHtml(formatNumber(player.score))} 分</p>
        <div class="pvp-player-team-toolbar"><label><span>顯示隊伍</span><select id="pvpPlayerTeamSelect">${options}</select></label></div>
      </header>
      <div class="pvp-player-team-layout">
        <section class="pvp-player-team-pane"><h3>隊伍角色</h3><div id="pvpPlayerTeamGrid" class="pvp-player-team-grid"></div></section>
        <aside class="pvp-player-unit-detail"><h3>角色詳細資料</h3><div id="pvpPlayerUnitDetail"></div></aside>
      </div>`;
    renderTeamGrid();
  }

  function findPlayerDetail(player) {
    const source = playerTeamPayload?.players;
    if (!source) return null;
    if (Array.isArray(source)) {
      if (player.detailKey) {
        const byKey = source.find((item) => String(item?.detailKey || "") === String(player.detailKey));
        if (byKey) return byKey;
      }
      // Ranks can move between the two files, so never match a keyed player by rank.
      if (player.detailKey) return null;
      return source.find((item) => Number(item?.rank) === Number(player.rank)) || null;
    }
    if (typeof source === "object") {
      if (player.detailKey) return source[player.detailKey] || null;
      return Object.values(source).find((item) => Number(item?.rank) === Number(player.rank)) || null;
    }
    return null;
  }

  function parseEffectMap(data) {
    if (Array.isArray(data)) {
      return Object.fromEntries(data
        .filter((row) => row && row.attrNo !== undefined)
        .map((row) => [String(row.attrNo), String(row["效果名稱"] || row.name || row.label || row.attrNo)]));
    }
    return data && typeof data === "object" ? data : {};
  }

  function preloadTalentIcons() {
    for (let grade = 0; grade <= 4; grade += 1) {
      const image = new Image();
      image.src = TALENT_ICON(grade);
    }
  }

  function loadPlayerTeams() {
    if (playerTeamLoadedAt && Date.now() - playerTeamLoadedAt >= TEAM_REFRESH_MS) {
      playerTeamPromise = null;
      playerTeamLoadedAt = 0;
    }
    if (playerTeamPromise) return playerTeamPromise;
    const request = fetch(PLAYER_TEAMS_URL).then(async (res) => {
      if (!res.ok) throw new Error(`player_teams HTTP ${res.status}`);
      // The league switcher already parses this large file; reuse its result.
      const payload = await window.RANGERBOOK_PVP_PLAYER_TEAMS_DATA_PROMISE || await res.json();
      playerTeamPayload = payload && typeof payload === "object" ? payload : {};
      playerTeamLoadedAt = Date.now();
      return playerTeamPayload;
    }).catch((error) => {
      if (playerTeamPromise === request) playerTeamPromise = null;
      throw error;
    });
    playerTeamPromise = request;
    return request;
  }

  function loadRangerData() {
    if (rangerDataPromise) return rangerDataPromise;
    rangerDataPromise = fetch(RANGER_DATA_URL).then((res) => res.ok ? res.json() : []).catch(() => ([])).then((rangerRows) => {
      rangerNameByCode = Object.fromEntries((Array.isArray(rangerRows) ? rangerRows : [])
        .map((row) => [String(row?.id || row?.ranger_id || ""), String(row?.name || row?.["Ranger名稱"] || row?.id || row?.ranger_id || "")])
        .filter(([code]) => code));
      rangerElementByCode = Object.fromEntries((Array.isArray(rangerRows) ? rangerRows : [])
        .map(row => [String(row?.id || row?.ranger_id || ""), row?.__v2?.elementType || row?.elementType || row?.["屬性"] || row?.element]));
      rangerStarByCode = Object.fromEntries((Array.isArray(rangerRows) ? rangerRows : [])
        .map((row) => [String(row?.id || row?.ranger_id || ""), String(row?.star || row?.["Ranger星數"] || "")])
        .filter(([code]) => code));
    });
    return rangerDataPromise;
  }

  function loadSupportData() {
    if (supportDataPromise) return supportDataPromise;
    supportDataPromise = Promise.all([
      loadRangerData(),
      fetch(ID_DICT_URL).then((res) => res.ok ? res.json() : {}).catch(() => ({})),
      fetch(GEAR_DATA_URL).then((res) => res.ok ? res.json() : []).catch(() => ([])),
      fetch(ABILITY_DATA_URL).then((res) => res.ok ? res.json() : {}).catch(() => ({})),
      fetch(EFFECT_DICT_URL).then((res) => res.ok ? res.json() : {}).catch(() => ({})),
    ]).then(([, idDict, gearRows, abilityRows, effectRows]) => {
      gearNameByCode = Object.fromEntries(Object.entries(idDict || {}).map(([name, code]) => [String(code), String(name)]));
      gearStarByCode = Object.fromEntries((Array.isArray(gearRows) ? gearRows : [])
        .map((row) => [String(row?.id || row?.gear_id || row?.code || ""), String(row?.["裝備星級"] || row?.["星數"] || row?.star || "")])
        .filter(([code]) => code));
      abilityMap = abilityRows && typeof abilityRows === "object" ? abilityRows : {};
      effectMap = parseEffectMap(effectRows);
    }).catch((error) => {
      supportDataPromise = null;
      throw error;
    });
    return supportDataPromise;
  }

  async function openPlayerModal(player) {
    if (!elements.modal || !elements.modalContent) return;
    modalState.player = player;
    modalState.detail = null;
    modalState.teamKey = "pvpteam";
    modalState.selectedUnitIndex = -1;
    elements.modal.hidden = false;
    document.body.classList.add("modal-open");
    elements.modalContent.innerHTML = `<div class="pvp-status">玩家隊伍資料載入中…</div>`;
    try {
      await Promise.all([loadPlayerTeams(), loadSupportData()]);
      const detail = findPlayerDetail(player);
      if (!detail) {
        elements.modalContent.innerHTML = `<header class="pvp-player-team-header" data-player-rank="${escapeHtml(player.rank)}"><h2 id="pvpPlayerTeamModalTitle">${escapeHtml(playerName(player))}</h2><p>排名 #${escapeHtml(player.rank)} · ${escapeHtml(formatNumber(player.score))} 分</p></header><div class="pvp-player-unit-detail-empty">這名玩家的隊伍詳細資料尚未產生，請等待下一次完整 PvP 資料更新。</div>`;
        return;
      }
      modalState.detail = detail;
      renderModal();
    } catch (error) {
      console.error("PvP player team detail load failed", error);
      elements.modalContent.innerHTML = `<div class="pvp-status error">玩家隊伍詳細資料目前無法載入。</div>`;
    }
  }

  function closePlayerModal() {
    if (!elements.modal) return;
    elements.modal.hidden = true;
    document.body.classList.remove("modal-open");
    modalState.player = null;
    modalState.detail = null;
    modalState.selectedUnitIndex = -1;
  }

  async function load() {
    setStatus("排行榜資料載入中…");
    try {
      const response = await fetch(`${DATA_URL}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      players = Array.isArray(data.players) ? data.players : [];
      renderMetadata(data.metadata || {});
      renderRows();
      setStatus();
      loadDefenseTeams();
    } catch (error) {
      console.error("PvP leaderboard load failed", error);
      setStatus("排行榜資料尚未產生，或目前無法載入。", true);
      if (elements.body) elements.body.innerHTML = "";
    }
  }

  elements.search?.addEventListener("input", renderRows);
  elements.showTeams?.addEventListener("change", () => {
    applyShowTeams(elements.showTeams.checked);
    try { localStorage.setItem(SHOW_TEAMS_KEY, showTeams ? "1" : "0"); } catch (_) { /* Storage is optional. */ }
    if (!players.length) return;
    renderRows();
    setStatus();
    loadDefenseTeams();
  });
  elements.body?.addEventListener("click", (event) => {
    const row = event.target.closest(".pvp-player-row[data-player-rank]");
    if (!row) return;
    const player = players.find((item) => Number(item.rank) === Number(row.dataset.playerRank));
    if (player) openPlayerModal(player);
  });
  elements.body?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const row = event.target.closest(".pvp-player-row[data-player-rank]");
    if (!row) return;
    event.preventDefault();
    const player = players.find((item) => Number(item.rank) === Number(row.dataset.playerRank));
    if (player) openPlayerModal(player);
  });
  elements.modalContent?.addEventListener("change", (event) => {
    if (event.target.id !== "pvpPlayerTeamSelect") return;
    modalState.teamKey = event.target.value || "pvpteam";
    renderTeamGrid();
  });
  elements.modalContent?.addEventListener("click", (event) => {
    const equipment = event.target.closest(".pvp-player-equipment-item");
    if (equipment) {
      showEffect(equipment);
      return;
    }
    const button = event.target.closest("[data-unit-index]");
    if (!button || !modalState.detail) return;
    const index = Number(button.dataset.unitIndex);
    const unit = teamUnits(modalState.detail, modalState.teamKey)[index];
    if (!unit) return;
    modalState.selectedUnitIndex = index;
    elements.modalContent.querySelectorAll(".pvp-player-unit-button").forEach((item) => {
      item.classList.toggle("is-selected", item === button);
    });
    renderUnitDetail(unit);
  });
  elements.modalClose?.addEventListener("click", closePlayerModal);
  elements.modal?.querySelector("[data-pvp-player-modal-close]")?.addEventListener("click", closePlayerModal);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && elements.modal && !elements.modal.hidden) closePlayerModal();
  });

  let savedShowTeams = false;
  try { savedShowTeams = localStorage.getItem(SHOW_TEAMS_KEY) === "1"; } catch (_) { /* Storage is optional. */ }
  applyShowTeams(savedShowTeams);
  preloadTalentIcons();
  load();
  window.setInterval(load, REFRESH_MS);
})();

