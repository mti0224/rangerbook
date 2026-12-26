/* Search-page view. Every refresh replaces the previous player's analysis. */
(() => {
  'use strict';
  const host = document.getElementById('pvpPlayerTeamAnalysis');
  if (!host) return;
  const starAssetRoot = new URL('../star_layer/', document.currentScript.src);
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const t = id => window.RangerbookI18n?.t('analysis.'+id) || id;
  const percent = value => `${Number(value.toFixed(2))}%`;
  let modelPromise, openUnit, sequence = 0, result, tab = 'WEAPON', category, role = 'INT';
  let topObserver, roleHelpDialog;
  // Average of the first 50 Legend players, loaded when a visitor asks for it.
  const TOP_URL = 'https://pvp-data.warmycat.com/legend_top50.json', TOP_KEY = 'rangerbook-radar-top50';
  let topPromise, topRadar, topShown = false;
  // Distribution groups start folded. A group that the visitor opens stays open for every team.
  const OPEN_KEY = 'rangerbook-distribution-open';
  let openGroups = [];
  try { openGroups = (localStorage.getItem(OPEN_KEY) || '').split(',').filter(Boolean); } catch {}
  try { topShown = localStorage.getItem(TOP_KEY) === '1'; } catch {}
  let helpDialog;
  function closeHelp() {
    if (helpDialog?.open) helpDialog.close();
  }
  function openHelp() {
    if (!helpDialog) {
      helpDialog = document.createElement('dialog');
      helpDialog.className = 'ta-help-dialog';
      helpDialog.setAttribute('aria-labelledby','taEquipmentHelpTitle');
      helpDialog.innerHTML = `<header class="modal-frame-head"><h2 id="taEquipmentHelpTitle">${escape(t('help.title'))}</h2>
        <button type="button" class="modal-frame-close ta-help-close" aria-label="${escape(window.RangerbookI18n.t('copy.close','關閉'))}">×</button></header>
        <div class="modal-frame-body ta-help-content">
          <section><h3>${escape(t('help.gearTitle'))}</h3><p>${escape(t('help.gearBody'))}</p></section>
          <section><h3>${escape(t('tab.surehit'))}</h3><p>${escape(t('help.surehitBody'))}</p>
            <ul>${['int','agi','str'].map(role => `<li>${escape(t('help.'+role))}</li>`).join('')}</ul></section>
          <section><h3>${escape(t('tab.element'))}</h3><p>${escape(t('help.elementBody'))}</p></section>
        </div>`;
      helpDialog.querySelector('.ta-help-close').addEventListener('click',closeHelp);
      window.RangerbookDialog.dismissOutside(helpDialog,closeHelp);
      document.body.appendChild(helpDialog);
    }
    if (!helpDialog.open) window.RangerbookDialog.show(helpDialog);
  }
  const image = code => `https://rangers.lerico.net/res/${encodeURIComponent(code)}/${encodeURIComponent(code)}-thum.png`;
  async function model() {
    if (!modelPromise) modelPromise = (async () => {
      await window.RangerbookI18n?.ready;
      const v2 = window.RangerbookV2;
      const [r,e,a,f] = await Promise.all(['rangers','equipment','abilities','equipment-effects'].map(n => v2.data(n)));
      const catalogs = {rangers:r.rangers,equipment:e.equipment,abilities:a.abilities,effects:f.effects};
      return {catalogs,
        analysis:window.RangerbookTeamAnalysisModel.create(catalogs),
        overview:window.RangerbookTeamOverviewModel.create(catalogs)
      };
    })().catch(error => { modelPromise = null; throw error; });
    return modelPromise;
  }
  const metricText = m => m.average === null ? t(m.pending ? 'pending' : 'noData') : percent(m.average);
  const topText = i => topShown && topRadar ? `${t('radarTop')}: ${metricText(topRadar[i])}` : '';
  const metricLabel = i => [`${t('metric.'+result.radar[i].id)}: ${metricText(result.radar[i])}`,topText(i)].filter(Boolean).join(' · ');
  function radar() {
    const cx=200, cy=150, radius=98;
    const point = (i,r) => {const angle=-Math.PI/2+i*Math.PI/3; return [cx+Math.cos(angle)*r,cy+Math.sin(angle)*r];};
    const polygon = r => result.radar.map((_,i) => point(i,r).join(',')).join(' ');
    const rings = [.25,.5,.75,1].map(scale => `<polygon class="ta-radar-ring" points="${polygon(radius*scale)}"/>`).join('');
    const axes = result.radar.map((m,i) => {
      const [x,y]=point(i,radius),[lx,ly]=point(i,radius+31);
      return `<g data-metric="${i}"><line class="ta-radar-axis" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/>
        <text class="ta-radar-label" x="${lx}" y="${ly-4}" text-anchor="middle">${escape(t('short.'+m.id))}<tspan x="${lx}" dy="16">0–${m.max}%</tspan></text></g>`;
    }).join('');
    // An incomplete metric has no inferred plotted value. Keep the other axes as points.
    const complete = result.radar.every(m => m.normalized !== null);
    const area = (name,values) => `<polygon class="${name}" points="${values.map((m,i) => point(i,m.normalized*radius).join(',')).join(' ')}"/>`;
    const shape = complete ? area('ta-radar-value',result.radar) : '';
    // Drawn first, so that it stays below the player's own shape.
    const top = topShown && topRadar?.every(m => m.normalized !== null) ? area('ta-radar-top',topRadar) : '';
    const dots = result.radar.map((m,i) => {
      const [x,y]=point(i,(m.normalized ?? 0)*radius);
      return `<g class="ta-radar-target" tabindex="0" data-metric="${i}" aria-label="${escape(metricLabel(i))}"><title>${escape(metricLabel(i))}</title><circle class="ta-radar-hit" cx="${point(i,radius)[0]}" cy="${point(i,radius)[1]}" r="22"/>${m.normalized !== null ? `<circle class="ta-radar-dot" cx="${x}" cy="${y}" r="4"/>` : ''}</g>`;
    }).join('');
    return `<svg class="ta-radar" viewBox="0 0 400 300" role="img" aria-label="${escape(t('radar'))}">${rings}${axes}${top}${shape}${dots}</svg>
      <div class="ta-radar-tooltip" role="status" aria-live="polite">${escape(t('radarHint'))}</div>
      <dl class="ta-metric-list">${result.radar.map((m,i) => `<div tabindex="0" data-metric="${i}"><dt>${escape(t('metric.'+m.id))}</dt><dd>${escape(metricText(m))}${topText(i) ? `<small class="ta-metric-top" role="img" title="${escape(topText(i))}" aria-label="${escape(topText(i))}"><span class="ta-radar-top-key"></span>${escape(metricText(topRadar[i]))}</small>` : ''}</dd></div>`).join('')}</dl>`;
  }
  function drawRadar() {
    const body = host.querySelector('.ta-radar-body');
    if (body && result) body.innerHTML = radar();
  }
  async function showTop() {
    const status = text => {
      const element = host.querySelector('.ta-radar-top-status');
      if (element) element.textContent = text;
    };
    if (!topShown || topRadar) {status('');drawRadar();return;}
    status(t('loading'));
    try {
      if (!topPromise) topPromise = Promise.all([model(),fetch(TOP_URL).then(response => {
        if (!response.ok) throw new Error('HTTP '+response.status);
        return response.json();
      })]).then(([engine,data]) => engine.analysis.averageRadar(data.teams)).catch(error => {topPromise = null;throw error;});
      topRadar = await topPromise;
      status('');
      if (topShown) drawRadar();
    } catch (error) {
      console.error('Legend top 50 average unavailable',error);
      status(topShown ? t('radarTopError') : '');
    }
  }
  const formatValue = (n, suffix = '') => n === null || !Number.isFinite(n) ?
    t('role.noData') : Number(n.toFixed(2)).toLocaleString(window.RangerbookI18n?.locale === 'th' ? 'th-TH' : window.RangerbookI18n?.locale === 'jp' ? 'ja-JP' : 'en-US') + suffix;
  const roleFields = ['attack','hp','range','resistance','evade','surehit','invalid','penetration','mineral','respawn'];
  const percentFields = new Set(['resistance','evade','surehit','invalid','penetration']);
  const labelFor = (group,item) => {
    const key=item.key;
    if(group==='attackSkill'||group==='supportSkill') return window.RangerbookV2.render('CUSTOM:'+key,window.RangerbookV2.locale)||key;
    if(group==='star' && key==='ultra8') return t('overview.ultra8');
    if(group==='star' && key==='hyper8') return t('overview.hyper8');
    if(group==='star'||group==='gearStar') return key==='unknown'?t('overview.unknown'):
      (window.RangerbookI18n?.format('analysis.overview.starLabel',[key],key+'★')||key+'★');
    if(group==='talent') return key==='unknown'?t('overview.unknown'):
      (window.RangerbookI18n?.format('analysis.overview.talentLabel',[key],key)||key);
    if(group==='condition'){
      if(key==='none')return t('overview.noAdvanced');
      if(key==='always')return t('overview.any');
    }
    return t('category.'+key)==='analysis.category.'+key?t('overview.unknown'):t('category.'+key);
  };
  function categoryLabel(key) {
    const kind = ['STR','AGI','INT'].includes(key) ? 'type' : 'element';
    return window.RangerbookUnitIcons.category(kind,key,t('category.'+key));
  }
  function distributionLabel(group,item,label){
    if(group==='role')return window.RangerbookUnitIcons.category('type',item.key,label);
    if(group==='element')return window.RangerbookUnitIcons.category('element',item.key,label);
    if(group==='condition' && ['STR','AGI','INT','FIRE','WATER','TREE','LIGHT','DARK'].includes(item.key))return categoryLabel(item.key);
    if(group!=='star'&&group!=='gearStar')return escape(label);
    const key=item.key;
    const grade=key==='ultra8'||key==='hyper8'?8:Number(key);
    if(!Number.isInteger(grade)||grade<1||grade>9)return escape(label);
    // Match the native portrait assets: ULTRA = ultimate, HYPER = hyper.
    const level=group==='star'&&key==='hyper8'?'04':group==='star'&&key==='ultra8'?'02':'01';
    const src=new URL(`com_level${level}_star${String(grade).padStart(2,'0')}.png`,starAssetRoot).href;
    return '<img class="ta-dist-stars" src="'+escape(src)+'" alt="'+escape(label)+'" title="'+escape(label)+'">';
  }
  function distributionBar(name,items,total=items.reduce((sum,x)=>sum+x.count,0)){
    const rows=items.map(item=>{
      const label=labelFor(name,item);
      const pct=total>0?Math.max(0,Math.min(100,100*item.count/total)):0;
      const percentage=formatValue(Number(pct.toFixed(1)),'%');
      const value=item.count+' / '+total+' · '+percentage;
      return '<div class="ta-dist-row">'+
        '<div class="ta-dist-row-heading"><span class="ta-dist-label">'+distributionLabel(name,item,label)+'</span>'+
        '<span class="ta-dist-value">'+escape(value)+'</span></div>'+
        '<div class="ta-dist-track" role="progressbar" aria-label="'+escape(t('overview.'+name)+' — '+label)+'"'+
        ' aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Number(pct.toFixed(1))+'">'+
        '<span class="ta-dist-fill" style="width:'+pct+'%"></span></div></div>';
    }).join('');
    return '<details class="ta-distribution-item" data-distribution="'+name+'"'+(openGroups.includes(name)?' open':'')+'><summary class="ta-dist-heading"><span>'+escape(t('overview.'+name))+'</span></summary><div class="ta-dist-rows">'+(rows||'<p class="ta-note">'+escape(t('noData'))+'</p>')+'</div></details>';
  }
  function overview(){
    const data=result.overview;
    const groups=['star','role','element','talent','gearStar','condition'];
    return '<div class="ta-overview-inner" tabindex="0">'+
      (data.membersCount?groups.map(k=>distributionBar(k,data.distribution[k])).join(''):
        '<p class="ta-note">'+escape(t('overview.none'))+'</p>')+
      '<h4 class="ta-overview-production-title">'+escape(t('overview.production'))+'</h4>'+
      '<div class="ta-production-grid">'+
      '<div><span>'+escape(t('overview.mineral'))+'</span><strong>'+escape(formatValue(data.overall.mineral))+'</strong></div>'+
      '<div><span>'+escape(t('overview.respawn'))+'</span><strong>'+escape(formatValue(data.overall.respawn,'s'))+'</strong></div></div></div>';
  }
  function skillEffects(){
    const {total,...groups}=result.overview.skills;
    return Object.entries(groups).map(([name,items])=>distributionBar(name,items,total)).join('');
  }
  function roleStats(){
    const row=result.overview.roles[role];
    const panel=host.querySelector('.ta-role-body');
    if(!panel)return;
    const metric=field=>{
      const value=row?.stats?.[field]??null;
      return '<div class="ta-role-stat"><span>'+escape(t('role.metric.'+field))+'</span><strong>'+
        escape(formatValue(value,percentFields.has(field)?'%':field==='respawn'?'s':''))+'</strong></div>';
    };
    panel.innerHTML='<p class="ta-note">'+escape(t('role.average'))+' · '+
      escape(window.RangerbookI18n?.format('analysis.role.units',[row.count],row.count)||row.count)+'</p>'+
      (row.count?'<div class="ta-role-metrics">'+roleFields.map(metric).join('')+'</div>':
        '<p class="ta-note">'+escape(t('role.empty'))+'</p>');
    host.querySelectorAll('[data-role]').forEach(button=>{
      const active=button.dataset.role===role;
      button.setAttribute('aria-selected',String(active));
      button.tabIndex=active?0:-1;
    });
  }
  function showRoleHelp(){
    if(!roleHelpDialog){
      roleHelpDialog=document.createElement('dialog');
      roleHelpDialog.className='ta-help-dialog';
      const closeText=window.RangerbookI18n?.t('copy.close','關閉')||'關閉';
      roleHelpDialog.innerHTML='<header class="modal-frame-head"><h2>'+escape(t('role.title'))+'</h2>'+
        '<button type="button" class="modal-frame-close ta-help-close" aria-label="'+escape(closeText)+'">×</button></header>'+
        '<div class="modal-frame-body ta-help-content"><p>'+escape(t('role.help'))+'</p></div>';
      roleHelpDialog.querySelector('button').addEventListener('click',()=>roleHelpDialog.close());
      window.RangerbookDialog.dismissOutside(roleHelpDialog);
      document.body.appendChild(roleHelpDialog);
    }
    window.RangerbookDialog.show(roleHelpDialog);
  }
  function alignOverview(){
    // Next to the similarity panel the overview has a place of its own and keeps its full height.
    const radar=host.querySelector('.ta-radar-panel'),panel=host.querySelector('.ta-columns:not(.ta-similarity-columns) .ta-overview-panel');
    if(!radar||!panel)return;
    const height=radar.getBoundingClientRect().height;
    if(window.matchMedia('(min-width: 761px)').matches && height>0)
      panel.style.height=Math.ceil(height)+'px';
    else panel.style.removeProperty('height');
  }
  function syncOverview(){
    topObserver?.disconnect();
    const radar=host.querySelector('.ta-radar-panel');
    if(window.ResizeObserver&&radar){
      topObserver=new ResizeObserver(alignOverview);
      topObserver.observe(radar);
    }
    requestAnimationFrame(alignOverview);
  }
  window.addEventListener('resize',alignOverview);
  function memberList() {
    const row = result.tabs[tab].find(r => r.category === category);
    const panel = host.querySelector('.ta-members');
    if (!row) { panel.innerHTML = ''; return; }
    panel.setAttribute('aria-label',t('category.'+category));
    panel.innerHTML = `<h4 aria-label="${escape(t('category.'+category))} ${row.numerator}/${row.denominator}">${categoryLabel(category)} · ${row.numerator}/${row.denominator}</h4>
      <p class="ta-legend"><span class="ta-pass-label">${escape(t('matched'))}</span><span class="ta-fail-label">${escape(t('unmatched'))}</span></p>
      <div class="ta-member-grid">${row.entries.map(entry => {
        const name = window.RangerbookV2.render(entry.ranger.nameKey,window.RangerbookV2.locale);
        return `<button type="button" class="pvp-player-unit-button ta-member ${entry.ok ? 'ta-pass' : 'ta-fail'}" data-analysis-unit="${entry.index}" title="${escape(name)}" aria-label="${escape(name+': '+t('reason.'+entry.reason))}">
          <span class="pvp-player-unit-image-wrap ranger-icon-portrait"><img class="pvp-player-unit-image" src="${image(entry.unit.unitCode)}" alt="" loading="lazy" onerror="this.remove()">${window.RangerbookUnitIcons.element(entry.ranger)}</span>
          <span class="pvp-player-unit-name">${escape(name)}</span><small>${escape(t('reason.'+entry.reason))}</small></button>`;
      }).join('')}</div>${row.entries.length ? '' : `<p class="ta-note">${escape(t('noEligible'))}</p>`}`;
    host.querySelectorAll('[data-category]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.category === category)));
  }
  function bars() {
    const rows = result.tabs[tab];
    category = rows.find(r => r.denominator)?.category || rows[0]?.category;
    host.querySelector('.ta-bars').innerHTML = rows.map(row => `<button type="button" class="ta-bar" data-category="${row.category}" aria-pressed="false" aria-controls="taMembers" aria-label="${escape(t('category.'+row.category))} ${row.numerator}/${row.denominator} (${row.ratio === null ? '—' : percent(row.ratio*100)})" title="${escape(t('category.'+row.category))}">
      <span class="ta-bar-heading"><strong>${categoryLabel(row.category)}</strong><span>${row.numerator}/${row.denominator} (${row.ratio === null ? '—' : percent(row.ratio*100)})</span></span>
      <span class="ta-bar-track" aria-hidden="true"><span style="width:${(row.ratio || 0)*100}%"></span></span></button>`).join('');
    host.querySelectorAll('[data-analysis-tab]').forEach(b => {
      const active = b.dataset.analysisTab === tab;
      b.setAttribute('aria-selected',String(active));
      b.tabIndex = active ? 0 : -1;
    });
    const activeTab = host.querySelector(`[data-analysis-tab="${tab}"]`);
    host.querySelector('.ta-tab-panel').setAttribute('aria-labelledby',activeTab.id);
    memberList();
  }
  function render() {
    host.hidden = false;
    host.setAttribute('aria-label',t('title'));
    const similarity = window.RangerbookTeamSimilarity?.enabled() ? window.RangerbookTeamSimilarity.panel() : '';
    const radarPanel = `<section class="ta-panel ta-radar-panel"><h3>${escape(t('radar'))}</h3>
        <label class="ta-radar-top-toggle"><input type="checkbox" data-radar-top${topShown ? ' checked' : ''}><span class="ta-radar-top-key" aria-hidden="true"></span><span>${escape(t('radarTop'))}</span></label>
        <span class="ta-radar-top-status" role="status"></span>
        <div class="ta-radar-body">${radar()}</div></section>`;
    const overviewPanel = `<section class="ta-panel ta-overview-panel"><h3>${escape(t('overview.title'))}</h3>${overview()}</section>`;
    const skillPanel = `<section class="ta-panel ta-skill-panel"><h3>${escape(t('overview.skills'))}</h3>${skillEffects()}</section>`;
    const equipmentPanel = `<section class="ta-panel ta-equipment-panel"><div class="ta-panel-heading"><h3>${escape(t('equipment'))}</h3>
        <button type="button" class="ta-help-button" data-equipment-help aria-haspopup="dialog" aria-label="${escape(t('help.open'))}"><span aria-hidden="true">?</span></button></div>
        <div class="ta-tabs" role="tablist" aria-label="${escape(t('equipment'))}">${['WEAPON','ARMOR','ACC','surehit','element'].map(id => `<button type="button" id="taTab-${id}" role="tab" data-analysis-tab="${id}" aria-controls="taTabPanel">${escape(t('tab.'+id))}</button>`).join('')}</div>
        <div class="ta-tab-panel" id="taTabPanel" role="tabpanel"><p class="ta-note">${escape(t('barHint'))}</p><div class="ta-bars"></div><div id="taMembers" class="ta-members" aria-live="polite"></div></div>
      </section>`;
    // Administrators: two columns that stack on their own. Phones show one column in the order of the grid areas.
    const panels = similarity
      ? `<div class="ta-column">${radarPanel}${overviewPanel}${skillPanel}</div><div class="ta-column">${similarity}${equipmentPanel}</div>`
      : `${radarPanel}${overviewPanel}${skillPanel}
      <section class="ta-panel ta-role-panel"><div class="ta-panel-heading"><h3>${escape(t('role.title'))}</h3>
        <button type="button" class="ta-help-button" data-role-help aria-label="${escape(t('role.title'))}"><span aria-hidden="true">?</span></button></div>
        <div class="ta-tabs ta-role-tabs" role="tablist" aria-label="${escape(t('role.title'))}">${['INT','AGI','STR'].map(k => `<button type="button" role="tab" data-role="${k}" aria-label="${escape(t('category.'+k))}" title="${escape(t('category.'+k))}">${categoryLabel(k)}</button>`).join('')}</div>
        <div class="ta-role-body" role="tabpanel"></div></section>
      ${equipmentPanel}`;
    host.innerHTML = `<h2>${escape(t('title'))}</h2><div class="ta-columns${similarity ? ' ta-similarity-columns' : ''}">${panels}</div>`;
    bars();
    roleStats();
    syncOverview();
    if (topShown && !topRadar) showTop();
  }
  // Runs after the panels are drawn, so that a slow legend snapshot never delays them.
  function compare(units,context,engine,request) {
    if (window.RangerbookTeamSimilarity?.enabled()) window.RangerbookTeamSimilarity.update(host,units,context,engine,() => request === sequence);
  }
  function selectCategory(target) {
    const button = target.closest('[data-category]');
    if (button && button.dataset.category !== category) {category = button.dataset.category; memberList();}
  }
  function showRadarMetric(target) {
    const metric = target.closest('[data-metric]');
    if (metric) {
      host.querySelector('.ta-radar-tooltip').textContent = metricLabel(Number(metric.dataset.metric));
    }
  }
  // Hover and focus only preview radar values. Category selection must be
  // explicitly activated by click, tap or keyboard (native button click).
  host.addEventListener('pointermove',e => { if (e.pointerType !== 'touch') showRadarMetric(e.target); });
  host.addEventListener('focusin',e => showRadarMetric(e.target));
  host.addEventListener('click',e => {
    if (e.target.closest('[data-equipment-help]')) {openHelp(); return;}
    if (e.target.closest('[data-similarity-help]')) {window.RangerbookTeamSimilarity.showHelp(); return;}
    if (e.target.closest('[data-role-help]')) {showRoleHelp(); return;}
    const roleButton=e.target.closest('[data-role]');
    if(roleButton){role=roleButton.dataset.role;roleStats();return;}
    const button=e.target.closest('[data-analysis-tab]');
    if (button) {tab=button.dataset.analysisTab; bars(); return;}
    selectCategory(e.target);
    showRadarMetric(e.target);
    const member=e.target.closest('[data-analysis-unit]');
    if (member && openUnit) openUnit(Number(member.dataset.analysisUnit));
    else if (member) document.querySelector(`#pvpPlayerSearchTeamGrid [data-unit-index="${member.dataset.analysisUnit}"]`)?.click();
  });
  host.addEventListener('change',e => {
    if (!e.target.matches('[data-radar-top]')) return;
    topShown = e.target.checked;
    try { localStorage.setItem(TOP_KEY,topShown ? '1' : '0'); } catch {}
    showTop();
  });
  // "toggle" does not bubble.
  host.addEventListener('toggle',e => {
    const name = e.target.dataset?.distribution;
    if (!name || e.target.open === openGroups.includes(name)) return;
    openGroups = e.target.open ? [...openGroups,name] : openGroups.filter(group => group !== name);
    try { localStorage.setItem(OPEN_KEY,openGroups.join(',')); } catch {}
  },true);
  host.addEventListener('keydown',e => {
    const roleButton=e.target.closest('[data-role]');
    if(roleButton && ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
      e.preventDefault();
      const types=['INT','AGI','STR'];
      const at=types.indexOf(roleButton.dataset.role);
      const next=e.key==='Home'?0:e.key==='End'?types.length-1:
        (at+(e.key==='ArrowRight'?1:-1)+types.length)%types.length;
      role=types[next];roleStats();host.querySelector('[data-role="'+role+'"]')?.focus();return;
    }
    const button=e.target.closest('[data-analysis-tab]');
    if (!button || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const tabs=[...host.querySelectorAll('[data-analysis-tab]')],index=tabs.indexOf(button);
    const next=e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length-1 : (index+(e.key === 'ArrowRight' ? 1 : -1)+tabs.length)%tabs.length;
    tab=tabs[next].dataset.analysisTab; bars(); tabs[next].focus();
  });
  window.RangerbookTeamAnalysis = {
    clear() {closeHelp();if(roleHelpDialog?.open)roleHelpDialog.close();window.RangerbookTeamSimilarity?.close();topObserver?.disconnect();
      sequence++; result=null;host.hidden=true;host.replaceChildren();},
    // A result calculated by the page itself (team simulator). The selected type stays.
    // `units` is the same team as player data for the legend comparison.
    async show(value,open,units,context) {
      const request=++sequence;
      await window.RangerbookI18n?.ready;
      if (request !== sequence) return;
      result=value;openUnit=open;category=null;render();
      compare(units,context,model(),request);
    },
    async setUnits(units,context) {
      closeHelp();
      const request=++sequence;
      host.hidden=false;
      host.textContent=t('loading');
      try {
        const engine=await model();
        if (request !== sequence) return;
        result=engine.analysis.analyze(units);
        result.overview=engine.overview.summarize(units);
        category=null;role='INT';render();
        compare(units,context,engine,request);
      } catch (error) {
        if (request !== sequence) return;
        host.textContent=t('error');console.error('Team analysis unavailable',error);
      }
    }
  };
})();
