/* Exact release allowlists: no runtime URL discovery, opaque or private caching. */
'use strict';
const RELEASE = /* PWA_RELEASE */;
const BASE = new URL('./', self.registration.scope);
const PREFIX = 'rangerbook-pwa-'+BASE.pathname.replace(/[^a-z0-9]/gi,'_')+'-';
const CORE = PREFIX+'app-'+RELEASE.appVersion+'-'+RELEASE.dataVersion;
const DATA = PREFIX+'data-'+RELEASE.dataVersion;
const LIVE = PREFIX+'live', LIVE_KEY = new URL('live-pages',BASE).href;
const CORE_LIMIT = 8*1024*1024, DATA_LIMIT = 32*1024*1024;
const BOOT = ['offline.html','404.html','assets/css/style.css','assets/css/game-tech.css','assets/css/pwa.css',
  'assets/js/visitor-region.js','assets/js/i18n.js','assets/js/pwa.js','assets/js/pwa-head.js','assets/js/pwa-data.js',
  'assets/locales/ui.json','assets/locales/game-custom.json','assets/locales/pwa.json','assets/locales/sitewide-overrides.json',
  'manifest.webmanifest','assets/pwa/icon-192.png','assets/pwa/icon-512.png',
  'assets/pwa/apple-touch-icon.png','pwa-data.json'];
const absolute = name => new URL(name,BASE).href;
const sha = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
  .map(x=>x.toString(16).padStart(2,'0')).join('');
let writes = Promise.resolve();
async function notify(kind) {
  const clients=await self.clients.matchAll({type:'window'});
  for(const client of clients) client.postMessage({type:'RB_PWA_STATUS',kind});
}
async function verified(response, entry, allow404=false) {
  return response && (response.ok || (allow404 && response.status===404)) && response.type!=='opaque' &&
    !response.redirected && await sha(await response.clone().arrayBuffer())===entry.hash;
}
// Pages whose HTML came from a newer deployment than this worker. They must use
// the network for every asset: an old cached script under new HTML would break.
// Persisted because the browser may stop this worker while the page stays open.
let livePages;
const loadLive = () => livePages ||= (async()=>{
  try {return new Set(await (await (await caches.open(LIVE)).match(LIVE_KEY))?.json() || []);} catch(_) {return new Set();}
})();
async function markLive(event) {
  const id=event.resultingClientId;if(!id) return;
  const pages=await loadLive();pages.add(id);
  while(pages.size>50) pages.delete(pages.values().next().value);
  event.waitUntil((async()=>{
    try {await (await caches.open(LIVE)).put(LIVE_KEY,new Response(JSON.stringify([...pages])));} catch(_) {/* Memory copy still works. */}
  })());
}
const offlinePage = async()=>(await caches.open(CORE)).match(absolute('offline.html'));
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function retrying(load,delays) {
  // A phone switching cells or waking up drops a request and succeeds a moment
  // later. A timeout is not repeated: the caller has already waited long enough.
  for(const delay of [...delays,null]) {
    try {return await load();} catch(error) {
      if(delay===null || error?.name==='AbortError' || self.navigator?.onLine===false) throw error;
      await wait(delay);
    }
  }
}
const NAVIGATION_RETRIES=[500,1500];
async function networkNavigation(event,request,name) {
  const response=await retrying(()=>fetch(request,{cache:'no-store'}),request.method==='GET'?NAVIGATION_RETRIES:[]);
  const entry=RELEASE.core[name];
  if(entry && response.ok && !response.redirected && !await verified(response,entry)) {
    await markLive(event);event.waitUntil(notify('update-required'));
  }
  return response;
}
function put(cacheName,name,response) {
  // Serialize eviction/writes: bursts of concurrent JSON requests cannot race
  // past the byte budget. Cache failure must never turn a successful read into failure.
  writes = writes.catch(()=>{}).then(async()=>{
    const cache=await caches.open(cacheName), keys=await cache.keys();
    const entries=cacheName===DATA?RELEASE.data:RELEASE.core;
    const budget=cacheName===DATA?DATA_LIMIT:CORE_LIMIT;
    const size=entries[name]?.size || 0;
    if(size>budget) return;
    let total=0;
    for(const key of keys) total+=entries[new URL(key.url).pathname.slice(BASE.pathname.length)]?.size || 0;
    const exists=keys.find(k=>k.url===absolute(name));
    if(exists) { await cache.delete(exists);total-=size; }
    for(const key of keys) {
      if(total+size<=budget) break;
      const old=new URL(key.url).pathname.slice(BASE.pathname.length);
      if(cacheName===CORE && BOOT.includes(old)) continue;
      await cache.delete(key);total-=entries[old]?.size || 0;
    }
    try { await cache.put(absolute(name),response); }
    catch(error) {
      // Storage quota is optional; preserve the tiny offline shell.
      if(cacheName===DATA) await caches.delete(DATA);
    }
  });
  return writes;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  // A failed new install leaves the active worker and its caches untouched.
  try {
    for(const name of BOOT) {
      const response=await fetch(absolute(name),{cache:'no-store',credentials:'omit'});
      if(!await verified(response,RELEASE.core[name])) throw new Error('Incomplete PWA shell: '+name);
      await put(CORE,name,response);
    }
    const cache=await caches.open(CORE);
    for(const name of BOOT) if(!await cache.match(absolute(name))) throw new Error('PWA shell storage failed');
  } catch(error) {
    await caches.delete(CORE);
    throw error;
  }
  // No skipWaiting: an update waits for consent or all old windows to close.
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(PREFIX) && key!==CORE && key!==DATA) await caches.delete(key);
  // Do not claim an uncontrolled/older document midway through its initial load.
})()));
self.addEventListener('message',event=>{
  if(event.data?.type!=='RB_ACTIVATE_UPDATE') return;
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const scoped=clients.filter(c=>c.frameType!=='nested' && c.url.startsWith(BASE.href));
    // Preserve running analyses in every other tab/window.
    if(scoped.some(c=>c.id!==event.source?.id)) {event.ports[0]?.postMessage({ok:false});return;}
    event.ports[0]?.postMessage({ok:true});
    await self.skipWaiting();
  })());
});
function privateRequest(request,url) {
  return request.method!=='GET' || url.origin!==BASE.origin || !url.pathname.startsWith(BASE.pathname) ||
    request.headers.has('Authorization') || /(?:token|session|auth|code|password)/i.test([...url.searchParams.keys()].join(' ')) ||
    /^(?:login|register|two-factor|forgot-password|admin|account|account-action|personal-teams|team-simulator|personal-pvp-history|tier-list|inbox|profile|auth|api|sponsor|payment)(?:\/|$)/i.test(url.pathname.slice(BASE.pathname.length));
}
const detailRoute = name => /^gear\/[^/]+\/?$/.test(name) ||
  /^endless\/stage\/end\d+\/?$/i.test(name) || /^mainstage\/(hard|extreme)\/stage\/(hs|es)\d+\/?$/i.test(name);
