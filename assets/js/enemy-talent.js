/* Main talents of Extreme enemies, shared by the enemy list and the stage pages. Enhancement talents are left out on purpose. */
(() => {
  const ROOT = window.location.pathname.startsWith("/rangerbook/") ? "/rangerbook/" : "/";
  // The game has no description for these talents yet; the line appears once one is published.
  const hasText = (value) => !isNone(value) && value !== "undefined";
  const isNone = (value) => !value || value === "無" || value === "(無)";
  const html = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function majors(enemy) {
    const talents = enemy?.["才能"];
    if (!talents || typeof talents !== "object") return [];
    return Object.entries(talents)
      .filter(([title, talent]) => /^主要才能\d*$/.test(title) && talent && typeof talent === "object")
      .map(([title, talent]) => ({
        step: Number(title.match(/\d+$/)?.[0]) || 1,
        description: hasText(talent["敘述"]) ? talent["敘述"] : "",
        probability: talent["觸發機率"] || "-",
        conditions: Object.entries(talent).filter(([key, value]) => /^條件\d*$/.test(key) && !isNone(value)).map(([, value]) => value),
        effects: (talent["增益效果"] || []).map((effect) => ({ probability: effect["觸發機率"] || "-", effect: effect["效果"] || "-" })),
        record: talent
      }));
  }

  function searchParts(enemy) {
    return majors(enemy).flatMap((talent) => [talent.description, ...talent.conditions, ...talent.effects.map((item) => item.effect)]);
  }

  function table(name, wrap, key, label, rows) {
    return `
      <div class="table-scroll ${wrap}">
        <table class="${name}">
          <colgroup><col class="talent-main-prob-col"><col class="talent-main-condition-col"></colgroup>
          <thead><tr><th data-i18n="table.probability">機率</th><th data-i18n="${key}">${label}</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function card(talent) {
    const conditions = talent.conditions.length ? talent.conditions : ["無特定條件"];
    const description = talent.description && (window.RangerbookI18n?.display?.(talent.record, "descriptionKey", talent.description) ?? talent.description);
    return `
      <article class="ranger-ability-card ranger-talent-card">
        <h4 class="talent-title-with-icon"><img class="talent-icon" src="${ROOT}assets/tlt_icon/tlt${talent.step}.png" alt="" onerror="this.remove();"><span>主要才能</span></h4>
        ${description ? `<p class="ranger-talent-description">${html(String(description).replaceAll("\\n", "\n").trim())}</p>` : ""}
        ${table("talent-main-table", "talent-main-table-wrap", "table.condition", "條件", conditions.map((condition, index) => `<tr>${index ? "" : `<td rowspan="${conditions.length}" class="talent-prob-cell">${html(talent.probability)}</td>`}<td>${html(condition)}</td></tr>`).join(""))}
        ${talent.effects.length ? table("talent-main-effect-table", "talent-main-effect-wrap", "table.bonusEffect", "增益效果", talent.effects.map((item) => `<tr><td class="talent-prob-cell">${html(item.probability)}</td><td>${html(item.effect)}</td></tr>`).join("")) : ""}
      </article>`;
  }

  function section(enemy) {
    const talents = majors(enemy);
    return talents.length
      ? `<section class="detail-section" data-enemy-section="talents"><h3>才能</h3><div class="ranger-ability-list ranger-talent-list">${talents.map(card).join("")}</div></section>`
      : "";
  }

  window.RangerbookEnemyTalent = { section, searchParts };
})();
