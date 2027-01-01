/* Team simulator calculations against the real V2 catalogs. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../res/v2',n+'.json')));
const Model=require('../assets/js/team-simulator-model.js'),analysis=require('../assets/js/team-analysis-model.js'),overview=require('../assets/js/team-analysis-overview-model.js');
const catalogs={rangers:read('rangers').rangers,equipment:read('equipment').equipment,effects:read('equipment-effects').effects};
const model=Model.create(analysis,overview,catalogs),ranger=code=>catalogs.rangers.find(r=>r.rangerCode===code);
const key=c=>`EQUIP:GEAR_FILTER_${c}_nm`,near=(a,b,m)=>assert.ok(Math.abs(a-b)<1e-3,`${m||''} ${a} != ${b}`);

const tree=ranger('u1661e-ur2'),unit=model.newUnit(tree);
assert.deepEqual([unit.level,unit.talent],[180,4]);
const stat=(result,id)=>result.stats.find(s=>s.id===id);
let result=model.calculate({...unit,talent:0},tree);
assert.ok(result.stats.every(s=>s.bonus===0),'no gear and no talent means no bonus');
assert.equal(result.skills[0].rate.base,30);
// Talent stages: 2 = +15% skill rate, 3 = +200% HP, 4 = +300% magical ATK; stage 1 shortens cooldowns.
result=model.calculate({...unit,talent:1},tree);
assert.deepEqual([result.skills[0].rate.bonus,result.skills[0].cooldown.seconds],[0,-1]);
result=model.calculate({...unit,talent:3},tree);
assert.equal(result.skills[0].rate.bonus,15);
near(stat(result,'hp').bonus,stat(result,'hp').base*2);
assert.equal(stat(result,'magicAttack').bonus,0);

// Spec+ 9-star weapon: FIRE condition on a TREE Ranger stays inactive and adds nothing.
const gear=model.newGear('eq_wpn_test_9999');gear.option=key('SKL_PROB_MUL');
result=model.calculate({...unit,talent:0,gear:{WEAPON:gear}},tree);
assert.equal(result.gear.WEAPON.advanced.active,false);
assert.equal(result.gear.WEAPON.advanced.value,40);
assert.equal(result.skills[0].rate.bonus,0);
assert.equal(result.gear.WEAPON.basic[0].value,74*6);
near(stat(result,'magicAttack').bonus,stat(result,'magicAttack').base*4.44);
assert.equal(result.gear.WEAPON.skill[0].active,false,'the Ranger has no skill resistance buff');
assert.equal(result.gear.WEAPON.spec.basic[0].value,45);
const fire=catalogs.rangers.find(r=>r.elementType==='FIRE'&&r.starGrade===9&&r.skillSet.some(s=>s.effects.some(e=>e.effectCode==='SKILLEFF_BUFF-SKILL_RESIST')));
result=model.calculate({...model.newUnit(fire),talent:0,gear:{WEAPON:gear}},fire);
assert.equal(result.skills[0].rate.bonus,40);
assert.ok(result.skills.some(s=>s.effects.some(e=>e.effect.effectCode==='SKILLEFF_BUFF-SKILL_RESIST'&&e.magnitude===18)));
// Effect level and enhancement: 11 + (20-11)*(4/9) + 4*2.
gear.grades.advanced=5;gear.levels.advanced=2;
near(model.calculate({...model.newUnit(fire),talent:0,gear:{WEAPON:gear}},fire).skills[0].rate.bonus,23);

// Stages open in order.
model.setLevel(gear,'spec',1);assert.deepEqual(gear.levels,{basic:5,advanced:5,skill:5,spec:1});
model.setLevel(gear,'advanced',3);assert.deepEqual(gear.levels,{basic:5,advanced:3,skill:0,spec:0});

// Effect levels follow the official number of levels of every option: 9.8~11.8 has 21, 8~9 has 2 and -5.3~-6.3 has 11.
const boots=model.gear('eq_amr_0046'),[resistance,speed,energy]=boots.normalOptions;
assert.deepEqual(boots.normalOptions.map(o=>o.valueGrades),[21,2,11]);
assert.deepEqual([model.rollValue(resistance,1),model.rollValue(resistance,6),model.rollValue(resistance,21)],[9.8,10.3,11.8]);
assert.deepEqual([model.snapRoll(resistance,10.337),model.snapRoll(speed,8.4),model.snapRoll(energy,-5.72),model.snapRoll(energy,-99)],[10.3,8,-5.7,-6.3]);
const rolledBoots=model.cleanUnit({gear:{ARMOR:{code:'eq_amr_0046',rolls:{[resistance.optionKey]:10.34}}}},tree).gear.ARMOR;
assert.equal(rolledBoots.rolls[resistance.optionKey],10.3);
for(const item of catalogs.equipment){
 const limits=model.gradeLimits(item,item.highLevelOptions?.defaultOption?.optionKey);assert.deepEqual(Object.values(limits),[10,10,10,10],item.equipCode);
 for(const o of item.normalOptions)if(o.range.min!==o.range.max){assert.ok(o.valueGrades>1,item.equipCode);assert.equal(model.snapRoll(o,o.range.max),o.range.max);assert.equal(model.snapRoll(o,o.range.min),o.range.min);}
}

// Every item can be calculated, and every value in an official Spec+ sentence is resolved.
for(const item of catalogs.equipment){
 const state=model.newGear(item.equipCode),effects=model.calculate({...unit,gear:{[item.equipType]:state}},tree).gear[item.equipType];
 for(const e of [...effects.basic,effects.advanced,...effects.skill,...(effects.spec?.basic||[])])if(e)assert.ok(Number.isFinite(e.value),item.equipCode);
 for(const e of effects.spec?.special||[])for(const b of Object.values(e.bindings))assert.equal(b.min,b.max,item.equipCode);
}
// Same totals as the team overview for an imported unit.
const item=(code,attr,value)=>{const g=model.gear(code);return {itemCode:code,attr4No:attr,attr4OptionKey:key('HP_MUL'),attr4Condition:g.highLevelOptions.targetCondition,attr4ValueGrade:8,attr4Value:value,attr4Unit:'PERCENT',
 currentEnchant:5,currentAdvancedEnchant:5,currentSkillPlusEnchant:2,currentSpecialEnchant:0,normalOptions:g.normalOptions.map(o=>({optionKey:o.optionKey,value:o.range.max*6,unit:o.range.unit}))};};
const strong=ranger('u1649h-mi'),hp=catalogs.equipment.find(g=>g.equipType==='WEAPON'&&g.starGrade===8&&g.highLevelOptions.targetCondition.value===strong.roleType&&g.highLevelOptions.switchOptions.some(o=>o.optionKey===key('HP_MUL')));
const attribute=catalogs.effects.find(e=>e.optionKey===key('HP_MUL')).attributeId;
const source={unitCode:strong.rangerCode,level:240,talentGrade:4,equipMap:{WEAPON:item(hp.equipCode,attribute,395)}};
const imported=model.importUnit(source),state=model.cleanUnit(imported.value,strong);
assert.deepEqual(imported.missing,['WEAPON']);
assert.equal(state.gear.WEAPON.grades.advanced,9);assert.equal(state.gear.WEAPON.levels.skill,2);
assert.equal(state.gear.WEAPON.grades.skill,10,'an import without the effect level uses the highest one');
{ // Effect levels of the player are used once the import has them; the game counts from 0.
 const nine=catalogs.equipment.find(g=>g.equipType==='WEAPON'&&g.skillPlus?.length&&g.specPlus);
 const full={itemCode:nine.equipCode,currentEnchant:5,currentAdvancedEnchant:5,currentSkillPlusEnchant:5,currentSpecialEnchant:1,attr4ValueGrade:0,skillPlusAttr1ValueGrade:7,specialOptionAttrValueGrade:0,specialOptionTalentValueGrade:6};
 const read=item=>{const r=model.importUnit({...source,equipMap:{WEAPON:item}});return [model.cleanUnit(r.value,strong).gear.WEAPON.grades,r.missing];};
 assert.deepEqual(read(full),[{advanced:1,skill:8,specBasic:1,specSpecial:7},[]]);
 assert.deepEqual(read({...full,specialOptionTalentValueGrade:undefined}),[{advanced:1,skill:8,specBasic:1,specSpecial:10},['WEAPON']]);
}
result=model.calculate(state,strong);assert.equal(result.gear.WEAPON.advanced.value,395);
const expected=overview.create({...catalogs,abilities:[]}).member(source).stats,sum=id=>stat(result,id).base+stat(result,id).bonus;
near(sum('hp'),expected.hp,'hp');near(sum('physicalAttack')+sum('magicAttack'),expected.attack,'attack');near(sum('attackRange'),expected.range,'range');
near(sum('mineralCost'),expected.mineral,'mineral');near(sum('respawn'),expected.respawn,'respawn');near(sum('skillResistance'),expected.resistance);near(sum('skillDodge'),expected.evade);

// Team analysis: same figures as the shared models, plus Spec+ basic options and the two rates they lack.
const abilities=read('abilities').abilities,shared={...catalogs,abilities};
let team=model.analyzeTeam([state,{...unit,talent:3}],[strong,tree],abilities);
const raw=[source,{unitCode:tree.rangerCode,level:unit.level,talentGrade:3,awakeAbilityCode:unit.awake,equipMap:{}}];
const plainAnalysis=analysis.create(shared).analyze(raw),plainOverview=overview.create(shared).summarize(raw);
team.radar.forEach((m,i)=>{assert.equal(m.average===null,plainAnalysis.radar[i].average===null,m.id);if(m.average!==null)near(m.average,plainAnalysis.radar[i].average,m.id);});
assert.deepEqual(team.overview.distribution,plainOverview.distribution);
near(team.overview.overall.mineral,plainOverview.overall.mineral);near(team.overview.overall.respawn,plainOverview.overall.respawn);
for(const [role,row] of Object.entries(plainOverview.roles)){assert.equal(team.overview.roles[role].count,row.count);
 for(const field of ['attack','hp','range','resistance','evade','surehit','mineral','respawn'])if(row.count)near(team.overview.roles[role].stats[field],row.stats[field],role+field);}
assert.equal(team.tabs.WEAPON.flatMap(r=>r.entries).find(e=>e.index===1).unit.unitCode,tree.rangerCode);
const pierce=catalogs.equipment.find(g=>g.normalOptions.some(o=>o.optionKey===key('SKLPNT_PROB_MUL')));
team=model.analyzeTeam([{...unit,gear:{[pierce.equipType]:model.newGear(pierce.equipCode)}}],[tree],abilities);
near(team.overview.roles[tree.roleType].stats.penetration,pierce.normalOptions.find(o=>o.optionKey===key('SKLPNT_PROB_MUL')).range.max*6);
const resist=catalogs.equipment.find(g=>g.specPlus?.basicOptions.some(o=>o.optionKey===key('SKLRE_PROB_MUL'))),worn={...unit,gear:{[resist.equipType]:model.newGear(resist.equipCode)}};
const shown=stat(model.calculate(worn,tree),'skillResistance');team=model.analyzeTeam([worn],[tree],abilities);
near(team.overview.roles[tree.roleType].stats.resistance,shown.base+shown.bonus);
near(team.radar.find(m=>m.id==='resistance').average,Math.min(100,shown.base+shown.bonus));
// The same Ranger twice keeps two different setups.
team=model.analyzeTeam([worn,{...unit,talent:0}],[tree,tree],abilities);
assert.deepEqual(team.overview.distribution.talent.map(t=>[t.key,t.count]),[['0',1],['4',1]]);

{ // Repeated advanced effects and Skill+ effects of one Ranger do not add up: only the highest one counts.
 const has=(options,code)=>options?.some(o=>o.optionKey===key(code)),slots=['WEAPON','ARMOR','ACC'];
 const find=(r,test)=>slots.map(slot=>catalogs.equipment.find(g=>g.equipType===slot&&test(g,r))).filter(Boolean).slice(0,2);
 // Two items that this Ranger can use, with the same advanced effect and without it among their other effects.
 const wear=(r,code)=>find(r,g=>analysis.conditionMatches(g.highLevelOptions?.targetCondition,r)&&has(model.advancedOptions(g),code)&&!has(g.normalOptions,code)&&!has(g.specPlus?.basicOptions,code))
  .map(g=>{const own=model.newGear(g.equipCode);own.option=key(code);return own;});
 const put=(r,items)=>({...model.newUnit(r),talent:0,gear:Object.fromEntries(items.map(g=>[model.gear(g.code).equipType,g]))});
 const calc=(r,items)=>model.calculate(put(r,items),r),part=(r,id)=>stat(r,id).bonus/stat(r,id).base*100;
 for(const [code,read] of [['SKL_PROB_MUL',r=>r.skills[0].rate.bonus],['HP_MUL',r=>part(r,'hp')],['PRD_SPE_MUL',r=>part(r,'respawn')],['SKLRE_PROB_MUL',r=>stat(r,'skillResistance').bonus],['EATK_MUL',r=>r.others.find(o=>o.optionKey===key('EATK_MUL')).bonus]]){
  const items=wear(strong,code),[low,high]=items;assert.equal(items.length,2,code);
  near(read(calc(strong,items)),read(calc(strong,[high])),code+' equal values');
  low.grades.advanced=5;
  assert.ok(Math.abs(read(calc(strong,[high])))>Math.abs(read(calc(strong,[low]))),code);
  let r=calc(strong,items);near(read(r),read(calc(strong,[high])),code);
  assert.deepEqual(items.map(g=>r.gear[model.gear(g.code).equipType].advanced.duplicate),[true,false]);
  // Different advanced effects are no duplicates.
  low.option=model.advancedOptions(model.gear(low.code)).find(o=>o.optionKey!==high.option).optionKey;r=calc(strong,items);
  assert.ok(items.every(g=>!r.gear[model.gear(g.code).equipType].advanced.duplicate));
 }
 // The team analysis below the team uses the same values.
 let items=wear(strong,'HP_MUL'),r=calc(strong,items),t=model.analyzeTeam([put(strong,items)],[strong],abilities);
 near(t.overview.roles[strong.roleType].stats.hp,stat(r,'hp').base+stat(r,'hp').bonus);
 items=wear(strong,'SKLRE_PROB_MUL');r=stat(calc(strong,items),'skillResistance');t=model.analyzeTeam([put(strong,items)],[strong],abilities);
 near(t.radar.find(m=>m.id==='resistance').average,Math.min(100,r.base+r.bonus));
 // A basic effect of the same kind still adds to the advanced one.
 const mixed=catalogs.equipment.find(g=>has(g.normalOptions,'HP_MUL')&&!g.specPlus&&has(model.advancedOptions(g),'HP_MUL')&&analysis.conditionMatches(g.highLevelOptions?.targetCondition,strong));
 const one=model.newGear(mixed.equipCode);one.option=key('HP_MUL');r=calc(strong,[one]);const own=r.gear[mixed.equipType];
 near(part(r,'hp'),own.basic.find(o=>o.optionKey===key('HP_MUL')).value+own.advanced.value);
 // Skill+: two items for the same effect of a skill, also when one item lists it twice.
 const code='SKILLEFF_BUFF-SKILL_RESIST',plus=x=>x.skills.flatMap(s=>s.effects).find(e=>e.effect.effectCode===code).magnitude;
 const pair=find(fire,g=>g.skillPlus?.some(e=>e.effectCode===code)).map(g=>model.newGear(g.equipCode));assert.equal(pair.length,2);pair[0].grades.skill=3;
 r=calc(fire,pair);near(plus(r),Math.max(...pair.map(g=>plus(calc(fire,[g])))));
 assert.equal(slots.flatMap(s=>r.gear[s]?.skill||[]).filter(e=>e.effectCode===code&&!e.duplicate).length,1);
 const twice=catalogs.equipment.find(g=>g.skillPlus?.length===2&&g.skillPlus.every(e=>e.effectCode==='SKILLEFF_STUN'&&e.dimension==='DURATION'));
 const stunner=catalogs.rangers.find(r=>r.skillSet?.some(s=>s.effects.some(e=>e.effectCode==='SKILLEFF_STUN')));
 r=calc(stunner,[model.newGear(twice.equipCode)]);
 near(r.skills.flatMap(s=>s.effects).find(e=>e.effect.effectCode==='SKILLEFF_STUN').duration,r.gear[twice.equipType].skill[0].value);
}
const unitRow={unitCode:'x'};
assert.deepEqual(Model.importableTeams({guildwar:[unitRow],pvpteam:[],team1:[unitRow],team2:{A:[unitRow],B:[unitRow]}}).map(t=>[t.key,t.units.length]),[['team1',1],['team2',2]]);
// Only nine-star Rangers awaken, and the first ability applies without a known choice.
const firstAwake=tree.awakeningAbilities[0].abilityCode,secondAwake=tree.awakeningAbilities[1].abilityCode;
assert.deepEqual([undefined,'nope',secondAwake].map(awake=>model.cleanUnit({awake,gear:{}},tree).awake),[firstAwake,firstAwake,secondAwake]);
assert.equal(model.newUnit(tree).awake,firstAwake);assert.equal(model.newUnit({...tree,starGrade:8}).awake,'');
assert.equal(model.cleanUnit({level:999,talent:9,awake:'nope',gear:{ARMOR:{code:'eq_wpn_test_9999'}}},tree).level,180);
// An exported unit carries everything that the legend comparison reads from the member API.
const exported=model.exportUnit(state),sent={...source};
assert.equal(exported.unitCode,strong.rangerCode);
for(const slot of Object.keys(exported.equipMap)) {
  const own=exported.equipMap[slot],original=sent.equipMap[slot];
  for(const field of ['itemCode','currentEnchant','currentAdvancedEnchant','currentSkillPlusEnchant','currentSpecialEnchant']) assert.equal(own[field],original[field] ?? 0,slot+' '+field);
}
assert.deepEqual(model.cleanUnit(model.importUnit(exported).value,strong).gear.WEAPON.option,state.gear.WEAPON.option);
console.log('TEAM_SIMULATOR_MODEL_OK');
