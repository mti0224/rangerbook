/* Tier list maker: access, placing, badges, dragging, saving and the exported PNG. Real Ranger data, synthetic accounts.
   QA_SHOTS=<dir> saves screenshots; QA_RES=<rangerbook_res checkout> shows the real portraits in them. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),base='https://tier-test.invalid',{QA_SHOTS:shots,QA_RES:res}=process.env;
const labels=new Map(JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json'),'utf8')).map(row=>[row.key,row]));
const copy=(key,locale='zh-Hant')=>labels.get('UI:'+key)[locale==='zh-Hant'?'zh_TW':locale];
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const icon=fs.readFileSync(path.join(root,'assets/main_icon/icon.png'));
async function open(browser,{locale='zh-Hant',role='admin',signedIn=true,width=1280,theme='light',touch=false,stored,broken=false,extra={}}={}){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:touch,isMobile:touch,serviceWorkers:'block',deviceScaleFactor:shots?2:1}),errors=[];
 await context.addInitScript(([l,v,s])=>{
  localStorage.setItem('rangerbook-language',l);localStorage.setItem('rangerbook-theme',v);
  if(s&&!localStorage.getItem('rangerbook-tier-list'))localStorage.setItem('rangerbook-tier-list',s);
 },[locale,theme,stored&&(typeof stored==='string'?stored:JSON.stringify(stored))]);
 const cors={'access-control-allow-origin':base,'access-control-allow-credentials':'true'};
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===base){
   const file=path.join(root,decodeURIComponent(url.pathname).replace(/\/$/,'/index.html')),found=fs.existsSync(file)&&fs.statSync(file).isFile();
   return route.fulfill({status:found?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:found?fs.readFileSync(file):''});
  }
  if(url.pathname==='/auth/me')return route.fulfill({headers:cors,json:signedIn?{logged_in:true,account:'qa',role,...extra}:{logged_in:false,role:'user'}});
  if(/^(?:res\.warmycat\.com|raw\.githubusercontent\.com|rangers\.lerico\.net)$/.test(url.hostname)){
   if(broken&&/portrait\.png$/.test(url.pathname))return route.fulfill({status:404,headers:{'access-control-allow-origin':'*'}});
   const file=res&&path.join(res,decodeURIComponent(url.pathname).replace(/^\/mti0224\/rangerbook_res\/main/,''));
   return route.fulfill({contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:file&&fs.existsSync(file)?fs.readFileSync(file):icon});
  }
  return route.abort();
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/tier-list/',{waitUntil:'domcontentloaded'});
 return {context,page,errors};
}
const saved=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('rangerbook-tier-list')));
const codes=async(page,tier)=>(await saved(page)).tiers[tier].items.map(item=>item.code);
const shot=(page,name,options={})=>shots&&page.screenshot({path:path.join(shots,name+'.png'),...options});
const centre=async locator=>{const box=await locator.boundingBox();return [box.x+box.width/2,box.y+box.height/2];};
const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  // Only a completed admin sign-in opens the page.
  for(const [options,key] of [[{signedIn:false},'member.loginRequired'],[{role:'user'},'tierList.adminOnly'],[{role:'tester',extra:{youtuber:true}},'tierList.adminOnly']]){
   const {context,page}=await open(browser,options);
   await page.waitForFunction(text=>document.querySelector('#tlGate').textContent===text,copy(key));
   assert.equal(await page.locator('#tierList').isVisible(),false);
   assert.equal(await page.locator('.gt-sidebar a[href="/tier-list/"]').evaluate(a=>a.hidden),true);
   await context.close();
  }
  const all=JSON.parse(fs.readFileSync(path.join(root,'res/v2/fast/units.json'),'utf8'));
  const names=new Map(all.locales.map(row=>[row.key,row.zh_TW])),nine=all.rangers.filter(row=>row.starGrade===9);
  const nft=nine.find(row=>names.get(row.nameKey).includes('[T]')&&row.elementType!=='NONE').rangerCode;
  {
   const {context,page,errors}=await open(browser,{role:'super_admin'});
   await page.locator('#tierList').waitFor();
   assert.equal(await page.locator('.gt-sidebar a[href="/tier-list/"]').evaluate(a=>!a.hidden&&a.getAttribute('aria-current')==='page'),true);
   assert.deepEqual(await page.locator('.tl-label').allTextContents(),['S++','S+','S','S-','A+','A','A-','B+','B','B-','C']);
   const pool=page.locator('#tlPool .tl-tile');
   assert.equal(await pool.count(),120);
   // A press in the pool adds to the chosen tier, and the same Ranger may be placed twice.
   const first=await pool.nth(0).getAttribute('data-code'),second=await pool.nth(1).getAttribute('data-code');
   await pool.nth(0).click();await pool.nth(1).click();
   await page.locator('#tlTargets input').nth(2).check();
   await pool.nth(0).click();
   assert.deepEqual([await codes(page,0),await codes(page,2)],[[first,second],[first]]);
   assert.equal(await pool.nth(0).locator('.tl-count').textContent(),'×2');
   // Mouse dragging: reorder, to another tier, from the pool, and back to the pool to remove.
   const drag=async(from,to,dx=0)=>{const [a,b]=await centre(from),[x,y]=await centre(to);await page.mouse.move(a,b);await page.mouse.down();await page.mouse.move(a+10,b,{steps:2});await page.mouse.move(x+dx,y,{steps:4});await page.mouse.up();};
   const items=tier=>page.locator('.tl-row').nth(tier).locator('.tl-tile');
   await page.evaluate(()=>document.querySelectorAll('.tl-row')[1].scrollIntoView({block:'center',behavior:'instant'}));
   await drag(items(0).nth(1),items(0).nth(0),-20);
   assert.deepEqual(await codes(page,0),[second,first]);
   await drag(items(0).nth(0),items(2).nth(0),20);
   assert.deepEqual([await codes(page,0),await codes(page,2)],[[first],[first,second]]);
   assert.equal(await page.locator('#tlDialog').isVisible(),false,'a drop is not a press');
   await page.locator('.tl-row').nth(10).scrollIntoViewIfNeeded();
   await page.evaluate(()=>{const row=document.querySelectorAll('.tl-row')[10];scrollTo({top:row.getBoundingClientRect().top+scrollY-120,behavior:'instant'});});
   await drag(pool.nth(2),page.locator('.tl-row').nth(10).locator('.tl-items'));
   assert.deepEqual(await codes(page,10),[await pool.nth(2).getAttribute('data-code')]);
   await drag(items(10).nth(0),pool.nth(4));
   assert.deepEqual(await codes(page,10),[]);
   // Search accepts any language and the code; NFT Rangers get their badge at once.
   await page.locator('#tlSearch').fill(nft);
   assert.ok(await pool.count()<5);
   await page.locator(`#tlPool [data-code="${nft}"]`).click();
   assert.equal((await saved(page)).tiers[2].items[2].nft,true);
   await page.locator('#tlSearch').fill('zzzz');
   assert.equal(await page.locator('#tlPoolEmpty').isVisible(),true);
   await page.locator('#tlSearch').fill('');
   await page.locator('#tlHidePlaced').check();
   assert.equal(await page.locator(`#tlPool [data-code="${first}"]`).count(),0);
   await page.locator('#tlHidePlaced').uncheck();
   // Badges, tier and removal of one Ranger.
   await items(2).nth(2).click();
   await page.locator('[name=tlAbility]').nth(1).check();
   await page.locator('[data-badge=element]').check();
   assert.equal(await items(2).nth(2).locator('.tl-badge').count(),3);
   await shot(page,'ranger-dialog');
   await page.locator('#tlDialog [data-tier]').evaluate(select=>{select.value='3';select.dispatchEvent(new Event('change',{bubbles:true}));});
   assert.deepEqual(await codes(page,3),[nft]);
   await page.locator('[data-copy]').click();
   assert.deepEqual(await codes(page,3),[nft,nft]);
   await items(3).nth(1).click();await page.locator('[data-remove]').click();
   assert.deepEqual(await codes(page,3),[nft]);
   // Tiers: rename, colour, order, add and delete (which asks first).
   await page.locator('.tl-label').nth(2).click();
   await page.locator('[data-name]').fill('<b>神</b>');
   await page.locator('[data-color]').fill('#102030');
   await page.locator('[data-move="-1"]').click();
   await page.locator('#tlDialogClose').click();
   assert.deepEqual((await saved(page)).tiers.slice(0,3).map(tier=>tier.name),['S++','<b>神</b>','S+']);
   assert.equal(await page.locator('.tl-label').nth(1).textContent(),'<b>神</b>');
   assert.equal(await page.locator('#tlTargets input').nth(1).isChecked(),true,'the chosen tier moves along');
   await page.locator('#tlAddTier').click();
   await page.locator('[data-delete]').click();
   assert.equal((await saved(page)).tiers.length,12);
   await page.locator('[data-delete]').click();
   assert.equal((await saved(page)).tiers.length,11);
   // Title and picture are kept after a reload, like everything else.
   await page.locator('#tlTitle').fill('2027.1月版');
   await page.locator('#tlPictureFile').setInputFiles(path.join(root,'assets/main_icon/icon.png'));
   await page.locator('.tl-head img').waitFor();
   const before=await saved(page);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#tierList').waitFor();
   assert.equal(await page.locator('.tl-head strong').textContent(),'2027.1月版');
   assert.equal(await page.locator('.tl-board .tl-tile').count(),before.tiers.reduce((n,tier)=>n+tier.items.length,0));
   // The exported PNG is complete and has the expected size: eleven columns, one line for each tier.
   await page.locator('#tlExport').click();
   await page.locator('.tl-result').waitFor();
   assert.deepEqual(await page.locator('.tl-result').evaluate(async image=>{await image.decode();return [image.naturalWidth,image.naturalHeight];}),[166+4+11*124,170+11*128+20]);
   assert.equal(await page.locator('#tlStatus').textContent(),'');
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.tl-dialog a[download]').click()]);
   assert.equal(await download.failure(),null);
   assert.equal(await page.locator('.tl-dialog a[download]').getAttribute('download'),'2027.1月版.png'); // The saved name depends on the system locale.
   await page.locator('#tlDialogClose').click();
   await page.locator('#tlClear').click();await page.locator('#tlClear').click();
   assert.equal((await saved(page)).tiers.every(tier=>!tier.items.length),true);
   assert.deepEqual(errors,[]);
   await context.close();
  }
  // Damaged or unknown stored content never stops the page; missing portraits are reported.
  {
   const {context,page,errors}=await open(browser,{broken:true,stored:{title:5,titleColor:'red;x',picture:'javascript:1',columns:99,tiers:[{name:'A',color:'url(x)',items:[{code:'u0-none'},null,{code:nft,ability:'../x.png"',nft:1}]}]}});
   await page.locator('.tl-board .tl-tile').waitFor();
   assert.equal(await page.locator('.tl-board .tl-tile').count(),1);
   await page.locator('#tlExport').click();
   await page.waitForFunction(text=>document.querySelector('#tlStatus').textContent===text,copy('tierList.missing').replace('%N1','1'));
   assert.deepEqual(errors,[]);
   await context.close();
  }
  // Four languages on a desktop and a phone; a long press drags on touch screens.
  const order=[...nine].reverse(),sample={title:'2027.1月版',titleColor:'#ff0000',columns:11,tiers:[['S++','#ff7f7f',14],['S+','#ffbf7f',9],['S','#ffdf7f',12],['A','#7fff7f',5],['B','#7f7fff',3]].map(([name,color,count],t)=>({name,color,items:Array.from({length:count},(_,i)=>({code:order[t*14+i].rangerCode,element:i%5===0,nft:i===3,ability:i%4===0?'ab223_guts_icon.png':''}))}))};
  await Promise.all(['zh-Hant','en','th','jp'].flatMap(locale=>[[1280,'light'],[390,'dark']].map(async([width,theme])=>{
   const touch=width<700,{context,page,errors}=await open(browser,{locale,width,theme,touch,stored:sample}),where=locale+' '+width;
   await page.locator('#tierList').waitFor();
   await page.waitForFunction(text=>document.querySelector('h1').textContent===text,copy('nav.tierList',locale));
   assert.equal(await page.locator('#tlClear').textContent(),copy('tierList.clear',locale),where);
   assert.equal(await fits(page),true,where+' overflows');
   const leftovers=await page.evaluate(()=>document.body.innerText.match(/(?:tierList|simulator|copy|tag)\.[\w.]+|undefined/g));
   assert.equal(leftovers,null,where);
   await page.waitForTimeout(shots?1500:0);
   await shot(page,`${locale}-${width}`,{fullPage:true});
   if(touch&&locale==='zh-Hant'){
    await page.evaluate(()=>document.querySelector('#tlBoard').scrollIntoView({block:'center',behavior:'instant'}));
    const from=page.locator('.tl-row').nth(3).locator('.tl-tile').nth(0),[a,b]=await centre(from),[x,y]=await centre(page.locator('.tl-row').nth(4).locator('.tl-tile').nth(0));
    const code=(await codes(page,3))[0],client=await context.newCDPSession(page),send=(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    await send('touchStart',[{x:a,y:b}]);await page.waitForTimeout(500);
    await send('touchMove',[{x:(a+x)/2,y:(b+y)/2}]);await send('touchMove',[{x:x-15,y}]);await send('touchEnd',[]);
    assert.equal((await codes(page,4))[0],code,'a long press drags');
   }
   if(shots&&locale==='zh-Hant'&&!touch){
    await page.locator('#tlExport').click();await page.locator('.tl-result').waitFor();
    fs.writeFileSync(path.join(shots,'export.png'),Buffer.from(await page.locator('.tl-result').evaluate(async image=>{const bytes=new Uint8Array(await (await fetch(image.src)).arrayBuffer());let text='';for(const byte of bytes)text+=String.fromCharCode(byte);return btoa(text);}),'base64'));
   }
   assert.deepEqual(errors,[],where);
   await context.close();
  })));
  console.log('TIER_LIST_OK');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
