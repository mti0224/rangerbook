/* Opens the protected data files of pvp-data.warmycat.com for the pages that read them.
   PvP usage, usage history and player teams arrive sealed with a key that changes every day; a short-lived
   pass brings the key. Guild War teams and usage are read from the member API, for administrators only.
   Every other request is left alone, so pages keep calling fetch with the same addresses. */
(() => {
  'use strict';
  const HOST = 'https://pvp-data.warmycat.com/', ADMIN_BASE = 'https://rangerbook-auth.warmycat.com/guildwar-data/';
  const SEALED = /^(?:(?:gear_)?usage(?:_[A-Z0-9_]+)?|player_teams(?:_[A-Z0-9_]+)?|legend_top50|history\/[\w-]+|settlement\/[\w-]+)\.json$/;
  const GUILD = /^guildwar_(?:data|usage_index)_(?:LEGEND|MASTER)\.json$/;
  const STORE = 'rangerbook-data-pass', SEALED_TYPE = 'application/vnd.rangerbook.sealed';
  const nativeFetch = window.fetch.bind(window);
  const unzips = typeof DecompressionStream === 'function';
  const bytes = text => Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c => c.charCodeAt(0));
  let current = null, pending = null;
  try {current = JSON.parse(sessionStorage.getItem(STORE));} catch {}

  // One request serves every file the page asks for at the same time.
  function renew() {
    pending ||= nativeFetch(HOST+'access/pass',{method:'POST',credentials:'omit'}).then(async response => {
      const value = response.ok ? await response.json() : null;
      current = value?.pass ? {pass:value.pass,keys:value.keys,until:Date.now()+(value.expiresIn-30)*1000} : null;
      try {sessionStorage.setItem(STORE,JSON.stringify(current));} catch {}
      return current;
    }).catch(() => null).finally(() => {pending = null;});
    return pending;
  }
  const access = () => current?.until > Date.now() ? Promise.resolve(current) : renew();

  async function open(name,response,keys) {
    const data = new Uint8Array(await response.arrayBuffer()), text = (from,to) => String.fromCharCode(...data.subarray(from,to));
    const version = text(0,4), key = keys[text(4,12)];
    if (!key) return null;
    const secret = await crypto.subtle.importKey('raw',bytes(key),'AES-GCM',false,['decrypt']);
    const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(12,24),additionalData:new TextEncoder().encode(name)},secret,data.subarray(24));
    const body = version === 'RBS1' ? new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip')) : plain;
    return new Response(body,{status:200,headers:{'Content-Type':'application/json'}});
  }

  async function sealed(name,input,init) {
    const url = HOST+name+(unzips ? '' : '?z=0');
    for (let attempt = 0;attempt < 2;attempt++) {
      const entry = await (attempt ? renew() : access());
      if (!entry) break;
      const response = await nativeFetch(url,{...init,headers:{'X-RB-Pass':entry.pass},...(attempt ? {cache:'reload'} : {})});
      if (response.status === 401) continue;
      if (!(response.headers.get('Content-Type') || '').startsWith(SEALED_TYPE)) return response;
      const opened = await open(name,response,entry.keys);
      if (opened) return opened;
    }
    return nativeFetch(input,init);
  }

  async function guild(name,input,init) {
    if (localStorage.getItem('rangerbook-admin-mode') === 'true') {
      const response = await nativeFetch(ADMIN_BASE+name,{...init,credentials:'include'}).catch(() => null);
      if (response?.ok) return response;
    }
    return nativeFetch(input,init);
  }

  window.fetch = (input,init) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    if (!url.startsWith(HOST)) return nativeFetch(input,init);
    const name = url.slice(HOST.length).split(/[?#]/)[0];
    return SEALED.test(name) ? sealed(name,input,init) : GUILD.test(name) ? guild(name,input,init) : nativeFetch(input,init);
  };
})();
