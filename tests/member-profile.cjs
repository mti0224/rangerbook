/* Nickname and avatar on the account page, with API fixtures only; no production traffic. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://member-ui.invalid';
const rows=JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json'),'utf8'));
const copy=(key,locale)=>rows.find(row=>row.key==='UI:member.'+key)[locale==='zh-Hant'?'zh_TW':locale];
const catalog=JSON.parse(fs.readFileSync(path.join(root,'res/v2/fast/avatars.json'),'utf8'));
const column={'zh-Hant':1,en:2,th:3,jp:4};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
// Real pictures for screenshots: a checkout of rangerbook_res.
const resources=process.env.QA_RESOURCES;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 const check=async(locale,width,theme)=>{
  const context=await browser.newContext({viewport:{width,height:950},deviceScaleFactor:2,serviceWorkers:'block'});
  await context.addInitScript(({locale,theme})=>{localStorage.setItem('rangerbook-language',locale);localStorage.setItem('rangerbook-theme',theme);},{locale,theme});
  let profile={available:true,nickname:null,avatar:null,avatarKind:null,nicknameChangeAt:null},missing=false,fail=null,youtuber=false;
  const errors=[],posts=[],images=[],broken=catalog.enemies[1];
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.hostname==='rangerbook-auth.warmycat.com'){
    const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    let json={ok:true};
    if(url.pathname==='/auth/me')json={logged_in:true,account:'fixture-user',role:'admin',youtuber};
    if(url.pathname==='/auth/security')json={totp_enabled:false,reauth_valid_for:0};
    if(url.pathname==='/auth/features')json={google:true};
    if(url.pathname==='/member/discord')json={available:false,linked:false};
    if(url.pathname.startsWith('/member/community/')){
     if(missing)return route.fulfill({status:404,json:{detail:'Not Found'},headers});
     if(req.method()==='POST'){
      const body=req.postDataJSON();posts.push([url.pathname.split('/').pop(),body]);
      if(fail)return route.fulfill({status:409,json:{detail:fail},headers});
      if(body.nickname)profile={...profile,nickname:body.nickname.trim(),nicknameChangeAt:new Date(Date.now()+30*864e5).toISOString()};
      if(body.avatar)profile={...profile,avatar:body.avatar,avatarKind:catalog.enemies.some(x=>x===body.avatar)?'enemy':'ranger'};
     }
     json=profile;
    }
    return route.fulfill({json,headers});
   }
   if(req.resourceType()==='image'){
    const code=url.pathname.match(/([^/]+?)(?:-thum)?\.png$/)?.[1];
    if(url.hostname==='res.warmycat.com'||url.hostname==='rangers.lerico.net'){
     images.push(url.href);assert.ok(!url.pathname.includes('-portrait-star'),'Avatars have no star badge');
     if(code===broken)return route.fulfill({status:404,body:''});
     const file=resources&&path.join(resources,code,code+'-thum.png');
     return route.fulfill({contentType:'image/png',body:file&&fs.existsSync(file)?fs.readFileSync(file):pixel});
    }
   }
   if(url.origin!==base)return route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/')||!name)name+='index.html';
   const file=path.join(root,name);
   return fs.existsSync(file)?route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
  });
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  const open=async(offered=true)=>{await page.goto(base+'/settings/');await page.locator('#community .rb-settings-lock:not([inert])').waitFor({state:'attached'});if(offered)await page.waitForFunction(()=>document.getElementById('memberProfileName').textContent);};
  const shot=async(name,target)=>{if(process.env.QA_SCREENSHOTS)await target.screenshot({path:path.join(process.env.QA_SCREENSHOTS,`profile-${name}-${locale}-${width}-${theme}.png`)});};
  const text=id=>page.locator('#'+id).innerText();
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'No horizontal overflow');
  await open();
  const card=page.locator('#memberProfile'),change=page.locator('#memberAvatarChange'),dialog=page.locator('.avatar-picker');await card.waitFor();
  assert.equal(await card.locator('h2').innerText(),copy('profileTitle',locale));
  assert.equal(await text('memberProfileName'),copy('nicknameNone',locale));
  assert.equal(await text('memberNicknameNote'),copy('nicknameRule',locale));
  assert.equal(await page.locator('#memberAvatarEmpty').isVisible(),true);
  await fits();await shot('empty',card);

  // Pick a Ranger by its name in any language.
  assert.equal(images.length,0,'No pictures before the picker opens');
  await page.locator('[name=nickname]').fill('typed first');
  await change.click();await dialog.waitFor();
  assert.equal(await dialog.locator('.avatar-choice').count(),60);
  assert.ok(images.length<=60,'Pictures load in batches');
  const ranger=catalog.rangers[0];
  await dialog.locator('input').fill(ranger[2].toUpperCase());
  const choice=dialog.locator(`[data-code="${ranger[0]}"]`);await choice.waitFor();
  assert.equal(await choice.innerText(),ranger[column[locale]]);
  await dialog.locator('input').fill('');await page.waitForTimeout(200);await shot('picker',page);
  await dialog.locator('input').fill('zzzz-none');assert.equal(await dialog.locator('.avatar-count').innerText(),copy('avatarNoResults',locale));
  await dialog.locator('input').fill(ranger[2]);await choice.click();
  await page.locator('#memberProfile .success').waitFor();
  assert.equal(await page.locator('#memberAvatarImage').getAttribute('src'),'https://res.warmycat.com/'+ranger[0]+'/'+ranger[0]+'-portrait.png');
  assert.equal(await page.locator('[name=nickname]').inputValue(),'typed first','Choosing an avatar keeps the unsaved nickname');
  await page.waitForFunction(()=>!document.body.classList.contains('modal-open')&&!document.querySelector('.avatar-picker'));

  // Enemies come straight from the picture host; one without a picture is not offered.
  await change.click();await dialog.locator('[data-kind=enemies]').click();
  const enemy=catalog.enemies[0];assert.equal(await dialog.locator('input').isVisible(),false,'Enemies have no names to search');await dialog.locator(`[data-code="${enemy}"]`).waitFor();
  await page.waitForFunction(code=>document.querySelector(`.avatar-picker [data-code="${code}"]`)?.hidden,broken);
  await page.waitForTimeout(200);await shot('enemies',page);
  await dialog.locator('.avatar-more').click();assert.equal(await dialog.locator('.avatar-choice').count(),120);
  await dialog.locator(`[data-code="${enemy}"]`).click();
  await page.waitForFunction(code=>document.getElementById('memberAvatarImage').src.includes(code),enemy);
  assert.equal(images.some(x=>x.includes('-portrait')&&x.includes(enemy)),false,'No portrait lookup for enemies');
  await change.click();await dialog.waitFor();
  assert.equal(await dialog.locator('[aria-pressed=true]').getAttribute('data-code'),enemy);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});

  // Nickname: server messages, then plain text and the 30-day lock.
  fail='member.nicknameTaken';await page.locator('[name=nickname]').fill('小明');await card.locator('button[type=submit]').click();
  await card.locator('.error').waitFor();assert.equal(await card.locator('.error').innerText(),copy('nicknameTaken',locale));
  fail=null;await page.locator('[name=nickname]').fill('角色');await card.locator('button[type=submit]').click();
  await card.locator('.success').waitFor();
  assert.equal(await text('memberProfileName'),'角色','A nickname is never translated');
  assert.equal(await page.locator('[name=nickname]').isDisabled(),true);
  assert.equal(await card.locator('button[type=submit]').isVisible(),false);
  assert.ok((await text('memberNicknameNote')).startsWith(copy('nicknameNext',locale).split('%N1')[0]));
  await fits();await shot('saved',card);
  assert.deepEqual(posts,[['avatar',{avatar:ranger[0]}],['avatar',{avatar:enemy}],['nickname',{nickname:'小明'}],['nickname',{nickname:'角色'}]]);
  // Whatever the server sends stays text.
  profile={...profile,nickname:'<img src=x onerror=window.hacked=1>'};await open();await card.waitFor();
  assert.equal(await text('memberProfileName'),profile.nickname);assert.equal(await page.evaluate(()=>window.hacked),undefined);
  // Only a YouTuber's name starts with the icon.
  assert.equal(await page.locator('#memberProfileName svg').count(),0);
  youtuber=true;profile={...profile,nickname:'角色'};await open();await card.waitFor();
  assert.equal(await page.locator('#memberProfileName').evaluate(el=>el.firstChild.dataset.memberBadge),'youtuber');
  assert.equal((await text('memberProfileName')).trim(),'角色');await fits();await shot('youtuber',card);
  // Members outside the trial, and an older API, see no card at all.
  profile={available:false,nickname:null,avatar:null,avatarKind:null,nicknameChangeAt:null};await open(false);await page.waitForTimeout(300);assert.equal(await card.isVisible(),false);
  missing=true;await open(false);await page.waitForTimeout(300);assert.equal(await card.isVisible(),false);
  assert.deepEqual(errors,[]);
  await context.close();
 };
 try{await Promise.all([['zh-Hant',1440,'dark'],['zh-Hant',390,'light'],['en',390,'light'],['jp',390,'dark'],['th',360,'light']].map(x=>check(...x)));console.log('Member profile checks passed');}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
