/* Compare the live styles on both pages and retain Gear filter behavior. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://filter-style.invalid';
const read=name=>fs.readFileSync(path.join(root,name));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
async function style(page,selector,properties) {
 return page.locator(selector).first().evaluate((el,keys)=>Object.fromEntries(keys.map(key=>[key,getComputedStyle(el)[key]])),properties);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {for(const locale of ['zh-Hant','en','th','jp']) {
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:1200,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base && route.request().resourceType()==='image')return route.fulfill({contentType:'image/png',body:png});
   if(url.origin!==base)return route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
   if(!fs.existsSync(path.join(root,name)))return route.fulfill({status:404,body:''});
   const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
   return route.fulfill({contentType:types[path.extname(name)]||'application/octet-stream',body:read(name)});
  });
  const ranger=await context.newPage(),gear=await context.newPage(),errors=[];
  for(const page of [ranger,gear])page.setDefaultTimeout(10000);
  for(const page of [ranger,gear])page.on('pageerror',error=>errors.push(error.message));
  await ranger.goto(base+'/ranger/ranger/',{waitUntil:'domcontentloaded'});
  await ranger.waitForFunction(()=>!document.querySelector('#rangerAdvancedToggleBtn').disabled);
  await gear.goto(base+'/gear/',{waitUntil:'domcontentloaded'});
  await gear.locator('#gearStarFilter input').first().waitFor({state:'attached'});
  const panel=gear.locator('#gearAdvancedFilters'),toggle=gear.locator('#gearAdvancedToggleBtn');
  assert.equal(await panel.isVisible(),false);
  await toggle.click();await ranger.locator('#rangerAdvancedToggleBtn').click();
  assert.equal(await gear.locator('#gearAdvancedFilters fieldset.gear-filter-panel > legend').count(),7,'Every Gear group, including dynamic Skill+, has a visible legend');
  assert.equal(await gear.locator('#gearAdvancedFilters select, #gearAdvancedFilters details').count(),0);
  for(const [page,ids] of [[ranger,['starFilter','typeFilter','elementFilter']],[gear,['gearStarFilter','gearTypeFilter','gearTriggerAttrFilter','gearTriggerTypeFilter']]]) {
   for(const id of ids) {
    const group=page.locator('#'+id),choices=group.locator('label');
    assert.equal(await group.locator('.ranger-category-icon').count(),await choices.count(),id+' uses only icon values');
    assert.ok(await choices.evaluateAll(labels=>labels.every(label=>{
     const input=label.querySelector('input'),name=input.getAttribute('aria-label');
     return name && label.title===name && ![...label.childNodes].some(node=>node.nodeType===3 && node.textContent.trim());
    })),id+' keeps localized tooltips and accessible names');
    for(const image of await group.locator('img').all())assert.ok(await image.evaluate(async img=>{if(!img.complete)await new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;});return img.naturalWidth>0;}),id+' loads native PNGs');
   }
  }
  assert.equal(await ranger.locator('#elementFilter label:has(input[value="無"]) svg[role="img"]').count(),1,'Neutral remains a selectable icon');
  const slots=gear.locator('#gearTypeFilter label');
  assert.deepEqual(await slots.locator('input').evaluateAll(inputs=>inputs.map(input=>input.value)),['武器','防具','飾品'],'Slots keep the owner-chosen order');
  for(const [value,slot] of [['武器','weapon'],['防具','armor'],['飾品','acc']]) {
   const choice=slots.filter({has:gear.locator('input[value="'+value+'"]')});
   const image=choice.locator('img.gear-slot-icon');
   assert.equal(await image.getAttribute('src'),base+'/assets/main_icon/gear_main_slot_icon_'+slot+'_on.png');
   assert.equal(await image.getAttribute('alt'),await choice.getAttribute('title'));
   assert.deepEqual(await image.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[82,82]);
  }
  fs.mkdirSync(path.join(root,'artifacts/filter-icons'),{recursive:true});
  // Cards show the star image on the equipment image and the trigger icon before the name, without tags.
  const cards=gear.locator('.gear-card');
  assert.equal(await gear.locator('.gear-card .ranger-tags').count(),0,'Gear cards have no tags');
  assert.equal(await gear.locator('.gear-card .gear-thumb-wrap > .gear-star-badge img').count(),await cards.count(),'Every gear card has a star image');
  for(const [id,value,icon] of [['gearTriggerAttrFilter','火','element/fire'],['gearTriggerTypeFilter','力量型','type/strength']]) {
   const box=gear.locator('#'+id+' input[value="'+value+'"]');await box.check();
   assert.ok(await cards.count()>0);
   assert.equal(await gear.locator('.gear-card h2 > .gear-condition-icon:first-child img[src$="/'+icon+'.png"]').count(),await cards.count(),value+' icon precedes the name');
   await box.uncheck();
  }
  const count=async()=>Number((await gear.locator('#gearResultCount').innerText()).replace(/,/g,''));
  const baseline=await count();assert.ok(baseline>0);
  const stars=gear.locator('#gearStarFilter input');
  await stars.nth(0).check();const first=await count();await stars.nth(0).uncheck();
  await stars.nth(1).check();const second=await count();await stars.nth(0).check();
  assert.equal(await count(),first+second,'Multiple stars form a union');
  await gear.locator('#gearTypeFilter input').first().check();
  assert.ok(await count()<=first+second,'Type combines with the star selection');
  const filtered=await count();
  await toggle.click();assert.equal(await panel.isVisible(),false);
  assert.equal(await gear.locator('#gearAdvancedFilters input:checked').count(),4,'Checkbox choices and display level survive collapsing');
  await toggle.press('Enter');assert.equal(await count(),filtered);
  await gear.locator('#gearResetBtn').click();assert.equal(await count(),baseline);
  // Option order and owner-confirmed equipment counts are the same in every language.
  const seasons=gear.locator('#gearSeasonFilter input');
  assert.deepEqual(await seasons.evaluateAll(inputs=>inputs.map(input=>input.value)),['newYear','summer','moon','christmas','anniversary','leonard','eventStage']);
  for(const [index,total] of [11,11,16,20,13,31,38].entries()) {
   await seasons.nth(index).check();assert.equal(await count(),total,'Season '+index+' lists its curated equipment');await seasons.nth(index).uncheck();
  }
  await seasons.nth(0).check();await seasons.nth(1).check();assert.equal(await count(),22,'Multiple seasons form a union');
  await gear.locator('#gearTypeFilter input').first().check();assert.ok(await count()<22,'Season combines with type');
  await gear.locator('#gearResetBtn').click();assert.equal(await count(),baseline,'Reset clears the season selection');
  const effects=gear.locator('#gearBasicEffectFilter input');
  await effects.nth(0).check();const a=await count();await effects.nth(0).uncheck();
  await effects.nth(1).check();const b=await count();await effects.nth(0).check();const union=await count();
  await gear.locator('#gearBasicModeAnd').click();
  assert.equal(await count(),a+b-union,'AND preserves the intersection of the selected basic effects');
  await gear.locator('#gearResetBtn').click();
  assert.ok(await gear.locator('#gearBasicModeOr').evaluate(el=>el.classList.contains('active')));
  await gear.locator('#gearBasicDisplayLevel label:has(input[value="5"])').click();
  // Spec+ has another translation for this same Chinese name, which must not leave Skill+ in Chinese.
  const splash=gear.locator('#gearSkillPlusFilter input[value="普通攻擊變為範圍攻擊"]');
  const splashName={'zh-Hant':'普通攻擊變為範圍攻擊',en:'Change to Area Attack',th:'เปลี่ยนเป็นการโจมตีแบบพื้นที่',jp:'範囲攻撃に変更'}[locale];
  await gear.waitForFunction(name=>{const input=document.querySelector('#gearSkillPlusFilter input[value="普通攻擊變為範圍攻擊"]');return input?.closest('label').textContent.trim()===name},splashName);
  await splash.check();const splashCount=await count();assert.ok(splashCount>0 && splashCount<baseline);await splash.uncheck();
  await gear.locator('#gearSkillPlusFilter input').first().check();assert.ok(await count()<baseline);
  await gear.locator('#gearTriggerAttrFilter input').first().check();
  await gear.locator('#gearResetBtn').click();
  assert.equal(await gear.locator('#gearAdvancedFilters input[type=checkbox]:checked').count(),0);
  assert.ok(await gear.locator('#gearBasicDisplayLevel input[value="0"]').isChecked());
  assert.equal(await count(),baseline);
  for(const id of ['bottomPaginationSize','paginationSize']) {
   const size=id==='paginationSize'?'60':'30';
   await gear.locator('#'+id).selectOption(size);
   await gear.waitForFunction(size=>[...document.querySelectorAll('.pagination-bar .filter-select-button')].map(el=>el.textContent).join()===size+','+size,size);
  }
  await stars.nth(0).check();await ranger.locator('#starFilter input').first().check();
  for(const theme of ['light','dark'])for(const width of [1200,768,375]) {
   for(const page of [ranger,gear]) {
    await page.setViewportSize({width,height:900});
    // Reduced-motion transitions still last a frame or more on a busy machine, so wait for them to finish.
    await page.evaluate(theme=>{
     document.documentElement.dataset.theme=theme;
     return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      .then(()=>Promise.allSettled(document.getAnimations().map(animation=>animation.finished))).then(()=>null);
    },theme);
    const drawer=page.locator('.site-menu-toggle');
    if(await drawer.isVisible() && await drawer.getAttribute('aria-expanded')==='true')await drawer.click();
   }
   for(const [rangerSelector,gearSelector,properties] of [
    ['#rangerAdvancedToggleBtn','#gearAdvancedToggleBtn',['padding','fontWeight','borderRadius','backgroundColor','color']],
    ['#rangerAdvancedFilters','#gearAdvancedFilters',['padding','borderRadius','backgroundColor','gap']],
    ['#starFilter','fieldset:has(> #gearStarFilter)',['padding','borderRadius','backgroundColor','gap']],
    ['#starFilter .ranger-filter-option','#gearStarFilter .ranger-filter-option',['padding','gap','minHeight','fontSize','fontWeight','backgroundColor','color']],
    ['#starFilter input','#gearStarFilter input',['width','height','accentColor']]
   ]) {
    // Both pages share the same group/option CSS, including checked states.
    assert.deepEqual(await style(gear,gearSelector,properties),await style(ranger,rangerSelector,properties),`${locale} ${theme} ${width}: ${gearSelector} matches Ranger styles`);
   }
   for(const page of [ranger,gear])assert.ok(await page.locator('.ranger-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Controls fit the viewport');
   if(theme==='light')for(const phone of width===375?[375,320]:[width]) {
    if(phone!==width)await gear.setViewportSize({width:phone,height:900});
    const groups=['gearStarFilter','gearTypeFilter','gearTriggerAttrFilter','gearTriggerTypeFilter',...(['zh-Hant','jp'].includes(locale)?['gearSeasonFilter','gearBasicEffectFilter','gearSkillPlusFilter']:[])];
    for(const id of groups) {
     const perRow=await gear.locator('#'+id+' label').evaluateAll(labels=>labels.filter(el=>el.offsetTop===labels[0].offsetTop).length);
     assert.ok(perRow>=3,`${locale} ${phone}: ${id} has ${perRow} per row`);
    }
    assert.ok(await gear.locator('#gearAdvancedFilters .gear-checkbox-grid').evaluateAll(grids=>grids.every(grid=>[...grid.children].every(el=>{
     const text=el.querySelector('span').getBoundingClientRect(),box=el.getBoundingClientRect();return text.top>=box.top-1 && text.bottom<=box.bottom+1;
    }))),`${locale} ${phone}: wrapped names stay inside their own row`);
    if(phone<=720) {
     const sizes=await gear.locator('.pagination-bar').evaluateAll(bars=>bars.map(bar=>[...bar.querySelectorAll('.pagination-info,button,.filter-select-button')].map(el=>parseFloat(getComputedStyle(el).fontSize))));
     assert.ok(sizes.length===2 && sizes.flat().every(size=>size<=13),'Both Gear page bars use the compact text');
    }
    if(phone!==width)await gear.setViewportSize({width,height:900});
   }
   if(width>720)for(const [filterPage,id] of [[ranger,'ranger'],[gear,'gear']]) {
    const [search,toggle,reset]=await filterPage.evaluate(id=>[`${id}SearchInput`,`${id}AdvancedToggleBtn`,`${id}ResetBtn`].map(name=>{const el=document.getElementById(name),r=el.getBoundingClientRect();return {y:Math.round(r.y),height:Math.round(r.height),font:getComputedStyle(el).fontSize};}),id);
    assert.deepEqual([toggle,reset],[search,search],`${locale} ${width}: ${id} filter buttons match the search field`);
   }
   if(locale==='zh-Hant' && [1200,375].includes(width)) {
    for(const [page,name] of [[ranger,'ranger'],[gear,'gear']]) {
     const drawer=page.locator('#gt-site-drawer');if(width<1120)await drawer.waitFor({state:'hidden'});
     await page.locator(name==='ranger'?'#rangerAdvancedFilters':'#gearAdvancedFilters').screenshot({path:path.join(root,`artifacts/filter-icons/${name}-${width}-${theme}.png`)});
    }
   }

   assert.ok(await panel.locator('.ranger-filter-option').evaluateAll(labels=>labels.every(el=>{
    const rect=el.getBoundingClientRect();return rect.left>=0 && rect.right<=innerWidth && el.scrollWidth<=el.clientWidth+1;
   })),'All translated Gear choices fit without clipping');
  }
  assert.deepEqual(errors,[]);
  console.log('FILTER_STYLE_OK',locale,'shared light/dark desktop/mobile styles; star union, type intersection, effect OR/AND, Skill+, trigger, level, collapse and reset');
  await context.close();
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
