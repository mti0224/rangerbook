/* Equipment statistics: compact file, ranking, enhancement stages and triggered effects. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const stats=require('../assets/js/pvp-gear-stats.js');
const window={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/js/player-equipment-effects.js'),'utf8'),{window});
const data={rangers:['r1','r2'],equipment:['sword','hat'],players:[
  [1,[[0,[0,11,5,5,5,0],0,[1,12,5,5,0,0]],[1,[0,11,5,5,3,0],0,0]]],
  [12,[[0,[0,11,5,2,0,0],0,[1,0,3,0,0,0]]]]]};
const players=stats.decode(data);
assert.deepEqual(players[0].units[1],{unitCode:'r2',equipMap:{WEAPON:{itemCode:'sword',attr4No:11,currentEnchant:5,currentAdvancedEnchant:5,currentSkillPlusEnchant:3,currentSpecialEnchant:0}}});
assert.equal(stats.inScope(players,'10').length,1);assert.equal(stats.inScope(players,'all').length,2);
assert.deepEqual(stats.gearRows(players),[
  {gearId:'sword',slot:'WEAPON',playerCount:2,appearanceCount:3,usageRate:100,rank:1},
  {gearId:'hat',slot:'ACC',playerCount:2,appearanceCount:2,usageRate:100,rank:2}]);
const detail=stats.gearDetail(players,'sword',window.RangerbookPlayerEquipment.upgradeInfo);
assert.deepEqual(detail.rangers,[{code:'r1',count:2,rate:66.67},{code:'r2',count:1,rate:33.33}]);
assert.deepEqual(detail.upgrades.map(x=>x.code).sort(),['skillplus_3','skillplus_max','unlimit_2']);
// Only effects whose trigger names this Ranger's element or type count; the rate is per appearance.
const items={sword:{trigger:'FIRE'},hat:{trigger:'STR'}},effects={11:'HP',12:'ATK'},units=players.flatMap(x=>x.units);
assert.deepEqual(stats.activeEffects(units,{rangerCode:'r1',elementType:'FIRE',roleType:'STR'},items,effects),
  [{code:'HP',count:2,rate:100},{code:'ATK',count:1,rate:50}]);
assert.deepEqual(stats.activeEffects(units,{rangerCode:'r2',elementType:'WATER',roleType:'AGI'},items,effects),[]);
// The same effect on two items of one Ranger counts once.
assert.deepEqual(stats.activeEffects(units,{rangerCode:'r1',elementType:'FIRE',roleType:'STR'},items,{11:'HP',12:'HP'}),[{code:'HP',count:2,rate:100}]);
console.log('PVP_GEAR_STATS_OK');
