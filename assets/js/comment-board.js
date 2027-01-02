/* Comments below the tabs of the Ranger and equipment detail pages, and on member homepages.
   Everything a member wrote is set as text, never as markup. */
(() => {
  'use strict';
  const LIMIT = 500;
  const auth = window.RangerbookAuth, badge = window.RangerbookMemberBadge;
  const root = location.pathname.startsWith('/rangerbook/') ? '/rangerbook/' : '/';
  const t = key => window.RangerbookI18n?.t('member.' + key, key) || key;
  const format = (key, value) => window.RangerbookI18n?.format('member.' + key, [value]) || String(value);
  // The homepage of a member. Without an ID (no nickname, or an older server) the name stays text.
  const homeOf = author => author.id ? root + 'profile/?id=' + encodeURIComponent(author.id) : '';
  const locale = () => window.RangerbookI18n?.locale || 'zh-Hant';
  const dateLocale = () => ({jp: 'ja-JP', th: 'th-TH-u-ca-gregory', en: 'en-GB'})[locale()] || 'zh-TW';
  const when = value => new Date(value).toLocaleString(dateLocale(), {dateStyle: 'medium', timeStyle: 'short'});
  const length = value => [...value.trim()].length;
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const button = (label, className, click) => {
    const node = element('button', className, label);
    node.type = 'button';
    if (click) node.addEventListener('click', click);
    return node;
  };

  // Marks the mentions the server found in a comment.
  function written(text, mentions = []) {
    const node = element('p', 'comment-body');
    if (!mentions.length) {
      node.textContent = text;
      return node;
    }
    const names = [...mentions].sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    node.append(...text.split(new RegExp(`(${names.join('|')})`, 'i')).map((part, index) => index % 2 ? element('span', 'comment-mention', part) : part));
    return node;
  }

  function face(author) {
    const box = element('div', 'comment-avatar'), empty = element('span', '', '?');
    empty.setAttribute('aria-hidden', 'true');
    box.append(empty);
    if (author.avatar) {
      const image = element('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      empty.hidden = true;
      badge.avatar(image, author.avatar, author.avatarKind === 'enemy', () => {image.remove(); empty.hidden = false;});
      box.append(image);
    }
    return box;
  }

  // Typing @ offers the members who wrote on this board. The text itself carries the mention.
  let pickers = 0;
  function picker(text, people) {
    const field = element('div', 'comment-field'), menu = element('div', 'comment-people');
    menu.id = 'commentPeople' + (++pickers);
    menu.hidden = true;
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', t('commentMention'));
    text.setAttribute('aria-autocomplete', 'list');
    text.setAttribute('aria-controls', menu.id);
    field.append(text, menu);
    let active = 0, start = 0, shown = [];
    const close = () => {
      menu.hidden = true;
      menu.replaceChildren();
      text.removeAttribute('aria-activedescendant');
    };
    const mark = index => {
      active = (index + menu.children.length) % menu.children.length;
      [...menu.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === active)));
      text.setAttribute('aria-activedescendant', menu.children[active].id);
      menu.children[active].scrollIntoView({block: 'nearest'});
    };
    const choose = person => {
      const end = text.selectionStart, before = text.value.slice(0, start), name = `@${person.nickname} `;
      text.value = before + name + text.value.slice(end).replace(/^ /, '');
      text.setSelectionRange(before.length + name.length, before.length + name.length);
      close();
      text.focus();
      text.dispatchEvent(new Event('input', {bubbles: true}));
    };
    const suggest = () => {
      const typed = text.selectionStart === text.selectionEnd && text.value.slice(0, text.selectionStart).match(/(?:^|[^A-Za-z0-9])[@＠]([^@＠\n]{0,16})$/);
      const query = typed && typed[1].toLowerCase();
      const found = typed ? people.filter(person => person.nickname.toLowerCase().includes(query)).slice(0, 30) : [];
      if (!found.length) return close();
      start = text.selectionStart - typed[1].length - 1;
      menu.replaceChildren(...found.map((person, index) => {
        const option = element('div', 'comment-person'), name = element('span');
        option.id = `${menu.id}-${index}`;
        option.setAttribute('role', 'option');
        badge.show(name, person.nickname, person);
        option.append(face(person), name);
        option.addEventListener('click', () => choose(person));
        return option;
      }));
      shown = found;
      menu.hidden = false;
      mark(0);
    };
    menu.addEventListener('mousedown', event => event.preventDefault()); // The text keeps the focus.
    text.addEventListener('input', suggest);
    text.addEventListener('click', suggest);
    text.addEventListener('blur', close);
    text.addEventListener('keydown', event => {
      if (menu.hidden || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'ArrowDown') mark(active + 1);
      else if (event.key === 'ArrowUp') mark(active - 1);
      else if (event.key === 'Enter' || event.key === 'Tab') choose(shown[active]);
      else if (event.key === 'Escape') close();
      else return;
      event.preventDefault();
    });
    return field;
  }

  // The inbox links to one comment.
  const wanted = () => location.hash.match(/^#comment-([\w-]+)$/)?.[1];

  function mount(after, kind, target) {
    if (!auth || !badge || !after || document.querySelector('.comment-board')) return;
    const board = element('section', 'comment-board');
    board.dataset.i18nIgnore = ''; // Neither the copy below nor what members wrote may be translated again.
    after.after(board);
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      (async () => {
        await window.RangerbookI18n?.ready;
        await run(board, kind, target);
      })().catch(() => board.remove());
    };
    if (wanted() || !('IntersectionObserver' in window)) return start();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      start();
    }, {rootMargin: '300px'});
    observer.observe(board);
  }

  async function run(board, kind, target) {
    const query = `kind=${kind}&target=${encodeURIComponent(target)}`;
    let items = [], next = null, total = 0, own = {canWrite: false, reason: 'login', mine: []}, open = null, busy = false;

    const title = element('h2', '', t('comments')), count = element('span', 'comment-count');
    title.id = 'commentBoardTitle';
    title.append(' ', count);
    board.setAttribute('aria-labelledby', title.id);
    const writer = element('div', 'comment-writer'), status = element('p', 'comment-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const list = element('div', 'comment-list'), footer = element('div', 'admin-actions comment-more');
    footer.append(button(t('commentMore'), '', () => act(() => load(next))));
    footer.hidden = true;
    board.append(title);
    board.append(writer, status, list, footer);
    const say = (text = '', error = false) => {
      status.textContent = text;
      status.classList.toggle('error', error);
    };

    // The shared list may come from the browser cache for a minute; a change of one's own asks again.
    async function load(before, fresh = false) {
      const response = await fetch(`${auth.API_BASE}/public/community/comments?${query}${before ? '&before=' + before : ''}`,
        {credentials: 'omit', cache: fresh ? 'reload' : 'default'});
      if (!response.ok) throw Object.assign(new Error(t('commentLoadError')), {status: response.status});
      const data = await response.json();
      items = before ? [...items, ...data.items] : data.items;
      ({next, total} = data);
      render();
    }
    async function loadOwn() {
      const user = await auth.ready();
      own = user.logged_in ? await auth.api('/member/community/board?' + query) : {canWrite: false, reason: 'login', mine: []};
    }
    async function act(work) {
      if (busy) return false;
      busy = true;
      board.setAttribute('aria-busy', 'true');
      say(t('processing'));
      try {
        say(await work() || '');
        return true;
      } catch (error) {
        say(error.message || t('networkError'), true);
        return false;
      } finally {
        busy = false;
        board.removeAttribute('aria-busy');
      }
    }
    async function refresh() {
      await loadOwn();
      renderWriter();
      await load(null, true);
    }
    const post = (path, body = {}) => auth.api('/member/community/comments' + path, {method: 'POST', body: JSON.stringify(body)});

    function editor(label, value, placeholder, submit, cancel) {
      const form = element('form', 'comment-form'), text = element('textarea'), tools = element('div', 'comment-tools');
      text.rows = 3;
      text.value = value;
      text.placeholder = placeholder;
      text.setAttribute('aria-label', placeholder);
      const people = own.people || [];
      const left = element('span', 'comment-length'), actions = element('div', 'admin-actions');
      const send = element('button', 'primary', label);
      send.type = 'submit';
      if (cancel) actions.append(button(t('commentCancel'), '', cancel));
      actions.append(send);
      const measure = () => {
        const used = length(text.value);
        left.textContent = `${used} / ${LIMIT}`;
        left.classList.toggle('error', used > LIMIT);
        send.disabled = !used || used > LIMIT;
      };
      text.addEventListener('input', measure);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (send.disabled) return;
        send.disabled = true;
        if (!await act(() => submit(text.value))) measure(); // Keep the text after a failure.
      });
      tools.append(left, actions);
      if (people.length) {
        const mention = button('@', 'comment-at', () => {
          const at = text.selectionStart, before = text.value.slice(0, at);
          const added = /[A-Za-z0-9]$/.test(before) ? ' @' : '@';
          text.focus();
          text.setRangeText(added, at, text.selectionEnd, 'end');
          text.dispatchEvent(new Event('input', {bubbles: true}));
        });
        mention.title = t('commentMention');
        mention.setAttribute('aria-label', t('commentMention'));
        mention.addEventListener('mousedown', event => event.preventDefault());
        left.before(mention);
      }
      form.append(people.length ? picker(text, people) : text, tools);
      measure();
      return form;
    }
    const write = parent => async body => {
      const result = await post('', {kind, target, body, locale: locale(), ...(parent ? {parent} : {})});
      open = null;
      await refresh();
      return t(result.status === 'pending' ? 'commentHeld' : 'commentPosted');
    };

    function renderWriter() {
      writer.replaceChildren();
      if (own.canWrite) {
        writer.append(editor(t('commentPost'), '', t(kind === 'home' ? 'homePlaceholder' : 'commentPlaceholder'), write(null)), element('p', 'comment-note', t('commentRules')));
        return;
      }
      const notice = element('p', 'comment-notice', own.reason === 'login' ? t('commentNeedLogin')
        : own.reason === 'suspended' && own.until ? format('commentSuspendedUntil', when(own.until)) : t('commentDenied.' + own.reason));
      const link = {login: ['login/', 'goLogin'], unbound: ['personal-teams/', 'commentGoBind'], nickname: ['settings/#community', 'commentGoNickname']}[own.reason];
      if (link) {
        const anchor = element('a', '', t(link[1]));
        anchor.href = root + link[0];
        notice.append(' ', anchor);
      }
      writer.append(notice);
    }

    function entry(item, parent) {
      const mine = own.mine.find(row => row.id === item.id), node = element('article', 'comment');
      node.dataset.commentId = item.id;
      if (item.removed && !mine) {
        node.classList.add('comment-removed');
        node.append(element('p', 'comment-body', t('commentRemoved')));
        return node;
      }
      const {author, body, createdAt, edited, mentions} = mine || item;
      const head = element('header'), name = element('strong'), time = element('time', '', when(createdAt));
      if (homeOf(author)) {
        const link = element('a', 'comment-author');
        link.href = homeOf(author);
        badge.show(link, author.nickname, author);
        name.append(link);
      } else badge.show(name, author.nickname || t('nicknameNone'), author);
      time.dateTime = createdAt;
      head.append(name, time);
      if (edited) head.append(element('span', 'comment-tag', t('commentEdited')));
      if (mine && mine.status !== 'published') head.append(element('span', 'comment-tag held', t(mine.status === 'pending' ? 'commentPending' : 'commentHidden')));
      const main = element('div', 'comment-main');
      main.append(head);
      node.append(face(author), main);
      if (open?.edit === item.id) {
        main.append(editor(t('commentSave'), body, t('commentPlaceholder'), async value => {
          const result = await post(`/${item.id}/edit`, {body: value});
          open = null;
          await refresh();
          return t(result.status === 'pending' ? 'commentHeld' : 'commentSaved');
        }, () => {open = null; render();}));
        return node;
      }
      main.append(written(body, mentions));
      const actions = element('div', 'comment-actions');
      if (own.canWrite && !parent && (!mine || mine.status === 'published')) actions.append(button(t('commentReply'), '', () => show({reply: item.id})));
      // Answers stay one level deep: answering an answer mentions its author.
      if (own.canWrite && parent && !mine && author.nickname) actions.append(button(t('commentReply'), '', () => show({reply: parent, text: `@${author.nickname} `})));
      if (own.canWrite && mine?.canEdit) actions.append(button(t('commentEdit'), '', () => show({edit: item.id})));
      if (mine) actions.append(button(t('commentDelete'), '', () => {
        if (window.confirm(t('commentDeleteConfirm'))) act(async () => {
          await post(`/${item.id}/delete`);
          await refresh();
          return t('commentDeleted');
        });
      }));
      else if (own.canWrite) actions.append(button(t('commentReport'), '', () => {
        if (window.confirm(t('commentReportConfirm'))) act(async () => {
          await post(`/${item.id}/report`);
          await load(null, true);
          return t('commentReported');
        });
      }));
      if (!mine && own.owner) actions.append(button(t('homeRemove'), '', () => {
        if (window.confirm(t('homeRemoveConfirm'))) act(async () => {
          await post(`/${item.id}/delete`);
          await refresh();
          return t('commentDeleted');
        });
      }));
      if (actions.children.length) main.append(actions);
      return node;
    }
    function show(state) {
      open = state;
      render();
      const text = list.querySelector('textarea');
      text?.focus();
      text?.setSelectionRange(text.value.length, text.value.length);
    }

    function render() {
      count.textContent = total ? `(${total})` : '';
      // Comments that only their author may see are added to the shared list.
      const shared = new Set(items.flatMap(item => [item, ...item.replies]).filter(item => !item.removed).map(item => item.id));
      const held = own.mine.filter(row => row.status !== 'published' && !shared.has(row.id));
      const threads = [...held.filter(row => !row.parent && !items.some(item => item.id === row.id)).map(row => ({...row, replies: []})), ...items];
      list.replaceChildren(...threads.map(item => {
        const thread = element('div', 'comment-thread');
        thread.append(entry(item));
        const replies = [...item.replies, ...held.filter(row => row.parent === item.id).reverse()];
        if (replies.length || open?.reply === item.id) {
          const nested = element('div', 'comment-replies');
          nested.append(...replies.map(reply => entry(reply, item.id)));
          if (open?.reply === item.id) nested.append(editor(t('commentReply'), open.text || '', t('commentReplyPlaceholder'), write(item.id), () => {open = null; render();}));
          thread.append(nested);
        }
        return thread;
      }));
      if (!threads.length) list.append(element('p', 'comment-empty', t('commentNone')));
      footer.hidden = !next;
    }

    const ownReady = loadOwn().catch(() => {own = {canWrite: false, reason: 'trial', mine: []};});
    async function first() {
      list.replaceChildren(element('p', 'comment-empty', t('processing')));
      try {
        await Promise.all([load(null), ownReady]);
      } catch (error) {
        if (error.status === 404) return board.remove(); // The server has no board for this page.
        const failure = element('div', 'admin-actions comment-more');
        failure.append(button(t('commentRetry'), '', first));
        list.replaceChildren(element('p', 'comment-empty', t('commentLoadError')), failure);
        return;
      }
      renderWriter();
      render();
      const id = wanted(), find = () => [...list.querySelectorAll('.comment')].find(node => node.dataset.commentId === id);
      if (!id) return;
      for (let page = 0; page < 10 && next && !find(); page++) await load(next).catch(() => {page = 10;});
      const node = find(), go = () => (find() || board).scrollIntoView({block: node ? 'center' : 'start'});
      node?.classList.add('comment-target');
      go();
      if (document.readyState !== 'complete') window.addEventListener('load', go, {once: true});
    }
    await first();
  }

  window.RangerbookCommentBoard = {mount};
})();
