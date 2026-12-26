(() => {
  const display = (record, field, value) => window.RangerbookI18n?.display?.(record,field,value) ?? value;
  const currentScript = document.currentScript;
  const scriptBaseUrl = currentScript?.src || window.location.href;
  const path = window.location.pathname;
  const rootPath = path.includes("/rangerbook/") ? "/rangerbook/" : "/";
  const prettyDetailMatch = path.match(/^(?:\/rangerbook)?\/ranger\/ranger\/([^/]+)\/?$/);

  if (prettyDetailMatch) {
    const rangerId = decodeURIComponent(prettyDetailMatch[1]);
    window.location.replace(`${rootPath}ranger/ranger/?detail=${encodeURIComponent(rangerId)}`);
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const detailId = (params.get("detail") || "").trim();
  const isDetailPage = Boolean(detailId);
  window.__RANGER_DETAIL_MODE__ = isDetailPage;

  const DATA_URL = "../res/Rangers_data.json";
  const ABILITY_DATA_URL = "../res/%E8%83%BD%E5%8A%9B.json";
  const RANGER_IMAGE = (id) => `https://rangers.lerico.net/res/${encodeURIComponent(id)}/${encodeURIComponent(id)}-thum.png`;
  const ABILITY_ICON = (icon) => `https://rangers.lerico.net/res/ability_icon/${encodeURIComponent(icon)}`;
  const SKILL_ICON = (icon) => `https://rangers.lerico.net/res/skill_icon/${encodeURIComponent(icon)}`;
  const TLT_ICON = (index) => `../assets/tlt_icon/tlt${index}.png`;
  const ANIMATION_META_BASE = "https://res.warmycat.com/animation_meta/";
  const ANIMATION_INDEX_URL = `${ANIMATION_META_BASE}index.json`;
  const RESPAWN_MIN_SECONDS = 1.3;
  const GENERAL_RESPAWN_DECREASE_RATES = [0, 0.20, 0.30, 0.40, 0.50];
  const EVOLVED_RESPAWN_DECREASE_RATES = [
    0, 0.01, 0.02, 0.03, 0.05, 0.07, 0.09, 0.12, 0.15, 0.18, 0.20,
    0.22, 0.24, 0.26, 0.28, 0.30, 0.33, 0.36, 0.40, 0.45, 0.50
  ];
  const STAT_GROWTH = [
    { label: "體力", base: "體力", normal: "hpIncreaseAmount", max: "hpIncreaseAmountMax" },
    { label: "物理攻擊力", base: "物理攻擊力", normal: "attackIncreaseAmount", max: "attackIncreaseAmountMax" },
    { label: "魔法攻擊力", base: "魔法攻擊力", normal: "specialAttackDelta", max: "specialAttackDeltaMax" },
    { label: "物理防禦力", base: "物理防禦力", normal: "generalDefenceDelta", max: "generalDefenceDeltaMax" },
    { label: "魔法防禦力", base: "魔法防禦力", normal: "specialDefenceDelta", max: "specialDefenceDeltaMax" }
  ];
  const TAG_CLASS_MAP = new Map([
    ["力量型", "tag-type-power"],
    ["敏捷型", "tag-type-agility"],
    ["智慧型", "tag-type-intelligence"],
    ["火", "tag-element-fire"],
    ["水", "tag-element-water"],
    ["木", "tag-element-wood"],
    ["光", "tag-element-light"],
    ["暗", "tag-element-dark"],
    ["火屬性", "tag-element-fire"],
    ["水屬性", "tag-element-water"],
    ["木屬性", "tag-element-wood"],
    ["光屬性", "tag-element-light"],
    ["暗屬性", "tag-element-dark"]
  ]);

  const state = {
    rows: [],
    filtered: [],
    abilityMap: {},
    selectedId: "",
    preview: false,
    page: 1,
    pageSize: 60,
    abilityIcons: {},
    sizeFaces: [],
    animationIndexPromise: null,
    animationMetaCache: new Map(),
    selectedLevels: new Map()
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    search: $("rangerSearchInput"),
    star: $("starFilter"),
    type: $("typeFilter"),
    element: $("elementFilter"),
    special: $("specialFilter"),
    skillEffect: $("skillEffectFilter"),
    skillTrigger: $("skillTriggerFilter"),
    abilityEffect: $("abilityEffectFilter"),
    talentCondition: $("talentConditionFilter"),
    talentEffect: $("talentEffectFilter"),
    advancedToggle: $("rangerAdvancedToggleBtn"),
    advancedFilters: $("rangerAdvancedFilters"),
    reset: $("rangerResetBtn"),
    count: $("rangerResultCount"),
    list: $("rangerList"),
    modal: $("rangerModal"),
    modalContent: $("rangerModalContent"),
    close: $("rangerModalCloseBtn")
  };
  const modalPanel = els.modal?.querySelector(".modal-panel");
  let detailPage = null;

  function rawText(value) {
    if (value === null || value === undefined) return "";
    return typeof value === "string" ? value : String(value);
  }

  function text(value) {
    return rawText(value).replaceAll("\\n", "\n").trim();
  }

  function html(value) {
    return rawText(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function isNone(value) {
    const normalized = text(value);
    return !normalized || normalized === "無" || normalized === "(無)" || normalized === "-";
  }

  function isYes(value) {
    return value === true || value === 1 || ["是", "true", "1", "yes", "y"].includes(text(value).toLowerCase());
  }

  function num(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    const parsed = Number(rawText(value).replaceAll(",", ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function numericValue(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    const match = text(value).replaceAll(",", "").match(/-?\d+(?:\.\d+)?/);
    if (!match) return null;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function fmt(value) {
    if (typeof value === "number") return value.toLocaleString("zh-Hant");
    const parsed = num(value);
    return parsed ? parsed.toLocaleString("zh-Hant") : html(value || "-");
  }

  function formatCalculatedNumber(value) {
    if (!Number.isFinite(value)) return "-";
    return value.toLocaleString("zh-Hant", { maximumFractionDigits: 3 });
  }

  function formatRespawnTime(value) {
    if (!Number.isFinite(value)) return "-";
    return `${value.toLocaleString("zh-Hant", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 3
    })}秒`;
  }

  function getId(ranger) {
    return text(ranger?.ranger_id || ranger?.unitCode || ranger?.id || "");
  }

  function getName(ranger) {
    const original = text(ranger?.["Ranger名稱"]) || getId(ranger) || "未命名角色";
    return window.RangerbookI18n?.unitName(getId(ranger), original) || original;
  }

  function attackValue(ranger) {
    return num(ranger?.["物理攻擊力"]) + num(ranger?.["魔法攻擊力"]);
  }

  function parseDate(value) {
    const parts = text(value).replaceAll("-", "/").split("/").map(Number);
    if (parts.length < 3 || parts.some(Number.isNaN)) return 0;
    return new Date(parts[0], parts[1] - 1, parts[2]).getTime() || 0;
  }

  function detailUrl(id) {
    return `${rootPath}ranger/ranger/${encodeURIComponent(id)}`;
  }

  function animationMetaUrl(metaPath, unitId) {
    const raw = text(metaPath);
    const filename = raw ? raw.split("/").pop() : `${unitId}.json`;
    return `${ANIMATION_META_BASE}${encodeURIComponent(filename)}`;
  }

  function loadAnimationIndex() {
    if (!state.animationIndexPromise) {
      state.animationIndexPromise = fetch(ANIMATION_INDEX_URL)
        .then((response) => response.ok ? response.json() : null)
        .catch(() => null);
    }
    return state.animationIndexPromise;
  }

  async function loadAnimationMeta(unitId) {
    if (!unitId) return null;
    if (state.animationMetaCache.has(unitId)) return state.animationMetaCache.get(unitId);
    const index = await loadAnimationIndex();
    const metaPath = index?.units?.[unitId]?.meta;
    if (!metaPath) {
      state.animationMetaCache.set(unitId, null);
      return null;
    }
    const meta = await fetch(animationMetaUrl(metaPath, unitId))
      .then((response) => response.ok ? response.json() : null)
      .catch(() => null);
    state.animationMetaCache.set(unitId, meta);
    return meta;
  }

  function startupSeconds(animationMeta, skillIndex) {
    const key = skillIndex === 0 ? "skill_1" : "skill_2";
    const seconds = Number(animationMeta?.startup?.[key]?.seconds || 0);
    return seconds ? `${seconds.toFixed(2)}秒` : "-";
  }

  function getSkill(ranger, key) {
    const value = ranger?.[key];
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  }

  // One entry per skill effect, with the trigger target of the skill it belongs to.
  function skillEntries(ranger) {
    return ["技能1", "技能2"].flatMap((key) => {
      const skill = getSkill(ranger, key);
      const group = Array.isArray(skill?.["技能組"]) ? skill["技能組"] : [];
      // Rear triggers also carry a range multiplier: 後方敵人（倍率:1.5倍）.
      const trigger = text(skill?.["觸發基準"]).split("（")[0];
      return group.map((effect) => ({ effect: text(effect?.["效果"]), trigger })).filter(({ effect }) => !isNone(effect));
    });
  }

  function skillEffects(ranger) {
    return skillEntries(ranger).map(({ effect }) => effect);
  }

  // Same order and length as skillEffects.
  function skillTriggers(ranger) {
    return skillEntries(ranger).map(({ trigger }) => trigger);
  }

  function abilityEffects(ability) {
    if (!ability || typeof ability !== "object") return [];
    return Object.entries(ability)
      .filter(([key, value]) => key.startsWith("觸發效果") && value && typeof value === "object")
      .sort(([a], [b]) => {
        const first = a === "觸發效果" ? 1 : Number(a.replace("觸發效果", "")) || 999;
        const second = b === "觸發效果" ? 1 : Number(b.replace("觸發效果", "")) || 999;
        return first - second;
      })
      .map(([, value]) => value);
  }

  function parseAbility(value, fallbackCode = "") {
    if (Array.isArray(value)) return value.flatMap((entry) => parseAbility(entry, fallbackCode));
    if (isNone(value)) return [];
    const code = typeof value === "object"
      ? text(value.abilityCode || value["abilityCode"] || value.code || fallbackCode)
      : text(fallbackCode);
    const detail = code ? state.abilityMap[code] : null;
    const name = typeof value === "object"
      ? text(value["能力"] || value["名稱"] || value["能力名稱"] || value.name)
      : text(value);
    const displayName = name || text(detail?.["名稱"]) || code;
    const icon = (typeof value === "object" ? text(value.icon) : "") || text(detail?.icon);
    return displayName && displayName !== "無" && displayName !== "(無)"
      ? [{ name: displayName, code, icon, detail }]
      : [];
  }

  function normalAbilities(ranger) {
    return [
      ...parseAbility(ranger?.["能力1"], ranger?.abilityCode),
      ...parseAbility(ranger?.["能力2"], ranger?.abilityCode2)
    ];
  }

  function awakeAbilities(ranger) {
    return parseAbility(ranger?.["覺醒能力"], ranger?.awakeAbilityCode || ranger?.["覺醒能力Code"] || "");
  }

  function allAbilities(ranger) {
    return [...normalAbilities(ranger), ...awakeAbilities(ranger)];
  }

  function abilityFilterValues(ranger) {
    return allAbilities(ranger).map((ability) => ability.name).filter((value) => !isNone(value));
  }

  // Filter options are ability names; a few names cover several codes, so the first icon wins.
  function abilityIconMap(rangers) {
    const icons={};
    for(const {name,icon} of rangers.flatMap(allAbilities))if(icon && !icons[name])icons[name]=icon;
    return icons;
  }

  function talentSearchCategories(ranger) {
    const talents=ranger?.["才能"];
    const mains=[talents?.["主要才能"],talents?.["主要才能2"]].filter(Boolean);
    const conditions=mains.map(m=>text(m["條件搜尋分類"])).filter(v=>!isNone(v));
    const effects=mains.flatMap(m=>Array.isArray(m["增益效果"])?m["增益效果"].map(e=>text(e?.["效果搜尋分類"])):[]).filter(v=>!isNone(v));
    return {conditions,effects};
  }

  function searchFields(ranger) {
    const skills = ["技能1", "技能2"].flatMap((key) => {
      const skill = getSkill(ranger, key);
      return skill
        ? [
            skill["技能名稱"], skill["技能敘述"], skill["發動機率"], skill["觸發基準"],
            skill["技能冷卻時間"], skill["前搖時間"],
            ...(Array.isArray(skill["技能組"]) ? skill["技能組"].flatMap((effect) => Object.values(effect)) : [])
          ]
        : [ranger?.[key]];
    });
    const abilities = allAbilities(ranger).flatMap((ability) => [
      ability.name,
      ability.code,
      ability.detail?.["名稱"],
      ability.detail?.["敘述"],
      ...abilityEffects(ability.detail).flatMap((effect) => Object.values(effect))
    ]);
    const talent = talentSearchCategories(ranger);
    return [
      getName(ranger), ranger?.["Ranger名稱"], getId(ranger), ranger?.["角色敘述"], ranger?.["登場時間"], ranger?.["Ranger星數"],
      ranger?.["類型"], ranger?.["屬性"], ranger?.["命中率"], ranger?.["技能命中率"],
      ...talent.conditions, ...talent.effects, ...abilities, ...skills
    ].map(rawText);
  }

  function searchText(value) {
    return (value+" "+(window.RangerbookI18n?.uiText(value)||value)).toLowerCase();
  }
  function searchBlob(ranger) {
    return searchFields(ranger).map(searchText).join(" ");
  }

  // Build-time entry point. Share the exact field selection and filters with the fallback.
  if (typeof module !== "undefined" && module.exports) {
    module.exports.searchRecords = (rows,abilities) => {
      state.abilityMap=abilities;
      return rows.map(ranger=>({id:getId(ranger),fields:searchFields(ranger).slice(1),
        skills:skillEffects(ranger),triggers:skillTriggers(ranger),abilities:abilityFilterValues(ranger),
        talent:talentSearchCategories(ranger),hasTalent:!isNone(ranger["才能"])}));
    };
    module.exports.abilityIcons = abilityIconMap;
    return;
  }

  async function installIndex() {
    const index=await window.RangerbookV2.searchIndex();
    await window.RangerbookI18n?.ready;
    const byId=new Map(index.records.map(record=>[record.id,record]));
    const words=index.words.map(searchText);
    const rows=state.rows.map(row=>{
      const record=byId.get(getId(row.ranger));
      if(!record)throw Error("Missing Ranger search record");
      return {...row,record,search:searchText(getName(row.ranger))+" "+record.fields.map(i=>words[i]).join(" ")};
    });
    state.abilityIcons=index.abilityIcons || {};
    fillSelect(els.skillEffect,rows.flatMap(x=>x.record.skills),"技能效果");
    fillSelect(els.abilityEffect,rows.flatMap(x=>x.record.abilities),"能力");
    fillSelect(els.talentCondition,rows.flatMap(x=>x.record.talent.conditions),"才能條件");
    fillSelect(els.talentEffect,rows.flatMap(x=>x.record.talent.effects),"才能效果");
    state.rows=rows;
    if(els.advancedToggle){els.advancedToggle.disabled=false;els.advancedToggle.removeAttribute("aria-busy");}
    if(els.special)els.special.disabled=false;
    if(els.search?.value || els.special?.value)applyFilters(false);
    else state.filtered=rows;
  }

  function valueText(value) {
    if (value === null || value === undefined) return "";
    if (typeof value !== "object") return text(value);
    if (Array.isArray(value)) return value.map(valueText).filter(Boolean).join("、");
    return Object.entries(value)
      .filter(([key, child]) => !text(key).includes("搜尋分類") && !isNone(child))
      .map(([key, child]) => {
        const rendered = valueText(child);
        return rendered ? (/^\d+$/.test(text(key)) ? rendered : `${text(key)}${rendered}`) : "";
      })
      .filter(Boolean)
      .join("、");
  }

  function getExactValue(object, keys) {
    if (!object || typeof object !== "object") return undefined;
    const entries = Object.entries(object);
    for (const wanted of keys) {
      const found = entries.find(([key]) => text(key) === wanted);
      if (found) return found[1];
    }
    return undefined;
  }

  function getFirstText(object, keys) {
    if (!object || typeof object !== "object") return "";
    for (const key of keys) if (!isNone(object[key])) return object[key];
    const found = Object.entries(object)
      .find(([key, value]) => keys.some((wanted) => text(key).includes(wanted)) && !isNone(value));
    return found ? found[1] : "";
  }

  function splitRows(value) {
    return valueText(value).split(/\n+/).map((row) => row.trim()).filter(Boolean);
  }

  function conditionKeyOrder(key) {
    const normalized = text(key);
    if (normalized === "條件" || normalized === "觸發條件") return 1;
    const match = normalized.match(/^(?:條件|觸發條件)(\d+)$/);
    return match ? Number(match[1]) : 9999;
  }

  function isMainTalentConditionKey(key) {
    return /^(?:條件|觸發條件)\d*$/.test(text(key));
  }

  function collectMainTalentConditions(content) {
    if (!content || typeof content !== "object" || Array.isArray(content)) return [];
    return Object.entries(content)
      .filter(([key, value]) => isMainTalentConditionKey(key) && !isNone(value))
      .sort(([a], [b]) => conditionKeyOrder(a) - conditionKeyOrder(b))
      .flatMap(([, value]) => splitRows(value));
  }

  function parseMainTalentEffects(value, fallbackProbability = "-") {
    if (isNone(value)) return [];
    if (Array.isArray(value)) return value.flatMap((entry) => parseMainTalentEffects(entry, fallbackProbability));
    if (typeof value === "object" && value !== null) {
      const probability = valueText(getExactValue(value, ["觸發機率", "發動機率", "機率"])) || fallbackProbability || "-";
      const effect = valueText(getExactValue(value, ["效果", "增益效果", "內容", "文字", "名稱"]));
      return effect ? [{ probability, effect }] : [];
    }
    return splitRows(value).map((effect) => ({ probability: fallbackProbability || "-", effect }));
  }

  function fillSelect(select, values, label = "") {
    if (!select) return;
    const selected=select.value;
    const unique = [...new Set(values.map(text).filter((value) => !isNone(value)))]
      .sort((a, b) => a.localeCompare(b, "zh-Hant"));
    const sourceLabel = label ? `全部${label}` : "全部";
    const knownLabel = window.RangerbookI18n.uiText(sourceLabel);
    const first = knownLabel !== sourceLabel || !label ? knownLabel
      : window.RangerbookI18n.format("site.ranger.allFilter",[window.RangerbookI18n.uiText(label)],sourceLabel);
    select.innerHTML = `<option value="">${html(first)}</option>`
      + unique.map((value) => `<option value="${html(value)}">${html(value)}</option>`).join("");
    if(unique.includes(selected))select.value=selected;
  }

  function checkedValues(group) {
    return [...(group?.querySelectorAll('input[type="checkbox"]:checked') || [])].map(input=>input.value);
  }

  function fillChecks(group, values) {
    if(!group)return;
    const selected=new Set(checkedValues(group));
    // "無" is a real element category for early Rangers, not a missing value.
    const unique=[...new Set(values.map(text).filter(value=>value && value!=='-'))].sort((a,b)=>a.localeCompare(b,'zh-Hant'));
    const existing=[...group.querySelectorAll('input[type="checkbox"]')].map(input=>input.value);
    if(existing.length===unique.length && existing.every((value,index)=>value===unique[index])) {
      return;
    }
    // Keep the fieldset legend and any choices made while full data was loading.
    group.querySelectorAll('label').forEach(label=>label.remove());
    const kind = group === els.star ? "star" : group === els.type ? "type" : "element";
    group.insertAdjacentHTML('beforeend',unique.map(value=>{
      const label = window.RangerbookI18n.uiText(value);
      return `<label class="ranger-filter-option ranger-icon-filter-option" title="${html(label)}"><input type="checkbox" name="${group.id}" value="${html(value)}" aria-label="${html(label)}"${selected.has(value)?' checked':''}><span>${window.RangerbookUnitIcons.category(kind,value,label)}</span></label>`;
    }).join(''));
  }

  function tagClass(value) {
    return TAG_CLASS_MAP.get(text(value)) || "";
  }

  function coloredTag(value) {
    const className = tagClass(value);
    return `<span${className ? ` class="${className}"` : ""}>${html(value)}</span>`;
  }

  function paginationBarHtml(bottom = false) {
    const prefix = bottom ? "bottomPagination" : "pagination";
    return `
      <div class="pagination-info" id="${prefix}Info"></div>
      <div class="pagination-actions">
        <label class="pagination-size">
          <span>每頁顯示</span>
          <select id="${prefix}Size">
            <option value="30">30</option>
            <option value="60" selected>60</option>
            <option value="120">120</option>
          </select>
        </label>
        <button id="${prefix}Prev" type="button">上一頁</button>
        <div id="${prefix}Pages" class="pagination-pages"></div>
        <button id="${prefix}Next" type="button">下一頁</button>
      </div>`;
  }

  function setupPagination() {
    if ($("rangerPaginationBar") || isDetailPage) return;
    const topBar = document.createElement("section");
    topBar.id = "rangerPaginationBar";
    topBar.className = "pagination-bar";
    topBar.innerHTML = paginationBarHtml(false);
    document.querySelector(".summary-bar")?.insertAdjacentElement("afterend", topBar);

    const bottomBar = document.createElement("section");
    bottomBar.id = "bottomPaginationBar";
    bottomBar.className = "pagination-bar pagination-bar-bottom";
    bottomBar.innerHTML = paginationBarHtml(true);
    document.querySelector(".ranger-list-layout")?.insertAdjacentElement("afterend", bottomBar);

    ["paginationSize", "bottomPaginationSize"].forEach((id) => {
      state.sizeFaces.push(window.RangerbookFilterSelect?.face($(id)));
      $(id)?.addEventListener("change", (event) => {
        state.pageSize = Number(event.target.value) || 60;
        state.page = 1;
        renderList();
      });
    });
    ["paginationPrev", "bottomPaginationPrev"].forEach((id) => {
      $(id)?.addEventListener("click", () => {
        state.page -= 1;
        renderList();
      });
    });
    ["paginationNext", "bottomPaginationNext"].forEach((id) => {
      $(id)?.addEventListener("click", () => {
        state.page += 1;
        renderList();
      });
    });
    ["paginationPages", "bottomPaginationPages"].forEach((id) => {
      $(id)?.addEventListener("click", (event) => {
        const button = event.target.closest?.(".pagination-page[data-page]");
        if (!button) return;
        state.page = Number(button.dataset.page) || 1;
        renderList();
      });
    });
  }

  function renderPaginationBar(prefix, total, totalPages, start, end) {
    const bar = prefix === "pagination" ? $("rangerPaginationBar") : $("bottomPaginationBar");
    if (!bar) return;
    bar.hidden = total === 0;
    if (!total) return;

    $(`${prefix}Info`).textContent = `第 ${state.page} / ${totalPages} 頁，顯示第 ${start + 1}–${end} 筆，共 ${total} 筆`;
    $(`${prefix}Prev`).disabled = state.page <= 1;
    $(`${prefix}Next`).disabled = state.page >= totalPages;
    $(`${prefix}Size`).value = String(state.pageSize);
    state.sizeFaces.forEach((face) => face?.sync());

    const pages = [...new Set([1, totalPages, state.page - 1, state.page, state.page + 1])]
      .filter((page) => page >= 1 && page <= totalPages)
      .sort((a, b) => a - b);
    let last = 0;
    $(`${prefix}Pages`).innerHTML = totalPages <= 1 ? "" : pages.map((page) => {
      const gap = page - last > 1 ? `<span class="pagination-ellipsis">…</span>` : "";
      last = page;
      return `${gap}<button class="pagination-page ${page === state.page ? "active" : ""}" type="button" data-page="${page}">${page}</button>`;
    }).join("");
  }

  function renderPagination(total) {
    setupPagination();
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), totalPages);
    const start = (state.page - 1) * state.pageSize;
    const end = Math.min(start + state.pageSize, total);
    renderPaginationBar("pagination", total, totalPages, start, end);
    renderPaginationBar("bottomPagination", total, totalPages, start, end);
  }

  function applyFilters(resetPage=true) {
    if (isDetailPage) return;
    const query = els.search?.value.trim().toLowerCase() || "";
    const selectedSkillEffect = text(els.skillEffect?.value);
    const selectedSkillTrigger = text(els.skillTrigger?.value);
    const selectedAbility = text(els.abilityEffect?.value);
    const selectedTalentCondition = text(els.talentCondition?.value);
    const selectedTalentEffect = text(els.talentEffect?.value);
    const stars=checkedValues(els.star),types=checkedValues(els.type),elements=checkedValues(els.element);

    state.filtered = state.rows.filter(({ ranger, search, record }) => {
      const talent = record?.talent || talentSearchCategories(ranger);
      if (query && !search.includes(query)) return false;
      if (stars.length && !stars.includes(ranger["Ranger星數"])) return false;
      if (types.length && !types.includes(ranger["類型"])) return false;
      if (elements.length && !elements.includes(ranger["屬性"])) return false;
      if (els.special?.value === "nft" && !isYes(ranger["nft角色"])) return false;
      if (els.special?.value === "event" && !isYes(ranger["降臨關卡角色"])) return false;
      if (els.special?.value === "talent" && (record ? !record.hasTalent : isNone(ranger["才能"]))) return false;
      if (selectedSkillEffect || selectedSkillTrigger) {
        // Both choices must hold for the same skill.
        const effects = record?.skills || skillEffects(ranger);
        const triggers = record?.triggers || skillTriggers(ranger);
        if (!effects.some((effect, index) => (!selectedSkillEffect || effect === selectedSkillEffect)
          && (!selectedSkillTrigger || triggers[index] === selectedSkillTrigger))) return false;
      }
      if (selectedAbility && !(record?.abilities || abilityFilterValues(ranger)).includes(selectedAbility)) return false;
      if (selectedTalentCondition && !talent.conditions.includes(selectedTalentCondition)) return false;
      if (selectedTalentEffect && !talent.effects.includes(selectedTalentEffect)) return false;
      return true;
    });
    if(resetPage)state.page = 1;
    renderList();
  }

  function renderList() {
    if (isDetailPage || !els.list || !els.count) return;
    const total = state.filtered.length;
    els.count.textContent = total.toLocaleString("zh-Hant");
    renderPagination(total);
    if (!total) {
      els.list.innerHTML = `<div class="empty-state">找不到符合條件的角色。</div>`;
      return;
    }

    const pageRows = state.filtered.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    els.list.innerHTML = pageRows.map(({ ranger }) => {
      const id = getId(ranger);
      return `
        <button class="ranger-card${state.selectedId === id ? " active" : ""}" type="button" data-ranger-id="${html(id)}">
          <div class="ranger-thumb-wrap ranger-icon-portrait">
            <img class="ranger-thumb" src="${RANGER_IMAGE(id)}" alt="" loading="lazy" onerror="this.closest('.ranger-thumb-wrap').classList.add('missing-icon'); this.remove();">
            ${window.RangerbookUnitIcons.element(ranger)}
          </div>
          <div class="ranger-card-main">
            <div class="ranger-title-row"><h2>${window.RangerbookUnitIcons.type(ranger)}${html(getName(ranger))}</h2></div>
            <div class="ranger-mini-stats">
              <span><span data-i18n="stats.attack">攻擊力</span> ${fmt(attackValue(ranger))}</span>
              <span><span data-i18n="stats.hp">體力</span> ${fmt(ranger["體力"])}</span>
              <span><span data-i18n="stats.minerals">礦物</span> ${fmt(ranger["生產礦物費用"])}</span>
            </div>
          </div>
        </button>`;
    }).join("");
  }

  const statI18nKeys = {
      "體力": "stats.hp",
      "物理攻擊力": "stats.physicalAttack",
      "魔法攻擊力": "stats.magicAttack",
      "物理防禦力": "stats.physicalDefense",
      "魔法防禦力": "stats.magicDefense",
      "生產礦物費用": "stats.mineralCost",
      "再生產時間": "stats.respawn",
      "攻擊範圍": "stats.attackRange",
      "濺射範圍": "stats.splashRange",
      "移動速度": "stats.movementSpeed",
      "攻擊速度": "stats.attackSpeed",
      "技能抗性": "stats.skillResistance",
      "爆擊機率": "stats.criticalRate",
      "爆擊傷害": "stats.criticalDamage",
      "閃避機率": "stats.dodgeRate",
      "技能閃避機率": "stats.skillDodge",
      "命中率": "stats.accuracy",
      "技能命中率": "stats.skillAccuracy"
  };
  function stat(label, value) {
    const key = statI18nKeys[label];
    const display = key ? (window.RangerbookI18n?.t(key, label) || label) : label;
    const binding = key ? ` data-i18n="${key}"` : "";
    return `<div class="ranger-stat"><span${binding}>${html(display)}</span><strong data-raw-stat="${html(label)}">${fmt(value)}</strong></div>`;
  }

  function description(value, className) {
    if (isNone(value)) return "";
    // Blank lines sit in their own element so the phone detail page can drop them.
    const body = html(text(value)).replace(/\n(?:[^\S\n]*\n)+/g, (gap) => `\n<span class="preline-gap">${gap.slice(1)}</span>`);
    return `<p class="${className} preline">${body}</p>`;
  }

  function skillValue(skill, keys) {
    for (const key of keys) {
      const value = text(skill?.[key]);
      if (value) return value;
    }
    return "-";
  }

  function skillStartupValue(skill, animationMeta, skillIndex) {
    const directValue = skillValue(skill, ["前搖時間", "技能前搖時間", "前搖", "startup", "startupTime"]);
    return directValue !== "-" ? directValue : startupSeconds(animationMeta, skillIndex);
  }

  function skillMetaTable(skill, animationMeta, skillIndex) {
    return `
      <div class="table-scroll skill-meta-table-wrap">
        <table class="skill-meta-table">
          <thead><tr><th data-i18n="table.activationRate">發動率</th><th data-i18n="table.skillCooldown">技能冷卻時間</th><th data-i18n="table.triggerTarget">觸發基準</th><th data-i18n="table.windup">前搖時間</th></tr></thead>
          <tbody><tr>
            <td>${html(skillValue(skill, ["發動機率", "技能發動率", "技能發動機率"]))}</td>
            <td>${html(window.RangerbookI18n?.uiText(skillValue(skill, ["技能冷卻時間", "冷卻時間"])) || skillValue(skill, ["技能冷卻時間", "冷卻時間"]))}</td>
            <td>${html(skillValue(skill, ["觸發基準", "觸發條件", "基準"]))}</td>
            <td>${html(skillStartupValue(skill, animationMeta, skillIndex))}</td>
          </tr></tbody>
        </table>
      </div>`;
  }

  const unaffectedTargets = {
    events: ["site.skill.unaffectedEvents", "活動關卡(跑跑)"],
    guardian: ["site.skill.unaffectedGuardian", "公會守護者"],
    colossus: ["site.skill.unaffectedColossus", "超重量級Ranger"]
  };
  function unaffectedCell(targets) {
    if (!targets?.length) return "-";
    const i18n = window.RangerbookI18n;
    const [mark, gap] = ["en", "th"].includes(i18n?.locale) ? [",", " "] : ["、", ""];
    return targets.map((target, index) => {
      const [key, label] = unaffectedTargets[target];
      return `<span class="unaffected-target"><span data-i18n="${key}">${html(i18n?.t(key, label) || label)}</span>${index < targets.length - 1 ? mark : ""}</span>`;
    }).join(gap);
  }

  function skillTable(skill) {
    const effects = Array.isArray(skill?.["技能組"]) ? skill["技能組"] : [];
    const targetsLabel = html(window.RangerbookI18n?.t("site.skill.unaffectedTargets", "無法作用的對象") || "無法作用的對象");
    if (!effects.length) return `<div class="empty-state small">沒有技能效果資料。</div>`;
    return `
      <div class="table-scroll">
        <table class="skill-effect-table">
          <thead><tr><th data-i18n="table.skillEffect">技能效果</th><th data-i18n="table.coefficient">係數</th><th data-i18n="table.duration">時間</th><th data-i18n="table.range">範圍</th><th data-i18n="site.skill.unaffectedTargets">無法作用的對象</th></tr></thead>
          <tbody>${effects.map((effect) => `
            <tr>
              <th>${html(effect["效果"] || "-")}</th>
              <td>${html(effect["係數"] || "-")}</td>
              <td>${html(effect["有效時間"] || "-")}</td>
              <td>${html(effect["範圍"] || "-")}</td>
              <td data-label="${targetsLabel}"${effect["無法作用的對象"]?.length ? "" : ' class="is-empty"'}>${unaffectedCell(effect["無法作用的對象"])}</td>
            </tr>`).join("")}</tbody>
        </table>
      </div>`;
  }

  function renderSkills(ranger, animationMeta) {
    const skills = [getSkill(ranger, "技能1"), getSkill(ranger, "技能2")].filter(Boolean);
    if (!skills.length) return `<div class="empty-state small">沒有技能資料。</div>`;
    const cards = skills.map((skill, index) => `
      <article class="ranger-skill-card">
        <div class="ranger-icon-title">
          ${skill.icon ? `<img class="small-icon" src="${SKILL_ICON(skill.icon)}" alt="" onerror="this.remove();">` : ""}
          <div><h4><span data-i18n="copy.skills">技能</span> ${index + 1}：${html(display(skill,"nameKey",skill["技能名稱"] || "未命名技能"))}</h4>${description(display(skill,"descriptionKey",skill["技能敘述"]), "ranger-skill-description")}</div>
        </div>
        ${skillMetaTable(skill, animationMeta, index)}
        ${skillTable(skill)}
      </article>`).join("");
    return `<div class="ranger-category-box ranger-skill-group">${cards}</div>`;
  }

  function abilityTable(effects) {
    if (!effects.length) return "";
    return `
      <div class="ability-effect-list">
        <div class="table-scroll ability-effect-table-wrap">
          <table class="ability-effect-table">
            <thead><tr><th data-i18n="table.probability">機率</th><th data-i18n="table.timing">時機</th><th data-i18n="table.mode">場合</th><th data-i18n="table.condition">條件</th><th data-i18n="table.effect">效果</th></tr></thead>
            <tbody>${effects.map((effect) => `
              <tr>
                <td>${html(effect["機率"] || "-")}</td>
                <td>${html(effect["發動時機"] || "-")}</td>
                <td>${html(effect["場合"] || "-")}</td>
                <td>${html(effect["條件"] || "-")}</td>
                <td>${html(effect["效果"] || "-")}</td>
              </tr>`).join("")}</tbody>
          </table>
        </div>
      </div>`;
  }

  function abilityCards(items, empty, groupClass) {
    if (!items.length) return `<div class="empty-state small">${html(empty)}</div>`;
    return `<div class="ranger-ability-list ranger-category-box ${groupClass}">${items.map((ability) => `
      <article class="ranger-ability-card">
        <div class="ranger-icon-title">
          ${ability.icon ? `<img class="small-icon" src="${ABILITY_ICON(ability.icon)}" alt="" onerror="this.remove();">` : ""}
          <div><h4>${html(display(ability.detail,"nameKey",ability.name))}</h4>${description(display(ability.detail,"descriptionKey",ability.detail?.["敘述"]), "preline")}</div>
        </div>
        ${abilityTable(abilityEffects(ability.detail))}
      </article>`).join("")}</div>`;
  }

  function talentTitle(title, withIcon = true, tag = "h4") {
    const normalized = text(title).replace(/\d+$/g, "");
    const isMain = text(title).includes("主要才能");
    const icon = withIcon && isMain ? `<img class="talent-icon" src="${TLT_ICON(Number(text(title).match(/\d+$/)?.[0]) || 1)}" alt="" onerror="this.remove();">` : "";
    return `<${tag} class="talent-title-with-icon">${icon}<span>${html(normalized || title)}</span></${tag}>`;
  }

  function renderMainTalent(title, content, ranger) {
    if (isNone(content)) return "";
    if (typeof content !== "object" || content === null) {
      return `<article class="ranger-talent-card">${talentTitle(title, true)}<p>${html(valueText(content))}</p></article>`;
    }
    const talentDescription = getFirstText(content, ["主要才能敘述", "敘述", "描述", "說明"])
      || getFirstText(ranger, ["主要才能敘述", "敘述", "描述", "說明"]);
    const probability = valueText(getExactValue(content, ["觸發機率", "發動機率", "機率"])) || "-";
    const conditionRows = collectMainTalentConditions(content);
    const conditions = conditionRows.length ? conditionRows : ["無特定條件"];
    const effectValue = getExactValue(content, ["增益效果", "效果", "觸發效果", "效果列表"]);
    const effects = parseMainTalentEffects(effectValue, probability);
    const conditionTable = `
      <div class="table-scroll talent-main-table-wrap">
        <table class="talent-main-table">
          <colgroup><col class="talent-main-prob-col"><col class="talent-main-condition-col"></colgroup>
          <thead><tr><th data-i18n="table.probability">機率</th><th data-i18n="table.condition">條件</th></tr></thead>
          <tbody>${conditions.map((condition, index) => `<tr>${index === 0 ? `<td rowspan="${conditions.length}" class="talent-prob-cell">${html(probability)}</td>` : ""}<td>${html(condition)}</td></tr>`).join("")}</tbody>
        </table>
      </div>`;
    const effectTable = effects.length ? `
      <div class="table-scroll talent-main-effect-wrap">
        <table class="talent-main-effect-table">
          <colgroup><col class="talent-main-prob-col"><col class="talent-main-condition-col"></colgroup>
          <thead><tr><th data-i18n="table.probability">機率</th><th data-i18n="table.bonusEffect">增益效果</th></tr></thead>
          <tbody>${effects.map((effect) => `<tr><td class="talent-prob-cell">${html(effect.probability || "-")}</td><td>${html(effect.effect || "-")}</td></tr>`).join("")}</tbody>
        </table>
      </div>` : "";
    return `<article class="ranger-talent-card">${talentTitle(title, true)}${description(display(content,"descriptionKey",talentDescription), "ranger-talent-description")}${conditionTable}${effectTable}</article>`;
  }

  function renderBoostTalent(title, content, firstStep = 2) {
    if (isNone(content)) return "";
    const rows = typeof content === "object" && content !== null
      ? Object.entries(content).filter(([, value]) => !isNone(value))
      : [["0", content]];
    if (!rows.length) return "";
    return `
      <article class="ranger-talent-card">
        ${talentTitle(title, false)}
        <div class="table-scroll talent-boost-table-wrap">
          <table class="talent-boost-table">
            <tbody>
              <tr class="talent-boost-icon-row">${rows.map(([,], index) => `<td><img class="talent-icon talent-inline-icon" src="${TLT_ICON(index + firstStep)}" alt="" onerror="this.remove();"></td>`).join("")}</tr>
              <tr class="talent-boost-text-row">${rows.map(([key, value]) => {
                const normalized = text(key);
                const display = /^\d+$/.test(normalized) ? valueText(value) : `${normalized}${valueText(value)}`;
                return `<td>${html(display)}</td>`;
              }).join("")}</tr>
            </tbody>
          </table>
        </div>
      </article>`;
  }

  function renderNormalTalent(title, content, ranger) {
    if (text(title).includes("主要才能")) return renderMainTalent(title, content, ranger);
    if (isNone(content)) return "";
    const body = typeof content === "object" && content !== null
      ? `<dl>${Object.entries(content).filter(([, value]) => !isNone(value)).map(([key, value]) => `<div><dt>${html(key)}</dt><dd>${html(valueText(value))}</dd></div>`).join("")}</dl>`
      : `<p>${html(valueText(content))}</p>`;
    return `<article class="ranger-talent-card">${talentTitle(title, false)}${body}</article>`;
  }

  function renderTalent(value, ranger) {
    if (isNone(value)) return "";
    if (typeof value !== "object" || value === null) return renderMainTalent("主要才能", value, ranger);
    const content = Object.entries(value)
      .map(([title, data]) => text(title).includes("強化才能")
        ? renderBoostTalent(title, data, value["主要才能2"] ? 3 : 2)
        : renderNormalTalent(title, data, ranger))
      .join("");
    return content ? `<div class="ranger-talent-list ranger-category-box ranger-talent-group">${content}</div>` : "";
  }

  const DETAIL_TABS = [
    ["skills", "技能"], ["abilities", "能力"], ["awakening", "覺醒"], ["talents", "才能"], ["animation", "動畫"]
  ];

  // Phones show one of these sections at a time; wider screens hide the tabs and
  // show every section. The animation section is added later by its own script.
  function detailTabs() {
    if (!isDetailPage) return "";
    const buttons = DETAIL_TABS.map(([id, label], index) => {
      const key = `site.detail.tab.${id}`;
      return `<button type="button" role="tab" data-detail-tab-id="${id}" data-i18n="${key}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${html(window.RangerbookI18n?.t(key, label) || label)}</button>`;
    }).join("");
    return `<div class="ranger-detail-tabs" role="tablist">${buttons}</div>`;
  }

  function selectDetailTab(id) {
    els.modalContent.dataset.detailTab = id;
    els.modalContent.querySelectorAll("[data-detail-tab-id]").forEach((button) => {
      const selected = button.dataset.detailTabId === id;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
  }

  function setupDetailTabs() {
    const list = els.modalContent.querySelector(".ranger-detail-tabs");
    if (!list) return;
    selectDetailTab(DETAIL_TABS[0][0]);
    list.addEventListener("click", (event) => {
      const button = event.target.closest("[data-detail-tab-id]");
      if (button) selectDetailTab(button.dataset.detailTabId);
    });
    list.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const buttons = [...list.children];
      const next = buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length];
      selectDetailTab(next.dataset.detailTabId);
      next.focus();
    });
  }

  function renderDetail(ranger, animationMeta) {
    const id = getId(ranger);
    const stats = [
      "體力", "物理攻擊力", "魔法攻擊力", "物理防禦力", "魔法防禦力", "生產礦物費用",
      "Ranger再生產時間", "攻擊範圍", "濺射範圍", "移動速度", "攻擊速度", "技能抗性",
      "爆擊機率", "爆擊傷害", "閃避機率", "技能閃避機率", "命中率", "技能命中率"
    ].map((key) => stat(key === "Ranger再生產時間" ? "再生產時間" : key, ranger[key])).join("");

    return `
      <div class="ranger-detail-head" data-ranger-unit-id="${html(id)}">
        <div class="ranger-detail-image-wrap ranger-icon-portrait">
          <img class="ranger-detail-image" src="${RANGER_IMAGE(id)}" alt="" onerror="this.closest('.ranger-detail-image-wrap').classList.add('missing-icon'); this.remove();">
          ${window.RangerbookUnitIcons.element(ranger)}
        </div>
        <div>
          <h2 id="rangerModalTitle">${window.RangerbookUnitIcons.type(ranger)}${html(getName(ranger))}</h2>
          ${window.RangerbookUnitIcons.stats(attackValue(ranger), num(ranger["體力"]), num(ranger["生產礦物費用"]), true)}
          <p class="ranger-date"><span data-i18n="detail.releaseDate">登場時間：</span>${html(ranger["登場時間"] || "-")}</p>
          ${description(window.RangerbookI18n?.unitDescription(id, ranger["角色敘述"]) || ranger["角色敘述"], "ranger-description")}
        </div>
      </div>
      <section class="detail-section"><h3 data-i18n="detail.basicStats">基本數值</h3><div class="ranger-stat-grid">${stats}</div></section>
      ${window.RangerbookEvolution?.render(ranger) || ""}
      ${detailTabs()}
      <section class="detail-section" data-detail-panel="skills"><h3>技能</h3>${renderSkills(ranger, animationMeta)}</section>
      <section class="detail-section" data-detail-panel="abilities"><h3>能力</h3>${abilityCards(normalAbilities(ranger), "沒有能力資料。", "ranger-ability-group")}</section>
      <section class="detail-section" data-detail-section="awakening" data-detail-panel="awakening"><h3>覺醒能力</h3>${abilityCards(awakeAbilities(ranger), "沒有覺醒能力資料。", "ranger-awake-ability-group")}</section>
      <section class="detail-section" data-detail-panel="talents"><h3>才能</h3>${renderTalent(ranger["才能"], ranger) || `<div class="empty-state small">沒有才能資料。</div>`}</section>`;
  }

  function pruneSummaryModal(id) {
    if (!els.modalContent) return;
    const allowedStats = new Set(["魔法攻擊力", "物理攻擊力", "體力", "生產礦物費用", "攻擊範圍"]);
    els.modalContent.querySelectorAll(".ranger-stat").forEach((item) => {
      const label = item.querySelector("span")?.textContent?.trim() || "";
      if (!allowedStats.has(label)) item.remove();
    });
    els.modalContent.querySelectorAll(".ranger-skill-card .skill-meta-table-wrap").forEach((item) => item.remove());
    els.modalContent.querySelectorAll(".ranger-skill-card .table-scroll").forEach((item) => {
      if (item.querySelector(".skill-effect-table")) item.remove();
    });
    els.modalContent.querySelectorAll(".ability-effect-list").forEach((item) => item.remove());
    els.modalContent.querySelectorAll(".talent-main-table-wrap, .talent-main-effect-wrap").forEach((item) => item.remove());
    els.modalContent.querySelectorAll(".ranger-animation-section").forEach((item) => item.remove());

    const summaryArea = els.modalContent.querySelector(".ranger-detail-head > div:not(.ranger-detail-image-wrap)");
    const lastLine = summaryArea?.querySelector(".ranger-description")
      || summaryArea?.querySelector(".ranger-date")
      || summaryArea;
    if (!lastLine) return;
    const link = document.createElement("a");
    link.className = "ranger-detail-link";
    link.href = detailUrl(id);
    link.dataset.i18n = "action.viewDetails";
    link.textContent = window.RangerbookI18n?.t("action.viewDetails", "查看詳細資訊") || "查看詳細資訊";
    lastLine.appendChild(link);
  }

  function starNumber(ranger) {
    const match = text(ranger?.["Ranger星數"]).match(/\d+/);
    return match ? Number(match[0]) : 0;
  }

  function isEvolvedRanger(ranger) {
    const label = text(ranger?.["Ranger星數"]).toLowerCase();
    return ["超進化", "終極進化", "究極進化", "ultra", "hyper", "ultimate"]
      .some((token) => label.includes(token));
  }

  function nonEvolvedRegularCap(star) {
    if (star >= 1 && star <= 5) return star * 10 + 10;
    if (star >= 6 && star <= 8) return 60 + (star - 5) * 20;
    if (star === 9) return 160;
    return 0;
  }

  function levelLimits(ranger) {
    const star = starNumber(ranger);
    const baseRegularCap = nonEvolvedRegularCap(star);
    if (!baseRegularCap) return null;
    const evolved = isEvolvedRanger(ranger);
    const regularCap = evolved ? baseRegularCap + 20 : baseRegularCap;
    return {
      star,
      evolved,
      regularCap,
      maxLevel: regularCap + (evolved ? 100 : 20)
    };
  }

  function statAtLevel(ranger, statDefinition, limits, level) {
    const base = numericValue(ranger?.[statDefinition.base]);
    if (base === null) return null;
    const normalGrowth = numericValue(ranger?.[statDefinition.normal]) ?? 0;
    const maxGrowth = numericValue(ranger?.[statDefinition.max]) ?? normalGrowth;
    if (level <= limits.regularCap) return base + (level - 1) * normalGrowth;
    return base
      + (limits.regularCap - 1) * normalGrowth
      + (level - limits.regularCap) * maxGrowth;
  }

  function levelExpansionCount(limits, level) {
    if (level <= limits.regularCap) return 0;
    const maximumCount = limits.evolved ? 20 : 4;
    return Math.min(maximumCount, Math.ceil((level - limits.regularCap) / 5));
  }

  function respawnTimeAtLevel(ranger, limits, level) {
    const baseSeconds = numericValue(ranger?.["Ranger再生產時間"]);
    if (baseSeconds === null) return null;
    const rates = limits.evolved ? EVOLVED_RESPAWN_DECREASE_RATES : GENERAL_RESPAWN_DECREASE_RATES;
    const expansionCount = levelExpansionCount(limits, level);
    const decreaseRate = rates[expansionCount] ?? rates[rates.length - 1];
    return Math.max(RESPAWN_MIN_SECONDS, baseSeconds * (1 - decreaseRate));
  }

  function levelProgress(level, maxLevel) {
    return maxLevel <= 1 ? 0 : ((level - 1) / (maxLevel - 1)) * 100;
  }

  function findStatValue(label) {
    const item = [...(els.modalContent?.querySelectorAll(".ranger-stat") || [])]
      .find((element) => element.querySelector("[data-raw-stat]")?.dataset.rawStat === label);
    return item?.querySelector("strong") || null;
  }

  function updateLevelStats(ranger, limits, level) {
    const control = els.modalContent?.querySelector("[data-ranger-level-control]");
    if (!control) return;
    const output = control.querySelector(".ranger-level-output");
    const range = control.querySelector(".ranger-level-range");
    if (output) output.textContent = `${level}/${limits.maxLevel}`;
    if (range) range.setAttribute("aria-valuetext", `${level}等，共${limits.maxLevel}等`);
    control.style.setProperty("--level-progress", `${levelProgress(level, limits.maxLevel)}%`);

    STAT_GROWTH.forEach((definition) => {
      const element = findStatValue(definition.label);
      const value = statAtLevel(ranger, definition, limits, level);
      if (element && value !== null) element.textContent = formatCalculatedNumber(value);
    });

    const respawnElement = findStatValue("再生產時間");
    const respawnSeconds = respawnTimeAtLevel(ranger, limits, level);
    if (respawnElement && respawnSeconds !== null) respawnElement.textContent = formatRespawnTime(respawnSeconds);
  }

  function mountLevelControl(ranger) {
    if (!isDetailPage || !els.modalContent) return;
    const limits = levelLimits(ranger);
    const basicSection = els.modalContent.querySelector(".ranger-stat-grid")?.closest(".detail-section");
    if (!limits || !basicSection || basicSection.querySelector("[data-ranger-level-control]")) return;

    const id = getId(ranger);
    const level = Math.min(limits.maxLevel, Math.max(1, state.selectedLevels.get(id) ?? 1));
    basicSection.querySelector(":scope > h3")?.insertAdjacentHTML("afterend", `
      <div class="ranger-level-control" data-ranger-level-control data-ranger-id="${html(id)}" style="--level-progress:${levelProgress(level, limits.maxLevel)}%">
        <label class="ranger-level-label" for="rangerLevelRange">等級：<output class="ranger-level-output" for="rangerLevelRange">${level}/${limits.maxLevel}</output></label>
        <div class="ranger-level-range-wrap">
          <input id="rangerLevelRange" class="ranger-level-range" type="range" min="1" max="${limits.maxLevel}" step="1" value="${level}" aria-label="角色等級">
        </div>
      </div>`);

    const range = basicSection.querySelector(".ranger-level-range");
    range?.addEventListener("input", () => {
      const selected = Math.min(limits.maxLevel, Math.max(1, Number(range.value) || 1));
      state.selectedLevels.set(id, selected);
      updateLevelStats(ranger, limits, selected);
    });
    updateLevelStats(ranger, limits, level);
  }

  function setupDetailShell() {
    document.body.classList.add("ranger-detail-page");
    window.history.replaceState(null, "", detailUrl(detailId));
    const title = document.querySelector(".page-title h1");
    const intro = document.querySelector(".page-title p:last-child");
    if (title) { title.textContent = "角色詳細資料"; title.dataset.i18n = "copy.ranger.details"; }
    if (intro) { intro.textContent = "查詢每隻角色的詳細數據。"; intro.dataset.i18n = "ranger.intro"; }
    document.title = "角色詳細資料｜LINE Rangers Database";

    const main = document.querySelector("main.ranger-page");
    if (!main || !els.modalContent) return;
    const backLink = document.createElement("a");
    backLink.className = "endless-back-link ranger-detail-back-link";
    backLink.href = `${rootPath}ranger/ranger/`;
    backLink.textContent = "返回角色列表";

    const status = document.createElement("div");
    status.className = "ranger-detail-loading";
    status.textContent = window.RangerbookI18n?.t("ranger.loading", "角色資料載入中…") || "角色資料載入中…";

    const content = document.createElement("section");
    content.className = "ranger-detail-content";
    content.hidden = true;
    content.appendChild(els.modalContent);
    main.append(status, content);
    detailPage = { backLink, status, content };
  }

  function revealDetailPage() {
    if (!detailPage || !els.modalContent?.children.length) return;
    const detailHead = els.modalContent.querySelector(".ranger-detail-head");
    if (detailHead && detailPage.backLink.parentElement !== detailHead) detailHead.appendChild(detailPage.backLink);
    detailPage.status.hidden = true;
    detailPage.content.hidden = false;
    document.body.classList.remove("modal-open");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function loadAnimationViewer() {
    if (!isDetailPage || document.querySelector("script[data-ranger-animation-viewer]")) return;
    const script = document.createElement("script");
    script.src = new URL("ranger-animation-viewer.js", scriptBaseUrl).href;
    script.async = false;
    script.dataset.rangerAnimationViewer = "";
    document.head.appendChild(script);
  }

  async function openRanger(id) {
    state.selectedId = id;
    let row = state.rows.find(({ ranger }) => getId(ranger) === id);
    if (!row || !els.modalContent) return false;
    if(state.preview) {
      try {
        const item=await window.RangerbookV2.singleRanger(id);
        if(state.selectedId!==id)return false;
        row={ranger:item.ranger};
        Object.assign(state.abilityMap,item.abilities);
      } catch {
        const [rows,abilities]=await Promise.all([window.RangerbookV2.rangerPageRows(),window.RangerbookV2.rangerPageAbilities()]);
        const ranger=rows.find(r=>getId(r)===id);
        if(!ranger)return false;
        row={ranger};state.abilityMap=abilities;
      }
    }
    await window.RangerbookEvolution?.ready();
    const animationMeta = state.animationMetaCache.get(id) || null;
    if (state.selectedId !== id) return false;

    els.modalContent.innerHTML = renderDetail(row.ranger, animationMeta);
    if (isDetailPage) {
      mountLevelControl(row.ranger);
      setupDetailTabs();
      revealDetailPage();
      // Animation timing and sprite hosts must never block the character data.
      loadAnimationMeta(id).then(meta=>{
        if(!meta || state.selectedId!==id)return;
        const sections=els.modalContent.querySelectorAll('.ranger-skill-card .skill-meta-table');
        sections.forEach((table,index)=>{
          const cell=table.querySelector('tbody tr:last-child td:last-child');
          if(cell)cell.textContent=skillStartupValue(row.ranger['技能'+(index+1)],meta,index);
        });
      });
    } else {
      pruneSummaryModal(id);
      if (els.modal) els.modal.hidden = false;
      document.body.classList.add("modal-open");
      if (els.modal) els.modal.scrollTop = 0;
      if (modalPanel) modalPanel.scrollTop = 0;
      els.modalContent.scrollTop = 0;
    }
    return true;
  }

  function closeModal() {
    if (!els.modal || isDetailPage) return;
    state.selectedId = "";
    els.modal.hidden = true;
    if (els.modalContent) els.modalContent.innerHTML = "";
    document.body.classList.remove("modal-open");
  }

  function setupEvents() {
    if (!isDetailPage) {
      const pickers = [
        window.RangerbookFilterSelect?.enhance(els.skillEffect),
        window.RangerbookFilterSelect?.enhance(els.abilityEffect, {
          iconUrl: (name) => state.abilityIcons[name] ? ABILITY_ICON(state.abilityIcons[name]) : ""
        }),
        ...[els.special, els.skillTrigger, els.talentCondition, els.talentEffect].map((select) => window.RangerbookFilterSelect?.face(select))
      ];
      [els.search, els.special, els.skillEffect, els.skillTrigger, els.abilityEffect, els.talentCondition, els.talentEffect]
        .forEach((element) => {
          element?.addEventListener("input", applyFilters);
          element?.addEventListener("change", applyFilters);
        });
      [els.star,els.type,els.element].forEach(group=>group?.addEventListener('change',()=>applyFilters()));
      els.list?.addEventListener("click", (event) => {
        const card = event.target.closest?.(".ranger-card[data-ranger-id]");
        if (card) openRanger(card.dataset.rangerId || "");
      });
      els.reset?.addEventListener("click", () => {
        [els.search, els.special, els.skillEffect, els.skillTrigger, els.abilityEffect, els.talentCondition, els.talentEffect]
          .forEach((element) => { if (element) element.value = ""; });
        [els.star,els.type,els.element].forEach(group=>{
          group?.querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=false;});
        });
        pickers.forEach((picker) => picker?.sync());
        applyFilters();
      });
      els.advancedToggle?.addEventListener("click", () => {
        if (!els.advancedFilters) return;
        const isOpen = els.advancedFilters.hidden;
        els.advancedFilters.hidden = !isOpen;
        els.advancedToggle.setAttribute("aria-expanded", String(isOpen));
        els.advancedToggle.textContent = isOpen ? "收合進階篩選 ▲" : "進階篩選 ▼";
      });
      els.close?.addEventListener("click", closeModal);
      els.modal?.addEventListener("click", (event) => {
        if (event.target === els.modal) closeModal();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && els.modal && !els.modal.hidden) closeModal();
      });
    }
  }

  async function init() {
    try {
      if(!isDetailPage && window.RangerbookV2?.rangerListPreview) {
        const preview=await window.RangerbookV2.rangerListPreview();
        if(preview) {
          state.preview=true;
          state.rows=preview.map((ranger,index)=>({ranger,index,date:parseDate(ranger['登場時間']),search:searchBlob(ranger)}))
            .sort((a,b)=>(b.date-a.date)||(a.index-b.index));
          state.filtered=[...state.rows];
          fillChecks(els.star,state.rows.map(row=>row.ranger['Ranger星數']));
          fillChecks(els.type,state.rows.map(row=>row.ranger['類型']));
          fillChecks(els.element,state.rows.map(row=>row.ranger['屬性']));
          if(els.advancedToggle){els.advancedToggle.disabled=true;els.advancedToggle.setAttribute('aria-busy','true');}
          if(els.special)els.special.disabled=true;
          renderList();
          // Let the small preview paint before requesting full filter data.
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          try { await installIndex(); return; }
          catch(error) { console.warn("Search index unavailable, loading complete filters",error); }
        }
      }
      const [raw, abilities] = await Promise.all([
        window.RangerbookV2?.rangerPageRows ? window.RangerbookV2.rangerPageRows()
          : fetch(DATA_URL).then(response=>{if(!response.ok)throw new Error('Rangers unavailable');return response.json();}),
        window.RangerbookV2?.rangerPageAbilities ? window.RangerbookV2.rangerPageAbilities()
          : fetch(ABILITY_DATA_URL).then(response=>response.ok ? response.json() : {}).catch(()=>({}))
      ]);
      state.abilityMap = abilities;
      await window.RangerbookI18n?.readyGame?.();
      state.rows = (Array.isArray(raw) ? raw : [])
        .map((ranger, index) => ({ ranger, index, date: parseDate(ranger["登場時間"]), search: searchBlob(ranger) }))
        .sort((a, b) => (b.date - a.date) || (a.index - b.index));
      state.preview=false;

      if (isDetailPage) {
        const found = await openRanger(detailId);
        if (!found && detailPage) detailPage.status.textContent = window.RangerbookI18n.format("site.ranger.missing",[detailId],`找不到角色 ID：${detailId}`);
        return;
      }

      state.filtered = [...state.rows];
      fillChecks(els.star, state.rows.map((row) => row.ranger["Ranger星數"]));
      fillChecks(els.type, state.rows.map((row) => row.ranger["類型"]));
      fillChecks(els.element, state.rows.map((row) => row.ranger["屬性"]));
      state.abilityIcons = abilityIconMap(state.rows.map((row) => row.ranger));
      fillSelect(els.skillEffect, state.rows.flatMap((row) => skillEffects(row.ranger)), "技能效果");
      fillSelect(els.abilityEffect, state.rows.flatMap((row) => abilityFilterValues(row.ranger)), "能力");
      fillSelect(els.talentCondition, state.rows.flatMap((row) => talentSearchCategories(row.ranger).conditions), "才能條件");
      fillSelect(els.talentEffect, state.rows.flatMap((row) => talentSearchCategories(row.ranger).effects), "才能效果");
      if(els.advancedToggle){els.advancedToggle.disabled=false;els.advancedToggle.removeAttribute('aria-busy');}
      if(els.special)els.special.disabled=false;
      applyFilters(false);
    } catch (error) {
      if (isDetailPage && detailPage) {
        detailPage.status.textContent = "角色資料載入失敗，請稍後再試。";
      } else if (els.list && state.preview) {
        els.advancedToggle?.removeAttribute('aria-busy');
        const notice=document.createElement('p');notice.className='empty-state small';notice.setAttribute('role','status');
        notice.textContent=window.RangerbookI18n?.t('site.ranger.partialFilters','進階篩選資料載入失敗，請重新載入頁面。') || '進階篩選資料載入失敗，請重新載入頁面。';
        els.list.before(notice);
      } else if (els.list) {
        els.list.innerHTML = `<div class="empty-state">資料載入失敗，請稍後再試。</div>`;
      }
      console.error(error);
    }
  }

  if (isDetailPage) {
    setupDetailShell();
    loadAnimationViewer();
  }
  setupEvents();
  init();
})();

