const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const js=n=>require(path.join(__dirname,'../assets/js',n));
const {create,estimateLeague,estimateFor,rateLeague,rate,WEIGHTS}=js('team-analysis-similarity-model.js'),A=js('team-analysis-model.js');
const K=c=>`EQUIP:GEAR_FILTER_${c}_nm`,close=(a,b,m)=>assert.ok(Math.abs(a-b)<1e-9,`${m||''} ${a} != ${b}`);
const ranger=(code,extra={})=>({rangerCode:code,nameKey:code,starGrade:9,evolution:'NORMAL',roleType:'AGI',elementType:'FIRE',evolutionTargets:[],
  stats:{attack:{physical:10,magical:0}},talents:{enhancements:[]},...extra});
const rangers=[...Array(14)].map((_,i)=>ranger('r'+i));
rangers.push(ranger('base',{starGrade:8,evolutionTargets:[{rangerCode:'hyper'}]}),ranger('hyper',{starGrade:8,evolution:'HYPER'}),ranger('ultra',{starGrade:8,evolution:'ULTRA'}),ranger('low7',{starGrade:7}));
rangers.push(ranger('mage',{stats:{attack:{physical:5,magical:10}}}));
const gear=(code,basic,star=9,condition={kind:'rangerType',value:'AGI'})=>({equipCode:code,starGrade:star,
  skillPlus:star>7?[{effectCode:'SKILLEFF_STUN',dimension:'DURATION'}]:[],specPlus:star>8?{}:null,normalOptions:basic.map(c=>({optionKey:K(c)})),
  highLevelOptions:star>6?{targetCondition:condition,defaultOption:{optionKey:K('PRD_SPE_MUL')},switchOptions:[{optionKey:K('HP_MUL')}]}:null});
const B=['CLN_SKLAVD_PROB_MUL','PRD_SPE_MUL'];
const equipment=[gear('fan',['ALL_ATK_MUL',...B]),gear('sword',['GATK_MUL',...B]),gear('rod',['HP_MUL',...B]),gear('low',['ALL_ATK_MUL',...B],6),gear('wrong',['ALL_ATK_MUL',...B],9,{kind:'rangerType',value:'INT'})];
const effects=[{attributeId:1,optionKey:K('PRD_SPE_MUL')},{attributeId:2,optionKey:K('HP_MUL')}];
const catalogs={rangers,equipment,effects,abilities:[]},helpers={advanced:A.create(catalogs).advanced};
const item=(code='fan',attr=1,live=false)=>({itemCode:code,attr4No:code==='low'?0:attr,attr4Value:-18,attr4Unit:'PERCENT',currentAdvancedEnchant:5,attr4ValueGrade:9,currentSkillPlusEnchant:5,currentSpecialEnchant:5,...(live?{attr4Condition:equipment.find(g=>g.equipCode===code).highLevelOptions?.targetCondition}:{})});
const unit=(unitCode,o={},live=false)=>({unitCode,level:180,talentGrade:4,awakeAbilityCode:'most',equipMap:Object.fromEntries(['WEAPON','ARMOR','ACC'].map(s=>[s,{...item(o.gear,o.attr,live),...o.grow}])),...o.unit});
const team=(codes,o,live)=>codes.map(c=>unit(c,o,live)),ten=[...Array(10)].map((_,i)=>'r'+i);
const legend=(rank,codes)=>({rank,detailKey:'k'+rank,teams:{pvpteam:team(codes)}});
const swap=(...x)=>[...ten.slice(0,10-x.length),...x];
const players=[legend(1,ten),legend(2,swap('r10')),legend(3,swap('r11')),legend(4,swap('r12')),legend(5,swap('r13')),legend(6,swap('hyper')),{rank:7,teams:{pvpteam:team(ten.slice(0,4))}}];
const model=create(catalogs,helpers,players);
assert.equal(model.legends.length,6,'incomplete defence teams are not samples');
const evaluate=(m,units)=>m.evaluate(units.map(m.read),-1);
const live=(codes,o)=>team(codes,o,true),of=(o,m=model)=>evaluate(m,live(ten,o));

