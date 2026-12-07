const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "assets/js/visitor-region.js"), "utf8");
const zhUrl = "https://forms.gle/bmnE6nQPh4q5uS8z8";
const urls = {TW:zhUrl,HK:zhUrl,MO:zhUrl,TH:"https://forms.gle/vLMRUZzNaCHXog886"};

async function simulate(country, saved, surveyPage = true, fail = false) {
  const children = { h2: {}, p: {}, a: {} };
  const banner = { hidden: true, querySelector: key => children[key] };
  let domReady, requests = 0;
  const doc = {
    documentElement: { dataset: {}, hasAttribute: key => key === "data-rb-survey" && surveyPage },
    cookie: "", readyState: "loading",
    querySelectorAll: () => [],
    querySelector: () => surveyPage ? banner : null,
    addEventListener: (event, fn) => { if (event === "DOMContentLoaded") domReady = fn; }
  };
  const window = {};
  const context = { window, document: doc, location: {pathname:"/"}, localStorage: {
    getItem: () => saved, setItem: () => {}
  }, fetch: async () => {
    requests++;
    if (fail) throw Error("network error");
    return {ok: true, json: async () => ({country})};
  }, setTimeout, clearTimeout, AbortController };
  vm.runInNewContext(source, context);
  assert.equal(banner.hidden, true, "no flash before country is known");
  await window.RangerbookVisitor.countryReady;
  await window.RangerbookVisitor.ready;
  if (domReady) await domReady();
  return {banner, children, requests};
}

test("only TW, HK, MO and TH receive the regional form, including saved languages", async () => {
  for (const country of ["TW","TH","HK","MO","JP","US","CN","invalid",null]) {
    for (const saved of [null,"en","zh-Hant","th","jp"]) {
      const {banner, children, requests} = await simulate(country,saved);
      assert.equal(requests,1);
      assert.equal(banner.hidden,!urls[country]);
      assert.equal(children.a.href,urls[country]);
      if (urls[country]) {
        assert.equal(banner.lang,country==="TH"?"th":"zh-Hant");
        assert.ok(children.h2.textContent && children.p.textContent && children.a.textContent);
      }
    }
  }
});

test("network failure hides announcement and non-target pages do not add lookups", async () => {
  const failed = await simulate("TW","th",true,true);
  assert.equal(failed.banner.hidden,true);
  assert.equal(failed.children.a.href,undefined);
  const other = await simulate("TW","zh-Hant",false);
  assert.equal(other.requests,0);
  assert.equal(other.banner.hidden,true);
});

test("home announcement is first and PvP announcement is between filters and ranking", () => {
  for (const file of ["index.html","pvp/usage/index.html"]) {
    const html = fs.readFileSync(path.join(root,file),"utf8");
    assert.match(html,/<html[^>]*data-rb-survey/);
    assert.equal((html.match(/<section class="region-survey" data-region-survey hidden data-i18n-ignore/g) || []).length, 1);
    if (file === "index.html") {
      assert.match(html,/<main[^>]*>\s*<section class="region-survey" data-region-survey hidden data-i18n-ignore/);
    } else {
      assert.match(html,/<section class="pvp-data-controls"[^>]*>[\s\S]*?<\/section>\s*<section class="region-survey" data-region-survey hidden data-i18n-ignore/);
      assert.ok(html.indexOf('class="region-survey"') < html.indexOf('class="pvp-data-panel pvp-usage-panel"'));
    }
    assert.match(html,/region-survey\.css\?v=20261207-survey1/);
    assert.match(html,/visitor-region\.js\?v=20261207-survey2/);
    assert.match(html,/target="_blank" rel="noopener noreferrer"/);
  }
});

test("Ranger list opts into the shared announcement and pagination inserts above it", () => {
  const html = fs.readFileSync(path.join(root, "ranger/ranger/index.html"), "utf8");
  const ranger = fs.readFileSync(path.join(root, "assets/js/ranger.js"), "utf8");
  assert.match(html,/<html[^>]*data-rb-survey/);
  assert.equal((html.match(/<section class="region-survey" data-region-survey hidden data-i18n-ignore/g) || []).length, 1);
  assert.match(html,/<section class="summary-bar">[\s\S]*?<\/section>\s*<section class="region-survey"[\s\S]*?<\/section>\s*<section class="ranger-list-layout">/);
  assert.match(html,/region-survey\.css\?v=20261207-survey1/);
  assert.match(html,/visitor-region\.js\?v=20261207-survey2/);
  assert.match(html,/ranger\.js\?v=20261207-survey1/);
  assert.match(ranger,/document\.querySelector\("\.summary-bar"\)\?\.insertAdjacentElement\("afterend", topBar\)/);
});

test("Ranger detail moves the same announcement into its hidden shell and before stats, not into the preview modal", () => {
  const ranger = fs.readFileSync(path.join(root, "assets/js/ranger.js"), "utf8");
  assert.match(ranger,/const surveyBanner = document\.querySelector\("\[data-region-survey\]"\)/);
  assert.match(ranger,/content\.hidden = true;[\s\S]*?if \(surveyBanner\) content\.appendChild\(surveyBanner\);/);
  assert.match(ranger,/els\.modalContent\.innerHTML = renderDetail\(row\.ranger, animationMeta\);\s*if \(isDetailPage\) \{\s*const basicSection = els\.modalContent\.querySelector\("\.ranger-stat-grid"\)\?\.closest\("\.detail-section"\);\s*if \(surveyBanner && basicSection\) basicSection\.before\(surveyBanner\);\s*mountLevelControl\(row\.ranger\);\s*revealDetailPage\(\);/);
  assert.equal((ranger.match(/basicSection\.before\(surveyBanner\)/g) || []).length, 1);
});
