/* Build small read projections from the authoritative V2 release at packaging time. */
import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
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
  // Portraits use the same native sprite anchor and scale as the game and
  // LRpvprank's poster. Keep this projection tied to each published V2 release.
  await write('ranger-portraits',{schemaVersion:2,units:Object.fromEntries(rangers.rangers.map(row=>{
    const visual=projectiles.units[row.rangerCode]?.visual;
    if(!visual?.faceCenter || !Number.isFinite(visual.faceCenter.x) ||
       !Number.isFinite(visual.faceCenter.y) || !(visual.scale>0))
      throw new Error('Missing native portrait geometry: '+row.rangerCode);
    return [row.rangerCode,{faceCenter:visual.faceCenter,sizeRatio:visual.scale}];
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
    const labels=new Set([...gear,...abilityLabels].map(r=>r.nameKey));
    await write('usage-labels',{schemaVersion:2,gear,abilities:abilityLabels,locales:official.filter(r=>labels.has(r.key))});
    // Gear popup on the usage pages: every item plus only the terms it refers to.
    const equipment=(await read('equipment')).equipment, gearTerms=references(equipment);
    await write('gear',{schemaVersion:2,equipment,locales:official.filter(r=>gearTerms.has(r.key))});
    const {buildSearch}=await import('./build-search.mjs');
    await buildSearch(root,write);
    const maze=await read('stages/labyrinth');
    const maps=new Map(), tiles=new Set();
    for(const row of maze.stages) {
      const tile=row.tileCode||row.tile;
      if(!/^la\d+$/.test(row.mapId) || !tile.startsWith(row.mapId+'_'))throw Error('Unknown maze tile '+tile);
      tiles.add(tile);
      if(!maps.has(row.mapId))maps.set(row.mapId,[]);
      maps.get(row.mapId).push(row);
    }
    await write('maze',{schemaVersion:2,tiles:[...tiles]});
    for(const [map,stages] of maps)await write('maze-'+map,{schemaVersion:2,stages});
  }
  const graph=new Map();
  for(const row of byId.values()) for(const target of row.evolutionTargets || []) {
    if(!byId.has(target.rangerCode)) throw new Error('Unknown evolution target '+target.rangerCode);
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