// Weights add up to 100. Nearest five: one 10/10 and four 9/10 line-ups, everything else at the legend standard.
close(Object.values(WEIGHTS).flatMap(Object.values).reduce((a,b)=>a+b,0),100);
const full=of();
close(full.parts.lineup,.92);for(const part of ['ranger','gear','fit']) close(full.parts[part],1,part);close(full.total,.15*.92+.85);
assert.deepEqual([full.activation.active,full.activation.total],[30,30]);

// Ranger growth has fixed steps; so does every equipment effect.
const uniform=create(catalogs,helpers,[...Array(6)].map((_,i)=>legend(i+1,ten)));
const lose=(o,points,message)=>close(1-of(o,uniform).total,points/100,message);
for(const [stage,value] of [[0,0],[1,.4],[2,.5],[3,.6],[4,1]]) lose({unit:{talentGrade:stage}},8*(1-value),'talent '+stage);
for(const [level,value] of [[1,.4],[164,.4],[165,.55],[169,.55],[170,.7],[174,.7],[175,.85],[179,.85],[180,1]]) lose({unit:{level}},16*(1-value),'nine-star level '+level);
for(const code of ['hyper','ultra']) for(const [level,value] of [[1,.1],[140,.1],[141,.3],[220,.3],[221,.6],[239,.6],[240,1]])
  close(evaluate(uniform,live(Array(10).fill(code),{unit:{level}})).details.level,.4*value,code+' level '+level);
for(const [key,points] of [['currentAdvancedEnchant',1.2],['currentSkillPlusEnchant',.6],['currentSpecialEnchant',.8]]) for(const level of [0,1,4]) lose({grow:{[key]:level}},points*(5-level),key+' '+level);
lose({grow:{attr4ValueGrade:0}},0,'the value grade earns no points');
const levelOf=(code,level)=>evaluate(uniform,live(Array(10).fill(code),{unit:{level}})).details.level;
for(const [code,value] of [['r0',1],['hyper',.4],['ultra',.4],['base',.15],['low7',0]]) close(levelOf(code,240),value,'the class limits the level points of '+code);
close(levelOf('r0',160),levelOf('hyper',240),'a nine-star Ranger at 160 equals a Hyper one at 240');

// Awakening: 6 points for the most used ability of the Ranger, 2 from 20% usage on, otherwise none.
const awakened=codes=>create(catalogs,helpers,codes.map((code,i)=>({rank:i+1,teams:{pvpteam:team(ten,{unit:{awakeAbilityCode:code}})}})));
const awakeOf=(m,code)=>of({unit:{awakeAbilityCode:code}},m);
const usage=awakened([...Array(6).fill('most'),'second','second','NONE','rare']);
for(const [code,points] of [['most',6],['second',2],['rare',0],['unused',0],['NONE',0],['',0],[undefined,0]]) close(awakeOf(usage,'most').total-awakeOf(usage,code).total,(6-points)/100,'awakening '+code);
const tied=awakened(['a','a','a','b','b','b']);close(awakeOf(tied,'a').details.awake,1);close(awakeOf(tied,'b').details.awake,1,'equally used abilities both count as the most used one');
close(awakeOf(awakened(['a',...Array(9).fill('NONE')]),'a').details.awake,1,'Rangers without an ability do not compete for the most used one');
close(evaluate(uniform,live(Array(10).fill('low7'))).details.awake,0,'no legend player uses this Ranger');

// An effect that does nothing earns no points, even at full enhancement.
for(const code of ['low','wrong']) {const d=of({gear:code},uniform).details;close(d.active,0);close(d.enhance,0,code+' enhancement');}
{const d=of({gear:'low'},uniform).details;for(const k of ['skillActive','skill','hasSpec','spec']) close(d[k],0,'an item without '+k);}
const skillGear=[{...gear('useful',['ALL_ATK_MUL',...B]),skillPlus:[{effectCode:'SKILLEFF_STUN',dimension:'DURATION'}]},{...gear('useless',['ALL_ATK_MUL',...B]),skillPlus:[{effectCode:'SKILLEFF_HEAL',dimension:'MAGNITUDE'}]}];
const skillCatalogs={...catalogs,equipment:[...equipment,...skillGear],rangers:rangers.map(r=>({...r,skillSet:[{effects:[{effectCode:'SKILLEFF_STUN'}]}]}))};
const skillModel=create(skillCatalogs,{advanced:A.create(skillCatalogs).advanced},[...Array(6)].map((_,i)=>legend(i+1,ten)));
const skillOf=code=>{const units=team(ten);for(const u of units) for(const g of Object.values(u.equipMap)) {g.itemCode=code;g.attr4Condition={kind:'rangerType',value:'AGI'};}return evaluate(skillModel,units).details;};
for(const [code,value] of [['useful',1],['useless',0]]) for(const k of ['skillActive','skill']) close(skillOf(code)[k],value,code+' '+k);
close(skillOf('useless').enhance,1);close(skillOf('useless').spec,1);

