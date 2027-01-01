// Opening sealed PvP data: pass, daily key, renewal, and the files that must be left alone.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../assets/js/pvp-data-access.js'),'utf8');
const HOST='https://pvp-data.warmycat.com/',TYPE='application/vnd.rangerbook.sealed';
const keys={'20270101':Buffer.alloc(32,1),'20270102':Buffer.alloc(32,2)};
async function seal(name,value,day,zipped=true) {
  const iv=webcrypto.getRandomValues(new Uint8Array(12)),key=await webcrypto.subtle.importKey('raw',keys[day],'AES-GCM',false,['encrypt']);
  const plain=Buffer.from(JSON.stringify(value)),data=zipped?zlib.gzipSync(plain):plain;
  const body=await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from(name)},key,data);
  return new Response(Buffer.concat([Buffer.from((zipped?'RBS1':'RBS0')+day),iv,Buffer.from(body)]),{headers:{'Content-Type':TYPE}});
}
function page({admin=false,zip=true,answer}) {
  const calls=[],store={},sandbox={console,atob,Blob,Response,Request,TextEncoder,Uint8Array,crypto:webcrypto,DecompressionStream:zip?DecompressionStream:undefined,
    sessionStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}},localStorage:{getItem:()=>admin?'true':null}};
  sandbox.window=sandbox;
  sandbox.fetch=async(input,init={})=>{const url=String(input.url||input);calls.push({url,init});return answer(url,init,calls);};
  vm.runInNewContext(source,sandbox);
  return {fetch:sandbox.fetch,calls};
}
const pass=(days,name='P')=>Response.json({pass:name,expiresIn:900,keys:Object.fromEntries(days.map(day=>[day,keys[day].toString('base64url')]))});
(async()=>{
  // Several files share one pass; the data arrives unchanged.
  let p=page({answer:(url,init)=>url.endsWith('access/pass')?pass(['20270101']):(assert.equal(init.headers['X-RB-Pass'],'P'),seal(url.slice(HOST.length),{url},'20270101'))});
  const names=['usage.json','gear_usage_GOLD_1.json','player_teams_MASTER_3.json','legend_top50.json','history/2026-12.json','settlement/index.json'];
  const values=await Promise.all(names.map(async name=>(await p.fetch(HOST+name)).json()));
  assert.deepEqual(values.map(value=>value.url),names.map(name=>HOST+name));
  assert.equal(p.calls.filter(call=>call.url.endsWith('access/pass')).length,1);

  // A new day's key is fetched once when the page stays open overnight.
  let issued=0;
  p=page({answer:url=>url.endsWith('access/pass')?pass(issued++?['20270101','20270102']:['20270101']):seal('usage.json',{ok:1},'20270102')});
  assert.equal((await (await p.fetch(HOST+'usage.json')).json()).ok,1);
  assert.equal(issued,2);

  // An expired pass is renewed.
  issued=0;
  p=page({answer:(url,init)=>url.endsWith('access/pass')?pass(['20270101'],'P'+issued++):init.headers['X-RB-Pass']==='P0'?new Response('',{status:401}):seal('usage.json',{ok:1},'20270101')});
  assert.equal((await p.fetch(HOST+'usage.json')).status,200);

  // Browsers without DecompressionStream ask for the uncompressed form.
  p=page({zip:false,answer:url=>url.endsWith('access/pass')?pass(['20270101']):(assert.ok(url.endsWith('?z=0')),seal('usage.json',{ok:1},'20270101',false))});
  assert.equal((await (await p.fetch(HOST+'usage.json')).json()).ok,1);

  // No pass service: the request goes out as before.
  p=page({answer:url=>url.endsWith('access/pass')?new Response('',{status:404}):Response.json({plain:1})});
  assert.equal((await (await p.fetch(HOST+'usage.json')).json()).plain,1);

  // Guild War: administrators read the member API, everyone else the public member list.
  const guild=(url)=>url.includes('/guildwar-data/')?Response.json({from:'admin'}):Response.json({from:'public'});
  p=page({admin:true,answer:guild});
  assert.equal((await (await p.fetch(HOST+'guildwar_data_LEGEND.json')).json()).from,'admin');
  assert.equal(p.calls[0].init.credentials,'include');
  p=page({answer:guild});
  assert.equal((await (await p.fetch(HOST+'guildwar_data_LEGEND.json')).json()).from,'public');

  // Anything else is untouched.
  for(const url of [HOST+'leaderboard.json',HOST+'guildwar_ranking.json','https://rangerbook.warmycat.com/res/usage.json']) {
    p=page({answer:()=>Response.json({})});
    await p.fetch(url);
    assert.deepEqual(p.calls.map(call=>call.url),[url]);
    assert.equal(p.calls[0].init.headers,undefined);
  }
  console.log('PVP_DATA_ACCESS_OK');
})().catch(error=>{console.error(error);process.exit(1);});
