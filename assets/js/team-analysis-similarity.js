/* Legend similarity panel of the team analysis, for every signed-in member. It takes the
   place of the Ranger breakdown. */
(() => {
  'use strict';
  const DATA_BASE = 'https://pvp-data.warmycat.com/player_teams', DATA_URL = DATA_BASE+'.json';
  // Teams of every league saved right before each weekly settlement, newest week first in the index.
  const SETTLEMENT_BASE = 'https://pvp-data.warmycat.com/settlement/';
  // Lowest first. Snapshots hold the top players of each league; no lower league is published.
  const LEAGUES = ['GOLD_3','GOLD_2','GOLD_1','DIAMOND_3','DIAMOND_2','DIAMOND_1','MASTER_3','MASTER_2','MASTER_1'];
  // Legend is split by rank, lowest ranks first like the leagues.
  const LEGEND_RANKS = [[101,200],[51,100],[1,50]];
  const LEAGUE_MIN_TEAMS = 10;
  const REFRESH_MS = 30*60*1000;
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const t = id => window.RangerbookI18n?.t('analysis.similarity.'+id) || id;
  const shared = id => window.RangerbookI18n?.t('analysis.'+id) || id;
  const f = (id,...args) => window.RangerbookI18n?.format('analysis.similarity.'+id,args) || id;
  const percent = value => value === null || !Number.isFinite(value) ? '—' : Math.round(value*100)+'%';
  const image = code => `https://rangers.lerico.net/res/${encodeURIComponent(code)}/${encodeURIComponent(code)}-thum.png`;
  const nameOf = unit => unit.ranger ? window.RangerbookV2.render(unit.ranger.nameKey,window.RangerbookV2.locale) : unit.code;
  const RANGES = [0,100,50,10];
  // Help sections: text key, title key and number of paragraphs.
  const HELP = [['total','total',4],['ranger','part.ranger',5],['gear','part.gear',2],['lineup','part.lineup',1],['fit','part.fit',2],['reference','help.referenceTitle',1]];
  let modelPromise, leaguePromises = {}, loadedAt = 0, help, leagueHelp, leagueHelpKind, range = 0;

  function model(catalogs,helpers) {
    if (!modelPromise || Date.now()-loadedAt > REFRESH_MS) {
      loadedAt = Date.now();leaguePromises = {};
      modelPromise = fetch(DATA_URL).then(response => {
        if (!response.ok) throw new Error('player_teams HTTP '+response.status);
        return response.json();
      }).then(data => {
        const result = window.RangerbookTeamSimilarityModel.create(catalogs,helpers,data.players);
        if (!result.legends.length) throw new Error('No legend teams in snapshot');
        result.updated = data.metadata?.generatedAtUtc;
        return result;
      }).catch(error => {modelPromise = null;throw error;});
    }
    return modelPromise;
  }

  async function request(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(url+' HTTP '+response.status);
    return response;
  }
  const json = async url => (await request(url)).json();
  /* Two estimates: against the current leaderboards and against the teams of the last weekly settlement.
     Each one loads its teams after the main result. */
  const ESTIMATES = {
    now:{label:'league',async load(similarity) {
      const responses = await Promise.all(LEAGUES.map(code => request(`${DATA_BASE}_${code}.json`)));
      const rows = await medians(similarity,async code => {
        const {players,metadata} = await responses[LEAGUES.indexOf(code)].json();
        return {players,generatedAtUtc:metadata?.generatedAtUtc};
      });
      for (const {from,to,count,median} of similarity.legendMedians(LEGEND_RANKS)) rows.push(row(`LEGEND_${from}_${to}`,count,median,similarity.updated));
      return {rows,basis:t('league.currentBasis')};
    }},
    // No rows until the first settlement is saved.
    settled:{label:'league.settled',async load(similarity) {
      const {weeks} = await json(SETTLEMENT_BASE+'index.json');
      if (!weeks.length) return {rows:null,basis:t('league.settledBasis')};
      const {leagues:saved} = await json(`${SETTLEMENT_BASE}${weeks[0]}.json`), rows = await medians(similarity,code => saved[code]);
      const {players,generatedAtUtc} = saved.LEGEND;
      for (const [from,to] of LEGEND_RANKS) {
        const scores = await scoresOf(similarity,players.filter(p => p.rank >= from && p.rank <= to));
        rows.push(row(`LEGEND_${from}_${to}`,scores.length,window.RangerbookTeamSimilarityModel.middle(scores),generatedAtUtc));
      }
      return {rows,basis:t('league.settledBasis')};
    }}
  };
  const row = (code,count,median,updated) => ({code,count,median:count < LEAGUE_MIN_TEAMS ? null : median,updated});
  // Yields first, so that the page stays responsive between leagues.
  async function scoresOf(similarity,players) {
    await new Promise(resolve => setTimeout(resolve));
    return (players || []).filter(p => p?.teams?.pvpteam?.length === window.RangerbookTeamSimilarityModel.TEAM_SIZE)
      .map(p => similarity.score(p.teams.pvpteam,p.detailKey));
  }
  // Reads one league at a time: phones cannot hold the teams of every league at once.
  async function medians(similarity,read) {
    const rows = [];
    for (const code of LEAGUES) {
      const league = await read(code), scores = await scoresOf(similarity,league?.players);
      rows.push(row(code,scores.length,window.RangerbookTeamSimilarityModel.middle(scores),league?.generatedAtUtc));
    }
    if (rows.filter(r => r.median !== null).length < 3) throw new Error('Too few league samples');
    return rows;
  }
  function leagues(similarity,kind) {
    if (!leaguePromises[kind]) {
      const promise = leaguePromises[kind] = ESTIMATES[kind].load(similarity);
      promise.catch(() => {if (leaguePromises[kind] === promise) delete leaguePromises[kind];});
    }
    return leaguePromises[kind];
  }
  function leagueName(code) {
    if (!code.startsWith('LEGEND_')) return window.RangerbookI18n?.t('league.'+code,code.replace('_',' ')) || code;
    const [from,to] = code.split('_').slice(1);
    return from === '1' ? f('league.legendTop',to) : f('league.legendRanks',from,to);
  }
  function leagueText(estimate) {
    const names = estimate.codes.map(leagueName);
    return estimate.below ? f('league.below',names[0]) : names.join('～');
  }
  function dateText(value) {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return '—';
    const locale = {jp:'ja','zh-Hant':'zh-Hant-TW'}[window.RangerbookI18n?.locale] || window.RangerbookI18n?.locale;
    return new Intl.DateTimeFormat(locale,{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(date);
  }

  function partMeter(id,result) {
    const points = Object.values(window.RangerbookTeamSimilarityModel.WEIGHTS[id]).reduce((n,x) => n+x,0);
    return meter(id,f('points',t('part.'+id),points),result.parts[id],result.reference.parts[id]);
  }
  function meter(id,label,value,reference) {
    const width = Math.max(0,Math.min(100,(value ?? 0)*100)), mark = Math.max(0,Math.min(100,(reference ?? 0)*100));
    return `<div class="ta-sim-meter" data-similarity-part="${id}"><div class="ta-dist-row-heading"><span class="ta-dist-label">${escape(label)}</span>
      <span class="ta-dist-value">${id === 'total' ? '' : `<strong>${percent(value)}</strong> · `}${escape(f('reference',percent(reference)))}</span></div>
      <div class="ta-sim-track" role="progressbar" aria-label="${escape(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(width)}">
        <span class="ta-dist-fill" style="width:${width}%"></span><i class="ta-sim-mark" style="left:${mark}%" aria-hidden="true"></i></div></div>`;
  }
  function card(unit,own,note,style = '') {
    const name = nameOf(unit), body = `<span class="pvp-player-unit-image-wrap ranger-icon-portrait"><img class="pvp-player-unit-image" src="${image(unit.code)}" alt="" loading="lazy" onerror="this.remove()">${unit.ranger ? window.RangerbookUnitIcons.element(unit.ranger) : ''}</span>
      <span class="pvp-player-unit-name">${escape(name)}</span><small>${escape(note)}</small>`;
    // Only this player's own Rangers can open the existing detail panel.
    return own ? `<button type="button" class="pvp-player-unit-button ta-member ${style}" data-analysis-unit="${own.index}" title="${escape(name)}" aria-label="${escape(name+': '+note)}">${body}</button>`
      : `<div class="pvp-player-unit-button ta-member ta-sim-static ${style}" title="${escape(name)}">${body}</div>`;
  }
  const section = (id,title,body,open) => `<details class="ta-sim-section" data-similarity-section="${id}"${open ? ' open' : ''}><summary>${escape(title)}</summary>${body}</details>`;
  const note = text => `<p class="ta-note">${escape(text)}</p>`;

  function nearestHtml(nearest) {
    if (!nearest.units.length) return note(t('rangeEmpty'));
    const styles = {same:'ta-pass',version:'ta-sim-version',missing:'ta-fail'};
    return `<p class="ta-note">${escape(f('nearestRank',nearest.rank,nearest.sampleCount))}</p><div class="ta-member-grid">${nearest.units.map(x => card(x.unit,x.own,t('state.'+x.state),styles[x.state])).join('')}</div>`+
      (nearest.extra.length ? `<h4>${escape(t('extra'))}</h4><div class="ta-member-grid">${nearest.extra.map(u => card(u,u,t('state.extra'))).join('')}</div>` : '');
  }
  // Only teams of a real player come with a league. It is undefined for teams imported before it was recorded.
  function currentLeagueHtml(context) {
    if (!context || !('league' in context)) return '';
    const {league} = context, text = league ? leagueName(league) : league === null ? '—' : t('league.currentMissing');
    return `<div class="ta-sim-league"><span class="ta-sim-league-label">${escape(t('league.current'))}</span><strong data-similarity-current-league>${escape(text)}</strong></div>`;
  }
  // Number of texts of each rating; one of them is picked at random for every result.
  const RATINGS = {legend:5,master:4,rangers:3,gear:3,above2:4,above1:3,match:3,below1:2,below2:3,below3:3};
  const ratingText = id => id ? t(`rating.${id}.${1+Math.floor(Math.random()*RATINGS[id])}`) : '—';
  function ratingHtml(leagueApplies,context) {
    if (!context || !('league' in context)) return '';
    const text = !leagueApplies ? t('league.unavailable') : context.league ? t('league.loading') : '—';
    return `<div class="ta-sim-league"><span class="ta-sim-league-label">${escape(t('rating'))}</span><strong data-similarity-rating>${escape(text)}</strong></div>`;
  }
  function resultHtml(result,leagueApplies,context) {
    const {reference:r,activation,below} = result;
    const near = `<label class="ta-sim-range"><span>${escape(t('range'))}</span><select data-similarity-range>${RANGES.map(n =>
      `<option value="${n}"${n === range ? ' selected' : ''}>${escape(n ? f('rangeTop',n) : t('rangeAll'))}</option>`).join('')}</select></label>
      <div data-similarity-nearest>${nearestHtml(result.nearestWithin(range))}</div>`;
    const inactive = activation.inactive.length ? `<ul class="ta-sim-list">${activation.inactive.map(x =>
      `<li><button type="button" data-analysis-unit="${x.unit.index}"><strong>${escape(nameOf(x.unit))}</strong><span>${escape(shared('tab.'+x.slot))}</span><small>${escape(shared('reason.'+x.reason))}</small></button></li>`).join('')}</ul>` : note(t('allActive'));
    const lower = below.length ? `<ul class="ta-sim-list">${below.map(x => `<li><button type="button" data-analysis-unit="${x.unit.index}"><strong>${escape(nameOf(x.unit))}</strong><small>${escape([
      x.talent !== null ? f('belowTalent',x.unit.talent,x.talent) : '',x.level !== null ? f('belowLevel',x.unit.level,x.level) : ''].filter(Boolean).join(' · '))}</small></button></li>`).join('')}</ul>` : note(t('noneBelow'));
    return `<div class="ta-sim-total"><span>${escape(t('total'))}</span><strong>${percent(result.total)}</strong></div>
      ${meter('total',t('total'),result.total,r.total)}
      ${currentLeagueHtml(context)}
      ${Object.entries(ESTIMATES).map(([kind,{label}]) => `<div class="ta-sim-league"><span class="ta-sim-league-label">${escape(t(label))}
        <button type="button" class="ta-help-button" data-similarity-league-help="${kind}" aria-haspopup="dialog" aria-label="${escape(t(label)+': '+t('league.open'))}"><span aria-hidden="true">?</span></button></span>
        <strong data-similarity-league="${kind}">${escape(t(leagueApplies ? 'league.loading' : 'league.unavailable'))}</strong></div>`).join('')}
      ${ratingHtml(leagueApplies,context)}
      ${note(f(result.self ? 'scopeSelf' : 'scope',result.sampleCount))}
      <div class="ta-sim-parts">${['ranger','gear','lineup','fit'].map(k => partMeter(k,result)).join('')}</div>
      <div class="ta-role-stat ta-sim-activation"><span>${escape(t('activation'))}<small>${escape(f('activationReference',percent(r.activation)))}</small></span><strong>${activation.active} / ${activation.total}</strong></div>
      ${section('inactive',f('inactive',activation.inactive.length),inactive)}
      ${section('nearest',t('nearest'),near,true)}
      ${section('below',f('below',below.length),lower)}`;
  }
  function dialog(id,title,body) {
    const element = document.createElement('dialog');
    element.className = 'ta-help-dialog';
    element.setAttribute('aria-labelledby',id);
    element.innerHTML = `<header class="modal-frame-head"><h2 id="${id}">${escape(title)}</h2>
      <button type="button" class="modal-frame-close ta-help-close" aria-label="${escape(window.RangerbookI18n?.t('copy.close','關閉') || '關閉')}">×</button></header>
      <div class="modal-frame-body ta-help-content">${body}</div>`;
    element.querySelector('button').addEventListener('click',() => element.close());
    window.RangerbookDialog.dismissOutside(element);
    document.body.appendChild(element);
    return element;
  }
  function showHelp() {
    help ||= dialog('taSimilarityHelpTitle',t('title'),HELP.map(([key,title,lines]) =>
      `<section><h3>${escape(t(title))}</h3>${Array.from({length:lines},(_,i) => `<p>${escape(t(`help.${key}${i+1}`))}</p>`).join('')}</section>`).join(''));
    window.RangerbookDialog.show(help);
  }
  async function showLeagueHelp(similarity,kind) {
    leagueHelp ||= dialog('taLeagueHelpTitle',t('league.title'),`<p data-similarity-basis></p><div data-similarity-leagues></div>`);
    const target = leagueHelp.querySelector('[data-similarity-leagues]');
    const basisText = leagueHelp.querySelector('[data-similarity-basis]');
    leagueHelpKind = kind;
    basisText.textContent = '';
    target.innerHTML = note(t('league.loading'));
    window.RangerbookDialog.show(leagueHelp);
    try {
      const {rows,basis} = await leagues(similarity,kind);
      if (leagueHelpKind !== kind) return;
      basisText.textContent = basis;
      target.innerHTML = !rows ? note(t('league.none')) : `<table class="ta-sim-leagues"><thead><tr>${['name','median','teams','updated'].map(k => `<th scope="col">${escape(t('league.col.'+k))}</th>`).join('')}</tr></thead>
        <tbody>${[...rows].reverse().map(r => `<tr><th scope="row">${escape(leagueName(r.code))}</th><td>${percent(r.median)}</td><td>${r.count}</td><td>${escape(dateText(r.updated))}</td></tr>`).join('')}</tbody></table>`;
    } catch {if (leagueHelpKind === kind) target.innerHTML = note(t('league.error'));}
  }

  window.RangerbookTeamSimilarity = {
    enabled() {
      const user = window.RangerbookAuth?.getUser();
      return Boolean(user?.logged_in && !user.must_change_password);
    },
    panel: () => `<section class="ta-panel ta-role-panel ta-similarity-panel"><div class="ta-panel-heading"><h3>${escape(t('title'))}</h3>
      <button type="button" class="ta-help-button" data-similarity-help aria-haspopup="dialog" aria-label="${escape(t('helpOpen'))}"><span aria-hidden="true">?</span></button></div>
      <div class="ta-sim-body" aria-live="polite"></div></section>`,
    showHelp,
    close() {for (const element of [help,leagueHelp]) if (element?.open) element.close();},
    // `engine` may still be loading: the simulator needs the full catalogs only for this panel.
    async update(host,units,context,engine,isCurrent) {
      const body = host.querySelector('.ta-sim-body');
      if (context?.teamKey === 'guildwar') {body.innerHTML = note(t('guildwar'));return;}
      if (!units.length) {body.innerHTML = note(t('empty'));return;}
      body.innerHTML = note(t('loading'));
      try {
        const {catalogs,analysis} = await engine;
        const similarity = await model(catalogs,{advanced:analysis.advanced});
        if (!isCurrent()) return;
        const result = similarity.analyze(units,context?.teams);
        // The medians come from full PvP defence teams; a smaller team always scores lower.
        const leagueApplies = units.length === window.RangerbookTeamSimilarityModel.TEAM_SIZE;
        body.innerHTML = resultHtml(result,leagueApplies,context);
        body.querySelectorAll('[data-similarity-league-help]').forEach(button => button.addEventListener('click',() => showLeagueHelp(similarity,button.dataset.similarityLeagueHelp)));
        body.querySelector('[data-similarity-range]').addEventListener('change',event => {
          range = Number(event.target.value);
          body.querySelector('[data-similarity-nearest]').innerHTML = nearestHtml(result.nearestWithin(range));
        });
        if (!leagueApplies) return;
        const estimates = Object.fromEntries([...body.querySelectorAll('[data-similarity-league]')].map(target => {
          const kind = target.dataset.similarityLeague;
          return [kind,leagues(similarity,kind).then(({rows}) => {
            const estimate = rows && window.RangerbookTeamSimilarityModel.estimateFor(context?.league,result.total,rows,kind === 'settled');
            target.textContent = estimate ? leagueText(estimate) : t('league.none');
            return estimate;
          },error => {
            target.textContent = t('league.error');
            console.error('League medians unavailable',error);
          })];
        }));
        const rating = context?.league && body.querySelector('[data-similarity-rating]');
        if (!rating) return;
        const [now,settled] = await Promise.all([estimates.now,estimates.settled]);
        const id = window.RangerbookTeamSimilarityModel.rate(context.league,result,now,settled);
        // Undefined, unlike null, stands for an estimate that did not load.
        rating.textContent = !id && now === undefined ? t('league.error') : ratingText(id);
      } catch (error) {
        if (!isCurrent()) return;
        body.innerHTML = note(t('error'));
        console.error('Legend similarity unavailable',error);
      }
    }
  };
})();
