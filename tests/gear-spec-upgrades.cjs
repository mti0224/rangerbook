"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "assets/js/gear-detail.js"), "utf8");
const legacy = JSON.parse(fs.readFileSync(path.join(root, "res/裝備資料庫.json"), "utf8"));

function renderer(window) {
  const handlers = {};
  const section = {outerHTML: ""};
  const element = {innerHTML: "", dataset: {}, querySelector: () => section};
  vm.runInNewContext(source, {window, document: {addEventListener: (name, fn) => handlers[name] = fn},
    CSS: {escape: x => x}, HTMLImageElement: class {}});
  return async (gear, level, returnHtml = false, sectionName = "Spec+") => {
    await window.RangerbookGearDetail.render({root: element, gear, id: gear.id});
    const target = {value: String(level), dataset: {gearId: gear.id, gearLevelSection: sectionName},
      closest: () => target};
    handlers.change({target});
    if (returnHtml) return section.outerHTML;
    const table = section.outerHTML.match(/gear-specplus-basic-table.*?<tbody>(.*?)<\/tbody>/s);
    assert.ok(table, gear.id + " must render a Spec+ basic table");
    return [...table[1].matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map(m => m[2]);
  };
}

async function main() {
  const render = renderer({location: {pathname: "/gear/"}});
  const zero = legacy.find(x => x.id === "eq_2610_amr_09");
  // Exercise the real level-change handler with the legacy catalog that
  // previously rendered 107..110 at +1 and 507..510 at +Max.
  for (let level = 0; level <= 5; level++) {
    assert.deepEqual(await render(zero, level), [`+${7 + level}.0 ~ +${10 + level}.0`]);
  }
  for (const [id, expected] of [["eq_2607_acc_39", "+15.0% ~ +20.0%"],
    ["eq_2607_acc_29", "+80.0% ~ +90.0%"]]) {
    assert.deepEqual(await render(legacy.find(x => x.id === id), 5), [expected],
      "legacy percentage points must retain their units");
  }
  assert.deepEqual(await render({id: "numeric-strings", "Spec+": {"基本效果": {
    "移動速度 (+)": {"係數": "5", "每次升級增加": "10"}}}}, 1), ["+15"],
    "numeric strings must be added numerically");

  const fear = {id: "skill-fear-duration", "Skill+": [{
    "技能效果": "使敵人陷入恐懼", "係數": "-", "有效時間": "1.5秒 ~ 2秒",
    "每次升級時間增加": "0.3秒"
  }]};
  for (let level = 0; level <= 5; level++) {
    const html = await render(fear, level, true, "Skill+");
    const actual = html.match(/gear-skillplus-table.*?<tbody>.*?<tr><td>.*?<\/td><td>.*?<\/td><td>(.*?)<\/td>/s)[1];
    assert.equal(actual, `+${(1.5 + level * 0.3).toFixed(1)}秒 ~ +${(2 + level * 0.3).toFixed(1)}秒`);
  }
  console.log("PASS Skill+ fractional duration bounds +0..+Max");

  const special = {id: "spec-special-format", "Spec+": {
    "基本效果": {"攻擊力": {"係數": "10%", "每次升級增加": "1%"}},
    "特殊效果": {
      "觸發機率": "100.0%", "條件": "測試",
      "觸發效果": {"觸發機率": "12.5% ~ 20.0%", "每次升級觸發機率增加": "0.25%",
        "效果": "測試", "係數": "20%", "每次升級係數增加": "2%",
        "時間": "10秒", "每次升級時間增加": "0.5秒"},
      "觸發效果2": {"效果": "fallback", "時間": "-"}
    }
  }};
  for (let level = 0; level <= 5; level++) {
    const html = await render(special, level, true);
    assert.equal(html.match(/talent-prob-cell">([^<]*)/)[1], "100%");
    const body = html.match(/gear-specplus-effect-table.*?<tbody>(.*?)<\/tbody>/s)[1];
    const rows = [...body.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map(m => m.slice(1));
    assert.deepEqual(rows, [
      [`${12.5 + level * 0.25}% ~ ${20 + level * 0.25}%`, "測試",
        `+${(20 + 2 * level).toFixed(1)}%`, `${10 + level * 0.5}秒`],
      ["100%", "fallback", "-", "-"]
    ]);
    assert.deepEqual(await render(special, level), [`+${(10 + level).toFixed(1)}%`]);
  }
  console.log("PASS Spec+ probability/duration format +0..+Max; signed coefficients unchanged");

  for (const locale of ["zh-Hant", "en", "th", "jp"]) {
    const window = {location: {pathname: "/gear/"}, fetch: async url => {
      const filename = decodeURIComponent(new URL(url, "https://gear-test.invalid").pathname);
      return new Response(fs.readFileSync(path.join(root, filename)));
    }};
    const location = {pathname: "/gear/", href: "https://gear-test.invalid/gear/",
      origin: "https://gear-test.invalid"};
    vm.runInNewContext(fs.readFileSync(path.join(root, "assets/js/v2-data.js"), "utf8"),
      {window, location, localStorage: {getItem: () => locale}, URL, Response, console});
    await window.RangerbookV2.ready;
    const gears = await (await window.fetch("https://gear-test.invalid/res/裝備資料庫.json")).json();
    const renderV2 = renderer(window);
    for (let level = 0; level <= 5; level++) {
      assert.deepEqual(await renderV2(gears.find(x => x.id === zero.id), level),
        [`+${7 + level} ~ +${10 + level}`], "typed V2 steps must not be converted twice: " + locale);
    }
    console.log("PASS V2 Zero Spec+ +0..+Max", locale);
  }
  console.log("PASS legacy Zero +0..+Max, percentage options, numeric string addition");
}
main().catch(error => {console.error(error); process.exitCode = 1;});
