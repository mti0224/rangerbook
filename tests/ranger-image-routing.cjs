const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/js/site.js'), 'utf8');
const start = source.indexOf('  const LEGACY_RES_BASE');
const end = source.indexOf('\n(() => {\n  function normalizedPath', start);
const routing = '(() => {\n' + source.slice(start, end);

function fixture(base = 'https://test.invalid/', hasStar = false, frames = null) {
  class Element {
    constructor() {
      const style = this.styles = {};
      this.dataset = {}; this.attributes = {};
      this.style = {setProperty(key, value) { style[key] = value; }, removeProperty(key) { delete style[key]; }};
    }
    append() {}
    querySelector() { return null; }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    getAttribute(key) { return this.attributes[key] || null; }
    querySelectorAll() { return []; }
  }
  class Image extends Element {
    get src() { return new URL(this.getAttribute('src') || '', base).href; }
    set src(value) { this.attributes.src = String(value); }
  }
  const img = new Image();
  img.parentElement = {querySelector: () => hasStar ? {} : null};
  img.attributes.src = 'https://rangers.lerico.net/res/u003u-bella/u003u-bella-thum.png';
  let observer, onerror;
  const document = {currentScript:{src:base+'assets/js/site.js'},documentElement:new Element(),createElementNS:()=>new Element(),
    querySelectorAll:()=>[img],addEventListener:(type, listener)=>{if(type==='error')onerror=listener;}};
  const location = {href:base}, window = {location, console};
  if (frames) Object.assign(window, {CSS:{supports:()=>true}, navigator:{userAgentData:{}}});
  window.fetch = async () => ({ok:true, json:async () => ({units:frames})});
  vm.runInNewContext(routing, {document,location,window,console,Element,HTMLImageElement:Image,URL,
    MutationObserver:class {constructor(fn){observer=fn;} observe(){}}});
  return {img, change:()=>observer([{type:'attributes',target:img,addedNodes:[]}]),
    error:()=>{
      let stopped=false;
      onerror({target:img,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){stopped=true;}});
      return stopped;
    }};
}

const RES = 'https://res.warmycat.com/', original = code => `${RES}${code}/${code}-thum.png`;
const settle = () => new Promise(resolve => setImmediate(resolve));

test('browsers that cannot frame pictures show the pre-rendered portrait', () => {
  for (const root of ['https://test.invalid/', 'https://test.invalid/rangerbook/'])
    assert.equal(fixture(root).img.src, RES + 'u003u-bella/u003u-bella-portrait-star.png');
});

test('a missing pre-rendered portrait preserves IMG and tries primary then legacy original', () => {
  const {img,error,change}=fixture();
  assert.equal(error(),true,'Suppress page handlers that remove failed image tags');
  assert.equal(img.src,original('u003u-bella'));
  change();
  assert.equal(img.src,original('u003u-bella'),'Do not loop back to the missing PNG');
  assert.equal(error(),true);
  assert.equal(img.src,'https://rangers.lerico.net/res/u003u-bella/u003u-bella-thum.png');
  change();
  assert.equal(error(),false,'Existing page failure handler runs only after original sources also fail');
});

test('a reused team image resets failure state when switched to another Ranger', () => {
  const {img,error,change}=fixture();
  error(); error();
  img.src='https://res.warmycat.com/u99-susu/u99-susu-thum.png';
  change();
  assert.equal(img.src,RES + 'u99-susu/u99-susu-portrait-star.png');
  assert.equal(img.dataset.resourceFallbackTried,undefined);
  assert.equal(error(),true);
  assert.equal(img.src,'https://res.warmycat.com/u99-susu/u99-susu-thum.png');
});

test('team thumbnails retain their existing independent star overlay without doubling it', () => {
  const {img}=fixture('https://test.invalid/',true);
  assert.equal(img.src,RES + 'u003u-bella/u003u-bella-portrait.png');
});

const units = {'u003u-bella':{faceCenter:{x:.4,y:.7},sizeRatio:.5,star:'com_level02_star06'}, 'u99-susu':{faceCenter:{x:.5,y:.5},sizeRatio:1,star:'com_level01_star05'}};

test('supporting browsers show the original picture, framed and with its star badge', async () => {
  const {img,change}=fixture(undefined,false,units);
  await settle(); change();
  assert.equal(img.src,original('u003u-bella'));
  assert.equal(img.styles['object-view-box'],`inset(calc(${100-.7*100}% - 118px) calc(60% - 114px) calc(${.7*100}% - 118px) calc(40% - 114px))`);
  assert.match(img.styles.mask,/main_icon\/portrait-frame\.png/);
  assert.equal(img.styles.filter,'url("#rb-portrait-com_level02_star06")');
  img.src=original('u99-susu');
  assert.equal(img.styles.filter,'url("#rb-portrait-com_level01_star05")');
  img.src='https://res.warmycat.com/gear_icon/x.png';
  assert.deepEqual(img.styles,{},'other pictures lose the frame');
  img.src=original('u5-new');
  assert.equal(img.src,RES+'u5-new/u5-new-portrait-star.png','a Ranger without frame data uses its pre-rendered portrait');
});

test('a framed original that cannot load falls back to the pre-rendered portrait, then to the unframed originals', async () => {
  const {img,error,change}=fixture(undefined,false,units);
  await settle(); img.src=original('u99-susu');
  assert.equal(error(),true); change();
  assert.equal(img.src,RES+'u99-susu/u99-susu-portrait-star.png');
  assert.deepEqual(img.styles,{});
  assert.equal(error(),true); change();
  assert.equal(img.src,original('u99-susu'));
  assert.deepEqual(img.styles,{},'the last resort is a plain picture');
  assert.equal(error(),true);
  assert.equal(img.src,'https://rangers.lerico.net/res/u99-susu/u99-susu-thum.png');
});

test('pictures with their own star overlay are framed without the badge', async () => {
  const {img}=fixture(undefined,true,units);
  await settle();
  assert.equal(img.src,original('u003u-bella'));
  assert.equal(img.styles.filter,undefined);
});
