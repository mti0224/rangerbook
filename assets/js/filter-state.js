/* Keep the current filters when this same page reloads, including "Update and reload".
   Per-tab only: ordinary navigation and new visits still start with default filters. */
(() => {
  'use strict';
  const ENEMY={text:['enemySearchInput'],select:['abilityFilter','typeFilter','elementFilter','paginationSize'],ready:'#typeFilter option:nth-child(2)'};
  // ready: present only once the page script has loaded its data and filled its options.
  // early: static choices the page reads before requesting data, so set them first.
  const PAGES={
    'ability/':{text:['searchInput'],select:['categoryFilter','timingFilter','conditionFilter'],ready:'#timingFilter option:nth-child(2)'},
    'gear/':{text:['gearSearchInput'],select:['paginationSize'],panel:'gearAdvancedToggleBtn',
      checks:['gearStarFilter','gearTypeFilter','gearSeasonFilter','gearBasicEffectFilter','gearSkillPlusFilter','gearTriggerAttrFilter','gearTriggerTypeFilter','gearBasicDisplayLevel'],
      tabs:['.gear-mode-switch button','mode'],ready:'#gearStarFilter input'},
    'ranger/ranger/':{text:['rangerSearchInput'],checks:['starFilter','typeFilter','elementFilter'],panel:'rangerAdvancedToggleBtn',
      select:['specialFilter','skillEffectFilter','skillTriggerFilter','abilityEffectFilter','talentConditionFilter','talentEffectFilter','paginationSize'],ready:'#skillEffectFilter option:nth-child(2)'},
    'ranger/ranking/':{select:['rankingStarFilter','rankingTypeFilter','rankingElementFilter','paginationSize'],
      tabs:['.ranking-metric-button','metric'],ready:'#rankingList > *'},
    'ranger/stats/':{select:['statsTrendMetricSelect'],details:'statsTrendPanel',tabs:['.stats-type-button','type'],ready:'#statsTrendMetricSelect option'},
    'labyrinth/artifact/':{text:['artifactSearchInput'],select:['artifactCategoryFilter','artifactGradeFilter'],ready:'#artifactCategoryFilter option:nth-child(2)'},
    'pvp/leaderboard/':{early:['pvpLeaderboardSearch']},
    'pvp/usage/':{text:['pvpUsageSearch'],select:['pvpUsageTopN','pvpUsageType','pvpUsageElement','pvpUsageDeltaMode'],ready:'#pvpUsageElement option:nth-child(2)'},
    'pvp/gear-usage/':{text:['pvpUsageSearch'],select:['pvpUsageTopN','pvpGearSlot'],ready:'#pvpUsageBody tr'},
    'pvp/usage-history/':{early:['pvpHistoryScope','pvpHistoryRange']},
    'guildwar/ranking/':{early:['guildRankingTier','guildRankingSearch']},
    'guildwar/usage/':{early:['guildUsageTier'],text:['guildUsageSearch'],select:['guildUsageType','guildUsageElement'],ready:'#guildUsageElement option:nth-child(2)'}
  };
  for(const path of ['adventEnemy/','endless/enemy/','eventStageEnemy/','hsEnemy/','infEnemy/','labyrinth/enemy/',
    'mainstage/hard/enemy/','mainstage/extreme/enemy/'])PAGES[path]=ENEMY;

  const KEY='rangerbook-filter-state';
  const root=new URL('../../',document.currentScript.src).pathname;
  const page=PAGES[location.pathname.slice(root.length).replace(/index\.html$/,'')];
  // Detail views reuse the list markup but have no filters of their own.
  if(!page || new URLSearchParams(location.search).get('detail'))return;
  const {text=[],select=[],checks=[],early=[],tabs,panel,details,ready}=page;
  const $=id=>document.getElementById(id);
  const boxes=id=>[...($(id)?.querySelectorAll('input') || [])];
  const tabButtons=()=>tabs?[...document.querySelectorAll(tabs[0])]:[];
  const url=()=>location.pathname+location.search;
  const extras={},touched=new Set();

  let saved=null;
  try {
    const entry=JSON.parse(sessionStorage.getItem(KEY));
    if(performance.getEntriesByType('navigation')[0]?.type==='reload' && entry?.url===url())saved=entry;
  } catch(_) {/* Storage is optional; the page keeps its default filters. */}
  let pending=Boolean(saved);

  function save() {
    // Leaving before the saved filters could be applied must not discard them.
    if(pending)return;
    const values={},checked={},extra={};
    for(const id of [...early,...text,...select])if($(id))values[id]=$(id).value;
    for(const id of checks)checked[id]=boxes(id).filter(input=>input.checked).map(input=>input.value);
    for(const name in extras)extra[name]=extras[name]();
    const state={url:url(),values,checked,extra,tab:tabButtons().find(button=>button.classList.contains('active'))?.dataset[tabs[1]],
      open:panel?$(panel)?.getAttribute('aria-expanded')==='true':Boolean(details && $(details)?.open)};
    try {sessionStorage.setItem(KEY,JSON.stringify(state));} catch(_) {}
  }

  // Returns true when the control changed. Removed controls and choices are skipped.
  function setValue(id) {
    const el=$(id),value=saved.values?.[id];
    if(!el || touched.has(id) || typeof value!=='string' || el.value===value)return false;
    if(el.tagName==='SELECT' && ![...el.options].some(option=>option.value===value))return false;
    el.value=value;
    return true;
  }
  const fire=(el,type)=>el.dispatchEvent(new Event(type,{bubbles:true}));

  function restore() {
    const changed=[];
    for(const id of [...text,...select])if(setValue(id))changed.push([$(id),text.includes(id)?'input':'change']);
    for(const id of checks) {
      const wanted=saved.checked?.[id];
      if(touched.has(id) || !Array.isArray(wanted))continue;
      const different=boxes(id).filter(input=>input.checked!==wanted.includes(input.value));
      for(const input of different)input.checked=wanted.includes(input.value);
      if(different.length)changed.push([different.find(input=>input.checked) || different[0],'change']);
    }
    // Every control is set before the page's own handlers run.
    for(const [el,type] of changed)fire(el,type);
    const tab=tabButtons().find(button=>button.dataset[tabs[1]]===saved.tab);
    if(tab && !tab.classList.contains('active'))tab.click();
    if(saved.open && panel && $(panel)?.getAttribute('aria-expanded')==='false')$(panel).click();
    if(saved.open && details && $(details))$(details).open=true;
  }

  if(pending) {
    const onUser=event=>{
      if(!event.isTrusted)return;
      for(let el=event.target;el;el=el.parentElement)if(el.id)touched.add(el.id);
    };
    const finish=()=>{
      pending=false;observer.disconnect();
      document.removeEventListener('input',onUser,true);document.removeEventListener('change',onUser,true);
    };
    const step=()=>{
      early.forEach(setValue);
      if(ready?document.querySelector(ready):document.readyState!=='loading') {
        finish();
        if(ready)restore();
      }
    };
    // Mutation callbacks run before the next paint, so default results do not flash.
    const observer=new MutationObserver(step);
    observer.observe(document.documentElement,{childList:true,subtree:true});
    document.addEventListener('DOMContentLoaded',step);
    document.addEventListener('input',onUser,true);document.addEventListener('change',onUser,true);
  }
  window.addEventListener('pagehide',save);
  // For selections a page holds outside its form controls.
  window.RangerbookFilterState={keep(name,read) {extras[name]=read;return saved?.extra?.[name];}};
})();
