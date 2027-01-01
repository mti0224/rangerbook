/* Regression test for team gear badges; no network, login or player data. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(root, "assets/js/player-equipment-effects.js"), "utf8"), {window});
const helper = window.RangerbookPlayerEquipment;
const cases = [
  [{currentEnchant:0}, "main", "0"],
  ...[1, 2, 3, 4].map(n => [{currentEnchant:n}, "main", String(n)]),
  [{currentEnchant:5}, "main", "max"],
  [{currentEnchant:"5",currentExp:0,maxExp:1}, "main", "max"],
  [{currentEnchant:5,maxEnchant:5,currentExp:1,maxExp:1}, "main", "max"],
  [{currentEnchant:6}, "main", "max"],
  [{currentEnchant:5,currentAdvancedEnchant:3}, "unlimit", "3"],
  [{currentAdvancedEnchant:5}, "unlimit", "max"],
  [{currentEnchant:5,currentAdvancedEnchant:0,attr4No:110006}, "main", "max"],
  [{currentEnchant:5,currentAdvancedEnchant:0,currentSkillPlusEnchant:0,currentSpecialEnchant:0,attr4No:160013,attr4ValueGrade:6}, "main", "max"],
  [{currentEnchant:5,currentAdvancedEnchant:0,currentSkillPlusEnchant:0,currentSpecialEnchant:0}, "main", "max"],
  [{currentEnchant:4,currentAdvancedEnchant:0,attr4No:110006}, "main", "4"],
  [{currentEnchant:5,currentAdvancedEnchant:5,currentSkillPlusEnchant:3}, "skillplus", "3"],
  [{currentAdvancedEnchant:5,currentSkillPlusEnchant:5,currentSpecialEnchant:0}, "skillplus", "max"],
  [{currentSpecialEnchant:4,currentSkillPlusEnchant:5,currentAdvancedEnchant:5}, "specialized", "4"],
  [{currentSpecialEnchant:5}, "specialized", "max"]
];
for (const [input,kind,value] of cases) {
  assert.equal(helper.upgradeInfo(input).kind,kind);
  assert.equal(helper.upgradeInfo(input).value,value);
  const filename = "gear_"+kind+"_upgrade_"+value+".png";
  assert.ok(helper.upgradeBadge(input).includes(filename));
  assert.ok(fs.existsSync(path.join(root,"assets/main_icon",filename)),filename);
}
for (const input of [null,"eq_test",{}, {currentAdvancedEnchant:0}, {currentAdvancedEnchant:0,attr4No:110006}, {currentEnchant:null},{currentEnchant:-1}, {currentSpecialEnchant:99}]) {
  assert.equal(helper.upgradeBadge(input),"");
}
// All three renderers use the same helper for both overview and detail.
for (const file of ["pvp-leaderboard","pvp-player-search","guildwar-ranking"]) {
  const source=fs.readFileSync(path.join(root,"assets/js",file+".js"),"utf8");
  assert.equal((source.match(/RangerbookPlayerEquipment\.upgradeBadge\(equipmentObject\(unit, slot\)\)/g)||[]).length,2,file);
  assert.ok(source.includes("pvp-player-equipment-detail-slot"),file);
}
console.log("TEAM_GEAR_BADGES_OK",cases.length,"real icon paths, missing fields, three overview/detail renderers");
