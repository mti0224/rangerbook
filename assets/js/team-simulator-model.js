/* Pure calculations of the team simulator. Level growth and activation rules come from the
   team analysis models, so both features always agree on the same Ranger. */
(() => {
  'use strict';
  const SLOTS = ['WEAPON','ARMOR','ACC'], TEAM_SIZE = 10, MAX_ENCHANT = 5, MAX_GRADE = 10, MAX_TALENT = 4;
  // The game opens each enhancement stage only after the previous one is complete.
  const STAGES = ['basic','advanced','skill','spec'];
  const PREFIX = 'EQUIP:GEAR_FILTER_';
  const optionKey = code => PREFIX+code+'_nm';
  const effectCode = key => String(key || '').replace(PREFIX,'').replace(/_nm$/,'');
  const finite = value => value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
  const round = value => Math.round(value*1e6)/1e6;
  const clamp = (value,low,high) => Math.min(high,Math.max(low,value));
  const whole = (value,low,high,fallback) => finite(value) ? clamp(Math.round(Number(value)),low,high) : fallback;

  /* relative: percent of the original value; flat: added as is; points: percentage points. */
  const STATS = [
    {id:'hp', stat:['hp'], growth:'hpIncreaseAmount', relative:['HP_MUL'], flat:['HP_ADD']},
    {id:'physicalAttack', stat:['attack','physical'], growth:'attackIncreaseAmount', relative:['ALL_ATK_MUL','GATK_MUL'], flat:['GATK_ADD'], shared:['ALL_ATK_ADD']},
    {id:'magicAttack', stat:['attack','magical'], growth:'specialAttackDelta', relative:['ALL_ATK_MUL','SATK_MUL'], flat:['SATK_ADD'], shared:['ALL_ATK_ADD']},
    {id:'physicalDefense', stat:['defense','physical'], growth:'generalDefenceDelta', relative:['GDEF_MUL'], flat:['GDEF_ADD']},
    {id:'magicDefense', stat:['defense','magical'], growth:'specialDefenceDelta', relative:['SDEF_MUL'], flat:['SDEF_ADD']},
    {id:'attackRange', stat:['attackRange'], relative:['ATK_RNGE_MUL']},
    {id:'splashRange', stat:['splashRange'], flat:['ATK_SCOPE_ADD']},
    {id:'movementSpeed', stat:['moveSpeed','pointsPerSecond'], relative:['SPE_MUL'], flat:['SPE_ADD']},
    {id:'attackSpeed', stat:['attackSpeed','secondsPerAttack'], unit:'SECOND', rate:['ATK_SPE_MUL']},
    {id:'mineralCost', stat:['mineralCost'], relative:['SUMMON_ENGY_MUL'], floor:0},
    {id:'respawn', respawn:true, unit:'SECOND', relative:['PRD_SPE_MUL'], floor:1.3},
    {id:'criticalRate', stat:['criticalChancePercent'], points:['CRI_PROB_MUL']},
    {id:'criticalDamage', stat:['criticalDamagePercent'], points:['CRI_DMG_MUL']},
    {id:'accuracy', stat:['hitChancePercent'], points:['ANTI_AVD_PROB_MUL']},
    {id:'skillAccuracy', stat:['skillHitChancePercent'], points:['ANTI_SKLAVD_PROB_MUL']},
    {id:'dodgeRate', stat:['dodgeChancePercent'], points:['AVD_PROB_MUL']},
    {id:'skillDodge', stat:['skillDodgeChancePercent'], points:['SKLAVD_PROB_MUL']},
    {id:'skillResistance', stat:['skillResistancePercent'], points:['SKLRE_PROB_MUL']}
  ];
  // Shown inside each skill instead of the stat list.
  const SKILL_RATE = 'SKL_PROB_MUL', SKILL_COOLDOWN = 'SKDELAY_PROB_MUL';
  const ASSIGNED = new Set([SKILL_RATE,SKILL_COOLDOWN,...STATS.flatMap(s => [...(s.relative || []),...(s.flat || []),...(s.shared || []),...(s.points || []),...(s.rate || [])])]);
  // A permanent, unconditional Spec+ effect is part of the original skill rate bonus.
  const PERMANENT = {'SKILLEFF_BUFF-SKILL_CHANCE':SKILL_RATE};

  function create(analysis,overview,catalogs) {
    const equipment = new Map(catalogs.equipment.map(g => [g.equipCode,g]));
    const keyByAttribute = new Map((catalogs.effects || []).map(e => [String(e.attributeId),e.optionKey]));
    // Default options carry no step of their own; it is the same for every item with that option.
    const steps = new Map();
    for (const gear of catalogs.equipment) for (const option of gear.highLevelOptions?.switchOptions || [])
      if (finite(option.upgradeStep) && !steps.has(option.optionKey)) steps.set(option.optionKey,option.upgradeStep);

    const advancedOptions = gear => {
      const high = gear?.highLevelOptions, found = new Map();
      for (const option of high ? [high.defaultOption,...(high.switchOptions || [])] : [])
        if (option && !found.has(option.optionKey)) found.set(option.optionKey,option);
      return [...found.values()];
    };
    const stagesOf = gear => STAGES.filter(stage => stage === 'basic' || (stage === 'advanced' ? gear.highLevelOptions : stage === 'skill' ? gear.skillPlus?.length : gear.specPlus));
    // `valueGrades` is the official number of effect levels in a range: level 1 is the minimum, the last one the maximum.
    const gradesOf = option => option?.valueGrades || MAX_GRADE;
    const rolled = (range,grade,grades) => range.min+(range.max-range.min)*(Math.min(grade,grades)-1)/(grades-1);
    const grown = (option,range,grade,step,level) => round(rolled(range,grade,gradesOf(option))+(Number(step) || 0)*level);
    const gradeLimits = (gear,optionKey) => ({advanced:gradesOf(advancedOptions(gear).find(o => o.optionKey === optionKey)),
      skill:gradesOf(gear.skillPlus?.[0]),specBasic:gradesOf(gear.specPlus?.basicOptions[0]),specSpecial:gradesOf(gear.specPlus?.specialOptions[0])});
    // Basic effects keep their value. Every option has its own number of levels, from 2 to more than 50,000.
    const rollValue = (option,grade) => round(rolled(option.range,grade,option.valueGrades));
    function snapRoll(option,value) {
      const {min,max} = option.range, inside = clamp(Number(value),Math.min(min,max),Math.max(min,max));
      return option.valueGrades > 1 ? rollValue(option,Math.round((inside-min)/(max-min)*(option.valueGrades-1))+1) : inside;
    }

    function newGear(code) {
      const gear = equipment.get(code);
      if (!gear) return null;
      return {code,levels:{basic:MAX_ENCHANT,advanced:MAX_ENCHANT,skill:MAX_ENCHANT,spec:MAX_ENCHANT},
        grades:gradeLimits(gear,gear.highLevelOptions?.defaultOption?.optionKey),
        option:gear.highLevelOptions?.defaultOption?.optionKey || '',
        rolls:Object.fromEntries((gear.normalOptions || []).filter(o => o.range.min !== o.range.max).map(o => [o.optionKey,o.range.max]))};
    }
    // Only nine-star Rangers awaken. Without a known choice the first ability applies.
    const awakenings = ranger => ranger.starGrade === 9 ? ranger.awakeningAbilities || [] : [];
    function newUnit(ranger) {
      return {code:ranger.rangerCode,level:overview.limits(ranger)?.max || 1,talent:ranger.talents ? MAX_TALENT : 0,awake:awakenings(ranger)[0]?.abilityCode || '',gear:{}};
    }
    // Accepts anything (stored or imported) and returns a state that the page can always show.
    function cleanGear(value,slot) {
      const gear = equipment.get(value?.code);
      if (!gear || gear.equipType !== slot) return null;
      const result = newGear(value.code);
      for (const key of STAGES) result.levels[key] = whole(value.levels?.[key],0,MAX_ENCHANT,result.levels[key]);
      if (advancedOptions(gear).some(o => o.optionKey === value.option)) result.option = value.option;
      for (const [key,grades] of Object.entries(gradeLimits(gear,result.option))) result.grades[key] = whole(value.grades?.[key],1,grades,grades);
      for (const option of gear.normalOptions || []) if (option.optionKey in result.rolls && finite(value.rolls?.[option.optionKey]))
        result.rolls[option.optionKey] = snapRoll(option,value.rolls[option.optionKey]);
      return result;
    }
    function cleanUnit(value,ranger) {
      const unit = newUnit(ranger);
      unit.level = whole(value.level,1,unit.level,unit.level);
      unit.talent = ranger.talents ? whole(value.talent,0,MAX_TALENT,0) : 0;
      if (awakenings(ranger).some(a => a.abilityCode === value.awake)) unit.awake = value.awake;
      for (const slot of SLOTS) {const gear = cleanGear(value.gear?.[slot],slot);if (gear) unit.gear[slot] = gear;}
      return unit;
    }
    function setLevel(state,stage,level) {
      const own = stagesOf(equipment.get(state.code)), at = own.indexOf(stage);
      state.levels[stage] = level;
      if (level > 0) own.slice(0,at).forEach(key => {state.levels[key] = MAX_ENCHANT;});
      if (level < MAX_ENCHANT) own.slice(at+1).forEach(key => {state.levels[key] = 0;});
    }

    /* A unit of the member API, which counts effect levels from 0. `missing` lists the slots whose
       Skill+ or Spec+ effect level is not part of an older import and therefore stays at the highest level. */
    function importUnit(source) {
      const value = {code:String(source?.unitCode || ''),level:source?.level,talent:source?.talentGrade,awake:source?.awakeAbilityCode,gear:{}}, missing = [];
      const gradeOf = grade => finite(grade) ? Number(grade)+1 : undefined;
      for (const slot of SLOTS) {
        const item = (source?.equipMap || {})[slot], gear = equipment.get(item?.itemCode);
        if (!gear) continue;
        const enchant = whole(item.currentEnchant,0,MAX_ENCHANT,0), rolls = {};
        for (const option of item.normalOptions || []) if (finite(option.value)) rolls[option.optionKey] = round(option.value/(enchant+1));
        value.gear[slot] = {code:item.itemCode,rolls,
          levels:{basic:enchant,advanced:item.currentAdvancedEnchant ?? 0,skill:item.currentSkillPlusEnchant ?? 0,spec:item.currentSpecialEnchant ?? 0},
          grades:{advanced:gradeOf(item.attr4ValueGrade),skill:gradeOf(item.skillPlusAttr1ValueGrade),
            specBasic:gradeOf(item.specialOptionAttrValueGrade),specSpecial:gradeOf(item.specialOptionTalentValueGrade)},
          option:item.attr4OptionKey || keyByAttribute.get(String(item.attr4No))};
        if (gear.skillPlus?.length && !finite(item.skillPlusAttr1ValueGrade) ||
          gear.specPlus && !(finite(item.specialOptionAttrValueGrade) && finite(item.specialOptionTalentValueGrade))) missing.push(slot);
      }
      return {value,missing};
    }

    function gearEffects(state,ranger) {
      const gear = equipment.get(state.code), {levels,grades} = state;
      const basic = (gear.normalOptions || []).map(o => {
        const base = state.rolls[o.optionKey] ?? o.range.max;
        return {optionKey:o.optionKey,unit:o.range.unit,base,option:o,value:round(base*(levels.basic+1)),active:true};
      });
      const selected = advancedOptions(gear).find(o => o.optionKey === state.option);
      const condition = gear.highLevelOptions?.targetCondition || null;
      const advanced = selected ? {optionKey:selected.optionKey,unit:selected.range.unit,condition,
        value:grown(selected,selected.range,grades.advanced,selected.upgradeStep ?? steps.get(selected.optionKey),levels.advanced),
        active:analysis.conditionMatches(condition,ranger) === true} : null;
      const own = new Set((ranger.skillSet || []).flatMap(s => s.effects.map(e => e.effectCode)));
      const skill = (gear.skillPlus || []).map(e => ({effectCode:e.effectCode,dimension:e.dimension,unit:e.range.unit,
        value:grown(e,e.range,grades.skill,e.upgradeStep,levels.skill),active:own.has(e.effectCode)}));
      const spec = gear.specPlus ? {nameKey:gear.specPlus.nameKey,
        basic:gear.specPlus.basicOptions.map(o => ({optionKey:o.optionKey,unit:o.valueRange.unit,
          value:grown(o,o.valueRange,grades.specBasic,o.upgradeStep,levels.spec),active:true})),
        special:specialEffects(gear.specPlus.specialOptions,grades.specSpecial,levels.spec),
        rolls:gear.specPlus.specialOptions.some(o => [o.effect.magnitudeRange,o.effect.durationRange,o.effect.chance].some(r => r && r.min !== r.max))} : null;
      return {gear,basic,advanced,skill,spec};
    }
    function specialEffects(options,grade,level) {
      const same = (a,b) => a && b && a.min === b.min && a.max === b.max;
      const current = options.map(({effect,valueGrades}) => ({
        chance:grown({valueGrades},effect.chance,grade,effect.chanceUpgrade,level),
        value:effect.magnitudeRange ? grown({valueGrades},effect.magnitudeRange,grade,effect.magnitudeUpgrade,level) : null,
        seconds:effect.durationRange ? grown({valueGrades},effect.durationRange,grade,effect.durationUpgradeSeconds,level) : null}));
      // The official sentence holds ranges, sometimes of the item's other effect. Put the current value into it.
      const valueOf = (range,own) => {
        for (const i of [own,...options.keys()]) {
          const {effect} = options[i];
          if (same(range,effect.magnitudeRange)) return current[i].value;
          if (same(range,effect.durationRange)) return current[i].seconds;
          if (same(range,effect.chance)) return current[i].chance;
        }
        return null;
      };
      return options.map((option,i) => {
        const {effect} = option, {chance,value,seconds} = current[i];
        const bindings = Object.fromEntries(Object.entries(option.descriptionBindings || {}).map(([name,range]) => {
          const now = valueOf(range,i);
          return [name,now === null ? range : {...range,min:now,max:now}];
        }));
        const permanent = chance === 100 && seconds === null && !option.conditions?.length &&
          option.conditionKeys.every(c => c.templateKey === 'CUSTOM:TALENT_TEXT_TLT_NO_CONDITION');
        return {option,chance,value,unit:effect.magnitudeRange?.unit,seconds,bindings,effectCode:effect.effectCode,nameKey:effect.nameKey,permanent};
      });
    }

    /* Active advanced effects of one Ranger do not add up when they repeat, and neither do Skill+ effects:
       only the highest one of each kind counts. The others are marked as duplicates. */
    function keepHighest(effects,keyOf) {
      const best = new Map(), active = effects.filter(e => e?.active);
      for (const e of active) {
        const key = keyOf(e), top = best.get(key);
        // Reductions such as respawn time are negative.
        if (!top || Math.abs(e.value) > Math.abs(top.value)) best.set(key,e);
      }
      for (const e of active) e.duplicate = best.get(keyOf(e)) !== e;
      return [...best.values()];
    }

    function calculate(unit,ranger) {
      const sums = Object.create(null), add = (code,value) => {sums[code] = (sums[code] || 0)+value;};
      const units = Object.create(null);
      const gear = {};
      const addOption = e => {const code = effectCode(e.optionKey);add(code,e.value);units[code] = e.unit;};
      for (const slot of SLOTS) if (unit.gear[slot]) {
        const effects = gear[slot] = gearEffects(unit.gear[slot],ranger);
        [...effects.basic,...(effects.spec?.basic || [])].forEach(addOption);
        for (const e of effects.spec?.special || []) if (e.permanent && PERMANENT[e.effectCode]) add(PERMANENT[e.effectCode],e.value);
      }
      const worn = Object.values(gear);
      keepHighest(worn.map(e => e.advanced),e => e.optionKey).forEach(addOption);
      const skillPlus = keepHighest(worn.flatMap(e => e.skill),e => `${e.effectCode}|${e.dimension}`);
      const talents = ranger.talents;
      const enhancements = (talents?.enhancements || []).map(e => ({...e,active:unit.talent >= e.talentStep}));
      for (const e of enhancements) if (e.active) {
        add(e.effectCode,Number(e.value)*(e.unit === 'PERCENT_FACTOR' ? 100 : 1));units[e.effectCode] = e.unit === 'FLAT' ? 'FLAT' : 'PERCENT';
      }
      const majors = [talents?.major,...(talents?.additionalMajors || [])].filter(Boolean).map(m => ({...m,active:unit.talent >= m.talentStep,
        permanent:m.activationConditionCode === 'TLT_NO_CONDITION' && m.activationChancePercent === 100 && !m.additionalConditions?.length}));
      const total = codes => (codes || []).reduce((n,code) => n+(sums[code] || 0),0);
      const stats = STATS.map(def => {
        const raw = def.respawn ? overview.respawnAtLevel(ranger,unit) : def.stat.reduce((o,k) => o?.[k],ranger.stats);
        const base = def.growth ? overview.levelStat(ranger,unit,raw,def.growth) : finite(raw) ? Number(raw) : null;
        if (base === null) return null;
        const unitOf = def.unit || (def.points ? 'PERCENT' : 'FLAT');
        if (def.rate) return {id:def.id,base:round(base),unit:unitOf,bonus:round(total(def.rate)),bonusUnit:'PERCENT'};
        let bonus = def.points ? total(def.points) : base*total(def.relative)/100+total(def.flat)+(base ? total(def.shared) : 0);
        if (def.floor !== undefined) bonus = Math.max(def.floor,base+bonus)-base;
        return {id:def.id,base:round(base),unit:unitOf,bonus:round(bonus),bonusUnit:unitOf};
      }).filter(Boolean);
      const others = Object.keys(sums).filter(code => !ASSIGNED.has(code) && sums[code]).map(code => ({optionKey:optionKey(code),base:0,bonus:round(sums[code]),unit:units[code]}));
      const cooldownSeconds = majors.filter(m => m.active && m.permanent).flatMap(m => m.effects)
        .filter(e => e.effectCode === 'ALL_SKILL_COOLDOWN' && e.activationChancePercent === 100 && !(e.durationSeconds > 0)).reduce((n,e) => n-Number(e.factor),0);
      const skills = (ranger.skillSet || []).map(skill => ({skill,
        rate:{base:skill.activationRate,bonus:round(sums[SKILL_RATE] || 0)},
        cooldown:{base:skill.cooldownSeconds,seconds:round(cooldownSeconds),percent:round(sums[SKILL_COOLDOWN] || 0)},
        effects:skill.effects.map(effect => {
          const plus = dimension => skillPlus.find(e => e.effectCode === effect.effectCode && e.dimension === dimension)?.value || 0;
          return {effect,magnitude:plus('MAGNITUDE')*(effect.magnitude?.direction === 'DECREASE' ? -1 : 1),duration:plus('DURATION')};
        })}));
      return {stats,others,skills,gear,majors,enhancements};
    }
    // The reverse of importUnit: the fields of the member API that the legend comparison reads.
    function exportUnit(unit) {
      return {unitCode:unit.code,level:unit.level,talentGrade:unit.talent,awakeAbilityCode:unit.awake,
        equipMap:Object.fromEntries(SLOTS.filter(slot => unit.gear[slot]).map(slot => {
          const {code,levels,option} = unit.gear[slot];
          return [slot,{itemCode:code,currentEnchant:levels.basic,currentAdvancedEnchant:levels.advanced,currentSkillPlusEnchant:levels.skill,currentSpecialEnchant:levels.spec,
            ...(option ? {attr4No:1,attr4OptionKey:option,attr4Condition:equipment.get(code).highLevelOptions?.targetCondition} : {})}];
        }))};
    }
    /* The team analysis of the simulated team. The analysis models read player data, so every slot
       becomes one player unit with a code of its own: the same Ranger can appear twice with
       different equipment. All values are the calculated ones, including Spec+ basic options. */
    function analyzeTeam(units,rangers,abilities = []) {
      const results = units.map((unit,i) => calculate(unit,rangers[i]));
      const total = (result,...ids) => ids.reduce((n,id) => {const row = result.stats.find(s => s.id === id);return row ? n+row.base+row.bonus : n;},0);
      const other = (result,code) => result.others.find(o => effectCode(o.optionKey) === code)?.bonus || 0;
      const specPoints = (result,code) => SLOTS.flatMap(slot => result.gear[slot]?.spec?.basic || [])
        .filter(e => effectCode(e.optionKey) === code).reduce((n,e) => n+e.value,0);
      const members = rangers.map((ranger,i) => ({...ranger,rangerCode:'slot'+i,stats:{...ranger.stats,
        skillDodgeChancePercent:Number(ranger.stats.skillDodgeChancePercent || 0)+specPoints(results[i],'SKLAVD_PROB_MUL'),
        skillResistancePercent:Number(ranger.stats.skillResistancePercent || 0)+specPoints(results[i],'SKLRE_PROB_MUL')}}));
      const sources = units.map((unit,i) => ({unitCode:'slot'+i,level:unit.level,talentGrade:unit.talent,awakeAbilityCode:unit.awake,
        equipMap:Object.fromEntries(SLOTS.filter(slot => results[i].gear[slot]).map(slot => {
          const {gear,basic,advanced} = results[i].gear[slot];
          return [slot,{itemCode:gear.equipCode,normalOptions:basic.map(({optionKey,value,unit}) => ({optionKey,value,unit})),
            ...(advanced ? {attr4No:1,attr4OptionKey:advanced.optionKey,attr4Condition:advanced.condition,attr4Value:advanced.value,attr4Unit:advanced.unit} : {})}];
        }))}));
      const team = {rangers:members,equipment:catalogs.equipment,effects:[],abilities};
      const result = analysis.create(team).analyze(sources), summary = overview.create(team).summarize(sources);
      // The cards show the real Ranger, not the code made up above.
      for (const rows of Object.values(result.tabs)) for (const row of rows) for (const entry of row.entries) entry.unit = {unitCode:units[entry.index].code};
      const values = results.map(r => ({attack:total(r,'physicalAttack','magicAttack'),hp:total(r,'hp'),range:total(r,'attackRange'),
        resistance:total(r,'skillResistance'),evade:total(r,'skillDodge'),surehit:other(r,'CLN_SKLAVD_PROB_MUL'),invalid:other(r,'FIX_SKLAVD_PROB_MUL'),
        penetration:other(r,'SKLPNT_PROB_MUL'),mineral:total(r,'mineralCost'),respawn:total(r,'respawn')}));
      const mean = (rows,field) => rows.length ? rows.reduce((n,row) => n+row[field],0)/rows.length : null;
      summary.overall = {mineral:mean(values,'mineral'),respawn:mean(values,'respawn')};
      for (const [role,row] of Object.entries(summary.roles)) {
        const own = values.filter((_,i) => rangers[i].roleType === role);
        row.stats = Object.fromEntries(Object.keys(row.stats).map(field => [field,mean(own,field)]));
      }
      result.overview = summary;
      return result;
    }
    return {awakenings,newUnit,newGear,cleanUnit,importUnit,exportUnit,setLevel,calculate,analyzeTeam,advancedOptions,gradeLimits,rollValue,snapRoll,stagesOf,gear:code => equipment.get(code)};
  }
  // Every team that belongs to the member, except the guild war team.
  function importableTeams(teams) {
    return ['pvpteam','team1','team2','team3','team4','team5'].map(key => {
      const value = teams?.[key], units = Array.isArray(value) ? value : [...(value?.A || []),...(value?.B || [])];
      return {key,units:units.filter(u => u?.unitCode).slice(0,TEAM_SIZE)};
    }).filter(team => team.units.length);
  }
  const api = {create,importableTeams,effectCode,SLOTS,STAGES,TEAM_SIZE,MAX_ENCHANT,MAX_GRADE,MAX_TALENT};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.RangerbookTeamSimulatorModel = api;
})();