async function resource(name,request,isData,event) {
  const table=isData?RELEASE.data:RELEASE.core, cacheName=isData?DATA:CORE;
  // A release hash identifies immutable bytes. Never wait ten seconds for the
  // network when this exact verified release is already stored locally.
  const cache=await caches.open(cacheName), cached=await cache.match(absolute(name));
  if(cached && await verified(cached,table[name])) return cached;
  if(cached) await cache.delete(absolute(name));
  const navigating=request.mode==='navigate';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),navigating?20000:30000);
  try {
    const versioned=new URL(absolute(name));versioned.search='?rb-v='+table[name].hash;
    let response;
    // force-cache also repeats a stored copy of the wrong release, so a mismatch
    // is checked once more against the server before it is believed.
    for(const mode of ['force-cache','reload']) {
      response=await retrying(async()=>{
        const result=await fetch(new Request(versioned,{cache:mode,credentials:'omit',signal:controller.signal}));
        if(result.status>=500) throw new Error('Server unavailable');
        return result;
      },navigating?NAVIGATION_RETRIES:[500]);
      if(await verified(response,table[name])) {
        event.waitUntil(put(cacheName,name,response.clone()));return response;
      }
    }
    event.waitUntil(notify('update-required'));
    // The site is reachable but was redeployed. That is not being offline: show
    // the current page or asset. Game data stays pinned to one release.
    if(!isData && !response.redirected && (response.ok || (navigating && response.status===404))) {
      if(navigating) await markLive(event);
      return response;
    }
  } catch(_) {} finally {clearTimeout(timer);}
  if(navigating) return offlinePage();
  event.waitUntil(notify(isData?'data-unavailable':'update-required'));
  return new Response(JSON.stringify({error:'RANGERBOOK_OFFLINE_OR_RELEASE_MISMATCH'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
}
async function asset(name,request,isData,event) {
  if(request.mode!=='navigate' && (await loadLive()).has(event.clientId))
    return fetch(request,!isData && !new URL(request.url).search?{cache:'no-cache'}:undefined);
  return resource(name,request,isData,event);
}
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(privateRequest(request,url)) {
    // Preserve original credentials/body/fallback semantics; bypass HTTP cache too.
    const publicAsset=url.origin!==BASE.origin && ['image','font','script','style','video','audio'].includes(request.destination);
    if(request.mode==='navigate' && url.origin===BASE.origin) {
      const page=url.pathname.slice(BASE.pathname.length);
      event.respondWith(networkNavigation(event,request,!page || page.endsWith('/')?page+'index.html':page).catch(offlinePage));return;
    }
    event.respondWith(fetch(request,publicAsset?undefined:{cache:'no-store'}).catch(async error=>{
      if(request.destination==='') event.waitUntil(notify('network-required'));
      throw error;
    }));return;
  }
  let name=url.pathname.slice(BASE.pathname.length);
  if(request.mode==='navigate') {
    const ranger=name.match(/^ranger\/ranger\/([^/]+)\/?$/);
    if(ranger && !RELEASE.core[name]) {event.respondWith(Promise.resolve(Response.redirect(absolute('ranger/ranger/')+'?detail='+encodeURIComponent(decodeURIComponent(ranger[1])),302)));return;}
    if(detailRoute(name) && !RELEASE.core[name]) name='404.html';
    if(name.endsWith('/') || !name) name+='index.html';
    else if(RELEASE.core[name+'/index.html']) {
      // Preserve the server's trailing-slash redirect and relative asset resolution.
      event.respondWith(Promise.resolve(Response.redirect(absolute(name+'/')+url.search,302)));return;
    }
    // ranger.js supports these pretty URLs; return the real shell with a
    // redirect so relative imports keep their original base, online and offline.
    if(!RELEASE.core[name]) {
      // Unknown routes keep the actual Pages 404 behavior. Offline gets a
      // reconnect page, never an unrelated home page or cached private screen.
      event.respondWith(networkNavigation(event,request,name).catch(offlinePage));return;
    }
  }
  if(RELEASE.data[name]) {event.respondWith(asset(name,request,true,event));return;}
  if(RELEASE.core[name] && name!=='assets/pwa/service-worker.js') {event.respondWith(asset(name,request,false,event));return;}
  // Non-allowlisted resources (including all animation/images on other hosts)
  // are never added to Cache Storage.
});

