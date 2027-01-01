/* Compact phone banner and the pages whose values used to be cut off, in every language. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://page-mobile.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const locales=['zh-Hant','en','th','jp'];
// Synthetic public statistics; the Rangers come from the real catalog.
const rangers=JSON.parse(fs.readFileSync(path.join(root,'res/v2/fast/ranger-list.json'))).rangers.slice(0,8);
const metadata={generatedAtUtc:'2026-12-25T10:58:28Z',league:'LEGEND',rankingCount:200,sampleCount:2304,guildCount:50};
const usage=rangers.map((ranger,index)=>({rank:index+1,rangerId:ranger.rangerCode,unitCode:ranger.rangerCode,name:ranger.rangerCode,usageRate:88.06-index,playerCount:2029-index,appearanceCount:2219-index,guildCount:50}));
const statistics={
 'usage.json':{metadata,rangers:usage},
 'guildwar_usage_index_LEGEND.json':{metadata,rangers:usage},
 'leaderboard.json':{metadata,players:[{rank:1,detailKey:'qa',displayName:'QA Player',score:12345,level:300}]},
 'player_teams.json':{metadata,players:[{rank:1,detailKey:'qa',teams:{pvpteam:rangers.slice(0,7).map(ranger=>({unitCode:ranger.rangerCode,level:240}))}}]},
 'guildwar_ranking.json':{metadata,guilds:[{rank:1,uid:'qa',guildName:'QA Guild',score:1234567,curMemberCount:50,maxMemberCount:50,tier:'LEGEND'}]}
};
// Path, and the element that appears once the data has been drawn.
const pages=[
 ['/','.home-tool-card'],['/settings/','.rb-settings-header'],['/ability/','.ability-card'],['/gear/','.gear-card'],['/ranger/ranger/','.ranger-card'],
 ['/labyrinth/stage/','.labyrinth-stage-card'],['/ranger/ranking/','.ranking-card'],['/ranger/stats/','.stats-table td'],
 ['/mainstage/hard/stage/hs100/','#hsStageDetail .endless-detail-btn'],
 ['/mainstage/extreme/stage/es1/','#hsStageDetail .endless-detail-btn'],
 ['/endless/stage/end100/','#endlessStageDetail .endless-detail-btn'],
 ['/mainstage/hard/enemy/','.enemy-card'],['/labyrinth/artifact/','.ability-card'],['/endless/stage/','.endless-stage-card'],
 ['/update/','.update-log-card'],['/personal-pvp-history/','#pvpRecordTable td'],
 ['/pvp/usage/','#pvpUsageBody .pvp-ranger-trigger'],['/pvp/leaderboard/','.pvp-player-row'],
 ['/guildwar/usage/','#guildUsageBody .pvp-ranger-trigger'],['/guildwar/ranking/','.guildwar-rank-row']
];
const popups=[['/ability/','.ability-card'],['/mainstage/hard/enemy/','.enemy-card'],['/ranger/ranger/','.ranger-card'],['/gear/','.gear-card']];
const measure=()=>{
 const shown=node=>node.offsetWidth && node.offsetHeight;
 const banner=[...document.querySelectorAll('main :is(.page-title,.hero,.endless-stage-head,.rb-settings-header)')].filter(shown);
 // Words and numbers in table cells must not be broken across two lines.
 const split=[];
 for(const cell of document.querySelectorAll('.stats-table :is(th,td),.endless-stage-table :is(th,td),.pvp-usage-stable-table :is(th,td:nth-child(n+3)),#pvpRecordTable :is(th,td),.endless-stage-card,.labyrinth-stage-card')) {
  if(!shown(cell))continue;
  const walk=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
  for(let node;(node=walk.nextNode());)for(const word of node.data.matchAll(/[A-Za-z0-9,.%]+/g)) {
   const range=document.createRange();range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
   if(new Set([...range.getClientRects()].map(box=>Math.round(box.top))).size>1)split.push(word[0]);
  }
 }
 return {split:[...new Set(split)],banners:banner.length,height:banner[0]?.offsetHeight,edge:banner[0] && getComputedStyle(banner[0]).borderLeftWidth,
  page:document.documentElement.scrollWidth-innerWidth,
  enemy:document.querySelector('.enemy-card')?.offsetHeight,
  stages:(cards=>cards.filter(card=>card.offsetTop===cards[0].offsetTop).length)([...document.querySelectorAll('.endless-stage-card')]),
  card:(card=>card && {top:card.getBoundingClientRect().top+scrollY,height:card.offsetHeight})(document.querySelector('main .ranger-list .ranger-card')),
  bars:[...document.querySelectorAll('main .pagination-bar')].filter(shown).map(node=>node.offsetHeight),
  cut:[...document.querySelectorAll('.stats-table-wrap,.pvp-usage-stable-table td:nth-child(n+3),.home-popular-link,.home-tool-content,.enemy-card,.endless-stage-card,.labyrinth-stage-card,.ranger-ranking-table-scroll,.endless-table-wrap,.stats-table :is(th,td),.endless-stage-table :is(th,td),.ranking-card,.modal-frame-body .table-scroll')]
   .filter(node=>shown(node) && node.scrollWidth>node.clientWidth+1).map(node=>node.className+' '+node.textContent.trim().slice(0,40)).slice(0,5)};
};
async function open(browser,locale,width,name) {
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height:844}});
 await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
 await context.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.hostname==='pvp-data.warmycat.com' || url.pathname.startsWith('/guildwar-data/'))return route.fulfill({json:statistics[url.pathname.split('/').pop()]||{}});
  if(url.pathname==='/member/game-pvp-history')return route.fulfill({json:{bound:true,imported:true,items:[{week:'2026-12-19',league:'MASTER_1',playerName:'QA Player'}]}});
  if(url.hostname==='rangerbook-auth.warmycat.com' && name==='/personal-pvp-history/')return route.fulfill({json:{logged_in:true,role:'user',account:'qa'}});
  if(url.hostname==='rangerbook-auth.warmycat.com')return route.fulfill({json:name==='/guildwar/usage/'?{logged_in:true,role:'admin',account:'qa'}:{logged_in:false}});
  if(url.origin!==base)return request.resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
  let file=decodeURIComponent(url.pathname).slice(1);if(!file || file.endsWith('/'))file+='index.html';
  file=path.join(root,file);
  if(!fs.existsSync(file)) {
   // Stage detail addresses are served by 404.html, as on GitHub Pages.
   if(request.resourceType()!=='document')return route.fulfill({status:404,body:''});
   return route.fulfill({status:404,contentType:'text/html',body:fs.readFileSync(path.join(root,'404.html'))});
  }
  return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
 });
 const page=await context.newPage();page.setDefaultTimeout(30000);
 await page.goto(base+name,{waitUntil:'domcontentloaded'});
 return {context,page};
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const jobs=locales.flatMap(locale=>[360,390,1200].flatMap(width=>pages.map(([name,ready])=>({locale,width,name,ready}))))
  .concat(locales.map(locale=>({locale,width:320,name:'/pvp/usage/',ready:'#pvpUsageBody .pvp-ranger-trigger'})))
  .concat(locales.flatMap(locale=>popups.map(([name,ready])=>({locale,width:360,name,ready,popup:true}))));
 const failed=[];
 try {
  await Promise.all([0,1,2,3].map(async()=>{
   for(let job;(job=jobs.shift());) {
    const {locale,width,name,ready,popup}=job,where=[locale,width,name,popup?'popup':''].join(' ');
    const {context,page}=await open(browser,locale,width,name);
    await page.locator(ready).first().waitFor();
    await page.waitForFunction(()=>window.RangerbookI18n?.ready);
    await page.evaluate(()=>window.RangerbookI18n.ready);
    if(popup) {
     await page.locator(ready).first().click();
     await page.locator('.modal-frame-body :is(h2,h3):visible').first().waitFor();
    }
    await page.waitForTimeout(350);
    const found=await page.evaluate(measure);
    try {
    if(width>620) assert.ok(found.height>130 || name.includes('stage/') || name==='/settings/',where+': desktop banner keeps its size');
    else {
     assert.equal(found.banners,1,where+': one banner');
     assert.equal(found.edge,'3px',where+': banner edge');
     assert.ok(found.height>=40 && found.height<=165,where+': banner height '+found.height);
     assert.ok(found.page<=0,where+': page scrolls sideways');
     assert.deepEqual(found.split,[],where+': split words '+found.split);
     assert.deepEqual(found.cut,[],where+': values are cut off');
     for(const height of found.bars)assert.ok(height<=115,where+': page bar takes two rows, height '+height);
     // Stage pickers show four stages in a row; enemies fit two lines each.
     if(name==='/endless/stage/')assert.equal(found.stages,4,where+': stages per row');
     if(name==='/mainstage/hard/enemy/' && !popup)assert.ok(found.enemy<=80,where+': enemy card height '+found.enemy);
     // The list pages reach their cards within the first half of the screen.
     if(['/gear/','/ranger/ranger/'].includes(name) && !popup)
      assert.ok(found.card.top<=430 && found.card.height<=100,where+': compact list '+JSON.stringify(found.card));
    }
    } catch(error) {failed.push(error.message+' '+JSON.stringify(found.cut));}
    await context.close();
   }
  }));
  assert.deepEqual(failed,[]);
  console.log('PAGE_MOBILE_OK',pages.length,'pages and',popups.length,'popups, four languages');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
