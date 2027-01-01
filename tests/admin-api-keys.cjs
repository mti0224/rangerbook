/* API key page for the owner. The API is a small stand-in; no production traffic.
   QA_API=http://127.0.0.1:port sends the calls to a local copy of the real API instead. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://keys.invalid',API='https://rangerbook-auth.warmycat.com';
const labels=new Map(JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json'),'utf8')).map(row=>[row.key,row]));
const copy=(key,locale)=>labels.get('UI:member.'+key)[locale==='zh-Hant'?'zh_TW':locale];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const shots=process.env.QA_SCREENSHOTS,name='<img src=x onerror="window.hacked=1">';

function fakeApi(){
 let items=[],id=0;
 return (method,p,body)=>{
  if(!p.startsWith('/super-admin/api-keys'))return [200,{items:[],resourceTimestamp:'-',totalRecordedBatches:0}];
  const [,,,key,action]=p.split('/'),item=items.find(x=>x.id===key);
  if(method==='GET')return [200,{items}];
  if(!key){
   if(items.some(x=>x.name===body.name))return [409,{detail:'member.apiKeyNameTaken'}];
   items=[{id:'k'+(++id),...body,enabled:true,created:'2027-01-01T05:00:00+00:00',lastUsed:null,today:0,total:0},...items];
   return [200,{key:'rb_secret'+id,items}];
  }
  if(action==='delete')items=items.filter(x=>x!==item);else Object.assign(item,body,{today:3,total:12,lastUsed:'2027-01-01T05:10:00+00:00'});
  return [200,{items}];
 };
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const open=async(role,locale,width,theme,errors,calls)=>{
  const answer=fakeApi(),context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:shots?2:1,serviceWorkers:'block',reducedMotion:'reduce'});
  await context.addInitScript(({locale,theme})=>{localStorage.setItem('rangerbook-language',locale);localStorage.setItem('rangerbook-theme',theme);
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});},{locale,theme});
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin===base){
    const file=path.join(root,decodeURIComponent(url.pathname).replace(/\/$/,'/index.html')),found=fs.existsSync(file)&&fs.statSync(file).isFile();
    return route.fulfill({status:found?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:found?fs.readFileSync(file):''});
   }
   if(url.origin!==API)return route.abort();
   const headers={'access-control-allow-origin':base,'access-control-allow-credentials':'true','access-control-allow-headers':'content-type'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(url.pathname==='/auth/me')return route.fulfill({headers,json:{logged_in:true,account:'login-'+role,role}});
   calls.push(url.pathname);
   if(process.env.QA_API&&url.pathname.startsWith('/super-admin/api-keys')){
    const real=await fetch(process.env.QA_API+url.pathname,{method:request.method(),headers:{'content-type':'application/json',who:'owner',origin:'https://ok'},body:request.postData()||undefined});
    return route.fulfill({status:real.status,headers,json:await real.json()});
   }
   const [status,json]=answer(request.method(),url.pathname,request.postDataJSON());
   return route.fulfill({status,headers,json});
  });
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/admin/',{waitUntil:'domcontentloaded'});
  await page.locator('#adminResourcesTab').waitFor();
  return page;
 };
 const check=async(locale,width,theme)=>{
  const errors=[],where=locale+' '+width,page=await open('super_admin',locale,width,theme,errors,[]),panel=page.locator('#adminApiKeysPanel');
  const said=key=>page.waitForFunction(text=>document.querySelector('#adminApiKeysPanel [role=status]').textContent===text,copy(key,locale));
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),where+': no sideways scrolling');
  const shot=async label=>{if(shots)await page.locator('#adminWorkspace').screenshot({path:path.join(shots,`api-keys-${label}-${locale}-${width}-${theme}.png`)});};
  await page.locator('#adminApiKeysTab').click();
  await panel.locator('.admin-empty').waitFor();
  assert.equal(await page.locator('#adminApiKeysTab').textContent(),copy('apiKeyAdmin',locale));
  const add=panel.locator('.admin-api-key-form').first(),cards=panel.locator('.admin-api-key');
  await add.locator('[value=usage]').uncheck();await add.locator('input[type=text]').fill(name);
  await add.locator('button').click();await said('apiKeyScopesInvalid');
  await add.locator('[value=usage]').check();await add.locator('[value=history]').check();await add.locator('input[type=number]').fill('25');
  await add.locator('button').click();await said('apiKeyAdded');
  const key=await panel.locator('.admin-api-key-created input').inputValue();assert.match(key,/^rb_/);
  await fits();await shot('created');
  const made=panel.locator('.admin-api-key-created button');
  await made.nth(0).click();await said('apiKeyCopied');assert.equal(await page.evaluate(()=>window.copied),key);
  await made.nth(1).click();
  const guide=await page.evaluate(()=>window.copied);
  assert.ok(guide.includes('X-API-Key: '+key)&&guide.includes('/usage.json')&&guide.includes('/history/index.json')&&!guide.includes('player_teams')&&guide.includes('25'));
  await add.locator('input[type=text]').fill(name);await add.locator('button').click();await said('apiKeyNameTaken');
  await made.nth(2).click();assert.ok(!(await page.content()).includes(key),'The key is gone once closed');
  assert.equal(await page.evaluate(key=>JSON.stringify({...localStorage,...sessionStorage}).includes(key),key),false);
  assert.equal(await cards.locator('header strong').textContent(),name);assert.equal(await page.evaluate(()=>window.hacked),undefined);
  const act=cards.locator('.admin-actions button');
  await act.nth(0).click();await cards.locator('[value=history]').uncheck();await cards.locator('[value=teams]').check();
  await fits();await shot('edit');await cards.locator('button.primary').click();await said('apiKeyChanged');
  assert.ok((await cards.locator('dl').textContent()).includes(copy('apiKeyScopeTeams',locale)));
  await act.nth(1).click();await said('apiKeyDisabled');assert.equal(await cards.locator('.admin-status-badge').textContent(),copy('apiKeyOff',locale));
  await fits();await shot('list');
  assert.ok(!/%N|undefined|member\.|apiKey/.test(await panel.textContent()),where+': all text is translated');
  await act.nth(1).click();await said('apiKeyEnabled');
  page.once('dialog',dialog=>dialog.dismiss());await act.nth(2).click();assert.equal(await cards.count(),1);
  page.once('dialog',dialog=>dialog.accept());await act.nth(2).click();await said('apiKeyDeleted');assert.equal(await cards.count(),0);
  assert.deepEqual(errors,[],where);await page.context().close();
 };
 try{
  const calls=[],admin=await open('admin','zh-Hant',1280,'light',[],calls);
  assert.equal(await admin.locator('#adminApiKeysTab').isVisible(),false,'Administrators do not see it');
  assert.ok(!calls.some(call=>call.startsWith('/super-admin/')));await admin.context().close();
  const runs=[['zh-Hant',1280,'light'],['zh-Hant',390,'dark'],['en',390,'light'],['jp',390,'dark'],['th',360,'light']];
  if(process.env.QA_API)await check(...runs[0]);else await Promise.all(runs.map(run=>check(...run)));
  console.log('API key page passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
