const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const js=n=>require(path.join(__dirname,'../assets/js',n));
const {create,estimateLeague}=js('team-analysis-similarity-model.js'),A=js('team-analysis-model.js'),O=js('team-analysis-overview-model.js');
const K=c=>`EQUIP:GEAR_FILTER_${c}_nm`,close=(a,b,m)=>assert.ok(Math.abs(a-b)<1e-9,`${m||''} ${a} != ${b}`);
const ranger=(code,extra={})=>({rangerCode:code,nameKey:code,starGrade:9,evolution:'NORMAL',roleType:'AGI',elementType:'FIRE',evolutionTargets:[],
  stats:{attack:{physical:10,magical:0}},talents:{enhancements:[]},...extra});
const rangers=[...Array(14)].map((_,i)=>ranger('r'+i));
rangers.push(ranger('base',{starGrade:8,evolutionTargets:[{rangerCode:'hyper'}]}),ranger('hyper',{starGrade:8,evolution:'HYPER'}),ranger('plain',{talents:null}));
rangers.push(ranger('mage',{stats:{attack:{physical:5,magical:10}}}));
const gear=(code,basic,star=8,condition={kind:'rangerType',value:'AGI'})=>({equipCode:code,starGrade:star,normalOptions:basic.map(c=>({optionKey:K(c)})),
  highLevelOptions:star>6?{targetCondition:condition,defaultOption:{optionKey:K('PRD_SPE_MUL')},switchOptions:[{optionKey:K('HP_MUL')}]}:null});
const B=['CLN_SKLAVD_PROB_MUL','PRD_SPE_MUL'];
const equipment=[gear('fan',['ALL_ATK_MUL',...B]),gear('sword',['GATK_MUL',...B]),gear('rod',['HP_MUL',...B]),gear('low',['ALL_ATK_MUL',...B],6),gear('wrong',['ALL_ATK_MUL',...B],8,{kind:'rangerType',value:'INT'})];
const effects=[{attributeId:1,optionKey:K('PRD_SPE_MUL')},{attributeId:2,optionKey:K('HP_MUL')}];
const catalogs={rangers,equipment,effects,abilities:[]},helpers={advanced:A.create(catalogs).advanced,limits:O.limits};
const item=(code='fan',attr=1,live=false)=>({itemCode:code,attr4No:code==='low'?0:attr,attr4Value:-18,attr4Unit:'PERCENT',...(live?{attr4Condition:equipment.find(g=>g.equipCode===code).highLevelOptions?.targetCondition}:{})});
const unit=(unitCode,o={},live=false)=>({unitCode,level:180,talentGrade:4,equipMap:{WEAPON:item(o.gear,o.attr,live),ARMOR:item(o.gear,o.attr,live),ACC:item(o.gear,o.attr,live)},...o.unit});
const team=(codes,o,live)=>codes.map(c=>unit(c,o,live)),ten=[...Array(10)].map((_,i)=>'r'+i);
const legend=(rank,codes)=>({rank,detailKey:'k'+rank,teams:{pvpteam:team(codes)}});
const swap=(...x)=>[...ten.slice(0,10-x.length),...x];
const players=[legend(1,ten),legend(2,swap('r10')),legend(3,swap('r11')),legend(4,swap('r12')),legend(5,swap('r13')),legend(6,swap('hyper')),{rank:7,teams:{pvpteam:team(ten.slice(0,4))}}];
const model=create(catalogs,helpers,players);
assert.equal(model.legends.length,6,'incomplete defence teams are not samples');
const evaluate=(m,units)=>m.evaluate(units.map(m.read),-1);
const live=(codes,o)=>team(codes,o,true),gearScore=o=>evaluate(model,live(ten,o)).parts.gear;

// Nearest five: one 10/10 and four 9/10 line-ups, everything else at the legend standard.
const full=evaluate(model,live(ten));
close(full.parts.ranger,.92);close(full.parts.gear,1);close(full.parts.talent,1);close(full.total,.5*.92+.5);
assert.deepEqual([full.activation.active,full.activation.total],[30,30]);

// Equipment is compared by effect: names never matter and a physical-only Ranger treats both attack options alike.
close(gearScore({gear:'sword'}),1,'GATK equals ALL_ATK for physical-only Rangers');
close(gearScore({gear:'rod'}),(.35*2/3+.45)/.8,'two of three basic effects');
close(gearScore({attr:2}),.6/.8,'active, but another kind of advanced effect');
close(gearScore({gear:'low'}),.35/.8,'six stars or lower cap at the basic score');
close(gearScore({gear:'wrong'}),.35/.8,'unmet trigger condition caps at the basic score');
const read=code=>model.read(unit(code,{gear:'sword'},true),0).items[0].basic;
assert.ok(read('r0').includes('ALL_ATK_MUL')&&read('mage').includes('GATK_MUL'),'mixed attackers keep separate options');
const bare=live(ten);bare[0].equipMap={};
close(evaluate(model,bare).parts.gear,24/27);assert.equal(evaluate(model,bare).activation.inactive[0].reason,'unequipped');
const unknown=live(ten);unknown[0].equipMap.WEAPON.itemCode='future-item';
close(evaluate(model,unknown).parts.gear,1,'missing source data is not penalized');
assert.equal(evaluate(model,unknown).activation.total,29);