// Effects: names never matter and a physical-only Ranger treats both attack options alike.
const fit=o=>of(o).parts.fit;
close(fit({gear:'sword'}),1,'GATK equals ALL_ATK for physical-only Rangers');
close(fit({gear:'rod'}),(2/3+1)/2,'two of three basic effects');
close(fit({attr:2}),.5,'another kind of advanced effect');
for(const code of ['low','wrong']) {close(fit({gear:code}),.5,code+' has no advanced effect');close(of({gear:code}).details.active,0);}
const read=code=>model.read(unit(code,{gear:'sword'},true),0).items[0].basic;
assert.ok(read('r0').includes('ALL_ATK_MUL')&&read('mage').includes('GATK_MUL'),'mixed attackers keep separate options');
const bare=live(ten);bare[0].equipMap={};
close(evaluate(model,bare).parts.gear,.9);close(evaluate(model,bare).parts.fit,.9);assert.equal(evaluate(model,bare).activation.inactive[0].reason,'unequipped');
const unknown=live(ten);unknown[0].equipMap.WEAPON.itemCode='future-item';
close(evaluate(model,unknown).parts.fit,1,'missing source data is not penalized');close(evaluate(model,unknown).parts.gear,1);
assert.equal(evaluate(model,unknown).activation.total,29);
const unread=live(ten);for(const u of unread) for(const g of Object.values(u.equipMap)) g.itemCode='future-item';
close(evaluate(model,unread).parts.fit,1,'a team without any source data is not penalized either');
// Advanced effects may sit on any slot, and each copy counts once.
const wear=attrs=>ten.map(c=>{const u=unit(c,{},true);['WEAPON','ARMOR','ACC'].forEach((s,i)=>{u.equipMap[s].attr4No=attrs[i];});return u;});
const pooled=create(catalogs,helpers,[...Array(6)].map((_,i)=>({rank:i+1,teams:{pvpteam:wear([1,1,2])}})));
close(evaluate(pooled,wear([2,1,1])).parts.fit,1);close(evaluate(pooled,wear([1,1,1])).parts.fit,(1+2/3)/2);
// Empty places score zero, so a small team never looks complete.
const half=evaluate(model,live(ten.slice(0,5)));close(half.parts.gear,.5);close(half.parts.fit,.5);assert.ok(half.total<full.total*.6);

// Another evolution of the same Ranger earns half a match.
const evolved=create(catalogs,helpers,[...Array(6)].map((_,i)=>legend(i+1,swap('hyper'))));
const versions=evolved.analyze(live(swap('base')),{});
close(versions.parts.lineup,.95);assert.equal(versions.nearest.units.at(-1).state,'version');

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
assert.deepEqual([.1,.29,.31,.32,.39,.44,.55,.6,.73,.763,.785,.80,.95].map(v=>league(v)),['<G3','G3','G3','G3','G2','G2~G1','D3','D3~M3','M3','M3~M2','M2~M1','L','L']);
// Medians at least 6 points apart: within 2 points names the league. Closer ones keep 1 point.
const wide=[['D2',.50],['D1',.55],['M3',.63]].map(([code,median])=>({code,median,count:50}));
assert.deepEqual([50,51,52,53,54,55,56,57,58,59,60,61,62,63].map(v=>league(v/100,wide)),
  ['D2','D2','D2~D1','D2~D1','D1','D1','D1','D1','D1~M3','D1~M3','D1~M3','M3','M3','M3']);
