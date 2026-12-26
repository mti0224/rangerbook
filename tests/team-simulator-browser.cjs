/* Browser acceptance of the team simulator. Real V2 catalogs, synthetic accounts and teams. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..'),base='https://simulator-test.invalid',shots=process.env.QA_SHOTS;
const gear=(itemCode,attr4No,extra={})=>({itemCode,attr4No,attr4ValueGrade:8,currentEnchant:5,currentAdvancedEnchant:5,currentSkillPlusEnchant:5,currentSpecialEnchant:0,...extra});
const units=[
  {unitCode:'u1661e-ur2',level:171,talentGrade:3,awakeAbilityCode:'aab218_revive',equipMap:{WEAPON:gear('eq_2612_wpn_39',130018),ARMOR:gear('eq_2612_amr_49',120017),ACC:gear('eq_2612_acc_19',160018)}},
  {unitCode:'u1649h-mi',level:240,talentGrade:4,equipMap:{WEAPON:gear('eq_2305_wpn_08',120018)}},
  {unitCode:'u1649h-mi',level:200,talentGrade:0,equipMap:{}}
];
const teams={pvpteam:units,team1:{A:units.slice(0,1),B:units.slice(1)},team2:[],team3:[],team4:[],team5:[],guildwar:units};
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
async function open(browser,{locale='zh-Hant',user={logged_in:true,role:'admin',account:'qa'},viewport={width:1280,height:1000},theme='light',real=false,bound=true,touch=false}={}) {
  const context=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,serviceWorkers:'block',deviceScaleFactor:shots?2:1}),errors=[],calls=[];
  await context.addInitScript(([l,v])=>{localStorage.setItem('rangerbook-language',l);localStorage.setItem('rangerbook-theme',v);},[locale,theme]);
  const icon=fs.readFileSync(path.join(root,'assets/main_icon/icon.png'));
  await context.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.origin===base) {
      let name=decodeURIComponent(url.pathname);if(name.endsWith('/'))name+='index.html';
      const file=path.join(root,name),found=fs.existsSync(file);
      return r.fulfill({status:found?200:404,contentType:types[path.extname(file)]||'application/octet-stream',body:found?fs.readFileSync(file):''});
    }
    if(url.hostname==='rangerbook-auth.warmycat.com') {
      calls.push(r.request().method()+' '+url.pathname);
      const json=url.pathname==='/auth/me'?user:url.pathname==='/member/personal-teams'?{bound,teams:bound?teams:{}}:{};
      return r.fulfill({json,headers:{'access-control-allow-origin':base,'access-control-allow-credentials':'true'}});
    }
    if(url.hostname==='pvp-data.warmycat.com'){
      // Ten-Ranger legend teams; the league files stay unavailable.
      return url.pathname==='/player_teams.json'?r.fulfill({headers:{'access-control-allow-origin':base},json:{metadata:{},players:[12,40,70].map(rank=>({rank,detailKey:'legend-'+rank,teams:{pvpteam:[...Array(10)].map((_,i)=>units[i%3])}}))}}):r.fulfill({status:503});
    }
    if(r.request().resourceType()==='image'){
      // Screenshots can use a checkout of the image repository.
      const file=real&&process.env.QA_RES&&path.join(process.env.QA_RES,decodeURIComponent(url.pathname).replace(/^\/res\//,'/'));
      return r.fulfill({contentType:'image/png',body:file&&fs.existsSync(file)?fs.readFileSync(file):icon});
    }
    return r.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&/V2|simulator/i.test(m.text()))errors.push(m.text());});
  await page.goto(base+'/team-simulator/',{waitUntil:'domcontentloaded'});
  return {context,page,errors,calls};
}
const link='.gt-user-navigation a[href$="/team-simulator/"]';
const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
(async()=>{
  const browser=await chromium.launch({headless:true});
  try {
    // Visitors, members and unfinished sign-ins see neither the link nor the page.
    for(const user of [{logged_in:false,role:'user'},{logged_in:true,role:'user'},{logged_in:true,role:'super_admin',mfa_required:true}]) {
      const {context,page}=await open(browser,{user});
      await page.waitForFunction(()=>/管理員/.test(document.querySelector('#tsGate').textContent));
      assert.equal(await page.locator('#tsGate').getAttribute('data-i18n'),'simulator.adminOnly');
      assert.equal(await page.locator('#teamSimulator').isVisible(),false);
      assert.equal(await page.locator(link).evaluate(a=>a.hidden),true);
      await context.close();
    }
    await Promise.all(['zh-Hant','en','th','jp'].map(async locale=>{
      const {context,page,errors,calls}=await open(browser,{locale});
      await page.locator('#tsContent').waitFor();
      assert.equal(await page.locator('[data-slot-index]').count(),10);
      assert.equal(await page.locator(link).evaluate(a=>!a.hidden&&a.previousElementSibling.dataset.i18n==='nav.teamAnalysis'&&a.getAttribute('aria-current')==='page'),true);
      // Manual entry.
      await page.locator('[data-slot-index="3"]').click();
      const box=page.locator('.ts-picker');await box.waitFor();
      await box.locator('[data-filter=star]').selectOption('9');await box.locator('[data-filter=element]').selectOption('TREE');
      const analysis=page.locator('#pvpPlayerTeamAnalysis');assert.equal(await analysis.isVisible(),false);
      assert.equal(await page.locator('#tsHelp').count(),0);
      // The team card keeps its distance from the page title, with and without a status line.
      assert.ok(await page.evaluate(()=>document.querySelector('#tsContent').getBoundingClientRect().top-document.querySelector('.page-title').getBoundingClientRect().bottom)>=15);
      await box.locator('[data-code="u1661e-ur2"]').click();await page.locator('#tsDetail').waitFor();
      assert.equal(await page.locator('#tsDetail').evaluate(d=>d.matches(':modal')),true);
      const rate=page.locator('#tsData .ts-skill').first().locator('dd').first();
      assert.equal(await rate.textContent(),'30%(+15%)');
      assert.equal(await rate.locator('.ts-bonus').evaluate(e=>getComputedStyle(e).color),'rgb(200, 30, 30)');
      assert.equal(await page.locator('#tsSettings [data-field=talent]').count(),5);assert.equal(await page.locator('#tsSettings .ts-ranger-head').locator('img[src*=star_layer]').count(),0);
      // The major talent shows the game's own sentence only.
      assert.doesNotMatch(await page.locator('#tsData .ts-talent-list li').first().innerText(),/｜/);
      await page.locator('[data-field=talent][value="0"]').check();
      assert.equal(await rate.textContent(),'30%');
      assert.equal(await page.locator('#tsData .ts-talents .ts-off').count(),4);
      const hp=page.locator('[data-stat=hp] dd'),before=await hp.textContent();
      await page.locator('[data-field=unitLevelNumber]').fill('1');
      assert.equal(await hp.textContent(),'168,500');assert.notEqual(before,'168,500');
      // The slider has no inner spacing, so its thumb reaches both ends of the track.
      const slider=page.locator('[data-field=unitLevel]'),track=await slider.boundingBox(),y=track.y+track.height/2;
      assert.equal(await slider.evaluate(e=>{const s=getComputedStyle(e);return [s.paddingLeft,s.paddingRight,s.borderLeftWidth,s.borderRightWidth].join();}),'0px,0px,0px,0px');
      for(const [x,level] of [[track.x+track.width-1,'180'],[track.x+1,'1']]) {
        await page.mouse.move(track.x+track.width/2,y);await page.mouse.down();await page.mouse.move(x,y,{steps:4});await page.mouse.up();
        assert.equal(await page.locator('[data-field=unitLevelNumber]').inputValue(),level);
      }
      await page.locator('[data-field=unitLevelNumber]').fill('');await page.locator('[data-field=unitLevelNumber]').fill('999');await page.keyboard.press('Tab');
      assert.equal(await page.locator('[data-field=unitLevelNumber]').inputValue(),'180');assert.equal(await hp.textContent(),before);
      assert.equal(await page.locator('[data-field=awake][value=""]').count(),0);assert.equal(await page.locator('.ts-icon-field legend strong').count(),0);assert.equal(await page.locator('[data-field=awake]').first().isChecked(),true);
      const other=page.locator('[data-field=awake]').nth(1);await other.check();assert.equal(await other.isChecked(),true);
      await page.locator('[data-field=awake][value=aab218_revive]').check();assert.equal(await page.locator('#tsData .ts-talents em').count(),1);
      // INT weapon works on this Ranger, an AGI armour does not.
      await page.locator('[data-action=pick-gear][data-gear-slot=WEAPON]').click();await page.locator('.ts-picker .ts-search').waitFor();
      await page.locator('.ts-picker [data-filter=star]').selectOption('9');await page.locator('.ts-picker [data-code=eq_2612_wpn_39]').click();
      const fold=page.locator('[data-action=fold-gear][data-gear-slot=WEAPON]'),body=page.locator('#tsGear-WEAPON');
      assert.equal(await body.isVisible(),false,'equipment starts folded');await fold.click();
      const option='EQUIP:GEAR_FILTER_SKL_PROB_MUL_nm';
      await page.locator('[data-field=option][data-gear-slot=WEAPON]').selectOption(option);assert.equal(await rate.textContent(),'30%(+40%)');
      await page.locator('[data-field="grade:advanced"]').selectOption('1');assert.equal(await rate.textContent(),'30%(+31%)');
      await page.locator('[data-field="level:advanced"][data-gear-slot=WEAPON]').selectOption('0');assert.equal(await rate.textContent(),'30%(+11%)');
      assert.equal(await page.locator('[data-field="level:spec"][data-gear-slot=WEAPON]').inputValue(),'0');
      await page.locator('[data-field="level:spec"][data-gear-slot=WEAPON]').selectOption('2');assert.equal(await page.locator('[data-field="level:advanced"][data-gear-slot=WEAPON]').inputValue(),'5');
      await page.locator('[data-action=pick-gear][data-gear-slot=ARMOR]').click();await page.locator('.ts-picker [data-filter=usable]').check();
      assert.equal(await page.locator('.ts-picker .ts-choice.ts-off').count(),0);
      await page.locator('.ts-picker [data-filter=usable]').uncheck();await page.locator('.ts-picker [data-code=eq_2612_amr_49]').click();
      assert.equal(await page.locator('.is-selected .pvp-player-unit-equipment-slot.ts-off').count(),1);
      assert.ok(await page.locator('.ts-effect.ts-off').count()>=1);
      // Basic effects are chosen by the levels that the game divides their range into.
      const armour=await page.evaluate(()=>sessionStorage.getItem('rangerbook-team-simulator'));
      await page.locator('[data-action=pick-gear][data-gear-slot=ARMOR]').click();await page.locator('.ts-picker .ts-search').waitFor();
      await page.locator('.ts-picker [data-filter=star]').selectOption('6');
      for(let i=0;i<20&&!await page.locator('.ts-picker [data-code=eq_amr_0046]').count();i++)await page.locator('.ts-picker .ts-more').click();
      await page.locator('.ts-picker [data-code=eq_amr_0046]').click();await page.locator('[data-action=fold-gear][data-gear-slot=ARMOR]').click();
      const roll=page.locator('[data-field="roll:EQUIP:GEAR_FILTER_SKLRE_PROB_MUL_nm"][data-gear-slot=ARMOR]');
      assert.equal(await roll.locator('option').count(),21);await roll.selectOption({index:5});
      assert.equal(await roll.inputValue(),'10.3');assert.match(await page.locator('#tsGear-ARMOR .ts-effects').first().innerText(),/61\.8%/);
      assert.ok(await fits(page));if(shots&&locale==='zh-Hant'){await roll.scrollIntoViewIfNeeded();await page.locator('#tsGear-ARMOR').evaluate(e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:path.join(shots,'levels-zh.png')});}
      await page.locator('[data-action=fold-gear][data-gear-slot=ARMOR]').click();
      await page.locator('[data-action=pick-gear][data-gear-slot=ARMOR]').click();await page.locator('.ts-picker [data-code=eq_2612_amr_49]').click();
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('rangerbook-team-simulator')),armour);
      // Closing the dialog shows the same sections as the team analysis page.
      await page.locator('#tsDetailClose').click();await analysis.locator('.ta-columns').waitFor();
      assert.deepEqual(await analysis.locator('.ta-panel').evaluateAll(n=>n.map(x=>x.classList[1])),['ta-radar-panel','ta-overview-panel','ta-role-panel','ta-equipment-panel']);
      // The legend comparison replaces the Ranger breakdown and follows every change of the team.
      const score=()=>analysis.locator('.ta-sim-total strong').textContent();
      // The analysis drawn before the equipment was chosen stays until the close event.
      await page.waitForFunction(()=>[...document.querySelectorAll('#pvpPlayerTeamAnalysis [data-similarity-section=inactive] li')].length===2);const one=await score();
      assert.equal(await analysis.locator('.ta-role-tabs').count(),0);
      assert.equal(await analysis.locator('[data-similarity-part]').count(),5);
      assert.equal(await analysis.locator('[data-similarity-current-league]').count(),0,'a simulated team has no player league');
      assert.equal(await analysis.locator('[data-similarity-rating]').count(),0,'nor a rating');
      await analysis.locator('.ta-members [data-analysis-unit="0"]').click();await page.locator('#tsDetail').waitFor();
      await page.mouse.click(3,3);await page.locator('#tsDetail').waitFor({state:'hidden'});
      // A reload keeps the team.
      await page.reload();await analysis.locator('.ta-columns').waitFor();
      await page.locator('[data-slot-index="3"]').click();await page.locator('#tsDetail').waitFor();assert.equal(await page.locator('[data-field="level:spec"][data-gear-slot=WEAPON]').inputValue(),'2');
      // A reload keeps the opened item, and folding hides one item's settings only.
      assert.deepEqual([await fold.getAttribute('aria-expanded'),await body.isVisible(),await page.locator('#tsGear-ARMOR').isVisible()],['true',true,false]);
      await fold.click();assert.deepEqual([await body.isVisible(),await page.locator('#tsDetail').isVisible()],[false,true]);
      // Import: every own team except the guild war team, and nothing is written.
      await page.keyboard.press('Escape');await page.locator('#tsDetail').waitFor({state:'hidden'});
      await page.locator('#tsImport').click();await page.locator('[data-team]').first().waitFor();
      assert.deepEqual(await page.locator('[data-team]').evaluateAll(n=>n.map(x=>x.dataset.team)),['pvpteam','team1']);
      await page.locator('[data-team=team1]').click();await page.waitForFunction(()=>document.querySelectorAll('.ts-empty-slot').length===7);
      await analysis.locator('.ta-sim-total').waitFor();assert.ok(parseInt(await score())>parseInt(one),'three legend Rangers score higher than one');
      // An eight-star Ranger has no awakened ability field.
      await page.locator('[data-slot-index="1"]').click();await page.locator('#tsDetail').waitFor();
      assert.equal(await page.locator('[data-field=talent]').count(),5);assert.equal(await page.locator('[data-field=awake]').count(),0);
      await page.locator('#tsDetail .ts-close').first().click();await page.locator('#tsDetail').waitFor({state:'hidden'});
      await page.locator('[data-slot-index="0"]').click();await page.locator('#tsDetail').waitFor();
      assert.equal(await body.isVisible(),false,'folding applies to every Ranger');await fold.click();
      const columns=await page.locator('#tsData .ts-table').evaluateAll(n=>n.map(x=>[...x.querySelectorAll('th')].map(h=>Math.round(h.getBoundingClientRect().width)).join()));
      assert.ok(columns.length>1&&new Set(columns).size===1,columns.join(' '));
      assert.equal(await page.locator('[data-field=unitLevelNumber]').inputValue(),'171');assert.equal(await page.locator('[data-field=awake]:checked').inputValue(),'aab218_revive');
      assert.equal(await page.locator('[data-field="grade:advanced"][data-gear-slot=WEAPON]').inputValue(),'9');
      assert.ok(calls.every(c=>c.startsWith('GET ')||c.startsWith('OPTIONS ')),calls.join());
      const text=await page.locator('main').innerText();
      assert.doesNotMatch(text,/simulator\.|undefined|NaN|\[object|%N\d|<#/,locale);
      if(locale!=='zh-Hant'&&locale!=='jp')assert.doesNotMatch(text,/[一-鿿]/,locale+': '+text.match(/.*[一-鿿].*/)?.[0]);
      assert.equal(await page.locator('#tsDetail [data-ts-status]').textContent(),'');
      const wide=()=>page.locator('.ts-detail-panels > section').evaluateAll(n=>n.every(x=>x.scrollWidth<=x.clientWidth+1));
      for(const [width,theme] of [[1280,'light'],[768,'dark'],[390,'light'],[320,'dark']]) {
        await page.setViewportSize({width,height:900});await page.evaluate(v=>document.documentElement.dataset.theme=v,theme);
        assert.ok(await fits(page),`${locale} ${width}`);assert.ok(await wide(),`${locale} ${width} dialog`);
        if(width<=900)for(const view of ['settings','data']) {
          await page.locator(`#tsViews [data-view=${view}]`).click();
          assert.deepEqual([await page.locator('#tsSettings').isVisible(),await page.locator('#tsData').isVisible()],[view==='settings',view==='data']);
          assert.ok(await wide(),`${locale} ${width} ${view}`);
        }
      }
      // Removing the Ranger closes the dialog.
      await page.locator('#tsViews [data-view=settings]').click();await page.locator('[data-action=remove-ranger]').click();await page.locator('#tsDetail').waitFor({state:'hidden'});
      // The dialog hides before its close event redraws the team.
      await page.waitForFunction(()=>document.querySelectorAll('.ts-empty-slot').length===8);
      await page.locator('#tsClear').click();assert.equal(await page.locator('.ts-empty-slot').count(),8);
      await page.locator('#tsClear').click();assert.equal(await page.locator('.ts-empty-slot').count(),10);
      assert.equal(await analysis.isVisible(),false);
      assert.deepEqual(errors,[]);await context.close();console.log('TEAM_SIMULATOR_OK',locale);
    }));
    const none=await open(browser,{bound:false});await none.page.locator('#tsContent').waitFor();await none.page.locator('#tsImport').click();
    await none.page.locator('.ts-dialog a[href$="/personal-teams/"]').waitFor();await none.context.close();
    // Choosing on a phone leaves the menu closed and unfocused; keyboards keep their place.
    for(const touch of [true,false]) {
      const {context,page,errors}=await open(browser,{touch});await page.locator('#tsContent').waitFor();
      await page.locator('#tsImport').click();await page.locator('[data-team=pvpteam]').click();await page.locator('[data-slot-index="0"]').click();
      await page.locator('[data-action=fold-gear][data-gear-slot=WEAPON]').click();
      const level=page.locator('[data-field="level:basic"][data-gear-slot=WEAPON]');
      await level.focus();await level.selectOption('1');assert.equal(await level.inputValue(),'1');
      assert.equal(await level.evaluate(e=>e.nextElementSibling===document.activeElement),!touch,touch?'a chosen menu stays closed':'keyboard focus is kept');
      assert.deepEqual(errors,[]);await context.close();
    }
    if(shots)for(const [name,options] of [['desktop-zh',{viewport:{width:1360,height:1000}}],['mobile-dark-zh',{viewport:{width:390,height:844},theme:'dark'}],['desktop-en',{viewport:{width:1360,height:1000},locale:'en'}]]) {
      const {context,page}=await open(browser,{...options,real:true});await page.locator('#tsContent').waitFor();
      await page.locator('#tsImport').click();await page.locator('[data-team=pvpteam]').click();await page.locator('.ta-columns').waitFor();
      await page.waitForLoadState('networkidle');await page.screenshot({path:path.join(shots,name+'.png'),fullPage:true});
      await page.locator('[data-slot-index="0"]').click();await page.waitForTimeout(800);if(await page.locator('#tsViews').isVisible())await page.locator('#tsViews [data-view=settings]').click();
      await page.screenshot({path:path.join(shots,name+'-dialog.png')});
      if(await page.locator('#tsViews').isVisible())await page.locator('#tsViews [data-view=data]').click();
      await page.locator('#tsData .ts-skill').first().scrollIntoViewIfNeeded();await page.locator('#tsData').evaluate(e=>{e.scrollTop=e.querySelector('.ts-skill').offsetTop-120;});await page.waitForTimeout(300);await page.screenshot({path:path.join(shots,name+'-data.png')});
      if(name==='desktop-zh'){await page.locator('[data-action=pick-gear][data-gear-slot=WEAPON]').click();await page.waitForTimeout(1500);await page.screenshot({path:path.join(shots,'picker-zh.png')});}
      await context.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
