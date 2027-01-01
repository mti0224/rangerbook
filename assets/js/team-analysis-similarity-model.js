/* Pure legend-team similarity. Compares a team with the PvP defence teams of the
   highest-ranked LEGEND players. */
(() => {
  'use strict';
  const SLOTS = ['WEAPON','ARMOR','ACC'], TEAM_SIZE = 10, NEAREST = 5, MIN_USERS = 5, TOP_RANK = 50;
  /* Points of each detail; 100 in total. */
  const WEIGHTS = {ranger:{level:16,talent:8,awake:6},gear:{active:6,enhance:6,skillActive:3,skill:3,hasSpec:3,spec:4},lineup:{lineup:15},fit:{fit:30}};
  const MAX_ENCHANT = 5;
  // Share of the talent points for each unlocked stage.
  const TALENT = [0,.4,.5,.6,1];
  // Share of the awakening points for the ability that most legend users pick, and for one that at least AWAKE_COMMON of them pick.
  const AWAKE_BEST = 1, AWAKE_OTHER = 1/3, AWAKE_COMMON = .2;
  /* Share of the level points from each level on. Levels get much harder to gain near the cap,
     so the steps are not linear. Nine-star Rangers stop at 180, evolved eight-star ones at 240. */
  const LEVEL_NINE = [[180,1],[175,.85],[170,.7],[165,.55],[1,.4]], LEVEL_OTHER = [[240,1],[221,.6],[141,.3],[1,.1]];
  const OTHER_VERSION = .5;
  const mean = a => a.length ? a.reduce((x,y) => x+y,0)/a.length : null;
  const middle = a => {const s=[...a].sort((x,y) => x-y),i=s.length>>1;return !s.length ? null : s.length%2 ? s[i] : (s[i-1]+s[i])/2;};
  // At least half of the legend users reach this value; always a real stage/level.
  const lowerMedian = a => a.length ? [...a].sort((x,y) => x-y)[(a.length-1)>>1] : null;
  const sum = a => a.reduce((x,y) => x+y,0);
  const clamp = value => Math.max(0,Math.min(1,value));
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const itemCode = g => typeof g === 'string' ? g : g?.itemCode || g?.equipItemCode || g?.code || '';
  const awakening = unit => {const code = String(unit.awakeAbilityCode ?? '').trim();return code === 'NONE' ? '' : code;};
  const equipped = (unit,slot) => (unit.equipMap || unit.equipment || {})[slot];

  /* Share of the level points that a class can reach. Both eight-star evolutions count the
     same, although they have different base stats. */
  function classShare(ranger) {
    if (ranger?.starGrade === 9) return 1;
    return ranger?.starGrade === 8 ? ['HYPER','ULTRA'].includes(ranger.evolution) ? .4 : .15 : 0;
  }
  const levelScore = (ranger,level) => classShare(ranger)*((ranger?.starGrade === 9 ? LEVEL_NINE : LEVEL_OTHER).find(([from]) => level >= from)?.[1] ?? 0);

  // helpers.advanced comes from team-analysis-model, so activation rules stay identical to the other panels.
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
      const actual = equipped(unit,slot), stage = key => clamp(number(actual?.[key])/MAX_ENCHANT);
      // An effect that does nothing earns no points, whatever its enhancement. Skill+ only strengthens an effect
      // that the Ranger's own skills already have, so without one of those it does nothing.
      const usable = ranger?.skillSet && new Set(ranger.skillSet.flatMap(x => (x.effects || []).map(e => e.effectCode)));
      const skillActive = Boolean(definition?.skillPlus?.some(x => !usable || usable.has(x.effectCode))), hasSpec = Boolean(definition?.specPlus);
      return {slot,reason:state.reason,active:state.ok,basic,kind,growth:{active:Number(state.ok),enhance:state.ok ? stage('currentAdvancedEnchant') : 0,
        skillActive:Number(skillActive),skill:skillActive ? stage('currentSkillPlusEnchant') : 0,hasSpec:Number(hasSpec),spec:hasSpec ? stage('currentSpecialEnchant') : 0}};
    }
    // Advanced effects stack, so each copy counts once. `unknown` counts items without source data.
    const pool = items => ({effects:items.map(i => i.kind).filter(Boolean).sort(),unknown:items.filter(i => i.reason === 'pending').length});
    function read(unit,index) {
      const ranger = rangers.get(unit.unitCode), items = SLOTS.map(slot => readItem(unit,slot,ranger));
      return {index,code:unit.unitCode,family:family(unit.unitCode),ranger,hasTalent:Boolean(ranger?.talents),
        talent:number(unit.talentGrade),level:number(unit.level ?? unit.unitLevel),awake:awakening(unit),
        items,kind:pool(items)};
    }
    // Public snapshots omit the trigger condition; the catalog defines it per item.
    const withCondition = unit => ({...unit,equipMap:Object.fromEntries(SLOTS.map(slot => {
      const actual = equipped(unit,slot), condition = gear.get(itemCode(actual))?.highLevelOptions?.targetCondition;
      return [slot,actual && typeof actual === 'object' && condition ? {...actual,attr4Condition:actual.attr4Condition || condition} : actual];
    }))});

    // The member API splits teams 1 to 5 into sides A and B.
    const flat = team => Array.isArray(team) ? team : [...(team?.A || []),...(team?.B || [])];
    const roster = units => (units || []).map(u => u.unitCode).sort().join(',');
    const exact = units => (units || []).map(u => JSON.stringify([u.unitCode,number(u.level ?? u.unitLevel),number(u.talentGrade),
      ...SLOTS.map(s => {const g=equipped(u,s);return [itemCode(g),g?.attr4No ?? 0,g?.attr4Value ?? null];})])).sort().join(';');
    const legends = (players || []).filter(p => p?.teams?.pvpteam?.length === TEAM_SIZE).map(p => ({
      key:p.detailKey,rank:p.rank,teams:p.teams,units:p.teams.pvpteam.map(withCondition).map(read)}));

    const users = new Map(), builds = new Map();
    const push = (map,key,value) => {if (!map.has(key)) map.set(key,[]);map.get(key).push(value);};
    legends.forEach((legend,owner) => legend.units.forEach(u => {
      push(users,u.code,{owner,talent:u.talent,level:u.level,awake:u.awake});
      for (const item of u.items) if (item.basic) push(builds,u.code+'/'+item.slot,{owner,effects:item.basic});
      if (!u.kind.unknown) push(builds,u.code+'/kind',{owner,effects:u.kind.effects});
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
      const awake = new Map();
      for (const x of rows) if (x.awake) awake.set(x.awake,(awake.get(x.awake) || 0)+1);
      return {topOnly,count:rows.length,awake,talent:lowerMedian(rows.map(x => x.talent)),level:lowerMedian(rows.map(x => x.level))};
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
      const own = Object.entries(teams || {}).map(([k,v]) => [k,flat(v)]).filter(([k,v]) => k !== 'guildwar' && v.length);
      return legends.findIndex(legend => {
        if (target && Object.values(legend.teams).some(t => t?.length === TEAM_SIZE && exact(t) === target)) return true;
        return new Set(own.filter(([k,v]) => roster(v) === roster(legend.teams[k])).map(([,v]) => roster(v))).size >= 3;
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
    // Counts every wanted effect at most once per copy that the player owns.
    function shared(own,wanted) {
      const left = [...own];
      return wanted.filter(x => {const i=left.indexOf(x);if (i >= 0) left.splice(i,1);return i >= 0;}).length;
    }
    /* null = not applicable: legends usually have no advanced effect on this Ranger, or the
       source data is missing. */
    function kindScore(unit,exclude) {
      const {effects,unknown} = unit.kind, candidates = popular(unit.code,'kind',exclude);
      if (!candidates[0]?.length) return null;
      const scores = candidates.filter(c => c.length > unknown).map(c => Math.min(1,shared(effects,c)/(c.length-unknown)));
      return scores.length ? Math.max(...scores) : null;
    }
    // Basic effects per slot. A Ranger that no legend uses has no common setup and scores zero.
    function basicScore(unit,exclude) {
      return mean(unit.items.filter(i => i.reason !== 'pending').map(i => !i.basic ? 0
        : Math.max(0,...popular(unit.code,i.slot,exclude).map(c => shared(i.basic,c)/Math.max(i.basic.length,c.length,1)))));
    }
    // Usage is the share among all legend users of the Ranger, also those without an awakening ability.
    function awakeScore(unit,exclude) {
      const {awake,count} = standard(unit.code,exclude), used = awake.get(unit.awake);
      if (!used) return 0;
      return used === Math.max(...awake.values()) ? AWAKE_BEST : used/count >= AWAKE_COMMON ? AWAKE_OTHER : 0;
    }
    // Growth of a whole team from 0 to 1. Empty places in the team count as zero.
    function growth(team,exclude) {
      const all = pick => sum(team.map(pick))/TEAM_SIZE;
      const known = unit => unit.items.filter(i => i.reason !== 'pending');
      const items = pick => all(unit => mean(known(unit).map(pick)) ?? 1);
      return {level:all(u => levelScore(u.ranger,u.level)),talent:all(u => u.hasTalent ? TALENT[Math.max(0,Math.min(4,Math.floor(u.talent)))] : 0),awake:all(u => awakeScore(u,exclude)),
        ...Object.fromEntries(Object.keys(WEIGHTS.gear).map(k => [k,items(i => i.growth[k])]))};
    }
    function evaluate(team,exclude) {
      const nearest = legends.filter((_,i) => i !== exclude && top[i]).map(l => match(team,l))
        .sort((a,b) => b.overlap-a.overlap).slice(0,NEAREST);
      const filled = Math.min(1,team.length/TEAM_SIZE);
      const fits = [team.map(u => basicScore(u,exclude)),team.map(u => kindScore(u,exclude))].map(a => mean(a.filter(x => x !== null))).filter(x => x !== null);
      const details = {...growth(team,exclude),lineup:(mean(nearest.map(n => n.overlap)) ?? 0)/TEAM_SIZE,fit:(mean(fits) ?? 1)*filled};
      const parts = Object.fromEntries(Object.entries(WEIGHTS).map(([part,weights]) => {
        const keys = Object.keys(weights);
        return [part,sum(keys.map(k => weights[k]*details[k]))/sum(Object.values(weights))];
      }));
      const items = team.flatMap(unit => unit.items.map(item => ({unit,slot:item.slot,active:item.active,reason:item.reason})));
      const known = items.filter(x => x.reason !== 'pending');
      return {
        total:sum(Object.entries(WEIGHTS).map(([part,weights]) => parts[part]*sum(Object.values(weights))))/100,
        parts,details,activation:{active:known.filter(x => x.active).length,total:known.length,inactive:items.filter(x => !x.active)}
      };
    }
    let baseline, evaluated;
    const legendResults = () => evaluated ||= legends.map((l,i) => evaluate(l.units,i));
    // Medians of separate rank ranges, both ends included.
    const legendMedians = ranges => ranges.map(([from,to]) => {
      const scores = legendResults().filter((_,i) => legends[i].rank >= from && legends[i].rank <= to).map(r => r.total);
      return {from,to,count:scores.length,median:middle(scores)};
    });
    function reference() {
      if (!baseline) {
        const rows = legendResults().filter((_,i) => top[i]);
        const mid = pick => middle(rows.map(pick).filter(x => x !== null));
        baseline = {total:mid(r => r.total),
          parts:Object.fromEntries(Object.keys(WEIGHTS).map(k => [k,mid(r => r.parts[k])])),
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
    // Overall score of a team from another snapshot. Its player may be in this one as well.
    const score = (units,key) => evaluate(units.map(withCondition).map(read),key ? legends.findIndex(l => l.key === key) : -1).total;
    return {analyze,reference,legendMedians,evaluate,score,legends,read};
  }

  /* Estimates a league from the median overall score of each league, lowest league first.
     A score near a median names that league; anything else names the two leagues around it.
     Near means 1 point, or 2 points between medians that are at least 6 points apart, counted
     in whole percentages as the page shows them. A higher league can have a lower median while it has few teams. Such
     neighbours share one median, weighted by team count, until their order is clear. */
  const LEAGUE_NEAR = 1, LEAGUE_NEAR_WIDE = 2, LEAGUE_WIDE_GAP = 6;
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
    const points = x => Math.round(x*100), distance = g => Math.abs(points(g.median)-points(value));
    const next = groups.findIndex(g => value < g.median);
    if (next < 0) return range(groups.at(-1).codes);
    const high = groups[next], low = groups[next-1];
    if (!low) return distance(high) <= LEAGUE_NEAR ? range(high.codes) : {below:true,codes:[high.codes.at(-1)]};
    const near = points(high.median)-points(low.median) >= LEAGUE_WIDE_GAP ? LEAGUE_NEAR_WIDE : LEAGUE_NEAR;
    const nearest = (distance(low)-distance(high) || (value-low.median)-(high.median-value)) <= 0 ? low : high;
    return range(distance(nearest) <= near ? nearest.codes : [low.codes.at(-1),high.codes[0]]);
  }
  /* The estimate to show for a player of a known league. A legend player stays in legend until the
     settlement, so the estimate is a legend rank and never lower than the last one. Anyone else can
     reach MASTER_1 at most at the settlement; only the week after it can bring them to legend.
     Rows without a median are skipped. */
  const isLegend = code => code.startsWith('LEGEND');
  function estimateFor(current,value,rows,settled) {
    const legend = Boolean(current) && isLegend(current), limited = legend || Boolean(current) && settled;
    const possible = limited ? rows.filter(r => isLegend(r.code) === legend) : rows;
    const estimate = estimateLeague(value,possible.filter(r => r.median !== null));
    return legend && estimate?.below ? {below:false,codes:[possible[0].code]} : estimate;
  }
  /* Compares the player's league with an estimate from estimateLeague. An estimate that names two
     leagues counts as the one nearer to the player's league. Every legend rank is one league.
     Returns null for a league that is not known. */
  const LEAGUE_ORDER = ['BRONZE',...['SILVER','GOLD','DIAMOND','MASTER'].flatMap(name => [3,2,1].map(n => name+'_'+n)),'LEGEND'];
  function rateLeague(current,estimate) {
    const at = code => LEAGUE_ORDER.indexOf(isLegend(code) ? 'LEGEND' : code);
    const now = at(current || ''), codes = estimate.codes.map(at), high = Math.max(...codes);
    if (now < 0 || codes.includes(-1)) return null;
    const low = estimate.below ? 0 : Math.min(...codes), steps = now-Math.min(Math.max(now,low),high);
    return !steps ? 'match' : steps > 0 ? 'above'+Math.min(steps,2) : 'below'+Math.min(-steps,3);
  }
  /* The rating group of a team; the first rule that applies wins. `result` comes from analyze(),
     `now` and `settled` are the estimates on screen and may be missing. */
  const RATING_GOOD = .85, RATING_WEAK = .7;
  function rate(current,result,now,settled) {
    if (isLegend(current)) return 'legend';
    if (settled && !settled.below && settled.codes.join() === 'MASTER_1') return 'master';
    const reaches = share => part => result.parts[part] >= share*result.reference.parts[part];
    const good = reaches(RATING_GOOD), fair = reaches(RATING_WEAK);
    const team = ['ranger','lineup'], equipment = ['gear','fit'];
    if (equipment.every(good) && !team.every(fair)) return 'rangers';
    if (team.every(good) && !equipment.every(fair)) return 'gear';
    return now ? rateLeague(current,now) : null;
  }
  const api = {create,estimateLeague,estimateFor,rateLeague,rate,middle,TEAM_SIZE,WEIGHTS};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.RangerbookTeamSimilarityModel = api;
})();
