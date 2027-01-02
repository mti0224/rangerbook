// PNG exports share the pre-rendered portraits used by ordinary image tags.
window.RangerbookPortraitReady = import(new URL('ranger-portrait.js?v=20261231-res1', document.currentScript.src).href);
window.RangerbookPortraitReady.catch(error => console.warn('Portrait export unavailable', error));

(() => {
  if (window.RB_PRIVATE_PAGE) return;
  const GA_MEASUREMENT_ID = "G-RPSQY1WHPP";

  if (!window.gtag) {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(script);

    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID);
  }
})();

(() => {
  const LEGACY_RES_BASE = "https://rangers.lerico.net/res/";
  const PRIMARY_RES_BASE = "https://res.warmycat.com/";
  const OLD_PRIMARY_RES_BASE = "https://rangerbook.warmycat.com/res_from_emulator/";
  const ASSET_BASE = new URL('../', document.currentScript.src).href;

  function portraitCode(value) {
    try {
      const absolute = new URL(value, location.href).href;
      const path = stripLegacyPrefix(absolute).split('?')[0];
      return path.match(/^(u\d+[a-z]*(?:-[a-z0-9_-]+)?)\/\1-thum(?:-140)?\.png$/i)?.[1] || '';
    } catch { return ''; }
  }

  // The pre-rendered portrait in the folder of each Ranger, with or without the star badge.
  function cropUrl(code, star) {
    return PRIMARY_RES_BASE + encodeURIComponent(code) + '/' + encodeURIComponent(code) + (star ? '-portrait-star.png' : '-portrait.png');
  }

  function cropCode(value) {
    const url = String(value || '');
    return url.startsWith(PRIMARY_RES_BASE)
      ? url.slice(PRIMARY_RES_BASE.length).match(/^(u\d+[a-z]*(?:-[a-z0-9_-]+)?)\/\1-portrait(?:-star)?\.png$/i)?.[1] || '' : '';
  }

  function stripLegacyPrefix(absoluteUrl) {
    if (absoluteUrl.startsWith(LEGACY_RES_BASE)) return absoluteUrl.slice(LEGACY_RES_BASE.length);
    if (absoluteUrl.startsWith(OLD_PRIMARY_RES_BASE)) return absoluteUrl.slice(OLD_PRIMARY_RES_BASE.length);
    if (absoluteUrl.startsWith(PRIMARY_RES_BASE)) return absoluteUrl.slice(PRIMARY_RES_BASE.length);
    return "";
  }

  function normalizeResourcePath(path) {
    return String(path || "").replace(/^\/+/, "").replace(/^res_from_emulator\//, "");
  }

  function normalizeResourceUrl(value, img) {
    if (!value || typeof value !== "string") return value;
    try {
      const absoluteUrl = new URL(value, window.location.href).href;
      const resourcePath = stripLegacyPrefix(absoluteUrl);
      if (!resourcePath) return value;
      const code = portraitCode(absoluteUrl);
      if (code) {
        return cropUrl(code, !hasOwnStar(img));
      }
      return PRIMARY_RES_BASE + normalizeResourcePath(resourcePath);
    } catch {
      return value;
    }
  }

  // Show the original picture, framed like the pre-rendered portrait: object-view-box crops it
  // around the face, a mask rounds the corners and an SVG filter draws the star badge. The <img>
  // itself keeps the original file, so copying or saving it gives the uncropped picture.
  // Browsers without object-view-box, and pictures that fail to load, use the pre-rendered PNG.
  const FRAME_WIDTH = 114, FRAME_HEIGHT = 118, BADGE_HEIGHT = 20, BADGE_BOTTOM = 2;
  const canFrame = Boolean(window.CSS?.supports?.("object-view-box", "inset(calc(10% - 1px))") && window.navigator?.userAgentData);
  const siteFetch = window.fetch; // Some pages replace fetch later for their own data files.
  let frames = null, framesRequested = false, badgeLayer = null;

  function badgeFilter(name) {
    const id = "rb-portrait-" + name, ns = "http://www.w3.org/2000/svg";
    if (!badgeLayer) {
      badgeLayer = document.createElementNS(ns, "svg");
      badgeLayer.setAttribute("width", "0"); badgeLayer.setAttribute("height", "0");
      badgeLayer.setAttribute("aria-hidden", "true");
      badgeLayer.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
    }
    if (!badgeLayer.isConnected) (document.body || document.documentElement).append(badgeLayer);
    if (!badgeLayer.querySelector("#" + id)) {
      const node = (tag, attributes) => {
        const element = document.createElementNS(ns, tag);
        for (const key in attributes) element.setAttribute(key, attributes[key]);
        return element;
      };
      const filter = node("filter", {id, filterUnits: "objectBoundingBox", primitiveUnits: "objectBoundingBox", x: 0, y: 0, width: 1, height: 1, "color-interpolation-filters": "sRGB"});
      const merge = node("feMerge", {});
      merge.append(node("feMergeNode", {in: "SourceGraphic"}), node("feMergeNode", {in: "badge"}));
      filter.append(node("feImage", {
        href: ASSET_BASE + "star_layer/" + name + ".png", result: "badge", preserveAspectRatio: "xMidYMid meet",
        x: 0, width: 1, y: (FRAME_HEIGHT - BADGE_HEIGHT - BADGE_BOTTOM) / FRAME_HEIGHT, height: BADGE_HEIGHT / FRAME_HEIGHT
      }), merge);
      badgeLayer.append(filter);
    }
    return `url("#${id}")`;
  }

  function clearFrame(img) {
    if (!img.dataset.portraitFramed) return;
    delete img.dataset.portraitFramed;
    for (const name of ["object-view-box", "mask", "filter"]) img.style.removeProperty(name);
  }

  // Style the image as a framed portrait, or undo that for any other picture.
  function frame(img, code, badge) {
    const meta = frames?.[code];
    clearFrame(img);
    if (!meta) return false;
    const x = meta.faceCenter.x * 100, y = meta.faceCenter.y * 100, w = FRAME_WIDTH / 2 / meta.sizeRatio, h = FRAME_HEIGHT / 2 / meta.sizeRatio;
    img.style.setProperty("object-view-box", `inset(calc(${100 - y}% - ${h}px) calc(${100 - x}% - ${w}px) calc(${y}% - ${h}px) calc(${x}% - ${w}px))`);
    // The last two layers keep the padding and border of the image itself.
    img.style.setProperty("mask", `url("${ASSET_BASE}main_icon/portrait-frame.png") center / contain no-repeat content-box, linear-gradient(#000 0 0) border-box exclude, linear-gradient(#000 0 0) content-box`);
    if (badge && meta.star) img.style.setProperty("filter", badgeFilter(meta.star));
    img.dataset.portraitFramed = code;
    return true;
  }

  function hasOwnStar(img) {
    return Boolean(img?.parentElement?.querySelector(".pvp-player-unit-star"));
  }

  function originalPortraitUrl(code) {
    return PRIMARY_RES_BASE + encodeURIComponent(code) + "/" + encodeURIComponent(code) + "-thum.png";
  }

  // The address to load for an image, after framing it when it is a Ranger portrait.
  function routeImage(img, value) {
    const code = portraitCode(value);
    if (code) loadFrames();
    if (code && frame(img, code, !hasOwnStar(img))) return originalPortraitUrl(code);
    clearFrame(img);
    return normalizeResourceUrl(value, img);
  }

  // Portraits set before the frame data arrived show the pre-rendered PNG until the original is ready.
  function upgradePortrait(img) {
    const src = img.getAttribute("src"), code = img.dataset.resourcePrimarySrc === src ? cropCode(src) : "";
    if (!code || !frames[code] || img.dataset.portraitFallbackCode) return;
    const show = () => {
      if (img.getAttribute("src") !== src || !frame(img, code, !hasOwnStar(img))) return;
      img.dataset.resourcePrimarySrc = originalPortraitUrl(code);
      setImageSrcRaw(img, originalPortraitUrl(code));
    };
    if (!img.complete || !img.naturalWidth) return show();
    const loader = new Image();
    loader.onload = show;
    setImageSrcRaw(loader, originalPortraitUrl(code));
  }

  // Pages about Rangers and teams download the frame data at once, other pages when they first show a Ranger.
  function loadFrames() {
    if (!canFrame || framesRequested) return;
    framesRequested = true;
    siteFetch(new URL("../res/v2/fast/ranger-portraits.json", ASSET_BASE)).then(response => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then(data => {
      frames = data.units;
      document.querySelectorAll("img").forEach(upgradePortrait);
    }).catch(error => console.warn("Portrait frames unavailable", error));
  }

  if (/\/(?:ranger|gear|pvp|guildwar|personal-teams|team-simulator)\//.test(window.location.pathname || "")) loadFrames();

  function legacyResourceUrl(value) {
    if (!value || typeof value !== "string" || cropCode(value)) return "";
    try {
      const absoluteUrl = new URL(value, window.location.href).href;
      if (absoluteUrl.startsWith(LEGACY_RES_BASE)) return absoluteUrl;
      const resourcePath = stripLegacyPrefix(absoluteUrl);
      if (!resourcePath) return "";
      return LEGACY_RES_BASE + normalizeResourcePath(resourcePath);
    } catch {
      return "";
    }
  }

  const srcDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  const nativeSetAttribute = Element.prototype.setAttribute;

  function setImageSrcRaw(img, value) {
    if (srcDescriptor?.set) {
      srcDescriptor.set.call(img, value);
      return;
    }
    nativeSetAttribute.call(img, "src", value);
  }

  function patchImage(img) {
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.resourceFallbackTried === "true") return;
    const currentSrc = img.getAttribute("src");
    if (portraitCode(currentSrc) === img.dataset.portraitFallbackCode) return;
    const fallbackSrc = legacyResourceUrl(currentSrc || img.src);
    if (!fallbackSrc) return;
    const primarySrc = routeImage(img, currentSrc || img.src);
    if (!primarySrc || primarySrc === currentSrc) return;
    img.dataset.resourceFallbackSrc = fallbackSrc;
    img.dataset.resourcePrimarySrc = primarySrc;
    nativeSetAttribute.call(img, "src", primarySrc);
  }

  if (srcDescriptor?.set && srcDescriptor?.get) {
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      configurable: true,
      enumerable: srcDescriptor.enumerable,
      get() {
        return srcDescriptor.get.call(this);
      },
      set(value) {
        if (this.dataset.resourceUseRawSrc === "true") {
          delete this.dataset.resourceUseRawSrc;
          clearFrame(this);
          return srcDescriptor.set.call(this, value);
        }
        delete this.dataset.portraitFallbackCode;
        delete this.dataset.resourceFallbackTried;
        const fallbackSrc = legacyResourceUrl(value);
        if (fallbackSrc) {
          this.dataset.resourceFallbackSrc = fallbackSrc;
          this.dataset.resourcePrimarySrc = routeImage(this, value);
          return srcDescriptor.set.call(this, this.dataset.resourcePrimarySrc);
        }
        clearFrame(this);
        return srcDescriptor.set.call(this, value);
      }
    });
  }

  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLImageElement && String(name).toLowerCase() === "src") {
      if (this.dataset.resourceUseRawSrc === "true") {
        delete this.dataset.resourceUseRawSrc;
        return nativeSetAttribute.call(this, name, value);
      }
      delete this.dataset.portraitFallbackCode;
      delete this.dataset.resourceFallbackTried;
      const fallbackSrc = legacyResourceUrl(String(value));
      if (fallbackSrc) {
        this.dataset.resourceFallbackSrc = fallbackSrc;
        this.dataset.resourcePrimarySrc = routeImage(this, String(value));
        return nativeSetAttribute.call(this, name, this.dataset.resourcePrimarySrc);
      }
      clearFrame(this);
    }
    return nativeSetAttribute.call(this, name, value);
  };

  document.addEventListener("error", (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    // An original that cannot load is replaced by the pre-rendered portrait.
    const framed = img.dataset.portraitFramed;
    if (framed) {
      clearFrame(img);
      setImageSrcRaw(img, cropUrl(framed, !hasOwnStar(img)));
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      return;
    }
    // A missing pre-rendered asset must never remove the page's original IMG.
    // Try the original primary image first, then the existing legacy fallback.
    const code = cropCode(img.src);
    if (code) {
      img.dataset.portraitFallbackCode = code;
      delete img.dataset.resourceFallbackTried;
      img.dataset.resourceFallbackSrc = LEGACY_RES_BASE + code + '/' + code + '-thum.png';
      setImageSrcRaw(img, PRIMARY_RES_BASE + code + '/' + code + '-thum.png');
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
      return;
    }
    const fallbackSrc = img.dataset.resourceFallbackSrc;
    if (!fallbackSrc || img.dataset.resourceFallbackTried === "true") return;
    img.dataset.resourceFallbackTried = "true";
    setImageSrcRaw(img, fallbackSrc);
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
  }, true);

  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node instanceof HTMLImageElement) patchImage(node);
        if (node instanceof Element) node.querySelectorAll?.("img").forEach(patchImage);
      });
      if (mutation.type === "attributes" && mutation.target instanceof HTMLImageElement) {
        patchImage(mutation.target);
      }
    });
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"]
  });

  document.querySelectorAll("img").forEach(patchImage);
})();

