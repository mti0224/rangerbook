/* Comments on the detail pages and their review on the admin page. The API is a small stand-in; no production traffic.
   QA_API=http://127.0.0.1:port sends the calls to a local copy of the real API instead. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://comments.invalid',API='https://rangerbook-auth.warmycat.com';
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
const labels=new Map(read('assets/locales/sitewide-overrides.json').map(row=>[row.key,row]));
const copy=(key,locale)=>labels.get('UI:member.'+key)[locale==='zh-Hant'?'zh_TW':locale];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const equip=read('res/v2/equipment.json').equipment.find(g=>g.specPlus&&g.skillPlus.length&&g.highLevelOptions&&!/test/.test(g.equipCode)).equipCode;
const ranger='u1303h-sally',resources=process.env.QA_RESOURCES,shots=process.env.QA_SCREENSHOTS;
const attack='<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';

function fakeApi() {
 const votes=new Map(),of=key=>votes.get(key)||votes.set(key,new Map()).get(key),tally=key=>({likes:[...of(key).values()].filter(v=>v===1).length,dislikes:[...of(key).values()].filter(v=>v===-1).length});
 let id=0;const rows=[],words=[],suspended=new Set(),people={tester:{nickname:'測試小貓',avatar:ranger,avatarKind:'ranger',youtuber:true},other:{nickname:'路人甲',avatar:null,avatarKind:null,youtuber:false}};
 const mentions=row=>Object.values(people).map(p=>'@'+p.nickname).filter(name=>row.body.includes(name));
 const board=row=>row.kind+row.target,publicRow=row=>row.status==='published'?{id:row.id,author:people[row.user],body:row.body,mentions:mentions(row),createdAt:row.at,edited:row.edited}:{id:row.id,removed:true,createdAt:row.at};
 const add=(user,body)=>{const row={id:'c'+(++id),user,kind:body.kind,target:body.target,parent:body.parent||null,body:body.body.trim(),at:new Date().toISOString(),edited:false,reports:0,
  status:/https?:/.test(body.body)?'pending':'published'};rows.unshift(row);return row;};
 return (user,role,method,url,body)=>{
  const p=url.pathname,q=url.searchParams,key=q.get('kind')+q.get('target');
  if(p==='/public/community/votes')return tally(key);
  if(p==='/member/community/vote'){const key=body?body.kind+body.target:q.get('kind')+q.get('target');if(body)of(key).set(user,body.value);const no=role==='user'?'trial':null;return {...tally(key),vote:of(key).get(user)||0,canVote:!no,...(no?{reason:no}:{})};}
  if(p==='/public/community/comments'){
   const shown=rows.filter(r=>board(r)===key),live=shown.filter(r=>r.status==='published');
   const top=shown.filter(r=>!r.parent&&(r.status==='published'||live.some(x=>x.parent===r.id))),start=q.get('before')?Number(q.get('before')):0;
   return {total:live.length,next:top.length>start+20?start+20:null,items:top.slice(start,start+20).map(r=>({...publicRow(r),replies:live.filter(x=>x.parent===r.id).reverse().map(publicRow)}))};
  }
  if(p==='/member/community/board'){
   const reason=role==='user'?'trial':role==='nickname'?'nickname':suspended.has(user)?'suspended':null;
   return {canWrite:!reason,...(reason?{reason}:{}),people:reason?[]:Object.keys(people).filter(u=>u!==user&&rows.some(r=>r.user===u&&board(r)===key)).map(u=>people[u]),mine:rows.filter(r=>r.user===user&&board(r)===key).map(r=>({id:r.id,parent:r.parent,author:people[user],body:r.body,mentions:mentions(r),createdAt:r.at,edited:r.edited,status:r.status,canEdit:r.status!=='hidden'}))};
  }
  if(method==='POST'&&p==='/member/community/comments')return {ok:true,status:add(user,body).status};
  const m=p.match(/comments\/(c[^/]+)\/(\w+)$/),row=m&&rows.find(r=>r.id===m[1]);
  if(row){
   if(m[2]==='edit')Object.assign(row,{body:body.body,edited:true});
   if(m[2]==='delete')rows.splice(rows.indexOf(row),1);
   if(m[2]==='report')row.reports++;
   if(m[2]==='moderate')Object.assign(row,{status:body.action==='publish'?'published':'hidden',reports:0});
   if(m[2]==='suspend')suspended.add(row.user);
   return {ok:true,status:row.status};
  }
  if(p==='/admin/community/words'){if(body)body.remove?words.splice(words.indexOf(body.word),1):words.push(body.word);return {items:words};}
  if(p==='/admin/community/suspensions')return {items:[...suspended].map(u=>({id:u,nickname:people[u].nickname,until:null,createdAt:new Date().toISOString()}))};
  if(p.endsWith('/lift')){suspended.clear();return {ok:true};}
  if(p==='/admin/community/comments'){const wait=r=>r.status==='pending'||r.reports>0,view=q.get('view');
   return {next:null,waiting:rows.filter(wait).length,items:rows.filter(r=>view==='waiting'?wait(r):r.status===view).map(r=>({...r,createdAt:r.at,nickname:people[r.user].nickname,reason:r.status==='pending'?'link':null,suspended:suspended.has(r.user)}))};}
  if(p==='/admin/resource-updates')return {items:[],resourceTimestamp:'-',totalRecordedBatches:0};
  return {ok:true,items:[]};
 };
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const check=async(locale,width,theme)=>{
  const answer=fakeApi(),errors=[],where=locale+' '+width;
  const open=async(user,role)=>{
   const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:shots?2:1,serviceWorkers:'block',reducedMotion:'reduce'});
   await context.addInitScript(({locale,theme})=>{localStorage.setItem('rangerbook-language',locale);localStorage.setItem('rangerbook-theme',theme);},{locale,theme});
   await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===API){
     const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type'};
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
     if(url.pathname==='/auth/me')return route.fulfill({headers,json:user?{logged_in:true,account:'login-'+user,role:role==='nickname'?'tester':role}:{logged_in:false,role:'user'}});
     const body=req.method()==='POST'?req.postDataJSON():undefined;
     if(process.env.QA_API&&url.pathname.includes('/community/')){
      const real=await fetch(process.env.QA_API+url.pathname+url.search,{method:req.method(),headers:{'content-type':'application/json',origin:'https://ok','x-user':user?`${where}|${user}|${role}`:''},body:body&&JSON.stringify(body)});
      return route.fulfill({status:real.status,headers,json:await real.json()});
     }
     return route.fulfill({headers,json:answer(user,role,req.method(),url,body)});
    }
    if(req.resourceType()==='image'&&url.origin!==base){
     const file=resources&&path.join(resources,decodeURIComponent(url.pathname));
     return route.fulfill({contentType:'image/png',body:file&&fs.existsSync(file)?fs.readFileSync(file):pixel});
    }
    if(url.origin!==base)return route.abort();
    let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/')||!name)name+='index.html';
    const file=path.join(root,name);
    return fs.existsSync(file)?route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
   });
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
   return page;
  };
  const visit=async(page,url)=>{await page.goto(base+url,{waitUntil:'domcontentloaded'});await page.locator('.detail-tabs').waitFor();await page.locator('.comment-board').scrollIntoViewIfNeeded();
   await page.locator('.comment-writer > *').first().waitFor();};
  const said=(page,key)=>page.locator('.comment-status',{hasText:copy(key,locale)}).waitFor();
  const fits=async page=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),where+': page scrolls sideways');
  const shot=async(page,name,target)=>{if(shots)await page.locator(target).screenshot({path:path.join(shots,`comments-${name}-${locale}-${width}-${theme}.png`)});};
  const rangerUrl='/ranger/ranger/?detail='+ranger,gearUrl='/gear/?detail='+equip;

  // Visitors and ordinary members may read but get no form.
  const guest=await open(null);await visit(guest,rangerUrl);
  assert.equal(await guest.locator('.comment-board form').count(),0);
  assert.ok((await guest.locator('.comment-notice').textContent()).startsWith(copy('commentNeedLogin',locale)),where);
  assert.equal(await guest.locator('.comment-empty').textContent(),copy('commentNone',locale));
  assert.ok(await guest.evaluate(()=>document.querySelector('.detail-tabs').getBoundingClientRect().bottom<document.querySelector('.comment-board').getBoundingClientRect().top),where+': below the tabs');
  const vote=page=>page.locator('.ranger-vote button'),state=async page=>Promise.all([0,1].map(async i=>[await vote(page).nth(i).textContent(),await vote(page).nth(i).getAttribute('aria-pressed')].join()));
  const voted=(page,up,down)=>page.waitForFunction(([up,down])=>{const b=[...document.querySelectorAll('.ranger-vote button')];return b.length===2&&b[0].textContent===up&&b[1].textContent===down;},[up,down]);
  await voted(guest,'0','0');await vote(guest).first().click();
  assert.equal(await guest.locator('.ranger-vote-status').textContent(),copy('voteNeedLogin',locale)+' '+copy('goLogin',locale));
  assert.equal(await guest.locator('.ranger-vote-status a').getAttribute('href'),'/login/');await fits(guest);
  const plain=await open('plain','user');await visit(plain,rangerUrl);await voted(plain,'0','0');await vote(plain).last().click();
  assert.equal(await plain.locator('.ranger-vote-status').textContent(),copy('voteDenied.trial',locale));assert.deepEqual(await state(plain),['0,false','0,false']);
  await visit(plain,gearUrl);
  assert.equal(await plain.locator('.comment-notice').textContent(),copy('commentDenied.trial',locale));
  assert.equal(await plain.locator('.comment-board form').count(),0);await plain.context().close();
  const nameless=await open('nameless','nickname');await visit(nameless,gearUrl);
  assert.equal(await nameless.locator('.comment-notice a').getAttribute('href'),'/settings/#community');await nameless.context().close();

  // A tester writes, edits, answers and deletes. Markup stays text.
  const page=await open('tester','tester');await visit(page,rangerUrl);
  await voted(page,'0','0');await vote(page).first().click();await voted(page,'1','0');assert.deepEqual(await state(page),['1,true','0,false']);
  await vote(page).last().click();await voted(page,'0','1');await vote(page).last().click();await voted(page,'0','0');
  await vote(page).first().click();await voted(page,'1','0');await fits(page);await page.mouse.move(0,0);await shot(page,'vote','#rangerModalContent .ranger-detail-head');
  const form=page.locator('.comment-writer form'),box=form.locator('textarea'),send=form.locator('button.primary');
  assert.equal(await send.isDisabled(),true);
  await box.fill('字'.repeat(501));assert.equal(await send.isDisabled(),true,where+': too long');
  await box.fill(attack);await send.click();await said(page,'commentPosted');
  assert.equal(await page.locator('.comment-body').textContent(),attack);
  assert.equal(await page.evaluate(()=>window.hacked),undefined,'Comments never run as markup');
  assert.equal(await page.locator('.comment header [data-member-badge="youtuber"]').count(),1);
  assert.equal(await page.locator('.comment-writer textarea').inputValue(),'','The form is empty again');
  await page.locator('.comment-actions button',{hasText:copy('commentEdit',locale)}).click();
  await page.locator('.comment textarea').fill('爆擊率很高，\n配 Skill+ 很好用');await page.locator('.comment form button.primary').click();await said(page,'commentSaved');
  assert.equal(await page.locator('.comment-body').textContent(),'爆擊率很高，\n配 Skill+ 很好用');
  await page.locator('.comment-actions button',{hasText:copy('commentReply',locale)}).click();
  await page.locator('.comment-replies textarea').fill('補充：PvP 也適合');await page.locator('.comment-replies button.primary').click();await said(page,'commentPosted');
  assert.equal(await page.locator('.comment-replies .comment-body').textContent(),'補充：PvP 也適合');
  if(!process.env.QA_API){ // The real API allows two comments a minute.
   await page.locator('.comment-writer textarea').fill('看這裡 https://spam.example');await page.locator('.comment-writer button.primary').click();await said(page,'commentHeld');
   assert.equal(await page.locator('.comment-tag.held').textContent(),copy('commentPending',locale));
  }
  assert.equal(await page.locator('.comment-count').textContent(),'(2)');
  await fits(page);await shot(page,'board','.comment-board');
  await page.locator('.detail-tabs button').last().click();assert.equal(await page.locator('.comment-board').isVisible(),true,'Below every tab');

  // Others see only what is published, and can report it.
  await visit(guest,rangerUrl);await voted(guest,'1','0');assert.equal(await guest.locator('.comment-body').count(),2);
  assert.equal(await guest.locator('.comment-actions').count(),0);await guest.context().close();
  const other=await open('other','tester');await visit(other,rangerUrl);
  assert.equal(await other.locator('.comment-body').count(),2);
  assert.equal(await other.locator('.comment-actions button',{hasText:copy('commentDelete',locale)}).count(),0);
  await other.locator('.comment-actions button',{hasText:copy('commentReport',locale)}).first().click();await said(other,'commentReported');
  // Only members who wrote on this board are offered. Answering an answer starts with its author.
  const text=other.locator('.comment-writer textarea'),menu=other.locator('.comment-writer .comment-people'),option=menu.locator('.comment-person');
  await text.fill('mail@');assert.equal(await menu.isVisible(),false,'Not inside an address');
  await text.fill('');await other.locator('.comment-writer .comment-at').click();await menu.waitFor();
  assert.equal(await option.count(),1);assert.equal(await option.textContent(),'?測試小貓');
  await fits(other);await shot(other,'mention','.comment-board');
  await text.press('Escape');assert.equal(await menu.isVisible(),false);
  await text.fill('請問 @不存在');assert.equal(await menu.isVisible(),false);
  await text.fill('請問 @小貓');await text.press('Enter');assert.equal(await text.inputValue(),'請問 @測試小貓 ');assert.equal(await menu.isVisible(),false);
  await text.fill('@');await option.click();assert.equal(await text.inputValue(),'@測試小貓 ');assert.equal(await text.evaluate(node=>node===document.activeElement),true);
  await text.fill('');
  await other.locator('.comment-replies .comment-actions button',{hasText:copy('commentReply',locale)}).click();
  const reply=other.locator('.comment-replies textarea');assert.equal(await reply.inputValue(),'@測試小貓 ');
  await reply.pressSequentially(attack);await other.locator('.comment-replies button.primary').click();await said(other,'commentPosted');
  const last=other.locator('.comment-replies .comment').last();
  assert.equal(await last.locator('.comment-mention').textContent(),'@測試小貓');assert.equal(await last.locator('.comment-body').textContent(),'@測試小貓 '+attack);
  assert.equal(await other.evaluate(()=>window.hacked),undefined);
  // The address the inbox links to.
  if(!process.env.QA_API){
   const id=await last.getAttribute('data-comment-id');await other.goto(base+gearUrl);await other.goto(base+rangerUrl+'#comment-'+id,{waitUntil:'load'});
   await other.locator('.comment-target').waitFor();assert.equal(await other.locator('.comment-target').getAttribute('data-comment-id'),id);
   await other.waitForFunction(()=>{const r=document.querySelector('.comment-target').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;});
   await shot(other,'target','.comment-board');
  }
  await last.locator('.comment-actions button',{hasText:copy('commentDelete',locale)}).click();await said(other,'commentDeleted');
  await visit(other,gearUrl);await voted(other,'0','0');await vote(other).last().click();await voted(other,'0','1');await other.mouse.move(0,0);await shot(other,'gearvote','#gearModalContent .gear-detail-head');assert.equal(await other.locator('.comment').count(),0,'Each page has its own comments');await fits(other);
  await other.context().close();

  // An administrator reviews.
  const admin=await open('boss','admin');await admin.goto(base+'/admin/',{waitUntil:'domcontentloaded'});
  await admin.locator('#adminCommentsTab').click();await admin.locator('.admin-comment').first().waitFor();
  assert.equal(await admin.locator('#adminCommentsTab').textContent(),copy('commentAdmin',locale));
  assert.ok(!(await admin.locator('#adminCommentsPanel').textContent()).includes('login-'),'No account names');
  assert.ok(!/%N1|\{0\}|undefined/.test(await admin.locator('#adminCommentsPanel').textContent()),where+': counts are filled in');
  await fits(admin);await shot(admin,'admin','#adminWorkspace');
  const view=name=>admin.locator(`[data-view="${name}"]`);
  await admin.locator('.admin-comment').last().locator('button.primary').click();
  if(!process.env.QA_API){await admin.waitForFunction(()=>document.querySelectorAll('.admin-comment').length===1);await admin.locator('.admin-comment button.primary').click();}
  await admin.locator('.admin-comment-list .admin-empty').waitFor();
  await view('published').click();await admin.locator('.admin-comment').first().waitFor();
  await admin.locator('.admin-comment button.danger').first().click();await admin.locator('.admin-comment-reason').first().waitFor();
  await view('suspended').click();await admin.locator('.admin-comment',{hasText:copy('commentLift',locale)}).waitFor();
  await visit(page,rangerUrl);assert.equal(await page.locator('.comment-board form').count(),0,'Suspended members cannot write');
  await admin.locator('.admin-comment button').click();await admin.locator('.admin-comment-list .admin-empty').waitFor();
  await view('words').click();await admin.locator('.admin-comment-word-form input').fill('代練'+locale+width);await admin.locator('.admin-comment-word-form button').click();
  await admin.locator('.admin-comment-word').first().waitFor();await fits(admin);await admin.locator('.admin-comment-word',{hasText:'代練'+locale+width}).click();
  await admin.locator('.admin-comment-word',{hasText:'代練'+locale+width}).waitFor({state:'detached'});await admin.context().close();

  await visit(page,rangerUrl);
  await page.locator('.comment-replies .comment-actions button',{hasText:copy('commentDelete',locale)}).click();await said(page,'commentDeleted');
  assert.equal(await page.locator('.comment-replies').count(),0);
  await page.context().close();assert.deepEqual(errors,[],where);
 };
 try{
  const all=[['zh-Hant',1280,'light'],['zh-Hant',390,'dark'],['en',390,'light'],['jp',390,'dark'],['th',360,'light'],['th',1280,'dark']];
  const runs=process.env.QA_API?all.slice(0,1):all;
  for(let i=0;i<runs.length;i+=3)await Promise.all(runs.slice(i,i+3).map(run=>check(...run)));
  console.log('Comment board passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
