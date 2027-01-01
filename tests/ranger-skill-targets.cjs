/* One "cannot affect" column in the Ranger skill table, checked against the published V2 data in every language. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://skill-targets.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const rangers=JSON.parse(fs.readFileSync(path.join(root,'res/v2/rangers.json'),'utf8')).rangers;
const targets=['events','guardian','colossus'];
const words={
 'zh-Hant':{header:'無法作用的對象',events:'活動關卡(跑跑)',guardian:'公會守護者',colossus:'超重量級Ranger',separator:'、'},
 en:{header:'Cannot Affect',events:'Event Stages',guardian:'Guild Guardian',colossus:'Super Giant Rangers',separator:', '},
 jp:{header:'適用対象外',events:'イベントステージ',guardian:'ギルドガーディアン',colossus:'超ド級レンジャー',separator:'、'},
 th:{header:'ใช้ไม่ได้กับ',events:'สเตจอีเว้นท์',guardian:'ผู้พิทักษ์กิลด์',colossus:'เรนเจอร์ไซส์ยักษ์',separator:', '}
};
const blocked=effect=>targets.filter(target=>effect.availableIn[target]===false);
const effectsOf=ranger=>ranger.skillSet.flatMap(skill=>skill.effects);
// One Ranger with a mix of restricted and unrestricted effects, one with all three restrictions.
const mixed=rangers.find(r=>effectsOf(r).some(e=>!blocked(e).length) && effectsOf(r).some(e=>blocked(e).length));
const full=rangers.find(r=>effectsOf(r).some(e=>blocked(e).length===3));
assert.ok(mixed && full,'The published data must cover restricted and unrestricted effects');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [locale,word] of Object.entries(words)) for(const width of [1200,375]) {
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/'))name+='index.html';
   const file=path.join(root,name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
  for(const ranger of [mixed,full]) {
   const where=[locale,width,ranger.rangerCode].join(' ');
   await page.goto(base+'/ranger/ranger/?detail='+encodeURIComponent(ranger.rangerCode),{waitUntil:'domcontentloaded'});
   await page.locator('.skill-effect-table').first().waitFor();
   await page.waitForFunction(text=>document.querySelector('.skill-effect-table thead th:last-child').textContent===text,word.header);
   const tables=await page.locator('.skill-effect-table').evaluateAll(list=>list.map(table=>({
    heads:table.querySelectorAll('thead th').length,
    cells:[...table.querySelectorAll('tbody tr')].map(row=>[row.children.length,row.lastElementChild.textContent])})));
   assert.ok(tables.every(table=>table.heads===5 && table.cells.every(([count])=>count===5)),where+': five columns');
   assert.deepEqual(tables.flatMap(table=>table.cells.map(([,text])=>text)),
    effectsOf(ranger).map(effect=>blocked(effect).map(target=>word[target]).join(word.separator) || '-'),where);
   if(process.env.SCREENSHOT_DIR)await page.locator('.ranger-skill-card').first().screenshot({path:path.join(process.env.SCREENSHOT_DIR,where.replaceAll(' ','-')+'.png')});
  }
  assert.deepEqual(errors,[],locale+' '+width);
  await context.close();
 }
 await browser.close();
 console.log('Ranger skill target column passed');
})().catch(error=>{console.error(error);process.exit(1);});