(() => {
  function normalizedPath() {
    return window.location.pathname.replace(/^\/rangerbook(?=\/)/, "");
  }

  function detailRequested(path, basePattern) {
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get("detail")) || basePattern.test(path);
  }

  function elementText(selector) {
    return document.querySelector(selector)?.textContent?.trim() || "";
  }

  function stageNumber(value) {
    const match = String(value || "").match(/\d+/);
    return match ? match[0] : "";
  }

  function labyrinthStageKey(value) {
    const match = String(value || "").match(/(\d+)\s*[-－–—]\s*(\d+)/);
    return match ? `${match[1]}-${match[2]}` : "";
  }

  const titleText = (key,args,fallback) => window.RangerbookI18n?.format("site.title."+key,args,fallback) || fallback;

  function desiredDetailTitle() {
    const path = normalizedPath();

    if (detailRequested(path, /^\/ranger\/ranger\/[^/]+\/?$/)) {
      const name = elementText("#rangerModalTitle");
      if (name) return titleText("ranger",[name],`${name}｜角色詳細資料`);
    }

    if (detailRequested(path, /^\/gear\/[^/]+\/?$/)) {
      const name = elementText("#gearModalTitle");
      if (name) return titleText("gear",[name],`${name}｜裝備詳細資料`);
    }

    if (path.startsWith("/mainstage/hard/stage")) {
      const detail = document.getElementById("hsStageDetail");
      const no = stageNumber(elementText("#hsStageTitle"));
      if (detail && !detail.hidden && no) return titleText("hard",[no],`第${no}關｜困難關卡資訊`);
    }

    if (path.startsWith("/mainstage/extreme/stage")) {
      const detail = document.getElementById("hsStageDetail");
      const no = stageNumber(elementText("#hsStageTitle"));
      if (detail && !detail.hidden && no) return titleText("extreme",[no],`第${no}關｜極限關卡資訊`);
    }

    if (path.startsWith("/endless/stage")) {
      const detail = document.getElementById("endlessStageDetail");
      const no = stageNumber(elementText("#endlessStageTitle"));
      if (detail && !detail.hidden && no) return titleText("endless",[no],`第${no}層｜無限之塔關卡資訊`);
    }

    if (path.startsWith("/labyrinth/stage")) {
      const detail = document.getElementById("labyrinthStageDetail");
      const key = labyrinthStageKey(elementText("#labyrinthStageTitle"));
      if (detail && !detail.hidden && key) return titleText("labyrinth",[key],`關卡${key}｜迷宮關卡資訊`);
    }

    return "";
  }

  function updateDetailTitle() {
    // The HTML title getter collapses whitespace. Official names can contain
    // newlines; compare the same normalized value to avoid an observer loop.
    const title = desiredDetailTitle().replace(/\s+/g, " ").trim();
    if (title && document.title !== title) document.title = title;
  }

  const observer = new MutationObserver(updateDetailTitle);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden"]
  });

  document.addEventListener("DOMContentLoaded", updateDetailTitle);
  document.addEventListener("rangerbook:gear-rendered", updateDetailTitle);
  window.addEventListener("rangerbook:locale-ready", updateDetailTitle);
  requestAnimationFrame(updateDetailTitle);
})();