// Advanced effects, Skill+ and Spec+ are shared by the Ranger's three items; basic effects stay per slot.
const stun={effectCode:'SKILLEFF_STUN',dimension:'DURATION'},heal={effectCode:'SKILLEFF_HEAL',dimension:'MAGNITUDE'};
const special={basicOptions:[{optionKey:K('CRI_PROB_MUL')}],specialOptions:[{effect:{effectCode:'SKILLEFF_DMG_SKILL'}}]};
const plus=[{...gear('skill',['ALL_ATK_MUL',...B]),skillPlus:[stun]},{...gear('spec',['ALL_ATK_MUL',...B]),specPlus:special},{...gear('useless',['ALL_ATK_MUL',...B]),skillPlus:[heal]}];
const plusCatalogs={...catalogs,equipment:[...equipment,...plus],rangers:rangers.map(r=>({...r,skillSet:[{effects:[{effectCode:'SKILLEFF_STUN'}]}]}))};
const plusHelpers={...helpers,advanced:A.create(plusCatalogs).advanced};
const wear=(codes,attrs=[1,1,2])=>ten.map(c=>({unitCode:c,level:180,talentGrade:4,equipMap:Object.fromEntries(['WEAPON','ARMOR','ACC'].map((s,i)=>
  [s,codes[i]&&{itemCode:codes[i],attr4No:attrs[i],attr4Value:-18,attr4Unit:'PERCENT',attr4Condition:{kind:'rangerType',value:'AGI'}}]))}));
const sharedModel=codes=>create(plusCatalogs,plusHelpers,[...Array(6)].map((_,i)=>({rank:i+1,teams:{pvpteam:wear(codes)}})));
const pooled=sharedModel(['skill','spec','fan']),parts=(...x)=>evaluate(pooled,wear(...x)).gearParts;
for(const other of [['skill','spec','fan'],['fan','skill','spec'],['spec','fan','skill']]) close(evaluate(pooled,wear(other)).parts.gear,1,'effects may sit on any slot');
close(evaluate(pooled,wear(['skill','spec','fan'],[2,1,1])).parts.gear,1,'advanced effects may sit on any slot');
close(evaluate(pooled,wear(['fan','fan','fan'])).parts.gear,.8,'no Skill+ and no Spec+');
close(evaluate(pooled,wear(['skill','skill','skill'])).parts.gear,.9,'duplicates never score twice');
close(parts(['skill','spec','fan'],[1,1,1]).kind,2/3,'each advanced effect counts once per copy');
close(parts(['useless','spec','fan']).skill,0,'Skill+ for a skill the Ranger lacks is no match');
close(parts(['skill','spec','future-item']).kind,1,'unknown items are not penalized');
const none=evaluate(sharedModel(['fan','fan','useless']),wear(['fan','fan','fan']));
assert.equal(none.gearParts.skill,null);assert.equal(none.gearParts.spec,null);close(none.parts.gear,1,'unavailable effects hand over their weight');

// Growth: 50 match, 20 talent, 30 level, each relative to the legend standard.
close(evaluate(model,live(ten,{unit:{talentGrade:2}})).total,.5*.92*.9+.5);
close(evaluate(model,live(ten,{unit:{level:90}})).total,.5*.92*.85+.5);
const plain=create(catalogs,helpers,[...Array(6)].map((_,i)=>legend(i+1,swap('plain'))));
close(evaluate(plain,live(swap('plain'),{unit:{talentGrade:0}})).total,.5*(.9*.8+.1)+.5,'Rangers without talents are not penalized');

// Another evolution of the same Ranger earns half a match.
const evolved=create(catalogs,helpers,[...Array(6)].map((_,i)=>legend(i+1,swap('hyper'))));
const versions=evolved.analyze(live(swap('base')),{});
close(versions.parts.ranger,.95);assert.equal(versions.nearest.units.at(-1).state,'version');

// Results describe the nearest line-up, own-only Rangers and values below the standard.
const mixed=live(['r0','r1','r2','r3','r4','r5','r6','r7','r8','mage'],{});mixed[0].talentGrade=1;mixed[1].level=100;
const result=model.analyze(mixed,{});
assert.equal(result.nearest.rank,1);assert.deepEqual(result.nearest.extra.map(x=>x.code),['mage']);
assert.deepEqual(result.nearest.units.filter(x=>x.state==='missing').map(x=>x.unit.code),['r9']);
assert.deepEqual(result.below.map(x=>[x.unit.code,x.talent,x.level]),[['r0',4,null],['r1',null,180]]);
assert.equal(result.self,false);assert.equal(result.sampleCount,6);

