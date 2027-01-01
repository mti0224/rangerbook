/* Searchable skill-effect and ability dropdowns, icon choices three to a row, compact phone text. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://filter-select.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const records=JSON.parse(fs.readFileSync(path.join(root,'res/v2/fast/search.json'),'utf8')).records;
// The same skill effect is searchable by its local name and by its Chinese name.
const terms={'zh-Hant':'攻擊力提升',en:'atk increase',jp:'攻撃力',th:'พลังโจมตี'};
// Expected results come from the official data, not from the generated search index.
const triggers={'自身':'SELF','前方敵人':'SEARCH','後方敵人':'RSEARCH'};
const official=JSON.parse(fs.readFileSync(path.join(root,'res/v2/rangers.json'),'utf8')).rangers;
const triggerNames={'zh-Hant':['技能觸發基準','全部','自身','前方敵人','後方敵人'],en:['Skill Trigger Condition','All','Self','Front Enemy','Rear Enemy'],
 jp:['スキル発動条件','すべて','自身','前方の敵','後方の敵'],th:['เงื่อนไขแสดงผลทักษะ','ทั้งหมด','ตนเอง','ศัตรูด้านหน้า','ศัตรูด้านหลัง']};
const rgb=value=>value.match(/[\d.]+/g).slice(0,3).map(Number);
const luminance=value=>rgb(value).map(v=>v/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05);};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 async function check(locale,touch) {
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:touch?375:1200,height:900},hasTouch:touch,isMobile:touch});
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
   const file=path.join(root,name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage(),errors=[],where=locale+(touch?' touch':' desktop');
  page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/ranger/ranger/',{waitUntil:'domcontentloaded'});
  await page.locator('#skillEffectFilter option:nth-child(2)').waitFor({state:'attached'});
  await page.locator('#rangerAdvancedToggleBtn').click();
  const count=async()=>Number((await page.locator('#rangerResultCount').innerText()).replace(/,/g,''));
  const all=await count(),press=locator=>touch?locator.tap():locator.click();
  const picker=id=>{const field=page.locator('.filter-select-field:has(#'+id+')');return {select:page.locator('#'+id),button:field.locator('.filter-select-button'),
   panel:field.locator('.filter-select-panel'),search:field.locator('input'),options:field.locator('.filter-select-option:visible'),empty:field.locator('.filter-select-empty')};};
  const skill=picker('skillEffectFilter'),ability=picker('abilityEffectFilter');

  // The full list still opens like a dropdown.
  assert.equal(await skill.select.isVisible(),false);
  await press(skill.button);
  assert.equal(await skill.options.count(),await skill.select.locator('option').count(),where+': every option is listed');
  assert.equal(await skill.search.evaluate(el=>el===document.activeElement),!touch,where+': opening never summons a touch keyboard');
  await skill.search.fill(terms[locale]);
  const found=await skill.options.count();
  assert.ok(found>0 && found<20,where+': typing narrows the list, got '+found);
  await skill.search.fill('zzz');
  assert.equal(await skill.options.count(),0);assert.ok((await skill.empty.innerText()).trim());
  if(locale!=='zh-Hant')assert.doesNotMatch(await skill.empty.innerText(),/沒有/,where+': the empty notice is translated');
  await skill.search.fill('攻擊力提升');
  await press(skill.options.first());
  assert.equal(await skill.panel.isVisible(),false,where+': choosing closes the list');
  assert.equal(await skill.select.inputValue(),'攻擊力提升');
  const expected=records.filter(r=>r.skills.includes('攻擊力提升')).length;
  assert.equal(await count(),expected);
  assert.equal(await skill.button.innerText(),await skill.select.evaluate(el=>el.selectedOptions[0].textContent),where+': the field shows the translated choice');

  // Ability choices carry their game icon, also when chosen.
  await press(ability.button);
  const rows=await ability.options.evaluateAll(items=>items.map(el=>[el.dataset.value,el.querySelector('img')?.src || '']));
  assert.deepEqual(rows.filter(([value,src])=>value && !/\/ability_icon\/.+\.png$/.test(src)),[],where+': every ability has an icon');
  assert.equal(rows[0][1],'','The "all" choice has no icon');
  await press(ability.options.nth(3));
  assert.equal(await ability.button.locator('img').count(),1);
  const chosen=await ability.select.inputValue();
  assert.equal(await count(),records.filter(r=>r.skills.includes('攻擊力提升') && r.abilities.includes(chosen)).length,where+': both filters combine');
  await press(page.locator('#rangerResetBtn'));
  assert.equal(await count(),all);
  assert.equal(await ability.button.locator('img').count(),0,where+': reset also clears the shown choice');

  // Skill trigger target sits between the skill effect and ability filters.
  const trigger=page.locator('#skillTriggerFilter');
  const order=await page.locator('#rangerAdvancedFilters select').evaluateAll(items=>items.map(el=>el.id));
  assert.deepEqual(order.slice(1,4),['skillEffectFilter','skillTriggerFilter','abilityEffectFilter']);
  assert.deepEqual([await page.locator('label:has(#skillTriggerFilter) > span').innerText(),...await trigger.locator('option').allTextContents()],triggerNames[locale]);
  for(const [value,type] of Object.entries(triggers)) {
   await trigger.selectOption(value);
   assert.equal(await count(),official.filter(r=>r.skillSet.some(s=>s.trigger.type===type)).length,where+': '+value);
  }
  // Together with a skill effect, one single skill has to match both.
  await press(skill.button);await skill.search.fill('攻擊力提升');await press(skill.options.first());
  for(const value of Object.keys(triggers)) {
   await trigger.selectOption(value);
   assert.equal(await count(),records.filter(r=>r.skills.some((effect,i)=>effect==='攻擊力提升' && r.triggers[i]===value)).length,where+': same skill '+value);
  }
  await press(page.locator('#rangerResetBtn'));
  assert.equal(await trigger.inputValue(),'');assert.equal(await count(),all);

  // Outside presses and Escape close without changing the filter.
  await press(ability.button);await press(page.locator('#starFilter legend'));
  assert.equal(await ability.panel.isVisible(),false);
  await press(ability.button);await press(skill.button);
  assert.equal(await ability.panel.isVisible(),false);assert.ok(await skill.panel.isVisible());
  await skill.search.press('Escape');
  assert.equal(await skill.panel.isVisible(),false);
  // Keyboard only.
  await skill.button.focus();await skill.button.press('ArrowDown');
  await skill.search.press('ArrowDown');await skill.search.press('ArrowDown');await skill.search.press('Enter');
  assert.equal(await skill.select.inputValue(),await skill.select.locator('option').nth(2).getAttribute('value'));
  assert.ok(await skill.button.evaluate(el=>el===document.activeElement));

  await page.mouse.move(0,0);
  for(const theme of ['light','dark']) {
   await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))).then(()=>Promise.allSettled(document.getAnimations().map(a=>a.finished))).then(()=>null);},theme);
   const looks=await page.evaluate(()=>{
    const pick=(selector)=>{const s=getComputedStyle(document.querySelector(selector));return {color:s.color,background:s.backgroundColor,font:s.fontSize};};
    return {button:pick('#skillEffectFilterButton'),native:pick('#talentConditionFilter + .filter-select-button'),caption:pick('#skillEffectFilterCaption'),nativeCaption:pick('label:has(#talentConditionFilter) > span')};
   });
   assert.equal(looks.button.font,looks.native.font,where+' '+theme);
   assert.equal(looks.button.background,looks.native.background,where+' '+theme+': matches the native selects');
   assert.equal(looks.caption.color,looks.nativeCaption.color,where+' '+theme+': captions match');
   assert.ok(contrast(looks.button.color,looks.button.background)>=4.5,where+' '+theme+': readable');
  }
  // The installed iOS app forces fields to 16px; the visible text must stay one size.
  await page.addStyleTag({content:'body.gt-app :is(input:not([type=checkbox]),select){font-size:max(16px,1em)}'});
  const sizes=await page.evaluate(()=>['specialFilter','skillTriggerFilter','talentConditionFilter','talentEffectFilter'].map(id=>'#'+id+' + .filter-select-button').concat('#skillEffectFilterButton','#abilityEffectFilterButton')
   .map(selector=>{const el=document.querySelector(selector);return getComputedStyle(el).fontSize+' '+el.offsetHeight;}));
  assert.equal(new Set(sizes).size,1,where+': all six dropdowns share one text size and height '+sizes);
  await page.locator('#talentConditionFilter').selectOption({index:1});
  assert.equal(await page.locator('#talentConditionFilter + .filter-select-button').innerText(),await page.locator('#talentConditionFilter').evaluate(el=>el.selectedOptions[0].textContent));
  await press(page.locator('#rangerResetBtn'));
  assert.equal(await page.locator('#talentConditionFilter + .filter-select-button').innerText(),await page.locator('#talentConditionFilter').evaluate(el=>el.options[0].textContent),where+': reset updates the face');
  await page.locator('#bottomPaginationSize').selectOption('30');
  assert.deepEqual(await page.locator('.pagination-bar .filter-select-button').allInnerTexts(),['30','30'],where+': both page bars stay in step');
  if(touch)assert.ok(await page.locator('.pagination-bar').evaluateAll(bars=>bars.length===2 && bars.every(bar=>[...bar.querySelectorAll('.pagination-info,button,.filter-select-button')].every(el=>parseFloat(getComputedStyle(el).fontSize)<=13))),where+': both page bars use the compact text');
  for(const width of touch?[320,375,430,720]:[721,768,1024,1200]) {
   await page.setViewportSize({width,height:900});
   for(const id of ['starFilter','typeFilter','elementFilter']) {
    const perRow=await page.locator('#'+id+' label').evaluateAll(labels=>labels.filter(el=>el.offsetTop===labels[0].offsetTop).length);
    assert.ok(perRow>=3,`${where} ${width}: ${id} has ${perRow} per row`);
    if(width<=430)assert.equal(perRow,3);
   }
   assert.ok(await page.locator('.ranger-filter-option').evaluateAll(labels=>labels.every(el=>el.scrollWidth<=el.clientWidth+1)),`${where} ${width}: icons fit`);
   for(const item of [skill,ability]) {
    await press(item.button);
    const box=await item.panel.boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width,`${where} ${width}: the open list stays on screen`);
    await press(item.button);
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${where} ${width}: no sideways scrolling`);
  }
  assert.deepEqual(errors,[]);await context.close();
 }
 try {
  await Promise.all([true,false].map(async touch=>{for(const locale of Object.keys(terms))await check(locale,touch);}));
  console.log('RANGER_FILTER_SELECT_OK four languages, touch and desktop, search, icons, keyboard, reset and three per row');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
