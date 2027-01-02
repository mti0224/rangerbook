/* The signed-in member's inbox. Opening it marks what is shown as read. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth, $ = id => document.getElementById(id), list = $('inboxList');
  if (!auth || !list) return;
  const root = location.pathname.startsWith('/rangerbook/') ? '/rangerbook/' : '/';
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const dateLocale = () => ({jp: 'ja-JP', th: 'th-TH-u-ca-gregory', en: 'en-GB'})[window.RangerbookI18n?.locale] || 'zh-TW';
  const when = value => new Date(value).toLocaleString(dateLocale(), {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei'});
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  let request = 0, items = [];

  // The translation can arrive after this, so its key is set together with the text.
  function setStatus(key, error = false) {
    const status = $('inboxStatus');
    status.hidden = !key;
    status.className = 'admin-message' + (error ? ' error' : '');
    if (!key) return;
    status.dataset.i18n = key;
    status.textContent = window.RangerbookI18n?.t(key, status.textContent) || status.textContent;
  }

  function picture(author) {
    const box = element('div', 'inbox-icon');
    if (author) {
      const empty = element('span', '', '?');
      empty.setAttribute('aria-hidden', 'true');
      box.append(empty);
      if (author.avatar) {
        const img = element('img');
        img.alt = '';
        window.RangerbookMemberBadge.avatar(img, author.avatar, author.avatarKind === 'enemy', () => img.replaceWith(empty));
        empty.replaceWith(img);
      }
    } else {
      box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 10v4h3.5L15 18.5v-13L7.5 10z"/><path d="M18.2 9a4.2 4.2 0 0 1 0 6"/></svg>';
    }
    return box;
  }

  // Announcements are plain text; only their https addresses become links.
  function withLinks(target, text) {
    for (const part of text.split(/(https:\/\/[^\s<>"'，。、；：！？「」（）()]+)/)) {
      if (!part.startsWith('https://')) {target.append(part); continue;}
      const link = element('a', '', part);
      link.href = part;
      link.rel = 'noopener';
      target.append(link);
    }
  }

  function card(item) {
    const node = element('article', 'inbox-item'), main = element('div', 'inbox-main'), head = element('header');
    const title = element('h2'), body = element('p', 'inbox-body'), time = element('time', '', when(item.createdAt));
    time.dateTime = item.createdAt;
    main.append(head, title, body);
    if (item.type === 'announcement') {
      const text = item.texts[window.RangerbookI18n?.locale || 'zh-Hant'] || item.texts.en || item.texts['zh-Hant'];
      head.append(element('span', '', t('inboxAnnouncement')));
      title.textContent = text.title;
      withLinks(body, text.body);
    } else {
      const name = element('span'), [before, after] = t({reply: 'inboxReply', home: 'inboxHome'}[item.type] || 'inboxMention').split('%N1');
      window.RangerbookMemberBadge.show(name, item.author.nickname || t('nicknameNone'), item.author);
      title.append(before, name, after ?? '');
      body.textContent = item.excerpt;
      const view = element('p', 'inbox-view'), link = element('a', '', t('commentView'));
      link.href = root + ({ranger: 'ranger/ranger/?detail=', home: 'profile/?id='}[item.kind] || 'gear/?detail=') + encodeURIComponent(item.target) + (item.comment ? '#comment-' + item.comment : '');
      view.append(link);
      main.append(view);
    }
    head.append(time);
    if (item.unread) head.append(element('span', 'inbox-new', t('inboxNew')));
    node.append(picture(item.type === 'announcement' ? null : item.author), main);
    return node;
  }
  const draw = () => list.replaceChildren(...items.map(card));

  async function load(user) {
    const current = ++request, complete = user.logged_in && !user.must_change_password;
    items = [];
    draw();
    $('inboxLogin').hidden = Boolean(complete);
    if (!complete) return setStatus('member.loginRequired', true);
    setStatus('simulator.loading');
    try {
      const data = await auth.api('/member/inbox');
      await window.RangerbookI18n?.ready;
      if (current !== request) return;
      items = data.items;
      draw();
      setStatus(items.length ? '' : 'member.inboxEmpty');
      if (!items.some(item => item.unread)) return;
      // A failure only means that the items stay unread until the next visit.
      const result = await auth.api('/member/inbox/read', {method: 'POST', body: JSON.stringify(data.seen)}).catch(() => null);
      if (result && current === request) window.dispatchEvent(new CustomEvent('rangerbook:inbox-read', {detail: result.unread}));
    } catch (_) {
      if (current === request) setStatus('member.inboxError', true);
    }
  }
  window.addEventListener('rangerbook:locale-ready', draw);
  auth.ready().then(user => {
    load(user);
    // Signing out in the sidebar must remove the private items at once.
    window.addEventListener('rangerbook:auth-changed', event => load(event.detail));
  });
})();