assert.deepEqual([.5149,.5151,.5749,.5751].map(v=>league(v,wide)),['D2','D2~D1','D1','D1~M3'],'compares the percentages on screen');
const gap=(m,v)=>league(v,[{code:'A',median:.5,count:50},{code:'B',median:m,count:50}]);
assert.deepEqual([gap(.55,.52),gap(.56,.52),gap(.56,.53),gap(.56,.54)],['A~B','A','A~B','B']);
// Legend players stay in legend, at worst in its last ranks; nobody else reaches it at the settlement.
const ranks=[['DIAMOND_1',.70],['MASTER_1',.76],['LEGEND_101_200',.80],['LEGEND_51_100',.84],['LEGEND_1_50',.88]].map(([code,median])=>({code,median,count:50}));
const shown=(now,v,settled,rows=ranks)=>{const r=estimateFor(now,v,rows,settled);return r&&(r.below?'<':'')+r.codes.join('~');};
for(const settled of [false,true]) assert.deepEqual([.1,.76,.80,.82,.84,.95].map(v=>shown('LEGEND',v,settled)),
  ['LEGEND_101_200','LEGEND_101_200','LEGEND_101_200','LEGEND_101_200~LEGEND_51_100','LEGEND_51_100','LEGEND_1_50']);
assert.deepEqual([.5,.73,.78,.95].map(v=>shown('MASTER_2',v,true)),['<DIAMOND_1','DIAMOND_1~MASTER_1','MASTER_1','MASTER_1']);
for(const now of ['MASTER_2',null,undefined]) assert.equal(shown(now,.95,false),'LEGEND_1_50','the current estimate of others is not limited');
assert.equal(shown(undefined,.95,true),'LEGEND_1_50','no limit without a known league');
assert.equal(shown('LEGEND',.1,false,ranks.map(r=>r.code==='LEGEND_101_200'?{...r,median:null}:r)),'LEGEND_101_200','the last ranks stay the lowest without a median');
// Rating: the player's league against the estimate. Ranges count from the nearer end.
const steps=(now,...codes)=>rateLeague(now,{below:false,codes});
assert.deepEqual(['LEGEND','MASTER_1','MASTER_2','MASTER_3','DIAMOND_1','DIAMOND_2','BRONZE'].map(n=>steps(n,'MASTER_2')),['above2','above1','match','below1','below2','below3','below3']);
assert.deepEqual(['MASTER_2','MASTER_3','DIAMOND_1','DIAMOND_2','DIAMOND_3','GOLD_1','GOLD_2'].map(n=>steps(n,'DIAMOND_2')),['above2','above2','above1','match','below1','below2','below3'],'the same steps below master');
assert.deepEqual(['MASTER_1','MASTER_2'].map(n=>steps(n,'LEGEND_1_50')),['below1','below2']);
assert.deepEqual(['DIAMOND_1','MASTER_3','MASTER_2','MASTER_1','DIAMOND_2','DIAMOND_3'].map(n=>steps(n,'DIAMOND_1','MASTER_3')),['match','match','above1','above2','below1','below2']);
assert.deepEqual(['SILVER_1','GOLD_3','GOLD_2','GOLD_1'].map(n=>rateLeague(n,{below:true,codes:['GOLD_3']})),['match','match','above1','above2']);
assert.equal(steps(null,'MASTER_1'),null);assert.equal(steps('UNKNOWN','MASTER_1'),null);
// Rating groups in order of priority: legend, a settlement in MASTER_1, the shape of the team, then the steps.
const shape=(ranger,gear,lineup,fit)=>({parts:{ranger,gear,lineup,fit},reference:{parts:{ranger:1,gear:1,lineup:1,fit:1}}});
const even=shape(1,1,1,1),est=(...codes)=>({below:false,codes}),group=(result,now='GOLD_2',settled=est('DIAMOND_3'),current=est('GOLD_2'))=>rate(now,result,current,settled);
assert.equal(group(shape(0,1,0,1),'LEGEND',est('LEGEND_1_50')),'legend');
assert.equal(group(shape(0,1,0,1),'GOLD_2',est('MASTER_1')),'master');
for(const other of [est('MASTER_2','MASTER_1'),{below:true,codes:['MASTER_1']},null,undefined]) assert.equal(group(even,'GOLD_2',other),'match');
for(const s of [[.69,.85,1,.85],[1,.85,.69,.85],[.1,1,.1,1]]) assert.equal(group(shape(...s)),'rangers');
for(const s of [[.85,.69,.85,1],[.85,1,.85,.69],[1,.1,1,.1]]) assert.equal(group(shape(...s)),'gear');
for(const s of [[.7,.85,.7,.85],[.69,.84,1,1],[.85,.7,.85,.7],[1,1,.84,.1]]) assert.equal(group(shape(...s)),'match');
assert.equal(group(even,'GOLD_2',null,null),null,'no steps without a current estimate');
const ordered=leagues.map(l=>l.code==='M1'?{...l,median:.80}:l);
assert.deepEqual([.785,.80,.81,.77].map(v=>league(v,ordered)),['M2','M1','L','M3~M2'],'leagues separate again once their medians are in order');
assert.equal(estimateLeague(.5,[]),null);assert.equal(league(.5,[{code:'L',median:.4,count:9}]),'L');
close(model.score(team(ten)),full.total,'snapshot teams score like a searched team');
assert.equal(model.score(team(ten),'k1'),model.evaluate(live(ten).map(model.read),0).total,'a snapshot player never matches their own current team');
assert.ok(model.score(team(ten),'k1')<full.total);close(model.score(team(ten),'other'),full.total);

