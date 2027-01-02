/* Inbox, its unread number and the owner's announcement page. The API is a small stand-in; no production traffic. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://inbox.invalid',API='https://rangerbook-auth.warmycat.com',shots=process.env.QA_SCREENSHOTS;
const labels=new Map(JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json'),'utf8')).map(row=>[row.key,row]));
const copy=(key,locale)=>labels.get('UI:member.'+key)[locale==='zh-Hant'?'zh_TW':locale];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const evil='<img src=x onerror="window.hacked=1">';
const items=()=>[
 {type:'announcement',unread:true,createdAt:'2027-01-01T05:00:00Z',texts:{'zh-Hant':{title:'新功能上線 '+evil,body:'第一行\n詳情請見 https://rangerbook.warmycat.com/update/。謝謝'},en:{title:'New features',body:'See https://rangerbook.warmycat.com/update/'}}},
 {type:'mention',unread:true,createdAt:'2026-12-31T05:00:00Z',kind:'ranger',target:'u1134e-brown',comment:'cAb_-1',excerpt:'@你 '+evil,author:{nickname:evil,avatar:null,avatarKind:null,youtuber:true}},
 {type:'reply',unread:false,createdAt:'2026-12-30T06:00:00Z',kind:'gear',target:'g1',comment:'c2',excerpt:'同意',author:{nickname:'Bee',avatar:null,avatarKind:null,youtuber:false}},
 {type:'announcement',unread:false,createdAt:'2026-12-30T05:00:00Z',texts:{'zh-Hant':{title:'舊公告',body:'內容'}}}
];
async function open(browser,{locale='zh-Hant',theme='light',width=1280,url='/inbox/',role='user',signedIn=true,unread=2,inbox={items:items(),seen:{announcement:9,notification:4}}}={}){
 const calls=[],errors=[];let sent=[];
 const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:shots?2:1,serviceWorkers:'block',reducedMotion:'reduce'});
 await context.addInitScript(([l,v])=>{localStorage.setItem('rangerbook-language',l);localStorage.setItem('rangerbook-theme',v);},[locale,theme]);
 await context.route('**/*',route=>{
  const request=route.request(),target=new URL(request.url());
  if(target.origin===base){
   const file=path.join(root,decodeURIComponent(target.pathname).replace(/\/$/,'/index.html')),found=fs.existsSync(file)&&fs.statSync(file).isFile();
   return route.fulfill({status:found?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:found?fs.readFileSync(file):''});
  }
  if(target.origin!==API)return route.abort();
  const headers={'access-control-allow-origin':base,'access-control-allow-credentials':'true','access-control-allow-headers':'content-type'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const body=request.postDataJSON(),p=target.pathname;calls.push([request.method(),p,body]);
  if(p==='/auth/me')return route.fulfill({headers,json:signedIn?{logged_in:true,account:'qa',role,inbox_unread:unread}:{logged_in:false,role:'user'}});
  if(p==='/member/inbox')return route.fulfill({status:inbox?200:503,headers,json:inbox||{detail:'x'}});
  if(p==='/member/inbox/read')return route.fulfill({headers,json:{ok:true,unread:0}});
  if(p.startsWith('/super-admin/announcements')){
   if(p.endsWith('/delete'))sent=[];else if(body)sent=[{id:'a1',texts:body.texts,createdAt:'2027-01-01T05:00:00Z'}];
   return route.fulfill({headers,json:{items:sent}});
  }
  return route.fulfill({headers,json:{items:[],resourceTimestamp:'-',totalRecordedBatches:0}});
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+url,{waitUntil:'domcontentloaded'});
 return {context,page,calls,errors,count:p=>calls.filter(call=>call[1]===p).length};
}
const button='.site-inbox',link='.gt-sidebar a[href="/inbox/"]';
const unreadOf=(page,selector)=>page.locator(selector).getAttribute('data-unread');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  await Promise.all(['zh-Hant','en','jp','th'].map(async locale=>{for(const [width,theme] of [[1280,'light'],[390,'dark']]){
   const where=locale+' '+width,view=await open(browser,{locale,theme,width}),{page}=view;
   await page.locator('.inbox-item').nth(3).waitFor();
   await page.waitForFunction(value=>document.querySelector('h1').textContent===value,copy('inbox',locale));
   // The items are drawn again once the translation has arrived.
   await page.waitForFunction(value=>document.querySelector('.inbox-new')?.textContent===value,copy('inboxNew',locale));
   const cards=page.locator('.inbox-item'),first=await cards.nth(0).textContent(),second=await cards.nth(1).textContent();
   assert.ok(first.includes(locale==='zh-Hant'?'新功能上線 '+evil:'New features'),where+': missing languages show English');
   assert.ok((await cards.nth(3).textContent()).includes('舊公告'),where+': without English the Chinese text is shown');
   assert.equal(await cards.nth(0).locator('a').getAttribute('href'),'https://rangerbook.warmycat.com/update/');
   assert.ok(second.includes(copy('inboxMention',locale).replace('%N1',evil).trim())&&second.includes('@你 '+evil),where);
   assert.equal(await cards.nth(1).locator('[data-member-badge=youtuber]').count(),1);
   assert.equal(await cards.nth(1).locator('a').getAttribute('href'),'/ranger/ranger/?detail=u1134e-brown#comment-cAb_-1');
   assert.equal(await cards.nth(2).locator('h2').textContent(),copy('inboxReply',locale).replace('%N1','Bee'));
   assert.equal(await cards.nth(2).locator('a').getAttribute('href'),'/gear/?detail=g1#comment-c2');
   assert.deepEqual(await cards.evaluateAll(list=>list.map(x=>x.querySelectorAll('.inbox-new').length)),[1,1,0,0]);
   await page.waitForFunction(()=>!document.querySelector('.site-inbox').dataset.unread);
   assert.equal(await unreadOf(page,link),null,where+': reading clears the number');
   assert.deepEqual(view.calls.find(call=>call[1]==='/member/inbox/read')[2],{announcement:9,notification:4});
   // The date and a one-line title stay between the top and bottom of the icon.
   const edges=await cards.evaluateAll(list=>list.map(x=>{const box=s=>x.querySelector(s).getBoundingClientRect(),icon=box('.inbox-icon'),head=box('header'),title=box('h2');return {oneLine:head.height<20&&title.height<30,top:head.top-icon.top,bottom:icon.bottom-title.bottom};}));
   assert.ok(edges[3].oneLine,where+': '+JSON.stringify(edges));
   assert.ok(edges.every(x=>x.top>=-.5&&(!x.oneLine||x.bottom>=-.5)),where+': '+JSON.stringify(edges));
   assert.equal(await page.evaluate(()=>window.hacked),undefined);
   assert.ok(!/member\.|inbox[A-Z]|%N|undefined/.test(await page.locator('main').innerText()),where+': all text is translated');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),where+': no sideways scrolling');
   assert.equal(await page.locator(link).getAttribute('aria-current'),'page');
   if(shots)await page.screenshot({path:path.join(shots,`inbox-${locale}-${width}.png`)});
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('rangerbook:auth-changed',{detail:{logged_in:false,role:'user'}})));
   assert.equal(await cards.count(),0);assert.equal(await page.locator(button).isVisible(),false,'Signing out hides the inbox');
   assert.deepEqual(view.errors,[]);await view.context.close();
  }}));
  // Any page shows the number, with and without the shared sign-in module, and does not read the inbox.
  for(const [url,unread,shown] of [['/',3,'3'],['/settings/',120,'99+'],['/personal-pvp-history/',0,null]]){
   const view=await open(browser,{url,unread,width:390});
   await view.page.locator(button).waitFor();
   assert.equal(await unreadOf(view.page,button),shown,url);assert.equal(await unreadOf(view.page,link),shown,url);
   assert.equal(view.count('/member/inbox'),0);
   assert.ok(await view.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(shots)await view.page.screenshot({path:path.join(shots,'header'+url.replaceAll('/','-')+'.png'),clip:{x:0,y:0,width:390,height:160}});
   await view.context.close();
  }
  let view=await open(browser,{signedIn:false});
  await view.page.locator('#inboxLogin a').waitFor();
  assert.equal(view.count('/member/inbox'),0);assert.equal(await view.page.locator(button).isVisible(),false);await view.context.close();
  const status=value=>view.page.waitForFunction(text=>document.querySelector('#inboxStatus').textContent===text,value);
  view=await open(browser,{inbox:{items:[],seen:{announcement:0,notification:0}},unread:0});
  await status(copy('inboxEmpty','zh-Hant'));assert.equal(view.count('/member/inbox/read'),0);await view.context.close();
  view=await open(browser,{inbox:null});await status(copy('inboxError','zh-Hant'));await view.context.close();
  // Only the owner sees the announcement page.
  view=await open(browser,{url:'/admin/',role:'admin'});
  await view.page.locator('#adminCommentsTab').waitFor();
  assert.equal(await view.page.locator('#adminAnnouncementsTab').isVisible(),false);await view.context.close();
  await Promise.all([['zh-Hant',1280,'light'],['th',390,'dark']].map(async([locale,width,theme])=>{
   const view=await open(browser,{url:'/admin/',role:'super_admin',locale,width,theme}),{page}=view;
   await page.locator('#adminAnnouncementsTab').click();
   const panel=page.locator('#adminAnnouncementsPanel'),form=panel.locator('form'),cards=panel.locator('.admin-comment');
   const said=key=>page.waitForFunction(text=>document.querySelector('#adminAnnouncementsPanel [role=status]').textContent===text,copy(key,locale));
   await panel.locator('.admin-empty').waitFor();
   await form.locator('[name=title-zh-Hant]').fill(evil);await form.locator('[name=body-zh-Hant]').fill('內容');
   await form.locator('summary').click();await form.locator('[name=title-en]').fill('Title');await form.locator('[name=body-en]').fill('Body');
   if(shots)await page.locator('#adminWorkspace').screenshot({path:path.join(shots,`announce-form-${locale}.png`)});
   page.once('dialog',dialog=>dialog.dismiss());await form.locator('button').click();assert.equal(await cards.count(),0);
   page.once('dialog',dialog=>dialog.accept());await form.locator('button').click();await said('announcementSent');
   assert.deepEqual(view.calls.findLast(call=>call[1]==='/super-admin/announcements'&&call[2])[2],{texts:{'zh-Hant':{title:evil,body:'內容'},en:{title:'Title',body:'Body'}}});
   assert.equal(await form.locator('[name=title-zh-Hant]').inputValue(),'');
   assert.equal(await cards.locator('strong').textContent(),evil);assert.equal(await page.evaluate(()=>window.hacked),undefined);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.ok(!/member\.|announcement[A-Z]|undefined/.test(await panel.innerText()));
   if(shots)await page.locator('#adminWorkspace').screenshot({path:path.join(shots,`announce-list-${locale}.png`)});
   page.once('dialog',dialog=>dialog.accept());await cards.locator('.danger').click();await said('announcementDeleted');
   assert.equal(await cards.count(),0);assert.deepEqual(view.errors,[]);await view.context.close();
  }));
  console.log('INBOX_OK');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
