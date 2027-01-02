/* Comment review for administrators. Members are shown by nickname only, never by account. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth, panel = document.getElementById('adminCommentsPanel');
  if (!auth || !panel) return;
  const root = location.pathname.startsWith('/rangerbook/') ? '/rangerbook/' : '/';
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const format = (key, value) => window.RangerbookI18n?.format('member.' + key, [value]) || String(value);
  const dateLocale = () => ({jp: 'ja-JP', th: 'th-TH-u-ca-gregory', en: 'en-GB'})[window.RangerbookI18n?.locale] || 'zh-TW';
  const when = value => new Date(value).toLocaleString(dateLocale(), {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei'});
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const button = (label, className, click) => {
    const node = element('button', className, label);
    node.type = 'button';
    node.addEventListener('click', click);
    return node;
  };
  const VIEWS = [['waiting', 'commentViewWaiting'], ['published', 'commentViewPublished'], ['hidden', 'commentViewHidden'],
    ['suspended', 'commentViewSuspended'], ['words', 'commentViewWords']];
  let view = 'waiting', request = 0, busy = false, tabs, status, list;

  const api = path => auth.api('/admin/community/' + path);
  const post = (path, body = {}) => auth.api('/admin/community/' + path, {method: 'POST', body: JSON.stringify(body)});
  const say = (text = '', error = false) => {
    status.textContent = text;
    status.className = 'admin-message' + (error ? ' error' : '');
  };

  function build() {
    panel.append(element('h2', '', t('commentAdmin')), element('p', 'admin-muted', t('commentAdminIntro')));
    tabs = element('div', 'admin-tabs admin-comment-views');
    for (const [id, key] of VIEWS) {
      const tab = button(t(key), '', () => {view = id; load();});
      tab.dataset.view = id;
      tabs.append(tab);
    }
    status = element('p', 'admin-message');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    list = element('div', 'admin-comment-list');
    panel.append(tabs, status, list);
  }

  async function act(work) {
    if (busy) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    say(t('processing'));
    try {
      await work();
      busy = false;
      await load();
    } catch (error) {
      say(error.message, true);
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
    }
  }

  function reasons(item) {
    const out = [];
    if (item.status === 'reported') out.push(t('commentAutoHidden'));
    else if (item.reports) out.push(format('commentReports', item.reports));
    if (item.status === 'pending' && item.reason) {
      out.push(item.reason === 'link' ? t('commentReasonLink') : item.reason === 'abuse' ? t('commentReasonAbuse')
        : format('commentReasonWord', item.reason.slice(5)));
    }
    if (item.suspended) out.push(t('commentSuspended'));
    return out;
  }

  function comment(item) {
    const card = element('article', 'admin-comment'), head = element('header');
    card.dataset.commentId = item.id;
    const link = element('a', '', `${t('commentView')}：${item.target}`);
    link.href = root + ({ranger: 'ranger/ranger/?detail=', home: 'profile/?id='}[item.kind] || 'gear/?detail=') + encodeURIComponent(item.target);
    link.target = '_blank';
    link.rel = 'noopener';
    head.append(element('strong', '', item.nickname || t('nicknameNone')), element('time', 'admin-muted', when(item.createdAt)), link);
    for (const text of reasons(item)) head.append(element('span', 'admin-comment-reason', text));
    const actions = element('div', 'admin-actions');
    const moderate = (action, label, className = '') => button(label, className, () => act(() => post(`comments/${item.id}/moderate`, {action})));
    if (item.status !== 'published') actions.append(moderate('publish', t(item.status === 'pending' ? 'commentPublish' : 'commentRestore'), 'primary'));
    else if (item.reports) actions.append(moderate('publish', t('commentKeep'), 'primary'));
    if (item.status !== 'hidden') actions.append(moderate('hide', t('commentHide')));
    if (!item.suspended) {
      const days = element('select');
      days.setAttribute('aria-label', t('commentSuspendDays'));
      for (const value of [1, 7, 30, 0]) days.append(new Option(value ? format('commentDays', value) : t('commentForever'), value));
      days.value = '7';
      actions.append(days, button(t('commentSuspend'), 'danger', () => {
        const label = days.selectedOptions[0].textContent;
        if (window.confirm(`${t('commentSuspend')}：${item.nickname || t('nicknameNone')}（${label}）`)) act(() => post(`comments/${item.id}/suspend`, {days: Number(days.value)}));
      }));
    }
    card.append(head, element('p', 'admin-comment-body', item.body), actions);
    return card;
  }

  function suspension(item) {
    const card = element('article', 'admin-comment'), head = element('header'), actions = element('div', 'admin-actions');
    head.append(element('strong', '', item.nickname || t('nicknameNone')),
      element('span', 'admin-comment-reason', item.until ? format('commentUntil', when(item.until)) : t('commentForever')));
    actions.append(button(t('commentLift'), '', () => act(() => post(`suspensions/${encodeURIComponent(item.id)}/lift`))));
    card.append(head, actions);
    return card;
  }

  function words(items) {
    const form = element('form', 'admin-comment-word-form'), input = element('input'), actions = element('div', 'admin-actions');
    const add = element('button', 'primary', t('commentWordAdd'));
    add.type = 'submit';
    input.maxLength = 40;
    input.required = true;
    input.setAttribute('aria-label', t('commentWordAdd'));
    actions.append(add);
    form.append(input, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      act(() => post('words', {word: input.value}));
    });
    const chips = element('div', 'admin-comment-words');
    for (const word of items) {
      const chip = button(word + ' ×', 'admin-comment-word', () => act(() => post('words', {word, remove: true})));
      chip.setAttribute('aria-label', format('commentWordRemove', word));
      chips.append(chip);
    }
    return [element('p', 'admin-muted', t('commentWordsIntro')), form, chips];
  }

  async function load(before) {
    if (!auth.isAdmin()) return;
    await window.RangerbookI18n?.ready;
    if (!tabs) build();
    const id = ++request, shown = view;
    for (const tab of tabs.children) {
      tab.classList.toggle('active', tab.dataset.view === view);
      tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
    }
    say(t('processing'));
    try {
      const data = await api(shown === 'suspended' ? 'suspensions' : shown === 'words' ? 'words' : `comments?view=${shown}${before ? '&before=' + before : ''}`);
      if (id !== request || !auth.isAdmin()) return;
      const nodes = shown === 'words' ? words(data.items) : data.items.map(shown === 'suspended' ? suspension : comment);
      list.querySelector('.admin-comment-more')?.remove();
      if (before) list.append(...nodes); else list.replaceChildren(...nodes);
      if (!data.items.length && !before) list.append(element('p', 'admin-empty', t('commentNothing')));
      if (data.next) {
        const more = element('div', 'admin-actions admin-comment-more');
        more.append(button(t('commentMore'), '', () => load(data.next)));
        list.append(more);
      }
      if ('waiting' in data) tabs.firstChild.textContent = t('commentViewWaiting') + (data.waiting ? ` (${data.waiting})` : '');
      say();
    } catch (error) {
      if (id !== request) return;
      if (!before) list.replaceChildren();
      say(error.message, true);
    }
  }

  window.addEventListener('rangerbook:admin-comments-open', () => load());
  window.addEventListener('rangerbook:auth-changed', () => {
    if (!auth.isAdmin()) {++request; list?.replaceChildren();}
  });
})();
