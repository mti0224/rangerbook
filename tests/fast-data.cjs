const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8'));
const rangers=read('res/v2/rangers.json').rangers,official=read('res/v2/locales/official.json');
const preview=read('res/v2/fast/ranger-list.json');
assert.equal(preview.rangers.length,rangers.length);
const abilityIds=new Set(read('res/v2/abilities.json').abilities.map(a=>a.abilityCode));
const known=new Set(rangers.map(r=>r.rangerCode));
let max=0,maxCompact=0;

for(const row of rangers) {
  const name='res/v2/fast/ranger/'+row.rangerCode+'.json',bundle=read(name);
  assert.deepEqual(bundle.rangers,[row],'Detail must preserve every field: '+row.rangerCode);
  assert.ok(bundle.abilities.every(a=>abilityIds.has(a.abilityCode)));
  assert.ok(bundle.evolutionRangers.every(r=>known.has(r.rangerCode)));
  for(const code of row.abilityCodes)assert.ok(bundle.abilities.some(a=>a.abilityCode===code));
  max=Math.max(max,fs.statSync(path.join(root,name)).size);
  maxCompact=Math.max(maxCompact,Buffer.byteLength(JSON.stringify(bundle)));
  const p=preview.rangers.find(r=>r.rangerCode===row.rangerCode);
  assert.equal(p.stats.hp,row.stats.hp);assert.deepEqual(p.stats.attack,row.stats.attack);
}
assert.ok(maxCompact<40000,'No individual detail should download a full database');
for(const locale of ['zh_TW','en','th','jp']) {
  const rows=read('res/v2/fast/locales/'+locale+'.json');
  assert.equal(rows.length,official.length);
  for(let i=0;i<rows.length;i++)for(const lang of ['zh_TW','en',locale])assert.equal(rows[i][lang],official[i][lang]);
  for(let i=0;i<rows.length;i++)if(/^UNIT:.*_nm$/.test(rows[i].key))assert.deepEqual(rows[i],official[i],'All multilingual name aliases remain searchable');
}
console.log(`FAST_DATA_OK ${rangers.length} faithful details; max ${max} formatted bytes / ${maxCompact} compact bytes; four locales; preview stats`);

const fast=n=>read('res/v2/fast/'+n+'.json');
assert.deepEqual(fast('units').rangers,read('res/v2/ranger-index.json').rangers);
const usageLabels=fast('usage-labels'),equipmentByCode=new Map(read('res/v2/equipment.json').equipment.map(row=>[row.equipCode,row]));
assert.deepEqual(usageLabels.gear.map(({equipCode,nameKey})=>({equipCode,nameKey})),read('res/v2/equipment-name-index.json').equipment);
for(const row of usageLabels.gear) {
  const item=equipmentByCode.get(row.equipCode);
  assert.equal(row.starGrade,item?.starGrade);assert.equal(row.trigger,item?.highLevelOptions?.targetCondition?.value);
}
const gear=fast('gear'),gearTerms=new Set(gear.locales.map(row=>row.key));
assert.deepEqual(gear.equipment,read('res/v2/equipment.json').equipment);
const officialKeys=new Set(read('res/v2/locales/official.json').map(row=>row.key));
for(const [,key] of JSON.stringify(gear.equipment).matchAll(/"((?:UNIT|SKILL|ABILITY|EQUIP):[^"]+)"/g))
  assert.ok(gearTerms.has(key) || !officialKeys.has(key),'Gear popup term missing: '+key);
const {records,words}=fast('search');
assert.deepEqual(records.map(r=>r.id),rangers.map(r=>r.rangerCode));
assert.ok(records.every(r=>r.fields.every(i=>typeof words[i]==='string')));
for (const [i,r] of rangers.entries()) {
  const stats=preview.rangers[i].stats;
  for (const k of ['attackRange','attackRangePoints','moveSpeed'])assert.deepEqual(stats[k],r.stats[k]);
}
const maze=read('res/v2/stages/labyrinth.json').stages;
assert.deepEqual(fast('maze').tiles,[...new Set(maze.map(x=>x.tileCode||x.tile))]);
for (const map of new Set(maze.map(x=>x.mapId))) {
  assert.deepEqual(fast('maze-'+map).stages,maze.filter(x=>x.mapId===map));
}
console.log('SEARCH_AND_MAPS_OK',records.length,maze.length);
