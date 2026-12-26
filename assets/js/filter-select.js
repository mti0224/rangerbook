/* The site's dropdown, layered over a native <select>, with an optional search field and icons.
   The select stays the source of truth, so change events, saved filters and
   translated option text keep working. Without this script it is a plain select. */
(() => {
  'use strict';
  const t=(key,fallback)=>window.RangerbookI18n?.t(key,fallback) || fallback;

  // iconUrl(value) returns an image URL, or "" to reserve an empty icon slot.
  // searchField uses a search input already on the page instead of one inside the list. Its text
  // stays after closing, and typing also selects the first match.
  function enhance(select,{iconUrl,searchField}={}) {
    if(!select)return null;
    const field=select.parentElement,caption=field.querySelector('span');
    const id=select.id,node=(tag,className,attributes={})=>{
      const el=document.createElement(tag);el.className=className;
      for(const name in attributes)el.setAttribute(name,attributes[name]);
      return el;
    };
    caption.id=id+'Caption';
    const button=node('button','filter-select-button',{type:'button',id:id+'Button','aria-haspopup':'listbox','aria-expanded':'false','aria-labelledby':caption.id+' '+id+'Button'});
    const panel=node('div','filter-select-panel');
    const search=searchField || node('input','filter-select-search',{type:'search'});
    const searchAttributes={role:'combobox',autocomplete:'off',enterkeyhint:'search','aria-autocomplete':'list','aria-expanded':String(!searchField),'aria-controls':id+'List'};
    for(const name in searchAttributes)search.setAttribute(name,searchAttributes[name]);
    const list=node('ul','filter-select-list',{id:id+'List',role:'listbox','aria-labelledby':caption.id});
    const empty=node('p','filter-select-empty',{role:'status'});
    panel.hidden=true;
    panel.append(...(searchField ? [] : [search]),list,empty);
    field.classList.add('filter-select-field');
    select.hidden=true;
    select.after(button,panel);
    let active=null;

    function content(option) {
      const label=node('div','filter-select-text');
      label.textContent=option ? option.textContent : searchField && select.options.length ? t('site.filter.noMatch','沒有符合的項目。') : '';
      const parts=[label];
      if(iconUrl && option?.value) {
        const url=iconUrl(option.value),icon=node(url?'img':'i','filter-select-icon');
        if(url) {
          icon.alt='';icon.loading='lazy';icon.decoding='async';
          icon.addEventListener('error',()=>{icon.style.visibility='hidden';});
          icon.src=url;
        }
        parts.unshift(icon);
      }
      return parts;
    }
    const visible=()=>[...list.children].filter(item=>!item.hidden);
    function activate(item) {
      active?.classList.remove('active');
      active=item || null;
      active?.classList.add('active');
      if(active) {
        search.setAttribute('aria-activedescendant',active.id);
        // Scroll the list only; scrollIntoView would also move the page.
        const top=active.offsetTop,bottom=top+active.offsetHeight;
        if(top<list.scrollTop)list.scrollTop=top;
        else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
      } else search.removeAttribute('aria-activedescendant');
    }
    const searchWords=()=>search.value.toLowerCase().split(/\s+/).filter(Boolean);
    function matches(label,value,words) {
      // The original value also matches, so Chinese terms work in every language.
      const text=(label+' '+value).toLowerCase();
      return !words.length || (!!value && words.every(word=>text.includes(word)));
    }
    function filter() {
      const words=searchWords();
      for(const item of list.children)item.hidden=!matches(item.textContent,item.dataset.value,words);
      const items=visible();
      empty.hidden=items.length>0;
      list.hidden=!items.length;
      list.scrollTop=0;
      activate(words.length ? items[0] : items.find(item=>item.dataset.value===select.value));
    }
    // With a search field on the page, the choice always agrees with the text shown there.
    function follow(first) {
      const words=searchWords(),fits=option=>option && matches(option.textContent,option.value,words);
      if(first || !fits(select.selectedOptions[0]))select.selectedIndex=[...select.options].findIndex(fits);
    }
    function sync() {
      button.replaceChildren(...content(select.selectedOptions[0]));
      if(!panel.hidden)render();
    }
    function render() {
      active=null;
      list.replaceChildren(...[...select.options].map((option,index)=>{
        const item=node('li','filter-select-option',{role:'option',id:id+'Option'+index,'aria-selected':String(option.selected)});
        item.dataset.value=option.value;
        item.append(...content(option));
        return item;
      }));
      filter();
    }
    function open(typing) {
      if(panel.hidden) {
        if(searchField)search.setAttribute('aria-expanded','true');
        else {
          search.value='';
          search.placeholder=t('member.search','搜尋');
          search.setAttribute('aria-label',search.placeholder);
        }
        empty.textContent=t('site.filter.noMatch','沒有符合的項目。');
        panel.hidden=false;
        button.setAttribute('aria-expanded','true');
        render();
        panel.classList.remove('align-end');
        if(panel.getBoundingClientRect().right>document.documentElement.clientWidth)panel.classList.add('align-end');
        panel.scrollIntoView({block:'nearest'});
      }
      // On touch devices focusing the field would cover the list with a keyboard.
      if(typing || !matchMedia('(pointer: coarse)').matches)search.focus({preventScroll:true});
    }
    function close(refocus) {
      if(panel.hidden)return;
      panel.hidden=true;
      button.setAttribute('aria-expanded','false');
      list.replaceChildren();
      if(searchField) {
        search.setAttribute('aria-expanded','false');
        search.removeAttribute('aria-activedescendant');
      } else search.value='';
      active=null;
      if(refocus)button.focus({preventScroll:true});
    }
    function choose(item) {
      if(!item)return;
      const changed=select.value!==item.dataset.value;
      select.value=item.dataset.value;
      close(true);
      if(changed)select.dispatchEvent(new Event('change',{bubbles:true}));
    }

    button.addEventListener('click',()=>panel.hidden ? open() : close());
    button.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown' || event.key==='ArrowUp'){event.preventDefault();open(true);}
    });
    search.addEventListener('input',()=>{
      if(!searchField)return filter();
      follow(true);
      sync();
      open(true);
    });
    if(searchField)search.addEventListener('click',()=>open(true));
    search.addEventListener('keydown',event=>{
      if(event.isComposing)return; // Enter and arrows belong to the input method.
      if(panel.hidden) {
        if(event.key==='ArrowDown' || event.key==='ArrowUp'){event.preventDefault();open(true);}
        return;
      }
      const items=visible(),index=items.indexOf(active);
      if(event.key==='ArrowDown')activate(items[Math.min(index+1,items.length-1)]);
      else if(event.key==='ArrowUp')activate(items[Math.max(index-1,0)]);
      else if(event.key==='Enter')choose(active);
      else return;
      event.preventDefault();
    });
    field.addEventListener('keydown',event=>{
      if(event.key==='Escape' && !event.isComposing && !panel.hidden){event.preventDefault();event.stopPropagation();close(true);}
    });
    // Keep focus in the search field while an option or the scrollbar is pressed.
    list.addEventListener('mousedown',event=>event.preventDefault());
    list.addEventListener('click',event=>choose(event.target.closest('.filter-select-option')));
    field.addEventListener('focusout',event=>{
      if(event.relatedTarget && !field.contains(event.relatedTarget))close();
    });
    document.addEventListener('pointerdown',event=>{if(!field.contains(event.target))close();});
    select.addEventListener('change',sync);
    // Options arrive with the data and are translated afterwards.
    new MutationObserver(()=>{if(searchField)follow();sync();}).observe(select,{childList:true,characterData:true,subtree:true});
    sync();
    return {sync};
  }
  // Every other <select> gets the same button and list, without a search field or icons.
  // The select stays in place, invisible, so its layout, value, events and form checks keep
  // working. Lists open in the top layer, where popups and scrolling tables cannot cut them off.
  const menus=new WeakMap(),owners=new WeakMap();
  const canOpen='showPopover' in HTMLElement.prototype;
  let opened=null,count=0;

  function shape(select,box) {
    // Page styles size the select, so the box around it takes over the size asked of its container.
    const style=getComputedStyle(select),display=select.style.display;
    select.style.display='none'; // An undisplayed element reports the width as written.
    const {width,flexGrow,flexShrink,flexBasis,maxWidth,minWidth}=style;
    select.style.display=display;
    const fluid=width.includes('%'),fills=fluid || Number(flexGrow)>0;
    if(fluid)box.style.width=width;
    if(fills)select.style.width='100%';
    if(Number(flexGrow)>0)box.style.flex=[flexGrow,flexShrink,flexBasis].join(' ');
    if(maxWidth!=='none'){box.style.maxWidth=maxWidth;select.style.maxWidth='none';}
    if(minWidth!=='auto' && minWidth!=='0px')box.style.minWidth=minWidth;
  }

  function menu(select,sized) {
    const box=document.createElement('div'),button=document.createElement('div'),label=document.createElement('div');
    box.className='select-face';
    button.className='filter-select-button';
    label.className='filter-select-text';
    button.append(label);
    if(sized) {
      box.classList.add('select-sized');
      shape(select,box);
    }
    const focused=select===document.activeElement;
    select.replaceWith(box);
    box.append(select,button);
    const sync=()=>{
      const text=select.selectedOptions[0]?.textContent.trim() || '';
      if(label.textContent!==text)label.textContent=text;
      if(!canOpen)return;
      button.setAttribute('aria-label',[name(),text].filter(Boolean).join('：'));
      button.setAttribute('aria-disabled',String(select.disabled));
      button.tabIndex=select.disabled ? -1 : 0;
      if(select.disabled)close();
      if(isOpen())render();
    };
    function caption() {
      const owner=select.labels?.[0];
      return owner?.contains(select) ? owner.querySelector('span') : owner;
    }
    function name() {
      return select.getAttribute('aria-label') || caption()?.textContent.trim() || '';
    }
    const api={sync,box};
    menus.set(select,api);
    select.addEventListener('change',sync);
    new MutationObserver(sync).observe(select,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled','aria-label']});
    // The caption can be translated after the menu is built.
    if(caption())new MutationObserver(sync).observe(caption(),{childList:true,characterData:true,subtree:true});
    // Without popover support the native list opens from the invisible select.
    if(!canOpen){button.setAttribute('aria-hidden','true');sync();return api;}

    const id='selectMenu'+(++count),panel=document.createElement('div'),list=document.createElement('ul');
    let active=null,typed='',typedAt=0;
    box.classList.add('select-menu');
    owners.set(button,select);
    select.tabIndex=-1;
    select.setAttribute('aria-hidden','true');
    for(const [key,value] of Object.entries({role:'combobox','aria-haspopup':'listbox','aria-expanded':'false','aria-controls':id}))button.setAttribute(key,value);
    panel.className='filter-select-panel select-menu-panel';
    panel.setAttribute('popover','manual');
    list.className='filter-select-list';
    list.id=id;
    list.setAttribute('role','listbox');
    panel.append(list);
    box.append(panel);

    // Code that sets the value does not fire an event.
    for(const property of ['value','selectedIndex']) {
      const native=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,property);
      Object.defineProperty(select,property,{configurable:true,enumerable:true,get(){return native.get.call(this);},set(value){native.set.call(this,value);sync();}});
    }
    const isOpen=()=>opened===api;
    const choices=()=>[...list.children].filter(item=>item.getAttribute('aria-disabled')!=='true');
    function activate(item) {
      active?.classList.remove('active');
      active=item || null;
      active?.classList.add('active');
      if(!active){button.removeAttribute('aria-activedescendant');return;}
      button.setAttribute('aria-activedescendant',active.id);
      const top=active.offsetTop,bottom=top+active.offsetHeight;
      if(top<list.scrollTop)list.scrollTop=top;
      else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
    }
    function render() {
      list.replaceChildren(...[...select.options].filter(option=>!option.hidden).map(option=>{
        const item=document.createElement('li'),text=document.createElement('div');
        item.className='filter-select-option';
        item.id=id+'Option'+option.index;
        item.dataset.index=option.index;
        item.setAttribute('role','option');
        item.setAttribute('aria-selected',String(option.selected));
        if(option.disabled)item.setAttribute('aria-disabled','true');
        text.className='filter-select-text';
        text.textContent=option.textContent.trim();
        item.append(text);
        return item;
      }));
      active=null;
      activate(choices().find(item=>item.getAttribute('aria-selected')==='true'));
    }
    function place() {
      const field=button.getBoundingClientRect(),view=document.documentElement,gap=5,edge=8;
      if(!field.width || field.bottom<0 || field.top>innerHeight)return close();
      panel.style.minWidth=Math.min(field.width,view.clientWidth-edge*2)+'px';
      panel.style.maxWidth=Math.min(Math.max(field.width,352),view.clientWidth-edge*2)+'px';
      list.style.maxHeight='';
      const below=innerHeight-field.bottom-gap-edge,above=field.top-gap-edge;
      const up=panel.offsetHeight>below && above>below;
      list.style.maxHeight=Math.max(96,Math.min(list.offsetHeight,(up ? above : below)-(panel.offsetHeight-list.offsetHeight)))+'px';
      panel.style.left=Math.max(edge,Math.min(field.left,view.clientWidth-edge-panel.offsetWidth))+'px';
      panel.style.top=(up ? field.top-gap-panel.offsetHeight : field.bottom+gap)+'px';
    }
    function open() {
      if(select.disabled || isOpen())return;
      opened?.close();
      opened=api;
      panel.showPopover();
      button.setAttribute('aria-expanded','true');
      render();
      place();
      activate(active);
    }
    function close() {
      if(!isOpen())return;
      opened=null;
      button.setAttribute('aria-expanded','false');
      button.removeAttribute('aria-activedescendant');
      if(panel.isConnected)panel.hidePopover();
      list.replaceChildren();
      active=null;
    }
    function choose(item) {
      if(!item || item.getAttribute('aria-disabled')==='true')return;
      const index=Number(item.dataset.index),changed=select.selectedIndex!==index;
      close();
      button.focus({preventScroll:true});
      if(!changed)return;
      select.selectedIndex=index;
      select.dispatchEvent(new Event('input',{bubbles:true}));
      select.dispatchEvent(new Event('change',{bubbles:true}));
    }
    function find(key) {
      const now=Date.now(),items=choices();
      typed=now-typedAt>700 ? key : typed+key;
      typedAt=now;
      // Repeating one letter walks through the options that start with it.
      const word=(new Set(typed).size===1 ? typed[0] : typed).toLowerCase(),start=items.indexOf(active)+(word.length===1 ? 1 : 0);
      activate([...items.slice(start),...items.slice(0,start)].find(item=>item.textContent.toLowerCase().startsWith(word)) || active);
    }
    Object.assign(api,{close,place,contains:node=>box.contains(node)});

    // The select sits inside its label, which would otherwise pass clicks on to it.
    box.addEventListener('click',event=>{if(event.target!==select)event.preventDefault();});
    button.addEventListener('click',()=>isOpen() ? close() : open());
    select.addEventListener('focus',()=>button.focus({preventScroll:true}));
    select.focus=options=>button.focus(options);
    select.form?.addEventListener('reset',()=>setTimeout(sync));
    button.addEventListener('blur',close);
    button.addEventListener('keydown',event=>{
      if(event.ctrlKey || event.metaKey || event.isComposing)return;
      const {key}=event,items=choices(),index=items.indexOf(active),letter=key.length===1 && key!==' ';
      if(!isOpen()) {
        if(!letter && !['ArrowDown','ArrowUp','Enter',' ','Home','End'].includes(key))return;
        open();
        if(letter)find(key);
      } else if(key==='Tab')return close();
      else if(key==='Escape')close();
      else if(key==='Enter' || key===' ')choose(active);
      else if(key==='ArrowDown')activate(items[Math.min(index+1,items.length-1)]);
      else if(key==='ArrowUp')activate(items[Math.max(index-1,0)]);
      else if(key==='Home')activate(items[0]);
      else if(key==='End')activate(items.at(-1));
      else if(letter)find(key);
      else return;
      event.preventDefault();
      event.stopPropagation(); // Escape closes the list, not the popup around it.
    });
    list.addEventListener('mousedown',event=>event.preventDefault()); // Focus stays on the button.
    panel.addEventListener('click',event=>choose(event.target.closest('.filter-select-option')));
    sync();
    if(focused)button.focus({preventScroll:true}); // Moving the select took its focus away.
    return api;
  }
  if(canOpen) {
    document.addEventListener('pointerdown',event=>{if(opened && !opened.contains(event.target))opened.close();},true);
    const move=event=>{if(opened && !(event.target instanceof Element && opened.contains(event.target)))opened.place();};
    addEventListener('scroll',move,{capture:true,passive:true});
    addEventListener('resize',move);
    addEventListener('pageshow',event=>{if(event.persisted)document.querySelectorAll('.select-face > select').forEach(select=>menus.get(select)?.sync());});
  }

  // The button sets its own size, for page bars and the Ranger filters.
  function face(select) {
    if(!select)return null;
    const api=menus.get(select) || menu(select);
    if(api.box.classList.contains('select-sized')) {
      api.box.classList.remove('select-sized');
      api.box.removeAttribute('style');
      select.removeAttribute('style');
    }
    return {sync:api.sync};
  }
  // Pages add selects as data arrives. Searchable ones are marked, because their page sets them up.
  const plain='select:not([multiple],[data-searchable])';
  function scan(root) {
    if(!canOpen)return;
    const found=[...root.querySelectorAll(plain)];
    if(root.matches?.(plain))found.push(root);
    for(const select of found)if(!menus.has(select) && !select.hidden && select.isConnected)menu(select,true);
  }
  scan(document);
  new MutationObserver(changes=>{
    for(const {addedNodes} of changes)for(const node of addedNodes)if(node.nodeType===1)scan(node);
    if(opened && !opened.box.isConnected)opened=null;
  }).observe(document.documentElement,{childList:true,subtree:true});

  window.RangerbookFilterSelect={enhance,face,selectOf:node=>owners.get(node) || node};
})();
