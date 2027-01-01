/* PvP usage history: the character search lists cropped portraits in every language. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://history-search.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const ids=['u1535e-brown','u1550e-moon','u1652e-al','u1181h-sally','u1181u-sally','u1370e-boss'];
const scope={sampleCount:2,rangers:Object.fromEntries(ids.map((id,i)=>[id,{appearanceCount:9-i}]))};
const fixtures={'index.json':{files:['2026-12.json'],latestDate:'2026-12-21'},
 '2026-12.json':{snapshots:['2026-12-20','2026-12-21'].map(date=>({date,scopes:{all:scope,100:scope}}))}};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 async function check(locale,touch) {
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:touch?375:1200,height:900},hasTouch:touch,isMobile:touch});
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.host==='pvp-data.warmycat.com')return route.fulfill({contentType:'application/json',body:JSON.stringify(fixtures[url.pathname.split('/').pop()])});
   if(route.request().resourceType()==='image')return route.fulfill({contentType:'image/png',body:png});
   if(url.origin!==base)return route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
   const file=path.join(root,name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage(),errors=[],where=locale+(touch?' touch':' desktop');
  page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/pvp/usage-history/',{waitUntil:'domcontentloaded'});
  await page.locator('.pvp-history-chip').nth(2).waitFor();
  const press=locator=>touch?locator.tap():locator.click();
  const field=page.locator('.pvp-history-search'),search=page.locator('#pvpHistorySearch'),select=page.locator('#pvpHistoryRanger');
  const button=field.locator('.filter-select-button'),panel=field.locator('.filter-select-panel'),options=field.locator('.filter-select-option:visible');
  const add=page.locator('#pvpHistoryAdd'),chips=page.locator('.pvp-history-chip');
  // The framed original picture, or the pre-rendered portrait until the frame data is loaded.
  const isPortrait=(src,id)=>src==='/'+id+'/'+id+'-thum.png'||src==='/'+id+'/'+id+'-portrait-star.png';

  // The full list opens with one cropped portrait per character, and no raw IDs.
  assert.equal(await select.isVisible(),false);
  await press(button);
  const rows=await options.evaluateAll(items=>items.map(el=>[el.dataset.value,new URL(el.querySelector('img').src).pathname,el.textContent]));
  assert.deepEqual(rows.map(row=>row[0]).sort(),ids.slice(3).sort(),where+': characters already compared are left out');
  for(const [id,src,name] of rows) {
   assert.ok(isPortrait(src,id),where+': '+src);
   assert.ok(name.trim() && !name.includes(id),where+': '+id+' shows its name, got '+name);
  }
  assert.equal(await field.locator('input').count(),1,where+': there is one search field');
  await press(page.locator('h1'));
  assert.equal(await panel.isVisible(),false,where+': an outside press closes the list');

  // Typing opens the list and selects the first match.
  await press(search);await search.fill('u1370e');
  assert.deepEqual(await options.evaluateAll(items=>items.map(el=>el.dataset.value)),['u1370e-boss'],where+': IDs are searchable');
  // On phones the open list covers the button below it, so the match is tapped first.
  if(touch)await press(options.first());
  assert.equal(await select.inputValue(),'u1370e-boss',where+': the first match is selected');
  await press(add);
  assert.equal(await chips.count(),4);
  assert.equal(await panel.isVisible(),false);
  assert.equal(await search.inputValue(),'u1370e');
  assert.equal(await select.inputValue(),'',where+': nothing left to add for this text');
  assert.ok((await button.innerText()).trim());assert.equal(await button.locator('img').count(),0);
  await press(add);
  assert.equal(await chips.count(),4,where+': no match adds nobody');

  // Names are searchable, and a chosen character shows its portrait in the field.
  const name=rows.find(row=>row[0]==='u1181u-sally')[2];
  await search.fill(name);
  await press(options.and(page.locator('[data-value="u1181u-sally"]')));
  assert.equal(await panel.isVisible(),false,where+': choosing closes the list');
  assert.equal(await select.inputValue(),'u1181u-sally');
  assert.equal(await button.innerText(),name);
  assert.ok(isPortrait(await button.locator('img').evaluate(el=>new URL(el.src).pathname),'u1181u-sally'));
  await search.fill('zzz');
  assert.equal(await options.count(),0);
  const empty=await field.locator('.filter-select-empty').innerText();
  assert.ok(empty.trim());if(locale!=='zh-Hant')assert.doesNotMatch(empty,/沒有/,where);

  // Keyboard, then a removed character becomes available again.
  await search.fill('');await search.press('Escape');
  assert.equal(await panel.isVisible(),false);
  await search.press('ArrowDown');await search.press('ArrowDown');await search.press('Enter');
  assert.equal(await select.inputValue(),await select.locator('option').nth(1).getAttribute('value'),where);
  const count=await select.locator('option').count();
  await press(page.locator('.pvp-history-chip button').first());
  assert.equal(await select.locator('option').count(),count+1);

  for(const width of touch?[320,375,430,720]:[801,1200]) {
   await page.setViewportSize({width,height:900});await press(button);
   const box=await panel.boundingBox();
   assert.ok(box.x>=0 && box.x+box.width<=width,`${where} ${width}: the open list stays on screen`);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${where} ${width}: no sideways scrolling`);
   await press(button);
  }
  assert.deepEqual(errors,[],where);await context.close();
 }
 try {
  await Promise.all([true,false].map(async touch=>{for(const locale of ['zh-Hant','en','jp','th'])await check(locale,touch);}));
  console.log('PVP_HISTORY_SEARCH_OK four languages, touch and desktop, portraits, name and ID search, keyboard');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
