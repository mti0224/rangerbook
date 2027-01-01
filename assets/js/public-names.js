/* Shown by pwa-data.js when the key for game data is late or missing: the names stay readable without it.
   Search engines that cannot fetch the key, and new visitors while the host is down, see them here. */
(() => {
  'use strict';
  const root = new URL('../../', document.currentScript.src), page = location.pathname.slice(root.pathname.length);
  const kind = /^ranger\/(?:ranger|ranking|compare)\//.test(page) ? 'ranger' : /^gear\//.test(page) ? 'gear' :
    /^ability\//.test(page) ? 'ability' : /^labyrinth\/artifact\//.test(page) ? 'artifact' : '';
  const base = {ranger:'ranger/ranger/?detail=',gear:'gear/?detail='}[kind];
  const detail = base && new URLSearchParams(location.search).get('detail');
  let section, before;
  async function show() {
    const i18n = window.RangerbookI18n, main = document.querySelector('main');
    await i18n?.ready;
    if (!kind || !main || section || window.RangerbookPwaData.ready) return;
    const locale = {'zh-Hant':'zh_TW'}[i18n?.locale] || i18n?.locale || 'en';
    const response = await fetch(new URL('res/v2/names/'+kind+'-'+locale+'.json',root));
    const names = await response.json(), rows = detail ? [[detail,names[detail]]] : Object.entries(names);
    if (section || window.RangerbookPwaData.ready || detail && !names[detail]) return;
    before = document.title;
    section = document.createElement('section');section.className = 'rb-pwa-panel rb-public-names';
    const note = document.createElement('p');note.textContent = i18n?.t('pwa.namesOnly','') || '';
    if (detail) {
      const title = document.createElement('h2');title.textContent = names[detail];section.append(title,note);
      document.title = names[detail]+'｜LINE Rangers Database';
      let description = document.querySelector('meta[name=description]');
      if (!description) {description = document.createElement('meta');description.name = 'description';document.head.append(description);}
      description.content = document.title;
    } else {
      const list = document.createElement('ul');
      for (const [code,name] of rows) {
        const item = document.createElement('li'), node = base ? document.createElement('a') : item;
        node.textContent = name;
        if (base) {node.href = new URL(base+encodeURIComponent(code),root).href;item.append(node);}
        list.append(item);
      }
      section.append(note,list);
    }
    main.append(section);
  }
  function hide() {
    if (!section) return;
    section.remove();section = null;
    if (detail) document.title = before; // site.js then sets the title of the loaded page.
  }
  window.addEventListener('rangerbook:key-ready',hide);
  const start = () => show().catch(() => {/* The page already says that its data is unavailable. */});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start); else start();
})();
