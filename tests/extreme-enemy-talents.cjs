/* Extreme enemies list abilities, awakened abilities and main talents apart, on the enemy list and both stage routes; other enemies keep abilities only. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://talent.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const enemies=Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root,'res/v2/enemies/extreme.json'),'utf8')).enemies.map(enemy=>[enemy.enemyCode,enemy]));
const nameKeys=Object.fromEntries(JSON.parse(fs.readFileSync(path.join(root,'res/v2/abilities.json'),'utf8')).abilities.map(ability=>[ability.abilityCode,ability.nameKey]));
const sections={awakening:'[data-enemy-section="awakening"]',talents:'[data-enemy-section="talents"]'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 // Two languages at a time keeps the run short without crowding the machine.
 const run=async(locale,width)=>{
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height:900},deviceScaleFactor:process.env.SCREENSHOT_DIR?2:1});
  await context.addInitScript(([lang,theme])=>{localStorage.setItem('rangerbook-language',lang);localStorage.setItem('rangerbook-theme',theme);},[locale,width<500?'dark':'light']);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
   let file=path.join(root,name),status=200;
   if(!fs.existsSync(file)){status=404;file=path.join(root,'404.html');if(route.request().resourceType()!=='document')return route.fulfill({status,body:''});}
   return route.fulfill({status,contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
  const check=async(modal,where)=>{
   const code=(await page.locator(modal+' h2').first().textContent()).trim(),enemy=enemies[code];
   assert.ok(enemy,where+': '+code+' is an Extreme enemy');
   const text=await page.evaluate(([unit,nameKeys])=>{
    const say=ref=>ref?window.RangerbookV2.render(ref,window.RangerbookV2.locale):'';
    const ability=code=>say(nameKeys[code]),major=unit.talents.major;
    return {abilities:unit.abilityCodes.map(ability),awakening:unit.awakeningAbilities.map(item=>ability(item.abilityCode)),
     talent:[say(major.activationConditionKey),...major.effects.map(item=>say(item.localizedEffect)),major.activationChancePercent+'%'],
     boosts:unit.talents.enhancements.map(item=>say(item.localizedEffect)),titles:['能力','覺醒能力','才能','主要才能'].map(word=>window.RangerbookI18n.uiText(word))};
   },[enemy,nameKeys]);
   const clean=value=>value.replace(/\\+n/g,' ').replace(/\s+/g,' ').trim();
   await page.waitForFunction(([selector,want])=>document.querySelector(selector)?.textContent.trim()===want,[modal+' '+sections.talents+' h3',text.titles[2]]);
   const cards=await page.locator(modal+' .detail-section').evaluateAll(list=>list.map(item=>({title:item.querySelector('h3').textContent.trim(),names:[...item.querySelectorAll('.ranger-ability-card h4')].map(x=>x.textContent)})));
   const normal=list=>list.map(clean),[abilities,awakening,talents]=cards.slice(-3);
   assert.deepEqual([abilities.title,awakening.title,talents.title],text.titles.slice(0,3),where+': three sections in order');
   assert.deepEqual(normal(abilities.names),normal(text.abilities),where+': abilities only');
   assert.deepEqual(normal(awakening.names),normal(text.awakening),where+': awakened abilities only');
   assert.deepEqual(normal(talents.names),[text.titles[3]],where+': main talent only');
   const shown=clean(await page.locator(modal+' '+sections.talents).textContent());
   for(const part of text.talent){assert.ok(part,where+': talent text is translated');assert.ok(shown.includes(clean(part)),where+': '+part+' in '+shown);}
   assert.ok(!shown.includes('undefined'),where+': missing descriptions are left out');
   for(const part of text.boosts)assert.ok(!shown.includes(clean(part)),where+': enhancement talents stay out');
   if(locale==='en'||locale==='th')assert.ok(!/[\u4e00-\u9fff]/.test(shown),where+': '+shown);
   const overflow=await page.locator(modal).evaluate(item=>item.scrollWidth-item.clientWidth);
   assert.ok(overflow<=1,where+': no sideways overflow '+overflow);
   if(process.env.SCREENSHOT_DIR){await page.setViewportSize({width,height:3600});await page.locator(modal).screenshot({path:path.join(process.env.SCREENSHOT_DIR,where.replace(/\W+/g,'-')+'.png')});await page.setViewportSize({width,height:900});}
   return text;
  };
  await page.goto(base+'/mainstage/extreme/enemy/',{waitUntil:'domcontentloaded'});
  await page.locator('.enemy-card').first().click();
  const words=await check('#enemyModalContent',[locale,width,'list'].join(' '));
  await page.keyboard.press('Escape');
  // The search box matches the Chinese source text, as on every enemy page.
  if(locale==='zh-Hant'){const total=await page.locator('#enemyResultCount').textContent();
  await page.locator('#enemySearchInput').fill(words.talent[0]);
  assert.equal(await page.locator('#enemyResultCount').textContent(),total,locale+': every enemy matches its talent condition');
  await page.locator('#enemySearchInput').fill('');}
  // Awakened abilities stay in the ability filter.
  const filters=await page.locator('#abilityFilter option').allTextContents();
  assert.ok(filters.some(name=>name.trim()===words.awakening[0].trim()),locale+': awakened ability filter '+words.awakening[0]);
  for(const [route,name] of [['/mainstage/extreme/stage/?stage=hs1','stage'],['/mainstage/extreme/stage/es1','route']]){
   await page.goto(base+route,{waitUntil:'domcontentloaded'});
   await page.locator('.hs-line-detail-btn').first().click();
   await check('#hsEnemyLineModalContent',[locale,width,name].join(' '));
  }
  if(locale==='zh-Hant'){
   await page.goto(base+'/mainstage/hard/enemy/',{waitUntil:'domcontentloaded'});
   await page.locator('.enemy-card').first().click();
   await page.locator('#enemyModalContent .ranger-ability-card').first().waitFor();
   assert.equal(await page.locator('#enemyModalContent [data-enemy-section]').count(),0,'Hard enemies keep abilities only');
  }
  assert.deepEqual(errors,[],locale+' '+width);
  await context.close();
 };
 for(const width of [1200,375])for(const pair of [['zh-Hant','en'],['jp','th']])await Promise.all(pair.map(locale=>run(locale,width)));
 await browser.close();
 console.log('Extreme enemy talents passed');
})().catch(error=>{console.error(error);process.exit(1);});
