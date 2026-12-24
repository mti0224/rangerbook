/* The level slider of the Ranger page shows how far it has been moved, in both themes. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),base='https://slider.invalid';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
(async()=>{
  const browser=await chromium.launch({headless:true});
  try {for(const [width,theme] of [[1280,'light'],[390,'dark']]) {
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height:900}});
    await context.addInitScript(value=>localStorage.setItem('rangerbook-theme',value),theme);
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());if(url.origin!==base)return route.abort();
      let name=decodeURIComponent(url.pathname);if(name.endsWith('/'))name+='index.html';
      const file=path.join(root,name);
      return fs.existsSync(file)?route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
    });
    const page=await context.newPage();
    await page.goto(base+'/ranger/ranger/?detail=u1661e-ur2',{waitUntil:'domcontentloaded'});
    const slider=page.locator('#rangerLevelRange');await slider.waitFor();await slider.scrollIntoViewIfNeeded();
    // The filled track is painted behind the slider, so nothing may cover it.
    assert.deepEqual(await slider.evaluate(e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.backgroundImage,s.borderTopWidth];}),['rgba(0, 0, 0, 0)','none','0px']);
    const box=await slider.boundingBox(),y=box.y+box.height/2;
    for(const [x,level,progress] of [[box.x+box.width-1,'180','100%'],[box.x+1,'1','0%']]) {
      await page.mouse.move(box.x+box.width/2,y);await page.mouse.down();await page.mouse.move(x,y,{steps:4});await page.mouse.up();
      assert.equal(await slider.inputValue(),level);
      assert.equal(await page.locator('[data-ranger-level-control]').evaluate(e=>e.style.getPropertyValue('--level-progress')),progress);
    }
    await context.close();console.log('RANGER_LEVEL_SLIDER_OK',width,theme);
  }} finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
