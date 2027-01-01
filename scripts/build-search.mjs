// Reuse the production adapters at build time. No HTTP, member data or browser state.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

export async function buildSearch(root, write) {
  const file=name=>readFile(path.join(root,name),'utf8');
  const adapter=await file('assets/js/v2-data.js');
  const ranger=await file('assets/js/ranger.js');
  const location=new URL('https://build.invalid/ranger/search/');
  const fetch=async url=>{
    const name=new URL(url,location).pathname.slice(1);
    if(!/^(res\/v2|assets\/locales)\/[\w./-]+\.json$/.test(name))throw Error('Unexpected search input '+name);
    return new Response(await file(name));
  };
  let canonical;
  for(const locale of ['zh_TW','en','jp','th']) {
    const env=vm.createContext({URL,URLSearchParams,Response,location,console,module:{exports:{}},
      localStorage:{getItem:()=>locale},window:{location,fetch},
      document:{querySelector:()=>null,getElementById:()=>null}});
    vm.runInContext(adapter,env);
    vm.runInContext(ranger,env);
    const api=env.window.RangerbookV2;
    const [rows,abilities]=await Promise.all([api.rangerPageRows(),api.rangerPageAbilities()]);
    if(!canonical) {
      const records=env.module.exports.searchRecords(rows,abilities);
      const words=[],keys=new Map();
      const token=value=>{
        if(!keys.has(value)){keys.set(value,words.length);words.push(value);}
        return keys.get(value);
      };
      for(const row of records)row.fields=row.fields.map(token);
      canonical={schemaVersion:2,words,records,abilityIcons:env.module.exports.abilityIcons(rows)};
      await write('search',canonical);
    }
    if(locale!=='zh_TW') {
      const pairs=[];
      canonical.words.forEach((word,i)=>{
        const label=api.translateText(word);
        if(label!==word)pairs.push([i,label]);
      });
      await write('locales/search-'+locale,{schemaVersion:2,pairs});
    }
  }
}
