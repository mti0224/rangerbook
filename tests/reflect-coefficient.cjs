/* The coefficient column shows the share of Skill damage a reflect returns, for Rangers and enemies, checked against the official descriptions in every language. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://reflect.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'res/v2',name+'.json'),'utf8'));
const reflect=effect=>/^SKILLEFF_MIRROR_(PHY|MAG)$/.test(effect.effectCode);
const skills=unit=>unit.skillSet||unit.skills||[];
const reflected=unit=>skills(unit).flatMap(skill=>skill.effects).filter(reflect);
const share=effect=>effect.magnitude.value+'%';
const lists={rangers:read('rangers').rangers};
for(const kind of ['advent','hard','extreme','labyrinth'])lists[kind]=read('enemies/'+kind).enemies;
const words=new Map(read('locales/official').map(row=>[row.key,row.zh_TW]));
let described=0;
for(const [name,units] of Object.entries(lists))for(const unit of units)for(const skill of skills(unit))for(const effect of skill.effects.filter(reflect)){
 const where=name+' '+(unit.rangerCode||unit.enemyCode)+' '+skill.skillCode;
 assert.ok(effect.magnitude?.kind==='percent' && !effect.magnitude.direction && effect.magnitude.value>0,where+': reflect has a share');
 const line=(words.get(skill.descriptionKey)||'').split('\n').find(text=>text.includes('反射') && text.includes('%'));
 // Enemies reuse a Ranger's description with their own numbers, so only Rangers are compared with it.
 if(line && name==='rangers'){described++;assert.ok(line.replaceAll(' ','').includes(share(effect)),where+': '+line);}
}
assert.ok(described,'Official descriptions must be available to compare');
const cases=[lists.rangers.find(unit=>reflected(unit).length===1),lists.rangers.find(unit=>reflected(unit).length===2)]
 .map(unit=>({unit,url:'/ranger/ranger/?detail='+encodeURIComponent(unit.rangerCode),table:'.skill-effect-table'}));
for(const [kind,url] of [['hard','/mainstage/hard/enemy/'],['extreme','/mainstage/extreme/enemy/'],['labyrinth','/labyrinth/enemy/']]){
 const unit=lists[kind].find(enemy=>reflected(enemy).length);
 if(unit)cases.push({unit,url,table:'.enemy-skill-effect-table'});
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const locale of ['zh-Hant','en','jp','th'])for(const width of [1200,375]){
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
   const file=path.join(root,name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
  for(const {unit,url,table} of cases){
   const code=unit.rangerCode||unit.enemyCode,where=[locale,width,code].join(' ');
   await page.goto(base+url,{waitUntil:'domcontentloaded'});
   if(unit.enemyCode){
    // The list is paged, so turn pages until the enemy appears.
    const card=page.locator('.enemy-card[data-enemy-id="'+code+'"]');
    await page.locator('.enemy-card').first().waitFor();
    while(!await card.count())await page.locator('#paginationNext').click();
    await card.click();
   }
   await page.locator(table).first().waitFor();
   const cells=await page.locator(table).evaluateAll(list=>list.flatMap(t=>[...t.querySelectorAll('tbody tr')].map(row=>row.children[1].textContent.trim())));
   const effects=(unit.skillSet||unit.skills).flatMap(skill=>skill.effects);
   assert.equal(cells.length,effects.length,where+': one row per effect');
   effects.forEach((effect,i)=>{if(reflect(effect))assert.equal(cells[i],share(effect),where);});
   if(process.env.SCREENSHOT_DIR)await page.locator(table).filter({hasText:share(reflected(unit)[0])}).first().screenshot({path:path.join(process.env.SCREENSHOT_DIR,where.replaceAll(' ','-')+'.png')});
  }
  assert.deepEqual(errors,[],locale+' '+width);
  await context.close();
 }
 await browser.close();
 console.log('Reflect coefficient passed');
})().catch(error=>{console.error(error);process.exit(1);});
