/* The signed-in member's own PvP league at each weekly settlement. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth, $ = id => document.getElementById(id);
  if (!auth || !$('pvpRecordRows')) return;
  let items = [], request = 0;

  // The translation can arrive after this, so its key is set together with the text.
  function setStatus(key,error = false) {
    const status = $('pvpRecordStatus');
    status.hidden = !key;
    status.className = 'admin-message'+(error ? ' error' : '');
    if (!key) return;
    status.dataset.i18n = key;
    status.textContent = window.RangerbookI18n?.t(key,status.textContent) || status.textContent;
  }
  const leagueName = code => window.RangerbookI18n?.t('league.'+code,code.replace('_',' ')) || code;
  function draw() {
    $('pvpRecordRows').replaceChildren(...items.map(item => {
      const row = document.createElement('tr');
      for (const text of [item.week.replaceAll('-','/'),leagueName(item.league),item.playerName || '—']) {
        const cell = document.createElement('td');
        cell.textContent = text;
        row.append(cell);
      }
      return row;
    }));
  }
  async function load(user) {
    const current = ++request, complete = user.logged_in && !user.must_change_password;
    items = [];draw();
    $('pvpRecordContent').hidden = true;
    $('pvpRecordLogin').hidden = Boolean(complete);
    if (!complete) return setStatus('member.loginRequired',true);
    setStatus('simulator.loading');
    try {
      const payload = await auth.api('/member/game-pvp-history');
      if (current !== request) return;
      items = payload.items;draw();
      $('pvpRecordTable').hidden = !items.length;
      $('pvpRecordImport').hidden = payload.imported;
      // Without an imported account there is no next record to wait for.
      $('pvpRecordEmpty').hidden = Boolean(items.length) || !payload.imported;
      $('pvpRecordContent').hidden = false;
      setStatus('');
    } catch (_) {
      if (current === request) setStatus('member.pvpRecord.error',true);
    }
  }
  window.addEventListener('rangerbook:locale-ready',draw);
  auth.ready().then(user => {
    load(user);
    // Signing out in the sidebar must remove the private rows at once.
    window.addEventListener('rangerbook:auth-changed',event => load(event.detail));
  });
})();
