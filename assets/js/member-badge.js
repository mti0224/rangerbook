/* A member's name and avatar. The icon stands before the name; every place that shows a nickname, comments included, uses this. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function shape(name, attributes) {
    const element = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }
  // YouTuber is held in addition to the member's role, so an admin can have it too.
  function icon(member) {
    if (!member?.youtuber) return null;
    const svg = shape('svg', {viewBox: '0 0 28 20', role: 'img', 'aria-label': 'YouTuber', 'data-member-badge': 'youtuber',
      style: 'width:1.4em;height:1em;margin-inline-end:.35em;vertical-align:-.12em;flex:none'});
    svg.append(shape('rect', {width: 28, height: 20, rx: 5.5, fill: '#f00'}), shape('path', {d: 'M11 5.6v8.8l7.6-4.4z', fill: '#fff'}));
    return svg;
  }
  // The name is always plain text, never markup.
  function show(target, name, member) {
    const badge = icon(member);
    target.replaceChildren(...(badge ? [badge, name] : [name]));
  }
  // Avatars are pictures the site already has, without the star badge other pages show.
  function avatar(img, code, enemy, failed) {
    const file = encodeURIComponent(code);
    img.onerror = () => {img.onerror = null; failed();};
    if (enemy) {
      // Skip the portrait lookup of site.js; only its fallback to the older image host applies.
      img.dataset.portraitFallbackCode = code; delete img.dataset.resourceFallbackTried;
      img.dataset.resourceFallbackSrc = 'https://rangers.lerico.net/res/' + file + '/' + file + '-thum.png';
      img.dataset.resourceUseRawSrc = 'true';
      img.src = 'https://res.warmycat.com/' + file + '/' + file + '-thum.png';
    } else img.src = 'https://res.warmycat.com/' + file + '/' + file + '-portrait.png';
  }
  window.RangerbookMemberBadge = {icon, show, avatar};
})();
