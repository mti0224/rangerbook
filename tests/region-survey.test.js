const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const root = path.join(__dirname,"..");
const source = fs.readFileSync(path.join(root,"assets/js/visitor-region.js"),"utf8");

async function simulate(country, saved, sponsor = false, fail = false) {
  let requests = 0, stored = saved;
  const link = {attrs:{}, setAttribute(k,v){this.attrs[k]=v}, removeAttribute(k){delete this.attrs[k]}};
  const doc = {documentElement:{dataset:{}},cookie:"",readyState:"loading",
    querySelectorAll: selector => sponsor && selector === "[data-region-sponsor]" ? [link] : [],
    addEventListener(){},createElement(){return {}},head:{append(){}}};
  const window = {};
  vm.runInNewContext(source,{window, document:doc, location:{pathname:sponsor?"/sponsor/":"/"},
    localStorage:{getItem:()=>stored,setItem:(_,v)=>{stored=v}},
    fetch:async()=>{requests++;if(fail)throw Error("network error");return {ok:true,json:async()=>({country})}},
    setTimeout,clearTimeout,AbortController,MutationObserver:class {observe(){} disconnect(){}}});
  await window.RangerbookVisitor.countryReady;
  await window.RangerbookVisitor.ready;
  return {requests,locale:window.RangerbookVisitor.locale,link,stored};
}

test("survey banners, links and hooks are removed from all former pages",()=>{
  for(const file of ["index.html","pvp/usage/index.html","ranger/ranger/index.html","assets/js/ranger.js","assets/js/visitor-region.js"]){
    const text = fs.readFileSync(path.join(root,file),"utf8");
    assert.doesNotMatch(text,/data-rb-survey|data-region-survey|region-survey\.css|surveyBanner|forms\.gle|surveyPage/,file);
  }
  assert.equal(fs.existsSync(path.join(root,"assets/css/region-survey.css")),false);
});

test("saved locale avoids survey-only country lookup; unsaved locale still uses regional defaults",async()=>{
  for(const [country,locale] of [["TW","zh-Hant"],["HK","zh-Hant"],["MO","zh-Hant"],["TH","th"],["JP","jp"],["US","en"]]){
    const first = await simulate(country,null);
    assert.equal(first.requests,1);assert.equal(first.locale,locale);assert.equal(first.stored,locale);
    for(const saved of ["zh-Hant","en","th","jp"]){
      const other = await simulate(country,saved);
      assert.equal(other.requests,0);assert.equal(other.locale,saved);
    }
  }
  const failed = await simulate("TW",null,false,true);
  assert.equal(failed.locale,"en");
});

test("sponsor payment routing is still country-based even with saved language",async()=>{
  for(const [country,domain] of [["TW","payment.ecpay.com.tw"],["TH","www.paypal.com"],["JP","www.paypal.com"]]){
    const result = await simulate(country,"zh-Hant",true);
    assert.equal(result.requests,1);assert.equal(result.locale,"zh-Hant");
    assert.equal(new URL(result.link.href).hostname,domain);
    assert.equal(result.link.attrs["aria-disabled"],undefined);
  }
  const failed = await simulate("TW","zh-Hant",true,true);
  assert.equal(new URL(failed.link.href).hostname,"www.paypal.com");
});
