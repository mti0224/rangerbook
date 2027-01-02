/* A member's homepage. Without ?id= it is the signed-in member's own, including what others cannot see. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth, badge = window.RangerbookMemberBadge, $ = id => document.getElementById(id);
  const root = location.pathname.startsWith('/rangerbook/') ? '/rangerbook/' : '/';
  const id = new URLSearchParams(location.search).get('id') || '';
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const format = (key, value) => window.RangerbookI18n?.format('member.' + key, [value]) || String(value);
  const dateLocale = () => ({jp: 'ja-JP', th: 'th-TH-u-ca-gregory', en: 'en-GB'})[window.RangerbookI18n?.locale] || 'zh-TW';
  const when = value => new Date(value).toLocaleString(dateLocale(), {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei'});
  const league = code => window.RangerbookI18n?.t('league.' + code, code.replace('_', ' ')) || code;
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const link = (key, path) => {
    const node = element('a', '', t(key));
    node.href = root + path;
    return node;
  };
  const ROWS = [['gameName', 'homeGameName'], ['league', 'homeLeague'], ['gameId', 'homeGameIdLabel'], ['discord', 'homeDiscord'], ['line', 'homeLine']];

  function setStatus(key, error = false) {
    const status = $('homeStatus');
    status.hidden = !key;
    status.className = 'admin-message' + (error ? ' error' : '');
    if (!key) return;
    status.dataset.i18n = key;
    status.textContent = window.RangerbookI18n?.t(key, status.textContent) || status.textContent;
  }

  function face(home) {
    const box = element('span', 'member-avatar'), empty = element('span', '', '?');
    empty.setAttribute('aria-hidden', 'true');
    box.append(empty);
    if (home.avatar) {
      const image = element('img');
      image.alt = '';
      badge.avatar(image, home.avatar, home.avatarKind === 'enemy', () => image.replaceWith(empty));
      empty.replaceWith(image);
    }
    return box;
  }

  function details(home, own) {
    const list = element('dl', 'home-details');
    for (const [name, key] of ROWS) {
      if (!own && !home[name]) continue;
      const row = element('div'), value = element('dd', home[name] ? '' : 'home-empty', home[name] ? (name === 'league' ? league(home.league) : home[name]) : t('homeEmpty'));
      // Linked game data cannot be typed in, so an empty row has nothing to say.
      if (!home[name] && ['gameName', 'league'].includes(name)) value.textContent = '—';
      if (name === 'league' && home.league && home.importedAt) value.append(' ', element('small', '', format('homeImported', when(home.importedAt))));
      if (own && home[name] && !home.shown.includes(name)) value.append(' ', element('span', 'home-private', t('homePrivate')));
      row.append(element('dt', '', t(key)), value);
      list.append(row);
    }
    return list;
  }

  function draw(home, own) {
    const card = $('homeCard'), head = element('div', 'member-profile-head'), name = element('h2', 'home-name');
    badge.show(name, home.nickname || t('nicknameNone'), home);
    head.append(face(home), name);
    const list = details(home, own);
    card.replaceChildren(head);
    if (own && !home.nickname) card.append(element('p', 'member-note', t('homeNoNickname')));
    if (list.children.length) card.append(list);
    else if (!home.teams) card.append(element('p', 'member-note', t('homeNothing')));
    if (own) {
      const actions = element('div', 'admin-actions'), result = element('p', 'member-note');
      result.setAttribute('role', 'status');
      actions.append(link('homeEdit', 'settings/#community'));
      if (home.nickname) {
        const copy = element('button', '', t('homeCopy'));
        copy.type = 'button';
        copy.addEventListener('click', async () => {
          const address = new URL(root + 'profile/?id=' + encodeURIComponent(home.id), location.href).href;
          try { await navigator.clipboard.writeText(address); result.textContent = t('homeCopied'); }
          catch (_) { result.textContent = address; }
        });
        actions.append(copy);
      }
      card.append(actions, result);
    }
    card.hidden = false;
  }

  // The comments sit below the teams, whose height is only known once they are drawn. Waiting for that
  // keeps the comments from moving away under the reader, and lets a link to one comment land on it.
  let settle, quiet;
  const settled = new Promise(resolve => { settle = resolve; });

  function teams(home, own) {
    const box = $('homeTeams');
    if (!home.teams) return settle();
    if (own && !home.shown.includes('teams')) box.prepend(element('p', 'member-note', t('homeTeamsPrivate')));
    $('homeViewer').title = t('homeTeams');
    $('homeViewer').src = '../pvp/search/?personal=1&home=' + (own ? 'me' : encodeURIComponent(home.id));
    box.hidden = false;
    setTimeout(settle, 8000);
  }

  function board(home, own) {
    const box = $('homeBoard');
    if (home.board && home.nickname) {
      const start = element('div');
      box.append(start);
      box.hidden = false;
      window.RangerbookCommentBoard.mount(start, 'home', home.id);
    } else if (own) {
      const note = element('p', 'member-note', t('homeBoardClosed') + ' ');
      note.append(link('commentGoNickname', 'settings/#community'));
      box.append(note);
      box.hidden = false;
    }
  }

  async function load() {
    const user = id ? null : await auth.ready(), own = !id;
    await window.RangerbookI18n?.ready;
    if (own && !(user.logged_in && !user.must_change_password)) {
      $('homeLogin').hidden = false;
      return setStatus('member.loginRequired', true);
    }
    // Signing out in the sidebar must remove the private details at once.
    if (own) window.addEventListener('rangerbook:auth-changed', event => { if (!event.detail?.logged_in) location.reload(); });
    try {
      const home = await auth.api(own ? '/member/community/home' : '/public/community/homes/' + encodeURIComponent(id));
      setStatus('');
      draw(home, own);
      teams(home, own);
      await settled;
      board(home, own);
    } catch (error) {
      setStatus(!own && error.status === 404 ? 'member.homeNotFound' : 'member.homeError', true);
    }
  }
  window.addEventListener('message', event => {
    const viewer = $('homeViewer'), height = Number(event.data?.height);
    if (event.source !== viewer.contentWindow || event.origin !== location.origin || event.data?.type !== 'rangerbook-personal-viewer-height') return;
    if (Number.isFinite(height) && height >= 300 && height <= 9000) viewer.style.height = Math.ceil(height) + 'px';
    clearTimeout(quiet);
    quiet = setTimeout(settle, 500);
  });
  load();
})();
