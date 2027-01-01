/* API keys of outside programs that read protected PvP data. For the owner only.
   The server sends a new key once; it stays on this page until the owner closes it and is never saved here. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth, panel = document.getElementById('adminApiKeysPanel');
  if (!auth || !panel) return;
  const SCOPES = [['usage', 'apiKeyScopeUsage'], ['history', 'apiKeyScopeHistory'], ['teams', 'apiKeyScopeTeams']];
  const EXAMPLES = {usage: 'usage.json', history: 'history/index.json', teams: 'player_teams.json'};
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const format = (key, ...values) => window.RangerbookI18n?.format('member.' + key, values) || values.join(' ');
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
    node.type = click ? 'button' : 'submit';
    if (click) node.addEventListener('click', click);
    return node;
  };
  const scopeNames = scopes => SCOPES.filter(([id]) => scopes.includes(id)).map(([, key]) => t(key)).join(['en', 'th'].includes(window.RangerbookI18n?.locale) ? ', ' : '、');
  let request = 0, busy = false, created, status, list, adding;

  const say = (text = '', type = '') => {
    status.textContent = text;
    status.className = `admin-message ${type}`.trim();
  };

  function accessFields(scopes, perMinute) {
    const group = element('fieldset', 'admin-api-key-scopes'), limit = element('label', 'admin-api-key-limit'), input = element('input');
    group.append(element('legend', '', t('apiKeyScopes')));
    for (const [id, key] of SCOPES) {
      const label = element('label'), box = element('input');
      box.type = 'checkbox';
      box.value = id;
      box.checked = scopes.includes(id);
      label.append(box, element('span', '', t(key)));
      group.append(label);
    }
    Object.assign(input, {type: 'number', min: 1, max: 600, step: 1, required: true, value: perMinute, inputMode: 'numeric'});
    limit.append(element('span', '', t('apiKeyLimit')), input);
    return {
      nodes: [group, limit],
      value: () => ({scopes: [...group.querySelectorAll('input:checked')].map(box => box.value), perMinute: Number(input.value)})
    };
  }

  async function act(work, done) {
    if (busy) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    say(t('processing'));
    try {
      const data = await work();
      ++request;
      show(data.items);
      say(done, 'success');
      return data;
    } catch (error) {
      say(error.message, 'error');
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
    }
  }
  const send = (path, body = {}) => auth.api('/super-admin/api-keys' + path, {method: 'POST', body: JSON.stringify(body)});

  function build() {
    const name = element('label', 'admin-api-key-name'), input = element('input'), form = element('form', 'admin-api-key-form');
    Object.assign(input, {type: 'text', maxLength: 40, required: true, autocomplete: 'off', placeholder: t('apiKeyNameHint')});
    name.append(element('span', '', t('apiKeyName')), input);
    const actions = element('div', 'admin-actions');
    actions.append(button(t('apiKeyAdd'), 'primary'));
    const access = adding = accessFields(['usage'], 10);
    form.append(element('h3', '', t('apiKeyNew')), name, ...access.nodes, actions);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const value = access.value();
      if (!value.scopes.length) return say(t('apiKeyScopesInvalid'), 'error');
      const data = await act(() => send('', {name: input.value, ...value}), t('apiKeyAdded'));
      if (!data) return;
      input.value = '';
      reveal(data.key, value);
    });
    created = element('div');
    status = element('p', 'admin-message');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    list = element('div', 'admin-api-key-list');
    panel.append(element('h2', '', t('apiKeyAdmin')), element('p', 'admin-muted', t('apiKeyIntro')), form, status, created,
      element('h3', '', t('apiKeyList')), list);
  }

  function reveal(key, {scopes, perMinute}) {
    const box = element('section', 'admin-api-key-created'), field = element('input'), actions = element('div', 'admin-actions');
    const urls = scopes.map(scope => 'https://pvp-data.warmycat.com/' + EXAMPLES[scope]).join('\n');
    const guide = [t('apiKeyGuideHeader'), 'X-API-Key: ' + key, '', t('apiKeyGuideUrls'), urls, '',
      format('apiKeyGuideLimit', perMinute), t('apiKeyGuideSafe')].join('\n');
    field.readOnly = true;
    field.value = key;
    field.setAttribute('aria-label', 'API Key');
    field.addEventListener('focus', () => field.select());
    const copy = text => navigator.clipboard.writeText(text).then(() => say(t('apiKeyCopied'), 'success'), () => {
      field.focus();
      say(t('apiKeyCopyFailed'), 'error');
    });
    actions.append(button(t('apiKeyCopy'), 'primary', () => copy(key)), button(t('apiKeyCopyGuide'), '', () => copy(guide)),
      button(t('apiKeySaved'), '', () => {created.replaceChildren(); say();}));
    box.append(element('strong', '', t('apiKeyOnce')), field, actions);
    created.replaceChildren(box);
    box.scrollIntoView({block: 'nearest'});
  }

  function card(item) {
    const node = element('article', 'admin-api-key'), head = element('header'), facts = element('dl'), actions = element('div', 'admin-actions');
    node.dataset.keyId = item.id;
    head.append(element('strong', '', item.name),
      element('span', 'admin-status-badge ' + (item.enabled ? 'approved' : 'rejected'), t(item.enabled ? 'apiKeyOn' : 'apiKeyOff')));
    for (const [label, value] of [[t('apiKeyScopes'), scopeNames(item.scopes)], [t('apiKeyLimit'), String(item.perMinute)],
      [t('apiKeyUse'), format('apiKeyUseCount', item.today, item.total)],
      [t('apiKeyLastUsed'), item.lastUsed ? when(item.lastUsed) : t('apiKeyNever')], [t('apiKeyCreated'), when(item.created)]]) {
      const pair = element('div');
      pair.append(element('dt', '', label), element('dd', '', value));
      facts.append(pair);
    }
    const path = '/' + encodeURIComponent(item.id);
    actions.append(
      button(t('apiKeyEdit'), '', () => edit(node, item, path)),
      button(t(item.enabled ? 'apiKeyDisable' : 'apiKeyEnable'), '', () =>
        act(() => send(path + '/state', {enabled: !item.enabled}), t(item.enabled ? 'apiKeyDisabled' : 'apiKeyEnabled'))),
      button(t('apiKeyDelete'), 'danger', () => {
        if (window.confirm(format('apiKeyDeleteConfirm', item.name))) act(() => send(path + '/delete'), t('apiKeyDeleted'));
      }));
    node.append(head, facts, actions);
    return node;
  }

  function edit(node, item, path) {
    const form = element('form', 'admin-api-key-form'), access = accessFields(item.scopes, item.perMinute), actions = element('div', 'admin-actions');
    actions.append(button(t('apiKeySave'), 'primary'), button(t('apiKeyCancel'), '', () => node.replaceWith(card(item))));
    form.append(...access.nodes, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = access.value();
      if (!value.scopes.length) return say(t('apiKeyScopesInvalid'), 'error');
      act(() => send(path + '/access', value), t('apiKeyChanged'));
    });
    node.replaceChildren(node.querySelector('header'), form);
    form.querySelector('input').focus();
  }

  function show(items) {
    list.replaceChildren(...items.map(card));
    if (!items.length) list.append(element('p', 'admin-empty', t('apiKeyNone')));
  }

  async function load() {
    if (!auth.isSuperAdmin()) return;
    await window.RangerbookI18n?.ready;
    if (!auth.isSuperAdmin()) return;
    if (!adding) build();
    const id = ++request;
    say(t('processing'));
    try {
      const data = await auth.api('/super-admin/api-keys');
      if (id !== request || !auth.isSuperAdmin()) return;
      show(data.items);
      say();
    } catch (error) {
      if (id === request) say(error.message, 'error');
    }
  }

  window.addEventListener('rangerbook:admin-api-keys-open', load);
  window.addEventListener('rangerbook:auth-changed', () => {
    if (auth.isSuperAdmin() || !adding) return;
    ++request;
    created.replaceChildren();
    list.replaceChildren();
  });
})();
