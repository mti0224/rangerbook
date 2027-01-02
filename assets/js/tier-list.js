/* Tier list maker, for admins. Every change is saved to the account, so it can be continued on any device. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), page = $('tierList');
  if (!page) return;
  const V2 = window.RangerbookV2, auth = window.RangerbookAuth;
  const assets = new URL('../',document.currentScript.src).href;
  const API = '/admin/tier-list', SAVE_DELAY = 1500, RETRY_DELAY = 15000, MAX_BYTES = 16000, BATCH = 120, MAX_TIERS = 30, DEFAULT_COLUMNS = 11;
  const TIERS = [['S++','#ff7f7f'],['S+','#ffbf7f'],['S','#ffdf7f'],['S-','#ffff7f'],['A+','#bfff7f'],['A','#7fff7f'],
    ['A-','#7fffff'],['B+','#7fbfff'],['B','#7f7fff'],['B-','#ff7fff'],['C','#bf7fbf']];
  const ELEMENTS = {FIRE:'fire',WATER:'water',TREE:'wood',LIGHT:'light',DARK:'dark'}, ELEMENT_ORDER = ['LIGHT','DARK','FIRE','WATER','TREE'], ROLES = ['STR','AGI','INT'];
  const RES = 'https://res.warmycat.com/', RES_BACKUP = 'https://raw.githubusercontent.com/mti0224/rangerbook_res/main/';
  const portraitPath = code => `${encodeURIComponent(code)}/${encodeURIComponent(code)}-portrait.png`;
  const abilityPath = icon => 'ability_icon/'+encodeURIComponent(icon);
  const elementIcon = type => `${assets}element/${ELEMENTS[type]}.png`, nftIcon = assets+'tier-list/nft.svg';
  // Frames come from LRpvprank: one background for each kind of star, and the same rim for all.
  const frameKind = ranger => ranger.starGrade === 8 && ranger.evolution === 'HYPER' ? 'hyper' : ranger.evolution === 'ULTRA' ? 'ultra' : '9star';
  const frameImage = ranger => `${assets}tier-list/frame-bottom-${frameKind(ranger)}.png`, rimImage = assets+'tier-list/frame-top.png';
  const starImage = ({starGrade,evolution}) => `${assets}star_layer/com_level${starGrade === 8 && evolution === 'HYPER' ? '04' : starGrade >= 4 && starGrade <= 8 && evolution === 'ULTRA' ? '02' : '01'}_star${String(starGrade).padStart(2,'0')}.png`;

  const escape = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ui = key => window.RangerbookI18n?.t(key,key) || key;
  const t = key => ui('tierList.'+key), f = (key,...args) => window.RangerbookI18n.format('tierList.'+key,args);
  const game = ref => V2.render(ref,V2.locale).replace(/\s*\n\s*/g,' ').trim();
  const isColor = value => /^#[0-9a-f]{6}$/i.test(value);
  const textOn = color => {const [r,g,b] = [1,3,5].map(i => parseInt(color.slice(i,i+2),16));return r*.299+g*.587+b*.114 > 140 ? '#1a1a17' : '#ffffff';};

  let rangers = [], byCode = new Map(), state, target = 0, shown = BATCH, closeWork = null;
  const nodes = new WeakMap(); // Item to its tile, so that a change does not load every picture again.

  function setStatus(text = '',error = false) {
    $('tlStatus').textContent = text;
    $('tlStatus').classList.toggle('error',error);
  }
  function setSaved(key,error = false) {
    $('tlSaved').textContent = key && t(key);
    $('tlSaved').classList.toggle('error',error);
  }

  /* ---------- saved list ---------- */
  const fresh = () => ({columns:DEFAULT_COLUMNS,tiers:TIERS.map(([name,color]) => ({name,color,items:[]}))});
  // A Ranger is stored as "code:badges:ability", which keeps a full list within the server's request limit.
  const pack = item => [item.code,(item.element ? 'e' : '')+(item.nft ? 'n' : ''),item.ability.replace(/\.png$/,'')].join(':').replace(/:+$/,'');
  const unpack = text => {const [code,badges = '',ability = ''] = String(text).split(':');return {code,element:badges.includes('e'),nft:badges.includes('n'),ability:ability && ability+'.png'};};
  // Rangers this release does not know stay out of the page, and the page must always be able to show the rest.
  function clean(value) {
    const result = fresh();
    if (!Array.isArray(value?.tiers) || !value.tiers.length) return result;
    if (Number.isInteger(value.columns) && value.columns >= 6 && value.columns <= 16) result.columns = value.columns;
    result.tiers = value.tiers.slice(0,MAX_TIERS).map(tier => ({
      name:String(tier?.name || '').slice(0,20),color:isColor(tier?.color) ? tier.color : '#bfbfbf',
      items:(Array.isArray(tier?.items) ? tier.items : []).map(unpack).filter(item => byCode.has(item.code)).map(item => ({
        ...item,element:item.element && byCode.get(item.code).elementType in ELEMENTS,ability:/^[\w-]+\.png$/.test(item.ability) ? item.ability : ''}))
    }));
    return result;
  }
  let revision = 0, edits = 0, savedEdits = 0, saveTimer, saving = null, stopped = false;
  const unsaved = () => edits !== savedEdits;
  function save() {
    edits++;
    if (stopped) return;
    setSaved('saving');
    clearTimeout(saveTimer);saveTimer = setTimeout(send,SAVE_DELAY);
  }
  // One request at a time: each one carries the revision that the one before it created.
  function send(leaving = false) {
    clearTimeout(saveTimer);
    if (saving || stopped || !unsaved()) return saving;
    const sent = edits, body = JSON.stringify({revision,columns:state.columns,tiers:state.tiers.map(tier => ({...tier,items:tier.items.map(pack)}))});
    if (new Blob([body]).size > MAX_BYTES) {setSaved('tooLarge',true);return null;}
    saving = auth.api(API,{method:'POST',body,keepalive:leaving === true}).then(answer => {
      revision = answer.revision;savedEdits = sent;
      if (!unsaved()) setSaved('saved');
    },error => {
      // Another tab or device saved since this page was opened; never overwrite that.
      if (error.status === 409) {stopped = true;return setSaved('conflict',true);}
      setSaved('saveFailed',true);
      saveTimer = setTimeout(send,RETRY_DELAY);
      return 'failed';
    }).then(result => {saving = null;if (!result && !stopped && unsaved()) {clearTimeout(saveTimer);saveTimer = setTimeout(send,SAVE_DELAY);}});
    return saving;
  }
  // Coming back to the page shows what another device saved in the meantime.
  async function refresh() {
    if (stopped || saving || unsaved() || $('tlDialog').open) return;
    try {
      const answer = await auth.api(API);
      if (answer.revision === revision || saving || unsaved() || $('tlDialog').open) return;
      revision = answer.revision;state = clean(answer.list);
      showColumns();renderBoard();renderTargets();markPool();
    } catch (_) {/* The next save reports the problem. */}
  }
  function showColumns() {$('tlColumns').value = state.columns;window.RangerbookFilterSelect?.face($('tlColumns')).sync();}

  /* ---------- tiles ---------- */
  function unitHtml(ranger,item) {
    return `<span class="tl-unit" style="--tl-frame:url('${frameImage(ranger)}');--tl-rim:url('${rimImage}');--tl-star:url('${starImage(ranger)}')"><img class="tl-face" src="${RES+portraitPath(ranger.rangerCode)}" alt="" loading="lazy" decoding="async" draggable="false"><span class="tl-rim"></span>${
      item?.nft ? `<img class="tl-badge tl-nft" src="${nftIcon}" alt="NFT" draggable="false">` : ''}${
      item?.element ? `<img class="tl-badge tl-element" src="${elementIcon(ranger.elementType)}" alt="${escape(ui('tag.'+ELEMENTS[ranger.elementType]))}" draggable="false">` : ''}${
      item?.ability ? `<img class="tl-badge tl-ability" src="${RES+abilityPath(item.ability)}" alt="" draggable="false">` : ''}</span>`;
  }
  function itemNode(item) {
    if (!nodes.has(item)) {
      const button = document.createElement('button'), ranger = byCode.get(item.code);
      button.type = 'button';button.className = 'tl-tile';button.title = ranger.name;
      button.setAttribute('aria-label',ranger.name);
      button.innerHTML = unitHtml(ranger,item);
      nodes.set(item,button);
    }
    return nodes.get(item);
  }
  function renderBoard() {
    const board = $('tlBoard');
    board.style.setProperty('--tl-columns',state.columns);
    board.replaceChildren(...state.tiers.map((tier,i) => {
      const row = document.createElement('div'), label = document.createElement('button'), list = document.createElement('div');
      row.className = 'tl-row';row.dataset.tier = i;
      label.type = 'button';label.className = 'tl-label';label.textContent = tier.name;
      label.style.cssText = `--tl-color:${tier.color};--tl-text:${textOn(tier.color)}`;
      label.setAttribute('aria-label',f('editTier',tier.name || i+1));
      list.className = 'tl-items';list.append(...tier.items.map(itemNode));
      row.append(label,list);
      return row;
    }));
    $('tlAddTier').disabled = state.tiers.length >= MAX_TIERS;
    syncElements();
  }
  /* ---------- whole list ---------- */
  const hasElement = item => byCode.get(item.code).elementType in ELEMENTS;
  const elementItems = () => state.tiers.flatMap(tier => tier.items).filter(hasElement);
  // The checkbox follows the Rangers; an empty list keeps the choice for the ones added next.
  function syncElements() {
    const items = elementItems(), count = items.filter(item => item.element).length, box = $('tlElements');
    if (items.length) box.checked = count === items.length;
    box.indeterminate = count > 0 && count < items.length;
  }
  function showElements(value) {
    for (const item of elementItems()) if (item.element !== value) {item.element = value;nodes.delete(item);}
    changed();
  }
  // Within each tier: a chosen awakened ability first, then the Ranger's element, then the newest code.
  function sortTiers() {
    const rank = item => {const at = ELEMENT_ORDER.indexOf(byCode.get(item.code).elementType);return at < 0 ? ELEMENT_ORDER.length : at;};
    for (const tier of state.tiers) tier.items.sort((a,b) => !a.ability-!b.ability || rank(a)-rank(b) || byCode.get(b.code).number-byCode.get(a.code).number);
    changed();setStatus(t('sorted'));
  }
  function renderTargets() {
    target = Math.min(target,state.tiers.length-1);
    $('tlTargets').innerHTML = `<span>${escape(t('addTo'))}</span>`+state.tiers.map((tier,i) =>
      `<label style="--tl-color:${tier.color};--tl-text:${textOn(tier.color)}"><input type="radio" name="tlTarget" value="${i}"${i === target ? ' checked' : ''}><span>${escape(tier.name || i+1)}</span></label>`).join('');
  }
  function renderPool() {
    const placed = new Map();
    for (const tier of state.tiers) for (const item of tier.items) placed.set(item.code,(placed.get(item.code) || 0)+1);
    const words = $('tlSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const star = $('tlStar').value, element = $('tlElement').value, role = $('tlRole').value, hide = $('tlHidePlaced').checked;
    const found = rangers.filter(ranger => (star === 'all' || ranger.group === star) && (!element || ranger.elementType === element) &&
      (!role || ranger.roleType === role) && !(hide && placed.has(ranger.rangerCode)) && words.every(word => ranger.search.includes(word)));
    $('tlPool').innerHTML = found.slice(0,shown).map(ranger => {
      const count = placed.get(ranger.rangerCode);
      return `<button type="button" class="tl-tile${count ? ' is-placed' : ''}" data-code="${escape(ranger.rangerCode)}" title="${escape(ranger.name)}" aria-label="${escape(ranger.name)}">${unitHtml(ranger)}${count ? `<span class="tl-count">${count > 1 ? '×'+count : '✓'}</span>` : ''}</button>`;
    }).join('');
    $('tlPoolEmpty').hidden = Boolean(found.length);
    $('tlMore').hidden = found.length <= shown;
  }
  // Placing a Ranger only changes its own tile, so the pool keeps its pictures and scroll position.
  function markPool() {
    if ($('tlHidePlaced').checked) return renderPool();
    const placed = new Map();
    for (const tier of state.tiers) for (const item of tier.items) placed.set(item.code,(placed.get(item.code) || 0)+1);
    for (const tile of $('tlPool').children) {
      const count = placed.get(tile.dataset.code) || 0;
      tile.classList.toggle('is-placed',count > 0);
      tile.querySelector('.tl-count')?.remove();
      if (count) tile.insertAdjacentHTML('beforeend',`<span class="tl-count">${count > 1 ? '×'+count : '✓'}</span>`);
    }
  }
  function changed() {save();renderBoard();renderTargets();markPool();}
  const newItem = code => ({code,element:$('tlElements').checked && byCode.get(code).elementType in ELEMENTS,nft:byCode.get(code).nft,ability:''});
  function find(tile) {
    for (const [tier,{items}] of state.tiers.entries()) {const index = items.findIndex(item => nodes.get(item) === tile);if (index >= 0) return {tier,index,item:items[index]};}
    return null;
  }

  /* ---------- dialogs ---------- */
  function openDialog(title,html,onClose = null) {
    closeWork = onClose;
    $('tlDialogTitle').textContent = title;
    $('tlDialogBody').innerHTML = html;
    window.RangerbookDialog.show($('tlDialog'));
  }
  // The first press asks, the second one within four seconds does it.
  function confirmPress(button,label,action) {
    let timer;
    const reset = () => {clearTimeout(timer);delete button.dataset.armed;button.textContent = t(label);};
    reset();
    button.addEventListener('click',() => {
      if (button.dataset.armed) {reset();return action();}
      button.dataset.armed = '1';button.textContent = t('confirm');timer = setTimeout(reset,4000);
    });
  }
  function editTier(index) {
    const tier = state.tiers[index];
    openDialog(f('editTier',tier.name || index+1),`<div class="tl-form">
      <label class="tl-field"><span>${escape(t('tierName'))}</span><input type="text" maxlength="20" data-name value="${escape(tier.name)}" autocomplete="off"></label>
      <label class="tl-field"><span>${escape(t('tierColor'))}</span><input type="color" data-color value="${tier.color}"></label></div>
      <div class="tl-actions"><button type="button" class="ts-button" data-move="-1">${escape(t('moveUp'))}</button><button type="button" class="ts-button" data-move="1">${escape(t('moveDown'))}</button><button type="button" class="ts-button" data-delete></button></div>`);
    const body = $('tlDialogBody'), moves = [...body.querySelectorAll('[data-move]')];
    const limits = () => {const at = state.tiers.indexOf(tier);moves[0].disabled = at === 0;moves[1].disabled = at === state.tiers.length-1;};
    limits();
    body.querySelector('[data-name]').addEventListener('input',event => {tier.name = event.target.value;changed();});
    body.querySelector('[data-color]').addEventListener('input',event => {if (isColor(event.target.value)) {tier.color = event.target.value;changed();}});
    for (const button of moves) button.addEventListener('click',() => {
      const at = state.tiers.indexOf(tier), chosen = state.tiers[target];
      state.tiers.splice(at,1);state.tiers.splice(at+Number(button.dataset.move),0,tier);
      target = state.tiers.indexOf(chosen);
      limits();changed();
    });
    const remove = body.querySelector('[data-delete]');
    confirmPress(remove,'deleteTier',() => {
      const chosen = state.tiers[target];
      state.tiers.splice(state.tiers.indexOf(tier),1);
      target = Math.max(0,state.tiers.indexOf(chosen));
      $('tlDialog').close();changed();
    });
    remove.disabled = state.tiers.length === 1;
  }
  async function editItem(place) {
    const {item} = place, ranger = byCode.get(item.code);
    const check = (key,icon,label) => `<label class="tl-choice"><input type="checkbox" data-badge="${key}"${item[key] ? ' checked' : ''}><img src="${icon}" alt=""><span>${escape(label)}</span></label>`;
    const ability = (icon,name) => `<label class="tl-choice"><input type="radio" name="tlAbility" value="${escape(icon)}"${item.ability === icon ? ' checked' : ''}>${icon ? `<img src="${RES+abilityPath(icon)}" alt="">` : ''}<span>${escape(name)}</span></label>`;
    openDialog(ranger.name,`<div class="tl-item-head"><span class="tl-preview"></span><div class="tl-form">
      <label class="tl-field"><span>${escape(t('tier'))}</span><select data-tier>${state.tiers.map((tier,i) => `<option value="${i}"${i === place.tier ? ' selected' : ''}>${escape(tier.name || i+1)}</option>`).join('')}</select></label>
      <div class="tl-actions"><button type="button" class="ts-button" data-shift="-1">${escape(t('moveLeft'))}</button><button type="button" class="ts-button" data-shift="1">${escape(t('moveRight'))}</button></div></div></div>
      <fieldset class="tl-choices"><legend>${escape(t('badges'))}</legend>${ranger.elementType in ELEMENTS ? check('element',elementIcon(ranger.elementType),ui('tag.'+ELEMENTS[ranger.elementType])) : ''}${check('nft',nftIcon,t('nft'))}</fieldset>
      <fieldset class="tl-choices" data-abilities hidden><legend>${escape(ui('copy.awakened.abilities'))}</legend></fieldset>
      <div class="tl-actions"><button type="button" class="ts-button" data-copy>${escape(t('duplicate'))}</button><button type="button" class="ts-button" data-remove>${escape(t('remove'))}</button></div>`);
    const body = $('tlDialogBody'), preview = body.querySelector('.tl-preview'), shifts = [...body.querySelectorAll('[data-shift]')];
    const where = () => {const tier = state.tiers.findIndex(row => row.items.includes(item));return {tier,index:state.tiers[tier].items.indexOf(item)};};
    const refresh = () => {
      const {tier,index} = where();
      preview.innerHTML = unitHtml(ranger,item);
      shifts[0].disabled = index === 0;shifts[1].disabled = index === state.tiers[tier].items.length-1;
    };
    refresh();
    const update = () => {nodes.delete(item);changed();refresh();};
    body.onchange = event => {
      const input = event.target;
      if (input.dataset.badge) {item[input.dataset.badge] = input.checked;update();}
      else if (input.name === 'tlAbility') {item.ability = input.value;update();}
      else if (input.matches('[data-tier]')) {
        const {tier,index} = where();
        state.tiers[tier].items.splice(index,1);state.tiers[input.value].items.push(item);
        changed();refresh();
      }
    };
    for (const button of shifts) button.addEventListener('click',() => {
      const {tier,index} = where(), {items} = state.tiers[tier];
      items.splice(index,1);items.splice(index+Number(button.dataset.shift),0,item);
      changed();refresh();
    });
    body.querySelector('[data-copy]').addEventListener('click',() => {
      const {tier,index} = where();
      state.tiers[tier].items.splice(index+1,0,{...item});
      $('tlDialog').close();changed();
    });
    body.querySelector('[data-remove]').addEventListener('click',() => {
      const {tier,index} = where();
      state.tiers[tier].items.splice(index,1);
      $('tlDialog').close();changed();
    });
    if (ranger.starGrade !== 9) return;
    const box = body.querySelector('[data-abilities]');
    try {
      const {abilities} = await V2.singleRanger(item.code), {rangers:[full]} = await V2.data('fast/ranger/'+encodeURIComponent(item.code));
      if (!box.isConnected || !full.awakeningAbilities?.length) return;
      // The same icon can stand for two abilities; only the picture matters here.
      const rows = new Map();
      for (const row of full.awakeningAbilities) if (row.icon && !rows.has(row.icon)) rows.set(row.icon,game(abilities[row.abilityCode]?.__v2?.nameKey || 'ABILITY:'+row.abilityCode+'_nm'));
      box.insertAdjacentHTML('beforeend',ability('',t('none'))+[...rows].map(([icon,name]) => ability(icon,name)).join(''));
      box.hidden = false;
    } catch (error) {
      console.error('Awakened abilities unavailable',error);
      if (box.isConnected) {box.insertAdjacentHTML('beforeend',`<p class="tl-status error">${escape(ui('simulator.loadFailed'))}</p>`);box.hidden = false;}
    }
  }

  /* ---------- drag and drop: mouse at once, touch after a long press ---------- */
  function bindDrag() {
    let drag = null, skipClick = false;
    const over = (x,y) => {
      const at = document.elementFromPoint(x,y), row = at?.closest('.tl-row');
      if (!row) return at?.closest('.tl-pool-panel') ? {pool:true} : null;
      const tiles = [...row.querySelectorAll('.tl-tile')].filter(tile => tile !== drag.tile);
      const index = tiles.findIndex(tile => {const box = tile.getBoundingClientRect();return y < box.top || y <= box.bottom && x < box.left+box.width/2;});
      return {row,tier:Number(row.dataset.tier),index:index < 0 ? tiles.length : index,before:tiles[index],last:tiles.at(-1)};
    };
    const clearMark = () => document.querySelectorAll('.tl-over,.tl-before,.tl-after').forEach(node => node.classList.remove('tl-over','tl-before','tl-after'));
    function begin() {
      const box = drag.tile.getBoundingClientRect();
      drag.active = true;
      drag.ghost = drag.tile.querySelector('.tl-unit').cloneNode(true);
      drag.ghost.classList.add('tl-ghost');drag.ghost.style.width = box.width+'px';
      page.append(drag.ghost);
      drag.tile.classList.add('is-dragging');
      move(drag.x,drag.y);
    }
    function move(x,y) {
      drag.x = x;drag.y = y;
      drag.ghost.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
      clearMark();
      const place = over(x,y);
      if (place?.row) {place.row.classList.add('tl-over');if (place.before) place.before.classList.add('tl-before');else place.last?.classList.add('tl-after');}
    }
    // Long lists need scrolling while a tile is held near the edge of the screen.
    function scroll() {
      if (!drag?.active) return;
      const edge = 70, step = drag.y < edge ? -12 : drag.y > innerHeight-edge ? 12 : 0;
      if (step) {scrollBy(0,step);move(drag.x,drag.y);}
      drag.frame = requestAnimationFrame(scroll);
    }
    function end(drop) {
      if (!drag) return;
      const current = drag, place = drop && current.active ? over(current.x,current.y) : null;
      clearTimeout(current.timer);cancelAnimationFrame(current.frame);
      current.ghost?.remove();current.tile.classList.remove('is-dragging');clearMark();
      drag = null;
      if (!current.active) return;
      skipClick = true;setTimeout(() => {skipClick = false;},0);
      if (!place) return;
      const from = find(current.tile);
      if (place.pool) {if (!from) return;state.tiers[from.tier].items.splice(from.index,1);}
      else {
        const item = from ? state.tiers[from.tier].items.splice(from.index,1)[0] : newItem(current.tile.dataset.code);
        state.tiers[place.tier].items.splice(place.index,0,item);
      }
      changed();
    }
    page.addEventListener('pointerdown',event => {
      const tile = event.target.closest('.tl-tile');
      if (!tile || event.button || drag) return;
      const touch = event.pointerType !== 'mouse';
      drag = {tile,id:event.pointerId,touch,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY};
      if (touch) drag.timer = setTimeout(() => {begin();scroll();},350);
    });
    addEventListener('pointermove',event => {
      if (event.pointerId !== drag?.id) return;
      const far = Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) > 6;
      if (drag.active) return move(event.clientX,event.clientY);
      if (!far) return;
      if (drag.touch) return end(false); // The finger is scrolling the page.
      drag.x = event.clientX;drag.y = event.clientY;begin();scroll();
    });
    addEventListener('pointerup',event => {if (event.pointerId === drag?.id) end(true);});
    addEventListener('pointercancel',event => {if (event.pointerId === drag?.id) end(false);});
    addEventListener('keydown',event => {if (event.key === 'Escape' && drag?.active) end(false);});
    page.addEventListener('touchmove',event => {if (drag?.active) event.preventDefault();},{passive:false});
    page.addEventListener('contextmenu',event => {if (drag?.touch) event.preventDefault();});
    page.addEventListener('click',event => {if (skipClick) {event.preventDefault();event.stopPropagation();}},true);
  }

  /* ---------- picture ---------- */
  const pictures = new Map();
  function load(src) {
    return new Promise(resolve => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);image.onerror = () => resolve(null);
      image.src = src;
    });
  }
  function picture(src,backup) {
    const key = src;
    if (!pictures.has(key)) pictures.set(key,(async () => {
      const image = await load(src) || backup && await load(backup);
      if (!image) pictures.delete(key); // Try again next time.
      return image;
    })());
    return pictures.get(key);
  }
  async function draw() {
    const SIZE = 120, GAP = 4, LABEL = 166, FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", "Noto Sans Thai", "Microsoft JhengHei", sans-serif';
    const list = JSON.parse(JSON.stringify(state)), columns = list.columns; // Edits made meanwhile wait for the next picture.
    const jobs = new Map(), need = (src,backup) => jobs.set(src,backup);
    for (const {items} of list.tiers) for (const item of items) {
      const ranger = byCode.get(item.code);
      need(frameImage(ranger));need(rimImage);need(starImage(ranger));
      need(RES+portraitPath(item.code),RES_BACKUP+portraitPath(item.code));
      if (item.element) need(elementIcon(ranger.elementType));
      if (item.nft) need(nftIcon);
      if (item.ability) need(RES+abilityPath(item.ability),RES_BACKUP+abilityPath(item.ability));
    }
    const images = new Map(), queue = [...jobs];
    await Promise.all(Array.from({length:12},async () => {for (let job;(job = queue.shift());) images.set(job[0],await picture(...job));}));
    const missing = [...images.values()].filter(image => !image).length;

    const width = LABEL+GAP+columns*(SIZE+GAP);
    const heights = list.tiers.map(({items}) => Math.max(1,Math.ceil(items.length/columns))*(SIZE+GAP)+GAP);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = width;canvas.height = heights.reduce((a,b) => a+b,0)+2*(heights.length-1);
    ctx.fillStyle = '#000';ctx.fillRect(0,0,width,canvas.height);
    const put = (image,x,y,w,h) => {if (image) ctx.drawImage(image,x,y,w,h);};
    const fit = (image,x,y,w,h) => {
      if (!image) return;
      const scale = Math.min(w/image.naturalWidth,h/image.naturalHeight), iw = image.naturalWidth*scale, ih = image.naturalHeight*scale;
      ctx.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
    };
    let top = 0;
    list.tiers.forEach((tier,row) => {
      const height = heights[row];
      ctx.fillStyle = '#1a1a17';ctx.fillRect(0,top,width,height);
      ctx.fillStyle = tier.color;ctx.fillRect(0,top,LABEL,height);
      let size = 40;
      do ctx.font = `600 ${size}px ${FONT}`; while (ctx.measureText(tier.name).width > LABEL-16 && (size -= 2) > 14);
      ctx.fillStyle = textOn(tier.color);ctx.textAlign = 'center';ctx.textBaseline = 'middle';
      ctx.fillText(tier.name,LABEL/2,top+height/2,LABEL-16);
      tier.items.forEach((item,i) => {
        const ranger = byCode.get(item.code), x = LABEL+GAP+i%columns*(SIZE+GAP), y = top+GAP+Math.floor(i/columns)*(SIZE+GAP), part = value => value*SIZE;
        // The proportions are those of LRpvprank's poster and match .tl-unit in tier-list.css.
        ctx.save();ctx.beginPath();ctx.roundRect(x,y,SIZE,SIZE,part(.124));ctx.clip();
        put(images.get(frameImage(ranger)),x+part(.0165),y+part(.008),part(.967),part(.9835));
        put(images.get(RES+portraitPath(item.code)),x+part(.066),y+part(.0413),part(.868),part(.876));
        put(images.get(rimImage),x,y,SIZE,SIZE);
        fit(images.get(starImage(ranger)),x+part(.09),y+part(.76),part(.82),part(.207));
        ctx.restore();
        if (item.nft) fit(images.get(nftIcon),x,y,part(.3),part(.3));
        if (item.element) fit(images.get(elementIcon(ranger.elementType)),x,y+part(.7),part(.3),part(.3));
        if (item.ability) fit(images.get(RES+abilityPath(item.ability)),x+part(.67),y+part(.67),part(.33),part(.33));
      });
      top += height+2;
    });
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('The browser could not create the PNG');
    return {blob,missing};
  }
  async function exportPicture() {
    const button = $('tlExport');
    button.disabled = true;setStatus(t('exporting'));
    try {
      const {blob,missing} = await draw(), url = URL.createObjectURL(blob);
      const name = `tier-list-${new Date().toLocaleDateString('sv')}.png`;
      setStatus(missing ? f('missing',missing) : '',Boolean(missing));
      openDialog(t('export'),`<p class="tl-note">${escape(t('saveHint'))}</p><img class="tl-result" src="${url}" alt="${escape(t('export'))}"><div class="tl-actions"><a class="ts-button tl-primary" href="${url}" download="${escape(name)}">${escape(t('download'))}</a></div>`,() => URL.revokeObjectURL(url));
    } catch (error) {
      console.error('Tier list picture failed',error);
      setStatus(t('exportFailed'),true);
    } finally {button.disabled = false;}
  }
  /* ---------- start ---------- */
  function fill(select,rows) {select.innerHTML = rows.map(([value,label]) => `<option value="${escape(value)}">${escape(label)}</option>`).join('');}
  function bind() {
    fill($('tlColumns'),Array.from({length:11},(_,i) => [i+6,i+6]));
    fill($('tlStar'),[['9',ui('copy.9.stars')],['hyper',ui('copy.8.star.hyper.evolution')],['ultra',ui('copy.8.star.ultimate.evolution')],['other',t('otherStars')],['all',t('allStars')]]);
    fill($('tlElement'),[['',ui('copy.all.elements')],...Object.entries(ELEMENTS).map(([key,name]) => [key,ui('tag.'+name)])]);
    fill($('tlRole'),[['',ui('copy.all.types')],...ROLES.map(key => [key,ui('tag.'+key.toLowerCase())])]);
    for (const [id,key] of [['tlStar','starFilter'],['tlElement','elementFilter'],['tlRole','roleFilter']]) $(id).setAttribute('aria-label',t(key));
    $('tlDialogClose').setAttribute('aria-label',ui('copy.close'));
    showColumns();
    $('tlColumns').addEventListener('change',event => {state.columns = Number(event.target.value);save();renderBoard();});
    $('tlElements').addEventListener('change',event => showElements(event.target.checked));
    $('tlSort').addEventListener('click',sortTiers);
    $('tlAddTier').addEventListener('click',() => {state.tiers.push({name:t('newTier'),color:'#bfbfbf',items:[]});changed();editTier(state.tiers.length-1);});
    confirmPress($('tlClear'),'clear',() => {state = fresh();target = 0;setStatus();showColumns();changed();});
    $('tlExport').addEventListener('click',exportPicture);
    $('tlBoard').addEventListener('click',event => {
      const label = event.target.closest('.tl-label'), tile = event.target.closest('.tl-tile');
      if (label) return editTier(Number(label.parentElement.dataset.tier));
      const place = tile && find(tile);
      if (place) editItem(place);
    });
    $('tlTargets').addEventListener('change',event => {target = Number(event.target.value);});
    $('tlPool').addEventListener('click',event => {
      const code = event.target.closest('[data-code]')?.dataset.code;
      if (!code) return;
      state.tiers[target].items.push(newItem(code));changed();
      setStatus(f('added',byCode.get(code).name,state.tiers[target].name || target+1));
    });
    const filter = () => {shown = BATCH;renderPool();};
    $('tlSearch').addEventListener('input',filter);
    for (const id of ['tlStar','tlElement','tlRole','tlHidePlaced']) $(id).addEventListener('change',filter);
    $('tlMore').addEventListener('click',() => {shown += BATCH;renderPool();});
    $('tlDialogClose').addEventListener('click',() => $('tlDialog').close());
    $('tlDialog').addEventListener('close',() => {$('tlDialogBody').onchange = null;$('tlDialogBody').replaceChildren();closeWork?.();closeWork = null;});
    window.RangerbookDialog.dismissOutside($('tlDialog'));
    bindDrag();
  }
  async function loadRangers() {
    const list = await V2.units();
    rangers = list.rangers.map(row => {
      const names = V2.catalog.get(row.nameKey) || {}, group = row.starGrade === 9 ? '9' : row.starGrade === 8 && row.evolution === 'HYPER' ? 'hyper' : row.starGrade === 8 && row.evolution === 'ULTRA' ? 'ultra' : 'other';
      return {...row,group,name:game(row.nameKey),nft:String(names.zh_TW).includes('[T]'),
        number:Number(row.rangerCode.match(/^u(\d+)/)?.[1]) || 0,
        search:[row.rangerCode,names.zh_TW,names.en,names.th,names.jp].join(' ').toLowerCase()};
    }).filter(row => !/[ㄱ-ㆎ가-힣]|TST/i.test(row.name) && !/_test_|-(?:tuto|tst)\b/.test(row.rangerCode))
      .sort((a,b) => b.starGrade-a.starGrade || a.nft-b.nft || b.number-a.number);
    byCode = new Map(rangers.map(row => [row.rangerCode,row]));
  }
  async function start() {
    await auth.ready();
    await window.RangerbookI18n?.ready;
    if (!auth.isAdmin()) {
      // The shared translator may run later, so its key must change with the text.
      const key = auth.getUser().logged_in ? 'tierList.adminOnly' : 'member.loginRequired';
      $('tlGate').dataset.i18n = key;$('tlGate').textContent = ui(key);
      return;
    }
    try {
      await loadRangers();
      const answer = await auth.api(API);
      revision = answer.revision;state = clean(answer.list);
      bind();renderBoard();renderTargets();renderPool();
      $('tlGate').hidden = true;page.hidden = false;
      addEventListener('pagehide',() => send(true));
      document.addEventListener('visibilitychange',() => {if (document.hidden) send(true);else refresh();});
      addEventListener('beforeunload',event => {if (unsaved() && !stopped && $('tlSaved').classList.contains('error')) event.preventDefault();});
      window.addEventListener('rangerbook:auth-changed',() => {if (!auth.isAdmin()) location.reload();});
    } catch (error) {
      console.error('Tier list unavailable',error);
      $('tlGate').dataset.i18n = 'simulator.loadFailed';$('tlGate').textContent = ui('simulator.loadFailed');
    }
  }
  start();
})();
