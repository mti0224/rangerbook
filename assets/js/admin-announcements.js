/* Announcements to every member's inbox. For the owner only; the server checks the role again. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth, panel = document.getElementById('adminAnnouncementsPanel');
  if (!auth || !panel) return;
  const LANGUAGES = [['zh-Hant', '繁體中文'], ['en', 'English'], ['jp', '日本語'], ['th', 'ไทย']];
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const dateLocale = () => ({jp: 'ja-JP', th: 'th-TH-u-ca-gregory', en: 'en-GB'})[window.RangerbookI18n?.locale] || 'zh-TW';
  const when = value => new Date(value).toLocaleString(dateLocale(), {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei'});
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  let request = 0, busy = false, form, status, list;

  const say = (text = '', type = '') => {
    status.textContent = text;
    status.className = `admin-message ${type}`.trim();
  };

  function fields(language, required) {
    const title = element('label'), input = element('input'), body = element('label'), area = element('textarea');
    Object.assign(input, {type: 'text', name: 'title-' + language, maxLength: 80, autocomplete: 'off', required});
    Object.assign(area, {name: 'body-' + language, maxLength: 1000, required});
    title.append(element('span', '', t('announcementTitle')), input);
    body.append(element('span', '', t('announcementBody')), area);
    return [title, body];
  }

  function build() {
    form = element('form', 'admin-announcement-form');
    const more = element('details'), actions = element('div', 'admin-actions'), send = element('button', 'primary', t('announcementSend'));
    send.type = 'submit';
    actions.append(send);
    more.append(element('summary', '', t('announcementOther')), element('p', 'admin-muted', t('announcementOtherNote')));
    for (const [language, name] of LANGUAGES.slice(1)) {
      const group = element('fieldset');
      group.append(element('legend', '', name), ...fields(language, false));
      more.append(group);
    }
    form.append(element('h3', '', t('announcementNew')), ...fields('zh-Hant', true), more, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const texts = {};
      for (const [language] of LANGUAGES) {
        const title = form.elements['title-' + language].value, body = form.elements['body-' + language].value;
        if (title.trim() || body.trim()) texts[language] = {title, body};
      }
      if (busy || !window.confirm(`${t('announcementConfirm')}\n\n${texts['zh-Hant']?.title || ''}`)) return;
      act('', {texts}, 'announcementSent').then(sent => {if (sent) form.reset();});
    });
    status = element('p', 'admin-message');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    list = element('div', 'admin-comment-list');
    panel.append(element('h2', '', t('announcementAdmin')), element('p', 'admin-muted', t('announcementIntro')), form, status,
      element('h3', '', t('announcementList')), list);
  }

  async function act(path, body, done) {
    if (busy) return false;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    say(t('processing'));
    try {
      const data = await auth.api('/super-admin/announcements' + path, {method: 'POST', body: JSON.stringify(body)});
      ++request;
      show(data.items);
      say(t(done), 'success');
      return true;
    } catch (error) {
      say(error.message, 'error');
      return false;
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
    }
  }

  function card(item) {
    const node = element('article', 'admin-comment'), head = element('header'), actions = element('div', 'admin-actions');
    const remove = element('button', 'danger', t('announcementDelete')), text = item.texts['zh-Hant'];
    node.dataset.announcementId = item.id;
    head.append(element('strong', '', text.title), element('time', 'admin-muted', when(item.createdAt)),
      element('span', 'admin-muted', LANGUAGES.filter(([language]) => item.texts[language]).map(([, name]) => name).join(' / ')));
    remove.type = 'button';
    remove.addEventListener('click', () => {
      if (window.confirm(`${t('announcementDeleteConfirm')}\n\n${text.title}`)) act(`/${encodeURIComponent(item.id)}/delete`, {}, 'announcementDeleted');
    });
    actions.append(remove);
    node.append(head, element('p', 'admin-comment-body', text.body), actions);
    return node;
  }
  const show = items => list.replaceChildren(...(items.length ? items.map(card) : [element('p', 'admin-empty', t('announcementNone'))]));

  async function load() {
    if (!auth.isSuperAdmin()) return;
    await window.RangerbookI18n?.ready;
    if (!form) build();
    const id = ++request;
    say(t('processing'));
    try {
      const data = await auth.api('/super-admin/announcements');
      if (id !== request || !auth.isSuperAdmin()) return;
      show(data.items);
      say();
    } catch (error) {
      if (id === request) say(error.message, 'error');
    }
  }

  window.addEventListener('rangerbook:admin-announcements-open', load);
  window.addEventListener('rangerbook:auth-changed', () => {
    if (!auth.isSuperAdmin()) {++request; list?.replaceChildren();}
  });
})();