(() => {
  const mount = document.getElementById("site-header");
  if (!mount) return;

  const THEME_KEY = "rangerbook-theme";
  const basePrefix = window.location.pathname.includes("/rangerbook/") ? "/rangerbook/" : "/";
  const rootPrefix = basePrefix;
  // Inline so the colour follows the theme through CSS.
  const SETTINGS_ICON = `<svg class="site-settings-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9.74 4.66Q10.48 4.35 10.53 3.55L10.59 2.69Q10.64 1.89 11.44 1.89L12.56 1.89Q13.36 1.89 13.41 2.69L13.47 3.55Q13.52 4.35 14.26 4.66L15.59 5.21Q16.33 5.51 16.94 4.99L17.59 4.42Q18.19 3.89 18.75 4.46L19.54 5.25Q20.11 5.81 19.58 6.41L19.01 7.06Q18.49 7.67 18.79 8.41L19.34 9.74Q19.65 10.48 20.45 10.53L21.31 10.59Q22.11 10.64 22.11 11.44L22.11 12.56Q22.11 13.36 21.31 13.41L20.45 13.47Q19.65 13.52 19.34 14.26L18.79 15.59Q18.49 16.33 19.01 16.94L19.58 17.59Q20.11 18.19 19.54 18.75L18.75 19.54Q18.19 20.11 17.59 19.58L16.94 19.01Q16.33 18.49 15.59 18.79L14.26 19.34Q13.52 19.65 13.47 20.45L13.41 21.31Q13.36 22.11 12.56 22.11L11.44 22.11Q10.64 22.11 10.59 21.31L10.53 20.45Q10.48 19.65 9.74 19.34L8.41 18.79Q7.67 18.49 7.06 19.01L6.41 19.58Q5.81 20.11 5.25 19.54L4.46 18.75Q3.89 18.19 4.42 17.59L4.99 16.94Q5.51 16.33 5.21 15.59L4.66 14.26Q4.35 13.52 3.55 13.47L2.69 13.41Q1.89 13.36 1.89 12.56L1.89 11.44Q1.89 10.64 2.69 10.59L3.55 10.53Q4.35 10.48 4.66 9.74L5.21 8.41Q5.51 7.67 4.99 7.06L4.42 6.41Q3.89 5.81 4.46 5.25L5.25 4.46Q5.81 3.89 6.41 4.42L7.06 4.99Q7.67 5.51 8.41 5.21Z"/><circle cx="12" cy="12" r="3"/></svg>`;

  const INBOX_ICON = `<svg class="site-settings-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false"><rect x="2.8" y="5" width="18.4" height="14" rx="2.2"/><path d="M3.4 6.6L12 13.2L20.6 6.6"/></svg>`;

  function ensureSiteIcon() {
    const iconHref = `${rootPrefix}assets/main_icon/icon.png`;
    let icon = document.querySelector('link[rel="icon"]');
    if (!icon) {
      icon = document.createElement("link");
      icon.rel = "icon";
      document.head.appendChild(icon);
    }
    icon.type = "image/png";
    icon.href = iconHref;
  }

  function loadStylesheet(filename, version) {
    if (document.querySelector(`link[href*="${filename}"]`)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `${rootPrefix}assets/css/${filename}?v=${version}`;
    document.head.appendChild(link);
  }

  function getStoredTheme() {
    let stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (_) {}
    if (stored === "light" || stored === "dark") return stored;
    return "light";
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
    const text = theme === "dark" ? "深色模式" : "淺色模式";
    document.querySelectorAll(".theme-current-mode").forEach((el) => { el.textContent = text; });
  }

  ensureSiteIcon();
  applyTheme(getStoredTheme());

  loadStylesheet("header-responsive.css", "20261225-hover1");
  loadStylesheet("mobile-interaction-fix.css", "20261225-modal1");
  loadStylesheet("theme-toggle.css", "20270101-inbox1");
  loadStylesheet("game-tech.css", "20261225-modal1");
  loadStylesheet("game-tech-controls.css", "20261225-modal1");
  loadStylesheet("sidebar-drawer.css", "20261225-hover1");

  mount.innerHTML = `
    <header class="site-header nav-collapsed">
      <div class="header-inner header-inner-left">
        <button class="site-menu-toggle" type="button" aria-label="開啟選單" aria-expanded="false">
          <span></span><span></span><span></span>
        </button>
        <a class="site-home-link" href="${rootPrefix}" data-i18n="nav.home">首頁</a>
        <nav class="site-nav" aria-label="主要導覽">
          <a href="${rootPrefix}ranger/" data-i18n="nav.rangers">Rangers</a>
          <a href="${rootPrefix}pvp/" data-i18n="nav.pvp">PvP</a>
          <a href="${rootPrefix}guildwar/" data-i18n="nav.guildwar">公會</a>
          <a href="${rootPrefix}gear/" data-i18n="nav.gear">裝備</a>
          <a href="${rootPrefix}mainstage/" data-i18n="nav.mainstage">主要關卡</a>
          <a href="${rootPrefix}endless/" data-i18n="nav.endless">無限之塔</a>
          <a href="${rootPrefix}eventStageEnemy/" data-i18n="nav.event">活動關卡</a>
          <a href="${rootPrefix}adventEnemy/" data-i18n="nav.advent">降臨關卡</a>
          <a href="${rootPrefix}labyrinth/" data-i18n="nav.labyrinth">迷宮</a>
          <a href="${rootPrefix}ability/" data-i18n="nav.ability">能力</a>
          <a href="${rootPrefix}about/" data-i18n="nav.about">關於本站</a>
          <a href="${rootPrefix}sponsor/" data-i18n="nav.sponsor">贊助</a>
        </nav>
        <div class="site-actions">
          <a class="site-settings site-settings-toggle site-inbox" href="${rootPrefix}inbox/" aria-label="收件夾" data-i18n-aria-label="member.inbox" hidden>
            ${INBOX_ICON}
          </a>
          <a class="site-settings site-settings-toggle" href="${rootPrefix}settings/" aria-label="開啟設定" data-i18n-aria-label="settings.open" title="設定">
            ${SETTINGS_ICON}
          </a>
        </div>
      </div>
    </header>
  `;

  const header = mount.querySelector(".site-header");
  const inner = mount.querySelector(".header-inner");
  const nav = mount.querySelector(".site-nav");
  const homeLink = mount.querySelector(".site-home-link");
  const toggle = mount.querySelector(".site-menu-toggle");
  if (!window.RangerbookI18n && !document.querySelector("script[data-rangerbook-i18n]")) {
    const script = document.createElement("script");
    script.dataset.rangerbookI18n = "true";
    script.src = rootPrefix + "assets/js/i18n.js?v=20261226-select1";
    document.head.appendChild(script);
  }

  // Presentation shell only: clone public links, do not touch authentication.
  // Protected shortcuts stay hidden until the existing session confirms a role.
  const gtSidebar = document.createElement("aside");
  gtSidebar.className = "gt-sidebar";
  gtSidebar.id = "gt-site-drawer";
  gtSidebar.tabIndex = -1;
  gtSidebar.setAttribute("aria-label", "資料站功能導覽");
  const gtBrand = document.createElement("a");
  gtBrand.className = "gt-brand";
  gtBrand.href = rootPrefix;
  const gtLogo = document.createElement("img");
  gtLogo.src = rootPrefix + "assets/main_icon/icon.png";
  gtLogo.alt = "";
  const gtBrandTitle = document.createElement("span");
  const gtBrandName = document.createElement("strong");
  gtBrandName.textContent = "DATABASE";
  const gtBrandDescription = document.createElement("small");
  gtBrandDescription.textContent = "LINE Rangers 資料站";
  gtBrandTitle.append(gtBrandName, gtBrandDescription);
  gtBrand.append(gtLogo, gtBrandTitle);
  const gtDrawerTop = document.createElement("div");
  gtDrawerTop.className = "gt-drawer-top";
  const gtDrawerClose = document.createElement("button");
  gtDrawerClose.className = "gt-drawer-close";
  gtDrawerClose.type = "button";
  gtDrawerClose.textContent = "×";
  gtDrawerClose.setAttribute("aria-label", "關閉選單");
  gtDrawerTop.append(gtBrand, gtDrawerClose);
  const gtLabel = document.createElement("div");
  gtLabel.className = "gt-sidebar-label";
  gtLabel.textContent = "資料查詢";
  const gtNav = nav.cloneNode(true);
  gtNav.className = "gt-sidebar-nav";
  gtNav.setAttribute("aria-label", "資料站主要連結");
  const gtPath = window.location.pathname.replace(/\/index\.html$/, "/");
  // Parent items are disclosure buttons; only their child links navigate.
  const hubChildren = {
    rangers: [
      ["ranger/ranger/", "ranger.title", "Rangers數據"],
      ["ranger/compare/", "ranger.hub.compare", "Rangers比對"],
      ["ranger/stats/", "ranger.hub.stats", "統計資料"],
      ["ranger/ranking/", "ranger.hub.rank", "數據排名"]
    ],
    pvp: [
      ["pvp/leaderboard/", "copy.leaderboard", "排行榜"],
      ["pvp/usage/", "copy.ranger.usage", "角色使用率"],
      ["pvp/gear-usage/", "nav.gearUsage", "裝備使用率"],
      ["pvp/usage-history/", "copy.ranger.usage.history", "角色使用率變化"],
      ["pvp/search/", "copy.player.team.search", "查詢玩家隊伍", ["youtuber", "super_admin"]]
    ],
    guildwar: [
      ["guildwar/ranking/", "copy.guild.rankings", "公會排名"],
      ["guildwar/usage/", "copy.ranger.usage", "角色使用率", ["admin", "super_admin"]]
    ],
    mainstage: [
      ["mainstage/hard/", "copy.hard.mode", "困難模式"],
      ["mainstage/extreme/", "copy.extreme.mode", "極限模式"]
    ],
    endless: [
      ["endless/enemy/", "copy.enemy.details", "敵人資訊"],
      ["endless/stage/", "copy.stage.details", "關卡資訊"]
    ],
    labyrinth: [
      ["labyrinth/enemy/", "copy.enemy.details", "敵人資訊"],
      ["labyrinth/stage/", "copy.stage.details", "關卡資訊"],
      ["labyrinth/artifact/", "copy.artifact.details", "遺物資訊"]
    ]
  };
  const gtGroups = [];
  const gtProtectedLinks = [];
  function expandGroup(selected) {
    gtGroups.forEach(({ group, link, panel }) => {
      const open = group === selected;
      group.classList.toggle("gt-nav-expanded", open);
      link.setAttribute("aria-expanded", String(open));
      panel.inert = !open;
      panel.setAttribute("aria-hidden", String(!open));
    });
  }
  [...gtNav.children].forEach(sourceLink => {
    const key = sourceLink.dataset.i18n?.replace(/^nav\./, "");
    const children = hubChildren[key];
    if (!children) return;
    const link = document.createElement("button");
    link.type = "button";
    link.className = sourceLink.className;
    link.dataset.i18n = sourceLink.dataset.i18n;
    link.append(...sourceLink.childNodes);
    const hubPath = new URL(sourceLink.href, window.location.href).pathname;
    const group = document.createElement("div");
    group.className = "gt-nav-group";
    const panel = document.createElement("div");
    panel.className = "gt-nav-submenu";
    panel.id = `gt-submenu-${key}`;
    panel.inert = true;
    panel.setAttribute("aria-hidden", "true");
    const content = document.createElement("div");
    content.className = "gt-nav-submenu-content";
    children.forEach(([path, translationKey, label, roles]) => {
      const child = document.createElement("a");
      child.href = rootPrefix + path;
      child.dataset.i18n = translationKey;
      child.textContent = label;
      if (roles) {
        child.hidden = true;
        gtProtectedLinks.push({ link: child, roles });
      }
      content.append(child);
    });
    panel.append(content);
    link.classList.add("gt-nav-hub");
    link.setAttribute("aria-expanded", "false");
    link.setAttribute("aria-controls", panel.id);
    sourceLink.replaceWith(group);
    group.append(link, panel);
    gtGroups.push({ group, link, panel });
    if (gtPath.startsWith(hubPath)) {
      link.setAttribute("aria-current", gtPath === hubPath ? "page" : "location");
    }
    link.addEventListener("click", () => {
      expandGroup(group.classList.contains("gt-nav-expanded") ? null : group);
    });
  });
  gtNav.querySelectorAll("a").forEach((a) => {
    const target = new URL(a.href, window.location.href).pathname;
    const targetPath = target.endsWith("/") ? target : target + "/";
    const isCurrent = targetPath === rootPrefix
      ? gtPath === rootPrefix
      : gtPath.startsWith(targetPath);
    if (isCurrent) {
      a.setAttribute("aria-current", gtPath === targetPath ? "page" : "location");
      const group = a.closest(".gt-nav-group");
      // Restore context on a child page, but a hub itself starts collapsed.
      if (group && !a.classList.contains("gt-nav-hub")) expandGroup(group);
    }
  });
  const navItems = new Map([...gtNav.children].map(item => {
    const key = (item.dataset.i18n || item.firstElementChild.dataset.i18n).slice(4);
    return [key, item];
  }));
  const moreSection = document.createElement("div");
  moreSection.className = "gt-user-navigation";
  const moreLabel = document.createElement("div");
  moreLabel.className = "gt-sidebar-label";
  moreLabel.dataset.i18n = "nav.moreSection";
  moreLabel.textContent = "更多";
  moreSection.append(moreLabel, navItems.get("about"), navItems.get("sponsor"));

  const extraQueries = document.createElement("div");
  extraQueries.id = "gt-extra-queries";
  extraQueries.hidden = true;
  const primaryKeys = ["rangers", "gear", "pvp", "ability"];
  const primaryItems = primaryKeys.map(key => navItems.get(key));
  extraQueries.append(...[...gtNav.children].filter(item => !primaryItems.includes(item)));
  gtNav.append(...primaryItems);
  const moreButton = document.createElement("button");
  moreButton.type = "button";
  moreButton.className = "gt-nav-hub";
  moreButton.dataset.i18n = "nav.moreQueries";
  moreButton.textContent = "更多...";
  moreButton.setAttribute("aria-controls", extraQueries.id);
  moreButton.setAttribute("aria-expanded", "false");
  moreButton.addEventListener("click", () => {
    extraQueries.hidden = !extraQueries.hidden;
    moreButton.setAttribute("aria-expanded", String(!extraQueries.hidden));
  });
  gtNav.append(moreButton, extraQueries);
  const gtFoot = document.createElement("div");
  gtFoot.className = "gt-sidebar-bottom";
  const gtFootCaption = document.createElement("span");
  gtFootCaption.textContent = "GAME DATA / RANGERBOOK";
  const gtAdminLink = document.createElement("a");
  gtAdminLink.className = "gt-sidebar-admin-entry";
  gtAdminLink.href = rootPrefix + "admin/";
  gtAdminLink.textContent = "管理員頁面";
  gtAdminLink.dataset.i18n = "nav.admin";
  gtAdminLink.hidden = true;
  if (gtPath.startsWith(rootPrefix + "admin/")) {
    gtAdminLink.setAttribute("aria-current", "page");
  }
  const gtUserGroup = document.createElement("div");
  gtUserGroup.className = "gt-user-navigation";
  const gtUserLabel = document.createElement("div");
  gtUserLabel.className = "gt-sidebar-label";
  gtUserLabel.dataset.i18n = "member.user";
  gtUserLabel.textContent = "個人頁面";
  gtUserGroup.append(gtUserLabel);
  const profileLink = document.createElement("a");
  profileLink.href = rootPrefix + "login/";
  profileLink.dataset.i18n = "nav.profile";
  profileLink.textContent = "主頁";
  // Another player's homepage is not this member's own page.
  if (gtPath.startsWith(rootPrefix + "profile/") && !new URLSearchParams(window.location.search).get("id")) profileLink.setAttribute("aria-current", "page");
  gtUserGroup.append(profileLink);
  const teamLink = document.createElement("a");
  teamLink.href = rootPrefix + "login/";
  teamLink.dataset.i18n = "nav.teamAnalysis";
  teamLink.textContent = "隊伍分析";
  if (gtPath.startsWith(rootPrefix + "personal-teams/")) teamLink.setAttribute("aria-current", "page");
  gtUserGroup.append(teamLink);
  const simulatorLink = document.createElement("a");
  simulatorLink.href = rootPrefix + "login/";
  simulatorLink.dataset.i18n = "nav.teamSimulator";
  simulatorLink.textContent = "隊伍模擬";
  if (gtPath.startsWith(rootPrefix + "team-simulator/")) simulatorLink.setAttribute("aria-current", "page");
  gtUserGroup.append(simulatorLink);
  const pvpRecordLink = document.createElement("a");
  pvpRecordLink.href = rootPrefix + "login/";
  pvpRecordLink.dataset.i18n = "nav.pvpRecord";
  pvpRecordLink.textContent = "歷史PvP結算";
  if (gtPath.startsWith(rootPrefix + "personal-pvp-history/")) pvpRecordLink.setAttribute("aria-current", "page");
  gtUserGroup.append(pvpRecordLink);
  const tierListLink = document.createElement("a");
  tierListLink.href = rootPrefix + "tier-list/";
  tierListLink.dataset.i18n = "nav.tierList";
  tierListLink.textContent = "強度表製作";
  tierListLink.hidden = true;
  if (gtPath.startsWith(rootPrefix + "tier-list/")) tierListLink.setAttribute("aria-current", "page");
  gtUserGroup.append(tierListLink);
  gtProtectedLinks.push({ link: tierListLink, roles: ["admin", "super_admin"] });
  // Always listed, so that visitors learn what an account is for; they lead to the login page until then.
  const gtMemberLinks = [[profileLink, "profile/"], [teamLink, "personal-teams/"], [simulatorLink, "team-simulator/"], [pvpRecordLink, "personal-pvp-history/"]];
  const accountLink = document.createElement("a");
  accountLink.href = rootPrefix + "settings/";
  accountLink.dataset.i18n = "settings.title";
  accountLink.textContent = "設定";
  if (gtPath.startsWith(rootPrefix + "settings/")) accountLink.setAttribute("aria-current", "page");
  const inboxLink = document.createElement("a");
  inboxLink.href = rootPrefix + "inbox/";
  inboxLink.hidden = true;
  inboxLink.dataset.i18n = "member.inbox";
  inboxLink.textContent = "收件夾";
  if (gtPath.startsWith(rootPrefix + "inbox/")) inboxLink.setAttribute("aria-current", "page");
  gtUserGroup.append(inboxLink);
  const inboxButton = mount.querySelector(".site-inbox");
  // The unread number arrives with the sign-in state, so it needs no request of its own.
  function setInboxUnread(count) {
    for (const link of [inboxButton, inboxLink]) {
      if (count > 0) link.dataset.unread = count > 99 ? "99+" : String(count);
      else delete link.dataset.unread;
    }
  }
  window.addEventListener("rangerbook:inbox-read", event => setInboxUnread(event.detail));
  gtUserGroup.append(accountLink, gtAdminLink);
  const gtLogout=document.createElement("button");gtLogout.type="button";gtLogout.dataset.i18n="member.logout";gtLogout.textContent="登出";gtLogout.hidden=true;
  const gtLogoutStatus=document.createElement("p");gtLogoutStatus.setAttribute("role","status");gtLogoutStatus.className="gt-logout-status";gtLogoutStatus.hidden=true;
  gtLogout.addEventListener("click",async()=>{
    gtLogout.disabled=true;gtLogoutStatus.hidden=false;gtLogoutStatus.textContent=window.RangerbookI18n?.t("member.processing","處理中…");
    try {
      if(window.RangerbookAuth)await window.RangerbookAuth.logout();
      else {
        const response=await fetch("https://rangerbook-auth.warmycat.com/auth/logout",{method:"POST",credentials:"include",cache:"no-store",headers:{"Content-Type":"application/json"},body:"{}"});
        if(!response.ok)throw new Error();
        window.dispatchEvent(new CustomEvent("rangerbook:auth-changed",{detail:{logged_in:false,role:"user"}}));
      }
      gtLogoutStatus.textContent="";gtLogoutStatus.hidden=true;
      if(/\/(?:settings|personal-teams|team-simulator|personal-pvp-history|tier-list|inbox|admin|two-factor)\//.test(location.pathname))location.assign(rootPrefix);
    }catch {gtLogoutStatus.textContent=window.RangerbookI18n?.t("member.logoutFailed","登出失敗，請檢查網路後重試。");}
    finally{gtLogout.disabled=false;}
  });
  // Takes the place of the sign-out button while nobody is signed in.
  const loginLink = document.createElement("a");
  loginLink.href = rootPrefix + "login/";
  loginLink.dataset.i18n = "member.login";
  loginLink.textContent = "登入";
  loginLink.hidden = true;
  if (gtPath.startsWith(rootPrefix + "login/")) loginLink.setAttribute("aria-current", "page");
  gtUserGroup.append(loginLink, gtLogout, gtLogoutStatus);
  gtNav.append(gtUserGroup, moreSection);
  gtFoot.append(gtFootCaption);
  gtSidebar.append(gtDrawerTop, gtLabel, gtNav, gtFoot);

  // The admin link is a navigation convenience, never an authorization check.
  // Verify the existing server-side session. Protected APIs still enforce roles.
  function setAdminLinkVisibility(user) {
    const complete = user?.logged_in && !user.must_change_password && !user.mfa_required && !user.setup_required;
    const admin = complete && ["admin","super_admin"].includes(user.role);
    gtUserGroup.hidden = false;
    gtMemberLinks.forEach(([link, page]) => { link.href = rootPrefix + (complete ? page : "login/"); });
    inboxLink.hidden = inboxButton.hidden = !complete;
    setInboxUnread(complete ? Number(user.inbox_unread) : 0);

    gtLogout.hidden=!(complete||user?.mfa_required||user?.setup_required||user?.must_change_password);
    loginLink.hidden = !gtLogout.hidden;
    gtAdminLink.hidden = !admin;
    gtProtectedLinks.forEach(({ link, roles }) => {
      link.hidden = !(complete && (roles.includes(user.role) || (user.youtuber && roles.includes("youtuber"))));
    });
  }
  window.addEventListener("rangerbook:auth-changed", event => {
    setAdminLinkVisibility(event.detail);
  });
  const sharedAuth = window.RangerbookAuth;
  if (sharedAuth) {
    setAdminLinkVisibility(sharedAuth.getUser());
    loginLink.hidden = true; // Not known yet: members must not see "sign in" flash by.
    sharedAuth.ready().then(setAdminLinkVisibility).catch(() => setAdminLinkVisibility(null));
  } else if (!gtPath.startsWith(rootPrefix + "admin/") && !gtPath.startsWith(rootPrefix + "pvp/search/")) {
    // Admin and player-search pages load the existing RangerbookAuth module
    // immediately after site.js; it will emit rangerbook:auth-changed.
    fetch("https://rangerbook-auth.warmycat.com/auth/me", {
      method: "GET", credentials: "include", cache: "no-store", headers: { Accept: "application/json" }
    }).then(response => response.ok ? response.json() : null)
      .then(setAdminLinkVisibility)
      .catch(() => setAdminLinkVisibility(null));
  }
  const gtDrawerBackdrop = document.createElement("div");
  gtDrawerBackdrop.className = "gt-drawer-backdrop";
  gtDrawerBackdrop.inert = true;
  gtDrawerBackdrop.setAttribute("aria-hidden", "true");
  mount.append(gtDrawerBackdrop, gtSidebar);
  document.body.classList.add("gt-app");

  const compactSidebar = window.matchMedia("(max-width: 1120px)");
  toggle.setAttribute("aria-controls", gtSidebar.id);

  function setOpen(open, restoreFocus = false) {
    const shouldOpen = Boolean(open && compactSidebar.matches);
    gtSidebar.classList.toggle("gt-drawer-open", shouldOpen);
    document.body.classList.toggle("gt-drawer-active", shouldOpen);
    gtSidebar.inert = compactSidebar.matches && !shouldOpen;
    gtSidebar.setAttribute("aria-hidden", compactSidebar.matches && !shouldOpen ? "true" : "false");
    gtDrawerBackdrop.classList.toggle("gt-backdrop-open", shouldOpen);
    gtDrawerBackdrop.inert = !shouldOpen;
    header.classList.remove("menu-open"); // Keep the legacy dropdown closed.
    toggle.setAttribute("aria-expanded", shouldOpen ? "true" : "false");
    toggle.setAttribute("aria-label", shouldOpen ? "關閉選單" : "開啟選單");
    if (shouldOpen) gtDrawerClose.focus({ preventScroll: true });
    else if (restoreFocus && compactSidebar.matches) toggle.focus({ preventScroll: true });
  }

  function updateMenuMode() {
    if (!header || !inner || !nav || !homeLink) return;

    // The same left-hand sidebar becomes an off-canvas drawer on narrow screens.
    if (compactSidebar.matches) {
      header.classList.add("nav-collapsed");
      if (!gtSidebar.classList.contains("gt-drawer-open")) setOpen(false);
      return;
    }

    setOpen(false);
    header.classList.remove("nav-collapsed", "menu-open");

    const availableWidth = inner.clientWidth - homeLink.offsetWidth - 124;
    const neededWidth = nav.scrollWidth;
    const isWrapped = nav.getBoundingClientRect().height > 54;

    if (neededWidth > availableWidth || isWrapped) {
      header.classList.add("nav-collapsed");
    }
  }

  toggle.addEventListener("click", () => {
    setOpen(!gtSidebar.classList.contains("gt-drawer-open"));
  });
  gtDrawerClose.addEventListener("click", () => setOpen(false, true));
  gtDrawerBackdrop.addEventListener("click", () => setOpen(false, true));
  gtNav.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", event => {
      if (!event.defaultPrevented) setOpen(false);
    });
  });
  gtBrand.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && gtSidebar.classList.contains("gt-drawer-open")) {
      event.preventDefault();
      setOpen(false, true);
    }
    if (event.key !== "Tab" || !gtSidebar.classList.contains("gt-drawer-open")) return;
    const targets = [...gtSidebar.querySelectorAll("a[href], button:not([disabled])")]
      .filter(node => !node.hidden && !node.closest("[inert]") && node.getClientRects().length);
    if (!targets.length) return;
    if (event.shiftKey && document.activeElement === targets[0]) {
      event.preventDefault();
      targets[targets.length - 1].focus();
    } else if (!event.shiftKey && document.activeElement === targets[targets.length - 1]) {
      event.preventDefault();
      targets[0].focus();
    }
  });

  document.addEventListener("click", event => {
    if (!header.contains(event.target) && !gtSidebar.contains(event.target)) setOpen(false);
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });

  applyTheme(getStoredTheme());

  window.addEventListener("resize", updateMenuMode);
  window.addEventListener("orientationchange", () => setTimeout(updateMenuMode, 150));
  window.addEventListener("load", updateMenuMode);
  requestAnimationFrame(updateMenuMode);
  setTimeout(updateMenuMode, 120);
  setTimeout(updateMenuMode, 500);
})();

