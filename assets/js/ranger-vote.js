/* Likes and dislikes in the head of the Ranger and equipment detail pages. One vote per member;
   a whole evolution chain counts as one Ranger. */
(() => {
  'use strict';
  const auth = window.RangerbookAuth;
  const root = location.pathname.startsWith('/rangerbook/') ? '/rangerbook/' : '/';
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const THUMB = 'M7 10v11H3V10h4Zm2 11h8.6a2 2 0 0 0 2-1.6l1.3-7A2 2 0 0 0 19 10h-5l.8-4.2A2.3 2.3 0 0 0 12.5 3L9 10v11Z';
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  function mount(head, kind, target) {
    if (!auth || !head || head.querySelector('.ranger-vote')) return;
    const box = element('div', 'ranger-vote');
    box.dataset.i18nIgnore = '';
    box.setAttribute('role', 'group');
    head.querySelector(':scope > div:not(.ranger-detail-image-wrap)').append(box);
    (async () => {
      await window.RangerbookI18n?.ready;
      await run(box, kind, target);
    })().catch(() => box.remove()); // Never leave buttons that cannot work.
  }

  async function run(box, kind, target) {
    const query = `kind=${kind}&target=${encodeURIComponent(target)}`;
    let state = null, busy = false;
    box.setAttribute('aria-label', t('voteTitle'));
    const status = element('p', 'ranger-vote-status');
    status.setAttribute('role', 'status');
    const buttons = [[1, 'voteLike', 'likes'], [-1, 'voteDislike', 'dislikes']].map(([value, key, field]) => {
      const node = element('button', value < 0 ? 'down' : 'up'), count = element('span', '', '–');
      node.type = 'button';
      node.title = t(key);
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', THUMB);
      icon.append(path);
      node.append(icon, count);
      node.addEventListener('click', () => choose(value));
      return {node, count, value, key, field};
    });
    box.append(...buttons.map(item => item.node), status);

    function render() {
      for (const {node, count, value, key, field} of buttons) {
        const total = state[field].toLocaleString('en-US');
        count.textContent = total;
        node.setAttribute('aria-label', `${t(key)} ${total}`);
        node.setAttribute('aria-pressed', String(state.vote === value));
      }
    }
    function say(text = '', link) {
      status.replaceChildren(text);
      if (!link) return;
      const anchor = element('a', '', t(link[1]));
      anchor.href = root + link[0];
      status.append(' ', anchor);
    }
    async function choose(value) {
      if (!state || busy) return;
      if (!state.canVote) return say(t(state.reason === 'login' ? 'voteNeedLogin' : 'voteDenied.' + state.reason),
        {login: ['login/', 'goLogin'], unbound: ['personal-teams/', 'commentGoBind']}[state.reason]);
      busy = true;
      say();
      try {
        // Pressing the chosen button again takes the vote back.
        state = await auth.api('/member/community/vote', {method: 'POST', body: JSON.stringify({kind, target, value: state.vote === value ? 0 : value})});
        render();
      } catch (error) {
        say(error.message || t('networkError'));
      } finally {
        busy = false;
      }
    }
    // Members get fresh numbers together with their own vote; visitors may get a minute-old copy from the browser cache.
    const user = await auth.ready();
    if (user.logged_in) state = await auth.api('/member/community/vote?' + query);
    else {
      const response = await fetch(`${auth.API_BASE}/public/community/votes?${query}`, {credentials: 'omit'});
      if (!response.ok) throw new Error('votes');
      state = {...await response.json(), vote: 0, canVote: false, reason: 'login'};
    }
    render();
  }

  window.RangerbookVote = {mount};
})();
