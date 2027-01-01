/* Build small read projections from the authoritative V2 release at packaging time. */
import {readFile,readdir,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
// Badge image of a Ranger. The host uses the same rule for the portraits in rangerbook_res.
export function starBadge({starGrade,evolution}) {
  const grade=Number(starGrade);
  const level=grade===8 && evolution==='HYPER' ? '04' : grade>=4 && grade<=8 && evolution==='ULTRA' ? '02' : '01';
  return `com_level${level}_star${String(grade).padStart(2,'0')}`;
}

/* Names only, one file per kind and language. These stay readable without a key, so search engines and
   visitors who cannot reach the key service still see which Rangers, equipment and abilities exist. */
async function buildNames(root,read,rangers,abilities,official) {
  const dir=path.join(root,'res/v2/names');
  await rm(dir,{recursive:true,force:true});
  await mkdir(dir,{recursive:true});
  const optional=async(name,key)=>(await read(name).catch(error=>{if(error.code==='ENOENT')return {};throw error;}))[key] || [];
  const artifacts=await optional('labyrinth-artifacts','artifacts'),custom=await read('locales/custom').catch(()=>[]);
  const texts=new Map([...official,...custom].map(row=>[row.key,row]));
  const kinds={ranger:[rangers,'rangerCode'],gear:[await optional('equipment-name-index','equipment'),'equipCode'],
    ability:[abilities,'abilityCode'],artifact:[artifacts,'artifactCode']};
  for(const [kind,[rows,code]] of Object.entries(kinds)) for(const locale of ['zh_TW','en','th','jp'])
    await writeFile(path.join(dir,kind+'-'+locale+'.json'),JSON.stringify(Object.fromEntries(rows.map(row=>{
      const text=texts.get(row.nameKey) || {};
      return [row[code],(text[locale] || text.en || text.zh_TW || '').replace(/\\+n|\s+/g,' ').trim()];
    }).filter(([,name])=>name)))+'\n');
}

export async function buildFastData(root) {
  const read = async name => JSON.parse(await readFile(path.join(root,'res/v2',name+'.json'),'utf8'));
  const [rangers,abilities,official,projectiles] = await Promise.all([read('rangers'),read('abilities'),read('locales/official'),read('projectiles')]);
  const dir=path.join(root,'res/v2/fast');
  await rm(dir,{recursive:true,force:true});
  await mkdir(path.join(dir,'ranger'),{recursive:true});
  await mkdir(path.join(dir,'locales'),{recursive:true});
  const write=(name,value)=>writeFile(path.join(dir,name+'.json'),JSON.stringify(value)+'\n');
  // Keep all four name aliases for multilingual search; other text needs only
  // Chinese canonical text, English fallback and the selected display language.
  for(const locale of ['zh_TW','en','th','jp']) await write('locales/'+locale,official.map(row=>
    Object.fromEntries(Object.entries(row).filter(([key])=>['key','zh_TW','en',locale].includes(key) || /^UNIT:.*_nm$/.test(row.key)))));
  const byId=new Map(rangers.rangers.map(row=>[row.rangerCode,row]));
  await buildNames(root,read,rangers.rangers,abilities.abilities,official);
  // Portraits use the same native sprite anchor and scale as the game and
  // LRpvprank's poster. Keep this projection tied to each published V2 release.
  // One new unit without geometry must not hold back the whole release; its
  // portrait falls back to the original resource image on the page.
  await write('ranger-portraits',{schemaVersion:2,units:Object.fromEntries(rangers.rangers.flatMap(row=>{
    const visual=projectiles.units[row.rangerCode]?.visual;
    if(!visual?.faceCenter || !Number.isFinite(visual.faceCenter.x) ||
       !Number.isFinite(visual.faceCenter.y) || !(visual.scale>0)) {
      console.warn('Missing native portrait geometry: '+row.rangerCode);
      return [];
    }
    return [[row.rangerCode,{faceCenter:visual.faceCenter,sizeRatio:visual.scale,star:starBadge(row)}]];
  }))});
  const byAbility=new Map(abilities.abilities.map(row=>[row.abilityCode,row]));
  const byKey=new Map(official.map(row=>[row.key,row]));
  const references=(value,found=new Set())=>{
    if(typeof value==='string' && /^(UNIT|SKILL|ABILITY|EQUIP):/.test(value))found.add(value);
    else if(value && typeof value==='object')for(const child of Object.values(value))references(child,found);
    return found;
  };
  const nameKeys=new Set(rangers.rangers.map(row=>row.nameKey));
  await write('ranger-list',{schemaVersion:2,rangers:rangers.rangers.map(row=>({
    rangerCode:row.rangerCode,nameKey:row.nameKey,starGrade:row.starGrade,evolution:row.evolution,
    roleType:row.roleType,elementType:row.elementType,releaseDate:row.releaseDate,tags:row.tags,evolutionTargets:row.evolutionTargets,
    stats:{hp:row.stats.hp,attack:row.stats.attack,mineralCost:row.stats.mineralCost,attackRange:row.stats.attackRange,attackRangePoints:row.stats.attackRangePoints,moveSpeed:row.stats.moveSpeed}
  })),locales:official.filter(row=>nameKeys.has(row.key))});
  if (rangers.rangers.length) {
    const index = (await read('ranger-index')).rangers;
    if(index.length!==byId.size || index.some(r=>!byId.has(r.rangerCode))) throw new Error('Invalid unit index');
    await write('units',{schemaVersion:2,rangers:index,locales:official.filter(row=>nameKeys.has(row.key))});
    const gear=(await read('equipment-name-index')).equipment;
    const abilityLabels=abilities.abilities.map(({abilityCode,icon,nameKey})=>({abilityCode,icon,nameKey}));
    const equipment=(await read('equipment')).equipment, gearTerms=references(equipment);
    // Usage pages also show the star of each item and which advanced effects work on a Ranger.
    const items=new Map(equipment.map(row=>[row.equipCode,row]));
    const {effects}=await read('equipment-effects');
    const gearLabels=gear.map(row=>{
      const item=items.get(row.equipCode), condition=item?.highLevelOptions?.targetCondition;
      return {...row,starGrade:item?.starGrade,trigger:condition?.kind==='rangerType' ? condition.value : undefined};
    });
    const labels=new Set([...gear.map(r=>r.nameKey),...abilityLabels.map(r=>r.nameKey),...effects.map(r=>r.optionKey)]);
    await write('usage-labels',{schemaVersion:2,gear:gearLabels,abilities:abilityLabels,effects,locales:official.filter(r=>labels.has(r.key))});
    // Gear popup on the usage pages: every item plus only the terms it refers to.
    await write('gear',{schemaVersion:2,equipment,locales:official.filter(r=>gearTerms.has(r.key))});
    // Avatar picker of the account page: code plus its names, newest Rangers first.
    const named=(code,key)=>{const row=byKey.get(key)||{};return [code,...['zh_TW','en','th','jp'].map(x=>(row[x]||'').replace(/\\+n|\s+/g,' ').trim())];};
    // The game has no enemy names, so those are chosen by picture. g998/g999 are placeholders without one.
    const enemies=new Set();
    for(const file of (await readdir(path.join(root,'res/v2/enemies'))).filter(x=>x.endsWith('.json')).sort())
      for(const row of (await read('enemies/'+file.slice(0,-5))).enemies)if(!/^g99\d-/.test(row.enemyCode))enemies.add(row.enemyCode);
    await write('avatars',{schemaVersion:2,
      rangers:[...rangers.rangers].sort((a,b)=>String(b.releaseDate||'').localeCompare(String(a.releaseDate||''))||b.starGrade-a.starGrade).map(row=>named(row.rangerCode,row.nameKey)),
      enemies:[...enemies].sort()});
    const {buildSearch}=await import('./build-search.mjs');
    await buildSearch(root,write);
    const maze=await read('stages/labyrinth');
    const maps=new Map(), tiles=new Set();
    for(const row of maze.stages) {
      const tile=row.tileCode||row.tile;
      if(!/^la\d+$/.test(row.mapId) || !tile?.startsWith(row.mapId+'_')){console.warn('Unknown maze tile '+tile);continue;}
      tiles.add(tile);
      if(!maps.has(row.mapId))maps.set(row.mapId,[]);
      maps.get(row.mapId).push(row);
    }
    await write('maze',{schemaVersion:2,tiles:[...tiles]});
    for(const [map,stages] of maps)await write('maze-'+map,{schemaVersion:2,stages});
  }
  const graph=new Map();
  for(const row of byId.values()) for(const target of row.evolutionTargets || []) {
    // The game may announce an evolution before it ships the evolved unit.
    if(!byId.has(target.rangerCode)) {console.warn('Unknown evolution target '+target.rangerCode);continue;}
    for(const [from,to] of [[row.rangerCode,target.rangerCode],[target.rangerCode,row.rangerCode]]) {
      if(!graph.has(from))graph.set(from,new Set());graph.get(from).add(to);
    }
  }
  let total=0,max=0;
  for(const row of byId.values()) {
    const related=new Set([row.rangerCode]),queue=[row.rangerCode];
    for(let i=0;i<queue.length;i++)for(const id of graph.get(queue[i]) || [])if(!related.has(id)){related.add(id);queue.push(id);}
    const evolutionRangers=[...related].map(id=>{
      const r=byId.get(id);return {rangerCode:id,nameKey:r.nameKey,starGrade:r.starGrade,evolution:r.evolution,evolutionTargets:r.evolutionTargets || []};
    });
    const codes=new Set(row.abilityCodes);
    for(const a of row.awakeningAbilities || [])codes.add(a.abilityCode);
    const selectedAbilities=[...codes].map(code=>byAbility.get(code)).filter(Boolean);
    const refs=references([row,selectedAbilities,evolutionRangers]);
    const projectile=projectiles.units[row.rangerCode];
    const bundle={schemaVersion:2,rangers:[row],abilities:selectedAbilities,evolutionRangers,projectiles:projectile?[projectile]:[],
      locales:[...refs].map(key=>byKey.get(key)).filter(Boolean)};
    const bytes=JSON.stringify(bundle)+'\n';
    total+=Buffer.byteLength(bytes);max=Math.max(max,Buffer.byteLength(bytes));
    await writeFile(path.join(dir,'ranger',row.rangerCode+'.json'),bytes);
  }
  return {rangers:byId.size,totalBytes:total,maxDetailBytes:max};
}
