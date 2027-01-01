/* Browser acceptance: A–F, all seven teams, four locales, themes, mobile and races. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {fixture}=require('./team-analysis-fixture.cjs');
const root=path.join(__dirname,'..'),base='https://analysis-test.invalid';
const {units,catalogs}=fixture();
const expected={WEAPON:{FIRE:[1,2],WATER:[2,2],TREE:[1,1],LIGHT:[1,1],DARK:[0,0],INT:[1,2],AGI:[2,2],STR:[2,2]},ARMOR:{FIRE:[2,2],WATER:[2,2],TREE:[1,1],LIGHT:[1,1],DARK:[0,0],INT:[2,2],AGI:[2,2],STR:[2,2]},ACC:{FIRE:[1,2],WATER:[2,2],TREE:[1,1],LIGHT:[1,1],DARK:[0,0],INT:[2,2],AGI:[2,2],STR:[1,2]},surehit:{INT:[2,2],AGI:[2,2],STR:[1,2]},element:{FIRE:[1,1],WATER:[1,1],TREE:[0,1],LIGHT:[0,1],DARK:[0,0]}};
fs.mkdirSync(path.join(root,'artifacts/filter-icons'),{recursive:true});
const teamKeys=['pvpteam','team1','team2','team3','team4','team5','guildwar'];
const teams=Object.fromEntries(teamKeys.map(k=>[k,units]));teams.team5=[];
// Six ten-Ranger legend teams built from A–F plus repeated members.
const legendPlayers=[12,40,70,120,150,180].map(rank=>({rank,detailKey:'legend-'+rank,teams:{pvpteam:[...units,...units.slice(0,4)].map(u=>({...u,talentGrade:0}))}}));
// Enough teams for a median of every legend rank range.
const fullLegend=[1,51,101].flatMap(first=>[...Array(12)].map((_,i)=>({...legendPlayers[0],rank:first+i,detailKey:`legend-full-${first+i}`})));
// Ten-Ranger teams whose lower leagues share fewer Rangers with the legend teams.
const ten=legendPlayers[0].teams.pvpteam;
const leagueOrder=['GOLD_3','GOLD_2','GOLD_1','DIAMOND_3','DIAMOND_2','DIAMOND_1','MASTER_3','MASTER_2','MASTER_1'];
const leaguePlayers=url=>{const step=leagueOrder.findIndex(l=>url.includes(l));return [...Array(12)].map((_,i)=>({rank:i+1,teams:{pvpteam:ten.map((u,j)=>j<step+1?u:{unitCode:'none',level:1,talentGrade:0,equipMap:{}})}}));};
// A legend player whose team compares with a gold one.
const weak=leaguePlayers('GOLD_3')[0].teams.pvpteam;
// Use official translated Ranger names for realistic wrapping in the synthetic data.
const realRangers=JSON.parse(fs.readFileSync(path.join(root,'res/v2/rangers.json'))).rangers;
catalogs.rangers.forEach((r,i)=>r.nameKey=realRangers.filter(x=>x.starGrade===9)[i].nameKey);
catalogs.abilities=JSON.parse(fs.readFileSync(path.join(root,'res/v2/abilities.json'))).abilities;
for(const g of catalogs.equipment) {
 g.skillPlus=[];g.specPlus=null;g.nameKey='EQUIP:eq_2202_wpn_07_nm';
 for(const o of [g.highLevelOptions.defaultOption,...g.highLevelOptions.switchOptions]) {o.range={min:10,max:10,unit:'PERCENT'};o.upgradeStep=0;}
}
const localeRows=JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json')));
const ratingTexts=(id,locale)=>localeRows.filter(r=>r.key.startsWith(`UI:analysis.similarity.rating.${id}.`)).map(r=>r[locale==='zh-Hant'?'zh_TW':locale]);
(async()=>{
 for(const locale of (process.env.QA_LOCALE ? [process.env.QA_LOCALE] : ['zh-Hant','en','th','jp'])) {
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROME||undefined,args:process.env.QA_CHROME?['--no-sandbox','--single-process','--no-zygote','--disable-gpu','--disable-software-rasterizer']:[]});
 try {
  const context=await browser.newContext(process.env.QA_TOUCH
    ? {viewport:{width:390,height:844},isMobile:true,hasTouch:true}
    : {viewport:{width:1280,height:1000}});
  await context.addInitScript(l=>{localStorage.setItem('rangerbook-language',l);localStorage.setItem('rangerbook-theme','light');},locale);
  await context.route('**/res.warmycat.com/**',r=>r.fulfill({status:200,contentType:'image/png',body:fs.readFileSync(path.join(root,'assets/main_icon/icon.png'))}));
  const errors=[];let playerCalls=0,legends=legendPlayers,legendCalls=0,leagueCalls=0,legendFails=false,role='super_admin';
  await context.route('**/pvp-data.warmycat.com/player_teams_*',r=>{leagueCalls++;const master1=r.request().url().includes('MASTER_1');return legendFails?r.abort():r.fulfill({headers:{'access-control-allow-origin':'*'},json:{metadata:{generatedAtUtc:'2026-12-22T08:00:00Z'},players:master1?[]:leaguePlayers(r.request().url())}});});
  // There is no settlement until the test adds one.
  let weeks=[],settlementCalls=0;
  await context.route('**/pvp-data.warmycat.com/settlement/*',r=>{
   const index=r.request().url().endsWith('index.json');if(!index) settlementCalls++;
   const league=players=>({generatedAtUtc:'2026-12-26T14:40:00Z',players});
   return r.fulfill({headers:{'access-control-allow-origin':'*'},json:index?{weeks}:{settledAtUtc:'2026-12-26T15:00:00Z',leagues:{LEGEND:league(legends),
    ...Object.fromEntries(leagueOrder.map(code=>[code,league(leaguePlayers(code))]))}}});
  });
  await context.route('**/pvp-data.warmycat.com/player_teams.json',r=>{legendCalls++;return legendFails?r.abort():r.fulfill({headers:{'access-control-allow-origin':'*'},json:{metadata:{},players:legends}});});
  let topCalls=0,topFails=false;
  await context.route('**/pvp-data.warmycat.com/legend_top50.json',r=>{topCalls++;return topFails?r.abort():r.fulfill({headers:{'access-control-allow-origin':'*'},json:{metadata:{},teams:[ten,ten]}});});
  await context.route(base+'/**',r=>{
   let filename=decodeURIComponent(new URL(r.request().url()).pathname);if(filename.endsWith('/'))filename+='index.html';
   if(filename==='/pwa-data.json') {
    // The PWA integrity guard also applies to synthetic UI fixtures. Publish
    // hashes for the exact fixture responses rather than disabling the guard.
    const metadata=JSON.parse(fs.readFileSync(path.join(root,'pwa-data.json')));
    for(const [name,field] of [['rangers','rangers'],['equipment','equipment'],['abilities','abilities'],['equipment-effects','effects']]) {
     const bytes=Buffer.from(JSON.stringify({schemaVersion:2,[field]:catalogs[field]}));
     metadata.files[`res/v2/${name}.json`]={hash:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),size:bytes.length};
    }
    return r.fulfill({json:metadata});
   }
   for(const [name,field] of [['rangers','rangers'],['equipment','equipment'],['abilities','abilities'],['equipment-effects','effects']]) {
    if(filename===`/res/v2/${name}.json`) return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({schemaVersion:2,[field]:catalogs[field]})});
   }
   const file=path.join(root,filename),types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
   return r.fulfill({status:fs.existsSync(file)?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:fs.existsSync(file)?fs.readFileSync(file):''});
  });
  await context.route('**/www.googletagmanager.com/**',r=>r.abort());
  await context.route('**/rangers.lerico.net/**',r=>r.fulfill({status:200,contentType:'image/png',body:fs.readFileSync(path.join(root,'assets/main_icon/icon.png'))}));
  await context.route('**/rangerbook-auth.warmycat.com/**',async r=>{
   const pathname=new URL(r.request().url()).pathname;
   if(pathname.includes('player-search')) return r.fulfill({json:{items:[{uid:'qa',name:'QA'},{uid:'qb',name:'QB'},{uid:'qc',name:'QC'},{uid:'qd',name:'QD'}],count:4}});
   if(pathname.includes('player-team-query')) {
    const uid=JSON.parse(r.request().postData()).uid;playerCalls++;
    if(uid==='qa'&&playerCalls>1) await new Promise(resolve=>setTimeout(resolve,800));
    return r.fulfill({json:{pvpLeaguePhase:uid==='qb'?null:uid==='qd'?'LEGEND':'GOLD_2',teams:uid==='qd'?{pvpteam:weak}:uid==='qb'?{pvpteam:[units[0]]}:uid==='qc'?{pvpteam:ten,team1:ten,team2:ten}:teams}});
   }
   if(pathname.endsWith('/member/personal-teams')) return r.fulfill({json:{bound:true,teams:{...teams,team1:{A:units.slice(0,3),B:units.slice(3)}}}});
   return r.fulfill({json:{logged_in:true,role,account:'qa-admin'}});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error' && m.text().includes('V2 view failed')) errors.push(m.text());});page.setDefaultTimeout(15000);
  await page.goto(base+'/pvp/search/',{waitUntil:'domcontentloaded'});
  if(process.env.QA_FONT_DIR) {
   await context.route(base+'/qa-fonts/**',r=>r.fulfill({path:path.join(process.env.QA_FONT_DIR,new URL(r.request().url()).pathname.replace('/qa-fonts/',''))}));
   const css=fs.readFileSync(path.join(process.env.QA_FONT_DIR,'400.css'),'utf8').replaceAll('./files/',base+'/qa-fonts/files/');
   await page.addStyleTag({content:css+"body,button,svg text {font-family:'Noto Sans TC',sans-serif !important;}"});
  }
  await page.locator('#pvpPlayerSearchInput').fill('QA');await page.locator('.pvp-search-suggestion').first().click();
  await page.locator('.ta-bar').first().waitFor();
  // The list stays closed when the field regains focus or the keyboard repeats the chosen word.
  await page.locator('#pvpPlayerSearchInput').evaluate(e=>{e.blur();e.focus();e.dispatchEvent(new InputEvent('input',{bubbles:true}));});
  await page.waitForTimeout(400);assert.equal(await page.locator('#pvpPlayerSearchSuggestions').isVisible(),false);
  await page.locator('#pvpPlayerSearchInput').evaluate(e=>e.blur());
  if(process.env.QA_TOUCH) {
   assert.ok(await page.evaluate(()=>matchMedia('(hover: none) and (pointer: coarse)').matches));
   for(const theme of ['light','dark']) for(const width of [390,320]) {
    await page.evaluate(v=>document.documentElement.dataset.theme=v,theme);
    await page.setViewportSize({width,height:844});
    for(const tab of Object.keys(expected)) {
     await page.locator(`[data-analysis-tab="${tab}"]`).tap();
     await page.locator('.ta-bar').first().tap();
     const contrast=await page.evaluate(()=>{
      const luminance=color=>{
       const rgb=color.match(/[\d.]+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
       return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
      };
      const ratio=(a,b)=>{a=luminance(a);b=luminance(b);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
      const row=document.querySelector('.ta-bar[aria-pressed=true]'),tab=document.querySelector('[data-analysis-tab][aria-selected=true]');
      const background=getComputedStyle(row).backgroundColor;
      return {
       label:ratio(getComputedStyle(row.querySelector('strong')).color,background),
       count:ratio(getComputedStyle(row.querySelector('.ta-bar-heading > span')).color,background),
       tab:ratio(getComputedStyle(tab).color,getComputedStyle(tab).backgroundColor),
       bar:ratio(getComputedStyle(row.querySelector('.ta-bar-track > span')).backgroundColor,background)
      };
     });
     for(const part of ['label','count','tab']) assert.ok(contrast[part]>=4.5,`${locale} ${theme} ${width} ${tab} ${part}: ${contrast[part]}`);
     assert.ok(contrast.bar>=3,`${locale} ${theme} ${width} ${tab} bar: ${contrast.bar}`);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    if(width===390) await page.locator('#pvpPlayerTeamAnalysis').screenshot({path:path.join(root,`artifacts/filter-icons/team-analysis-touch-${theme}.png`)});
   }
   assert.equal(errors.length,0,errors.join('\n'));
   await context.close();console.log('TEAM_ANALYSIS_TOUCH_CONTRAST_OK',locale);continue;
  }
  assert.equal(await page.locator('.ta-panel').count(),4,'four cards share the same renderer');
  assert.equal(await page.locator('.ta-distribution-item').count(),9,'nine team distributions');
  assert.ok(await page.locator('.ta-dist-row').count()>6,'each distribution category gets its own horizontal bar');
  assert.equal(await page.locator('.ta-dist-track').count(),await page.locator('.ta-dist-row').count(),
    'every distribution category must have exactly one track');
  assert.equal(await page.locator('.ta-dist-segment').count(),0,'no single multi-segment stacked distribution bars');
  assert.equal((await page.locator('.ta-overview-panel > h3').innerText()).trim(),
    ({'zh-Hant':'隊伍分佈',en:'Team distribution',th:'การกระจายของทีม',jp:'チーム分布'})[locale]);
  // Every group starts folded; opening one leaves the others alone.
  assert.equal(await page.locator('.ta-distribution-item[open]').count(),0);
  assert.ok((await page.locator('.ta-dist-heading').allInnerTexts()).every(text=>!/\d/.test(text)),'the headings show no total');
 assert.equal(await page.locator('.ta-dist-row').first().isVisible(),false);
  // Skill effects: attack and support skills, counted against the whole team, with the effect names of this language.
  const attack=page.locator('[data-distribution="attackSkill"]'),support=page.locator('[data-distribution="supportSkill"]');
  assert.deepEqual(await page.locator('.ta-distribution-item').evaluateAll(a=>a.map(e=>e.dataset.distribution)),['star','role','element','attackSkill','supportSkill','ability','talent','gearStar','condition']);
  await attack.locator('summary').click();await support.locator('summary').click();
  assert.ok(new RegExp(`${units.length} / ${units.length} · 100%`).test(await attack.innerText()),await attack.innerText());
  assert.equal(await support.locator('.ta-dist-row').count(),0);assert.ok((await support.locator('.ta-note').innerText()).trim());
  assert.ok(!/SKILLEFF|analysis\./.test(await page.locator('.ta-overview-panel').innerText()));
  await attack.locator('summary').click();await support.locator('summary').click();
  await page.locator('[data-distribution="star"] > summary').click();
  assert.equal(await page.locator('.ta-distribution-item[open]').count(),1);
  assert.ok((await page.locator('.ta-dist-row').first().innerText()).includes('%'),
    'each category shows its count and percentage');
  // PvP query: the legend comparison replaces the Ranger breakdown.
  await page.locator('.ta-sim-total').waitFor();
  assert.equal(await page.locator('.ta-role-tabs').count(),0);
  assert.equal(await page.locator('.ta-similarity-panel h3').innerText(),
    ({'zh-Hant':'傳奇隊伍相似度',en:'Legend team similarity',th:'ความคล้ายกับทีมระดับตำนาน',jp:'レジェンドチーム類似度'})[locale]);
  assert.equal(await page.locator('[data-similarity-part]').count(),5,'total and four parts');
  assert.equal(await page.locator('[data-similarity-section="nearest"] .ta-member.ta-pass').count(),6);
  assert.equal(await page.locator('[data-similarity-section="nearest"] .ta-member.ta-fail').count(),4);
  assert.ok(!/analysis\.|%N/.test(await page.locator('.ta-similarity-panel').innerText()),'every label is translated');
  assert.equal(legendCalls,1,'one legend snapshot request per visit');
  const rangeSelect=page.locator('[data-similarity-range]'),nearestText=()=>page.locator('[data-similarity-nearest]').innerText();
  assert.equal(await rangeSelect.inputValue(),'0','all Legend players by default');
  assert.equal(await rangeSelect.locator('option').count(),4);
  const totals=await page.locator('.ta-sim-total,.ta-sim-parts').allInnerTexts();
  for(const [value,count] of [['100',3],['50',1]]) {
   await rangeSelect.selectOption(value);
   assert.ok((await nearestText()).includes('12')&&(await nearestText()).includes(String(count)),locale+' range '+value);
  }
  await rangeSelect.selectOption('10');
  assert.equal(await page.locator('[data-similarity-nearest] .ta-member').count(),0,'an empty range shows a message');
  assert.ok(!/analysis\.|%N/.test(await nearestText()));
  assert.deepEqual(await page.locator('.ta-sim-total,.ta-sim-parts').allInnerTexts(),totals,'scores do not depend on the range');
  await rangeSelect.selectOption('0');
  // Six Rangers cannot be compared with the league medians; the medians load on demand.
  const notApplicable=await page.locator('[data-similarity-league="now"]').innerText();
  assert.equal(leagueCalls,0);
  // The league the player is in stands right before the estimate.
  const leagueRows=page.locator('.ta-sim-league');
  assert.deepEqual((await leagueRows.allInnerTexts()).map(x=>x.split('\n')[0].trim()),({'zh-Hant':['當前段位','預估目前段位','預估結算段位','評級'],en:['Current league','Estimated current league','Estimated settlement league','Rating'],
    th:['ลีกปัจจุบัน','ลีกปัจจุบันโดยประมาณ','ลีกโดยประมาณตอนสรุปผล','การประเมิน'],jp:['現在のリーグ','現在の推定リーグ','週間集計時の推定リーグ','評価']})[locale]);
  assert.equal(await page.locator('[data-similarity-current-league]').innerText(),({'zh-Hant':'黃金 II',en:'GOLD Ⅱ',th:'ทองⅡ',jp:'ゴールドⅡ'})[locale]);
  await page.locator('[data-similarity-league-help="now"]').click();
  await page.locator('.ta-help-dialog[open] .ta-sim-leagues').waitFor();
  assert.equal(await page.locator('.ta-sim-leagues tbody tr').count(),12);assert.equal(leagueCalls,9);
  assert.ok((await page.locator('.ta-sim-leagues tbody tr').nth(1).innerText()).includes('—'),'a league with too few teams has no median');
  assert.ok(!/league\.|analysis\.|%N/.test(await page.locator('.ta-help-dialog[open]').innerText()));
  await page.locator('.ta-help-dialog[open] .ta-help-close').click();
  // Every help dialog closes from outside its box, but not from inside it.
  for(const opener of ['[data-similarity-league-help="now"]','[data-similarity-help]','[data-equipment-help]']) {
   await page.locator(opener).click();
   await page.locator('.ta-help-dialog[open] h2').click();
   assert.equal(await page.locator('.ta-help-dialog[open]').count(),1,opener+' stays open when clicked inside');
   await page.mouse.click(4,4);
   assert.equal(await page.locator('.ta-help-dialog[open]').count(),0,opener+' closes when clicked outside');
  }
  await page.locator('[data-similarity-help]').click();
  assert.equal(await page.locator('.ta-help-dialog[open] section').count(),6);
  assert.equal(await page.locator('.ta-help-dialog[open] section p').count(),15);
  assert.ok(!/analysis\.|help\.|%N/.test(await page.locator('.ta-help-dialog[open]').innerText()));
  await page.locator('.ta-help-dialog[open] .ta-help-close').click();
  await page.locator('[data-similarity-section="nearest"] [data-analysis-unit="0"]').click();
  assert.equal(await page.locator('#pvpPlayerSearchTeamGrid .is-selected').getAttribute('data-unit-index'),'0');
  for(const group of ['role','element'])assert.ok(await page.locator(`[data-distribution="${group}"] .ranger-category-icon`).count()>0,group+' distribution uses icons');
  assert.equal(await page.locator('.ta-bars .ranger-category-icon').count(),await page.locator('.ta-bar').count(),'Equipment categories use icons');
  assert.equal(await page.locator('.ta-metric-list dd').nth(4).innerText(),'4%');
  assert.equal(await page.locator('.ta-metric-list dd').nth(5).innerText(),'125%');
  // Ability rows: names on one line, values inside the row and centred, also on a phone.
  for(const width of [390,1280]) {
   await page.setViewportSize({width,height:900});
   for(const row of await page.locator('.ta-metric-list > div').evaluateAll(rows=>rows.map(r=>{const [box,name,value]=[r,r.children[0],r.children[1]].map(e=>e.getBoundingClientRect());
    const range=document.createRange();range.selectNodeContents(r.children[0]);
    return {lines:new Set([...range.getClientRects()].map(x=>Math.round(x.top))).size,inside:value.right<=box.right&&value.left>=name.right&&r.scrollWidth<=r.clientWidth,off:Math.abs((name.top+name.bottom-value.top-value.bottom)/2)};})))
    assert.ok(row.lines===1&&row.inside&&row.off<=1,`${width} ${JSON.stringify(row)}`);
  }
  for(const [tab,counts] of Object.entries(expected)) {
   await page.locator(`[data-analysis-tab="${tab}"]`).click();
   for(const [category,[pass,total]] of Object.entries(counts)) {
    const row=page.locator(`[data-category="${category}"]`);
    assert.ok((await row.innerText()).includes(`${pass}/${total}`));
    await row.click();
    assert.equal(await page.locator('.ta-members .ta-member.ta-pass').count(),pass,locale+' '+tab+' '+category);
    assert.equal(await page.locator('.ta-members .ta-member.ta-fail').count(),total-pass,`${locale} ${tab} ${category}: ${await page.locator('.ta-members').innerText()} selected=${await page.locator('[data-category][aria-pressed=true]').getAttribute('data-category')}`);
    if(!total) assert.ok((await row.innerText()).includes('—'));
   }
  }
  await page.locator('[data-analysis-tab="WEAPON"]').click();
  await page.locator('[data-category="FIRE"]').click();
  const selectedCategory=()=>page.locator('.ta-bar[aria-pressed=true]').getAttribute('data-category');
  assert.equal(await selectedCategory(),'FIRE');
  const originalMembers=await page.locator('.ta-members').innerText();
  await page.locator('[data-category="TREE"]').hover();
  assert.equal(await selectedCategory(),'FIRE','hover must not switch categories');
  assert.equal(await page.locator('.ta-members').innerText(),originalMembers);
  await page.locator('[data-category="TREE"]').focus();
  assert.equal(await selectedCategory(),'FIRE','focus alone must not switch categories');
  await page.locator('[data-category="TREE"]').click();
  assert.equal(await selectedCategory(),'TREE');
  assert.equal(await page.locator('.ta-members .ta-member').count(),1);
  await page.locator('[data-category="WATER"]').hover();
  assert.equal(await selectedCategory(),'TREE','hover must preserve the clicked selection');
  await page.locator('[data-category="FIRE"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await selectedCategory(),'FIRE','keyboard activation selects a category');
  assert.equal(await page.locator('.ta-members .ta-member').count(),2);
  await page.locator('.ta-radar-target[data-metric="4"] .ta-radar-hit').hover();
  assert.ok((await page.locator('.ta-radar-tooltip').innerText()).includes('4%'));
  await page.locator('.ta-members .ta-member').first().click();
  assert.equal(await page.locator('#pvpPlayerSearchUnitDetail .pvp-player-unit-detail-card').count(),1);
  await page.locator('.ta-metric-list > div').nth(4).focus();
  assert.ok((await page.locator('.ta-radar-tooltip').innerText()).includes('4%'));
  await page.locator('[data-analysis-tab="WEAPON"]').focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('[data-analysis-tab="ARMOR"]').getAttribute('aria-selected'),'true');
  for(const key of teamKeys) {
   await page.locator('#pvpPlayerSearchTeamSelect').selectOption(key);
   await page.locator('.ta-bar').first().waitFor();
   if(key==='guildwar'||key==='team5') assert.equal(await page.locator('.ta-sim-total').count(),0,key+' is not compared');
   else await page.locator('.ta-sim-total').waitFor();
   if(key==='team5') {
    assert.ok((await page.locator('.ta-bar').allInnerTexts()).every(t=>t.includes('0/0')&&t.includes('—')));
    assert.equal(await page.locator('.ta-members .ta-member').count(),0);
   } else assert.equal(await page.locator('.ta-metric-list dd').nth(4).innerText(),'4%');
  }
  // The outer wrapper is transparent; each rounded panel owns its background.
  assert.equal(await page.locator('#pvpPlayerSearchResult').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await page.locator('.ta-panel').first().evaluate(e=>getComputedStyle(e).overflow),'clip');
  // Equal-width panels on desktop, stacked on narrow devices, and both theme colors.
  const panels=page.locator('.ta-panel');
  // Reading order: radar, similarity, distribution, equipment.
  const inOrder=a=>[a[0],a[2],a[1],a[3]];
  let p=inOrder(await panels.evaluateAll(a=>a.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,width:e.getBoundingClientRect().width}))));
  assert.ok(Math.abs(p[0].width-p[1].width)<1);assert.equal(p[0].y,p[1].y);
  // Administrators: the similarity panel is at the top right, the overview below the radar, without gaps in the left column.
  assert.deepEqual(await panels.evaluateAll(a=>a.map(e=>e.classList[1])),['ta-radar-panel','ta-overview-panel','ta-role-panel','ta-equipment-panel']);
  const placed=inOrder(await panels.evaluateAll(a=>a.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,bottom:r.bottom};})));
  assert.ok(placed[1].left>placed[0].left&&placed[2].left===placed[0].left&&placed[3].left===placed[1].left);
  assert.ok(Math.abs(placed[2].top-placed[0].bottom-16)<2,'the overview follows the radar');assert.ok(Math.abs(placed[3].top-placed[1].bottom-16)<2,'the equipment follows the similarity panel');
  assert.ok(await page.locator('.ta-overview-inner').evaluate(e=>e.scrollHeight<=e.clientHeight+1),'the overview is shown in full');
  // A long distribution panel does not push the equipment panel down.
  assert.equal(await page.locator('.ta-distribution-item[open]').count(),1,'an open group stays open for other teams');
  for(const group of ['role','element','attackSkill','supportSkill','ability','talent','gearStar','condition']) await page.locator(`[data-distribution="${group}"] > summary`).click();
  assert.equal(await page.locator('.ta-distribution-item[open]').count(),9);
  assert.deepEqual(await page.locator('[data-distribution="ability"] .ta-dist-row').evaluateAll(rows=>rows.filter(r=>!/\/ability_icon\/.+\.png$/.test(r.querySelector('.ta-dist-icon')?.src||'')).map(r=>r.innerText)),[],'every ability has its icon');
  await page.evaluate(()=>{document.querySelector('.ta-overview-inner').style.minHeight='3000px';});
  assert.ok(await page.evaluate(()=>{const [,,role,gear]=[...document.querySelectorAll('.ta-panel')].map(e=>e.getBoundingClientRect());return Math.abs(gear.top-role.bottom-16)<2;}),'no gap above the equipment');
  await page.evaluate(()=>{document.querySelector('.ta-overview-inner').style.minHeight='';});
  for(const theme of ['light','dark']) {
   await page.evaluate(v=>document.documentElement.dataset.theme=v,theme);
   for(const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    await page.locator('[data-analysis-tab="WEAPON"]').click();await page.locator('[data-category="FIRE"]').click();
    p=inOrder(await panels.evaluateAll(a=>a.map(e=>({y:e.getBoundingClientRect().y}))));
    assert.ok(p[1].y>p[0].y && p[2].y>p[1].y && p[3].y>p[2].y, 'mobile panels stack');
    assert.ok(await page.locator('.ta-dist-track').count()>6,'mobile individual distribution bars');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${locale} ${theme} ${width} overflow`);
    assert.equal(await page.locator('#pvpPlayerSearchResult').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
    assert.notEqual(await page.locator('.ta-members .ta-pass').first().evaluate(e=>getComputedStyle(e).backgroundColor),await page.locator('.ta-members .ta-fail').first().evaluate(e=>getComputedStyle(e).backgroundColor));
   }
  }
  await page.setViewportSize({width:1280,height:1000});
  if(locale==='zh-Hant') {await page.locator('#pvpPlayerTeamAnalysis').screenshot({path:path.join(root,'artifacts/filter-icons/team-analysis-desktop.png')});await page.setViewportSize({width:390,height:844});await page.locator('#pvpPlayerTeamAnalysis').screenshot({path:path.join(root,'artifacts/filter-icons/team-analysis-mobile.png')});}
  // Query another player clears old analysis immediately and updates both charts.
  await page.locator('#pvpPlayerSearchInput').fill('QB');assert.equal(await page.locator('#pvpPlayerTeamAnalysis').isVisible(),false);
  await page.locator('.pvp-search-suggestion').nth(1).click();await page.locator('.ta-bar').first().waitFor();
  assert.ok((await page.locator('[data-category="FIRE"]').innerText()).includes('0/1'));
  assert.equal(await page.locator('.ta-metric-list dd').nth(5).innerText(),'250%');
  if(locale==='zh-Hant') {
   const oldResponse=page.waitForResponse(r=>r.url().includes('player-team-query') && r.request().postDataJSON().uid==='qa');
   await page.locator('#pvpPlayerSearchInput').fill('QA');await page.locator('.pvp-search-suggestion').first().click();
   await page.locator('#pvpPlayerSearchInput').fill('QB');await page.locator('.pvp-search-suggestion').nth(1).click();
   await page.locator('.ta-bar').first().waitFor();await oldResponse;
   assert.ok((await page.locator('[data-category="FIRE"]').innerText()).includes('0/1'));
   assert.equal(await page.locator('.ta-metric-list dd').nth(5).innerText(),'250%');
  }
  await page.locator('#pvpPlayerSearchInput').fill('QC');await page.locator('.pvp-search-suggestion').nth(2).click();
  const estimate=page.locator('[data-similarity-league="now"]');
  await page.waitForFunction(()=>/[ⅠⅡⅢI～]|Legend|傳奇|ตำนาน|レジェンド/.test(document.querySelector('[data-similarity-league="now"]')?.textContent||''));
  assert.notEqual(await estimate.innerText(),notApplicable);assert.ok(!/league\.|%N/.test(await estimate.innerText()));
  // A gold player with a legend line-up.
  const rated=id=>page.waitForFunction(texts=>texts.includes(document.querySelector('[data-similarity-rating]')?.textContent),ratingTexts(id,locale));
  await rated('below3');
  // Teams 1 to 5 use the same medians, so the same line-up gets the same estimate.
  const defence=await estimate.innerText();
  for(const key of ['team1','team2']) {
   await page.locator('#pvpPlayerSearchTeamSelect').selectOption(key);
   await page.waitForFunction(text=>document.querySelector('[data-similarity-league="now"]')?.textContent===text,defence);
  }
  // A failed legend request must leave the other three panels usable.
  // The settlement estimate has a row of its own: no data until the first settlement is saved.
  const none={'zh-Hant':'暫無資料',en:'No data yet',th:'ยังไม่มีข้อมูล',jp:'データはまだありません'}[locale],settled=page.locator('[data-similarity-league="settled"]');
  assert.equal(await settled.innerText(),none);
  await page.locator('[data-similarity-league-help="settled"]').click();
  await page.waitForFunction(text=>document.querySelector('.ta-help-dialog[open] [data-similarity-leagues]')?.textContent===text,none);
  assert.match(await page.locator('[data-similarity-basis]').innerText(),/23:00/);
  await page.locator('.ta-help-dialog[open] .ta-help-close').click();
  weeks=['2026-12-26','2026-12-19'];legends=fullLegend;await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#pvpPlayerSearchInput').fill('QC');await page.locator('.pvp-search-suggestion').nth(2).click();
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-similarity-league]')].filter(e=>/[ⅠⅡⅢI～]|Legend|傳奇|ตำนาน|レジェンド/.test(e.textContent)).length===2);
  // A gold player cannot reach legend at the settlement. A legend player is estimated in legend, whatever the team.
  assert.match(await estimate.innerText(),/Legend|傳奇|ตำนาน|レジェンド/);assert.doesNotMatch(await settled.innerText(),/Legend|傳奇|ตำนาน|レジェンド/);await rated('master');
  await page.locator('#pvpPlayerSearchInput').fill('QD');await page.locator('.pvp-search-suggestion').nth(3).click();
  await page.waitForFunction(()=>/LEGEND|傳奇|ตำนาน|レジェンド/i.test(document.querySelector('[data-similarity-current-league]')?.textContent||'')&&[...document.querySelectorAll('[data-similarity-league]')].every(e=>/101.*200/.test(e.textContent)));
  await rated('legend');
  await page.locator('[data-similarity-league-help="settled"]').click();await page.locator('.ta-sim-leagues').waitFor();
  assert.equal(await page.locator('.ta-sim-leagues tbody tr').count(),12);
  assert.match(await page.locator('[data-similarity-basis]').innerText(),/23:00/);
  assert.equal(settlementCalls,1,'only the newest week is loaded');
  await page.locator('.ta-help-dialog[open] .ta-help-close').click();
  await page.locator('[data-similarity-league-help="now"]').click();await page.locator('.ta-sim-leagues').waitFor();
  assert.doesNotMatch(await page.locator('[data-similarity-basis]').innerText(),/23:00/,'the other estimate keeps the current leaderboards');
  assert.equal(await page.locator('.ta-help-dialog[open] .ta-help-content p').count(),1,'one short explanation above the table');
  await page.locator('.ta-help-dialog[open] .ta-help-close').click();
  legendFails=true;legends=legendPlayers;await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#pvpPlayerSearchInput').fill('QB');await page.locator('.pvp-search-suggestion').nth(1).click();
  await page.locator('.ta-bar').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('.ta-sim-body .ta-note')&&!document.querySelector('.ta-sim-total'));
  assert.equal(await page.locator('.ta-distribution-item').count(),9);
  // Personal teams: every member sees the comparison, also for teams split into sides A and B.
  legendFails=false;role='user';
  await page.goto(base+'/pvp/search/?personal=1',{waitUntil:'domcontentloaded'});
  await page.locator('.ta-sim-total').waitFor();
  assert.equal(await page.locator('#pvpPlayerSearchTeamSelect').inputValue(),'team1');
  assert.ok(({'zh-Hant':/重新匯入/,en:/import/,th:/นำเข้า/,jp:/読み込む/})[locale].test(await page.locator('[data-similarity-current-league]').innerText()),'teams imported before the league was recorded ask for a new import');
  assert.ok(await page.locator('[data-similarity-rating]').count(),'the rating stays in place without a league');
  assert.equal(await page.locator('.ta-role-tabs').count(),0);
  await page.locator('[data-similarity-section="nearest"] [data-analysis-unit="0"]').click();
  assert.equal(await page.locator('#pvpPlayerSearchTeamGrid .is-selected').getAttribute('data-unit-index'),'0');
  assert.deepEqual(await page.locator('.ta-panel').evaluateAll(a=>a.map(e=>e.classList[1])),['ta-radar-panel','ta-overview-panel','ta-role-panel','ta-equipment-panel']);
  // Without the comparison script the Ranger breakdown takes its place.
  const comparison='**/team-analysis-similarity.js*';await page.route(comparison,r=>r.abort());const before=legendCalls;
  await page.goto(base+'/pvp/search/?personal=1',{waitUntil:'domcontentloaded'});
  await page.locator('.ta-role-stat').first().waitFor();
  assert.deepEqual(await page.locator('.ta-panel').evaluateAll(a=>a.map(e=>e.classList[1])),['ta-radar-panel','ta-role-panel','ta-overview-panel','ta-equipment-panel'],'the Ranger breakdown is at the top right');
  await page.setViewportSize({width:1280,height:1000});
  // The distribution has no scroll area of its own, so the wheel always moves the page.
  await page.locator('[data-distribution="condition"] > summary').scrollIntoViewIfNeeded();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.locator('[data-distribution="star"] > summary').hover();
  const scrolled=await page.evaluate(()=>scrollY);await page.mouse.wheel(0,150);
  await page.waitForFunction(from=>scrollY>from,scrolled);
  assert.ok(await page.locator('.ta-overview-panel, .ta-overview-inner').evaluateAll(a=>a.every(e=>e.scrollHeight<=e.clientHeight+1)));
  assert.equal(await page.locator('.ta-similarity-panel').count(),0);
  assert.equal(await page.locator('.ta-role-stat').count(),10,'role averages contain ten requested metrics');
  assert.equal(await page.locator('.ta-role-tabs .ranger-type-icon').count(),3,'Role tabs use icons');
  assert.ok(await page.locator('[data-role]').evaluateAll(buttons=>buttons.every(b=>b.getAttribute('aria-label')&&b.title)),'Icon tabs retain localized names');
  for(const type of ['AGI','INT']) {
   await page.locator(`[data-role="${type}"]`).click();
   assert.equal(await page.locator(`[data-role="${type}"]`).getAttribute('aria-selected'),'true');
   assert.equal(await page.locator('.ta-role-stat').count(),10);
  }
  assert.equal(legendCalls,before,'the Ranger breakdown does not load legend data');
  // The average of the top 50 is loaded on request and lies below the player's shape.
  const top=page.locator('[data-radar-top]'),status=page.locator('.ta-radar-top-status');
  assert.equal(await top.isChecked(),false);assert.equal(topCalls,0,'no top 50 request before the box is checked');
  topFails=true;await top.check();
  await page.waitForFunction(()=>/暫時|Could not|โหลดไม่ได้|読み込めません/.test(document.querySelector('.ta-radar-top-status').textContent));
  assert.equal(await page.locator('.ta-radar-top').count(),0);assert.equal(await page.locator('.ta-metric-list > div').count(),6,'the player radar stays');
  topFails=false;await top.uncheck();assert.equal(await status.innerText(),'');
  await top.check();await page.locator('.ta-radar-top').waitFor({state:'attached'});
  assert.equal(await status.innerText(),'');assert.equal(topCalls,2);
  assert.ok(await page.evaluate(()=>{const a=document.querySelector('.ta-radar-top'),b=document.querySelector('.ta-radar-value')||document.querySelector('.ta-radar-dot');
   return Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);}),'the average is drawn below the player');
  assert.equal(await page.locator('.ta-metric-top').count(),6);
  await page.locator('.ta-metric-list > div').nth(4).focus();
  assert.equal((await page.locator('.ta-radar-tooltip').innerText()).split('%').length,3,'both values in the hint');
  assert.ok(!/analysis\./.test(await page.locator('.ta-radar-panel').innerText()));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.ta-radar-top').waitFor({state:'attached'});assert.equal(await top.isChecked(),true,'the choice is remembered');
  await top.uncheck();assert.equal(await page.locator('.ta-radar-top').count(),0);assert.equal(await page.locator('.ta-metric-top').count(),0);
  // The analysis is embedded in the personal teams page: its help opens in that page, so the
  // whole screen is dimmed and clicks around the frame dismiss it.
  await page.unroute(comparison);
  await page.route(base+'/embed-host/',r=>r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/assets/css/team-analysis.css"><link rel="stylesheet" href="/assets/css/modal-frame.css"><body class="gt-app" style="margin:0;padding-top:80px"><iframe src="/pvp/search/?personal=1" style="width:100%;height:4000px;border:0"></iframe></body>'}));
  await page.goto(base+'/embed-host/',{waitUntil:'domcontentloaded'});
  const embedded=page.frameLocator('iframe'),help=page.locator('.ta-help-dialog[open]');
  await embedded.locator('[data-equipment-help]').click();
  const box=await help.boundingBox();
  assert.ok(box.y>=0&&box.y+box.height<=page.viewportSize().height,'help stays on screen: '+JSON.stringify(box));
  assert.match(await help.evaluate(d=>getComputedStyle(d,'::backdrop').backdropFilter),/blur/);
  await help.locator('.ta-help-close').click();
  await page.evaluate(()=>scrollTo(0,0));
  for(const opener of ['[data-equipment-help]','[data-similarity-help]']) for(const y of [2,page.viewportSize().height-2]) {
   await embedded.locator(opener).click();
   await help.waitFor();
   assert.equal(await page.evaluate(()=>document.body.classList.contains('modal-open')),true);
   await page.mouse.click(2,y);
   await help.waitFor({state:'detached'});
   await page.waitForFunction(()=>!document.body.classList.contains('modal-open'));
  }
  await embedded.locator('[data-equipment-help]').click();await help.waitFor();
  await page.locator('iframe').evaluate(f=>f.src='about:blank');
  await page.waitForFunction(()=>!document.querySelector('dialog')&&!document.body.classList.contains('modal-open'));
  assert.equal(errors.length,0,errors.join('\n'));
  await context.close();console.log('TEAM_ANALYSIS_BROWSER_OK',locale);
 } finally {await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
