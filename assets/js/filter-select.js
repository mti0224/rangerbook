/* Searchable dropdown with optional icons, layered over a native <select>.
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
  // Short lists keep the native picker. The select stays on top, invisible, at the 16px iOS
  // needs to avoid zooming, while the face shows the choice in the same size as its neighbours.
  function face(select) {
    if(!select)return null;
    const box=document.createElement('div'),shown=document.createElement('div');
    box.className='select-face';
    shown.className='filter-select-button';
    shown.setAttribute('aria-hidden','true');
    const label=document.createElement('div');
    label.className='filter-select-text';
    shown.append(label);
    select.replaceWith(box);
    box.append(select,shown);
    const sync=()=>{label.textContent=select.selectedOptions[0]?.textContent || '';};
    select.addEventListener('change',sync);
    new MutationObserver(sync).observe(select,{childList:true,characterData:true,subtree:true});
    sync();
    return {sync};
  }
  window.RangerbookFilterSelect={enhance,face};
})();
