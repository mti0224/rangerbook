/* The coefficient column shows how many enemies a charm affects, for Rangers and enemies, checked against the published V2 data in every language. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://charm-count.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'res/v2',name+'.json'),'utf8'));
const count={'zh-Hant':n=>n+'隻',en:n=>n+' units',jp:n=>n+'体',th:n=>n+' ตัว'};
const charm=effect=>effect.effectCode==='SKILLEFF_TEMPT';
const charmed=unit=>(unit.skillSet||unit.skills||[]).flatMap(skill=>skill.effects).filter(charm);
const lists={rangers:read('rangers').rangers};
for(const kind of ['hard','extreme','labyrinth'])lists[kind]=read('enemies/'+kind).enemies;
for(const [name,units] of Object.entries(lists))for(const unit of units)for(const effect of charmed(unit))
 assert.ok(effect.targetLimit?.kind==='limited' && effect.targetLimit.maxTargets>0,name+' '+(unit.rangerCode||unit.enemyCode)+': charm has a target count');
const pick=(units,n)=>units.find(unit=>charmed(unit).some(effect=>effect.targetLimit.maxTargets===n));
const cases=[1,2].map(n=>pick(lists.rangers,n)).map(unit=>({unit,url:'/ranger/ranger/?detail='+encodeURIComponent(unit.rangerCode),table:'.skill-effect-table'}));
for(const [kind,url] of [['hard','/mainstage/hard/enemy/'],['extreme','/mainstage/extreme/enemy/'],['labyrinth','/labyrinth/enemy/']]){
 const unit=lists[kind].find(enemy=>charmed(enemy).length);
 if(unit)cases.push({unit,url,table:'.enemy-skill-effect-table'});
}
assert.ok(cases.length>=3,'The published data must cover Rangers and enemies that charm');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [locale,label] of Object.entries(count))for(const width of [1200,375]){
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
   effects.forEach((effect,i)=>{if(charm(effect))assert.equal(cells[i],label(effect.targetLimit.maxTargets),where);});
   if(process.env.SCREENSHOT_DIR)await page.locator(table).filter({hasText:label(charmed(unit)[0].targetLimit.maxTargets)}).first().screenshot({path:path.join(process.env.SCREENSHOT_DIR,where.replaceAll(' ','-')+'.png')});
  }
  assert.deepEqual(errors,[],locale+' '+width);
  await context.close();
 }
 await browser.close();
 console.log('Charm target count passed');
})().catch(error=>{console.error(error);process.exit(1);});
