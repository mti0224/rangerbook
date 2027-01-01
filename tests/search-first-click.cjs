/* The first click after typing in a search field must open the result, not only leave the field. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://search-click.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const metadata={generatedAtUtc:'2026-10-12T14:04:22Z',league:'LEGEND',rankingCount:2,sampleCount:2,guildCount:2};
const usage=[['u1535e-brown','力量型','光'],['u1550e-moon','敏捷型','暗']].map(([id,type,element],i)=>({rank:i+1,rangerId:id,unitCode:id,name:id,star:'9星',type,element,playerCount:2,appearanceCount:2,guildCount:2,usageRate:50}));
const fixtures={
 'usage.json':{metadata,rangers:usage,scopes:Object.fromEntries(['10','30','50','100'].map(n=>[n,{rangers:usage,sampleCount:2,rankingCount:Number(n)}]))},
 'guildwar_usage_index_LEGEND.json':{metadata,rangers:usage},
 'guildwar_usage_index_MASTER.json':{metadata,rangers:usage}
};
// [page, search field, search text, result, opened window]
const PAGES=[
 ['ranger/ranger/','#rangerSearchInput','a','#rangerList .ranger-card','#rangerModal'],
 ['ability/','#searchInput','攻擊','#abilityList > *','#abilityModal'],
 ['gear/','#gearSearchInput','a','#gearList > *','#gearModal'],
 ['hsEnemy/','#enemySearchInput','u','#enemyList > *','#enemyModal'],
 ['labyrinth/artifact/','#artifactSearchInput','攻擊','#artifactList > *','#artifactModal'],
 ['pvp/usage/','#pvpUsageSearch','moon','#pvpUsageBody [data-ranger-id]','#pvpUsageModal'],
 ['guildwar/usage/','#guildUsageSearch','moon','#guildUsageBody [data-ranger-id]','.pvp-usage-modal']
];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 async function check([name,search,query,item,modal]) {
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1200,height:1000}});
  await context.addInitScript(()=>localStorage.setItem('rangerbook-language','zh-Hant'));
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.host==='rangerbook-auth.warmycat.com' && !url.pathname.startsWith('/guildwar-data/'))return route.fulfill({contentType:'application/json',body:JSON.stringify({logged_in:true,role:'admin',account:'qa-admin'})});
   if(url.host==='pvp-data.warmycat.com' || url.pathname.startsWith('/guildwar-data/')) {
    const body=fixtures[url.pathname.split('/').pop()];
    return route.fulfill({status:body?200:404,contentType:'application/json',body:JSON.stringify(body||{})});
   }
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let file=decodeURIComponent(url.pathname).slice(1);if(!file||file.endsWith('/'))file+='index.html';
   file=path.join(root,file);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage();page.setDefaultTimeout(30000);
  await page.goto(base+'/'+name,{waitUntil:'domcontentloaded'});
  const first=page.locator(item).first();await first.waitFor();await page.waitForTimeout(300);
  assert.equal(await page.locator(modal).first().isVisible(),false,name+': starts closed');
  const all=await page.locator(item).count();
  await page.locator(search).click();await page.keyboard.type(query,{delay:30});await page.waitForTimeout(200);
  if(query==='moon')assert.ok(await page.locator(item).count()<all,name+': typing still filters');
  await first.scrollIntoViewIfNeeded();const box=await first.boundingBox();
  // A real press: the search field loses focus between button down and button up.
  await page.mouse.move(box.x+box.width/2,box.y+Math.min(box.height/2,40));
  await page.mouse.down();await page.waitForTimeout(60);await page.mouse.up();
  await page.locator(modal).first().waitFor({state:'visible',timeout:5000}).catch(()=>assert.fail(name+': the first click after typing opens the window'));
  await context.close();
 }
 try {
  const jobs=[...PAGES],failed=[];
  await Promise.all([0,1,2].map(async()=>{for(let job;(job=jobs.shift());)await check(job).catch(error=>failed.push(error.message));}));
  assert.deepEqual(failed,[]);
  console.log(`SEARCH_FIRST_CLICK_OK ${PAGES.length} pages`);
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
