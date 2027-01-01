/* Equipment statistics of PvP and guild war teams: stars, triggered advanced effects,
   the Rangers that wear an item and its enhancement stages. */
(() => {
  'use strict';
  const SLOTS = ['WEAPON', 'ARMOR', 'ACC'];
  const LEVELS = ['currentEnchant', 'currentAdvancedEnchant', 'currentSkillPlusEnchant', 'currentSpecialEnchant'];
  const share = (count, total) => total > 0 ? Math.round(count * 10000 / total) / 100 : 0;
  const itemCode = item => typeof item === 'string' ? item : String(item?.itemCode || item?.equipItemCode || item?.code || '');
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const ranking = (map, total) => [...map].map(([code, count]) => ({ code, count, rate: share(count, total) }))
    .sort((a, b) => b.count - a.count || String(a.code).localeCompare(String(b.code)));

  // gear_usage*.json stores positions in its two code lists; see gear_usage.py on the host.
  function decode(data) {
    return (data?.players || []).map(([rank, units]) => ({ rank, units: units.map(([ranger, ...items]) => ({
      unitCode: data.rangers[ranger],
      equipMap: Object.fromEntries(items.flatMap((item, slot) => item ? [[SLOTS[slot], {
        itemCode: data.equipment[item[0]], attr4No: item[1],
        ...Object.fromEntries(LEVELS.map((key, i) => [key, item[i + 2]]))
      }]] : []))
    })) }));
  }
  const inScope = (players, scope) => scope === 'all' ? players : players.filter(player => player.rank <= Number(scope));

  function gearRows(players) {
    const rows = new Map();
    for (const { units } of players) {
      const seen = new Set();
      for (const unit of units) for (const slot of SLOTS) {
        const code = itemCode(unit.equipMap?.[slot]);
        if (!code) continue;
        if (!rows.has(code)) rows.set(code, { gearId: code, slot, playerCount: 0, appearanceCount: 0 });
        const row = rows.get(code);
        row.appearanceCount += 1;
        if (!seen.has(code)) { seen.add(code); row.playerCount += 1; }
      }
    }
    return [...rows.values()]
      .sort((a, b) => b.appearanceCount - a.appearanceCount || b.playerCount - a.playerCount || a.gearId.localeCompare(b.gearId))
      .map((row, i) => ({ ...row, usageRate: share(row.playerCount, players.length), rank: i + 1 }));
  }

  // upgradeInfo picks the most advanced stage, the same one the team pages show on each item.
  function gearDetail(players, gearId, upgradeInfo) {
    const rangers = new Map(), upgrades = new Map();
    let count = 0, known = 0;
    for (const { units } of players) for (const unit of units) for (const slot of SLOTS) {
      const item = unit.equipMap?.[slot];
      if (itemCode(item) !== gearId) continue;
      count += 1;
      add(rangers, unit.unitCode);
      const info = upgradeInfo(item);
      if (info) { known += 1; add(upgrades, info.kind + '_' + info.value); }
    }
    return { count, rangers: ranking(rangers, count), upgrades: ranking(upgrades, known) };
  }

  /* Advanced effects that work on this Ranger, all slots together. An item only gives its advanced
     effect to the element or type named in its trigger condition. The same effect on two items of
     one Ranger counts once, so a rate is the share of appearances that have the effect. */
  function activeEffects(units, ranger, items, effects) {
    const found = new Map();
    let count = 0;
    for (const unit of units) {
      const active = new Set();
      if (unit.unitCode !== ranger?.rangerCode) continue;
      count += 1;
      for (const slot of SLOTS) {
        const item = unit.equipMap?.[slot], effect = effects[item?.attr4No];
        const trigger = items[itemCode(item)]?.trigger;
        if (effect && trigger && [ranger.elementType, ranger.roleType].includes(trigger)) active.add(effect);
      }
      active.forEach(effect => add(found, effect));
    }
    return ranking(found, count);
  }

  const api = { SLOTS, decode, inScope, gearRows, gearDetail, activeEffects };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  const base = new URL('../', document.currentScript.src).href;
  const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const number = value => Number(value).toLocaleString('zh-Hant', { maximumFractionDigits: 2 });
  const EFFECT_PAGE = 5; // The equipment lists above it use the same page size.
  let labels = { items: {}, effects: {} };

  // Equipment image with its star badge, as on the equipment page.
  function icon(code, className) {
    const star = labels.items[code]?.star;
    const badge = star ? `<img class="pvp-gear-star" src="${base}star_layer/com_level01_star${String(star).padStart(2, '0')}.png" alt="${escape(window.RangerbookI18n?.uiText(star + '星') || star + '星')}" decoding="async" onerror="this.remove();">` : '';
    return `<span class="pvp-gear-icon"><img class="${className}" src="https://rangers.lerico.net/res/gear_icon/${encodeURIComponent(code)}_icon.png" alt="" loading="lazy" onerror="this.remove();">${badge}</span>`;
  }

  // The distribution next to the equipment ranking. `units` is null while the data loads.
  function effectSection(units, ranger, failed = false) {
    const usage = units && activeEffects(units, ranger, labels.items, labels.effects);
    const empty = text => `<div class="pvp-modal-empty">${text}</div>`;
    const line = (row, i) => {
      const name = String(window.RangerbookV2.render(row.code, window.RangerbookV2.locale)).replace(/\s+/g, ' ');
      return `<div class="pvp-option-row pvp-option-row--text"${i < EFFECT_PAGE ? '' : ' hidden'}><div class="pvp-option-main"><div class="pvp-option-title" data-i18n-ignore>${escape(name)}</div><div class="pvp-option-bar" aria-hidden="true"><span style="--option-rate:${row.rate}%"></span></div></div><div class="pvp-option-stats"><strong>${number(row.rate)}%</strong><span>${number(row.count)} 次</span></div></div>`;
    };
    const list = rows => {
      if (!rows.length) return empty('目前沒有可顯示的統計資料。');
      const pages = Math.ceil(rows.length / EFFECT_PAGE);
      return `<div class="pvp-option-list">${rows.map(line).join('')}</div>${pages > 1 ? `<div class="pvp-option-pagination"><button type="button" data-effect-step="-1" aria-label="上一頁" disabled>‹</button><span>1 / ${pages}</span><button type="button" data-effect-step="1" aria-label="下一頁">›</button></div>` : ''}`;
    };
    const body = usage ? list(usage) : empty(failed ? '資料載入失敗' : '資料載入中…');
    return `<section class="pvp-modal-section pvp-modal-section--plain" data-pvp-section="effects"><div class="pvp-modal-section-heading"><h3>已觸發的高級效果</h3></div>${body}</section>`;
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-effect-step]');
    if (!button) return;
    const section = button.closest('[data-pvp-section]'), rows = [...section.querySelectorAll('.pvp-option-row')];
    const [previous, next] = section.querySelectorAll('[data-effect-step]'), pages = Math.ceil(rows.length / EFFECT_PAGE);
    const page = Math.floor(rows.findIndex(row => !row.hidden) / EFFECT_PAGE) + Number(button.dataset.effectStep);
    rows.forEach((row, i) => { row.hidden = Math.floor(i / EFFECT_PAGE) !== page; });
    previous.disabled = page === 0;
    next.disabled = page === pages - 1;
    section.querySelector('.pvp-option-pagination span').textContent = `${page + 1} / ${pages}`;
  });

  const DATA_URL = 'https://pvp-data.warmycat.com/gear_usage.json';
  let request = null;
  // The league switcher points this request at the selected league.
  function load() {
    if (!request) {
      const current = request = fetch(DATA_URL).then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return { metadata: data.metadata || {}, players: decode(data) };
      });
      current.catch(() => { if (request === current) request = null; });
    }
    return request;
  }

  window.RangerbookGearStats = { ...api, icon, effectSection, load, reset() { request = null; }, useLabels(value) { labels = { items: value.items || {}, effects: value.effects || {} }; } };
})();
