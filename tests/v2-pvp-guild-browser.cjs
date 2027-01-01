/* Synthetic public statistics; real V2 entity catalogs. No real account login. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.AUDIT_BASE_URL||'http://127.0.0.1:4187';
const metadata={generatedAtUtc:'2026-10-12T14:04:22Z',league:'LEGEND',rankingCount:2,sampleCount:2,guildCount:2};
const fixtures={
 'usage.json':{metadata,rangers:[{rank:1,rangerId:'u1535e-brown',name:'Obsolete fixture name',star:'9星',type:'力量型',element:'光',playerCount:2,appearanceCount:2,usageRate:100,equipmentUsage:{WEAPON:[{code:'eq_2507_wpn_08',count:2,rate:100}],ARMOR:[{code:'__NONE__',count:2,rate:100}],ACC:[]},awakeningUsage:[{code:'aab601_clone2',count:2,rate:100}],talentUsage:[],equipmentCombinationUsage:[{WEAPON:'eq_2507_wpn_08',ARMOR:'__NONE__',ACC:'eq_2612_acc_59',count:2,rate:100}]}]},
 'gear_usage.json':{metadata,rangers:['u1535e-brown'],equipment:['eq_2507_wpn_08'],players:[[1,[[0,[0,110001,5,5,5,5],0,0]]],[2,[[0,[0,110001,5,5,2,0],0,0]]]]},
 'leaderboard.json':{metadata,players:[{rank:1,detailKey:'qa-player',displayName:'QA Player',score:100,level:300},{rank:2,detailKey:'qa-missing',displayName:'QA No Team',score:90,level:300}]},
 'player_teams.json':{metadata,players:[{rank:2,detailKey:'qa-player',teams:{pvpteam:['u1535e-brown','u1550e-moon','u1535e-brown','u1550e-moon','u1535e-brown','u1550e-moon','u1535e-brown'].map((unitCode,i)=>i===6?{unitCode}:{unitCode,level:240,talentGrade:i})}}]},
 'guildwar_ranking.json':{metadata,guilds:[{rank:1,uid:'qa-a',guildName:'QA Guild A',score:100,curMemberCount:1,maxMemberCount:50,tier:'LEGEND'},{rank:2,uid:'qa-b',guildName:'QA Guild B',score:99,curMemberCount:1,maxMemberCount:50,tier:'LEGEND'}]},
 'guildwar_usage_index_LEGEND.json':{metadata,rangers:[{rank:1,unitCode:'u1550e-moon',playerCount:2,appearanceCount:2,guildCount:2,usageRate:100}]},
 'guildwar_data_LEGEND.json':{metadata,guilds:[{rank:2,uid:'qa-a',guildName:'QA Guild A',members:[{displayName:'QA Member A',level:300,guildwar:[{unitCode:'u1550e-moon',level:240},{unitCode:'u1535e-brown'}]}]},{rank:1,uid:'qa-b',guildName:'QA Guild B',members:[{displayName:'QA Member B',level:299,guildwar:{TEAM:[{unitCode:'u1550e-moon',level:240,equipMap:{WEAPON:'eq_2507_wpn_08'}}]}}]}]}
};
/* Gear inside a Ranger popup opens the gear popup; closing it returns to the Ranger. */
async function gearPopup(page,ranger,id) {
 const gear=page.locator('#gearModal');
 const returned=async how=>{
  assert.ok(await gear.isHidden(),how+' closes the gear popup');
  assert.ok(await page.locator(ranger).isVisible(),how+' keeps the Ranger popup open');
  assert.ok(await page.evaluate(()=>document.body.classList.contains('modal-open')),how+' keeps the page locked');
 };
 assert.equal(await page.locator(ranger+' [data-gear-code="__NONE__"]').count(),0,'Empty slots are not clickable');
 const trigger=page.locator(`${ranger} [data-gear-code="${id}"]`).first();
 const name=await page.evaluate(k=>window.RangerbookV2.render('EQUIP:'+k+'_nm',window.RangerbookV2.locale),id);
 await trigger.click();
 await gear.locator('.gear-detail-link').waitFor();
 await page.waitForFunction(n=>document.querySelector('#gearModalTitle')?.textContent.trim()===n,name);
 const copy=await gear.innerText();
 assert.ok(!/undefined|NaN|Infinity|%(?:N\d*|d)/.test(copy),copy);
 assert.equal(await gear.locator('[data-gear-section]').count(),4);
 assert.ok((await gear.locator('.gear-detail-link').getAttribute('href')).endsWith('gear/?detail='+id));
 await page.locator('#gearModalCloseBtn').click();await returned('Close button');
 await trigger.click();await gear.locator('.gear-detail-link').waitFor();
 await page.mouse.click(5,450);await returned('Clicking outside');
 await trigger.press('Enter');await gear.locator('.gear-detail-link').waitFor();
 await page.keyboard.press('Escape');await returned('Escape');
 await page.keyboard.press('Escape');assert.ok(await page.locator(ranger).isHidden(),'A second Escape closes the Ranger popup');
 assert.ok(!await page.evaluate(()=>document.body.classList.contains('modal-open')));
}
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  for(const locale of ['zh-Hant','en','th','jp']) {
   // These API fixtures use Playwright routing, which cannot intercept worker
   // requests. Actual controlled-network behavior is covered by pwa-browser.cjs.
   const context=await browser.newContext({viewport:{width:1200,height:900},serviceWorkers:'block'});
   await context.addInitScript(l=>localStorage.setItem('rangerbook-language',l),locale);
   let role='user';
   await context.route('**/rangerbook-auth.warmycat.com/**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({logged_in:role==='admin',role,account:role==='admin'?'qa-admin':null})}));
   await context.route('**/www.googletagmanager.com/**',r=>r.abort());
   await context.route(/pvp-data\.warmycat\.com|\/guildwar-data\//,r=>{
    const fixture=fixtures[new URL(r.request().url()).pathname.split('/').pop()];
    return r.fulfill({status:fixture?200:404,contentType:'application/json',body:JSON.stringify(fixture||{})});
   });
   const page=await context.newPage(),errors=[],legacy=[];
   page.setDefaultTimeout(60000);page.setDefaultNavigationTimeout(60000);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{const u=new URL(r.url());if(u.origin===new URL(base).origin&&u.pathname.includes('/res/')&&!u.pathname.includes('/res/v2/'))legacy.push(u.pathname)});
   await page.goto(base+'/pvp/usage/',{waitUntil:'domcontentloaded'});
   const usage=page.locator('#pvpUsageBody [data-ranger-id="u1535e-brown"]');await usage.waitFor();
   const expected=await page.evaluate(()=>window.RangerbookV2.render('UNIT:u1535e-brown_nm',window.RangerbookV2.locale));
   await page.waitForFunction(n=>document.querySelector('#pvpUsageBody .pvp-ranger-name')?.textContent.trim()===n,expected);
   await usage.click();await page.locator('#pvpUsageModal:not([hidden]) .pvp-equipment-card').first().waitFor();
   assert.ok(!/NaN|Infinity|%(?:N\d*|d)/.test(await page.locator('#pvpUsageModalContent').innerText()));
   await gearPopup(page,'#pvpUsageModal','eq_2507_wpn_08');
   await usage.click();
   await page.locator('#pvpUsageModal [data-pvp-section="effects"] .pvp-option-row').first().waitFor();
   assert.equal(await page.locator('#pvpUsageModal .pvp-gear-star').count(),3,'Each item shows its star');
   await gearPopup(page,'#pvpUsageModal','eq_2612_acc_59');
   await page.goto(base+'/pvp/gear-usage/',{waitUntil:'domcontentloaded'});
   await page.locator('#pvpUsageBody [data-gear-id="eq_2507_wpn_08"]').click();
   assert.equal((await page.locator('[data-gear-rangers] .pvp-option-title').innerText()).trim(),expected,'The Ranger ranking uses the shared names');
   assert.deepEqual(await page.locator('.pvp-upgrade-icon').evaluateAll(x=>x.map(i=>i.src.split('/').pop()).sort()),['gear_skillplus_upgrade_2.png','gear_specialized_upgrade_max.png']);
   assert.ok(!/undefined|NaN|Infinity|%(?:N\d*|d)/.test(await page.locator('main').innerText()+await page.locator('#pvpUsageModalContent').innerText()));
   const teamRequests=[];
   page.on('request',r=>{if(r.url().includes('/player_teams'))teamRequests.push(r.url())});
   await page.goto(base+'/pvp/leaderboard/',{waitUntil:'domcontentloaded'});
   await page.locator('.pvp-player-row').first().waitFor();
   const teamToggle=page.locator('#pvpLeaderboardShowTeams');
   assert.ok(!await teamToggle.isChecked(),'Teams are hidden until the player asks for them');
   assert.ok(await page.locator('#pvpLeaderboardTeamHead').isHidden());
   assert.equal(await page.locator('.pvp-defense-cell').count(),0);
   await page.locator('.pvp-team-toggle').getByText({'zh-Hant':'顯示防守隊伍',en:'Show defense teams',th:'แสดงทีมป้องกัน',jp:'防衛チームを表示'}[locale],{exact:true}).waitFor();
   assert.deepEqual(teamRequests,[],'The large team file is not requested while teams are hidden');
   await page.locator('.pvp-player-row').first().click();
   await page.locator('#pvpPlayerTeamGrid .pvp-player-unit-button').first().waitFor();
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('.pvp-defense-cell').count(),0,'Opening a team keeps the column hidden');
   await teamToggle.check();
   await page.locator('.pvp-defense-unit').first().waitFor();
   assert.equal(teamRequests.length,1,'The team popup and the column share one request');
   await teamToggle.uncheck();
   assert.equal(await page.locator('.pvp-defense-cell').count(),0);
   await teamToggle.check();
   await page.reload({waitUntil:'domcontentloaded'});
   assert.ok(await teamToggle.isChecked(),'The choice is remembered');
   await page.locator('.pvp-defense-unit').first().waitFor();
   const defense=await page.evaluate(()=>[...document.querySelectorAll('.pvp-player-row')].map(row=>[row.querySelectorAll('.pvp-defense-unit').length,row.querySelector('.pvp-defense-empty')?.textContent||'']));
   assert.deepEqual(defense,[[7,''],[0,'—']],'Defense teams stay in one column and never fall back to another player by rank');
   await page.locator('.pvp-player-row').first().hover();
   for(const theme of ['light','dark']){
    const cells=await page.evaluate(async value=>{const root=document.documentElement,old=root.dataset.theme;root.dataset.theme=value;await new Promise(done=>setTimeout(done,400));const colors=[...document.querySelectorAll('.pvp-player-row > td')].map(x=>getComputedStyle(x).backgroundColor);if(old===undefined)delete root.dataset.theme;else root.dataset.theme=old;return colors},theme);
    assert.ok(cells.length&&cells.every(color=>color==='rgba(0, 0, 0, 0)'),`Leaderboard cells show the row colour in the ${theme} theme`);
   }
   assert.equal((await page.locator('.pvp-leaderboard-table th').nth(2).innerText()).trim(),{'zh-Hant':'防守隊伍',en:'Defense Team',th:'ทีมป้องกัน',jp:'防衛チーム'}[locale]);
   assert.deepEqual(await page.locator('.pvp-defense-member').evaluateAll(items=>items.map(x=>[x.querySelector('.pvp-defense-level')?.textContent||'',x.querySelectorAll('.pvp-player-unit-talent-corner').length])),
    [['Lv. 240',0],['Lv. 240',1],['Lv. 240',1],['Lv. 240',1],['Lv. 240',1],['Lv. 240',0],['',0]],'Levels and talents follow each Ranger; missing values stay blank');
   await page.locator('.pvp-player-row').first().click();
   await page.locator('#pvpPlayerTeamGrid .pvp-player-unit-button').first().waitFor();
   assert.ok((await page.locator('#pvpPlayerTeamGrid').innerText()).includes(expected));
   assert.deepEqual(await page.locator('#pvpPlayerTeamGrid .pvp-player-unit-button').evaluateAll(items=>items.map(x=>x.querySelector('.pvp-player-unit-level')?.textContent||'')),[...Array(6).fill('Lv. 240'),'']);
   role='admin';
   await page.goto(base+'/guildwar/usage/',{waitUntil:'domcontentloaded'});
   await page.locator('#guildUsageBody [data-ranger-id="u1550e-moon"]').click();
   await page.locator('#guildUsageModal .modal-frame-title').waitFor();
   assert.ok(!/NaN|Infinity|%(?:N\d*|d)/.test(await page.locator('#guildUsageModalContent').innerText()));
   await gearPopup(page,'#guildUsageModal','eq_2507_wpn_08');
   role='user';
   await page.goto(base+'/guildwar/ranking/',{waitUntil:'domcontentloaded'});
   await page.locator('.guildwar-rank-row').first().click();
   await page.locator('.guildwar-member-name').first().waitFor();
   assert.equal(await page.locator('.guildwar-member-name').first().innerText(),'QA Member A','Guild identity must survive independent rank changes');
   assert.equal(await page.locator('.guildwar-member-team-button').count(),0,'Guests cannot view administrator-only teams');
   role='admin';
   await page.goto(base+'/guildwar/ranking/',{waitUntil:'domcontentloaded'});
   await page.locator('.guildwar-rank-row').first().click();
   await page.locator('.guildwar-member-team-button').first().click();
   await page.locator('#guildwarPlayerTeamGrid .pvp-player-unit-button').first().waitFor();
   assert.deepEqual(await page.locator('#guildwarPlayerTeamGrid .pvp-player-unit-button').evaluateAll(items=>items.map(x=>x.querySelector('.pvp-player-unit-level')?.textContent||'')),['Lv. 240',''],'Guild War cards show each known Ranger level');
   assert.deepEqual(legacy,[]);assert.deepEqual(errors,[]);
   console.log('V2_PVP_GUILD_OK '+locale+' usage/equipment/player team/guild identity/guest gate');
   await context.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
