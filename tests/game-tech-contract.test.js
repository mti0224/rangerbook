const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname,"..",file),"utf8");
const shell = read("assets/js/site.js");
const theme = read("assets/css/game-tech.css");
const homepage = read("index.html");

test("shared shell preserves light/dark choice and public nav", () => {
  assert.match(shell,/const THEME_KEY = "rangerbook-theme"/);
  assert.match(shell,/document\.documentElement\.dataset\.theme = theme/);
  assert.match(shell,/loadStylesheet\("game-tech\.css", "20261225-modal1"\)/);
  assert.match(shell,/nav\.cloneNode\(true\)/);
  assert.match(theme,/html\[data-theme="dark"\] body\.gt-app/);
  assert.match(theme,/max-width: 1120px/);
});
test("home tool cards retain left-image/right-text structure and original image assets",()=>{
  assert.match(homepage,/class="home-tool-image-wrap"/);
  assert.match(homepage,/class="home-tool-content"/);
  assert.match(homepage,/assets\/main_icon\/pvpicon\.png/);
  assert.doesNotMatch(homepage,/class="gt-home-characters"/);
  assert.match(theme,/\.home-tool-card\s*\{[\s\S]*grid-template-columns:/);
});
test("ranger and equipment retain modal-to-detail links",()=>{
  assert.match(read("assets/js/ranger.js"),/ranger-detail-link/);
  assert.match(read("assets/js/ranger.js"),/function detailUrl\(id\)/);
  assert.match(read("assets/js/gear-page-mode.js"),/gear-detail-link/);
  assert.match(read("assets/js/gear-page-mode.js"),/function addDetailLink\(id\)/);
});
test("role gates are still owned by existing auth code",()=>{
  assert.match(read("assets/js/admin-auth.js"),/function isAdmin\(\)/);
  assert.match(read("assets/js/admin-auth.js"),/function isSuperAdmin\(\)/);
  assert.match(read("assets/js/admin-page.js"),/superAdminPanel\.hidden = !auth\.isSuperAdmin\(\)/);
  assert.match(read("assets/js/pvp-player-search.js"),/!auth\.canQueryPlayers\(\)/);
  assert.match(read("assets/js/admin-auth.js"),/currentUser\.youtuber \|\| currentUser\.role === "super_admin"/);
  assert.match(theme,/\.admin-only-entry\[hidden\]/);
});
test("all 41 HTML entrypoints continue to load shared site.js",()=>{
  const paths=[
    "404.html","index.html","ability/index.html","about/index.html","sponsor/index.html","admin/index.html",
    "adventEnemy/index.html","endless/enemy/index.html","endless/index.html",
    "endless/stage/index.html","eventStageEnemy/index.html","gear/index.html",
    "guildwar/index.html","guildwar/ranking/index.html","guildwar/usage/index.html",
    "hsEnemy/index.html","infEnemy/index.html","labyrinth/artifact/index.html",
    "labyrinth/enemy/index.html","labyrinth/index.html",
    "labyrinth/stage/how_to_find_stage/index.html","labyrinth/stage/index.html",
    "mainstage/extreme/enemy/index.html","mainstage/extreme/index.html",
    "mainstage/extreme/stage/index.html","mainstage/hard/enemy/index.html",
    "mainstage/hard/index.html","mainstage/hard/stage/index.html","mainstage/index.html",
    "pvp/index.html","pvp/leaderboard/index.html","pvp/search/index.html",
    "pvp/usage-history/index.html","pvp/usage/index.html","pvp/gear-usage/index.html",
    "ranger/compare/index.html","ranger/index.html","ranger/ranger/index.html",
    "ranger/ranking/index.html","ranger/stats/index.html",
    "ranger/stats/marks/index.html","update/index.html"
  ];
  assert.equal(paths.length,42);
  paths.forEach((file)=>assert.match(read(file),/assets\/js\/site\.js/,file));
});

test("compare suggestions are hidden until typed and hidden again when cleared",()=>{
  const compare = read("assets/js/ranger-compare.js");
  const page = read("ranger/compare/index.html");
  assert.match(compare,/if \(!requestedQuery\)/);
  assert.match(compare,/container\.hidden = !rows\.length/);
  assert.equal((page.match(/class="compare-suggestions" hidden/g)||[]).length,2);
});
test("ranking header removed without removing metric selection or pagination",()=>{
  const page=read("ranger/ranking/index.html");
  const rank=read("assets/js/ranger-ranking.js");
  assert.doesNotMatch(page,/id="rankingTitle"/);
  assert.match(page,/class="ranking-metric-tabs"/);
  assert.match(page,/id="rankingPaginationBar"/);
  assert.match(rank,/if \(els\.title\) els\.title\.textContent/);
});
test("dark interactions are scoped to components rather than every button",()=>{
  const css=read("assets/css/game-tech.css");
  assert.doesNotMatch(css,/body\.gt-app :is\(button:hover\)/);
  assert.match(css,/\.pvp-usage-stable-table \.pvp-ranger-trigger/);
  assert.match(css,/\.theme-toggle-row:hover/);
  assert.match(css,/\.endless-detail-btn/);
  assert.match(css,/\.ranger-category-box/);
  assert.match(css,/#resetBtn/);
});

test("site-wide control layer loads after Game-Tech and preserves thematic reset",()=>{
 const shell=read("assets/js/site.js"),theme=read("assets/css/theme-toggle.css");
 const ctrl=read("assets/css/game-tech-controls.css");
 assert.match(shell,/loadStylesheet\("game-tech-controls\.css", "20261225-modal1"\)/);
 assert.ok(shell.indexOf('game-tech.css", "20261225-modal1"') < shell.indexOf('game-tech-controls.css", "20261225-modal1"'));
 assert.doesNotMatch(theme,/html\[data-theme="dark"\] button:hover\s*\{/);
 assert.match(ctrl,/\.gear-mode-switch button\.active/);
 assert.match(ctrl,/\.pvp-player-unit-button/);
 assert.match(ctrl,/\.stats-trend-panel summary/);
 assert.match(ctrl,/\.admin-overflow-menu button/);
 assert.match(ctrl,/\.pvp-history-chip/);
 assert.match(ctrl,/\.labyrinth-stage-card/);
});
test("previously unresolved ability style reference is now provided",()=>{
 const page=read("ability/index.html");
 assert.match(page,/ranger-ability-effect-merge\.css/);
 assert.match(read("assets/css/ranger-ability-effect-merge.css"),/\.ability-effect-table/);
});

test("admin workspace displays a single role-gated tab panel",()=>{
  const html=read("admin/index.html"),js=read("assets/js/admin-page.js");
  const css=read("assets/css/admin.css");
  assert.match(html,/id="adminWorkspaceTabs"/);
  for(const id of ["adminResourcesTab","adminAccountsTab"])assert.match(html,new RegExp('id="'+id+'"'));
  assert.doesNotMatch(html,/id="admin(?:Password|Personal)Tab"/);
  assert.match(read("settings/index.html"),/id="memberPasswordForm"/);
  assert.match(read("personal-teams/index.html"),/id="adminPersonalPanel"/);
  assert.match(html,/id="adminAccountsTab"[^>]*hidden/);
  assert.match(html,/id="adminCurrentAccount"/);
  assert.match(html,/id="superAdminPanel"[^>]*role="tabpanel"/);
  assert.match(js,/accounts: auth.isSuperAdmin\(\)/);
  assert.match(js,/resources: auth.isAdmin\(\)/);
  assert.match(js,/superAdminPanel.hidden = !auth.isSuperAdmin\(\)/);
  assert.match(js,/panel.hidden = !selected/);
  assert.match(js,/button.hidden = !accessible/);
  assert.match(css,/\.admin-workspace-tabs/);
});

test("all routes bootstrap theme and blocking Game-Tech CSS before first paint",()=>{
  const pages=[
    "404.html","index.html","ability/index.html","about/index.html","sponsor/index.html","admin/index.html",
    "adventEnemy/index.html","endless/enemy/index.html","endless/index.html",
    "endless/stage/index.html","eventStageEnemy/index.html","gear/index.html",
    "guildwar/index.html","guildwar/ranking/index.html","guildwar/usage/index.html",
    "hsEnemy/index.html","infEnemy/index.html","labyrinth/artifact/index.html",
    "labyrinth/enemy/index.html","labyrinth/index.html",
    "labyrinth/stage/how_to_find_stage/index.html","labyrinth/stage/index.html",
    "mainstage/extreme/enemy/index.html","mainstage/extreme/index.html",
    "mainstage/extreme/stage/index.html","mainstage/hard/enemy/index.html",
    "mainstage/hard/index.html","mainstage/hard/stage/index.html","mainstage/index.html",
    "pvp/index.html","pvp/leaderboard/index.html","pvp/search/index.html",
    "pvp/usage-history/index.html","pvp/usage/index.html","pvp/gear-usage/index.html","ranger/compare/index.html",
    "ranger/index.html","ranger/ranger/index.html","ranger/ranking/index.html",
    "ranger/stats/index.html","ranger/stats/marks/index.html","update/index.html"
  ];
  assert.equal(pages.length,42);
  for(const route of pages){
    const html=read(route);
    assert.match(html,/<body\b[^>]*\bclass="[^"]*\bgt-app\b[^"]*"[^>]*>/,route);
    assert.match(html,/document\.documentElement\.dataset\.theme = theme === "dark"/,route);
    assert.ok(html.indexOf('document.documentElement.dataset.theme') < html.indexOf('style.css'),route+" theme must predate CSS");
    for(const file of ["header-responsive.css","mobile-interaction-fix.css","theme-toggle.css","game-tech.css","game-tech-controls.css"]){
      assert.ok(html.includes(file),route+" missing "+file);
    }
    if(route==="ranger/ranger/index.html"){
      // A scripted base is invisible to the preloader and made every asset load twice, first as a 404.
      assert.ok(html.indexOf('<base href="../">')>0 && html.indexOf('<base href="../">')<html.indexOf('href="../assets/'),route+" static base before assets");
      assert.ok(!html.includes("document.write('<base"),route+" scripted base");
    }
    if(route==="404.html" || route==="ranger/ranger/index.html"){
      assert.match(html,/document\.write\('<link rel="stylesheet"/);
      assert.ok(html.includes("game-tech-controls.css?v=20261225-modal1"));
    }else{
      const controlsVersion = "20261225-modal1";
      assert.ok(html.includes('game-tech-controls.css?v='+controlsVersion),route+" controls cache version");
      assert.match(html,/<link rel="stylesheet" href="[^"]+game-tech-controls\.css\?v=20261225-modal1">/,route);
      assert.ok(html.indexOf('game-tech-controls.css') < html.indexOf('</head>'),route);
    }
  }
});

test("PvP usage-history keeps series-colored chip left borders",()=>{
  const controls=read("assets/css/game-tech-controls.css");
  const page=read("pvp/usage-history/index.html");
  const renderer=read("assets/js/pvp-usage-history.js");
  assert.match(renderer,/style="border-left:5px solid \$\{SERIES_COLORS\[index\]\}"/);
  assert.match(page,/game-tech-controls\.css\?v=20261225-modal1/);
  assert.doesNotMatch(controls,/:is\(\.pvp-history-chip,[\s\S]{0,200}border-color:\s*var\(--line\)\s*!important/);
  assert.match(controls,/\.pvp-history-chip button:hover/);
});

test("site traffic UI exposes admin-gated controls",()=>{
 const html=read("admin/index.html"),js=read("assets/js/admin-page.js");
 assert.match(html,/id="adminTrafficTab"[^>]*hidden/);
 assert.match(html,/id="adminTrafficPanel"[^>]*hidden/);
 assert.ok(js.includes("traffic: auth.isAdmin()"));
 assert.ok(js.includes("auth.api(\"/admin/traffic?days=\""));
 assert.ok(!html.includes("僅限最大管理者查看"));
 assert.ok(!html.includes("尚未設定時不顯示虛構數據"));
});

test("GA4 traffic charts have no CDN dependencies and preserve role-protected data",()=>{
  const html=read("admin/index.html");
  const js=read("assets/js/admin-page.js");
  const charts=read("assets/js/admin-traffic-charts.js");
  const css=read("assets/css/admin.css");
  assert.match(html,/class="traffic-toolbar"/);
  assert.match(html,/id="trafficDaily" class="traffic-chart-scroll"/);
  assert.match(html,/id="trafficPages" class="traffic-scroll-list"/);
  assert.match(html,/id="trafficSources" class="traffic-source-chart"/);
  assert.match(html,/admin-traffic-charts\.js\?v=20261013-v2\.5/);
  assert.match(js,/RangerbookTrafficCharts\.renderDaily/);
  assert.match(js,/RangerbookTrafficCharts\.renderSources/);
  assert.ok(js.includes("traffic: auth.isAdmin()"));
  assert.ok(js.includes('timeZone: "Asia/Taipei"'));
  assert.match(charts,/document\.createElementNS/);
  assert.match(charts,/aria-label/);
  assert.match(charts,/traffic-pie-slice/);
  assert.match(charts,/traffic-chart-point/);
  assert.match(charts,/traffic-line-tooltip/);
  assert.match(charts,/pointermove/);
  assert.match(charts,/traffic-chart-crosshair/);
  assert.ok(charts.includes('marker.addEventListener("focus"'));
  assert.match(css,/\.traffic-line-tooltip\s*\{/);
  assert.doesNotMatch(html,/chart\.js|cdn\.jsdelivr\.net/i);
  assert.match(css,/scrollbar-gutter:\s*stable/);
  assert.match(css,/\.traffic-toolbar\s*\{[^}]*display:\s*flex/);
});


test("About and Sponsor copy, payment and contributor links match approved content",()=>{
  const about=read("about/index.html");
  const sponsor=read("sponsor/index.html");
  for(const phrase of [
    "LINE Rangers 資料站是整合及分析遊戲資料的網站",
    "Ranger、裝備、能力的完整數據",
    "各式關卡敵人生產線及機關數據",
    "當前PvP環境的角色使用率及其細項分析",
    "關於作者：蚯蚓貓",
    "Discord: warmycat",
    "Gmail: warmycat123@gmail.com",
    "LINE: tykjh6706",
    "Instagram: warmycatyt",
    "FAILdows", "NAViK3069", "nekotan",
    "Kirai, 無尾熊, 培根蛋餅, 余東東, 貓神, 小惡魔, 昕冰樂, 艾茵, 喬",
    "前端使用Github Page，UI由ChatGPT生成",
    "後端使用Amazon Web Service"
  ])assert.ok(about.includes(phrase),"Missing about content: "+phrase);
  assert.match(about,/<a href="https:\/\/rangers\.lerico\.net\/"[^>]*>LINE Ranger手冊<\/a>/);
  assert.match(about,/<a href="https:\/\/ranger-kiwi\.com\/"[^>]*>LINE Rangers Kiwi<\/a>/);
  assert.match(sponsor,/這個網站不會放送任何廣告/);
  assert.match(sponsor,/支持本站維護與資料整理/);
  assert.match(sponsor,/<a\b[^>]*data-region-sponsor[^>]*href="https:\/\/www\.paypal\.com\/ncp\/payment\/SPHZE8H6CQYXW"[^>]*>贊助蚯蚓貓<\/a>/);
  assert.ok(read("assets/js/visitor-region.js").includes("https://payment.ecpay.com.tw/QuickCollect/PayData?Fd%2bEMYTkwnRiExHKdQxQGH9fNPwDXXGr5xI6v5pYOuo%3d"));
  assert.doesNotMatch(about,/https:\/\/p\.ecpay\.com\.tw\/CF7F86A/);
});

test("shared navigation groups personal pages and admin behind a complete AWS session",()=>{
  const shell=read("assets/js/site.js");
  const aboutPos=shell.indexOf('href="\${rootPrefix}about/"');
  const sponsorPos=shell.indexOf('href="\${rootPrefix}sponsor/"');
  assert.ok(aboutPos>0 && sponsorPos>aboutPos);
  assert.match(shell,/gtAdminLink\.href = rootPrefix \+ "admin\/"/);
  assert.match(shell,/gtAdminLink\.hidden = true/);
  assert.match(shell,/user\?\.logged_in/);
  assert.match(shell,/\["admin","super_admin"\]\.includes\(user\.role\)/);
  assert.match(shell,/!user\.mfa_required && !user\.setup_required/);
  assert.match(shell,/credentials: "include"/);
  assert.match(shell,/rangerbook:auth-changed/);
  assert.match(shell,/gtFoot\.className = "gt-sidebar-bottom"/);
  assert.match(shell,/gtUserGroup\.append\(accountLink, gtAdminLink\)/);
  assert.match(shell,/moreSection\.append\(moreLabel, navItems\.get\("about"\), navItems\.get\("sponsor"\)\)/);
  assert.match(shell,/gtNav\.append\(gtUserGroup, moreSection\)/);
  assert.match(shell,/gtAdminLink\.hidden = !admin/);
  // Visitors reach the login page through every member page entry.
  assert.match(shell,/gtMemberLinks = \[\[profileLink, "profile\/"\], \[teamLink, "personal-teams\/"\], \[simulatorLink, "team-simulator\/"\], \[pvpRecordLink, "personal-pvp-history\/"\]\]/);
  assert.match(shell,/link\.href = rootPrefix \+ \(complete \? page : "login\/"\)/);
  // Settings are for everyone; the page itself greys out what needs an account.
  assert.match(shell,/accountLink\.href = rootPrefix \+ "settings\/"/);
  assert.doesNotMatch(shell,/accountLink\.hidden/);
  assert.doesNotMatch(shell,/gtFoot\.append\(gtFootCaption, gtAdminLink\)/);
});

test("responsive sidebar uses a single accessible drawer, not a second dropdown",()=>{
 const shell=read("assets/js/site.js");
 const css=read("assets/css/sidebar-drawer.css");
 assert.match(shell,/loadStylesheet\("sidebar-drawer\.css", "20261225-hover1"\)/);
 assert.match(shell,/gtSidebar\.id = "gt-site-drawer"/);
 assert.match(shell,/toggle\.setAttribute\("aria-controls", gtSidebar\.id\)/);
 assert.match(shell,/gtSidebar\.inert = compactSidebar\.matches && !shouldOpen/);
 assert.match(shell,/gtDrawerBackdrop\.classList\.toggle\("gt-backdrop-open", shouldOpen\)/);
 assert.match(shell,/gtDrawerClose\.addEventListener\("click"/);
 assert.match(shell,/gtDrawerBackdrop\.addEventListener\("click"/);
 assert.match(shell,/event\.key === "Escape"/);
 assert.match(css,/@media \(max-width: 1120px\)/);
 assert.match(css,/translateX\(-105%\)/);
 assert.match(css,/\.gt-sidebar\.gt-drawer-open/);
 assert.match(css,/\.site-header\.nav-collapsed\.menu-open \.site-nav/);
});

test("every table shares the borderless row style",()=>{
  const controls=read("assets/css/game-tech-controls.css");
  assert.match(controls,/html\[data-theme\] body\.gt-app table \{\s*border: 0 !important;/);
  assert.match(controls,/table:not\(\.pvp-table\) :is\(th,td\) \{\s*border: 0 !important;\s*border-bottom: 1px solid var\(--line\) !important;/);
  assert.match(controls,/thead th[\s\S]{0,200}background: var\(--gt-table-head-bg\) !important;/);
  assert.match(controls,/\.compare-table :is\(th,td\)\.compare-better/);
});


test("hover styles only apply to devices that can hover",()=>{
  // Touch browsers keep :hover on the last tapped element, so an unguarded rule stays highlighted.
  const directory=path.join(__dirname,"../assets/css");
  for(const file of fs.readdirSync(directory).filter(name=>name.endsWith(".css"))){
    const css=fs.readFileSync(path.join(directory,file),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
    const open=[];
    let start=0;
    for(let i=0;i<css.length;i++){
      if(css[i]==="{"){
        const prelude=css.slice(start,i).trim();
        if(prelude.includes(":hover"))assert.ok(open.some(rule=>rule.startsWith("@media")&&rule.includes("(hover: hover) and (pointer: fine)")),file+": "+prelude);
        open.push(prelude);start=i+1;
      }else if(css[i]==="}"){open.pop();start=i+1;}
      else if(css[i]===";")start=i+1;
    }
    assert.equal(open.length,0,file+" has unbalanced braces");
  }
});

test("every popup uses the shared frame", () => {
  const {execFileSync} = require("node:child_process");
  const pages = execFileSync("git",["ls-files","*.html"],{cwd:path.join(__dirname,".."),encoding:"utf8"}).trim().split("\n");
  for (const file of pages) {
    const html = read(file), modal = /class="(?:modal-backdrop|pvp-usage-modal)"/.test(html);
    if (!modal && !/<dialog/.test(html)) continue;
    assert.match(html,/modal-frame\.css\?v=/,file);
    if (modal) assert.match(html,/modal-frame\.js\?v=/,file);
  }
});
