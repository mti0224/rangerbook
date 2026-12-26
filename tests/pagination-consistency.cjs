/* Every list page shows the same compact page bars, above and below the list. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://pagination.invalid';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6oAAAAABJRU5ErkJggg==','base64');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const pages=['ranger/ranger','gear','ranger/ranking','hsEnemy','adventEnemy','infEnemy','eventStageEnemy','endless/enemy','labyrinth/enemy','mainstage/hard/enemy','mainstage/extreme/enemy'];
const bars=page=>page.locator('.pagination-bar').evaluateAll(all=>all.map(bar=>({hidden:bar.hidden,
 fonts:[...new Set([...bar.querySelectorAll('.pagination-info,.pagination-size span,.filter-select-button,.pagination-ellipsis,button')].map(el=>parseFloat(getComputedStyle(el).fontSize)))].sort(),
 heights:[...new Set([...bar.querySelectorAll('.filter-select-button,button')].map(el=>Math.round(el.getBoundingClientRect().height)))],
 fits:bar.scrollWidth<=bar.clientWidth+1,size:bar.querySelector('.filter-select-button')?.textContent})));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const run=async(locale,name)=>{
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:1200,height:900}}),errors=[];
  await context.addInitScript(lang=>localStorage.setItem('rangerbook-language',lang),locale);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.request().resourceType()==='image'?route.fulfill({contentType:'image/png',body:png}):route.abort();
   let file=decodeURIComponent(url.pathname).slice(1);if(file.endsWith('/'))file+='index.html';
   if(!fs.existsSync(path.join(root,file)))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(path.join(root,file))});
  });
  const page=await context.newPage(),where=`${locale} ${name}`;
  page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}/${name}/`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>{const all=[...document.querySelectorAll('.pagination-bar')];return all.length===2 && all.every(bar=>!bar.hidden && bar.querySelector('.pagination-info').textContent && bar.querySelector('.filter-select-button'));});
  for(const [width,fonts] of [[1200,[13.6]],[375,[12.48,12.8]]]) {
   await page.setViewportSize({width,height:900});
   // Reduced motion still gives every property a .01ms transition, so sizes settle on the next frame.
   await page.evaluate(()=>{document.body.offsetHeight;return Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{})));});
   const all=await bars(page);
   for(const bar of all)assert.deepEqual({fonts:bar.fonts,heights:bar.heights,fits:bar.fits},{fonts,heights:[40],fits:true},`${where} ${width}: compact page bar`);
  }
  // The installed iOS app keeps selects at 16px, which must not show.
  await page.addStyleTag({content:'body.gt-app select{font-size:16px!important}'});
  assert.deepEqual((await bars(page)).map(bar=>bar.fonts),[[12.48,12.8],[12.48,12.8]],`${where}: installed app`);
  // Each size menu updates both bars.
  for(const [id,size] of [['bottomPaginationSize','30'],['paginationSize','120']]) {
   await page.locator('#'+id).selectOption(size);
   await page.waitForFunction(value=>[...document.querySelectorAll('.pagination-bar .filter-select-button')].every(el=>el.textContent===value),size);
  }
  assert.deepEqual(errors,[],where);
  await context.close();
 };
 try {
  const jobs=['zh-Hant','en','th','jp'].flatMap(locale=>pages.map(name=>[locale,name]));
  await Promise.all([0,1,2,3].map(async()=>{while(jobs.length)await run(...jobs.shift());}));
  console.log('PAGINATION_OK',pages.length,'pages, four languages, desktop, phone and installed app');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
