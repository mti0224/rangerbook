/* Team simulator page, for every signed-in member. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const page = $('teamSimulator');
  if (!page) return;
  const Model = window.RangerbookTeamSimulatorModel, V2 = window.RangerbookV2, auth = window.RangerbookAuth, icons = window.RangerbookUnitIcons;
  const {SLOTS,TEAM_SIZE,MAX_ENCHANT,MAX_TALENT} = Model;
  const STORE = 'rangerbook-team-simulator', PAGE_SIZE = 60;
  const root = new URL('../../',document.currentScript.src).href;
  const rangerImage = code => `https://rangers.lerico.net/res/${encodeURIComponent(code)}/${encodeURIComponent(code)}-thum.png`;
  const gearIcon = code => `https://rangers.lerico.net/res/gear_icon/${encodeURIComponent(code)}_icon.png`;
  const abilityIcon = icon => `https://rangers.lerico.net/res/ability_icon/${encodeURIComponent(icon)}`;
  const talentIcon = grade => `${root}assets/tlt_icon/tlt${grade}.png${grade === 0 ? '?v=20261222-icons1' : ''}`;
  const STAR_LEVEL = {HYPER:'04',ULTRA:'02'};
  const SLOT_LABEL = {WEAPON:'tag.weapon',ARMOR:'tag.armor',ACC:'tag.accessory'};
  const TEAM_LABEL = {pvpteam:'copy.pvp.defense.team',team1:1,team2:2,team3:3,team4:4,team5:5};
  const ELEMENTS = ['FIRE','WATER','TREE','LIGHT','DARK'], ROLES = ['STR','AGI','INT'];
  const LEVEL_FIELD = {basic:'enhance.basic',advanced:'enhance.advanced',skill:'enhance.skill',spec:'enhance.spec'};
  const BADGE = {basic:'main',advanced:'unlimit',skill:'skillplus',spec:'specialized'};

  const escape = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ui = (key,fallback) => window.RangerbookI18n?.t(key,fallback) || fallback || key;
  const uf = (key,args) => window.RangerbookI18n.format(key,args);
  const t = key => ui('simulator.'+key);
  const f = (key,...args) => uf('simulator.'+key,args);
  // Game terms come straight from the V2 catalog in the current language.
  const game = ref => V2.render(ref,V2.locale).replace(/\s*\n\s*/g,' ').trim();
  const local = value => window.RangerbookI18n?.uiText(String(value)) || String(value);
  const plain = value => Number(Number(value).toFixed(Math.abs(value) >= 1000 ? 0 : 2)).toLocaleString('en-US',{maximumFractionDigits:2});
  const measure = (value,unit) => unit === 'SECOND' ? f('seconds',plain(value)) : plain(value)+(unit === 'PERCENT' ? '%' : '');
  const signed = (value,unit) => (value > 0 ? '+' : '')+measure(value,unit);
  // Original value first, everything added by equipment and talents in red.
  const bonusHtml = parts => {
    const shown = parts.filter(([value]) => value).map(([value,unit]) => signed(value,unit));
    return shown.length ? `<span class="ts-bonus">(${escape(shown.join(' '))})</span>` : '';
  };

  // Equipment settings start folded. The slots opened here stay open for every Ranger.
  const opened = new Set();
  const units = Array(TEAM_SIZE).fill(null), details = new Map();
  let model, rangerList, gearList, selected = -1, teamsPromise, importedTeams, clearTimer;

  function setStatus(text = '',type = '') {
    // Shown on the page and in the Ranger dialog, which covers the page.
    document.querySelectorAll('[data-ts-status]').forEach(el => {el.textContent = !el.closest('dialog') || $('tsDetail').open ? text : '';el.className = `ts-status ${type}`.trim();});
  }

  /* ---------- data ---------- */
  async function loadRanger(code) {
    if (!details.has(code)) details.set(code,(async () => {
      const {ranger:record,abilities} = await V2.singleRanger(code);
      const bundle = await V2.data('fast/ranger/'+encodeURIComponent(code));
      return {ranger:bundle.rangers[0],record,abilities,abilityRows:bundle.abilities};
    })().catch(error => {details.delete(code);throw error;}));
    const loaded = await details.get(code);
    details.set(code,loaded);
    return loaded;
  }
  const detail = unit => details.get(unit.code);
  async function loadCatalogs() {
    const [gear,list,effects] = await Promise.all([V2.gearCatalog(),V2.units(),V2.data('equipment-effects')]);
    model = Model.create(window.RangerbookTeamAnalysisModel,window.RangerbookTeamOverviewModel,{equipment:gear.equipment,effects:effects.effects});
    const rows = (items,code) => items.map(item => ({item,code:item[code],name:game(item.nameKey)}))
      .filter(row => !/[ㄱ-ㆎ가-힣]|TST/i.test(row.name) && !/_test_/.test(row.code));
    const newest = (a,b) => b.item.starGrade-a.item.starGrade;
    rangerList = rows(list.rangers,'rangerCode').reverse().sort(newest);
    gearList = rows(gear.equipment,'equipCode').reverse().sort(newest);
  }

  /* The team stays in this tab only, so a reload keeps it and closing the tab removes it. */
  function save() {
    try {sessionStorage.setItem(STORE,JSON.stringify({units,opened:[...opened]}));} catch (_) {/* Storage is optional. */}
  }
  async function restore() {
    let stored;
    try {stored = JSON.parse(sessionStorage.getItem(STORE));} catch (_) {return;}
    if (!Array.isArray(stored?.units)) return;
    if (Array.isArray(stored.opened)) SLOTS.filter(slot => stored.opened.includes(slot)).forEach(slot => opened.add(slot));
    await placeAll(stored.units);
  }
  async function placeAll(values) {
    const loaded = await Promise.all(values.slice(0,TEAM_SIZE).map(value => value?.code ? loadRanger(value.code).catch(() => null) : null));
    for (let i = 0;i < TEAM_SIZE;i++) units[i] = loaded[i] ? model.cleanUnit(values[i],loaded[i].ranger) : null;
    return values.filter((value,i) => value?.code && !loaded[i]).length;
  }

  /* ---------- team ---------- */
  const starImage = (row,className) => row?.starGrade ? `<img class="${className}" src="${root}assets/star_layer/com_level${row.starGrade >= (row.evolution === 'HYPER' ? 8 : 6) && STAR_LEVEL[row.evolution] || '01'}_star${String(row.starGrade).padStart(2,'0')}.png" alt="" aria-hidden="true">` : '';
  function gearBadge(state) {
    const stage = [...model.stagesOf(model.gear(state.code))].reverse().find(key => state.levels[key] > 0) || 'basic', level = state.levels[stage];
    return `<img class="pvp-player-unit-equipment-upgrade" src="${root}assets/main_icon/gear_${BADGE[stage]}_upgrade_${level === MAX_ENCHANT ? 'max' : level}.png" alt="${level === MAX_ENCHANT ? 'MAX' : '+'+level}">`;
  }
  function gearThumb(unit,slot,effects) {
    const state = unit.gear[slot], label = ui(SLOT_LABEL[slot]);
    if (!state) return `<span class="pvp-player-unit-equipment-slot" title="${escape(label)}"><span class="pvp-player-unit-equipment-image pvp-player-unit-equipment-empty" aria-hidden="true">—</span></span>`;
    const gear = model.gear(state.code), off = effects?.advanced && !effects.advanced.active;
    const title = `${label}：${game(gear.nameKey)}${off ? ` (${t('inactive')})` : ''}`;
    return `<span class="pvp-player-unit-equipment-slot${off ? ' ts-off' : ''}" title="${escape(title)}"><img class="pvp-player-unit-equipment-image" src="${gearIcon(state.code)}" alt="">${starImage(gear,'pvp-player-unit-equipment-star')}${gearBadge(state)}</span>`;
  }
  function renderTeam() {
    $('tsGrid').innerHTML = units.map((unit,i) => {
      if (!unit) return `<button type="button" class="pvp-player-unit-button pvp-player-unit-button--level ts-empty-slot" data-slot-index="${i}" aria-label="${escape(f('slot',i+1)+'：'+t('addRanger'))}"><span class="ts-plus" aria-hidden="true">+</span><span>${escape(t('addRanger'))}</span></button>`;
      const {ranger} = detail(unit), result = model.calculate(unit,ranger), name = game(ranger.nameKey);
      return `<button type="button" class="pvp-player-unit-button pvp-player-unit-button--level${i === selected ? ' is-selected' : ''}" data-slot-index="${i}" aria-pressed="${i === selected}" title="${escape(name)}">
        <span class="pvp-player-unit-image-wrap ranger-icon-portrait"><img class="pvp-player-unit-image" src="${rangerImage(unit.code)}" alt="">${icons.element(ranger.elementType)}
          ${unit.talent ? `<img class="pvp-player-unit-talent-corner" src="${talentIcon(unit.talent)}" alt="">` : ''}${starImage(ranger,'pvp-player-unit-star')}</span>
        <span class="pvp-player-unit-equipment-row">${SLOTS.map(slot => gearThumb(unit,slot,result.gear[slot])).join('')}</span>
        <span class="pvp-player-unit-name">${escape(name)}</span><span class="pvp-player-unit-level">Lv. ${unit.level}</span></button>`;
    }).join('');
  }

  /* ---------- settings ---------- */
  const options = (rows,value) => rows.map(([key,label]) => `<option value="${escape(key)}"${String(key) === String(value) ? ' selected' : ''}>${escape(label)}</option>`).join('');
  const select = (field,label,rows,value,slot = '') => `<label class="ts-field"><span>${escape(label)}</span><select data-field="${field}"${slot ? ` data-gear-slot="${slot}"` : ''}>${options(rows,value)}</select></label>`;
  // Icons with a radio button on the left; each name is a tooltip and the accessible label.
  const iconChoice = (field,label,rows,value) => `<fieldset class="ts-field ts-icon-field"><legend>${escape(label)}</legend>
    <span class="ts-icon-options">${rows.map(row => `<label class="ts-icon-option" title="${escape(row.name)}"><input type="radio" name="ts-${field}" value="${escape(row.value)}" data-field="${field}" aria-label="${escape(row.name)}"${row.value === value ? ' checked' : ''}><img src="${escape(row.icon)}" alt=""></label>`).join('')}</span></fieldset>`;
  const enhanceRows = Array.from({length:MAX_ENCHANT+1},(_,i) => [i,i === MAX_ENCHANT ? 'Max' : '+'+i]);
  const gradeRows = grades => Array.from({length:grades},(_,i) => [i+1,'Lv. '+(i+1)]);
  const line = (label,value,active,note = '') => `<li class="ts-effect${active ? '' : ' ts-off'}"><span>${escape(label)}</span><strong>${escape(value)}</strong>${note ? `<small>${escape(note)}</small>` : ''}</li>`;
  const conditionText = condition => condition ? game('CUSTOM:EQUIP_RANGER_TYPE_'+condition.value) : '';
  const offNote = reason => `${t('inactive')}：${t(reason)}`;

  function gearSettings(unit,slot,effects) {
    const state = unit.gear[slot], label = ui(SLOT_LABEL[slot]);
    if (!state) return `<section class="ts-gear ts-gear-empty"><h4>${escape(label)}</h4><button type="button" class="ts-button" data-action="pick-gear" data-gear-slot="${slot}">${escape(t('chooseGear'))}</button></section>`;
    const {gear,basic,advanced,skill,spec} = effects, limits = model.gradeLimits(gear,state.option);
    const block = (title,fields,lines) => `<div class="ts-gear-block"><h5>${escape(title)}</h5><div class="ts-fields">${fields}</div><ul class="ts-effects">${lines}</ul></div>`;
    const level = stage => select('level:'+stage,t(LEVEL_FIELD[stage]),enhanceRows,state.levels[stage],slot);
    const grade = (key,text) => select('grade:'+key,t(text),gradeRows(limits[key]),Math.min(state.grades[key],limits[key]),slot);
    // Up to 100 levels are a list. Beyond that a level is about one point, so the value itself is typed.
    const rolls = basic.filter(e => e.option.range.min !== e.option.range.max).map(e => {
      const {range,valueGrades} = e.option, low = Math.min(range.min,range.max), high = Math.max(range.min,range.max);
      if (valueGrades <= 100) return select('roll:'+e.optionKey,`${game(e.optionKey)} ${t('effectLevel')}`,Array.from({length:valueGrades},(_,i) => {
        const value = model.rollValue(e.option,i+1);
        return [value,`Lv. ${i+1}（${measure(value,e.unit)}）`];
      }),e.base,slot);
      return `<label class="ts-field"><span>${escape(f('startValue',game(e.optionKey)))}</span><input type="number" step="${valueGrades > 1 ? Number(((high-low)/(valueGrades-1)).toFixed(6)) : 'any'}" min="${low}" max="${high}" value="${e.base}" data-field="roll:${escape(e.optionKey)}" data-gear-slot="${slot}" title="${escape(`${plain(range.min)} ~ ${measure(range.max,e.unit)}`)}"></label>`;
    }).join('');
    const html = [block(ui('gear.normalOptions'),level('basic')+rolls,basic.map(e => line(game(e.optionKey),signed(e.value,e.unit),true)).join(''))];
    if (advanced) html.push(block(ui('gear.highLevelOptions'),
      select('option',ui('table.effect'),model.advancedOptions(gear).map(o => [o.optionKey,game(o.optionKey)]),state.option,slot)+level('advanced')+grade('advanced','effectLevel'),
      line(game(advanced.optionKey),signed(advanced.value,advanced.unit),advanced.active && !advanced.duplicate,`${ui('gear.condition')}${conditionText(advanced.condition)}${!advanced.active ? `｜${offNote('reasonCondition')}` : advanced.duplicate ? `｜${t('duplicate')}` : ''}`)));
    if (skill.length) html.push(block('Skill+',level('skill')+grade('skill','effectLevel'),
      skill.map(e => line(`${game('CUSTOM:'+e.effectCode)}（${ui(e.dimension === 'DURATION' ? 'table.effectiveDuration' : 'table.coefficient')}）`,signed(e.value,e.unit),e.active && !e.duplicate,!e.active ? offNote('reasonSkill') : e.duplicate ? t('duplicate') : '')).join('')));
    if (spec) html.push(block('Spec+',level('spec')+grade('specBasic','specBasicLevel')+(spec.rolls ? grade('specSpecial','specSpecialLevel') : ''),
      spec.basic.map(e => line(game(e.optionKey),signed(e.value,e.unit),true)).join('')+specialText(spec).map(text => `<li class="ts-effect ts-effect-text">${escape(text)}</li>`).join('')));
    return `<section class="ts-gear"><header class="ts-gear-head">${gearThumb(unit,slot,effects)}<h4><button type="button" class="ts-fold" data-action="fold-gear" data-gear-slot="${slot}" aria-expanded="${opened.has(slot)}" aria-controls="tsGear-${slot}"><span><small>${escape(label)}</small><strong>${escape(game(gear.nameKey))}</strong></span></button></h4>
      <div class="ts-gear-actions"><button type="button" class="ts-button" data-action="pick-gear" data-gear-slot="${slot}">${escape(t('change'))}</button><button type="button" class="ts-button" data-action="remove-gear" data-gear-slot="${slot}">${escape(t('remove'))}</button></div></header><div id="tsGear-${slot}"${opened.has(slot) ? '' : ' hidden'}>${html.join('')}</div></section>`;
  }
  function specialText(spec) {
    return spec.special.map(e => {
      if (e.option.descriptionKey) return `${game({key:e.option.descriptionKey,bindings:e.bindings})}${e.chance < 100 ? `（${ui('table.probability')} ${plain(e.chance)}%）` : ''}`;
      return `${game(e.nameKey)} ${e.value === null ? '' : signed(e.value,e.unit)}`;
    });
  }
  function abilityName(unit,code) {
    const row = detail(unit).abilities[code];
    return row ? game(row.__v2.nameKey) : code;
  }
  function renderSettings(unit,result) {
    const {ranger} = detail(unit), max = window.RangerbookTeamOverviewModel.limits(ranger)?.max || 1;
    const awakenings = model.awakenings(ranger);
    const talentRows = Array.from({length:MAX_TALENT+1},(_,i) => ({value:i,name:i ? uf('dynamic.talentStage',[i]) : ui('dynamic.talentLocked'),icon:talentIcon(i)}));
    // On phones and tablets, focusing a select opens its menu again right after a choice.
    const active = window.RangerbookFilterSelect?.selectOf(document.activeElement) || document.activeElement, reopens = active?.tagName === 'SELECT' && matchMedia('(pointer: coarse)').matches;
    const focus = active?.dataset?.field && !reopens && [active.dataset.field,active.dataset.gearSlot || ''];
    $('tsSettings').innerHTML = `<header class="ts-ranger-head"><span class="pvp-player-detail-portrait ranger-icon-portrait"><img src="${rangerImage(unit.code)}" alt="">${icons.element(ranger.elementType)}</span>
        <div class="ts-ranger-name">${icons.category('type',ranger.roleType)}<h3>${escape(game(ranger.nameKey))}</h3></div>
        <div class="ts-gear-actions"><button type="button" class="ts-button" data-action="pick-ranger">${escape(t('change'))}</button><button type="button" class="ts-button" data-action="remove-ranger">${escape(t('remove'))}</button></div></header>
      <div class="ts-fields ts-ranger-fields">
        <label class="ts-field ts-level"><span>${escape(ui('copy.level'))}（1–${max}）</span><span class="ts-level-inputs"><input type="range" min="1" max="${max}" value="${unit.level}" data-field="unitLevel" aria-label="${escape(ui('copy.level'))}"><input type="number" min="1" max="${max}" value="${unit.level}" data-field="unitLevelNumber" aria-label="${escape(ui('copy.level'))}"></span></label>
        ${ranger.talents ? iconChoice('talent',t('talentStage'),talentRows,unit.talent) : `<p class="ts-field ts-note">${escape(t('noTalent'))}</p>`}
        ${awakenings.length ? iconChoice('awake',ui('copy.awakened.abilities'),awakenings.map(a => ({value:a.abilityCode,name:abilityName(unit,a.abilityCode),icon:abilityIcon(detail(unit).abilities[a.abilityCode]?.icon)})),unit.awake) : ''}
      </div>${SLOTS.map(slot => gearSettings(unit,slot,result.gear[slot])).join('')}`;
    if (focus) [...$('tsSettings').querySelectorAll('[data-field]')].find(el => el.dataset.field === focus[0] && (el.type !== 'radio' || el.checked) && (el.dataset.gearSlot || '') === focus[1])?.focus({preventScroll:true});
  }

  /* ---------- calculated values ---------- */
  function statBase(row,ranger) {
    if (row.id === 'movementSpeed') return game({templateKey:'UI:dynamic.moveSpeed.'+ranger.stats.moveSpeed.rating,args:[row.base]});
    if (row.id === 'attackSpeed') return game({templateKey:'UI:dynamic.attackSpeed.'+ranger.stats.attackSpeed.rating,args:[row.base]});
    return measure(row.base,row.unit);
  }
  function skillHtml(entry,record,index) {
    const {skill,rate,cooldown,effects} = entry, group = record['技能'+(index+1)]?.['技能組'] || [];
    const cell = (base,bonus) => {
      const text = !base || base === '-' ? '' : local(base);
      return text || bonus ? `<span class="ts-value">${escape(text)}${bonus}</span>` : '-';
    };
    return `<article class="ts-skill"><h5>${escape(game(skill.nameKey) || skill.skillCode)}</h5>
      <dl class="ts-stats"><div><dt>${escape(ui('detail.activationChance'))}</dt><dd>${escape(measure(rate.base,'PERCENT'))}${bonusHtml([[rate.bonus,'PERCENT']])}</dd></div>
      <div><dt>${escape(ui('table.skillCooldown'))}</dt><dd>${escape(measure(cooldown.base,'SECOND'))}${bonusHtml([[cooldown.seconds,'SECOND'],[cooldown.percent,'PERCENT']])}</dd></div></dl>
      <div class="ts-table-wrap"><table class="ts-table"><thead><tr><th>${escape(ui('table.effect'))}</th><th>${escape(ui('table.coefficient'))}</th><th>${escape(ui('table.effectiveDuration'))}</th></tr></thead><tbody>
      ${effects.map((e,i) => `<tr><td>${escape(game('CUSTOM:'+e.effect.effectCode))}</td><td>${cell(group[i]?.['係數'],bonusHtml([[e.magnitude,'PERCENT']]))}</td><td>${cell(group[i]?.['有效時間'],bonusHtml([[e.duration,'SECOND']]))}</td></tr>`).join('')}</tbody></table></div></article>`;
  }
  function talentHtml(result) {
    const rows = [...result.majors.map(m => ({step:m.talentStep,active:m.active,text:game(m.descriptionKey)})),
      ...result.enhancements.map(e => ({step:e.talentStep,active:e.active,text:game(e.localizedEffect)}))].sort((a,b) => a.step-b.step);
    return `<ul class="ts-talents ts-talent-list">${rows.map(r => `<li class="${r.active ? '' : 'ts-off'}"><img src="${talentIcon(r.step)}" alt="${escape(uf('dynamic.talentStage',[r.step]))}"><span>${escape(r.text)}${r.active ? '' : `<small>${escape(offNote('reasonTalent'))}</small>`}</span></li>`).join('')}</ul>`;
  }
  function abilityHtml(unit,ranger) {
    const {abilities} = detail(unit), codes = [...(ranger.abilityCodes || []),...(unit.awake ? [unit.awake] : [])];
    return `<ul class="ts-talents">${codes.map(code => {
      const row = abilities[code];
      return row ? `<li><img src="${abilityIcon(row.icon)}" alt=""><span><strong>${escape(abilityName(unit,code))}</strong>${code === unit.awake ? `<em>${escape(ui('copy.awakened.abilities'))}</em>` : ''}<small>${escape(game(row.__v2.descriptionKey))}</small></span></li>` : '';
    }).join('')}</ul>`;
  }
  function renderData(unit,result) {
    const {ranger,record} = detail(unit), section = (title,body) => `<section class="ts-data-section"><h4>${escape(title)}</h4>${body}</section>`;
    const stats = result.stats.map(row => `<div data-stat="${row.id}"><dt>${escape(ui('stats.'+row.id))}</dt><dd>${escape(statBase(row,ranger))}${bonusHtml([[row.bonus,row.bonusUnit]])}</dd></div>`);
    const others = result.others.map(row => `<div data-stat="${escape(Model.effectCode(row.optionKey))}"><dt>${escape(game(row.optionKey))}</dt><dd>${escape(measure(0,row.unit))}${bonusHtml([[row.bonus,row.unit]])}</dd></div>`);
    const special = SLOTS.flatMap(slot => result.gear[slot]?.spec ? specialText(result.gear[slot].spec) : []);
    $('tsData').innerHTML = `<h3>${escape(t('data'))}</h3>`+
      section(t('basicStats'),`<dl class="ts-stats">${stats.join('')}</dl>`)+
      (others.length ? section(t('otherStats'),`<dl class="ts-stats">${others.join('')}</dl>`) : '')+
      (result.skills.length ? section(ui('copy.skills'),result.skills.map((s,i) => skillHtml(s,record,i)).join('')) : '')+
      (special.length ? section(`Spec+ ${ui('gear.specialOptions')}`,`<ul class="ts-effects">${special.map(text => `<li class="ts-effect ts-effect-text">${escape(text)}</li>`).join('')}</ul>`) : '')+
      (ranger.talents ? section(ui('copy.talents'),talentHtml(result)) : '')+
      ((ranger.abilityCodes || []).length || unit.awake ? section(ui('ability.title'),abilityHtml(unit,ranger)) : '');
  }
  function renderAnalysis() {
    const view = window.RangerbookTeamAnalysis, slots = units.flatMap((unit,i) => unit ? [i] : []);
    if (!slots.length) return view.clear();
    const team = slots.map(i => units[i]), loaded = team.map(detail);
    view.show(model.analyzeTeam(team,loaded.map(d => d.ranger),loaded.flatMap(d => d.abilityRows)),i => openDetail(slots[i]),
      team.map(model.exportUnit),{teams:importedTeams});
  }
  function render({settings = true} = {}) {
    const unit = units[selected];
    renderTeam();
    // While the dialog is open the analysis is behind it; closing the dialog updates it.
    if (!$('tsDetail').open) renderAnalysis();
    if (unit) {
      const result = model.calculate(unit,detail(unit).ranger);
      if (settings) renderSettings(unit,result);
      renderData(unit,result);
    }
    save();
  }

  function openDetail(index,view = 'data') {
    selected = index;
    showView(view);
    render();
    const dialog = $('tsDetail');
    if (!dialog.open) {dialog.showModal();document.body.classList.add('modal-open');}
    $('tsSettings').scrollTop = $('tsData').scrollTop = 0;
  }
  function closedDetail() {
    const index = selected;
    selected = -1;
    document.body.classList.remove('modal-open');
    render();
    $('tsGrid').querySelector(`[data-slot-index="${index}"]`)?.focus({preventScroll:true});
  }
  // Narrow screens show the settings and the values one at a time.
  function showView(view) {
    $('tsDetail').dataset.view = view;
    $('tsViews').querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed',button.dataset.view === view));
  }

  /* ---------- pickers ---------- */
  function openDialog(title,body,className = '') {
    const dialog = document.createElement('dialog');
    dialog.className = `ts-dialog ${className}`.trim();
    dialog.setAttribute('aria-label',title);
    dialog.setAttribute('data-i18n-ignore','');
    dialog.innerHTML = `<header class="modal-frame-head"><h2>${escape(title)}</h2><button type="button" class="modal-frame-close ts-close" aria-label="${escape(ui('copy.close'))}">×</button></header><div class="modal-frame-body ts-dialog-body">${body}</div>`;
    dialog.querySelector('.ts-close').addEventListener('click',() => dialog.close());
    dialog.addEventListener('close',() => {document.body.classList.toggle('modal-open',$('tsDetail').open);dialog.remove();});
    window.RangerbookDialog.dismissOutside(dialog);
    document.body.append(dialog);
    document.body.classList.add('modal-open');
    dialog.showModal();
    return dialog;
  }
  const search = value => String(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  function openPicker({title,placeholder,rows,filters,test,card,choose}) {
    const dialog = openDialog(title,`<div class="ts-picker-filters"><input type="search" class="ts-search" placeholder="${escape(placeholder)}" aria-label="${escape(placeholder)}">${filters}</div><p class="ts-count" role="status"></p><div class="ts-picker-grid"></div><button type="button" class="ts-button ts-more">${escape(t('more'))}</button>`,'ts-picker');
    const grid = dialog.querySelector('.ts-picker-grid'), input = dialog.querySelector('.ts-search'), more = dialog.querySelector('.ts-more');
    let shown = PAGE_SIZE;
    const update = () => {
      const words = search(input.value), values = Object.fromEntries([...dialog.querySelectorAll('[data-filter]')].map(el => [el.dataset.filter,el.type === 'checkbox' ? el.checked : el.value]));
      const found = rows.filter(row => (!words || search(row.name).includes(words)) && test(row,values));
      dialog.querySelector('.ts-count').textContent = found.length ? f('results',Math.min(shown,found.length),found.length) : t('noResults');
      grid.innerHTML = found.slice(0,shown).map(card).join('');
      more.hidden = found.length <= shown;
    };
    dialog.querySelector('.ts-picker-filters').addEventListener('input',() => {shown = PAGE_SIZE;update();});
    more.addEventListener('click',() => {shown += PAGE_SIZE;update();});
    grid.addEventListener('click',event => {
      const code = event.target.closest('[data-code]')?.dataset.code;
      if (code) {dialog.close();choose(code);}
    });
    update();
  }
  const filterSelect = (name,label,rows) => `<select data-filter="${name}" aria-label="${escape(label)}">${options([['',`${label}：${ui('ui.all')}`],...rows],'')}</select>`;
  const elementLabel = code => ui('tag.'+(code === 'TREE' ? 'wood' : code.toLowerCase()));
  const starRows = list => [...new Set(list.map(r => r.item.starGrade))].sort((a,b) => b-a).map(n => [n,uf('dynamic.stars',[n])]);
  function pickRanger(index) {
    openPicker({title:t('chooseRanger'),placeholder:t('searchRanger'),rows:rangerList,
      filters:filterSelect('star',ui('ranger.star'),starRows(rangerList))+filterSelect('role',ui('ranger.type'),ROLES.map(r => [r,ui('tag.'+r.toLowerCase())]))+filterSelect('element',ui('ranger.element'),ELEMENTS.map(e => [e,elementLabel(e)])),
      test:({item},v) => (!v.star || item.starGrade === Number(v.star)) && (!v.role || item.roleType === v.role) && (!v.element || item.elementType === v.element),
      card:({item,code,name}) => `<button type="button" class="ts-choice" data-code="${escape(code)}" title="${escape(name)}"><span class="ts-choice-image ranger-icon-portrait"><img src="${rangerImage(code)}" alt="" loading="lazy">${icons.element(item.elementType)}${starImage(item,'pvp-player-unit-star')}</span><span>${escape(name)}</span></button>`,
      choose:async code => {
        setStatus(t('loading'));
        try {
          const {ranger} = await loadRanger(code);
          // Changing the Ranger keeps the equipment that is already in the slot.
          units[index] = {...model.newUnit(ranger),gear:units[index]?.gear || {}};
          setStatus();openDetail(index,'settings');
        } catch (error) {console.error(error);setStatus(t('loadFailed'),'error');}
      }});
  }
  function pickGear(slot) {
    const unit = units[selected], {ranger} = detail(unit), rows = gearList.filter(row => row.item.equipType === slot);
    const usable = item => window.RangerbookTeamAnalysisModel.conditionMatches(item.highLevelOptions?.targetCondition,ranger) === true;
    openPicker({title:`${t('chooseGear')}：${ui(SLOT_LABEL[slot])}`,placeholder:t('searchGear'),rows,
      filters:filterSelect('star',ui('ranger.star'),starRows(rows))+filterSelect('condition',ui('filter.trigger'),[...ROLES,...ELEMENTS].map(c => [c,conditionText({value:c})]))+
        `<label class="ts-check"><input type="checkbox" data-filter="usable"><span>${escape(t('usableOnly'))}</span></label>`,
      test:({item},v) => (!v.star || item.starGrade === Number(v.star)) && (!v.condition || item.highLevelOptions?.targetCondition?.value === v.condition) && (!v.usable || usable(item)),
      card:({item,code,name}) => `<button type="button" class="ts-choice${item.highLevelOptions && !usable(item) ? ' ts-off' : ''}" data-code="${escape(code)}" title="${escape(name)}"><span class="ts-choice-image"><img src="${gearIcon(code)}" alt="" loading="lazy">${starImage(item,'pvp-player-unit-star')}</span><span>${escape(name)}</span><small>${escape(conditionText(item.highLevelOptions?.targetCondition))}</small></button>`,
      choose:code => {unit.gear[slot] = model.newGear(code);render();}});
  }

  /* ---------- import ---------- */
  const teamLabel = key => typeof TEAM_LABEL[key] === 'number' ? uf('dynamic.team',[TEAM_LABEL[key]]) : ui(TEAM_LABEL[key]);
  const teamListHtml = teams => `<div class="ts-team-list">${teams.map(team => `<button type="button" class="ts-team" data-team="${team.key}"><strong>${escape(teamLabel(team.key))}</strong><span>${team.units.map(u => `<img src="${rangerImage(u.unitCode)}" alt="" loading="lazy">`).join('')}</span></button>`).join('')}</div>`;
  // Only an older import of the member's own teams can lack effect levels; a live query always has them.
  async function placeTeam(team,allTeams,label,own = false) {
    setStatus(t('loading'));
    try {
      importedTeams = allTeams;
      const imported = team.units.map(model.importUnit), failed = await placeAll(imported.map(x => x.value));
      render();
      setStatus([f('imported',label),own && imported.some(x => x.missing.length) ? t('importGrades') : '',failed ? f('importFailed',failed) : ''].filter(Boolean).join(' '),failed ? 'error' : 'success');
    } catch (error) {console.error(error);setStatus(t('loadFailed'),'error');}
  }
  async function openImport() {
    const dialog = openDialog(t('import'),`<p role="status">${escape(t('loading'))}</p>`), body = dialog.querySelector('.ts-dialog-body');
    const link = `<a class="ts-button" href="${root}personal-teams/">${escape(ui('nav.teamAnalysis'))}</a>`;
    try {
      teamsPromise ||= auth.api('/member/personal-teams');
      const payload = await teamsPromise, teams = Model.importableTeams(payload?.teams);
      if (!payload?.bound || !teams.length) {
        teamsPromise = null;
        body.innerHTML = `<p>${escape(t(payload?.bound ? 'importEmpty' : 'importUnbound'))}</p>${link}`;
        return;
      }
      body.innerHTML = `<p>${escape(t('importNote'))}</p>${teamListHtml(teams)}`;
      body.addEventListener('click',event => {
        const team = teams.find(x => x.key === event.target.closest('[data-team]')?.dataset.team);
        if (team) {dialog.close();placeTeam(team,payload.teams,teamLabel(team.key),true);}
      });
    } catch (error) {
      teamsPromise = null;
      body.innerHTML = `<p role="alert">${escape(error.message || t('loadFailed'))}</p>`;
    }
  }
  /* Teams of any player, for the accounts that may query player teams. The server checks the same right.
     The search works like the player team page: nickname or 8-character game ID, then a live query. */
  function openPlayerImport() {
    const dialog = openDialog(t('importPlayer'),`<p>${escape(t('importPlayerNote'))}</p>
      <div class="ts-player-search"><label class="gid-search-mode"><span>${escape(ui('playerSearch.method'))}</span><select>${options([['nickname',ui('playerSearch.nickname')],['gid',ui('playerSearch.gid')]],'nickname')}</select></label>
      <label class="pvp-search-field"><span></span><input class="pvp-search-input" type="search" autocomplete="off" aria-controls="tsPlayerResults"></label></div>
      <p class="pvp-search-status" role="status" aria-live="polite"></p><div id="tsPlayerResults" class="pvp-search-suggestions" hidden></div><div class="ts-player-teams" hidden></div>`,'ts-player-import');
    const mode = dialog.querySelector('.gid-search-mode select'), input = dialog.querySelector('.pvp-search-input'), status = dialog.querySelector('.pvp-search-status');
    const results = dialog.querySelector('.pvp-search-suggestions'), teamBox = dialog.querySelector('.ts-player-teams');
    const byGid = () => mode.value === 'gid';
    const say = (text = '',type = '') => {status.textContent = text;status.className = `pvp-search-status ${type}`.trim();};
    const playerName = item => item.name || ui('admin.personal.status.unknownName');
    // Every new search, choice or mode makes the answers that are still on their way outdated.
    let sequence = 0, timer, items = [], player, payload, teams = [], chosenText = null;
    const reset = () => {
      clearTimeout(timer);sequence++;
      items = [];teams = [];player = payload = chosenText = null;
      results.hidden = teamBox.hidden = true;results.innerHTML = teamBox.innerHTML = '';
      say();
    };
    const setMode = () => {
      reset();
      input.value = '';input.maxLength = byGid() ? 8 : 80;
      input.placeholder = ui(byGid() ? 'playerSearch.gidPlaceholder' : 'playerSearch.nicknamePlaceholder');
      input.previousElementSibling.textContent = ui(byGid() ? 'playerSearch.gid' : 'playerSearch.nickname');
    };
    async function runSearch(query) {
      const current = ++sequence, gid = byGid();
      say(ui('playerSearch.loading'));
      try {
        const found = await auth.api(`/super-admin/player-search?q=${encodeURIComponent(query)}&limit=50${gid ? '&mode=gid' : ''}`);
        if (current !== sequence) return;
        if (gid && found?.searchMode !== 'gid') throw new Error('The game ID search is not supported');
        items = found?.items || [];
        results.innerHTML = items.length ? items.map((item,i) => `<button type="button" class="pvp-search-suggestion" data-player="${i}"><strong>${escape(playerName(item))}</strong>${item.guildName || item.tier ? `<small>${escape([item.guildName,item.tier].filter(Boolean).join(' · '))}</small>` : ''}</button>`).join('')
          : `<div class="pvp-search-empty">${escape(ui(gid ? 'playerSearch.empty' : 'copy.no.matching.player.name.found'))}</div>`;
        results.hidden = false;
        say(!items.length ? '' : gid ? ui('playerSearch.found') : uf('site.dynamic.searchCount',[found.count]));
      } catch (error) {
        if (current === sequence) say(error.status === 429 ? ui('playerSearch.rate') : gid ? ui('playerSearch.unavailable') : error.message || t('loadFailed'),'error');
      }
    }
    async function choose(item) {
      reset();
      const current = sequence;
      player = item;
      if (!byGid()) input.value = item.name || '';
      chosenText = input.value;
      if (item.hasPvpRecord === false) return say(ui('playerSearch.noPvp'));
      say(ui('copy.loading.the.player.s.current.team'));
      try {
        const answer = await auth.api('/super-admin/player-team-query',{method:'POST',body:JSON.stringify({uid:item.uid})});
        if (current !== sequence) return;
        payload = answer;teams = Model.importableTeams(answer?.teams);
        say(teams.length ? '' : t('importPlayerEmpty'));
        teamBox.innerHTML = `<p class="ts-player-name"><strong>${escape(playerName(item))}</strong><small>${escape([Number.isInteger(item.level) ? `Lv. ${item.level}` : '',item.guildName,item.tier].filter(Boolean).join(' · '))}</small></p>${teamListHtml(teams)}`;
        teamBox.hidden = !teams.length;
      } catch (error) {
        if (current === sequence) say(ui(error.status === 429 ? 'playerSearch.rate' : 'copy.unable.to.retrieve.player.team.data'),'error');
      }
    }
    mode.addEventListener('change',() => {setMode();input.focus();});
    input.addEventListener('input',() => {
      // Some keyboards report the finished word once more after a player is chosen.
      if (input.value === chosenText) return;
      reset();
      const query = input.value.trim();
      if (!query) return;
      if (byGid() && !/^[0-9a-f]{8}$/i.test(query)) return say(ui('playerSearch.invalid'),'error');
      timer = setTimeout(runSearch,180,query);
    });
    dialog.addEventListener('keydown',event => {
      const rows = [...results.querySelectorAll('[data-player]')], at = rows.indexOf(document.activeElement);
      if (!rows.length || !['ArrowDown','ArrowUp'].includes(event.key) || at < 0 && event.target !== input) return;
      event.preventDefault();
      (event.key === 'ArrowDown' ? rows[Math.min(at+1,rows.length-1)] : rows[at-1] || input).focus();
    });
    results.addEventListener('click',event => {
      const item = items[event.target.closest('[data-player]')?.dataset.player];
      if (item) choose(item);
    });
    teamBox.addEventListener('click',event => {
      const team = teams.find(x => x.key === event.target.closest('[data-team]')?.dataset.team);
      if (!team) return;
      const label = `${playerName(player)}｜${teamLabel(team.key)}`, all = payload.teams;
      dialog.close();placeTeam(team,all,label);
    });
    dialog.addEventListener('close',reset);
    setMode();
    // On phones the keyboard would cover the dialog before anything is read.
    if (!matchMedia('(pointer: coarse)').matches) input.focus();
  }
  /* ---------- events ---------- */
  function change(element,final) {
    const unit = units[selected], {field,gearSlot} = element.dataset;
    if (!unit || !field) return;
    if (field === 'unitLevel' || field === 'unitLevelNumber') {
      // Do not fight the person while the number is still being typed.
      if (!final && !element.value) return;
      const level = Math.min(Number(element.max),Math.max(1,Math.round(Number(element.value)) || 1));
      unit.level = level;
      $('tsSettings').querySelectorAll('[data-field^="unitLevel"]').forEach(el => {if (el !== element || final) el.value = level;});
      return render({settings:false});
    }
    if (!final) return;
    const [kind,key] = [field.split(':')[0],field.slice(field.indexOf(':')+1)], gear = unit.gear[gearSlot];
    if (kind === 'talent') unit.talent = Number(element.value);
    else if (kind === 'awake') unit.awake = element.value;
    else if (kind === 'level') model.setLevel(gear,key,Number(element.value));
    else if (kind === 'grade') gear.grades[key] = Number(element.value);
    else if (kind === 'option') gear.option = element.value;
    else if (kind === 'roll') gear.rolls[key] = model.snapRoll(model.gear(gear.code).normalOptions.find(o => o.optionKey === key),element.value === '' ? gear.rolls[key] : element.value);
    render();
  }
  function bind() {
    $('tsGrid').addEventListener('click',event => {
      const index = Number(event.target.closest('[data-slot-index]')?.dataset.slotIndex ?? NaN);
      if (!Number.isInteger(index)) return;
      if (!units[index]) return pickRanger(index);
      openDetail(index);
    });
    $('tsSettings').addEventListener('input',event => change(event.target,false));
    $('tsSettings').addEventListener('change',event => change(event.target,true));
    $('tsSettings').addEventListener('click',event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const {action,gearSlot} = button.dataset;
      if (action === 'pick-ranger') pickRanger(selected);
      else if (action === 'pick-gear') pickGear(gearSlot);
      else if (action === 'fold-gear') {
        const open = !opened.delete(gearSlot);
        if (open) opened.add(gearSlot);
        button.setAttribute('aria-expanded',open);
        $('tsGear-'+gearSlot).hidden = !open;
        save();
      }
      else if (action === 'remove-gear') {delete units[selected].gear[gearSlot];render();}
      else if (action === 'remove-ranger') {units[selected] = null;$('tsDetail').close();}
    });
    $('tsViews').addEventListener('click',event => {const view = event.target.closest('[data-view]')?.dataset.view;if (view) showView(view);});
    $('tsImport').addEventListener('click',openImport);
    $('tsImportPlayer').addEventListener('click',openPlayerImport);
    $('tsDetailClose').addEventListener('click',() => $('tsDetail').close());
    $('tsDetail').addEventListener('close',closedDetail);
    window.RangerbookDialog.dismissOutside($('tsDetail'));
    const clear = $('tsClear'), reset = () => {clearTimeout(clearTimer);delete clear.dataset.armed;clear.textContent = t('clear');};
    clear.addEventListener('click',() => {
      if (clear.dataset.armed) {reset();units.fill(null);setStatus();render();return;}
      if (!units.some(Boolean)) return;
      clear.dataset.armed = '1';clear.textContent = t('clearConfirm');clearTimer = setTimeout(reset,4000);
    });
    document.addEventListener('error',event => {if (event.target instanceof HTMLImageElement && event.target.closest('#teamSimulator,.ts-dialog')) event.target.style.visibility = 'hidden';},true);
  }

  async function start() {
    const user = await auth.ready();
    await window.RangerbookI18n?.ready;
    const allowed = user.logged_in && !user.must_change_password && !user.mfa_required && !user.setup_required;
    $('tsGate').hidden = allowed;
    if (!allowed) {
      // The shared translator may run later, so its key must change with the text.
      $('tsGate').dataset.i18n = 'member.loginRequired';
      $('tsGate').textContent = ui('member.loginRequired');
      try {sessionStorage.removeItem(STORE);} catch (_) {}
      return;
    }
    page.hidden = false;
    $('tsImportPlayer').hidden = !auth.canQueryPlayers();
    setStatus(t('loading'));
    try {
      await loadCatalogs();
      bind();
      await restore();
      setStatus();
      render();
      $('tsContent').hidden = false;
    } catch (error) {console.error('Team simulator unavailable',error);setStatus(t('loadFailed'),'error');}
  }
  window.addEventListener('rangerbook:auth-changed',event => {
    if (page.hidden) return;
    if (!event.detail?.logged_in) return location.reload();
    $('tsImportPlayer').hidden = !auth.canQueryPlayers();
  });
  start();
})();