// Scores use the top 50 only; Rangers that fewer than five of them use fall back to the whole league.
const other=['r10','r11','r12','r13','hyper','mage','ultra','r0','r1','r2'],lower=[...Array(6)].map((_,i)=>({rank:101+i,teams:{pvpteam:team(other,{gear:'rod',unit:{talentGrade:2,level:120}})}}));
const split=create(catalogs,helpers,[...[...Array(6)].map((_,i)=>legend(i+45,ten)),...lower]);
assert.equal(split.analyze(live(ten,{gear:'rod'}),{}).sampleCount,6);close(evaluate(split,live(ten)).total,1,'lower ranks do not change the standard');
const outside=evaluate(split,live(other,{gear:'rod',unit:{talentGrade:2,level:120}}));
close(outside.parts.lineup,.3,'only top teams are matched');close(outside.parts.fit,((7+3*2/3)/10+1)/2,'unused Rangers follow the whole league');
assert.deepEqual(split.legendMedians([[101,200],[51,100],[1,50]]).map(x=>[x.from,x.to,x.count]),[[101,200,6],[51,100,0],[1,50,6]]);
close(split.reference().total,1);close(split.legendMedians([[1,50]])[0].median,1);assert.ok(split.legendMedians([[101,200]])[0].median<1);
assert.equal(split.analyze(live(other,{gear:'rod',unit:{talentGrade:2,level:120}}),{}).self,false,'a lower-ranked player is not in the compared group');

const rows=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/locales/sitewide-overrides.json'))),view=fs.readFileSync(path.join(__dirname,'../assets/js/team-analysis-similarity.js'),'utf8');
const keys=rows.filter(r=>r.key.startsWith('UI:analysis.similarity.'));
assert.ok(keys.length>30);assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
for(const r of keys)for(const l of ['zh_TW','en','th','jp']){assert.ok(r[l]?.trim(),r.key+' '+l);
  assert.deepEqual((r[l].match(/%N\d/g)||[]).sort(),(r.zh_TW.match(/%N\d/g)||[]).sort(),r.key+' '+l);}
for(const [,id] of view.matchAll(/(?<!\.)\b[tf]\('([a-zA-Z.]+)'[,)]/g)) assert.ok(keys.some(r=>r.key==='UI:analysis.similarity.'+id),'missing '+id);
// The page picks one of the texts of a group, so their number has to be right.
const sizes=Object.fromEntries([...view.match(/RATINGS = \{(.+?)\}/)[1].matchAll(/(\w+):(\d+)/g)].map(m=>[m[1],Number(m[2])]));
assert.deepEqual(keys.filter(r=>r.key.includes('.rating.')).map(r=>r.key.split('.rating.')[1]).sort(),Object.entries(sizes).flatMap(([id,n])=>[...Array(n)].map((_,i)=>`${id}.${i+1}`)).sort());
console.log('TEAM_SIMILARITY_MODEL_OK effects, activation, growth, evolution, self exclusion and four locales');
