/* Member homepages, their settings, and the settings page without an account. Fixtures only; no production traffic.
   QA_API=http://127.0.0.1:port sends the community calls to a local copy of the real API (member in X-User). */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://homes.invalid',shots=process.env.QA_SCREENSHOTS,resources=process.env.QA_RESOURCES;
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
const rows=new Map(read('assets/locales/sitewide-overrides.json').map(row=>[row.key,row]));
const copy=(key,locale)=>rows.get('UI:'+key)[locale==='zh-Hant'?'zh_TW':locale];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const codes=['u1303h-sally',...read('res/v2/ranger-index.json').rangers.map(row=>row.rangerCode).slice(-60)].filter((code,i,all)=>all.indexOf(code)===i);
const unit=(code,slot)=>({slot,unitCode:code,level:200,talentGrade:2,leonardPoint:10,equipMap:{}});
const side=start=>codes.slice(start,start+5).map(unit);
const teams={...Object.fromEntries([1,2,3,4,5].map(n=>['team'+n,{A:side(n),B:side(n+5)}])),pvpteam:codes.slice(0,10).map(unit)};

function fakeApi() {
 const at='2027-01-02T03:04:05Z',people={a:{id:'homeA',nickname:'測試小貓',avatar:'u1303h-sally',avatarKind:'ranger',youtuber:true},b:{id:'homeB',nickname:'<b>路人</b>',avatar:null,avatarKind:null,youtuber:false}};
 const homes={a:{shown:[],board:false},b:{shown:[],board:false}},game={gameName:'GAME-a',league:'LEGEND',importedAt:at,teams:true},none={gameName:null,league:null,importedAt:null,teams:false},comments=[];
 const all=u=>({discord:null,line:null,gameId:null,...people[u],...(u==='a'?game:none),...homes[u]});
 return (user,url,body)=>{
  const p=url.pathname,visit=p.match(/^\/public\/community\/homes\/(\w+)(\/teams)?$/);
  if(visit){
   const u=Object.keys(people).find(x=>people[x].id===visit[1]);if(!u)return [404,{detail:'member.homeNotFound'}];
   const home=all(u);
   if(visit[2])return home.shown.includes('teams')?[200,{teams,importedAt:at}]:[404,{detail:'member.homeNotFound'}];
   return [200,{...people[u],board:home.board,...Object.fromEntries(home.shown.filter(k=>home[k]).map(k=>[k,home[k]])),...(home.shown.includes('league')?{importedAt:at}:{})}];
  }
  if(p==='/member/community/home/teams')return [200,{teams:user==='a'?teams:{},importedAt:at}];
  if(p==='/member/community/home'){
   if(body){if(body.gameId&&!/^[0-9a-f]{8}$/i.test(body.gameId))return [422,{detail:'member.homeInvalid.gameId'}];homes[user]={...body};}
   return [200,all(user)];
  }
  if(p==='/member/community/profile')return [200,{available:true,...people[user],nicknameChangeAt:null}];
  if(p==='/public/community/comments')return [200,{total:comments.length,next:null,items:comments}];
  if(p==='/member/community/board')return [200,{canWrite:true,owner:user==='a',people:[],mine:[]}];
  if(p==='/member/community/comments'){assert.equal(body.kind,'home');assert.equal(body.target,'homeA');comments.unshift({id:'c'+comments.length,author:people[user],body:body.body,mentions:[],createdAt:at,edited:false,replies:[]});return [200,{ok:true,status:'published'}];}
  const gone=p.match(/comments\/(\w+)\/delete$/);if(gone){comments.splice(comments.findIndex(c=>c.id===gone[1]),1);return [200,{ok:true}];}
  return [404,{detail:'Not Found'}];
 };
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const check=async(locale,width,theme)=>{
  const answer=fakeApi(),errors=[],where=locale+' '+width;
  const open=async user=>{
   const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:shots?2:1,serviceWorkers:'block',reducedMotion:'reduce'}),calls=[];
   await context.addInitScript(({locale,theme})=>{localStorage.setItem('rangerbook-language',locale);localStorage.setItem('rangerbook-theme',theme);},{locale,theme});
   await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname==='rangerbook-auth.warmycat.com'){
     const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type'};
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
     calls.push(url.pathname);
     if(url.pathname==='/auth/me')return route.fulfill({headers,json:user?{logged_in:true,account:'login-'+user,role:'tester'}:{logged_in:false,role:'user'}});
     if(url.pathname==='/auth/security')return route.fulfill({headers,json:{totp_enabled:false,reauth_valid_for:0}});
     if(url.pathname==='/auth/features')return route.fulfill({headers,json:{google:true}});
     if(url.pathname==='/member/discord')return route.fulfill({headers,json:{available:true,linked:false}});
     if(process.env.QA_API){
      const real=await fetch(process.env.QA_API+url.pathname+url.search,{method:req.method(),headers:{Origin:'https://ok','Content-Type':'application/json',...(user?{'X-User':user}:{})},body:req.postData()||undefined});
      return route.fulfill({status:real.status,headers:{...headers,'Content-Type':'application/json'},body:await real.text()});
     }
     const [status,json]=answer(user,url,req.postData()?req.postDataJSON():null);
     return route.fulfill({status,headers,json});
    }
    if(url.hostname==='res.warmycat.com'||url.hostname==='rangers.lerico.net'){
     const file=resources&&path.join(resources,decodeURIComponent(url.pathname).replace(/^\/res\//,'/'));
     return route.fulfill({contentType:'image/png',body:file&&fs.existsSync(file)?fs.readFileSync(file):pixel});
    }
    if(url.origin!==base)return route.abort();
    let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/')||!name)name+='index.html';
    const file=path.join(root,name);
    return fs.existsSync(file)?route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
   });
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(where+': '+e.message));page.on('dialog',d=>d.accept());
   page.calls=calls;return page;
  };
  const fits=async page=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,where+': no horizontal overflow');
  const shot=async(page,name)=>{if(!shots)return;await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(300);await page.screenshot({path:path.join(shots,`home-${name}-${locale}-${width}-${theme}.png`),fullPage:true});};

  // Without an account the settings page works, and the two member groups are grey with a hint.
  const guest=await open(null);
  await guest.goto(base+'/settings/');await guest.locator('#communityLoginGate').waitFor();
  assert.deepEqual(await guest.locator('.rb-settings-group-title').allInnerTexts(),['settings.general','settings.community','member.security'].map(key=>copy(key,locale)));
  for(const [gate,group] of [['communityLoginGate','community'],['memberLoginGate','privacy']]){
   assert.ok((await guest.locator('#'+gate).innerText()).startsWith(copy('member.settingsLogin',locale)));
   assert.equal(await guest.locator('#'+gate+' a').getAttribute('href'),'../login/');
   assert.deepEqual(await guest.locator(`#${group} .rb-settings-lock`).evaluate(el=>[el.inert,getComputedStyle(el).opacity]),[true,'0.45']);
  }
  assert.equal(await guest.locator('#memberHomeForm').isVisible(),true,'The settings stay visible');
  await guest.locator('input[name=theme][value='+(theme==='dark'?'light':'dark')+']').check();await guest.locator('input[name=theme][value='+theme+']').check();
  assert.equal(guest.calls.some(p=>p.startsWith('/member/')||p==='/auth/security'),false,'No member calls without an account');
  assert.equal(await guest.locator('.gt-user-navigation a[href="/settings/"]').evaluate(el=>el.hidden),false);
  await fits(guest);await shot(guest,'settings-guest');
  await guest.goto(base+'/account/#google=failed');await guest.waitForURL(base+'/settings/#google=failed');
  await guest.goto(base+'/account/');await guest.waitForURL(base+'/settings/#privacy');
  await guest.goto(base+'/profile/');await guest.locator('#homeLogin').waitFor();assert.equal(await guest.locator('#homeCard').isVisible(),false);
  await guest.goto(base+'/profile/?id=missing');await guest.locator('#homeStatus.error').waitFor();assert.equal(await guest.locator('#homeStatus').innerText(),copy('member.homeNotFound',locale));

  // The member's own homepage is the first personal page and shows what is still private.
  const own=await open('a');await own.goto(base+'/profile/');await own.locator('#homeCard').waitFor();
  const nav=own.locator('.gt-user-navigation').first().locator('a');
  assert.deepEqual([await nav.first().getAttribute('href'),await nav.first().evaluate(el=>el.textContent),await nav.first().getAttribute('aria-current')],['/profile/',copy('nav.profile',locale),'page']);
  assert.equal(await own.locator('.home-private').count(),2,'Game name and league');
  await own.locator('#homeBoard').waitFor();assert.ok((await own.locator('#homeBoard').innerText()).startsWith(copy('member.homeBoardClosed',locale)));
  const frame=own.frameLocator('#homeViewer');await frame.locator('.pvp-player-unit-button').first().waitFor();
  assert.deepEqual(await frame.locator('#pvpPlayerSearchTeamSelect option').evaluateAll(list=>list.map(o=>o.value)),['pvpteam','team1','team2','team3','team4','team5'],'No Guild War team');
  assert.equal(await frame.locator('#pvpPlayerTeamAnalysis').evaluate(el=>el.hidden&&!el.childElementCount),true,'Teams only, no analysis');
  await fits(own);
  const mine=await own.evaluate(()=>document.querySelector('#homeCard button')&&fetch('https://rangerbook-auth.warmycat.com/member/community/home').then(r=>r.json()).then(r=>r.id));
  const address=base+'/profile/?id='+mine;
  await guest.goto(address);await guest.locator('#homeCard').waitFor();
  assert.equal(await guest.locator('#homeCard .member-note').innerText(),copy('member.homeNothing',locale));
  assert.equal(await guest.locator('.home-details,#homeTeams:not([hidden]),.comment-board').count(),0,'Private by default');

  // Choose what to show.
  await own.goto(base+'/settings/#community');const form=own.locator('#memberHomeForm');
  await own.waitForFunction(()=>!document.querySelector('#community .rb-settings-lock').inert);
  assert.equal(await own.locator('#communityLoginGate').isVisible(),false);
  assert.equal(await own.locator('#memberHomeGame').isVisible(),false,'Teams are imported');
  await form.locator('[name=gameId]').fill('12345');await form.locator('button[type=submit]').click();
  await own.locator('#memberHome .error').waitFor();assert.equal(await own.locator('#memberHome .error').innerText(),copy('member.homeInvalid.gameId',locale));
  assert.equal(await form.locator('[name=gameId]').inputValue(),'12345','A refused form keeps its text');
  await form.locator('[name=gameId]').fill('ab12cd34');await form.locator('[name=discord]').fill('kitty.cat');await form.locator('[name=line]').fill('kitty-line');
  for(const value of ['discord','gameId','gameName','league','teams'])await form.locator(`[value=${value}]`).check();
  await form.locator('[name=board]').check();await form.locator('button[type=submit]').click();
  await own.locator('#memberHome .success').waitFor();await fits(own);await shot(own,'settings-member');

  // What a visitor sees.
  await guest.goto(address);await guest.locator('.home-details').waitFor();
  const text=await guest.locator('#homeCard').innerText();
  for(const shown of ['kitty.cat','ab12cd34','GAME-a',copy('league.LEGEND',locale)])assert.ok(text.includes(shown),where+': '+shown);
  assert.ok(!text.includes('kitty-line')&&!text.includes(copy('member.homePrivate',locale)),'A private ID is not sent');
  await guest.frameLocator('#homeViewer').locator('.pvp-player-unit-button').first().waitFor();
  assert.ok(guest.calls.every(p=>!/^\/member\//.test(p)));
  await guest.locator('#homeBoard').scrollIntoViewIfNeeded();await guest.locator('#homeBoard .comment-notice').waitFor();await fits(guest);

  // Comments: another member writes, and the name leads to that member's homepage.
  const other=await open('b');await other.goto(address);await other.locator('#homeBoard').scrollIntoViewIfNeeded();
  const text2=other.locator('#homeBoard textarea');await text2.waitFor();assert.equal(await text2.getAttribute('placeholder'),copy('member.homePlaceholder',locale));
  await text2.fill('Hello!');await other.locator('#homeBoard .comment-form [type=submit]').click();
  const author=other.locator('#homeBoard .comment-author');await author.waitFor();
  assert.equal(await other.getByRole('button',{name:copy('member.homeRemove',locale),exact:true}).count(),0,'Only the owner removes comments of others');
  await shot(other,'visitor');await author.click();await other.waitForURL(/profile\/\?id=(?!undefined)/);await other.locator('#homeCard').waitFor();
  assert.notEqual(other.url(),address);assert.equal(await other.evaluate(()=>document.querySelector('#homeCard b')),null,'A nickname is never markup');
  await own.goto(base+'/profile/');await own.locator('#homeBoard').scrollIntoViewIfNeeded();
  const remove=own.getByRole('button',{name:copy('member.homeRemove',locale),exact:true});await remove.waitFor();await shot(own,'own');await remove.click();
  await own.locator('#homeBoard .comment-author').waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
  for(const page of [guest,own,other])await page.context().close();
 };
 const cases=[['zh-Hant',1280,'light'],['zh-Hant',390,'dark'],['en',390,'light'],['jp',1280,'dark'],['th',360,'light']];
 try{for(const one of process.env.QA_ONE?cases.slice(0,Number(process.env.QA_ONE)):cases)await check(...one);console.log('MEMBER_HOME_OK settings lock/redirect/privacy/teams/comments/links');}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
