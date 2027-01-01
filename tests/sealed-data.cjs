/* Sealed game data: a real build without plain copies, opened by the real page script and in a browser. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),zlib=require('node:zlib'),vm=require('node:vm');
const {execFileSync}=require('node:child_process'),{webcrypto}=require('node:crypto');
const root=path.join(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'rb-sealed-'));
const KEY=Buffer.alloc(32,1).toString('base64url'),epoch='202701';
const build=(extra={},step='build-pwa')=>execFileSync(process.execPath,[path.join(temp,'scripts/'+step+'.mjs')],{stdio:'pipe',env:{...process.env,RB_SEAL_KEY:JSON.stringify({epoch,key:KEY}),...extra}}).toString();
const at=(...name)=>path.join(temp,...name),read=(...name)=>fs.readFileSync(at(...name));

// One page visit of pwa-data.js. answer(url) serves the key; store is the device's localStorage.
function visit(site,{answer,store={},unzip=true}) {
  const calls=[],loaded=[],events=[];
  const window={isSecureContext:true,dispatchEvent:event=>events.push(event.type)};
  const script={src:'https://site.test/assets/js/pwa-data.js'};
  const context={window,location:{href:'https://site.test/gear/'},crypto:webcrypto,URL,Response,Blob,TextEncoder,atob,AbortController,setTimeout,clearTimeout,Uint8Array,
    DecompressionStream:unzip?DecompressionStream:undefined,CustomEvent:class{constructor(type){this.type=type;}},
    localStorage:{getItem:key=>store[key] ?? null,setItem:(key,value)=>{store[key]=value;}},
    document:{currentScript:script,createElement:()=>({}),head:{append(node){loaded.push(String(node.src));if(/inflate/.test(node.src)){vm.runInNewContext(fs.readFileSync(path.join(root,'assets/js/inflate.js'),'utf8'),{window,Uint8Array,Uint16Array});node.onload();}}}}};
  window.fetch=async input=>{
    const url=new URL(input);calls.push(url.href);
    if(url.host!=='site.test')return answer(url.href);
    const file=path.join(site,url.pathname);return fs.existsSync(file)?new Response(fs.readFileSync(file)):new Response('',{status:404});
  };
  vm.runInNewContext(fs.readFileSync(path.join(root,'assets/js/pwa-data.js'),'utf8'),context);
  return {get:name=>window.fetch('https://site.test/'+name).then(response=>response.text()),calls,loaded,events,store};
}
const giveKey=()=>Response.json({keys:{[epoch]:KEY}}),noKey=()=>new Response('',{status:503});

async function scripts() {
  const plain=fs.readFileSync(at('res/v2/abilities.json'),'utf8'),gear=fs.readFileSync(at('res/v2/fast/gear.json'),'utf8'),site=at('_site');
  let page=visit(site,{answer:giveKey});
  assert.equal(await page.get('res/v2/abilities.json'),plain);assert.equal(await page.get('res/v2/fast/gear.json'),gear);
  assert.equal(page.calls.filter(url=>url.includes('game-key')).length,1,'One key request serves every file');
  const store=page.store;
  page=visit(site,{answer:()=>{throw new TypeError('Host is down');},store});
  assert.equal(await page.get('res/v2/abilities.json'),plain,'A saved key works while the host is down');
  page=visit(site,{answer:giveKey,unzip:false});
  assert.equal(await page.get('res/v2/fast/gear.json'),gear,'Browsers without DecompressionStream');
  page=visit(site,{answer:noKey});
  await assert.rejects(page.get('res/v2/abilities.json'));
  assert.ok(page.loaded.some(src=>src.endsWith('public-names.js')),'Names are shown without a key');
  assert.ok(Object.keys(JSON.parse(await page.get('res/v2/names/gear-en.json'))).length,'Names need no key');
  const sealed=at('_site/res/sealed/abilities.bin'),bytes=fs.readFileSync(sealed);
  fs.writeFileSync(sealed,Buffer.concat([bytes.subarray(0,-1),Buffer.from([bytes.at(-1)^1])]));
  await assert.rejects(visit(site,{answer:giveKey}).get('res/v2/abilities.json'),'Changed files are refused');
  fs.writeFileSync(sealed,bytes);
  // While plain copies are still published, a missing key changes nothing for visitors.
  page=visit(temp,{answer:noKey});
  assert.equal(await page.get('res/v2/abilities.json'),plain);assert.deepEqual(page.loaded,[]);
}

async function browser() {
  const {chromium}=require('playwright'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
  const server=http.createServer((request,response)=>{
    let name=decodeURIComponent(new URL(request.url,'http://x').pathname);if(name.endsWith('/'))name+='index.html';
    const file=at('_site',name),found=file.startsWith(at('_site')) && fs.existsSync(file) && fs.statSync(file).isFile();
    response.writeHead(found?200:404,{'Content-Type':types[path.extname(file)] || 'application/octet-stream'});response.end(found?fs.readFileSync(file):'');
  }).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/',chrome=await chromium.launch();
  try {
    const ranger=JSON.parse(read('res/v2/rangers.json')).rangers.at(-1).rangerCode,name=JSON.parse(read('res/v2/names/ranger-en.json'))[ranger];
    async function open(hasKey,options={}) {
      const context=await chrome.newContext(options),state={hasKey,keys:0};
      await context.addInitScript(()=>localStorage.setItem('rangerbook-language','en'));
      await context.route(url=>url.origin!==new URL(base).origin,route=>{
        if(!route.request().url().includes('/access/game-key'))return route.abort();
        state.keys++;
        return state.hasKey?route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'application/json',body:JSON.stringify({keys:{[epoch]:KEY}})}):route.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'},body:''});
      });
      return {context,state,page:await context.newPage()};
    }
    await Promise.all([
      (async()=>{ // Every kind of page opens sealed data; then offline from the worker's cache.
        const {context,state,page}=await open(true),errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        for(const [address,selector] of [['ranger/ranger/','.ranger-card'],['gear/','#gearList > *'],['ability/','#abilityList > *'],['mainstage/hard/enemy/','#enemyList .enemy-card']]) {
          await page.goto(base+address);await page.locator(selector).first().waitFor({timeout:20000});
          assert.ok(await page.locator(selector).count()>5,address);assert.equal(await page.locator('.rb-public-names').count(),0);
        }
        await page.goto(base+'ranger/ranger/?detail='+ranger);await page.getByText(name).first().waitFor({timeout:20000});
        assert.equal(state.keys,1,'The saved key serves later pages');
        await page.evaluate(()=>navigator.serviceWorker.ready);
        await page.goto(base+'ability/');await page.locator('#abilityList > *').first().waitFor();await page.waitForTimeout(500);
        await context.setOffline(true);
        await page.goto(base+'ability/');await page.locator('#abilityList > *').first().waitFor({timeout:20000});
        assert.deepEqual(errors,[]);await context.close();
      })(),
      (async()=>{ // No key, no worker: what a search engine or a new visitor sees while the host is down.
        const {context,page}=await open(false,{serviceWorkers:'block'});
        await page.goto(base+'ranger/ranger/?detail='+ranger);await page.locator('.rb-public-names h2').waitFor({timeout:20000});
        assert.equal(await page.locator('.rb-public-names h2').innerText(),name);assert.ok((await page.title()).startsWith(name));
        assert.ok((await page.locator('meta[name=description]').getAttribute('content')).includes(name));
        await page.goto(base+'gear/');await page.locator('.rb-public-names a').first().waitFor({timeout:20000});
        assert.equal(await page.locator('.rb-public-names a').count(),Object.keys(JSON.parse(read('res/v2/names/gear-en.json'))).length);
        await context.close();
      })()
    ]);
  } finally {await chrome.close();server.close();}
}

(async()=>{
  try {
    for(const entry of fs.readdirSync(root)) if(!['.git','_site','node_modules','artifacts'].includes(entry)) fs.cpSync(path.join(root,entry),at(entry),{recursive:true});
    build({RB_PLAIN:'off'});build({RB_PLAIN:'off'},'package-pages');
    const first=read('pwa-data.json').toString();
    build({RB_PLAIN:'off'});assert.equal(read('pwa-data.json').toString(),first,'Unchanged data keeps the same sealed bytes');
    // No readable game data leaves the build.
    const files=fs.readdirSync(at('_site/res'),{recursive:true,withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>path.relative(at('_site/res'),path.join(entry.parentPath,entry.name)).split(path.sep).join('/'));
    assert.deepEqual(files.filter(file=>!/^sealed\/.+\.bin$/.test(file) && !/^v2\/names\//.test(file)).sort(),['data-version.json','ranger_stats_config.json','v2/locales/ui.json','更新日誌.json'].sort());
    for(const file of files.filter(file=>file.endsWith('.bin'))) {const bytes=read('_site/res',file);assert.equal(bytes.toString('latin1',0,10),'RBG1'+epoch);assert.throws(()=>zlib.gunzipSync(bytes.subarray(22)));}
    assert.throws(()=>build({RB_PLAIN:'off',RB_SEAL_KEY:''}),'Plain copies are never dropped without sealed ones');
    build();
    // The plain build now stands in temp, the sealed-only site in temp/_site.
    await scripts();
    if(!process.argv.includes('--no-browser')) await browser();
    console.log('SEALED_DATA_OK');
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exit(1);});
