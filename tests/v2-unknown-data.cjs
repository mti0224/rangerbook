// A game update can bring values the site has never seen. One of them must not
// stop the release from building or empty a whole page.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const source=path.resolve(__dirname,'..');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'rb-unknown-'));
const file=name=>path.join(root,'res/v2',name+'.json');
const edit=(name,change)=>{const d=JSON.parse(fs.readFileSync(file(name),'utf8'));change(d);fs.writeFileSync(file(name),JSON.stringify(d));};
const clone=x=>JSON.parse(JSON.stringify(x));
const code='u99999';
(async()=>{
  for(const dir of ['res/v2','assets/js','assets/locales'])fs.cpSync(path.join(source,dir),path.join(root,dir),{recursive:true});
  edit('rangers',d=>{
    const row=clone(d.rangers.find(r=>r.skillSet?.[0]?.effects?.length));
    Object.assign(row,{rangerCode:code,nameKey:'UNIT:'+code+'_nm',descriptionKey:'UNIT:'+code+'_desc',starGrade:10,evolution:'NEWFORM',
      roleType:'NEWROLE',elementType:'NEWELEMENT',abilityCodes:['aab999_new'],evolutionTargets:[{rangerCode:'u99998'}]});
    const [first]=row.skillSet;
    first.nameKey='SKILL:new_nm';first.trigger={type:'NEWTRIGGER'};
    first.effects=[{...first.effects[0],effectCode:'SKILLEFF_NEW',magnitude:{kind:'newKind',value:1}},
      {...first.effects[0],effectCode:'SKILLEFF_NEW2',magnitude:{kind:'levelFormula',operator:'POWER',amount:1}}];
    d.rangers.push(row);
  });
  edit('ranger-index',d=>d.rangers.push({...clone(d.rangers[0]),rangerCode:code,nameKey:'UNIT:'+code+'_nm'}));
  edit('abilities',d=>{
    const row=clone(d.abilities.find(a=>a.triggerEffects.length));
    Object.assign(row,{abilityCode:'aab999_new',nameKey:'ABILITY:aab999_new_nm',descriptionKey:'ABILITY:aab999_new_desc'});
    row.triggerEffects[0].effectKey={templateKey:'CUSTOM:TALENT_TEXT_SPEED_S',args:[]};
    d.abilities.push(row);
  });
  edit('equipment',d=>{
    const row=clone(d.equipment.find(g=>g.normalOptions.length));
    Object.assign(row,{equipCode:'new_gear',nameKey:'EQUIP:new_gear_nm'});
    row.normalOptions[0].optionKey='EQUIP:GEAR_ATTR_NEW_nm';
    d.equipment.push(row);
  });
  edit('stages/hard',d=>{const waves=d.stages[0].spawnWaves;
    waves[0].when={kind:'UNKNOWN',code:'NEW_A',value:5};waves[1].when={kind:'UNKNOWN',code:'NEW_B',value:null};});
  edit('labyrinth-artifacts',d=>{for(const id of ['new_a','new_b'])
    d.artifacts.push({...clone(d.artifacts[0]),artifactCode:id,nameKey:'LABYRINTH:'+id+'_nm'});});
  edit('stages/labyrinth',d=>d.stages.push({...clone(d.stages[0]),stageId:'labyrinth-new',mapId:'event',tileCode:'event_0101'}));

  fs.cpSync(path.join(source,'scripts'),path.join(root,'scripts'),{recursive:true});
  const {buildFastData}=await import(pathToFileURL(path.join(root,'scripts/build-fast-data.mjs')));
  await buildFastData(root);
  const bundle=JSON.parse(fs.readFileSync(file('fast/ranger/'+code),'utf8'));
  assert.deepEqual(bundle.evolutionRangers.map(r=>r.rangerCode),[code]);

  for(const locale of ['zh-Hant','en','th','jp']) {
    const window={fetch:async url=>new Response(fs.readFileSync(path.join(root,new URL(url,'https://test.invalid').pathname)))};
    vm.runInNewContext(fs.readFileSync(path.join(root,'assets/js/v2-data.js'),'utf8'),{window,URL,Response,
      console:{...console,warn(){}},localStorage:{getItem:()=>locale},
      location:{pathname:'/x/',origin:'https://test.invalid',href:'https://test.invalid/x/'}});
    const views={};
    for(const name of window.RangerbookV2.routes) {
      const response=await window.fetch('https://test.invalid/res/'+encodeURIComponent(name));
      assert.equal(response.status,200,name+' '+locale);
      views[name]=await response.json();
    }
    const ranger=views['Rangers_data.json'].find(r=>r.ranger_id===code);
    assert.equal(ranger['Ranger名稱'],'undefined');
    assert.equal(ranger['技能1']['技能名稱'],'undefined');
    assert.deepEqual(ranger['技能1']['技能組'].map(e=>[e['效果'],e['係數']]),[['undefined','undefined'],['undefined','undefined']]);
    assert.equal(views['能力.json'].aab999_new['名稱'],'undefined');
    assert.match(views['能力.json'].aab999_new['觸發效果']['效果'],/undefined/);
    assert.equal(views['裝備資料庫.json'].find(g=>g.id==='new_gear')['裝備名稱'],'undefined');
    const artifacts=Object.keys(views['迷宮遺物.json']).filter(k=>k.startsWith('undefined'));
    assert.deepEqual(artifacts,['undefined (new_a)[C]','undefined (new_b)[C]']);
    const waves=Object.keys(Object.values(views['困難關卡生產線.json'])[0]['敵人生產線']);
    assert.ok(waves.includes('undefined (NEW_A 5)') && waves.includes('undefined (NEW_B)'));
  }
  console.log('V2_UNKNOWN_DATA_OK');
})().finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(error=>{console.error(error);process.exitCode=1;});
