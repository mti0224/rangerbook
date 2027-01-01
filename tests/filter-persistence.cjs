/* Filters survive a reload of the same page, but never leak into a normal visit. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://filter-state.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const metadata={generatedAtUtc:'2026-10-12T14:04:22Z',league:'LEGEND',rankingCount:2,sampleCount:2,guildCount:2};
const usage=[['u1535e-brown','力量型','光'],['u1550e-moon','敏捷型','暗']].map(([id,type,element],i)=>({rank:i+1,rangerId:id,unitCode:id,name:id,star:'9星',type,element,playerCount:2,appearanceCount:2,guildCount:2,usageRate:50}));
const scope={sampleCount:2,rangers:Object.fromEntries(['u1535e-brown','u1550e-moon','u1549e','u1548e'].map((id,i)=>[id,{appearanceCount:9-i}]))};
const guilds=['LEGEND','MASTER'].flatMap(tier=>['A','B'].map((name,i)=>({rank:i+1+(tier==='MASTER'?50:0),uid:tier+name,guildName:tier+' '+name,score:9,tier})));
const fixtures={
 'usage.json':{metadata,rangers:usage,scopes:Object.fromEntries(['10','30','50','100'].map(n=>[n,{rangers:usage,sampleCount:2,rankingCount:Number(n)}]))},
 'leaderboard.json':{metadata,players:[{rank:1,detailKey:'a',displayName:'Alpha',score:100},{rank:2,detailKey:'b',displayName:'Beta',score:90}]},
 'player_teams.json':{metadata,players:[]},
 'guildwar_ranking.json':{metadata,guilds},
 'guildwar_usage_index_LEGEND.json':{metadata,rangers:usage},
 'guildwar_usage_index_MASTER.json':{metadata,rangers:usage},
 'index.json':{files:['2026-12.json'],latestDate:'2026-12-21'},
 '2026-12.json':{snapshots:[{date:'2026-12-20',scopes:{all:scope,100:scope}},{date:'2026-12-21',scopes:{all:scope,100:scope}}]}
};
// [page, ready selector, search text, result selector]. Selects take their last option.
const ENEMY=['#typeFilter option:nth-child(2)','','#enemyList'];
const PAGES=[
 ['ability/','#timingFilter option:nth-child(2)','攻擊','#abilityList'],
 ['gear/','#gearStarFilter input','a','#gearList'],
 ['ranger/ranger/','#skillEffectFilter option:nth-child(2)','a','#rangerList'],
 ['ranger/ranking/','#rankingList > *','','#rankingList'],
 ['ranger/stats/','#statsTrendMetricSelect option:nth-child(2)','','#statsSections'],
 ['labyrinth/artifact/','#artifactCategoryFilter option:nth-child(2)','','#artifactList'],
 ['pvp/leaderboard/','#pvpLeaderboardBody tr','Beta','#pvpLeaderboardBody'],
 ['pvp/usage/','#pvpUsageElement option:nth-child(2)','moon','#pvpUsageBody'],
 ['pvp/usage-history/','.pvp-history-chip','','#pvpHistorySelected'],
 ['guildwar/ranking/','#guildRankingBody tr','MASTER B','#guildRankingBody'],
 ['guildwar/usage/','#guildUsageElement option:nth-child(2)','moon','#guildUsageBody'],
 ...['adventEnemy/','endless/enemy/','eventStageEnemy/','hsEnemy/','infEnemy/','labyrinth/enemy/','mainstage/hard/enemy/','mainstage/extreme/enemy/'].map(name=>[name,...ENEMY])
];
// The transient "add a character" pickers on the history page are not filters.
const controls=page=>page.evaluate(()=>[...document.querySelectorAll('main input,main select')]
 .filter(el=>!el.id.startsWith('bottom') && !['pvpHistorySearch','pvpHistoryRanger'].includes(el.id))
 .map(el=>(el.id||el.closest('[id]').id+'='+el.value)+':'+(/checkbox|radio/.test(el.type)?el.checked:el.value))
 .concat([...document.querySelectorAll('main .gear-mode-switch .active,main .ranking-metric-button.active,main .stats-type-button.active')].map(el=>'tab:'+Object.values(el.dataset)[0]))
 .concat([...document.querySelectorAll('main .advanced-toggle-btn')].map(el=>'open:'+el.getAttribute('aria-expanded'))));
const result=(page,selector)=>page.locator(selector).evaluate(el=>el.textContent.replace(/\s+/g,' ').trim().slice(0,4000));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 async function open(locale,viewport) {
  const context=await browser.newContext({serviceWorkers:'block',viewport});
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.host==='rangerbook-auth.warmycat.com' && !url.pathname.startsWith('/guildwar-data/'))return route.fulfill({contentType:'application/json',body:JSON.stringify({logged_in:true,role:'admin',account:'qa-admin'})});
   if(url.host==='pvp-data.warmycat.com' || url.pathname.startsWith('/guildwar-data/')) {
    const body=fixtures[url.pathname.split('/').pop()];
    return route.fulfill({status:body?200:404,contentType:'application/json',body:JSON.stringify(body||{})});
   }
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(!name||name.endsWith('/'))name+='index.html';
   const file=path.join(root,name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
  return {context,page,errors};
 }
 async function check([name,ready,query,list],locale,viewport) {
  const {context,page,errors}=await open(locale,viewport);
  const loaded=async()=>{await page.locator(ready).first().waitFor({state:'attached'});await page.waitForTimeout(300);};
  await page.goto(base+'/'+name,{waitUntil:'domcontentloaded'});await loaded();
  const initial=await controls(page),initialResult=await result(page,list);
  // Use the page as a visitor would: tabs, panel, every select, choices, then search.
  for(const selector of ['.gear-mode-switch button','.ranking-metric-button','.stats-type-button']) {
   const last=page.locator('main '+selector).last();if(await last.count())await last.evaluate(el=>el.click());
  }
  const toggle=page.locator('main .advanced-toggle-btn');if(await toggle.count())await toggle.click();
  await page.evaluate(()=>{
   for(const el of document.querySelectorAll('main select')) {
    if(el.id.startsWith('bottom') || ['pvpLeagueSelect','pvpHistoryRanger'].includes(el.id) || el.options.length<2)continue;
    el.value=el.options[el.options.length-1].value;el.dispatchEvent(new Event('change',{bubbles:true}));
   }
   for(const group of document.querySelectorAll('#gearStarFilter,#gearSeasonFilter,#gearBasicEffectFilter,#gearBasicDisplayLevel,#starFilter,#elementFilter:is(fieldset)'))group.querySelector('label:last-of-type input').click();
  });
  if(name==='pvp/usage-history/') {
   await page.locator('.pvp-history-chip button').first().click();
   await page.locator('#pvpHistoryAdd').click();
  }
  await page.waitForTimeout(300);
  if(query)await page.locator('main input[type=search]').first().fill(query);
  await page.waitForTimeout(100);
  const before=await controls(page),beforeResult=await result(page,list);
  assert.notDeepEqual([before,beforeResult],[initial,initialResult],name+' changes in this test');
  for(const round of [1,2]) {
   await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.evaluate(()=>location.reload())]);
   // Leaving again before the data arrives must not lose anything.
   if(round===2)await page.reload({waitUntil:'commit'});
   await loaded();
   assert.deepEqual(await controls(page),before,`${name} ${locale}: controls after reload ${round}`);
   assert.equal(await result(page,list),beforeResult,`${name} ${locale}: results after reload ${round}`);
  }
  // A fresh visit in the same tab starts from the defaults.
  await page.goto(base+'/about/',{waitUntil:'domcontentloaded'});
  await page.goto(base+'/'+name,{waitUntil:'domcontentloaded'});await loaded();
  assert.deepEqual(await controls(page),initial,name+': normal visits keep default filters');
  assert.deepEqual(errors,[],name);await context.close();
 }
 try {
  const jobs=[...PAGES.map(page=>[page,'zh-Hant',{width:1200,height:900}]),
   ...PAGES.slice(0,3).flatMap(page=>['en','th','jp'].map(locale=>[page,locale,{width:375,height:812}]))];
  await Promise.all([0,1,2].map(async()=>{for(let job;(job=jobs.shift());)await check(...job);}));

  // Saved data naming a removed filter or a vanished choice must not hide results.
  const {context,page,errors}=await open('zh-Hant',{width:1200,height:900});
  const ready=page.locator('#timingFilter option:nth-child(2)');
  await page.goto(base+'/ability/');await ready.waitFor({state:'attached'});
  assert.equal(await page.locator('#modeFilter').count(),0,'The mode filter is gone');
  const count=()=>page.locator('#resultCount').innerText(),all=await count();
  const reloadWith=async saved=>{
   await page.evaluate(saved=>addEventListener('pagehide',()=>sessionStorage.setItem('rangerbook-filter-state',saved)),saved);
   await page.reload();await ready.waitFor({state:'attached'});await page.waitForTimeout(200);
  };
  await reloadWith(JSON.stringify({url:'/ability/',values:{modeFilter:'PVP',timingFilter:'已移除的選項'}}));
  assert.equal(await count(),all);assert.equal(await page.locator('#timingFilter').inputValue(),'');
  for(const broken of ['not json','null','{"url":"/ability/"}']) {await reloadWith(broken);assert.equal(await count(),all,'Ignores '+broken);}
  // A search without matches is still a filter worth keeping.
  await page.locator('#searchInput').fill('zzz-no-match');await page.reload();await ready.waitFor({state:'attached'});
  assert.equal(await page.locator('#searchInput').inputValue(),'zzz-no-match');assert.equal(await count(),'0');
  await page.locator('#resetBtn').click();assert.equal(await count(),all);
  assert.deepEqual(errors,[]);await context.close();
  console.log(`FILTER_PERSISTENCE_OK ${PAGES.length} pages, four languages, removed filters ignored`);
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
