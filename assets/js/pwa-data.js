/* Pin and verify a page's V2 release even on its first, uncontrolled visit, and open sealed game data. */
(() => {
  'use strict';
  const script = document.currentScript, root = new URL('../../', script.src);
  const nativeFetch = window.fetch.bind(window);
  const KEY_URL = 'https://pvp-data.warmycat.com/access/game-key', STORE = 'rangerbook-game-keys';
  let release, keys, keysAt = '', keyRequest, inflater, namesShown;
  const pending=new Map(), api={fetch:(...args)=>versionedFetch(...args),ready:false};
  const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
    .map(x=>x.toString(16).padStart(2,'0')).join('');
  function report(kind) { window.dispatchEvent(new CustomEvent('rangerbook:pwa-status',{detail:{kind}})); }

  // Keys change every month. They stay on the device, so pages keep working offline and while the host is down.
  const month = () => new Date(Date.now()+8*3600000).toISOString().slice(0,7).replace('-','');
  function savedKeys() {
    if(keys) return keys;
    keys = {};
    try {const saved=JSON.parse(localStorage.getItem(STORE));if(saved?.keys) {keys=saved.keys;keysAt=saved.at;}} catch(_) {/* Kept in memory only. */}
    return keys;
  }
  function requestKeys() {
    return keyRequest ||= (async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
      try {
        const response=await nativeFetch(KEY_URL,{credentials:'omit',cache:'no-store',signal:controller.signal});
        if(!response.ok) return;
        // Older keys still open files that an installed release has stored.
        const all={...savedKeys(),...(await response.json()).keys};
        keys=Object.fromEntries(Object.entries(all).sort(([a],[b])=>b.localeCompare(a)).slice(0,8));
        keysAt=month();
        try {localStorage.setItem(STORE,JSON.stringify({at:keysAt,keys}));} catch(_) {/* Kept in memory only. */}
      } catch(_) {/* The caller reports a missing key. */}
      finally {clearTimeout(timer);keyRequest=null;}
    })();
  }
  function showNames() {
    if(namesShown) return;
    namesShown=true;
    const node=document.createElement('script');node.src=new URL('public-names.js',script.src);document.head.append(node);
  }
  async function keyFor(epoch) {
    if(!savedKeys()[epoch]) {
      // Only when there is no plain copy to fall back to.
      const late=(await release).files['res/v2/rangers.json'] ? 0 : setTimeout(showNames,3000);
      await requestKeys();
      clearTimeout(late);
    } else if(keysAt!==month()) requestKeys(); // Next month's key arrives before it is needed.
    return keys[epoch];
  }
  async function unzip(bytes) {
    if(typeof DecompressionStream==='function')
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    inflater ||= new Promise((resolve,reject)=>{
      const node=document.createElement('script');node.src=new URL('inflate.js',script.src);
      node.onload=()=>resolve(window.RangerbookInflate);node.onerror=()=>{inflater=null;reject(new Error('Inflate unavailable'));};
      document.head.append(node);
    });
    return (await inflater)(new Uint8Array(bytes));
  }
  async function open(name,bytes) {
    const data=new Uint8Array(bytes),text=(from,to)=>String.fromCharCode(...data.subarray(from,to));
    if(text(0,4)!=='RBG1') throw new Error('Unknown sealed format');
    const key=await keyFor(text(4,10));
    if(!key) throw Object.assign(new Error('Game data key unavailable'),{keyMissing:true});
    const raw=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const secret=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(10,22),additionalData:new TextEncoder().encode(name)},secret,data.subarray(22));
    const body=await unzip(plain);
    if(!api.ready) {api.ready=true;window.dispatchEvent(new CustomEvent('rangerbook:key-ready'));}
    return new Response(body,{status:200,headers:{'Content-Type':'application/json'}});
  }

  // Content-addressed URLs reuse the HTTP cache across page navigations and
  // unrelated data releases. Every body is still checked against this page's pin.
  async function pinned(name,hash,options) {
    const url=new URL(name,root);url.search='?rb-v='+hash;
    for(const cache of ['force-cache','reload']) {
      const response=await nativeFetch(url.href,{...options,cache});
      if(!response.ok) continue;
      const bytes=await response.clone().arrayBuffer();
      if((await digest(bytes)).startsWith(hash)) return {response,bytes};
    }
    throw new Error('V2 release mismatch or unavailable data');
  }
  async function load(name,metadata,options) {
    const entry=metadata.files[name],mark=metadata.sealed?.[name];
    if(mark) {
      try {return await open(name,(await pinned(name.replace(/^res\/v2\//,'res/sealed/').replace(/\.json$/,'.bin'),mark,options)).bytes);}
      catch(error) {
        window.gtag?.('event','sealed_data_failed',{reason:error.keyMissing?'key':error.name});
        if(!entry) throw error;
      }
    }
    return (await pinned(name,entry.hash,options)).response;
  }
  async function versionedFetch(input, options) {
    const url = new URL(typeof input==='string' || input instanceof URL ? input : input.url, location.href);
    if(String(options?.method || input?.method || 'GET').toUpperCase()!=='GET')return nativeFetch(input,options);
    if (url.origin!==root.origin || !url.pathname.startsWith(root.pathname+'res/v2/')) return nativeFetch(input,options);
    const name=url.pathname.slice(root.pathname.length);
    // Operational metadata is live information, not a versioned game dataset.
    if (/^res\/v2\/(?:resources|manifest|translation-audit)\.json$/.test(name)) return nativeFetch(input,options);
    try {
      // If crypto is unavailable, leave the ordinary website functional; SW is
      // only registered on secure origins, where integrity verification exists.
      if (!window.isSecureContext || !crypto.subtle) return nativeFetch(input,options);
      release ||= nativeFetch(new URL('pwa-data.json',root),{cache:'no-store'}).then(async r=>{
        if (!r.ok) throw new Error('PWA release unavailable');
        const value=await r.json();
        if(value.schemaVersion!==1 || !value.files) throw new Error('Invalid PWA release');
        return value;
      });
      const metadata=await release;
      if (!metadata.files[name] && !metadata.sealed?.[name]) throw new Error('Unversioned V2 file');
      // Ask for the key while the first file downloads instead of after it.
      if (metadata.sealed?.[name] && !Object.keys(savedKeys()).length) requestKeys();
      if(!pending.has(name)) pending.set(name,load(name,metadata,options).catch(error=>{pending.delete(name);throw error;}));
      return (await pending.get(name)).clone();
    } catch(error) {
      if(error.keyMissing) showNames();
      report('data-unavailable'); throw error;
    }
  }
  window.RangerbookPwaData=api;
  window.fetch=versionedFetch;
})();
