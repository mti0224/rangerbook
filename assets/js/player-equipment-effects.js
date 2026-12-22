/* Shared by player search, every PvP league and every guild tier. */
(() => {
  "use strict";
  function effectText(equipment, dictionary) {
    const code = equipment?.attr4No;
    if (code === undefined || code === null || code === "" || Number(code) === 0) return "";
    const entry = dictionary?.[String(code)];
    const name = typeof entry === "string" ? entry
      : String(entry?.["效果名稱"] || entry?.["名稱"] || entry?.name || entry?.label || "");
    if (!name) return "";
    const raw = equipment.attr4Value;
    const value = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
    const unit = equipment.attr4Unit;
    if (!Number.isFinite(value) || !["PERCENT", "FLAT"].includes(unit)) {
      const pending = window.RangerbookI18n?.t("gear.playerValuePending", "數值待更新") || "數值待更新";
      return `${name} (${pending})`;
    }
    return `${name} ${Number(value.toFixed(6))}${unit === "PERCENT" ? "%" : ""}`;
  }
  function label() {
    return window.RangerbookI18n?.t("gear.highLevelOptions", "高級效果") || "高級效果";
  }
  // The public compact snapshot may contain only currentAdvancedEnchant.
  // Never invent a level from the item code or grade.
  function level(value) {
    if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }
  function upgradeInfo(equipment) {
    if (!equipment || typeof equipment !== "object") return null;
    const base = level(equipment.currentEnchant ?? equipment.enchant);
    const advanced = level(equipment.currentAdvancedEnchant ?? equipment.limitExpLevel);
    const skill = level(equipment.currentSkillPlusEnchant ?? equipment.skillPlusLevel);
    const spec = level(equipment.currentSpecialEnchant ?? equipment.specialLevel);
    // Show the most advanced stage with recorded progress. A zero in a later
    // field alone does not prove that stage has been reached.
    const stages = [["specialized", spec], ["skillplus", skill], ["unlimit", advanced]];
    for (const [kind, n] of stages) {
      if (n !== null && n > 0 && n <= 5) return { kind, value: n === 5 ? "max" : String(n) };
    }
    if (base !== null && base <= 6) {
      const exp = level(equipment.currentExp);
      const maxExp = level(equipment.maxExp);
      const maxEnchant = level(equipment.maxEnchant);
      const isMax = base === 6 || (base === 5 && maxEnchant === 5 && maxExp !== null && maxExp > 0 && exp !== null && exp >= maxExp);
      return { kind: "main", value: isMax ? "max" : String(base) };
    }
    // Only the advanced level and an actual advanced option are known in
    // older snapshots. Retain that real value; otherwise leave the badge out.
    if (advanced === 0 && Number(equipment.attr4No) > 0) return { kind: "unlimit", value: "0" };
    return null;
  }
  function upgradeBadge(equipment) {
    const info = upgradeInfo(equipment);
    if (!info) return "";
    const value = info.value === "max" ? "MAX" : "+" + info.value;
    return `<img class="pvp-player-unit-equipment-upgrade" src="../../assets/main_icon/gear_${info.kind}_upgrade_${info.value}.png" alt="${value}" decoding="async" onerror="this.remove();">`;
  }
  window.RangerbookPlayerEquipment = { effectText, label, upgradeInfo, upgradeBadge };
})();
