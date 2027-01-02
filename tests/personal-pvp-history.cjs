/* Browser check of the weekly PvP league records with synthetic members. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),base='https://pvp-record-test.invalid',shots=process.env.QA_SHOTS;
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const rows=JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json'),'utf8'));
const copy=(key,locale)=>rows.find(row=>row.key==='UI:'+key)[locale==='zh-Hant'?'zh_TW':locale];
const member={logged_in:true,role:'user',account:'qa'};
const items=[
  {week:'2027-01-16',league:'LEGEND',playerName:'<b>新帳號</b>'},
  {week:'2027-01-09',league:'MASTER_1',playerName:'舊帳號'},
  {week:'2027-01-02',league:'DIAMOND_3',playerName:'舊帳號'},
  {week:'2026-12-26',league:'BRONZE',playerName:''}
];
async function open(browser,{locale='zh-Hant',theme='light',user=member,width=1280,history={bound:true,imported:true,items}}={}) {
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',deviceScaleFactor:shots?2:1}),errors=[],calls=[];
  await context.addInitScript(([l,v])=>{localStorage.setItem('rangerbook-language',l);localStorage.setItem('rangerbook-theme',v);},[locale,theme]);
  await context.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.origin===base){
      let name=decodeURIComponent(url.pathname);if(name.endsWith('/'))name+='index.html';
      const file=path.join(root,name),found=fs.existsSync(file);
      return r.fulfill({status:found?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:found?fs.readFileSync(file):''});
    }
    if(url.hostname==='rangerbook-auth.warmycat.com'){
      calls.push(url.pathname);
      const headers={'access-control-allow-origin':base,'access-control-allow-credentials':'true','access-control-allow-headers':'content-type'};
      if(url.pathname==='/auth/me')return r.fulfill({json:user,headers});
      if(url.pathname==='/member/game-pvp-history')return r.fulfill({status:history?200:503,json:history||{detail:'x'},headers});
      return r.fulfill({json:{ok:true},headers});
    }
    return r.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/personal-pvp-history/',{waitUntil:'domcontentloaded'});
  return {context,page,errors,calls};
}
const text=(page,id)=>page.locator(id).innerText();
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    for(const locale of ['zh-Hant','en','th','jp'])for(const [width,theme] of [[1280,'light'],[390,'dark']]){
      const {context,page,errors}=await open(browser,{locale,theme,width});
      await page.locator('#pvpRecordTable').waitFor();
      await page.waitForFunction(value=>document.querySelector('#pvpRecordRows td:nth-child(2)').textContent===value,copy('league.LEGEND',locale));
      await page.waitForFunction(value=>document.querySelector('h1').textContent===value,copy('nav.pvpRecord',locale));
      const cells=await page.locator('#pvpRecordRows tr').evaluateAll(list=>list.map(row=>[...row.cells].map(cell=>cell.textContent)));
      assert.deepEqual(cells.map(row=>row[0]),['2027/01/16','2027/01/09','2027/01/02','2026/12/26']);
      assert.deepEqual(cells.map(row=>row[2]),['<b>新帳號</b>','舊帳號','舊帳號','—'],'Names are shown as plain text');
      assert.equal(cells[3][1],copy('league.BRONZE',locale));
      assert.ok(!cells.some(row=>/MASTER_|DIAMOND_/.test(row[1])),'Every league has a name');
      assert.equal(await text(page,'.pvp-record-note'),copy('member.pvpRecord.rule',locale));
      for(const id of ['#pvpRecordStatus','#pvpRecordEmpty','#pvpRecordImport','#pvpRecordLogin'])assert.equal(await page.locator(id).isVisible(),false,id);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No sideways scrolling');
      const links=await page.locator('.gt-user-navigation').first().locator('a').evaluateAll(list=>list.filter(a=>!a.hidden).map(a=>a.dataset.i18n));
      assert.deepEqual(links,['nav.profile','nav.teamAnalysis','nav.teamSimulator','nav.pvpRecord','member.inbox','settings.title'],'Members see the simulator and the record');
      assert.equal(await page.locator('.gt-sidebar a[href="/personal-pvp-history/"]').getAttribute('aria-current'),'page');
      if(shots)await page.screenshot({path:path.join(shots,`${locale}-${width}.png`)});
      assert.deepEqual(errors,[]);await context.close();
    }
    // Unbound members keep the old records and learn why nothing is added.
    let view=await open(browser,{history:{bound:false,imported:false,items:items.slice(1)}});
    await view.page.locator('#pvpRecordImport a[href="../personal-teams/"]').waitFor();
    assert.equal(await view.page.locator('#pvpRecordRows tr').count(),3);await view.context.close();
    view=await open(browser,{history:{bound:true,imported:true,items:[]}});
    await view.page.locator('#pvpRecordEmpty').waitFor();
    assert.equal(await view.page.locator('#pvpRecordTable').isVisible(),false);await view.context.close();
    // A failed request must not look like an empty history.
    view=await open(browser,{history:null});
    await view.page.locator('#pvpRecordStatus.error').waitFor();
    await view.page.waitForFunction(value=>document.querySelector('#pvpRecordStatus').textContent===value,copy('member.pvpRecord.error','zh-Hant'));
    assert.equal(await view.page.locator('#pvpRecordContent').isVisible(),false);await view.context.close();
    // Visitors are asked to sign in and nothing is requested.
    view=await open(browser,{user:{logged_in:false,role:'user'}});
    await view.page.locator('#pvpRecordLogin a').waitFor();
    assert.equal(view.calls.includes('/member/game-pvp-history'),false);
    const links=view.page.locator('.gt-user-navigation').first().locator('a:not([hidden])');
    assert.deepEqual(await links.evaluateAll(list=>list.map(a=>[a.dataset.i18n,a.getAttribute('href')])),
      [['nav.profile','/login/'],['nav.teamAnalysis','/login/'],['nav.teamSimulator','/login/'],['nav.pvpRecord','/login/'],['settings.title','/settings/'],['member.login','/login/']],'Visitors see the member pages, which lead to the login page');
    await links.last().click();await view.page.waitForURL(base+'/login/');await view.context.close();
    // Signing out leaves the page and removes the rows.
    view=await open(browser);
    await view.page.locator('#pvpRecordTable').waitFor();
    await view.page.evaluate(()=>window.dispatchEvent(new CustomEvent('rangerbook:auth-changed',{detail:{logged_in:false,role:'user'}})));
    assert.equal(await view.page.locator('#pvpRecordRows tr').count(),0);await view.context.close();
    console.log('PVP_RECORD_OK');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
