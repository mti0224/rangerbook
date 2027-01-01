/* Tabs and phone layout of the Ranger and equipment detail pages, checked against the published V2 data in every language. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://detail-mobile.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
const rangers=read('res/v2/rangers.json').rangers,gear=read('res/v2/equipment.json').equipment;
const labels=Object.fromEntries(read('assets/locales/sitewide-overrides.json').map(row=>[row.key,row]));
const rangerTitle=read('res/v2/locales/ui.json').find(row=>row.key==='UI:copy.ranger.details');
const fields={'zh-Hant':'zh_TW',en:'en',jp:'jp',th:'th'};
const tabs=['skills','abilities','awakening','talents','animation'];
const gearTabs={effects:['基本效果','高級效果'],skillplus:['Skill+'],specplus:['Spec+'],similar:['相似的裝備']};
// The fullest records exercise every section.
const ranger=rangers.filter(r=>r.awakeningAbilities?.length && r.talents && r.skillSet.length>1)
 .sort((a,b)=>b.skillSet.flatMap(s=>s.effects).length-a.skillSet.flatMap(s=>s.effects).length)[0].rangerCode;
const equip=gear.find(g=>g.specPlus && g.skillPlus.length && g.highLevelOptions && !/test/.test(g.equipCode)).equipCode;
// Records without some of the sections, whose tabs must not appear.
const bare=rangers.find(r=>!r.skillSet.length && !r.awakeningAbilities?.length && !r.talents && r.abilityCodes?.length)?.rangerCode;
const plain=rangers.find(r=>r.skillSet.length && !r.abilityCodes?.length && !r.awakeningAbilities?.length && !r.talents).rangerCode;
const bareEquip=gear.find(g=>!g.specPlus && !g.skillPlus.length && !g.highLevelOptions && g.normalOptions && !/test/.test(g.equipCode)).equipCode;
const overflow=()=>({
 page:document.documentElement.scrollWidth-innerWidth,
 cut:[...document.querySelectorAll('.table-scroll,.detail-tabs,.detail-tabs button,.ranger-stat,main td,main th')]
  .filter(node=>node.offsetWidth && node.scrollWidth>node.clientWidth+1).map(node=>node.className+' '+node.textContent.trim().slice(0,40))
});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 await Promise.all(Object.entries(fields).map(async([locale,field])=>{
  for(const width of [360,390,1200]) {
   const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height:844}});
   await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
   await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
    let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
    const file=path.join(root,name);
    if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
   });
   const page=await context.newPage(),errors=[],where=locale+' '+width,phone=width<=620;
   page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));

   await page.goto(base+'/ranger/ranger/?detail='+encodeURIComponent(ranger),{waitUntil:'domcontentloaded'});
   await page.locator('.ranger-animation-section').waitFor({state:'attached'});
   const bar=page.locator('.detail-tabs');
   assert.equal(await bar.isVisible(),true,where+': tabs at every width');
   assert.equal(await page.locator('.page-title h1').textContent(),rangerTitle[field],where+': banner title');
   const banner=await page.locator('.page-title').evaluate(node=>node.offsetHeight);
   assert.ok(phone ? banner>0 && banner<=130 : banner>130,where+': banner height '+banner);
   const panels=()=>page.evaluate(()=>[...document.querySelectorAll('[data-detail-panel],.ranger-animation-section')]
    .filter(node=>node.offsetHeight).map(node=>node.dataset.detailPanel||'animation'));
   if(phone)assert.equal(await page.locator('.ranger-stat-grid').first().evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),3,where+': popup rules stay out of the page');
   {
    assert.deepEqual(await bar.locator('button').allTextContents(),tabs.map(id=>labels['UI:site.detail.tab.'+id][field]),where);
    for(const id of tabs) {
     await bar.locator(`[data-detail-tab-id="${id}"]`).click();
     assert.deepEqual(await panels(),[id],where+': only the chosen section shows');
     assert.equal(await bar.locator('[aria-selected="true"]').getAttribute('data-detail-tab-id'),id);
     const found=await page.evaluate(overflow);
     assert.ok(found.page<=0,where+' '+id+': page scrolls sideways');
     if(phone)assert.deepEqual(found.cut,[],where+' '+id);
    }
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await panels(),['skills'],where+': arrow keys wrap around');
   }
   if(phone) {
    assert.equal(await page.locator('.ability-effect-table thead').first().evaluate(node=>node.querySelectorAll('th').length),5);
    const widths=await page.locator('.ranger-skill-card .ranger-icon-title').first().evaluate(node=>{
     node.querySelector('.small-icon')?.remove();return [node.clientWidth,node.firstElementChild.offsetWidth];});
    assert.equal(widths[1],widths[0],where+': a missing icon leaves the row to the text');
   }

   await page.goto(base+'/gear/?detail='+encodeURIComponent(equip),{waitUntil:'domcontentloaded'});
   await page.locator('.gear-detail-head').waitFor();
   assert.equal(await page.locator('.page-title h1').textContent(),labels['UI:site.gear.detailTitle'][field],where+': equipment banner title');
   const shown=()=>page.evaluate(()=>[...document.querySelectorAll('#gearModalContent [data-gear-section]')].filter(node=>node.offsetHeight).map(node=>node.dataset.gearSection));
   assert.deepEqual(await bar.locator('button').allTextContents(),Object.keys(gearTabs).map(id=>labels['UI:site.detail.tab.'+id][field]),where);
   assert.deepEqual(await shown(),gearTabs.effects,where+': equipment opens on its effects');
   for(const id of ['similar','specplus','skillplus']) {
    await bar.locator(`[data-detail-tab-id="${id}"]`).click();
    assert.deepEqual(await shown(),gearTabs[id],where+' '+id);
    const found=await page.evaluate(overflow);
    assert.ok(found.page<=0,where+' '+id+': page scrolls sideways');
    if(phone)assert.deepEqual(found.cut,[],where+' '+id);
   }
   // Changing a level redraws its section, which stays the only one shown.
   await page.locator('[data-gear-section="Skill+"] select').first().selectOption({index:1});
   assert.deepEqual(await shown(),gearTabs.skillplus,where+': a new level keeps the tab');
   await bar.locator('[data-detail-tab-id="effects"]').click();
   if(phone) {
    await page.locator('.gear-advanced-switchable-summary').click();
    const found=await page.evaluate(overflow);
    assert.ok(found.page<=0,where+' equipment: page scrolls sideways');
    assert.deepEqual(found.cut,[],where+' equipment');
    await bar.locator('[data-detail-tab-id="skillplus"]').click();
    await page.locator('.gear-skillplus-ranger-summary').click();
    await page.locator('.gear-skillplus-ranger-card').first().waitFor();
    const list=await page.evaluate(()=>{
     const cards=[...document.querySelectorAll('.gear-skillplus-ranger-card')],tops=cards.map(node=>node.getBoundingClientRect().top);
     return {perRow:tops.filter(top=>top===tops[0]).length,total:cards.length,
      filters:[...document.querySelectorAll('.gear-skillplus-ranger-filters .filter-select-button')].map(node=>node.offsetHeight),
      aligned:[...document.querySelectorAll('#gearModalContent td')].every(node=>getComputedStyle(node).verticalAlign==='middle')};});
    assert.equal(list.perRow,Math.min(5,list.total),where+': five Rangers per row');
    assert.ok(list.filters.length===3 && list.filters.every(height=>height<=36),where+': compact filters '+list.filters);
    assert.ok(list.aligned,where+': equipment cells are centred');
    const type=page.locator('.gear-skillplus-ranger-filters select').nth(1);
    await type.selectOption({index:1});
    assert.equal(await page.locator('.gear-skillplus-ranger-filters .filter-select-text').nth(1).textContent(),await type.evaluate(node=>node.selectedOptions[0].textContent));
    assert.ok(await page.locator('.gear-skillplus-ranger-card[hidden]').count()<list.total);
    await bar.locator('[data-detail-tab-id="effects"]').click();
    const [basic,high]=await page.locator('[data-gear-section]').evaluateAll(list=>list.slice(0,2).map(node=>node.getBoundingClientRect().toJSON()));
    assert.ok(high.top>=basic.bottom && Math.abs(high.width-basic.width)<1,where+': basic and high-level options are stacked');
   }

   // Empty sections have no tab. Only a loaded index without the Ranger hides the animation.
   const ids=()=>bar.locator('button').evaluateAll(list=>list.map(node=>node.dataset.detailTabId));
   for(const [id,expected] of [[plain,['skills']],[bare,['abilities']]].filter(([id])=>id)) {
    await page.goto(base+'/ranger/ranger/?detail='+encodeURIComponent(id),{waitUntil:'domcontentloaded'});
    await page.locator('.ranger-animation-section').waitFor({state:'attached'});
    assert.deepEqual(await ids(),[...expected,'animation'],where+' '+id+': a failed index keeps the animation tab');
    assert.deepEqual(await panels(),expected,where+' '+id+': opens on the first tab left');
   }
   const index=/\/animation_meta\/index\.json/;
   await page.route(index,route=>route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{"units":{}}'}));
   await page.goto(base+'/ranger/ranger/?detail='+encodeURIComponent(plain),{waitUntil:'domcontentloaded'});
   await page.locator('[data-detail-tab-id="animation"]').waitFor({state:'detached'});
   await bar.waitFor();
   assert.deepEqual(await ids(),['skills'],where+': no animation, no tab');
   await page.goto(base+'/gear/?detail='+encodeURIComponent(bareEquip),{waitUntil:'domcontentloaded'});
   await bar.waitFor();
   const gearIds=await ids();
   assert.deepEqual(gearIds.filter(id=>id!=='similar'),['effects'],where+': empty equipment sections have no tab');
   assert.equal(gearIds.includes('similar'),await page.locator('.gear-similar-card').count()>0,where+': similar tab follows its cards');
   assert.deepEqual(errors,[],where);
   await context.close();
  }
 }));
 await browser.close();
 console.log('Detail pages passed');
})().catch(error=>{console.error(error);process.exit(1);});
