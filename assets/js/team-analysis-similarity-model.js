/* Pure legend-team similarity. Compares a team with LEGEND PvP defence teams. */
(() => {
  'use strict';
  const SLOTS = ['WEAPON','ARMOR','ACC'], TEAM_SIZE = 10, NEAREST = 5, MIN_USERS = 5;
  const TOTAL = {role:.7,gear:.3};
  const ROLE = {ranger:.6,talent:.3,level:.1};
  const GEAR = {active:.4,basic:.4,kind:.2};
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
      return {slot,reason:state.reason,active:state.ok,basic,kind,signature:basic && basic.join('+')+'|'+kind};
    }
    function read(unit,index) {
      const ranger = rangers.get(unit.unitCode);
      return {index,code:unit.unitCode,family:family(unit.unitCode),ranger,hasTalent:Boolean(ranger?.talents),
        talent:number(unit.talentGrade),level:number(unit.level ?? unit.unitLevel),
        items:SLOTS.map(slot => readItem(unit,slot,ranger))};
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
      for (const item of u.items) if (item.basic) push(builds,u.code+'/'+item.slot,{owner,item});
    }));
    const cache = new Map();
    const cached = (key,exclude,make) => {
      if (exclude >= 0) return make();
      if (!cache.has(key)) cache.set(key,make());
      return cache.get(key);
    };
    const standard = (code,exclude) => cached('s'+code,exclude,() => {
      const rows = (users.get(code) || []).filter(x => x.owner !== exclude);
      return {count:rows.length,talent:lowerMedian(rows.map(x => x.talent)),level:lowerMedian(rows.map(x => x.level))};
    });
    const popular = (code,slot,exclude) => cached('b'+code+'/'+slot,exclude,() => {
      const found = new Map();
      for (const {owner,item} of builds.get(code+'/'+slot) || []) if (owner !== exclude) {
        const row = found.get(item.signature) || {item,count:0};row.count++;found.set(item.signature,row);
      }
      return [...found.values()].sort((a,b) => b.count-a.count).slice(0,3).map(x => x.item);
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
    function itemScore(item,candidates) {
      if (!item.basic) return 0;
      return Math.max(0,...candidates.map(c => {
        const shared = item.basic.filter(x => c.basic.includes(x)).length/Math.max(item.basic.length,c.basic.length,1);
        return GEAR.basic*shared+GEAR.active*item.active+GEAR.kind*(item.active && item.kind === c.kind);
      }));
    }
    function evaluate(team,exclude) {
      const grown = new Map(team.map(u => [u,growth(u,exclude)]));
      const credit = unit => {
        const g = grown.get(unit);
        return g.talent === null ? (ROLE.ranger+ROLE.level*g.level)/(ROLE.ranger+ROLE.level)
          : ROLE.ranger+ROLE.talent*g.talent+ROLE.level*g.level;
      };
      const nearest = legends.filter((_,i) => i !== exclude).map(l => match(team,l))
        .sort((a,b) => b.overlap-a.overlap).slice(0,NEAREST);
      const pairs = nearest.flatMap(n => n.pairs);
      const role = mean(nearest.map(n => n.pairs.reduce((sum,p) => sum+p.weight*credit(p.unit),0)/TEAM_SIZE)) ?? 0;
      const scores = [];
      for (const unit of team) if (standard(unit.code,exclude).count >= MIN_USERS) for (const item of unit.items) {
        // Missing source data is reported separately and never counted against a player.
        if (item.reason !== 'pending') scores.push(itemScore(item,popular(unit.code,item.slot,exclude)));
      }
      const gearScore = mean(scores);
      const items = team.flatMap(unit => unit.items.map(item => ({unit,slot:item.slot,active:item.active,reason:item.reason})));
      const known = items.filter(x => x.reason !== 'pending');
      return {
        total:TOTAL.role*role+TOTAL.gear*(gearScore ?? 0),
        parts:{ranger:(mean(nearest.map(n => n.overlap)) ?? 0)/TEAM_SIZE,
          talent:mean(pairs.map(p => grown.get(p.unit).talent).filter(x => x !== null)),
          level:mean(pairs.map(p => grown.get(p.unit).level)),gear:gearScore},
        activation:{active:known.filter(x => x.active).length,total:known.length,inactive:items.filter(x => !x.active)},
        nearest:nearest[0]
      };
    }
    let baseline;
    function reference() {
      if (!baseline) {
        const rows = legends.map((l,i) => evaluate(l.units,i));
        const mid = pick => middle(rows.map(pick).filter(x => x !== null));
        baseline = {total:mid(r => r.total),
          parts:Object.fromEntries(['ranger','talent','level','gear'].map(k => [k,mid(r => r.parts[k])])),
          activation:rows.reduce((n,r) => n+r.activation.active,0)/Math.max(1,rows.reduce((n,r) => n+r.activation.total,0))};
      }
      return baseline;
    }
    function analyze(units,teams) {
      const team = units.map(read), self = findSelf(units,teams), result = evaluate(team,self);
      // Ranks limit only which line-up is shown; every score keeps using all legend teams.
      const nearestWithin = limit => {
        const candidates = legends.filter((l,i) => i !== self && (!limit || l.rank <= limit));
        const {legend,pairs,extra} = candidates.map(l => match(team,l)).sort((a,b) => b.overlap-a.overlap)[0] || {legend:{units:[]},pairs:[],extra:team};
        const paired = new Map(pairs.map(p => [p.legendIndex,p]));
        return {rank:legend.rank,sampleCount:candidates.length,extra,units:legend.units.map((u,i) => {
          const p = paired.get(i);
          return {unit:u,own:p?.unit || null,state:!p ? 'missing' : p.weight === 1 ? 'same' : 'version'};
        })};
      };
      return {...result,self:self >= 0,sampleCount:legends.length-(self >= 0),reference:reference(),
        nearest:nearestWithin(0),nearestWithin,
        below:team.map(unit => ({unit,standard:standard(unit.code,self)})).filter(({unit,standard:s}) => s.count >= MIN_USERS)
          .map(({unit,standard:s}) => ({unit,talent:unit.hasTalent && unit.talent < s.talent ? s.talent : null,level:unit.level < s.level ? s.level : null}))
          .filter(x => x.talent !== null || x.level !== null)};
    }
    return {analyze,reference,evaluate,legends,read};
  }
  const api = {create,TEAM_SIZE};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.RangerbookTeamSimilarityModel = api;
})();
