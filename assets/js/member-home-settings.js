/* What a member shows on their homepage, on the settings page. */
(() => {
  'use strict';
  const {$,auth,post,run}=window.RangerbookMemberUI;
  const card=$('memberHome'),form=$('memberHomeForm');
  const FIELDS=['discord','line','gameId'],shown=[...form.querySelectorAll('[name=shown]')];
  function render(home){
    for(const name of FIELDS)form.elements[name].value=home[name]||'';
    for(const box of shown)box.checked=home.shown.includes(box.value);
    form.elements.board.checked=home.board;
    $('memberHomeGame').hidden=home.teams;
  }
  form.addEventListener('submit',run(async()=>{
    render(await post('/member/community/home',{...Object.fromEntries(FIELDS.map(name=>[name,form.elements[name].value.trim()])),
      shown:shown.filter(box=>box.checked).map(box=>box.value),board:form.elements.board.checked}));
  },'homeSaved'));
  (async()=>{
    const user=await auth.ready();
    if(user.logged_in)render(await auth.api('/member/community/home'));
  })().catch(()=>{card.hidden=true;}).finally(()=>window.dispatchEvent(new Event('rangerbook:settings-loaded')));
})();
