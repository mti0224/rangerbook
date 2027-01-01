/* Browser regression with synthetic accounts. No real membership API writes. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.AUDIT_BASE_URL||'https://account-ui.invalid';
const root=path.resolve(__dirname,'..'),hosted=!!process.env.RB_HOSTED;
const credentials=hosted?JSON.parse(fs.readFileSync(process.env.RB_STAGE_CREDENTIALS,'utf8')):null;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 let cases=0,actions=0,evolutionCases=0;
 try{
 for(const locale of ['zh-Hant','en','jp','th'])for(const theme of ['light','dark'])for(const width of [320,390,768,1280]){
  if(process.env.QA_ONLY&&!process.env.QA_ONLY.split(',').includes([locale,theme,width].join('-')))continue;
  let nicknames={usr_5:'小明',usr_1:'Alice',usr_2:'<b>bob</b>',usr_7:'Tube'},nicknamesFail=false;
  const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block',...(credentials?{httpCredentials:{origin:base,username:credentials.entrance_user,password:credentials.entrance_password}}:{})});
  await context.addInitScript(({locale,theme})=>{localStorage.setItem('rangerbook-language',locale);localStorage.setItem('rangerbook-theme',theme);},{locale,theme});
  let role='super_admin',fail=false,hold=false,release,gate,gets=0; const writes=[],calls=[],errors=[];
  let users=[{id:'boss',account:'owner',role:'super_admin'},...Array.from({length:25},(_,i)=>({id:'usr_'+i,account:i===24?'evil<img src=x onerror=alert(1)>':'member_'+String(i).padStart(2,'0'),role:i<5?'admin':i===6?'tester':'user',youtuber:i===4||i===7,must_change_password:i===5,google_linked:i%2===0,last_login_at:i===2?null:i===3?'2026-10-01T00:00:00Z':i===4?'2026-11-01T00:00:00Z':'2026-10-25T00:01:02Z',created_at:new Date(Date.UTC(2026,0,i+1)).toISOString()}))];
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   const api=url.hostname==='rangerbook-auth.warmycat.com'||(url.origin===base&&/^\/(auth|admin)\//.test(url.pathname)&&url.pathname!=='/admin/');
   if(api){
    calls.push(url.pathname);const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.pathname==='/auth/me')return route.fulfill({headers,json:{logged_in:true,role,account:'owner'}});
    if(url.pathname==='/admin/users'&&req.method()==='GET'){gets++;if(hold)await gate;if(fail)return route.fulfill({headers,status:500,json:{detail:'fixture failure'}});return route.fulfill({headers,json:{items:users}});}
    if(url.pathname==='/admin/community/nicknames')return nicknamesFail?route.fulfill({headers,status:404,json:{detail:'Not Found'}}):route.fulfill({headers,json:{items:nicknames}});
    if(req.method()==='POST'){
     writes.push({path:url.pathname,body:req.postDataJSON()});
     if(url.pathname.endsWith('/role'))users=users.map(x=>x.id==='usr_5'?{...x,role:req.postDataJSON().role}:x);
     if(url.pathname.endsWith('/youtuber'))users=users.map(x=>url.pathname.includes('/'+x.id+'/')?{...x,youtuber:req.postDataJSON().enabled}:x);
     if(url.pathname.endsWith('/reset-nickname'))nicknames={usr_1:nicknames.usr_1,usr_2:nicknames.usr_2,usr_7:nicknames.usr_7};
     if(url.pathname.endsWith('/delete'))users=users.filter(x=>x.id!=='usr_5');
     return route.fulfill({headers,json:{ok:true,reset_password:'fixture-temporary-password'}});
    }
    return route.fulfill({headers,json:{items:[]}});
   }
   if(url.origin===base){
    if(hosted)return route.continue();
    let name=decodeURIComponent(url.pathname);if(name.endsWith('/'))name+='index.html';
    const file=path.join(root,name),types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
    return route.fulfill({status:fs.existsSync(file)?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:fs.existsSync(file)?fs.readFileSync(file):''});
   }
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/admin/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>Boolean(window.RangerbookI18n?.ready));
  await page.evaluate(()=>window.RangerbookI18n.ready);
  await page.locator('#adminAccountsTab').click();
  await page.waitForFunction(()=>document.querySelectorAll('#adminUsersList tbody .admin-user-row').length===12);
  assert.equal(await page.locator('.admin-account-table thead th').count(),8);
  assert.equal(await page.locator('[data-user-id=usr_0] .admin-account-date').last().innerText(),'2026-10-25 08:01:02');
  assert.equal(await page.locator('[data-user-id=usr_2] .admin-account-date').last().innerText(),'—');
  const shape=await page.locator('#superAdminPanel').evaluate(panel=>{
    const scroller=panel.querySelector('.admin-account-scroll');
    const cards=[...panel.querySelectorAll('.admin-account-summary > div')];
    const filters=[...panel.querySelectorAll('.admin-account-toolbar label')];
    const controls=[panel.querySelector('.admin-account-summary'),panel.querySelector('.admin-account-toolbar'),panel.querySelector('.admin-account-list-heading'),panel.querySelector('#adminAccountResults')];
    const before=controls.map(x=>x.getBoundingClientRect().x);
    const firstCell=scroller.querySelector('th');
    const cellBefore=firstCell.getBoundingClientRect().x;
    scroller.scrollLeft=scroller.scrollWidth;
    return {scroll:scroller.scrollWidth>scroller.clientWidth,
      cards:new Set(cards.map(x=>x.getBoundingClientRect().top)).size,
      filters:new Set(filters.map(x=>x.getBoundingClientRect().top)).size,
      nowrap:[...scroller.querySelectorAll('th,td')].every(x=>getComputedStyle(x).whiteSpace==='nowrap'),
      fixed:controls.every((x,i)=>!scroller.contains(x)&&Math.abs(x.getBoundingClientRect().x-before[i])<1),
      moved:firstCell.getBoundingClientRect().x<cellBefore,
      fits:[...cards,...filters].every(x=>{const b=x.getBoundingClientRect();return b.x>=0&&b.right<=innerWidth;})};
  });
  assert.equal(shape.nowrap,true);assert.equal(shape.fixed,true);assert.equal(shape.fits,true);
  // Phones show the six totals in two rows and pair the filters; only the table scrolls.
  if(width<=390){assert.equal(shape.scroll,true);assert.equal(shape.cards,2);assert.equal(shape.filters,2);}
  if(width===1280){assert.equal(shape.cards,1);assert.equal(shape.filters,1);}
  if(shape.scroll)assert.equal(shape.moved,true,'Only the table moves horizontally');
  await page.locator('[data-user-id=usr_0] summary').click();
  const menu=await page.locator('[data-user-id=usr_0] .admin-account-menu').boundingBox();
  assert.ok(menu.x>=0&&menu.x+menu.width<=width&&menu.y>=0&&menu.y+menu.height<=1000,JSON.stringify({menu,width,locale,theme}));
  // Safari stretches a fit-content popover to its max-height, so the menu must size itself with height:auto.
  const autoHeight=await page.evaluate(()=>[...document.styleSheets].filter(x=>x.href?.includes('/admin.css')).flatMap(x=>[...x.cssRules]).some(x=>x.selectorText==='.admin-account-menu'&&x.style.height==='auto'));
  assert.equal(autoHeight,true,'account menu height');
  assert.ok(menu.height<300,'account menu fits its content: '+menu.height);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#adminApplicationsList').count(),0);
  assert.ok(!calls.some(x=>x.includes('applications')));
  assert.equal(await page.locator('[data-user-id=boss] button').count(),1,'Only the YouTuber identity can change on a super admin');
  await page.locator('#adminAccountNext').click();assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),12);
  await page.locator('#adminAccountNext').click();assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),2);
  await page.locator('#adminAccountSearch').fill('MeMbEr_05');
  assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),1);
  // Testers and YouTubers are counted, labelled and filtered on their own.
  assert.deepEqual(await page.locator('.admin-account-summary strong').allInnerTexts(),['26','19','1','5','1','2']);
  await page.locator('#adminAccountSearch').fill('');
  for(const [value,ids,label] of [['tester',['usr_6'],{'zh-Hant':'測試員',en:'Tester',jp:'テスター',th:'ผู้ทดสอบ'}[locale]],['youtuber',['usr_4','usr_7'],'YouTuber']]){
   await page.locator('#adminAccountRole').selectOption(value);
   assert.deepEqual(await page.locator('#adminUsersList tbody .admin-user-row').evaluateAll(rows=>rows.map(x=>x.dataset.userId)),ids);
   assert.equal(await page.locator('.admin-role-badge.'+value).first().innerText(),label);
   assert.equal(await page.locator('#adminUsersList td svg[data-member-badge]').count(),value==='youtuber'?1:0);
   assert.equal(await page.locator('[data-role-select]').first().inputValue(),value==='youtuber'?'admin':value);
   assert.deepEqual(await page.locator('[data-role-select]').first().locator('option').evaluateAll(x=>x.map(o=>o.value)),['user','tester','admin']);
  }
  await page.locator('#adminAccountSearch').fill('MeMbEr_05');
  await page.locator('#adminAccountRole').selectOption('admin');assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),0);
  await page.locator('#adminAccountClear').click();
  await page.locator('#adminAccountPassword').selectOption('required');assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),1);
  await page.locator('.admin-overflow summary').click();
  assert.equal(await page.locator('[data-action=change-role]').isDisabled(),true);
  await page.locator('[data-role-select]').selectOption('admin');assert.equal(await page.locator('[data-action=change-role]').isEnabled(),true);
  page.once('dialog',dialog=>dialog.dismiss());await page.locator('[data-action=change-role]').click();assert.equal(writes.length,0);
  const dialogs=[];page.on('dialog',async d=>{dialogs.push(d.message());await d.accept();});
  await page.locator('.admin-overflow summary').click();
  await page.locator('[data-action=change-role]').click();await page.waitForFunction(()=>document.querySelector('[data-user-id=usr_5]').dataset.userRole==='admin');
  assert.equal(writes[0].path,'/admin/users/usr_5/role');assert.equal(writes[0].body.role,'admin');
  assert.equal(await page.locator('[data-action=change-role]').isDisabled(),true);
  await page.locator('.admin-overflow summary').click();await page.keyboard.press('Escape');assert.equal(await page.locator('.admin-overflow[open]').count(),0);
  await page.locator('.admin-overflow summary').click();await page.locator('[data-action=reset-password]').click();
  await page.waitForFunction(()=>!document.querySelector('#adminRefreshBtn').disabled);
  assert.equal(writes[1].path,'/admin/users/usr_5/reset-password');assert.ok(dialogs.some(x=>x.includes('fixture-temporary-password')));
  // Reset the nickname, then the button is gone and the name is empty.
  await page.locator('.admin-overflow summary').click();await page.locator('[data-action=reset-nickname]').click();
  await page.waitForFunction(()=>document.querySelector('[data-user-id=usr_5]').dataset.userNickname==='');
  assert.equal(writes[2].path,'/admin/users/usr_5/reset-nickname');assert.ok(dialogs.some(x=>x.includes('member_05')&&x.includes('小明')));
  assert.equal(await page.locator('[data-user-id=usr_5] td').first().innerText(),'—');
  assert.equal(await page.locator('[data-action=reset-nickname]').count(),0);
  await page.locator('.admin-overflow summary').click();await page.locator('[data-action=delete-user]').click();await page.waitForFunction(()=>!document.querySelector('[data-user-id=usr_5]'));
  assert.equal(writes[3].path,'/admin/users/usr_5/delete');actions+=4;
  // An admin keeps the role when the YouTuber identity is added or removed.
  await page.locator('#adminAccountClear').click();
  for(const enabled of [true,false]){
   await page.locator('[data-user-id=usr_3] summary').click();await page.locator('[data-user-id=usr_3] [data-action=toggle-youtuber]').click();
   await page.waitForFunction(on=>document.querySelector('[data-user-id=usr_3]').dataset.userYoutuber===String(on),enabled);
   assert.deepEqual(writes.at(-1),{path:'/admin/users/usr_3/youtuber',body:{enabled}});
   assert.equal(await page.locator('[data-user-id=usr_3]').getAttribute('data-user-role'),'admin');
   assert.equal(await page.locator('[data-user-id=usr_3] .admin-role-badge.youtuber').count(),enabled?1:0);
  }
  // Every column sorts both ways, from its heading and from the menu; accounts without a value stay last.
  await page.locator('#adminAccountClear').click();
  const ids=()=>page.locator('#adminUsersList tbody .admin-user-row').evaluateAll(rows=>rows.map(x=>x.dataset.userId));
  const heading=key=>page.locator(`[data-sort=${key}]`);
  assert.equal((await ids())[0],'boss');assert.equal(await page.locator('th[aria-sort=descending]').count(),1);
  for(const [key,first,second] of [['name','evil|usr_24','boss'],['nickname','usr_2|usr_1','usr_7'],['created','usr_24','usr_0'],['login','usr_4','usr_3'],['role','boss','usr_24'],['password',null,null],['google','usr_24','usr_1']]){
   await heading(key).click();const a=await ids(),order=await page.locator('#adminAccountSort').inputValue();
   assert.equal(order,key+(['name','nickname'].includes(key)?'-asc':'-desc'));
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.sort),key,'focus stays on the heading');
   await heading(key).click();const b=await ids();
   assert.equal(await page.locator('#adminAccountSort').inputValue(),key+(['name','nickname'].includes(key)?'-desc':'-asc'));
   assert.equal(await heading(key).locator('xpath=..').getAttribute('aria-sort'),order.endsWith('asc')?'descending':'ascending');
   if(first){assert.ok(first.split('|').includes(a[0]),key+' first '+a[0]);assert.ok(second.split('|').includes(b[0]),key+' second '+b[0]);}
   if(key==='nickname'){assert.deepEqual([a[0],a[1],a[2]],[b[2],b[1],b[0]]);assert.equal(a[3],b[3]);}
   if(key==='login')assert.ok(!a.includes('usr_2')&&!b.includes('usr_2'),'no login stays last');
  }
  assert.equal(await page.locator('#adminAccountSort option').count(),14);
  await page.locator('#adminAccountSearch').fill('ALICE');assert.deepEqual(await ids(),['usr_1']);
  await page.locator('#adminAccountSearch').fill('bob');assert.equal(await page.locator('#adminUsersList tbody b').count(),0);assert.ok((await page.locator('#adminUsersList').innerText()).includes('<b>bob</b>'));
  await page.locator('#adminAccountClear').click();
  if(process.env.QA_SCREENSHOTS){fs.mkdirSync(process.env.QA_SCREENSHOTS,{recursive:true});await heading('nickname').click();await page.locator('#superAdminPanel').screenshot({path:path.join(process.env.QA_SCREENSHOTS,`nick-${locale}-${theme}-${width}.png`)});}
  // Without the nickname service the accounts are still listed.
  nicknamesFail=true;await page.locator('#adminAccountClear').click();await page.locator('#adminRefreshBtn').click();await page.waitForFunction(()=>!document.querySelector('#adminRefreshBtn').disabled&&document.querySelector('[data-user-id=boss] td').innerText!=='—');
  assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),12);nicknamesFail=false;
  await page.locator('#adminAccountClear').click();await page.locator('#adminAccountSearch').fill('evil');
  assert.equal(await page.locator('#adminUsersList img').count(),0);assert.ok((await page.locator('#adminUsersList').innerText()).includes('<img'));
  await page.locator('#adminAccountClear').click();await page.locator('#adminAccountSort').selectOption('created-desc');assert.ok((await page.locator('#adminUsersList tbody .admin-user-row').first().innerText()).includes('evil'));
  assert.ok(!/[{}%]/.test(await page.locator('#adminAccountResults').innerText()),'resolved result counts');
  assert.ok(!/[{}%]/.test(await page.locator('#adminAccountPage').innerText()),'resolved pagination');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,locale+' '+width+' page overflow');
  if(locale!=='zh-Hant'){
   const text=await page.locator('#superAdminPanel').innerText();assert.ok(!/[一-鿿]/.test(locale==='jp'?text.replace(/[\u3000-\u9fff]/g,''):text),'untranslated panel: '+text);
   assert.ok(!(await page.locator('#adminAccountResults').innerText()).includes('符合'));
  }
  if(process.env.QA_SCREENSHOTS){fs.mkdirSync(process.env.QA_SCREENSHOTS,{recursive:true});await page.locator('#superAdminPanel').screenshot({path:path.join(process.env.QA_SCREENSHOTS,`${locale}-${theme}-${width}.png`)});}
  fail=true;await page.locator('#adminRefreshBtn').click();await page.locator('#adminUsersList [role=alert]').waitFor();assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),0);assert.equal(await page.locator('#adminRefreshBtn').isEnabled(),true);
  fail=false;hold=true;gate=new Promise(resolve=>{release=resolve;});await page.locator('#adminRefreshBtn').click();await page.waitForFunction(()=>document.querySelector('#adminUsersList').getAttribute('aria-busy')==='true');
  role='user';await page.evaluate(()=>window.RangerbookAuth.refresh());
  release();await page.waitForTimeout(100);assert.equal(await page.locator('#adminUsersList tbody .admin-user-row').count(),0);assert.equal(await page.locator('#adminAccountSummary').innerText(),'');
  await page.goto(base+'/ranger/ranger/?detail=u1626u-cony',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.ranger-evolution-character');
  assert.equal(await page.locator('.ranger-evolution-stage > :not(a)').count(),0);
  assert.equal(await page.locator('.ranger-evolution-stage a[aria-current=page]').count(),1);
  assert.equal(await page.locator('.ranger-evolution-stage').count(),4);
  assert.ok(await page.locator('.ranger-evolution-character[href*="u1627e-cony"]').count());
  assert.equal(await page.locator('.ranger-evolution-list').evaluate(el=>el.scrollWidth>el.clientWidth),false);
  evolutionCases++;
  assert.deepEqual(errors,[]);cases++;await context.close();
 }
 console.log(JSON.stringify({account_directory_cases:cases,evolution_cases:evolutionCases,fixture_actions:actions,real_member_api_requests:0}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
