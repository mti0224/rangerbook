/* Every dropdown uses the site's own menu: look, touch, keyboard, popups and translated labels. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://select-menu.invalid';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const pages=['/ability/','/mainstage/hard/enemy/','/labyrinth/artifact/','/labyrinth/stage/','/pvp/usage/','/pvp/leaderboard/','/pvp/usage-history/','/guildwar/ranking/','/ranger/ranking/','/ranger/stats/','/ranger/ranger/','/gear/','/gear/?detail=eq_2507_wpn_08','/forgot-password/'];
async function open(browser,name,{locale='zh-Hant',touch=false}={}) {
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:touch?{width:390,height:844}:{width:1200,height:900},hasTouch:touch,isMobile:touch});
 await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='rangerbook-auth.warmycat.com')return route.fulfill({json:{logged_in:false}});
  if(url.origin!==base)return route.abort();
  let file=decodeURIComponent(url.pathname).slice(1);if(!file || file.endsWith('/'))file+='index.html';
  file=path.join(root,file);
  return fs.existsSync(file)?route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(30000);
 await page.goto(base+name,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.RangerbookI18n?.ready);await page.evaluate(()=>window.RangerbookI18n.ready);
 return {context,page,errors};
}
const listed=page=>page.locator('.select-menu-panel:popover-open');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const jobs=pages.flatMap(name=>[false,true].map(touch=>({name,touch})));
  await Promise.all([0,1,2,3].map(async()=>{for(let job;(job=jobs.shift());) {
   const {name,touch}=job,where=name+(touch?' phone':' desktop'),{context,page,errors}=await open(browser,name,{touch});
   if(name.includes('detail='))await page.locator('.gear-level-select').first().waitFor({state:'attached'});
   if(name==='/ranger/ranger/')await page.locator('.filter-select-field').first().waitFor({state:'attached'});
   await page.waitForTimeout(300);
   const bare=await page.evaluate(()=>[...document.querySelectorAll('select')].filter(el=>!el.closest('.select-menu') && !el.hidden).map(el=>el.id || el.className));
   assert.deepEqual(bare,[],where+': no system dropdowns');
   for(const button of await page.locator('.select-menu > .filter-select-button:visible').all()) {
    if(!await button.locator('xpath=../select/option').count())continue;
    await (touch?button.tap():button.click());
    const box=await listed(page).boundingBox(),view=page.viewportSize();
    assert.ok(box.x>=0 && box.x+box.width<=view.width && box.y>=0 && box.y+box.height<=view.height,where+': list fits the screen '+JSON.stringify(box));
    assert.ok(await button.getAttribute('aria-label'),where+': named');
    await (touch?button.tap():button.click());
    assert.equal(await listed(page).count(),0,where+': a second press closes the list');
   }
   assert.deepEqual(errors,[],where);
   await context.close();
  }}));

  for(const touch of [false,true]) {
   const {context,page,errors}=await open(browser,'/ability/',{touch}),press=node=>touch?node.tap():node.click();
   await page.locator('.ability-card').first().waitFor();
   const select=page.locator('#timingFilter'),button=page.locator('#timingFilter + .filter-select-button');
   await page.evaluate(()=>{window.changes=0;document.querySelector('#timingFilter').addEventListener('change',()=>window.changes++);});
   await press(button);
   await press(listed(page).locator('[role=option]').nth(1));
   assert.equal(await listed(page).count(),0,'choosing closes the list');
   assert.equal(await select.evaluate(el=>el.selectedIndex),1);
   assert.equal(await page.evaluate(()=>window.changes),1,'one change event');
   assert.equal(await button.innerText(),(await select.evaluate(el=>el.selectedOptions[0].textContent)).trim());
   await press(page.locator('#resetBtn'));
   assert.equal(await button.innerText(),(await select.evaluate(el=>el.options[0].textContent)).trim(),'reset from code updates the button');
   await press(button);await press(page.locator('h1'));
   assert.equal(await listed(page).count(),0,'pressing elsewhere closes the list');
   if(!touch) {
    await button.focus();await button.press('ArrowDown');await button.press('ArrowDown');await button.press('End');await button.press('Enter');
    assert.equal(await select.evaluate(el=>el.selectedIndex===el.options.length-1),true,'keyboard choice');
    assert.equal(await button.evaluate(el=>el===document.activeElement),true,'focus stays on the button');
    await button.press('Enter');await button.press('Escape');assert.equal(await listed(page).count(),0,'Escape');
    // Selects added later, and lists inside a clipped box.
    await page.evaluate(()=>{const box=document.createElement('div');box.id='late';box.style.cssText='width:120px;height:40px;overflow:hidden';box.innerHTML='<label><span>Late</span><select disabled><option>Alpha</option><option>Beta</option></select></label>';document.querySelector('main').prepend(box);});
    const late=page.locator('#late .filter-select-button');
    await late.click({force:true});assert.equal(await listed(page).count(),0,'disabled');
    await page.evaluate(()=>{document.querySelector('#late select').disabled=false;});
    await late.focus();await late.press('b');await late.press('Enter');
    assert.equal(await late.innerText(),'Beta','typing finds an option');
    await page.locator('#late span').click();
    assert.equal(await late.evaluate(el=>el===document.activeElement),true,'the caption focuses its button');
   }
   assert.deepEqual(errors,[]);await context.close();
  }

  // Phrases that used to stay in Chinese.
  for(const locale of ['en','th','jp']) {
   const {context,page}=await open(browser,'/mainstage/hard/enemy/',{locale});
   await page.locator('.enemy-card').first().waitFor();await page.waitForTimeout(300);
   const phrases=['技能抗性無效：木','技能抗性無效：水','技能抗性無效：火','已登入','資料查詢','冷卻','能力1','能力2','條件觸發機率','效果觸發機率'];
   const left=await page.evaluate(items=>items.filter(text=>window.RangerbookI18n.uiText(text)===text),phrases);
   assert.deepEqual(left,[],locale+': translated');
   await page.goto(base+'/login/');await page.waitForFunction(()=>document.querySelector('.gt-sidebar-label')?.textContent!=='資料查詢');
   // Sign-in pages load no game catalog, so their menu words come straight from the shared file.
   await page.waitForFunction(()=>!/首頁|關於本站|贊助/.test(document.querySelector('.gt-sidebar')?.textContent || '首頁'));
   await page.goto(base+'/ranger/ranger/');
   await page.waitForFunction(()=>{const names=[...document.querySelectorAll('.pagination-size [role=combobox]')].map(x=>x.getAttribute('aria-label'));return names.length && names.every(x=>!x.includes('每頁顯示'));});
   await context.close();
  }
  console.log('SELECT_MENU_OK',pages.length,'pages, mouse, touch, keyboard and translations');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
