/* Nickname and avatar on the settings page. Avatars are pictures the site already has. */
(() => {
  'use strict';
  const {$,auth,t,format,notify,message,post,run}=window.RangerbookMemberUI;
  const root=location.pathname.startsWith('/rangerbook/')?'/rangerbook/':'/';
  const card=$('memberProfile'),form=$('memberNicknameForm'),image=$('memberAvatarImage');
  const PAGE=60,NAME={'zh-Hant':1,en:2,th:3,jp:4};
  let profile={},catalog=null;
  const fold=value=>String(value).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const picture=window.RangerbookMemberBadge.avatar;
  function render(){
    window.RangerbookMemberBadge.show($('memberProfileName'),profile.nickname||t('nicknameNone'),profile.nickname?auth.getUser():null);
    image.hidden=!profile.avatar;$('memberAvatarEmpty').hidden=Boolean(profile.avatar);
    if(profile.avatar&&image.dataset.code!==profile.avatar){
      image.dataset.code=profile.avatar;
      picture(image,profile.avatar,profile.avatarKind==='enemy',()=>{image.hidden=true;$('memberAvatarEmpty').hidden=false;delete image.dataset.code;});
    }
    const input=form.elements.nickname,due=profile.nicknameChangeAt&&new Date(profile.nicknameChangeAt);
    const locked=Boolean(due)&&due>Date.now();
    input.value=profile.nickname||'';input.disabled=locked;
    form.querySelector('button').hidden=locked;
    const lang=document.documentElement.lang;
    $('memberNicknameNote').textContent=locked?format('nicknameNext',due.toLocaleDateString(lang==='th'?'th-TH-u-ca-gregory':lang,{year:'numeric',month:'long',day:'numeric'})):t('nicknameRule');
  }
  async function refresh(){
    const user=await auth.ready();
    if(!user.logged_in){render();return;} // greyed out by member-page.js
    profile=await auth.api('/member/community/profile');
    card.hidden=!profile.available;
    if(profile.available)render();
  }
  form.addEventListener('submit',run(async()=>{
    profile=await post('/member/community/nickname',{nickname:form.elements.nickname.value});render();
  },'nicknameSaved'));

  async function loadCatalog(){
    if(!catalog){
      const response=await fetch(root+'res/v2/fast/avatars.json');
      if(!response.ok)throw new Error(t('unavailable'));
      const data=await response.json();
            catalog={rangers:data.rangers.map(row=>({code:row[0],names:row,words:row.slice(1).map(fold).join('\n')})),
        enemies:data.enemies.map(code=>({code,enemy:true}))}; // The game gives enemies no names.
    }
    return catalog;
  }
  const element=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text)el.textContent=text;return el;};
  function openPicker(lists){
    const dialog=element('dialog','avatar-picker');dialog.setAttribute('aria-label',t('avatarChoose'));dialog.setAttribute('data-i18n-ignore','');
    const head=element('header','modal-frame-head'),close=element('button','modal-frame-close','×');
    close.type='button';close.setAttribute('aria-label',window.RangerbookI18n?.t('copy.close','關閉')||'關閉');
    head.append(element('h2','',t('avatarChoose')),close);
    const body=element('div','modal-frame-body'),tabs=element('div','admin-tabs'),search=element('input','avatar-search');
    tabs.setAttribute('role','tablist');search.type='search';search.placeholder=t('avatarSearch');search.setAttribute('aria-label',t('avatarSearch'));
    const count=element('p','avatar-count'),grid=element('div','avatar-grid'),more=element('button','avatar-more',t('avatarMore'));
    count.setAttribute('role','status');more.type='button';grid.id='avatarGrid';grid.setAttribute('role','tabpanel');
    const footer=element('div','admin-actions');footer.append(more);body.append(tabs,search,count,grid,footer);dialog.append(head,body);
    let kind=profile.avatarKind==='enemy'?'enemies':'rangers',shown=0,found=[];
    const column=NAME[window.RangerbookI18n?.locale]||1;
    function add(){
      const rows=found.slice(shown,shown+PAGE);shown+=rows.length;
      for(const row of rows){
        const button=element('button','avatar-choice'),img=element('img'),name=row.enemy?'':row.names[column]||'undefined';
        button.type='button';button.dataset.code=row.code;
        if(name)button.title=name;else button.setAttribute('aria-label',t('avatarEnemies')+' '+row.code);
        button.setAttribute('aria-pressed',String(row.code===profile.avatar));
        img.alt='';img.loading='lazy';img.decoding='async';
        picture(img,row.code,row.enemy,()=>{button.hidden=true;}); // No picture, nothing to choose.
        button.append(img);if(name)button.append(element('span','',name));grid.append(button);
      }
      more.hidden=shown>=found.length;
    }
    function update(){
      const words=kind==='rangers'?fold(search.value):'';
      found=lists[kind].filter(row=>!words||row.words.includes(words));shown=0;grid.replaceChildren();
      search.hidden=count.hidden=kind==='enemies';
      count.textContent=found.length?format('avatarResults',found.length):t('avatarNoResults');add();
    }
    for(const [value,key] of [['rangers','avatarRangers'],['enemies','avatarEnemies']]){
      const tab=element('button','',t(key));tab.type='button';tab.dataset.kind=value;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','avatarGrid');tabs.append(tab);
    }
    const select=value=>{
      kind=value;
      for(const tab of tabs.children){const on=tab.dataset.kind===kind;tab.classList.toggle('active',on);tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;}
      body.scrollTop=0;update();
    };
    tabs.addEventListener('click',event=>{const tab=event.target.closest('[data-kind]');if(tab)select(tab.dataset.kind);});
    tabs.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();select(kind==='rangers'?'enemies':'rangers');tabs.querySelector('.active').focus();
    });
    search.addEventListener('input',update);more.addEventListener('click',add);
    close.addEventListener('click',()=>dialog.close());
    window.RangerbookDialog.dismissOutside(dialog);
    grid.addEventListener('click',event=>{
      const code=event.target.closest('[data-code]')?.dataset.code;if(!code)return;
      dialog.close();
      if(code!==profile.avatar)run(async()=>{profile=await post('/member/community/avatar',{avatar:code});const typed=form.elements.nickname.value;render();if(!form.elements.nickname.disabled)form.elements.nickname.value=typed;},'avatarSaved')({currentTarget:$('memberAvatarChange'),preventDefault(){}});
    });
    dialog.addEventListener('close',()=>{document.body.classList.remove('modal-open');dialog.remove();$('memberAvatarChange').focus();});
    document.body.append(dialog);document.body.classList.add('modal-open');select(kind);dialog.showModal();
  }
  $('memberAvatarChange').addEventListener('click',async event=>{
    const target=event.currentTarget;let lists;
    await run(async()=>{lists=await loadCatalog();return false;})({currentTarget:target,preventDefault(){}});
    if(lists)openPicker(lists);
  });
  (async()=>{await auth.ready();await window.RangerbookI18n?.ready;await refresh();})().catch(()=>{card.hidden=true;});
})();
