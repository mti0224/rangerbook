/* Pure legend-team similarity. Compares a team with the PvP defence teams of the
   highest-ranked LEGEND players. */
(() => {
  'use strict';
  const SLOTS = ['WEAPON','ARMOR','ACC'], TEAM_SIZE = 10, NEAREST = 5, MIN_USERS = 5, TOP_RANK = 50;
  const TOTAL = {role:.5,gear:.5};
  const ROLE = {ranger:.5,talent:.2,level:.3};
  const GEAR = {active:.25,basic:.35,kind:.2,skill:.1,spec:.1};
  // These belong to the Ranger, not to one slot: any of its three items may supply them.
  const SHARED = ['kind','skill','spec'];
  const OTHER_VERSION = .5;
  const mean = a => a.length ? a.reduce((x,y) => x+y,0)/a.length : null;
  const middle = a => {const s=[...a].sort((x,y) => x-y),i=s.length>>1;return !s.length ? null : s.length%2 ? s[i] : (s[i-1]+s[i])/2;};
  // At least half of the legend users reach this value; always a real stage/level.
  const lowerMedian = a => a.length ? [...a].sort((x,y) => x-y)[(a.length-1)>>1] : null;
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const itemCode = g => typeof g === 'string' ? g : g?.itemCode || g?.equipItemCode || g?.code || '';
  const equipped = (unit,slot) => (unit.equipMap || unit.equipment || {})[slot];

  /* helpers.advanced comes from team-analysis-model, helpers.limits from the overview
     model, so activation rules and level caps stay identical to the other panels. */
  function create(catalogs,helpers,players) {
    const rangers = new Map(catalogs.rangers.map(r => [r.rangerCode,r]));
    const gear = new Map(catalogs.equipment.map(g => [g.equipCode,g]));
    const parent = new Map(catalogs.rangers.map(r => [r.rangerCode,r.rangerCode]));
    const family = code => {let x=code;while(parent.has(x) && parent.get(x)!==x) x=parent.get(x);return x;};
    for (const r of catalogs.rangers) for (const target of r.evolutionTargets || [])
      if (parent.has(target.rangerCode)) parent.set(family(r.rangerCode),family(target.rangerCode));

    // A Ranger that deals only one kind of damage gains the same from the general attack option.
    function sameEffect(optionKey,ranger) {
      const code = String(optionKey).replace(/^EQUIP:GEAR_FILTER_/,'').replace(/_nm$/,'');
      const physical = number(ranger?.stats?.attack?.physical) > 0, magical = number(ranger?.stats?.attack?.magical) > 0;
      return (code === 'GATK_MUL' && physical && !magical) || (code === 'SATK_MUL' && magical && !physical) ? 'ALL_ATK_MUL' : code;
    }
    function readItem(unit,slot,ranger) {
      const state = helpers.advanced(unit,slot,ranger);
      const definition = gear.get(itemCode(equipped(unit,slot)));
      const basic = definition ? [...new Set(definition.normalOptions.map(o => sameEffect(o.optionKey,ranger)))].sort() : null;
      const kind = state.ok ? sameEffect(state.optionKey,ranger) : '';
      const usable = ranger?.skillSet && new Set(ranger.skillSet.flatMap(x => (x.effects || []).map(e => e.effectCode)));
      // Skill+ only strengthens an effect that the Ranger's own skills already have.
      const skill = (definition?.skillPlus || []).filter(x => !usable || usable.has(x.effectCode)).map(x => x.effectCode+'/'+x.dimension);
      const special = definition?.specPlus;
      const spec = special ? [...(special.basicOptions || []).map(o => sameEffect(o.optionKey,ranger)),
        ...(special.specialOptions || []).map(o => o.effect?.effectCode).filter(Boolean)] : [];
      return {slot,reason:state.reason,active:state.ok,basic,kind,skill,spec};
    }
    /* Advanced effects stack, so each copy counts once. Skill+ and Spec+ only need to be
       present, so duplicates add nothing. `unknown` counts items without source data. */
    function pool(items) {
      const all = key => [...new Set(items.flatMap(i => i[key]))].sort();
      const missing = items.filter(i => !i.basic && i.reason === 'pending').length;
      return {kind:{effects:items.map(i => i.kind).filter(Boolean).sort(),unknown:items.filter(i => i.reason === 'pending').length},
        skill:{effects:all('skill'),unknown:missing},spec:{effects:all('spec'),unknown:missing}};
    }
    function read(unit,index) {
      const ranger = rangers.get(unit.unitCode), items = SLOTS.map(slot => readItem(unit,slot,ranger));
      return {index,code:unit.unitCode,family:family(unit.unitCode),ranger,hasTalent:Boolean(ranger?.talents),
        talent:number(unit.talentGrade),level:number(unit.level ?? unit.unitLevel),
        items,pool:pool(items)};
    }
    // Public snapshots omit the trigger condition; the catalog defines it per item.
    const withCondition = unit => ({...unit,equipMap:Object.fromEntries(SLOTS.map(slot => {
      const actual = equipped(unit,slot), condition = gear.get(itemCode(actual))?.highLevelOptions?.targetCondition;
      return [slot,actual && typeof actual === 'object' && condition ? {...actual,attr4Condition:actual.attr4Condition || condition} : actual];
    }))});

    const lineup = units => (units || []).map(u => u.unitCode).sort().join(',');
    const exact = units => (units || []).map(u => JSON.stringify([u.unitCode,number(u.level ?? u.unitLevel),number(u.talentGrade),
      ...SLOTS.map(s => {const g=equipped(u,s);return [itemCode(g),g?.attr4No ?? 0,g?.attr4Value ?? null];})])).sort().join(';');
    const legends = (players || []).filter(p => p?.teams?.pvpteam?.length === TEAM_SIZE).map(p => ({
      rank:p.rank,teams:p.teams,units:p.teams.pvpteam.map(withCondition).map(read)}));

    const users = new Map(), builds = new Map();
    const push = (map,key,value) => {if (!map.has(key)) map.set(key,[]);map.get(key).push(value);};
    legends.forEach((legend,owner) => legend.units.forEach(u => {
      push(users,u.code,{owner,talent:u.talent,level:u.level});
      for (const item of u.items) if (item.basic) push(builds,u.code+'/'+item.slot,{owner,effects:item.basic});
      for (const key of SHARED) if (!u.pool[key].unknown) push(builds,u.code+'/'+key,{owner,effects:u.pool[key].effects});
    }));
    const top = legends.map(l => l.rank <= TOP_RANK);
    const cache = new Map();
    const cached = (key,exclude,make) => {
      if (exclude >= 0) return make();
      if (!cache.has(key)) cache.set(key,make());
      return cache.get(key);
    };
    // Rangers that too few top players use are compared with their users in the whole league.
    const standard = (code,exclude) => cached('s'+code,exclude,() => {
      const all = (users.get(code) || []).filter(x => x.owner !== exclude), best = all.filter(x => top[x.owner]);
      const topOnly = best.length >= MIN_USERS, rows = topOnly ? best : all;
      return {topOnly,count:rows.length,talent:lowerMedian(rows.map(x => x.talent)),level:lowerMedian(rows.map(x => x.level))};
    });
    // The three most common effect sets among legend users, per slot or for the whole Ranger.
    const popular = (code,key,exclude) => cached('b'+code+'/'+key,exclude,() => {
      const found = new Map(), {topOnly} = standard(code,exclude);
      for (const {owner,effects} of builds.get(code+'/'+key) || []) if (owner !== exclude && (!topOnly || top[owner])) {
        const id = effects.join('+'), row = found.get(id) || {effects,count:0};row.count++;found.set(id,row);
      }
      return [...found.values()].sort((a,b) => b.count-a.count).slice(0,3).map(x => x.effects);
    });

    /* The searched player may be in the snapshot. Identify that record from the teams
       themselves: an identical build, or at least three identical distinct lineups. */
    function findSelf(units,teams) {
      const target = units.length === TEAM_SIZE ? exact(units) : '';
      const own = Object.entries(teams || {}).filter(([k,v]) => k !== 'guildwar' && Array.isArray(v) && v.length);
      return legends.findIndex(legend => {
        if (target && Object.values(legend.teams).some(t => t?.length === TEAM_SIZE && exact(t) === target)) return true;
        return new Set(own.filter(([k,v]) => lineup(v) === lineup(legend.teams[k])).map(([,v]) => lineup(v))).size >= 3;
      });
    }

    function match(team,legend) {
      const open = new Set(legend.units.keys()), pairs = [], rest = [];
      const take = (unit,test,weight) => {
        for (const i of open) if (test(legend.units[i])) {open.delete(i);pairs.push({unit,legendIndex:i,weight});return true;}
        return false;
      };
      for (const unit of team) if (!take(unit,x => x.code === unit.code,1)) rest.push(unit);
      const extra = rest.filter(unit => !take(unit,x => x.family === unit.family,OTHER_VERSION));
      return {legend,pairs,extra,overlap:pairs.reduce((n,p) => n+p.weight,0)};
    }
    function growth(unit,exclude) {
      const s = standard(unit.code,exclude);
      const cap = s.level || (unit.ranger && helpers.limits(unit.ranger)?.max) || 0;
      return {talent:unit.hasTalent ? s.talent === 0 ? 1 : Math.min(1,unit.talent/(s.talent ?? 4)) : null,
        level:cap ? Math.min(1,unit.level/cap) : 0};
    }
    // Counts every wanted effect at most once per copy that the player owns.
    function shared(own,wanted) {
      const left = [...own];
      return wanted.filter(x => {const i=left.indexOf(x);if (i >= 0) left.splice(i,1);return i >= 0;}).length;
    }
    /* null = not applicable. When legends usually have no such effect on this Ranger, or the
       source data is missing, its weight goes to the other parts instead of counting as zero. */
    function sharedScore(unit,key,exclude) {
      const {effects,unknown} = unit.pool[key], candidates = popular(unit.code,key,exclude);
      if (!candidates[0]?.length) return null;
      const scores = candidates.filter(c => c.length > unknown).map(c => Math.min(1,shared(effects,c)/(c.length-unknown)));
      return scores.length ? Math.max(...scores) : null;
    }
    function gearParts(unit,exclude) {
      const known = unit.items.filter(i => i.reason !== 'pending');
      const basic = i => !i.basic ? 0 : Math.max(0,...popular(unit.code,i.slot,exclude).map(c => shared(i.basic,c)/Math.max(i.basic.length,c.length,1)));
      return {active:mean(known.map(i => Number(i.active))),basic:mean(known.map(basic)),
        ...Object.fromEntries(SHARED.map(key => [key,sharedScore(unit,key,exclude)]))};
    }
    function gearScoreOf(parts) {
      const used = Object.keys(GEAR).filter(k => parts[k] !== null);
      return used.length ? used.reduce((n,k) => n+GEAR[k]*parts[k],0)/used.reduce((n,k) => n+GEAR[k],0) : null;
    }
    function evaluate(team,exclude) {
      const grown = new Map(team.map(u => [u,growth(u,exclude)]));
      const credit = unit => {
        const g = grown.get(unit);
        return g.talent === null ? (ROLE.ranger+ROLE.level*g.level)/(ROLE.ranger+ROLE.level)
          : ROLE.ranger+ROLE.talent*g.talent+ROLE.level*g.level;
      };
      const nearest = legends.filter((_,i) => i !== exclude && top[i]).map(l => match(team,l))
        .sort((a,b) => b.overlap-a.overlap).slice(0,NEAREST);
      const pairs = nearest.flatMap(n => n.pairs);
      const role = mean(nearest.map(n => n.pairs.reduce((sum,p) => sum+p.weight*credit(p.unit),0)/TEAM_SIZE)) ?? 0;
      const equipment = team.filter(unit => standard(unit.code,exclude).count >= MIN_USERS).map(unit => gearParts(unit,exclude));
      const gearScore = mean(equipment.map(gearScoreOf).filter(x => x !== null));
      const items = team.flatMap(unit => unit.items.map(item => ({unit,slot:item.slot,active:item.active,reason:item.reason})));
      const known = items.filter(x => x.reason !== 'pending');
      return {
        total:TOTAL.role*role+TOTAL.gear*(gearScore ?? 0),
        parts:{ranger:(mean(nearest.map(n => n.overlap)) ?? 0)/TEAM_SIZE,
          talent:mean(pairs.map(p => grown.get(p.unit).talent).filter(x => x !== null)),
          level:mean(pairs.map(p => grown.get(p.unit).level)),gear:gearScore},
        activation:{active:known.filter(x => x.active).length,total:known.length,inactive:items.filter(x => !x.active)},
        gearParts:Object.fromEntries(Object.keys(GEAR).map(k => [k,mean(equipment.map(x => x[k]).filter(x => x !== null))])),
        nearest:nearest[0]
      };
    }
    let baseline, evaluated;
    const legendResults = () => evaluated ||= legends.map((l,i) => evaluate(l.units,i));
    // Medians of the whole league and of its best ranks. The groups include one another.
    const legendMedians = limits => limits.map(limit => {
      const scores = legendResults().filter((_,i) => !limit || legends[i].rank <= limit).map(r => r.total);
      return {limit,count:scores.length,median:middle(scores)};
    });
    function reference() {
      if (!baseline) {
        const rows = legendResults().filter((_,i) => top[i]);
        const mid = pick => middle(rows.map(pick).filter(x => x !== null));
        baseline = {total:mid(r => r.total),
          parts:Object.fromEntries(['ranger','talent','level','gear'].map(k => [k,mid(r => r.parts[k])])),
          activation:rows.reduce((n,r) => n+r.activation.active,0)/Math.max(1,rows.reduce((n,r) => n+r.activation.total,0))};
      }
      return baseline;
    }
    function analyze(units,teams) {
      const team = units.map(read), self = findSelf(units,teams), result = evaluate(team,self);
      // Ranks limit only which line-up is shown; every score keeps using the top players.
      const nearestWithin = limit => {
        const candidates = legends.filter((l,i) => i !== self && (!limit || l.rank <= limit));
        const {legend,pairs,extra} = candidates.map(l => match(team,l)).sort((a,b) => b.overlap-a.overlap)[0] || {legend:{units:[]},pairs:[],extra:team};
        const paired = new Map(pairs.map(p => [p.legendIndex,p]));
        return {rank:legend.rank,sampleCount:candidates.length,extra,units:legend.units.map((u,i) => {
          const p = paired.get(i);
          return {unit:u,own:p?.unit || null,state:!p ? 'missing' : p.weight === 1 ? 'same' : 'version'};
        })};
      };
      const excluded = Boolean(top[self]);
      return {...result,self:excluded,sampleCount:top.filter(Boolean).length-excluded,reference:reference(),
        nearest:nearestWithin(0),nearestWithin,
        below:team.map(unit => ({unit,standard:standard(unit.code,self)})).filter(({unit,standard:s}) => s.count >= MIN_USERS)
          .map(({unit,standard:s}) => ({unit,talent:unit.hasTalent && unit.talent < s.talent ? s.talent : null,level:unit.level < s.level ? s.level : null}))
          .filter(x => x.talent !== null || x.level !== null)};
    }
    // Overall score of a team from another league's snapshot.
    const score = units => evaluate(units.map(withCondition).map(read),-1).total;
    return {analyze,reference,legendMedians,evaluate,score,legends,read};
  }

  /* Estimates a league from the median overall score of each league, lowest league first.
     A score within LEAGUE_NEAR of a median names that league; anything else names the two
     leagues around it. A higher league can have a lower median while it has few teams. Such
     neighbours share one median, weighted by team count, until their order is clear. */
  const LEAGUE_NEAR = .01;
  function estimateLeague(value,leagues) {
    const groups = [];
    for (const {code,median,count} of leagues) {
      groups.push({median,count,codes:[code]});
      while (groups.length > 1 && groups.at(-1).median <= groups.at(-2).median) {
        const b = groups.pop(), a = groups.pop(), count = a.count+b.count;
        groups.push({median:(a.median*a.count+b.median*b.count)/count,count,codes:[...a.codes,...b.codes]});
      }
    }
    if (!groups.length) return null;
    const range = codes => ({below:false,codes:codes.length > 1 ? [codes[0],codes.at(-1)] : codes});
    const distance = g => Math.abs(g.median-value);
    const nearest = groups.reduce((a,b) => distance(b) < distance(a) ? b : a);
    if (distance(nearest) <= LEAGUE_NEAR+1e-9 || value > groups.at(-1).median) return range(nearest.codes);
    const next = groups.findIndex(g => value < g.median);
    return next === 0 ? {below:true,codes:[groups[0].codes.at(-1)]} : range([groups[next-1].codes.at(-1),groups[next].codes[0]]);
  }
  const api = {create,estimateLeague,middle,TEAM_SIZE};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.RangerbookTeamSimilarityModel = api;
})();
