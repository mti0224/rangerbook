/* Discord link on the settings page. The one-time code is kept in memory only. */
(() => {
  'use strict';
  const {$,auth,t,format,clock,left,notify,message,post,run}=window.RangerbookMemberUI;
  const card=$('memberDiscord');
  let link={},code='',until=0;
  function render(){
    const active=Boolean(code)&&left(until)>0;
    $('memberDiscordStatus').textContent=link.linked?format('discordLinked',link.name):t('discordNotLinked');
    const key=link.linked?'discordRelink':'discordCreate';
    $('memberDiscordCreate').dataset.i18n='member.'+key;$('memberDiscordCreate').textContent=t(key);
    $('memberDiscordUnlink').hidden=!link.linked;
    $('memberDiscordCodePanel').hidden=$('memberDiscordCopy').hidden=!active;
    $('memberDiscordCode').textContent=active?code:'';
    $('memberDiscordExpires').textContent=active?format('discordExpires',clock(left(until))):'';
  }
  const clearCode=()=>{code='';until=0;};
  async function refresh(){
    const user=await auth.ready();
    if(!user.logged_in){card.hidden=true;clearCode();return;}
    const before=link.linkedAt;
    link=await auth.api('/member/discord');
    // Used in Discord: the code no longer works, so stop showing it.
    if(link.linked&&link.linkedAt!==before)clearCode();
    card.hidden=!link.available&&!link.linked;
    $('memberDiscordCreate').hidden=!link.available;
    render();
  }
  $('memberDiscordCreate').addEventListener('click',run(async()=>{
    const result=await post('/member/discord/code');
    code=result.code;until=Date.now()+result.expiresIn*1000;render();return false;
  }));
  $('memberDiscordCopy').addEventListener('click',run(()=>navigator.clipboard.writeText(code),'discordCopied'));
  $('memberDiscordUnlink').addEventListener('click',run(async()=>{
    await post('/member/discord/unlink');clearCode();await refresh();
  },'discordUnlinked'));
  setInterval(()=>{
    if(!code)return;
    if(left(until)<=0){clearCode();notify(message(card),t('discordExpired'),'error');}
    render();
  },1000);
  // Coming back from Discord shows the new link without a reload.
  const quietRefresh=()=>refresh().catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)quietRefresh();});
  window.addEventListener('pagehide',clearCode);
  (async()=>{await auth.ready();await window.RangerbookI18n?.ready;await refresh();})().catch(()=>{card.hidden=true;});
})();
