/* Discord link on the account page, with API fixtures only; no production traffic. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),base='https://member-ui.invalid';
const rows=JSON.parse(fs.readFileSync(path.join(root,'assets/locales/sitewide-overrides.json'),'utf8'));
const copy=(key,locale)=>rows.find(row=>row.key==='UI:member.'+key)[locale==='zh-Hant'?'zh_TW':locale];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
 const check=async(locale,width,theme)=>{
  const context=await browser.newContext({viewport:{width,height:950},deviceScaleFactor:2,serviceWorkers:'block'});
  await context.addInitScript(({locale,theme})=>{localStorage.setItem('rangerbook-language',locale);localStorage.setItem('rangerbook-theme',theme);},{locale,theme});
  let link={available:true,linked:false,name:null,linkedAt:null},expiresIn=600,missing=false;
  const errors=[],posts=[];
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.hostname==='rangerbook-auth.warmycat.com'){
    const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(req.method()==='POST')posts.push(url.pathname);
    let json={ok:true};
    if(url.pathname==='/auth/me')json={logged_in:true,account:'fixture-user',role:'user'};
    if(url.pathname==='/auth/security')json={totp_enabled:false,reauth_valid_for:0};
    if(url.pathname==='/auth/features')json={google:true};
    if(url.pathname==='/member/discord'){if(missing)return route.fulfill({status:404,json:{detail:'Not Found'},headers});json=link;}
    if(url.pathname==='/member/discord/code')json={code:'ABCD2345',expiresIn};
    if(url.pathname==='/member/discord/unlink')link={...link,linked:false,name:null,linkedAt:null};
    return route.fulfill({json,headers});
   }
   if(url.origin!==base)return route.abort();
   let name=decodeURIComponent(url.pathname).slice(1);if(name.endsWith('/')||!name)name+='index.html';
   const file=path.join(root,name);
   return fs.existsSync(file)?route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
  });
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  const open=async()=>{await page.goto(base+'/account/');await page.locator('#memberSecurityArea').waitFor();};
  const shot=async name=>{if(process.env.QA_SCREENSHOTS)await page.locator('#memberDiscord').screenshot({path:path.join(process.env.QA_SCREENSHOTS,`discord-${name}-${locale}-${width}-${theme}.png`)});};
  await open();
  const card=page.locator('#memberDiscord');await card.waitFor();
  assert.equal(await card.locator('h2').innerText(),copy('discordTitle',locale));
  assert.equal(await page.locator('#memberDiscordStatus').innerText(),copy('discordNotLinked',locale));
  assert.equal(await page.locator('#memberDiscordIntro').textContent(),['discordIntroBefore','discordServer','discordIntroAfter'].map(key=>copy(key,locale)).join(''));
  assert.equal(await page.locator('#memberDiscordIntro a').getAttribute('href'),'https://discord.gg/H8YcgdJtc7');
  // No password proof is needed: a link only lets Discord show the member's own teams.
  await page.locator('#memberDiscordCreate').click();
  await page.locator('#memberDiscordCodePanel').waitFor();
  assert.equal(await page.locator('#memberDiscordCode').innerText(),'ABCD2345');
  assert.match(await page.locator('#memberDiscordExpires').innerText(),/(10:00|09:5\d)/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'No horizontal overflow');
  await shot('code');
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('ABCD2345')),false,'The code is never stored');
  // The member uses the code in Discord, then returns to this tab.
  link={available:true,linked:true,name:'fixture <b>name</b>',linkedAt:'2026-12-30T10:00:00Z'};
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('#memberDiscordUnlink').waitFor();
  assert.equal(await page.locator('#memberDiscordStatus').innerText(),copy('discordLinked',locale).replace('%N1',link.name));
  assert.equal(await page.locator('#memberDiscordCodePanel').isVisible(),false);
  await shot('linked');
  await page.locator('#memberDiscordUnlink').click();
  await page.locator('#memberDiscord .success').waitFor();
  assert.equal(await page.locator('#memberDiscordStatus').innerText(),copy('discordNotLinked',locale));
  expiresIn=2;await page.locator('#memberDiscordCreate').click();await page.locator('#memberDiscordCodePanel').waitFor();
  await page.locator('#memberDiscord .error').waitFor();
  assert.equal(await page.locator('#memberDiscord .error').innerText(),copy('discordExpired',locale));
  assert.equal(await page.locator('#memberDiscordCodePanel').isVisible(),false);
  assert.deepEqual(posts,['/member/discord/code','/member/discord/unlink','/member/discord/code']);
  // An account the API does not allow, and an older API, see no card at all.
  link={available:false,linked:false,name:null,linkedAt:null};await open();await page.waitForTimeout(300);
  assert.equal(await card.isVisible(),false);
  missing=true;await open();await page.waitForTimeout(300);assert.equal(await card.isVisible(),false);
  assert.deepEqual(errors,[]);
  await context.close();
 };
 try{await Promise.all([['zh-Hant',1440,'dark'],['en',390,'light'],['jp',390,'dark'],['th',360,'light']].map(x=>check(...x)));console.log('Discord link checks passed');}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