// A rank range changes only the displayed line-up and still excludes the searched player.
const ranged=model.analyze(live(swap('r12'),{gear:'rod'}),{});
assert.deepEqual([0,100,3].map(n=>[ranged.nearestWithin(n).rank,ranged.nearestWithin(n).sampleCount]),[[4,6],[4,6],[1,3]]);
assert.deepEqual(ranged.nearestWithin(3).extra.map(x=>x.code),['r12']);
const top=model.analyze(live(ten),{pvpteam:live(ten)});
assert.equal(top.nearestWithin(3).sampleCount,2);assert.notEqual(top.nearestWithin(3).rank,1);
assert.equal(top.nearestWithin(1).units.length,0,'only the searched player is in range');

// The searched player's own snapshot never counts as a match, also after a build change.
const own=model.analyze(live(ten),{pvpteam:live(ten)});
assert.equal(own.self,true);assert.equal(own.sampleCount,5);assert.notEqual(own.nearest.rank,1);
const teams={team1:team(swap('r10','r11')),team2:team(swap('r12','r13')),team3:team(swap('mage')),pvpteam:team(ten)};
const known=create(catalogs,helpers,[{rank:1,teams},...players.slice(1)]);
const changed=live(ten,{gear:'rod'});
assert.equal(known.analyze(changed,{...teams,pvpteam:changed}).self,true);
assert.equal(known.analyze(changed,{pvpteam:changed}).self,false,'one shared line-up is not proof of identity');
assert.equal(evaluate(model,[]).total,0);
const reference=model.reference();assert.ok(reference.total>0&&reference.total<1);close(reference.activation,1);

// League estimate: one league near a median, otherwise its neighbours; inverted medians are pooled by team count.
const leagues=Object.entries({G3:[.30,60],G2:[.40,80],G1:[.47,90],D3:[.55,90],M3:[.74,100],M2:[.79,75],M1:[.77,25],L:[.81,198]}).map(([code,[median,count]])=>({code,median,count}));
const league=(v,rows=leagues)=>{const r=estimateLeague(v,rows);return (r.below?'<':'')+r.codes.join('~');};
assert.deepEqual([.1,.29,.31,.32,.39,.44,.55,.6,.73,.763,.785,.80,.95].map(v=>league(v)),['<G3','G3','G3','G3~G2','G2','G2~G1','D3','D3~M3','M3','M3~M2','M2~M1','L','L']);
const ordered=leagues.map(l=>l.code==='M1'?{...l,median:.80}:l);
assert.deepEqual([.785,.80,.81,.77].map(v=>league(v,ordered)),['M2','M1','L','M3~M2'],'leagues separate again once their medians are in order');
assert.equal(estimateLeague(.5,[]),null);assert.equal(league(.5,[{code:'L',median:.4,count:9}]),'L');
close(model.score(team(ten)),full.total,'snapshot teams score like a searched team');

// Scores use the top 50 only; Rangers that fewer than five of them use fall back to the whole league.
const other=['r10','r11','r12','r13','hyper','mage','plain','r0','r1','r2'],lower=[...Array(6)].map((_,i)=>({rank:101+i,teams:{pvpteam:team(other,{gear:'rod',unit:{talentGrade:2,level:120}})}}));
const split=create(catalogs,helpers,[...[...Array(6)].map((_,i)=>legend(i+45,ten)),...lower]);
assert.equal(split.analyze(live(ten,{gear:'rod'}),{}).sampleCount,6);close(evaluate(split,live(ten)).total,1,'lower ranks do not change the standard');
const outside=evaluate(split,live(other,{gear:'rod',unit:{talentGrade:2,level:120}}));
close(outside.parts.ranger,.3,'only top teams are matched');close(outside.parts.gear,(7+3*(.35*2/3+.45)/.8)/10,'unused Rangers follow the whole league');
assert.deepEqual(split.legendMedians([[101,200],[51,100],[1,50]]).map(x=>[x.from,x.to,x.count]),[[101,200,6],[51,100,0],[1,50,6]]);
close(split.reference().total,1);close(split.legendMedians([[1,50]])[0].median,1);assert.ok(split.legendMedians([[101,200]])[0].median<1);
assert.equal(split.analyze(live(other,{gear:'rod',unit:{talentGrade:2,level:120}}),{}).self,false,'a lower-ranked player is not in the compared group');

const rows=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/locales/sitewide-overrides.json'))),view=fs.readFileSync(path.join(__dirname,'../assets/js/team-analysis-similarity.js'),'utf8');
const keys=rows.filter(r=>r.key.startsWith('UI:analysis.similarity.'));
assert.ok(keys.length>30);assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
for(const r of keys)for(const l of ['zh_TW','en','th','jp']){assert.ok(r[l]?.trim(),r.key+' '+l);
  assert.deepEqual((r[l].match(/%N\d/g)||[]).sort(),(r.zh_TW.match(/%N\d/g)||[]).sort(),r.key+' '+l);}
for(const [,id] of view.matchAll(/(?<!\.)\b[tf]\('([a-zA-Z.]+)'[,)]/g)) assert.ok(keys.some(r=>r.key==='UI:analysis.similarity.'+id),'missing '+id);
console.log('TEAM_SIMILARITY_MODEL_OK effects, activation, growth, evolution, self exclusion and four locales');
