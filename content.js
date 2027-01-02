/* ================================================================
   PANTY & STOCKING YOUTUBE - content script
   Injects the candy theme + key-art wallpaper + angelic decorations.
   Toggle lives in the extension popup (chrome.storage.local).
   License: MIT - see LICENSE (free to use, share, and remix!!)
   ================================================================ */
(() => {
  'use strict';

  const KEY = 'psw_enabled';
  const DIM_KEY = 'psw_ambient_dim';
  const LINK_ID = 'psw-theme-link';
  const DECOR_ID = 'psw-decor';
  const CSS_URL = chrome.runtime.getURL('theme.css') + '?v=' + Date.now();
  // The key art as a REAL extension file. keyart.jpg is listed in
  // web_accessible_resources, so the page can load it directly —
  // far more reliable than a 750 KB base64 data-uri.
  const ART_URL = chrome.runtime.getURL('keyart.jpg');
  const PINK = '#ff8fc0';
  const VERSION = 'v68-optimized'; // v68: CPU optimization - change detection, adaptive intervals, reduced walks

  let link = null;
  let decor = null;
  let artLoaded = false;
  // v36: Brave's cozy "ambient mode" — our own version that works on
  // every browser. 'off' | 'soft' | 'medium' | 'strong' (default off).
  let ambientDim = 'off';

  // v68: change-detection + adaptive interval state
  let lastDomFingerprint = '';
  let idleTicks = 0;
  const ADAPTIVE_BASE = 2000;
  const ADAPTIVE_MAX = 8000;
  let currentInterval = ADAPTIVE_BASE;

  // ---------------- css injection ---------------------------------
  function injectCss() {
    if (link) return;
    link = document.createElement('link');
    link.id = LINK_ID;
    link.rel = 'stylesheet';
    link.href = CSS_URL;
    (document.head || document.documentElement).appendChild(link);
    console.log('[PSW] theme css injected:', CSS_URL);
  }

  function removeCss() {
    if (link) { link.remove(); link = null; }
  }

  // ---------------- key-art wallpaper -----------------------------
  // 2026 view-model elements (yt-attributed-string, yt-button-view-model)
  // shadow the `style` IDL getter with a Symbol — setProperty/removeProperty
  // don't exist there. Detect that instead of throwing.
  const styleOk = (el) =>
    !!(el && el.style && typeof el.style.setProperty === 'function');

  // ---------------- ambient dim (v36) -----------------------------
  // Brave ships a built-in "ambient mode" that dims the page around
  // the video — the user LOVED the vibe, so we bake a version into
  // the extension itself (it works in Floorp/Chrome/Brave alike).
  // On the watch page only, paintArt stacks ONE extra background
  // layer ABOVE the key art: a soft dark vignette. The art stays
  // visible, just cozier — and because it is a background layer, it
  // can NEVER cover the video or any content.
  const DIM_ALPHAS = { soft: 0.18, medium: 0.34, strong: 0.5 };
  function dimLayer() {
    const a = DIM_ALPHAS[ambientDim];
    if (!a || !onWatchPage()) return '';
    const center = Math.max(0.04, a * 0.4).toFixed(3);
    return 'radial-gradient(130% 95% at 50% 36%, rgba(0,0,0,' + center +
      ') 0%, rgba(0,0,0,' + a.toFixed(3) + ') 100%)';
  }

  function paintArt(el) {
    if (!styleOk(el)) return;
    const layer = dimLayer();
    el.style.setProperty(
      'background-image',
      layer ? layer + ', url("' + ART_URL + '")' : 'url("' + ART_URL + '")',
      'important'
    );
    el.style.setProperty('background-size', 'cover', 'important');
    el.style.setProperty('background-position', 'center', 'important');
    el.style.setProperty('background-repeat', 'no-repeat', 'important');
    el.style.setProperty('background-attachment', 'fixed', 'important');
    el.style.setProperty('background-color', PINK, 'important');
  }

  function alphaOf(color) {
    if (!color || color === 'transparent') return 0;
    const m = /rgba?\(([^)]*)\)/.exec(color);
    if (!m) return 1; // named colors are opaque
    const parts = m[1].split(',').map((s) => parseFloat(s.trim()));
    return parts.length === 4 ? parts[3] : 1;
  }

  // Paint the wallpaper onto every full-viewport element that has an
  // opaque background of its own (YouTube's app shells are the usual
  // suspects). Overpainting beats hiding: whatever the shell was
  // drawing, it now draws the key art.
  function overpaintShells() {
    const px = innerWidth / 2, py = innerHeight / 2;
    let patched = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (el.id === DECOR_ID) continue;
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.6 || r.height < innerHeight * 0.6) continue;
      if (!(r.left <= px && r.right >= px && r.top <= py && r.bottom >= py)) continue;
      const cs = getComputedStyle(el);
      const col = (cs.backgroundColor || '').trim();
      if (alphaOf(col) < 0.05) continue;
      paintArt(el);
      patched++;
      console.log('[PSW] overpainted shell:', el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''), 'was', col);
    }
    return patched;
  }

  // The outer shells (html, body, ytd-app, #content) are the real
  // "dark box" on the watch page: in dark mode html and ytd-app are
  // painted rgb(15,15,15) and the whole band under the video is
  // transparent, so that dark shell shows through. Re-paint the key
  // art ONTO those shells with inline !important. The watch net calls
  // this every tick, so a late YouTube repaint gets overwritten on
  // the next pass — art can never lose to the dark box again.
  function paintShells() {
    let n = 0;
    for (const el of document.querySelectorAll('html, body, ytd-app, #page-manager, #content, ytd-watch-flexy')) {
      if (!styleOk(el)) continue;
      paintArt(el);
      n++;
    }
    return n;
  }

  function applyArt() {
    if (!document.body) return;
    if (artLoaded) {
      finishPaint();
      return;
    }
    // Preload first so the console tells us the TRUTH about the art.
    const img = new Image();
    img.onload = () => {
      artLoaded = true;
      console.log('[PSW] key art loaded ✓ (' + img.naturalWidth + 'x' + img.naturalHeight + ')');
      finishPaint();
    };
    img.onerror = () => {
      console.warn('[PSW] key art FAILED to load:', ART_URL, '— the pink fallback should still show');
    };
    img.src = ART_URL;
  }

  function finishPaint() {
    paintArt(document.documentElement);
    paintArt(document.body);
    const n = overpaintShells();
    clearWatchDark();
    huntDarkBands();
    console.log(n
      ? '[PSW] wallpaper painted on html, body + ' + n + ' shell(s) ✓'
      : '[PSW] wallpaper painted on html + body (no opaque shells found) ✓');
  }

  // ---------------- watch page: open the dark panels ---------------
  // The dark-mode CSS pins the known watch containers transparent, but
  // 2026's view-model names keep changing and YouTube paints the dark
  // box LATE (that's why the wallpaper shows first, then the columns
  // go dark). Net: any element on the watch page that is a plain
  // opaque panel (no thumbnail, no drawn art) gets opened so the
  // body's fixed key art shows through. The player keeps its black
  // stage — the video is a video.
  
  // Shadow-aware element walk. 2026's watch build paints the dark
  // box INSIDE shadow-root islands (view-models) that a flat
  // querySelectorAll('*') never crosses — the old net was blind to
  // it on Chromium for exactly that reason. This visits every
  // element AND recurses into each element's shadowRoot.
  function walkAll(root, cb) {
    if (!root || !root.querySelectorAll) return;
    for (const el of root.querySelectorAll('*')) {
      cb(el);
      if (el.shadowRoot) walkAll(el.shadowRoot, cb);
    }
  }

  // v68: cache of already-patched elements — skip getComputedStyle
  // on elements we've already opened (saves hundreds of style reads)
  const patchedEls = new WeakSet();

  function clearWatchDark() {
    const root = document.querySelector('ytd-watch-flexy');
    if (!root) return 0;
    let opened = 0;
    const openEl = (el) => {
      const tag = el.tagName;
      if (/^(IMG|VIDEO|CANVAS|PICTURE|SOURCE)$/.test(tag)) return;
      if (isThemedControl(el)) return; // v32: keep themed pills (subscribe/Ask AI)
      if (/umbnail/i.test(classNameStr(el))) return; // thumbnail host keeps its own art
      if (el.closest('ytd-video-player-renderer, #movie_player, ytd-player')) return;
      // v68: fast-path — if we already patched this and it's still
      // transparent, skip the expensive getComputedStyle read
      if (patchedEls.has(el)) {
        const inline = el.style ? el.style.getPropertyValue('background-color') : '';
        if (inline === 'transparent') return;
      }
      const cs = getComputedStyle(el);
      const img = (cs.backgroundImage || 'none').trim();
      if (img !== 'none' && /url\(/.test(img)) return; // drawn art, not a panel
      const bf = (cs.backdropFilter || cs.webkitBackdropFilter || 'none').trim();
      const hasBlur = bf !== 'none';
      const a = alphaOf(cs.backgroundColor);
      if (a < 0.15 && !(hasBlur && a >= 0.05)) return; // already see-through
      const wash = (cs.boxShadow || 'none').trim() !== 'none';
      if (styleOk(el)) {
        el.style.setProperty('background-color', 'transparent', 'important');
        if (img !== 'none') el.style.setProperty('background-image', 'none', 'important');
        if (hasBlur) el.style.setProperty('backdrop-filter', 'none', 'important');
        if (wash) el.style.setProperty('box-shadow', 'none', 'important');
      } else {
        // 2026 view-models can trap el.style with a Symbol — fall
        // back to the raw style attribute instead of skipping the
        // element (that skip was hiding the dark box from the net)
        let add = 'background-color:transparent!important;';
        if (img !== 'none') add += 'background-image:none!important;';
        if (hasBlur) add += 'backdrop-filter:none!important;';
        if (wash) add += 'box-shadow:none!important;';
        const cur = el.getAttribute('style') || '';
        el.setAttribute('style', cur + add);
      }
      opened++;
      patchedEls.add(el); // v68: cache for fast-path next tick
    };
    walkAll(root, openEl);
    if (opened) console.log('[PSW] watch page: opened ' + opened + ' dark panel(s) to the key art ✓');
    return opened;
  }


  // ---------------- dark band hunter (layout-agnostic) ------------
  // 2026 watch layouts keep renaming their elements (some builds
  // don't even have the classic <ytd-watch-flexy>), so a fixed
  // selector list can't chase the dark card. Instead: on the watch
  // page, walk the page and open up ANY element that is
  //   - band-shaped (a good chunk of the window),
  //   - painting an opaque dark color or a dark gradient
  //     (on itself or on a ::before/::after wash),
  //   - not the player, a thumbnail, or a button/anchor.
  // Runs every tick, so a LATE YouTube repaint gets undone too —
  // this is what finally catches the dark box under the video on
  // builds where the old panel list missed it.
  let lastHuntCount = -1;
  let bandRules = null;
  const bandPseudoIds = new Set();

  function onWatchPage() {
    return !!document.querySelector(
      'ytd-watch-flexy, ytd-watch-metadata, ytd-comments, ytd-video-primary-info-renderer'
    );
  }

  const rgbMaxOf = (c) => {
    const mm = /rgba?\(([^)]*)\)/.exec(c || '');
    if (!mm) return 255;
    const pp = mm[1].split(',').map((s) => parseFloat(s.trim()));
    return Math.max(pp[0] || 0, pp[1] || 0, pp[2] || 0);
  };

  function bandRuleFor(el) {
    if (!bandRules) {
      bandRules = document.createElement('style');
      bandRules.id = 'psw-band-rules';
      (document.head || document.documentElement).appendChild(bandRules);
    }
    if (!el.id) el.id = 'psw-band-' + Math.random().toString(36).slice(2, 8);
    if (bandPseudoIds.has(el.id)) return;
    bandPseudoIds.add(el.id);
    bandRules.textContent +=
      '#' + el.id + '::before,#' + el.id + '::after{background:transparent !important;}';
  }

  
  // v30: the biggest on-page <video> rect (the main player), cached
  // briefly so openBand's stageish overlap check stays cheap.
  // walkAll reaches the player's shadow-DOM island too.
  let _vrectCache = null; let _vrectCacheT = 0;
  function mainVideoRect() {
    const now = Date.now();
    if (_vrectCache && now - _vrectCacheT < 1500) return _vrectCache;
    let best = null;
    walkAll(document.body, (el) => {
      if (el.tagName !== 'VIDEO') return;
      const rr = el.getBoundingClientRect();
      if (rr.width < 200 || rr.height < 150) return;
      const area = rr.width * rr.height;
      if (!best || area > best.area) {
        best = { left: rr.left, top: rr.top, right: rr.right, bottom: rr.bottom, width: rr.width, height: rr.height, area };
      }
    });
    _vrectCache = best; _vrectCacheT = now;
    return best;
  }

  function huntDarkBands() {
    if (!document.body || !onWatchPage()) return 0;
    // Whole-page scan on purpose: the dark card in the wild has been
    // seen OUTSIDE <ytd-watch-flexy>, so scoping to flexy misses it.
    // The rect + color filters keep it cheap and surgical.
    // v28: shadow-root aware — the 2026 build parks the dark box in
    // view-model islands a flat querySelectorAll('*') never crosses
    // (that's the Chromium-only blind spot), and a blur-tinted panel
    // (backdrop-filter + low-alpha dark tint) now counts as dark too.
    const minW = innerWidth * 0.3;
    const minH = innerHeight * 0.06;
    let opened = 0;
    const openBand = (el) => {
      if (el.id === DECOR_ID) return;
      // v68: fast-path — skip elements already patched and still transparent
      if (patchedEls.has(el)) {
        const inline = el.style ? el.style.getPropertyValue('background-color') : '';
        if (inline === 'transparent') return;
      }
      const tag = el.tagName;
      // v30: the <video>/<canvas> element itself can be the dark
      // square — the real frame is painted inside it (letterbox),
      // so the rim is its own background. Open just that background;
      // the actual pixels paint on top and stay untouched.
      if (tag === 'VIDEO' || tag === 'CANVAS') {
        const vcs = getComputedStyle(el);
        if (alphaOf(vcs.backgroundColor) >= 0.5 && rgbMaxOf(vcs.backgroundColor) <= 90) {
          if (styleOk(el)) el.style.setProperty('background-color', 'transparent', 'important');
          else el.setAttribute('style', (el.getAttribute('style') || '') + 'background-color:transparent!important;');
          opened++;
        }
        return;
      }
      if (/^(IMG|PICTURE|SOURCE|BUTTON|A)$/.test(tag)) return;
      if (isThemedControl(el)) return; // v32: keep themed pills (subscribe/Ask AI)
      // keep the header and mini-guide exactly as-is
      if (el.closest('tp-yt-app-banner, ytd-appbar-renderer, ytd-miniguide-renderer')) return;
      // v29: the dark "C" rim is the video-stage frame itself (or a
      // box inside the player), so the old player-subtree skip is
      // gone — opening a big dark box's background can't touch the
      // <video>, which paints its own pixels on top. Fullscreen is
      // left alone: its dark surround is the standard theater.
      const fsEl = document.fullscreenElement;
      if (fsEl && (fsEl === el || fsEl.contains(el))) return;
      const r = el.getBoundingClientRect();
      if (r.width < minW || r.height < minH) return; // band-shaped only
      // v30: if the main video sits on top of this box it is stage
      // furniture — the 2026 build dresses such boxes in thumbnail-ish
      // classes that used to exempt them, so overlap-check instead of
      // class-checking (up-next tiles never overlap the main video).
      let stageish = false;
      const vrect = mainVideoRect();
      if (vrect) {
        const ix = Math.max(0, Math.min(r.right, vrect.right) - Math.max(r.left, vrect.left));
        const iy = Math.max(0, Math.min(r.bottom, vrect.bottom) - Math.max(r.top, vrect.top));
        stageish = ix * iy >= 0.5 * vrect.width * vrect.height;
      }
      if (!stageish && /umbnail/i.test(classNameStr(el))) return;
      const cs = getComputedStyle(el);
      // v29: the dark test now applies to the video-stage frame too —
      // that rim around the <video> is exactly the "C" the old guard
      // was protecting. The video itself is a separate tag and is
      // never touched, so opening the frame's dark fill only reveals
      // the key art in the rim.
      const opaqueDark = alphaOf(cs.backgroundColor) >= 0.5 && rgbMaxOf(cs.backgroundColor) <= 90;
      const darkGrad = /gradient\(/.test(cs.backgroundImage || '') && !/url\(/.test(cs.backgroundImage || '');
      const bf = (cs.backdropFilter || cs.webkitBackdropFilter || 'none').trim();
      const blurDark = bf !== 'none' && alphaOf(cs.backgroundColor) >= 0.05;
      // v29: the rim can also be a thick dark border on the frame
      let borderDark = false;
      for (const side of ['Top', 'Bottom', 'Left', 'Right']) {
        const bw = parseFloat(cs['border' + side + 'Width'] || '0') || 0;
        if (bw >= 2 && rgbMaxOf(cs['border' + side + 'Color']) <= 90) { borderDark = true; break; }
      }
      let pseudoDark = false;
      if (!opaqueDark && !darkGrad && !blurDark && !borderDark) {
        for (const pe of ['::before', '::after']) {
          const pcs = getComputedStyle(el, pe);
          if (alphaOf(pcs.backgroundColor) >= 0.5 && rgbMaxOf(pcs.backgroundColor) <= 90) { pseudoDark = true; break; }
        }
      }
      if (!opaqueDark && !darkGrad && !pseudoDark && !blurDark && !borderDark) return;
      if (true) {
        if (styleOk(el)) {
          el.style.setProperty('background-color', 'transparent', 'important');
          el.style.setProperty('background-image', 'none', 'important');
          if (bf !== 'none') el.style.setProperty('backdrop-filter', 'none', 'important');
          if ((cs.boxShadow || 'none').trim() !== 'none') el.style.setProperty('box-shadow', 'none', 'important');
        } else {
          let add = 'background-color:transparent!important;background-image:none!important;';
          if (bf !== 'none') add += 'backdrop-filter:none!important;';
          if ((cs.boxShadow || 'none').trim() !== 'none') add += 'box-shadow:none!important;';
          const cur = el.getAttribute('style') || '';
          el.setAttribute('style', cur + add);
        }
        opened++;
        patchedEls.add(el); // v68: cache for fast-path next tick
      }
      // v29: a dark rim border also gets opened (the video is safe —
      // it paints its own pixels on top of the frame)
      if (borderDark) {
        if (styleOk(el)) el.style.setProperty('border-color', 'transparent', 'important');
        else el.setAttribute('style', (el.getAttribute('style') || '') + 'border-color:transparent!important;');
      }
      // wash overlays (::before/::after) get their own generated rule,
      // even on stage-sized elements — that doesn't touch the video
      if (pseudoDark) bandRuleFor(el);
    };
    walkAll(document.body, openBand);
    if (opened !== lastHuntCount) {
      if (opened > 0) console.log('[PSW] dark band hunter opened ' + opened + ' panel(s) ✓');
      lastHuntCount = opened;
    }
    return opened;
  }


  // ---------------- miniplayer dock: open the dark chrome ----------
  // The dock (ytd-minplayer > yt-draggable > ytd-minplayer-info-bar)
  // is the shrink-to-corner video window. Its title/tab bar paints
  // dark AFTER load, and the wild build does it with INLINE
  // !important styles — which outrank even our stylesheet
  // !important (inline important wins the cascade over stylesheet
  // important), so CSS alone can't beat it. Overwrite the inline
  // declaration straight on the element instead, walk shadow roots
  // (selectors can't cross them), and stop any background animation
  // still repainting the dark (animations outrank !important too).
  // Runs every tick + on mutation, so a late repaint gets undone
  // within a beat. The player itself (video + its stage) keeps its
  // own paint — the video is a video.
  let lastDockCount = -1;

  // Dock root discovery. YouTube renames the dock element between
  // builds — the user's Brave build does NOT call it ytd-minplayer —
  // so match a few known names AND, as the real fix, hunt by shape:
  // walk UP from every <video> through shadow roots and treat the
  // dock-sized custom-element shells (not the full-viewport watch
  // player, which is too big to match) as dock roots. The bar and
  // title chrome live inside those shells, so walking them opens the
  // dark panels no matter what the tags are called.
  const DOCK_TAGS =
    'ytd-minplayer, ytd-miniplayer-renderer, ytd-mini-player, '
    + 'yt-miniplayer, yt-mini-player-view-model';

  function themeMiniplayer() {
    if (!document.body) return 0;
    const roots = new Set();
    for (const el of document.querySelectorAll(DOCK_TAGS)) roots.add(el);
    const vw = innerWidth, vh = innerHeight;
    for (const vid of document.querySelectorAll('video')) {
      let el = vid, d = 0;
      while (el && el !== document.documentElement && d < 24) {
        const tag = el.tagName;
        if (tag && tag.includes('-') && tag !== 'VIDEO') {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.width < vw * 0.5 && r.height < vh * 0.6) roots.add(el);
        }
        const root = el.getRootNode ? el.getRootNode() : null;
        el = (root && root.host) ? root.host : el.parentElement;
        d++;
      }
    }
    if (!roots.size) { lastDockCount = 0; return 0; }
    let opened = 0;
    const done = new Set();
    const openEl = (el) => {
      if (done.has(el)) return;
      done.add(el);
      if (/^(IMG|VIDEO|CANVAS|PICTURE|SOURCE)$/.test(el.tagName)) return;
      if (el.closest && el.closest('#movie_player, ytd-player, ytd-video-player-renderer')) return;
      if (isThemedControl(el)) return; // v32: keep themed pills (subscribe/Ask AI)
      const cs = getComputedStyle(el);
      const darkCol = alphaOf(cs.backgroundColor) >= 0.15 && rgbMaxOf(cs.backgroundColor) <= 140;
      const hasImg = (cs.backgroundImage || 'none').trim() !== 'none';
      if (!darkCol && !hasImg) return;
      if (styleOk(el)) {
        el.style.setProperty('background-color', 'transparent', 'important');
        el.style.setProperty('background-image', 'none', 'important');
      } else {
        const cur = el.getAttribute('style') || '';
        el.setAttribute('style',
          cur + 'background-color:transparent!important;'
             + 'background-image:none!important;');
      }
      opened++;
      // background ANIMATIONS outrank even inline !important in the
      // cascade — if one is still painting this element dark, stop it
      try {
        if (el.getAnimations && el.getAnimations().length) {
          el.style.setProperty('animation', 'none', 'important');
        }
      } catch (e) { /* older engine: ignore */ }
      // pseudo washes on this same element
      for (const pe of ['::before', '::after']) {
        const pcs = getComputedStyle(el, pe);
        if (alphaOf(pcs.backgroundColor) >= 0.15 && rgbMaxOf(pcs.backgroundColor) <= 140) bandRuleFor(el);
      }
    };
    const walk = (scope) => {
      for (const el of scope.querySelectorAll('*')) {
        openEl(el);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    for (const r of roots) { openEl(r); walk(r); }
    if (opened !== lastDockCount) {
      if (opened > 0) console.log('[PSW] miniplayer dock: opened ' + opened + ' dark panel(s) to the key art ✓');
      lastDockCount = opened;
    }
    return opened;
  }

  // ---------------- gray hunter (diagnostic) ----------------------
  // If the page is STILL flat gray, this finds the painter:
  // opaque full-viewport elements, pseudo-elements, or iframes.
  function huntGray() {
    const px = Math.round(innerWidth / 2), py = Math.round(innerHeight / 2);
    const hits = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.id === DECOR_ID) continue;
      const cs = getComputedStyle(el);
      if (alphaOf(cs.backgroundColor) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (r.width < innerWidth * 0.5 || r.height < innerHeight * 0.5) continue;
      if (!(r.left <= px && r.right >= px && r.top <= py && r.bottom >= py)) continue;
      hits.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' bg=' + cs.backgroundColor);
    }
    for (const sel of ['html', 'body', 'ytd-app', '#page-manager']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      for (const pe of ['::before', '::after']) {
        const cs = getComputedStyle(el, pe);
        if (alphaOf(cs.backgroundColor) >= 0.05) {
          hits.push(sel + pe + ' bg=' + cs.backgroundColor + ' img=' + (cs.backgroundImage || 'none').slice(0, 60));
        }
      }
    }
    for (const f of document.querySelectorAll('iframe')) {
      const r = f.getBoundingClientRect();
      if (r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5) {
        hits.push('IFRAME covering center: ' + (f.src || '(no src)').slice(0, 80));
      }
    }
    const bs = getComputedStyle(document.body);
    console.log('[PSW] body: bg-color=' + bs.backgroundColor + ' | bg-image=' + (bs.backgroundImage || 'none').slice(0, 70));
    console.log(hits.length
      ? '[PSW] gray hunter found: ' + hits.join(' | ')
      : '[PSW] gray hunter: nothing opaque covers the center — the wallpaper should be visible');
  }

  // ---------------- decorations ------------------------------------
  function buildDecor() {
    if (decor || !document.body) return;

    decor = document.createElement('div');
    decor.id = DECOR_ID;

    // -- floating halos (angelic weapons, obviously) ---------------
    for (const spec of [
      { size: 130, top: '8%', left: '93%' },
      { size: 54, top: '60%', left: '3%' },
      { size: 74, top: '82%', left: '96%' },
    ]) {
      const halo = document.createElement('div');
      halo.className = 'psw-halo';
      halo.style.width = spec.size + 'px';
      halo.style.height = Math.round(spec.size * 0.28) + 'px';
      halo.style.top = spec.top;
      halo.style.left = spec.left;
      decor.appendChild(halo);
    }

    // -- twinkling sparkles ----------------------------------------
    const GLYPHS = ['✦', '✧', '★', '✩']; // sparkles
    const COLORS = ['#ff2e92', '#ff8c1a', '#ffd1e8', '#c9b8ff'];
    for (let i = 0; i < 24; i++) {
      const s = document.createElement('span');
      s.className = 'psw-sparkle';
      s.textContent = GLYPHS[i % GLYPHS.length];
      s.style.left = (Math.random() * 100).toFixed(2) + '%';
      s.style.top = (6 + Math.random() * 90).toFixed(2) + '%';
      s.style.fontSize = (10 + Math.random() * 16).toFixed(1) + 'px';
      s.style.color = COLORS[i % COLORS.length];
      s.style.animationDelay = (Math.random() * 4).toFixed(2) + 's';
      s.style.animationDuration = (2.4 + Math.random() * 3.2).toFixed(2) + 's';
      decor.appendChild(s);
    }

    document.body.appendChild(decor);
  }

  function clearDecor() {
    if (decor) { decor.remove(); decor = null; }
    document.documentElement.classList.remove('psw-on');
    // also clear the inline wallpaper so disabling is a true reset
    for (const el of [document.documentElement, document.body]) {
      if (!el || !el.style) continue;
      el.style.removeProperty('background-image');
      el.style.removeProperty('background-color');
      el.style.removeProperty('background-size');
      el.style.removeProperty('background-position');
      el.style.removeProperty('background-repeat');
      el.style.removeProperty('background-attachment');
    }
  }

  // ---------------- fullscreen -------------------------------------
  // Halos + sparkles are lovely, but they should never sit on top of
  // the movie. Hide them the moment anything goes fullscreen and
  // bring them back when fullscreen ends.
  function updateDecorFullscreen() {
    if (!decor) return;
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    decor.style.display = fs ? 'none' : '';
  }

  // ---------------- readable feed text (belt & braces) -----------------
  // The CSS pins hot pink on the known card leaves, but YouTube keeps
  // renaming its internals. This walk pins the color INLINE (!important)
  // on every element inside each feed card — even across shadow DOM —
  // so nothing YouTube declares can beat it. Scoped to feed cards only,
  // so the dark sidebar panels keep their light text.
  const INK_HOT = '#ff2e92'; // dark mode: hot pink over the bright art
  const INK_INK = '#3a0f24'; // light mode: dark plum over the bright art
  const RED = '#ff4040';    // dark mode: hot red for the comment section
  const INK_META = '#bf5fff';       // dark mode: neon purple (views + dates)
  const INK_META_LIGHT = '#8a2be2'; // light mode: blue-violet
  const INK_NAME_GREEN = '#39ff14';       // dark mode: neon green (creator names)
  const INK_NAME_GREEN_LIGHT = '#0c8a2e'; // light mode: deep green (readable over bright art)
  const GLOW = '-1px -1px 0 rgba(20, 4, 12, 0.9), 1px -1px 0 rgba(20, 4, 12, 0.9), -1px 1px 0 rgba(20, 4, 12, 0.9), 1px 1px 0 rgba(20, 4, 12, 0.9)';
  const CARD_SELECTOR =
    'ytd-video-preview, ytd-video-preview-loader, ytd-video-renderer, ' +
    'ytd-compact-video-renderer, ytd-rich-grid-media, ' +
    'ytd-channel-renderer, ytd-promoted-spark-zero-renderer, ' +
    'ytd-reel-item-renderer, ytd-merchant-chip-renderer, ' +
    'yt-lockup-view-model, yt-lockup-metadata-view-model, ' +
    'yt-compact-video-view-model, ' +
    /* v47: playlist cards (home/search feed) — their channel/creator
       name lives in the same yt-content-metadata-view-model box as
       video lockups, so greenifyNames() picks it up too. */
    'ytd-playlist-renderer, ytd-playlist-video-renderer, ' +
    'yt-playlist-view-model, yt-compact-playlist-view-model, ' +
    '[class*="video-details"], [class*="ytLockupMetadata"], ' +
    '[class*="playlistRenderer" i], [class*="PlaylistViewModel" i]';
  // Comment section: a separate island. The body text lives inside shadow
  // roots that page CSS can't reach (only the light-DOM name links took the
  // neon blue from theme.css), so pin the whole comment island inline too.
  const COMMENT_SELECTOR =
    'ytd-comment-section-renderer, ytd-comments-section-renderer, ' +
    'ytd-comment-thread-renderer, ytd-comment-renderer, ' +
    'ytd-comments, ytd-comments-input, #comments, [class*="omment"]';
  let feedObserver = null;

  function isDarkMode() {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function pinInk(el, ink) {
    if (!el) return;
    if (styleOk(el)) {
      el.style.setProperty('color', ink, 'important');
      el.style.setProperty('text-shadow', GLOW, 'important');
      return;
    }
    // Fallback for the Symbol-`style` elements: the style ATTRIBUTE still
    // feeds the CSS cascade even when the IDL getter is shadowed.
    if (el.setAttribute) {
      el.setAttribute('style', 'color: ' + ink + ' !important; text-shadow: ' + GLOW + ';');
    }
  }

  function pinCard(root, ink) {
    let n = 1;
    pinInk(root, ink);
    if (!root.querySelectorAll) return n;
    for (const el of root.querySelectorAll('*')) {
      pinInk(el, ink);
      n++;
      if (el.shadowRoot) n += pinCard(el.shadowRoot, ink);
    }
    return n;
  }

  // ---------------- view counts + dates -> neon purple -------------
  // pinCard() paints the WHOLE card hot pink, so the metadata line
  // ("1.2M views • 3 days ago") ends up pink too. A second pass
  // repins just the metadata neon purple — it runs after the pink
  // pass, so its inline write wins. Detection: the metadata container
  // (yt-content-metadata-view-model in the 2026 build,
  // #info-string / .ytd-video-meta-list in older builds), or a leaf
  // text node that reads like a view count or relative date — but
  // never anything inside a heading, so a video titled "10 views of
  // the ocean" can't get caught.
  function isMetaContainer(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'yt-content-metadata-view-model') return true;
    return /contentMetadata|videoMetaList|inlineMetadata|infoString/i.test(classNameStr(el));
  }

  function metaTextOk(t) {
    if (!t) return false;
    const s = t.trim();
    if (s.length > 60) return false;
    return /\b\d[\d,\.]*\s*(k|m|b)?\s*views?\b/i.test(s) ||
      /\b\d[\d,\.]*\s*(k|m|b)\b/i.test(s) ||
      /\b(ago|today|yesterday)\b/i.test(s) ||
      /\b(premiered|streamed)\b/i.test(s) ||
      /\b\d{1,3}:\d{2}(:\d{2})?\b/i.test(s); // v55: duration like "34:45" or "1:02:33"
  }

  function inHeading(el) {
    let n = el, hops = 0;
    while (n && hops < 12) {
      if (/^h[1-6]$/.test((n.tagName || '').toLowerCase())) return true;
      const r = (n.getRootNode && n.getRootNode()) || null;
      n = n.parentElement || (r && r.host) || null;
      hops++;
    }
    return false;
  }

  function paintMetaTree(root) {
    if (!root) return 0;
    const ink = isDarkMode() ? INK_META : INK_META_LIGHT;
    let n = 1;
    pinInk(root, ink);
    if (!root.querySelectorAll) return n;
    for (const el of root.querySelectorAll('*')) {
      pinInk(el, ink);
      n++;
      if (el.shadowRoot) n += paintMetaTree(el.shadowRoot);
    }
    return n;
  }

  // v38: in the 2026 feed / up-next rows the channel NAME and the view
  // count share ONE yt-content-metadata-view-model container. The old
  // whole-tree purple paint washed the name into a pale, hard-to-read
  // mauve. For THAT container we now pin only the count/date leaves
  // purple and let the name keep its hot pink from pinCard(). Legacy
  // containers (class-based) are all meta text anyway — whole-tree
  // purple stays there.
  function purpleifyMeta(root) {
    if (!root || !root.querySelectorAll) return 0;
    const is2026 = (root.tagName || '').toLowerCase() === 'yt-content-metadata-view-model';
    if (isMetaContainer(root) && !is2026) return paintMetaTree(root);
    let n = 0;
    const ink = isDarkMode() ? INK_META : INK_META_LIGHT;
    const metaLeaf = (el) => !inHeading(el) && metaTextOk(el.textContent) && (el.children.length <= 3 || !el.children.length);
    const visit = (scope) => {
      if (!scope || !scope.querySelectorAll) return;
      for (const el of scope.querySelectorAll('*')) {
        if ((el.tagName || '').toLowerCase() === 'yt-content-metadata-view-model') {
          // name + count live together here — only count/date leaves go purple
          for (const leaf of el.querySelectorAll('*')) {
            if (metaLeaf(leaf)) { pinInk(leaf, ink); n++; }
            if (leaf.shadowRoot) visit(leaf.shadowRoot);
          }
          if (el.shadowRoot) visit(el.shadowRoot);
          continue;
        }
        if (isMetaContainer(el)) { n += paintMetaTree(el); continue; }
        if (metaLeaf(el)) { pinInk(el, ink); n++; }
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    return n;
  }

  // v46: creator names in the watch sidebar -> neon green.
  // The 2026 sidebar row puts the channel NAME and the view count in
  // ONE yt-content-metadata-view-model box; pinCard() paints that box
  // hot pink and purpleifyMeta() then re-pins ONLY the count/date
  // leaves purple, leaving the NAME leaf pink. This pass runs LAST in
  // pinkifyWatchSidebar(), so its green inline write is the one that
  // sticks.
  //
  // v45 bug: the walk only looked for the metadata box in the LIGHT
  // DOM of each row. But the rows themselves live inside OPEN shadow
  // roots (findInDoc() pierces them; purpleifyMeta() has a generic
  // shadow-root fallback for the same reason). When the metadata box
  // was nested in a shadow root, greenifyNames() never reached it and
  // painted zero leaves. v46 restores the generic shadow-piercing
  // traversal while keeping the v45 scope: only green leaves inside
  // the metadata box, never the video title (which is outside the box).
  // v50: THE FIX. The 2026 build wraps the visible creator name in a
  // nested <span> (e.g. <span class="ytAttributedStringHost"><span>Ebeneezer
  // Don</span></span>), so the name span has children.length === 1 and our
  // old leaf-only check (!el.children.length) REJECTED it — that's why the
  // name stayed pink/purple while only some leaf names ("markie") turned
  // green. The name is identified by its TEXT (not a count/date), not by
  // whether it's a leaf. We green the name span AND any nested text span
  // inside it so the visible text always takes the green.
  // v51: BROADEN THE SCOPE. The Mix/playlist page uses a DIFFERENT
  // container than yt-content-metadata-view-model, so scoping to that
  // element missed the names. Instead, scan the ENTIRE card for any
  // span whose text looks like a creator name (short, not a count/date).
  // This catches any structure YouTube uses. We still green the name
  // span AND its nested children so the visible text takes the green.
  function greenifyNames(root) {
    if (!root || !root.querySelectorAll) return 0;
    const ink = isDarkMode() ? INK_NAME_GREEN : INK_NAME_GREEN_LIGHT;
    // A span is the NAME when its text is NOT a view-count / relative-date
    // and is short enough to be a channel/creator name.
    const isNameSpan = (el) => {
      const t = (el.textContent || '').trim();
      if (!t) return false;
      if (t.length > 60) return false; // not a name — too long
      if (metaTextOk(t)) return false; // it's a view count or date
      if (!/[\p{L}\p{N}]/u.test(t)) return false; // no letters/digits
      // v57: skip video titles. The title span is INSIDE an <h3> or <a>
      // that has a title-like class. The creator name span is NOT.
      const tag = (el.tagName || '').toLowerCase();
      if (tag === 'h3' || tag === 'h4') return false;
      // Check if this element is inside a title container
      const parent = el.parentElement;
      if (parent) {
        const pTag = (parent.tagName || '').toLowerCase();
        const pCls = (parent.className || '').toString().toLowerCase();
        if (pTag === 'a' || pTag === 'h3' || pTag === 'h4') return false;
        if (/\btitle\b/.test(pCls)) return false;
        // Check grandparent too (the <a> might wrap the <h3>)
        const gp = parent.parentElement;
        if (gp) {
          const gpCls = (gp.className || '').toString().toLowerCase();
          if (/\btitle\b/.test(gpCls)) return false;
        }
      }
      return true;
    };
    // v64: paint the name span, its nested spans, and its ancestor
    // chain green. ALSO: if the name lives inside a
    // yt-content-metadata-view-model, inject a <style> with a CSS rule
    // that targets the name by class/text — CSS beats inline on the
    // element itself when the element's own style is overridden by
    // YouTube's runtime tokens (the "computed green, renders grey" bug).
    const paintNameChain = (nameEl) => {
      pinInk(nameEl, ink);
      // Green any nested spans inside the name
      if (nameEl.querySelectorAll) {
        const inner = nameEl.querySelectorAll('span');
        for (const i of inner) pinInk(i, ink);
      }
      // Walk UP the ancestor chain and green each ancestor too.
      let anc = nameEl.parentElement;
      let hops = 0;
      while (anc && hops < 10) {
        const tag = (anc.tagName || '').toLowerCase();
        let cls = '';
        try { cls = (anc.className || '').toString().toLowerCase(); } catch (e) { cls = ''; }
        if (tag === 'h3' || tag === 'h4' || /\btitle\b/.test(cls) || tag === 'a') break;
        if (anc === root) break;
        pinInk(anc, ink);
        anc = anc.parentElement || (anc.getRootNode && anc.getRootNode().host) || null;
        hops++;
      }
      // v64: CSS-level force — inject a <style> that targets this exact
      // element's class chain inside the metadata box. This beats
      // YouTube's runtime inline tokens that can override our inline.
      injectNameStyle(nameEl, ink);
    };

    // v64: inject a <style> element with a rule that targets the name
    // span by its class inside yt-content-metadata-view-model. This is
    // the nuclear option: even if YouTube's runtime CSS tokens override
    // our inline style, a matching CSS rule with !important on the
    // SAME specificity level wins because it's in the document's style
    // sheet (and we re-inject on every paint pass).
    let _nameStyleEl = null;
    function injectNameStyle(nameEl, ink) {
      let cls = '';
      try { cls = classNameStr(nameEl).trim(); } catch (e) { cls = ''; }
      if (!cls) return;
      const sel = 'yt-content-metadata-view-model span.' + cls.replace(/\s+/g, ' span.').replace(/["'\\]/g, '');
      if (!_nameStyleEl || !_nameStyleEl.parentNode) {
        _nameStyleEl = document.createElement('style');
        _nameStyleEl.id = 'psw-v64-name-style';
        (document.head || document.documentElement).appendChild(_nameStyleEl);
      }
      const rule = sel + '{color:' + ink + '!important;-webkit-text-fill-color:' + ink + '!important;}';
      if (_nameStyleEl.textContent.indexOf(rule) === -1) {
        _nameStyleEl.textContent += '\n' + rule;
      }
    }

    let n = 0;
    const visit = (scope) => {
      if (!scope || !scope.querySelectorAll) return;
      for (const el of scope.querySelectorAll('span, a, div')) {
        if (isNameSpan(el)) {
          paintNameChain(el);
          n++;
        }
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    return n;
  }

  // ---------------- top bar: Create + bell -> neon red --------------
  // In the 2026 view-model build the white pill fills on these two
  // buttons sit on inner <div> shape nodes, several of them inside
  // shadow roots that page CSS can't reach (the old
  // ytd-topbar-go-to-create-button markup is gone). Same problem as
  // the feed text, so pin the fill INLINE across shadow roots with the
  // proven pinInk() pattern. Only the BACKGROUND is painted — the
  // "Create" text and the bell icon keep their own colors, so both
  // stay readable on the red. The avatar photo is never touched
  // (img / yt-img-shadow are skipped), and detection is buttonish +
  // text/class-verified so the search box and chips can't be caught.
  const TOPBAR_SKIP_TAGS = { img: 1, picture: 1, video: 1, canvas: 1, svg: 1, 'yt-img-shadow': 1 };

  function paintBg(el, color, keepImage) {
    if (!el) return;
    // Icon-sprite guard: the bell's glyph is a background-IMAGE on an
    // inner <div> (YouTube's icon trick). Wiping background-image
    // turned the pill into a blank red square — so only clear images
    // that are NOT url()/data icons (those are pill fills, never the
    // glyph itself).
    // v38 (Floorp bell fix): with keepImage=true we NEVER wipe
    // background-image, not even when the probe can't see one. On
    // Gecko the sprite sometimes reads as 'none' at probe time, and
    // the leftover inline !important then killed the icon for good
    // (the "bell turns into a red box, refresh fixes it" bug). The
    // bell pill's fill is a background-COLOR, so color-only is all
    // it needs.
    let wipeImage = !keepImage;
    if (!keepImage) {
      try {
        const bi = getComputedStyle(el).backgroundImage;
        if (bi && bi !== 'none' && (bi.indexOf('url(') !== -1 || bi.indexOf('data:') !== -1)) wipeImage = false;
      } catch (e) { /* keep wiping */ }
    }
    if (styleOk(el)) {
      el.style.setProperty('background-color', color, 'important');
      if (wipeImage) el.style.setProperty('background-image', 'none', 'important');
      return;
    }
    // Fallback for Symbol-`style` elements: the style ATTRIBUTE still
    // feeds the CSS cascade when the IDL getter is shadowed.
    if (el.setAttribute) {
      let st = (el.getAttribute('style') || '') + 'background-color:' + color + '!important;';
      if (wipeImage) st += 'background-image:none!important;';
      el.setAttribute('style', st);
    }
  }

  function isCreateNode(el) {
    const tag = (el.tagName || '').toLowerCase();
    const cls = classNameStr(el);
    const buttonish =
      tag === 'button' || tag === 'ytd-button-renderer' || tag === 'yt-button-view-model' ||
      /utton|action/i.test(cls);
    if (!buttonish) return false;
    const txt = (el.textContent || '').trim();
    if (txt && txt.length <= 12 && /^create$/i.test(txt)) return true;
    const meta = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || '')) || '').trim();
    if (meta && /^create\b/i.test(meta)) return true;
    return /create/i.test(cls);
  }

  function collectTopbarTargets() {
    const targets = new Set();
    // The bell: one unique element on the whole page — grab it direct.
    const bell = document.querySelector('ytd-notification-topbar-button-renderer');
    if (bell) targets.add(bell);
    // Create: scoped to the top-bar roots first, with a whole-app
    // fallback if the root tag changed in a future build.
    let foundCreate = false;
    const scan = (root) => {
      const walk = (node) => {
        if (!node.querySelectorAll) return;
        for (const el of node.querySelectorAll('*')) {
          if (isCreateNode(el)) { targets.add(el); foundCreate = true; }
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(root);
    };
    for (const root of document.querySelectorAll('tp-yt-app-banner, ytd-appbar-renderer, ytd-topbar-renderer')) scan(root);
    if (!foundCreate) scan(document.querySelector('ytd-app') || document.documentElement);
    return targets;
  }

  // v38 (Floorp bell fix): the bell's glyph is a background-IMAGE sprite.
  // On Gecko that sprite sometimes reads as 'none' at probe time, so the
  // inline wipe would stay and the icon would die (the red-box bug). The
  // bell therefore gets keepImage=true — it never needs an image wiped,
  // its fill is a background-COLOR anyway.
  function isBellTarget(el) {
    if (!el || !el.tagName) return false;
    if ((el.tagName || '').toLowerCase() === 'ytd-notification-topbar-button-renderer') return true;
    if (el.id === 'notifications-button') return true;
    const meta = (el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('data-test') || '')) || '';
    return /notification/i.test(meta);
  }

  // v39 (Floorp bell "red box" fix): the live DOM probe showed EVERY node
  // of the bell's icon chain got the red background pinned inline:
  //   yt-icon-badge-shape > div.ytSpecIconBadgeShapeHost > div...Icon
  //   > span.ytIconWrapperHost > span.yt-icon-shape > div(100%x100%)
  //   > svg > path
  // In Floorp (Gecko) that chain renders as a SOLID RED SQUARE around
  // the thin white bell glyph -> "the bell turns into a box" (refresh
  // temporarily restores it until the next re-render repaints it).
  // Fix: for the bell target, paint ONLY the button shell (root,
  // yt-icon-button, button, hover/tooltip layers) and never the icon
  // chain — the white bell then sits straight on the red button.
  const BELL_GLYPH_TAGS = { svg: 1, path: 1, g: 1, circle: 1, rect: 1, line: 1, ellipse: 1, polygon: 1, polyline: 1, image: 1 };
  const BELL_ICON_CLASS_RE = /yticonbadge|iconbadge|badge-?shape|iconwrapperhost|iconwrapper|yt-icon-shape|icon-shape|yticonshape/i;

  function isBellGlyphEl(el) {
    if (!el || !el.tagName) return false;
    const tag = (el.tagName || '').toLowerCase();
    if (BELL_GLYPH_TAGS[tag]) return true;
    if (BELL_ICON_CLASS_RE.test(classNameStr(el))) return true;
    // The plain <div> that directly hosts the <svg> (100%x100%, fill:currentcolor)
    if (el.children) {
      for (const c of el.children) {
        if ((c.tagName || '').toLowerCase() === 'svg') return true;
      }
    }
    return false;
  }

  // v44 (Floorp bell "red box" fix, part 2): make the white glyph
  // bulletproof in BOTH engines. Whatever YouTube draws it with — an
  // <svg> (fill: currentcolor), a background-image sprite, or a plain
  // white background-color div — the icon chain's COLOR and FILL are
  // pinned to white with !important, and nothing in the theme paints
  // the chain's background anymore (v39 JS skip + v44 narrowed CSS).
  // Red pill + white glyph, guaranteed, even when YouTube re-renders.
  function forceBellGlyphWhite(bell) {
    if (!bell) return 0;
    let n = 0;
    const isGlyphTag = (el) => !!BELL_GLYPH_TAGS[(el.tagName || '').toLowerCase()];
    const pin = (el, force) => {
      if (!el) return;
      if (!force && !isBellGlyphEl(el) && !isGlyphTag(el)) return;
      try {
        if (styleOk(el)) {
          el.style.setProperty('color', '#ffffff', 'important');
          if (isGlyphTag(el)) el.style.setProperty('fill', '#ffffff', 'important');
          n++;
        } else if (el.setAttribute) {
          let st = (el.getAttribute('style') || '') + 'color:#ffffff!important;';
          if (isGlyphTag(el)) st += 'fill:#ffffff!important;';
          el.setAttribute('style', st);
          n++;
        }
      } catch (e) { /* ignore */ }
    };
    pin(bell, true); // root color cascades into any currentcolor glyph
    const walk = (scope) => {
      if (!scope.querySelectorAll) return;
      for (const el of scope.querySelectorAll('*')) {
        pin(el, false);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(bell);
    if (bell.shadowRoot) walk(bell.shadowRoot);
    return n;
  }

  function themeTopbarButtons() {
    if (!document.body) return 0;
    let n = 0;
    for (const target of collectTopbarTargets()) {
      const keepImage = isBellTarget(target);
      const walk = (node) => {
        paintBg(node, RED, keepImage);
        if (!node.querySelectorAll) return;
        for (const el of node.querySelectorAll('*')) {
          const tag = (el.tagName || '').toLowerCase();
          if (TOPBAR_SKIP_TAGS[tag]) continue; // never the avatar/photo
          if (keepImage && isBellGlyphEl(el)) continue; // v39: never paint the bell's icon chain
          paintBg(el, RED, keepImage);
          if (el.shadowRoot && !(keepImage && isBellGlyphEl(el))) walk(el.shadowRoot);
        }
      };
      walk(target);
      if (keepImage) forceBellGlyphWhite(target); // v44: pin the bell glyph white (Gecko)
      n++;
    }
    ensureBellIcon(); // safety net: the bell must never be a blank square
    if (n) console.log('[PSW] ' + VERSION + ' top bar: Create + bell painted neon red on ' + n + ' target(s) ✓');
    return n;
  }



  // ---------------- search box: colored placeholder + magnifier ----
  // The "Search or ask a question" placeholder and the magnifier
  // icon get theme-colored text with a dark outline so they pop
  // against any wallpaper. Walks ALL shadow roots to find the
  // actual <input> element (2026 YouTube nests it deep).
  const SEARCH_INK = '#ff2e92';
  const SEARCH_OUTLINE = '0 0 3px rgba(0,0,0,0.85), 1px 1px 2px rgba(0,0,0,0.7)';

  function paintSearchBox() {
    if (!document.body) return 0;
    console.log('[PSW] ' + VERSION + ' paintSearchBox() called');
    let n = 0;

    // Walk EVERY shadow root in the page looking for search inputs
    const walkAll = (root) => {
      if (!root.querySelectorAll) return;
      // Find all inputs / text areas
      for (const el of root.querySelectorAll('input, textarea')) {
        const tag = (el.tagName || '').toLowerCase();
        const ph = el.getAttribute('placeholder') || '';
        const parent = el.parentElement;
        const pcls = parent ? (parent.className && typeof parent.className === 'string' ? parent.className : '') : '';
        const gcls = el.getAttribute('class') || '';
        // Match: has a placeholder, or lives in a searchbox container
        if (ph && ph.length > 0) {
          el.style.setProperty('color', SEARCH_INK, 'important');
          el.style.setProperty('caret-color', SEARCH_INK, 'important');
          n++;
        }
        if (/searchbox|search-?input|search-?icon/i.test(pcls + ' ' + gcls)) {
          el.style.setProperty('color', SEARCH_INK, 'important');
          el.style.setProperty('caret-color', SEARCH_INK, 'important');
          n++;
        }
      }
      // Magnifier / search icons: svg, img, or background-image sprites
      for (const el of root.querySelectorAll('*')) {
        const tag = (el.tagName || '').toLowerCase();
        if (tag === 'svg' || tag === 'img') {
          const cls = (el.className && typeof el.className === 'string') ? el.className : '';
          const parent = el.parentElement;
          const pcls = parent ? (parent.className && typeof parent.className === 'string' ? parent.className : '') : '';
          if (/search|magnifier/i.test(cls + ' ' + pcls)) {
            el.style.setProperty('filter',
              'drop-shadow(0 0 2px rgba(0,0,0,0.85)) drop-shadow(1px 1px 1px rgba(0,0,0,0.6))',
              'important');
            n++;
          }
        }
        // Recurse into shadow roots
        if (el.shadowRoot) walkAll(el.shadowRoot);
      }
    };

    walkAll(document);

    if (n) console.log('[PSW] ' + VERSION + ' search box: ' + n + ' element(s) painted ✓');
    else console.log('[PSW] ' + VERSION + ' search box: no inputs found');
    return n;
  }


  // ---------------- hashtags -> neon light blue -------------------
  // Paints #TikTok #Kasha #SpedUp etc. in the video description /
  // metadata area. Uses the same neon blue as the Ask AI button.
  const TAG_BLUE = '#25c9ff';

  function paintHashtags(root) {
    if (!root || !root.querySelectorAll) return 0;
    let n = 0;
    const visit = (scope) => {
      if (!scope || !scope.querySelectorAll) return;
      // Find elements whose text starts with # (hashtag pattern)
      for (const el of scope.querySelectorAll('span, a, yt-formatted-string, div')) {
        const text = (el.textContent || '').trim();
        // Match hashtags: #Word or #Word followed by space/another #
        if (/^#[\w\d]+$/.test(text) || /^#[\w\d]+\s/.test(text)) {
          el.style.setProperty('color', TAG_BLUE, 'important');
          el.style.setProperty('text-decoration', 'none', 'important');
          n++;
        }
      }
      // Also catch inline hashtags within longer text (e.g. "660 views 12h ago #TikTok #Kasha")
      for (const el of scope.querySelectorAll('*')) {
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    if (n) console.log('[PSW] ' + VERSION + ' hashtags: ' + n + ' tagged neon blue ✓');
    return n;
  }

  // ---------------- search-by-voice (mic) button -> neon purple ----
  // 2026 build: the mic is a button-view-model host whose real
  // <button> lives in a shadow root (same as Create/bell), so CSS
  // alone can't reach it. Detection is voice-specific (aria-label /
  // title / data-test), so the plain "Search" magnifier next door
  // can't be caught. paintBg() keeps the mic glyph's url()/data
  // sprite, TOPBAR_SKIP_TAGS leaves svg/img alone, and the named
  // animation shapes are skipped (v34 flicker lesson).
  const MIC_SKIP_RE = /touch-?feedback|light-?shape|ripple|focus-?ring|hover-?shape|halo/i;

  function isMicNode(el) {
    const tag = (el.tagName || '').toLowerCase();
    const cls = classNameStr(el);
    const buttonish =
      tag === 'button' || tag === 'button-view-model' || tag === 'ytd-button-renderer' || tag === 'yt-button-view-model' ||
      /utton|action/i.test(cls);
    if (!buttonish) return false;
    const meta = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || '')) || '').trim();
    // "Search with your voice" / "Voice search" style labels only —
    // a bare "Voice" (category chip, live-audio, etc.) must NOT match.
    if (meta && /(search[\s\S]{0,40}(voice|microphone)|(voice|microphone)[\s\S]{0,40}search|microphone)/i.test(meta)) return true;
    const dt = ((el.getAttribute && (el.getAttribute('data-test') || el.getAttribute('data-test-button') || '')) || '').toLowerCase();
    if (dt && /(voice|microphone)/.test(dt)) return true;
    return /voice|microphone/i.test(cls);
  }

  function paintMicTree(root) {
    const walk = (node) => {
      paintBg(node, INK_META);
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('*')) {
        const tag = (el.tagName || '').toLowerCase();
        if (TOPBAR_SKIP_TAGS[tag]) continue; // never the mic glyph
        if (MIC_SKIP_RE.test(classNameStr(el))) continue; // leave hover/press animation layers alone
        paintBg(el, INK_META);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(root);
  }

  function paintMicButton() {
    if (!document.body) return 0;
    let painted = 0;
    const seen = new Set();
    const walk = (node) => {
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('*')) {
        if (TOPBAR_SKIP_TAGS[(el.tagName || '').toLowerCase()]) continue;
        if (isMicNode(el) && !seen.has(el)) {
          seen.add(el);
          paintMicTree(el);
          // The pill's white surface layer is often a SIBLING of the
          // shadow <button>, so paint the host too when we matched
          // inside its shadow root.
          if (el.host && !seen.has(el.host)) { seen.add(el.host); paintMicTree(el.host); }
          painted++;
        }
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    for (const r of document.querySelectorAll('tp-yt-app-banner, ytd-appbar-renderer, ytd-topbar-renderer, ytd-searchbox, yt-searchbox')) walk(r);
    if (!painted) walk(document.body); // 2026 build may have renamed the banner tags — whole-page fallback
    if (painted) console.log('[PSW] ' + VERSION + ' mic button painted neon purple on ' + painted + ' target(s) ✓');
    else console.log('[PSW] ' + VERSION + ' mic button: no voice button found in DOM (need aria-label info)');
    return painted;
  }

  function ensureBellIcon() {
    const bell = document.querySelector('ytd-notification-topbar-button-renderer');
    if (!bell) return;
    // A glyph carrier = an svg/img, or any element whose background is a
    // url()/data image (that's how YouTube draws the bell sprite). If
    // none survived, paint a white bell over the red pill ourselves.
    // v38: also look INSIDE shadow roots — the 2026 glyph can be an
    // <svg> parked in a shadow root, which the old flat light-DOM check
    // missed, so the fallback bell got double-painted over the real one.
    const glyphIn = (scope) => {
      if (!scope || !scope.querySelectorAll) return false;
      for (const el of scope.querySelectorAll('svg, img, picture')) {
        if (el.id === 'psw-bell-fallback') continue;
        return true;
      }
      for (const el of scope.querySelectorAll('*')) {
        try {
          const bi = getComputedStyle(el).backgroundImage;
          if (bi && bi !== 'none' && (bi.indexOf('url(') !== -1 || bi.indexOf('data:') !== -1)) return true;
        } catch (e) { /* keep looking */ }
        if (el.shadowRoot && glyphIn(el.shadowRoot)) return true;
      }
      return false;
    };
    if (glyphIn(bell)) return;
    if (bell.querySelector('#psw-bell-fallback')) return;
    const ns = 'http://www.w3.org/2000/svg';
    const fb = document.createElementNS(ns, 'svg');
    fb.id = 'psw-bell-fallback';
    fb.setAttribute('viewBox', '0 0 24 24');
    fb.setAttribute('width', '22');
    fb.setAttribute('height', '22');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M12 22a2.007 2.007 0 0 0 2-2h-4a2.007 2.007 0 0 0 2 2zm5-6v-5c0-3.07-1.63-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C6.63 5.36 5 7.92 5 11v5l-2 2v1h18v-1l-2-2z');
    p.setAttribute('fill', '#ffffff');
    fb.appendChild(p);
    fb.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;z-index:2147483647;';
    bell.setAttribute('style', (bell.getAttribute('style') || '') + 'position:relative;');
    bell.appendChild(fb);
    console.log('[PSW] ' + VERSION + ' bell glyph missing — drew a white bell fallback ✓');
  }

  function unpinTopbarButtons() {
    const fb = document.getElementById('psw-bell-fallback');
    if (fb) fb.remove();
    const clearBg = (el) => {
      if (!el) return;
      if (styleOk(el)) {
        el.style.removeProperty('background-color');
        el.style.removeProperty('background-image');
      } else if (el.removeAttribute) {
        el.removeAttribute('style');
      }
    };
    for (const target of collectTopbarTargets()) {
      const isBell = isBellTarget(target);
      const walk = (node) => {
        clearBg(node);
        if (isBell && styleOk(node)) {
          node.style.removeProperty('color'); // v44: also un-pin the glyph pins
          node.style.removeProperty('fill');
        }
        if (!node.querySelectorAll) return;
        for (const el of node.querySelectorAll('*')) {
          if (TOPBAR_SKIP_TAGS[(el.tagName || '').toLowerCase()]) continue;
          clearBg(el);
          if (isBell && isBellGlyphEl(el) && styleOk(el)) {
            el.style.removeProperty('color'); // v44: also un-pin the glyph pins
            el.style.removeProperty('fill');
          }
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(target);
    }
  }

  // ---------------- watch page: subscribe row + Ask AI (v31) --------
  // Subscribe button  -> neon red   (same red as Create/bell; the
  //                                  "Subscribe" text is pinned white
  //                                  so it reads on the red)
  // Subscriber count  -> neon green (beats the neon-purple meta rule:
  //                                  scoped to the count + inline)
  // Ask AI button     -> neon blue on a dark pill, same treatment as
  //                                  the like/share/save cluster.
  // The 2026 view-model build parks pill fills and text colors on
  // inner nodes, several inside shadow roots page CSS can't reach, so
  // theme.css is pass one and this walk is the inline !important
  // hammer — same proven pattern as the top bar buttons.
  const SUB_GREEN = '#39ff14'; // neon green: subscriber count
  const ASK_BLUE = '#25c9ff';  // neon blue: Ask AI (matches like button)
  const ASK_PILL = 'rgba(10, 6, 30, 0.55)';
  const BUTTONISH_RE = /utton|action/i;

  function isButtonish(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'button' || tag === 'a') return true;
    if (el.getAttribute && el.getAttribute('role') === 'button') return true;
    if (tag === 'ytd-button-renderer' || tag === 'yt-button-view-model') return true;
    // v34: 2026 view-model hosts (button-view-model, yt-icon-button, ...)
    if (/button|action|view-?model$/.test(tag)) return true;
    return BUTTONISH_RE.test(classNameStr(el));
  }

  function isSubscribeBtn(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (TOPBAR_SKIP_TAGS[tag]) return false;
    if (/subscribebutton/i.test(classNameStr(el))) return true;
    // v34: a text/aria match must be on a button-like element (or a
    // small subtree). A big row container with aria-label
    // "Subscribe to..." used to match and get painted wholesale -
    // that was the red rectangle flashing around the pill.
    let size = 0;
    try { size = el.querySelectorAll('*').length; } catch (e) { size = 99; }
    const okScope = isButtonish(el) || size <= 20;
    const txt = (el.textContent || '').trim();
    if (okScope && txt && txt.length <= 16 && /^(subscribe|subscribed)$/i.test(txt)) return true;
    const meta = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || '')) || '').trim();
    if (okScope && meta && meta.length <= 40 && /^subscribe\b/i.test(meta)) return true;
    return false;
  }

  function isSubscriberCount(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'img' || tag === 'picture' || tag === 'svg' || tag === 'button' || tag === 'a' || tag === 'video' || tag === 'canvas') return false;
    const txt = (el.textContent || '').trim();
    if (!txt || txt.length > 30) return false;
    if (/^subscribed/i.test(txt)) return false; // the state label, not the count
    return /\d/.test(txt) && /subscriber/i.test(txt);
  }

  function isAskAiBtn(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (TOPBAR_SKIP_TAGS[tag]) return false;
    const txt = (el.textContent || '').trim();
    // v32: broadened — 2026 builds label this "Ask Gemini" / "AI" etc.
    if (txt && txt.length <= 24 && /^(ask\s*ai|ask|ai|gemini|ask\s*gemini)$/i.test(txt)) return true;
    const meta = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || '')) || '').trim();
    if (meta && meta.length <= 60 && /ask\s*(me\s*about\s*)?ai|ask\s*gemini|ask\s*about|gemini/i.test(meta)) return true;
    const cls = classNameStr(el);
    if (/askai|ask-?ai|ask_ai|askgemini|emini|gemini/i.test(cls)) return true;
    // v34: 2026 build - YouTube's data-test hooks on the action cluster
    const dt = (el.getAttribute && (el.getAttribute('data-test-button') || el.getAttribute('data-test') || '')) || '';
    if (dt && (/^ask/i.test(dt) || /gemini/i.test(dt) || dt === 'ai')) return true;
    return false;
  }

  function pinColor(el, color) {
    if (!el) return;
    if (styleOk(el)) {
      el.style.setProperty('color', color, 'important');
      el.style.setProperty('fill', color, 'important');
      return;
    }
    if (el.setAttribute) {
      let st = (el.getAttribute('style') || '') + 'color:' + color + '!important;fill:' + color + '!important;';
      el.setAttribute('style', st);
    }
  }
  // v33: crisp dark outline around the neon-green subscriber count so it
  // stays readable over the busy key-art (hard edges, no blur).
  function paintOutline(el) {
    const W = '1.5px';
    const C = 'rgba(0, 0, 0, 0.85)';
    if (!el) return;
    if (styleOk(el)) {
      el.style.setProperty('-webkit-text-stroke', W + ' ' + C, 'important');
      el.style.setProperty('paint-order', 'stroke fill', 'important');
      return;
    }
    if (el.setAttribute) {
      let st = (el.getAttribute('style') || '') +
        '-webkit-text-stroke:' + W + ' ' + C + '!important;paint-order:stroke fill!important;';
      el.setAttribute('style', st);
    }
  }

  // v32: an element we intentionally theme (subscribe pill, Ask AI,
  // subscriber count). The dark-panel cleaners MUST NOT wipe these —
  // the v31 flicker came from clearWatchDark()/the style guard
  // resetting our opaque fill to transparent, then the retheme
  // repainting it red, every 400ms.
  function isThemedControl(el) {
    if (!el || !el.closest) return false;
    // v34: 2026 action-cluster hosts (button-view-model + the cluster
    // itself) are ours too - never let the dark-panel cleaners wipe
    // the Ask AI pill we paint on them.
    const tag = (el.tagName || '').toLowerCase();
    if (/watch-?action|action-?buttons|button-?view-?model/i.test(tag)) return true;
    try {
      if (el.closest('button, a, [role="button"], button-view-model, yt-button-view-model, ytd-button-renderer')) return true;
    } catch (e) { /* detached node */ }
    return /subscribe|subscriber|askai|ask-?ai|ask_ai|emini|gemini|watch-?action|action-?buttons/i.test(classNameStr(el));
  }

  function paintSubscribeRow() {
    if (!document.body) return;
    const subs = new Set();
    const counts = new Set();
    const asks = new Set();
    const seen = new Set();

    // 1) subscribe button + subscriber count: anchored on the owner row
    //    and the subscribe area — small subtrees, cheap to walk.
    let ownerRoots = [];
    try {
      ownerRoots = Array.prototype.slice.call(document.querySelectorAll(
        'ytd-video-owner-renderer, ytd-watch-metadata, yt-video-owner-view-model, ' +
        '[class*="ubscribe" i], [class*="ubscriber" i]'));
    } catch (e) { ownerRoots = []; }
    const walkOwner = (root) => {
      if (!root.querySelectorAll) return;
      const visit = (node) => {
        for (const el of node.querySelectorAll('*')) {
          if (seen.has(el)) continue;
          seen.add(el);
          if (isSubscribeBtn(el)) subs.add(el);
          else if (isSubscriberCount(el)) counts.add(el);
          else if (isAskAiBtn(el)) asks.add(el);
          if (el.shadowRoot) walkOwner(el.shadowRoot);
        }
      };
      visit(root);
    };
    for (const r of ownerRoots) walkOwner(r);

    // 2) Ask AI fallback: buttonish elements only (cheap text check),
    //    whole app — the button may sit near the video or in comments.
    //    v32: pierce shadow roots — the button usually lives inside a
    //    yt-* web-component shadow root that a flat light-DOM query
    //    never crosses (that is why it stayed white in v31).
    const deepCollectButtonish = (root, out, cap) => {
      if (!root || !root.querySelectorAll) return;
      let n = 0;
      const visit = (scope) => {
        if (n >= cap) return;
        let list;
        try {
          list = scope.querySelectorAll('button, a, [role="button"], ytd-button-renderer, yt-button-view-model, button-view-model, yt-icon-button, yt-interaction');
        } catch (e) { list = []; }
        for (const el of list) {
          if (n >= cap) break;
          n++;
          out.push(el);
          if (el.shadowRoot) visit(el.shadowRoot);
        }
      };
      visit(root);
    };
    let appEls = [];
    try {
      deepCollectButtonish(document.querySelector('ytd-watch-flexy') || document.body, appEls, 5000);
    } catch (e) { appEls = []; }
    for (const el of appEls) {
      if (seen.has(el)) continue;
      if (isSubscribeBtn(el)) subs.add(el);
      else if (isAskAiBtn(el)) asks.add(el);
    }
    // v34: Ask AI lives in the SAME action cluster as like/share/save
    // (which turn neon blue via theme.css on their plain <button>
    // nodes). In the 2026 build the Ask AI control is a custom-element
    // host whose real button sits in a SHADOW root - pierce every
    // shadow root inside the cluster and re-test.
    try {
      const clusters = document.querySelectorAll(
        'ytd-watch-action-buttons, yt-watch-action-buttons, ' +
        '#top-level-buttons-computed, ytd-action-bar');
      const visitCluster = (scope) => {
        if (!scope || !scope.querySelectorAll) return;
        for (const el of scope.querySelectorAll('*')) {
          if (seen.has(el)) continue;
          seen.add(el);
          if (isAskAiBtn(el)) asks.add(el);
          else if (isSubscribeBtn(el)) subs.add(el);
          if (el.shadowRoot) visitCluster(el.shadowRoot);
        }
      };
      for (const cl of clusters) {
        visitCluster(cl);
        if (cl.shadowRoot) visitCluster(cl.shadowRoot);
      }
    } catch (e) { /* ignore */ }
    // v32 one-shot diagnostic: if Ask AI is STILL not found, dump the
    // buttonish candidates so the exact markup can be identified.
    if (onWatchPage() && asks.size === 0) {
      const bits = [];
      for (const el of appEls) {
        if (bits.length >= 60) break;
        if (!el || !el.tagName) continue;
        const txt = ((el.textContent || '').trim().replace(/\s+/g, ' ')).slice(0, 30);
        const aria = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || '')) || '').slice(0, 50);
        let cls = '';
        try { cls = (typeof el.className === 'string' ? el.className : ((el.className && el.className.baseVal) || '')).toString(); } catch (e) { cls = ''; }
        const dt = ((el.getAttribute && (el.getAttribute('data-test-button') || el.getAttribute('data-test') || '')) || '').slice(0, 24);
        bits.push(el.tagName.toLowerCase() + '|' + cls.slice(0, 60) + '|' + dt + '|' + aria + '|' + txt);
      }
      if (bits.length) console.log('[PSW-DIAG-ASKAI] ' + VERSION + ' candidates: ' + bits.join(' ;; '));
    }

    // v34: paint only the innermost nested match - the 2026 host AND
    // its shadow <button> both match, and painting the outer one used
    // to flash a colored rectangle bigger than the pill.
    const sizeOf = (el) => {
      let n = 0;
      const walkS = (scope) => {
        if (!scope || !scope.querySelectorAll || n > 300) return;
        let kids = [];
        try { kids = Array.from(scope.querySelectorAll('*')); } catch (e) { return; }
        for (const k of kids) { n++; if (k.shadowRoot) walkS(k.shadowRoot); }
      };
      walkS(el);
      try { if (el.shadowRoot) walkS(el.shadowRoot); } catch (e) { /* ignore */ }
      return n;
    };
    const inTree = (outer, inner) => {
      if (outer === inner) return true;
      try { if (outer.contains && outer.contains(inner)) return true; } catch (e) { /* ignore */ }
      let sr = null;
      try { sr = outer.shadowRoot; } catch (e) { sr = null; }
      if (!sr || !sr.querySelectorAll) return false;
      let kids = [];
      try { kids = Array.from(sr.querySelectorAll('*')); } catch (e) { return false; }
      for (const n2 of kids) {
        if (n2 === inner) return true;
        if (n2.shadowRoot) {
          let k2 = [];
          try { k2 = Array.from(n2.shadowRoot.querySelectorAll('*')); } catch (e) { k2 = []; }
          if (k2.includes(inner)) return true;
        }
      }
      return false;
    };
    const dedupe = (set) => {
      const arr = Array.from(set).sort((a, b) => sizeOf(a) - sizeOf(b));
      const keep = [];
      for (const el of arr) {
        if (keep.some((k) => inTree(el, k))) continue; // a smaller match lives inside it
        keep.push(el);
      }
      return keep;
    };
    // v34: the pill fill gets the color - hover/press feedback shapes
    // and offset halo layers keep their own (transparent/white) fill
    // so YouTube can animate them without a stray red/blue rectangle.
    const BG_SKIP_RE = /touch-?feedback|light-?shape|ripple|focus-?ring|hover-?shape|halo/i;
    const paintPill = (btn, bg, ink) => {
      let btnRect = null;
      try { btnRect = btn.getBoundingClientRect(); } catch (e) { btnRect = null; }
      const isHalo = (el) => {
        if (BG_SKIP_RE.test(classNameStr(el))) return true;
        if (!btnRect) return false;
        let r;
        try { r = el.getBoundingClientRect(); } catch (e) { return false; }
        if (!r.width || !r.height || !btnRect.width) return false;
        const sameSize = Math.abs(r.width - btnRect.width) <= 2 && Math.abs(r.height - btnRect.height) <= 2;
        const offset = Math.abs(r.top - btnRect.top) > 2 || Math.abs(r.left - btnRect.left) > 2;
        return sameSize && offset;
      };
      const walk = (node) => {
        if (isHalo(node)) return;
        paintBg(node, bg);
        pinColor(node, ink);
        if (!node.querySelectorAll) return;
        for (const el of node.querySelectorAll('*')) {
          if (TOPBAR_SKIP_TAGS[(el.tagName || '').toLowerCase()]) continue; // never the avatar/photo
          if (isHalo(el)) continue;
          paintBg(el, bg);
          pinColor(el, ink);
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(btn);
    };
    for (const btn of dedupe(subs)) paintPill(btn, RED, '#ffffff');
    for (const span of counts) {
      pinColor(span, SUB_GREEN);
      paintOutline(span);
    }
    for (const ask of dedupe(asks)) paintPill(ask, ASK_PILL, ASK_BLUE);
    if (subs.size || counts.size || asks.size) {
      console.log('[PSW] ' + VERSION + ' watch row: ' + subs.size + ' subscribe -> neon red, ' +
        counts.size + ' subscriber count(s) -> neon green, ' + asks.size + ' Ask AI -> neon blue');
    }
  }

  function unpinSubscribeRow() {
    if (!document.body) return;
    const clear = (el) => {
      if (!el) return;
      if (styleOk(el)) {
        el.style.removeProperty('color');
        el.style.removeProperty('fill');
        el.style.removeProperty('background-color');
        el.style.removeProperty('background-image');
      } else if (el.removeAttribute) {
        el.removeAttribute('style');
      }
    };
    const targets = new Set();
    let ownerRoots = [];
    try {
      ownerRoots = Array.prototype.slice.call(document.querySelectorAll(
        'ytd-video-owner-renderer, ytd-watch-metadata, yt-video-owner-view-model, ' +
        '[class*="ubscribe" i], [class*="ubscriber" i]'));
    } catch (e) { ownerRoots = []; }
    const collect = (node) => {
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('*')) {
        if (isSubscribeBtn(el) || isSubscriberCount(el) || isAskAiBtn(el)) targets.add(el);
        if (el.shadowRoot) collect(el.shadowRoot);
      }
    };
    for (const r of ownerRoots) collect(r);
    for (const t of targets) {
      clear(t);
      if (t.querySelectorAll) {
        for (const el of t.querySelectorAll('*')) clear(el);
        if (t.shadowRoot) {
          (function sw(n) {
            if (!n.querySelectorAll) return;
            for (const el of n.querySelectorAll('*')) clear(el);
            if (el.shadowRoot) sw(el.shadowRoot);
          })(t.shadowRoot);
        }
      }
    }
  }

  // ---------------- top bar: hamburger (next to logo) -> hot pink ----
  // The white 3-bar icon sits inside a shadow root in the 2026 build
  // (or is drawn as a background-image sprite — the bell's trick), so
  // page CSS !important can't reach it. Pin color/fill/stroke INLINE
  // across shadow roots; if the glyph is a sprite or <img>, hide it
  // and draw our own hot-pink 3-bar glyph on top. The avatar is a
  // different button on the right side, never touched.
  const HAM_INK = '#ff2e92'; // hot pink, same as the titles

  function isHamburgerMeta(el) {
    const meta = ((el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title') || '')) || '').trim();
    return !!meta && /^(menu|hamburger)\b/i.test(meta) && !/notif|avatar/i.test(meta);
  }

  function findHamburger() {
    const roots = Array.prototype.slice.call(
      document.querySelectorAll('tp-yt-app-banner, ytd-appbar-renderer, ytd-topbar-renderer'));
    if (!roots.length) roots.push(document.body);
    // Pass 1: aria-label/title says "Menu" somewhere under a top-bar root
    const metaCandidates = [];
    const collectMeta = (node) => {
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('*')) {
        if (isHamburgerMeta(el)) metaCandidates.push(el);
        if (el.shadowRoot) collectMeta(el.shadowRoot);
      }
    };
    for (const r of roots) collectMeta(r);
    let viable = metaCandidates.filter((el) => {
      let r; try { r = el.getBoundingClientRect(); } catch (e) { return false; }
      return r.width >= 4 && r.height >= 4 && r.top < 120;
    });
    if (viable.length) {
      viable.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return (ra.top - rb.top) || (ra.left - rb.left);
      });
      return viable[0];
    }
    // Pass 2: leftmost visible button in the top-bar strip — the
    // hamburger sits left of the logo; the search box's buttons start
    // much further right, sidebar buttons sit below the strip.
    let best = null, bestLeft = Infinity;
    const consider = (node) => {
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('button')) {
        let r; try { r = el.getBoundingClientRect(); } catch (e) { continue; }
        if (r.width < 8 || r.height < 8 || r.top < 0 || r.top > 90 || r.left < 0) continue;
        if (r.left < bestLeft) { bestLeft = r.left; best = el; }
      }
    };
    for (const r of roots) consider(r);
    return best;
  }

  function paintHamInk(el) {
    if (!el) return;
    if (styleOk(el)) {
      el.style.setProperty('color', HAM_INK, 'important');
      el.style.setProperty('fill', HAM_INK, 'important');
      el.style.setProperty('stroke', HAM_INK, 'important');
    } else if (el.setAttribute) {
      el.setAttribute('style', (el.getAttribute('style') || '') +
        'color:' + HAM_INK + '!important;fill:' + HAM_INK + '!important;stroke:' + HAM_INK + '!important;');
    }
  }

  function drawHamGlyph(root) {
    if (root.querySelector && root.querySelector('#psw-ham-fallback')) return;
    const ns = 'http://www.w3.org/2000/svg';
    const fb = document.createElementNS(ns, 'svg');
    fb.id = 'psw-ham-fallback';
    fb.setAttribute('viewBox', '0 0 24 24');
    fb.setAttribute('width', '20');
    fb.setAttribute('height', '20');
    for (const y of [5, 11, 17]) {
      const bar = document.createElementNS(ns, 'rect');
      bar.setAttribute('x', '3');
      bar.setAttribute('y', String(y - 1.5));
      bar.setAttribute('width', '18');
      bar.setAttribute('height', '3');
      bar.setAttribute('rx', '1.5');
      bar.setAttribute('fill', HAM_INK);
      fb.appendChild(bar);
    }
    fb.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:none;z-index:2147483647;';
    if (styleOk(root)) root.style.setProperty('position', 'relative', 'important');
    else root.setAttribute('style', (root.getAttribute('style') || '') + 'position:relative!important;');
    root.appendChild(fb);
    console.log('[PSW] ' + VERSION + ' hamburger glyph redrawn as hot pink 3-bar');
  }

  function pinkifyHamburger() {
    if (!document.body) return 0;
    const ham = findHamburger();
    if (!ham) return 0;
    let sprite = null, imgGlyph = null;
    const walk = (node) => {
      paintHamInk(node);
      if (!sprite) {
        try {
          const bi = getComputedStyle(node).backgroundImage;
          if (bi && bi !== 'none' && (bi.indexOf('url(') !== -1 || bi.indexOf('data:') !== -1)) sprite = node;
        } catch (e) { /* unreadable - fine */ }
      }
      if (!imgGlyph && (node.tagName || '').toLowerCase() === 'img') imgGlyph = node;
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('*')) walk(el);
    };
    walk(ham);
    if (ham.setAttribute) ham.setAttribute('data-psw-ham', '1');
    if (sprite || imgGlyph) {
      // The glyph is a white sprite/image: color/fill can't tint it, so
      // hide it and draw our own hot-pink 3-bar glyph on top.
      for (const g of [sprite, imgGlyph]) {
        if (!g) continue;
        if (styleOk(g)) g.style.setProperty('opacity', '0', 'important');
        else g.setAttribute('style', (g.getAttribute('style') || '') + 'opacity:0!important;');
      }
      drawHamGlyph(ham);
    } else {
      console.log('[PSW] ' + VERSION + ' hamburger pinned hot pink');
    }
    return 1;
  }

  function unpinHamburger() {
    const fb = document.getElementById('psw-ham-fallback');
    if (fb) fb.remove();
    const ham = document.querySelector('[data-psw-ham]') || findHamburger();
    if (!ham) return;
    if (ham.removeAttribute) ham.removeAttribute('data-psw-ham');
    const clear = (node) => {
      if (styleOk(node)) {
        node.style.removeProperty('color');
        node.style.removeProperty('fill');
        node.style.removeProperty('stroke');
        node.style.removeProperty('position');
        node.style.removeProperty('opacity');
      } else if (node.removeAttribute) {
        node.removeAttribute('style');
      }
      if (!node.querySelectorAll) return;
      for (const el of node.querySelectorAll('*')) clear(el);
    };
    clear(ham);
  }
  function pinkifyFeed() {
    if (!document.body) return 0;
    const ink = isDarkMode() ? INK_HOT : INK_INK;
    let n = 0, inked = 0, meta = 0, names = 0;
    const cards = document.querySelectorAll(CARD_SELECTOR);
    for (const card of cards) {
      n++;
      inked += pinCard(card, ink);
      meta += purpleifyMeta(card);
    }
    // v47: creator names -> neon green on ALL feed cards (video lockups,
    // channel cards, playlist cards). Runs LAST so its inline write
    // beats the pink + purple passes above. greenifyNames() is scoped
    // to yt-content-metadata-view-model boxes, so it never touches the
    // card title — safe on every card type.
    for (const card of cards) names += greenifyNames(card);
    if (n) console.log('[PSW] feed text pinned on ' + n + ' card(s), ' + inked + ' element(s), ' + meta + ' metadata element(s) purple' + (names ? ', ' + names + ' name element(s) neon green' : ''));
    return n;
  }

  // Author name = the first short link/button in a comment thread (that's
  // the channel link in every YouTube generation), or an element carrying
  // a channel/author-name class. Everything else in the thread stays blue.
  const THREAD_SELECTOR =
    'ytd-comment-thread-renderer, ytd-comment-renderer, ' +
    '[class*="ommentThread"], [class*="ommentRenderer"], ' +
    '[class*="ommentCard"], [class*="ommentItem"]';
  const NAME_CLASS_RE = /hannelName|ommentAuthor|channel[-_]?name|omment[-_]?name/i;
  const BUTTON_WORDS_RE = /^(like|reply|share|save|report|pin|hide|show|view|more|see|add|post|send|cancel|close|load)\b/i;

  function classNameStr(el) {
    try {
      const c = el.className;
      if (c && c.baseVal !== undefined) return String(c.baseVal);
      return c ? String(c) : '';
    } catch (e) { return ''; }
  }

  function findNameEl(thread) {
    if (!thread || !thread.querySelectorAll) return null;
    // 1) explicit name classes anywhere in the thread (incl. shadow roots)
    const byClass = (root) => {
      if (!root || !root.querySelectorAll) return null;
      for (const el of root.querySelectorAll('*')) {
        if (NAME_CLASS_RE.test(classNameStr(el)) && (el.textContent || '').trim().length <= 60) return el;
      }
      if (root.shadowRoot) return byClass(root.shadowRoot);
      return null;
    };
    const named = byClass(thread);
    if (named) return named;
    // 2) first link/button with a short name-like text = the author name
    const all = thread.querySelectorAll('a, button');
    for (const el of all) {
      const t = (el.textContent || '').trim();
      if (!t || t.length > 40) continue;
      if (BUTTON_WORDS_RE.test(t)) continue;
      return el;
    }
    return null;
  }

  function blueifyComments() {
    if (!document.body) return 0;
    const redInk = isDarkMode() ? RED : INK_INK;
    const nameInk = isDarkMode() ? INK_HOT : INK_INK;
    let n = 0, inked = 0, names = 0;
    // 1) whole comment island → hot red (body text, buttons, reply box)
    for (const c of document.querySelectorAll(COMMENT_SELECTOR)) { n++; inked += pinCard(c, redInk); }
    // 2) author names → hot pink (subtree, incl. shadow text span)
    for (const t of document.querySelectorAll(THREAD_SELECTOR)) {
      const nameEl = findNameEl(t);
      if (nameEl) { pinCard(nameEl, nameInk); names++; }
    }
    if (n) console.log('[PSW] comments pinned: ' + n + ' node(s), ' + inked + ' element(s) red, ' + names + ' name(s) pink');
    return n;
  }

  // Watch page (2026 markup): the title above the video is an <h1> inside
  // ytd-watch-metadata — #video-title no longer exists — plus the
  // ytVideoAttributeViewModelTitle title. Pin them hot pink so they stay
  // readable over the bright key art.
  function pinkifyWatchTitle() {
    if (!document.body) return 0;
    const ink = isDarkMode() ? INK_HOT : INK_INK;
    const cands = new Set();
    for (const el of document.querySelectorAll('ytd-watch-metadata h1, #info h1, [class*="watchMetadata"] h1')) cands.add(el);
    for (const el of document.querySelectorAll('[class*="VideoAttributeViewModelTitle"]')) cands.add(el);
    let nodes = 0, inked = 0, meta = 0;
    for (const el of cands) { inked += pinCard(el, ink); nodes++; }
    for (const m of document.querySelectorAll('ytd-watch-metadata, #info, [class*="watchMetadata"]')) {
      meta += purpleifyMeta(m);
    }
    if (nodes || meta) console.log('[PSW] watch title pinned: ' + nodes + ' node(s), ' + inked + ' element(s), ' + meta + ' metadata element(s) purple');
    return nodes;
  }

  // ---------------- v42: watch sidebar readability -----------------
  // The up-next / playlist panel on the right of the watch page keeps
  // getting washed out over the bright key art: row TITLES come through
  // hot pink from CSS, but the channel NAMES, the panel header ("Mix – …"),
  // and the "All / Related / For you" tabs hydrate their text LATE — into
  // OPEN SHADOW ROOTS that querySelectorAll() cannot see. v40/v41 hunted
  // for the panel in the light DOM and gated on rows it could never
  // count, so it silently did nothing. v42 pins the CONTENT where it
  // actually lives: rows, tabs and header are located with a
  // shadow-piercing walk (the same traversal pinCard() uses when
  // painting), then painted inline — hot pink with the glow outline,
  // and purpleifyMeta() keeps view-count / date leaves in neon purple.
  // It runs from the 2s watch-net tick (see startWatchNet) and from
  // retheme(); re-setting the same inline values is a visual no-op, so
  // the repeated cost is small.
  // 2026 sidebar rows are yt-lockup-view-model (the same component as
  // the home feed — probed live on the watch page: 20 lockups inside
  // the panel's shadow tree, names + counts inside
  // yt-content-metadata-view-model). The compact-video names are the
  // older builds — accept both.
  const SIDEBAR_ROW_SEL = 'yt-lockup-view-model, yt-lockup-metadata-view-model, '
    + 'yt-content-metadata-view-model, yt-compact-video-view-model, '
    + 'ytd-compact-video-renderer, [class*="omactVideo" i]';
  const SIDEBAR_TAB_SEL = 'yt-chip-cloud-renderer, yt-chip-cloud-chip-renderer, [class*="hipCloud" i]';
  const SIDEBAR_HEAD_SEL = 'ytd-playlist-header-renderer, [class*="playlistHeader" i]';

  // v42: querySelectorAll() stops at shadow roots, but the 2026 watch
  // sidebar nests its rows inside OPEN shadow roots (probed live: 20
  // lockups in the panel's shadow tree, 0 in the light DOM — which is
  // exactly why the v41 panel gate counted zero rows and bailed out).
  // Walk open shadow roots while searching, too — the same traversal
  // pinCard() uses when painting, so anything found here is paintable.
  function findInDoc(sel) {
    const out = [];
    const visit = (root) => {
      if (!root || !root.querySelectorAll) return;
      let found, all;
      try { found = root.querySelectorAll(sel); } catch (e) { found = []; }
      for (const el of found) if (out.indexOf(el) === -1) out.push(el);
      try { all = root.querySelectorAll('*'); } catch (e) { all = []; }
      for (const el of all) if (el.shadowRoot) visit(el.shadowRoot);
    };
    visit(document);
    return out;
  }

  function pinkifyWatchSidebar() {
    if (!document.body) return 0;
    const ink = isDarkMode() ? INK_HOT : INK_INK;
    const isWatch = !!document.querySelector('ytd-watch-flexy');
    let inked = 0, meta = 0, nodes = 0, names = 0;
    // v42: pin the ROWS wherever they live (light DOM or shadow tree).
    // On the watch page the lockup rows ARE the sidebar; on other pages
    // this is the same as what pinkifyFeed() does for the home feed, so
    // the colors stay consistent either way.
    const rows = findInDoc(SIDEBAR_ROW_SEL);
    for (const r of rows) { inked += pinCard(r, ink); meta += purpleifyMeta(r); nodes++; }
    // v43: creator names -> neon green (watch page only; runs LAST so
    // its inline write beats the pink + purple passes above)
    if (isWatch) {
      for (const r of rows) {
        names += greenifyNames(r);
      }
      console.log('[PSW] watch: ' + names + ' name(s) neon green');

      // v67: THE PLAYLIST PANEL — the "Mix - ..." panel is a SEPARATE
      // component (ytd-playlist-panel-renderer) that the sidebar walk
      // above never touches. Find it and green ALL its creator names.
      const playlistPanels = findInDoc('ytd-playlist-panel-renderer, yt-compact-playlist-view-model, [class*="playlistPanel" i], [class*="PlaylistPanel" i]');
      let plNames = 0;
      for (const panel of playlistPanels) {
        plNames += greenifyNames(panel);
      }
      if (plNames) console.log('[PSW-V67] playlist panel: ' + plNames + ' name(s) neon green');
    }
    if (isWatch) {
      // "All / Related / For you" tabs
      for (const t of findInDoc(SIDEBAR_TAB_SEL)) {
        if (rows.indexOf(t) !== -1) continue;
        inked += pinCard(t, ink); nodes++;
      }
      // "Mix – …" playlist header (older tag; if the 2026 build renamed
      // it this list simply misses it — probe for the new name if the
      // header is still pale)
      for (const h of findInDoc(SIDEBAR_HEAD_SEL)) {
        if (rows.indexOf(h) !== -1) continue;
        inked += pinCard(h, ink); nodes++;
      }
    }
    if (inked) console.log('[PSW] watch sidebar pinned: ' + nodes + ' node(s), ' + inked + ' element(s) hot pink, ' + meta + ' metadata element(s) purple' + (names ? ', ' + names + ' name element(s) neon green (v43)' : ''));
    return nodes;
  }

  // ---------------- watch page style guard (the "stick") -----------
  // The dark box is painted by YouTube AFTER load (runtime dark tokens
  // → inline styles / late class swaps), so the wallpaper shows first
  // and then the columns go dark. The moment a style write darkens a
  // panel again, open it right back up. Scoped to the watch page only.
  let watchStyleObserver = null;

  function startWatchStyleGuard() {
    if (watchStyleObserver) return;
    const root = document.querySelector('ytd-watch-flexy');
    if (!root) return;
    watchStyleObserver = new MutationObserver((muts) => {
      for (const m of muts) {
        const el = m.target;
        if (!styleOk(el)) continue;
        if (isThemedControl(el)) continue; // v32: never wipe our themed pills (v31 flicker)
        let dark = false;
        if (m.attributeName === 'style') {
          dark = alphaOf(el.style.backgroundColor || el.style.background || '') >= 0.15
            && (el.style.backgroundColor || el.style.background || 'transparent') !== 'transparent';
        } else {
          // class swap → ask the computed style
          dark = alphaOf(getComputedStyle(el).backgroundColor) >= 0.15;
        }
        if (dark) el.style.setProperty('background-color', 'transparent', 'important');
      }
    });
    watchStyleObserver.observe(root, { attributes: true, subtree: true, attributeFilter: ['style', 'class'] });
  }

  function stopWatchStyleGuard() {
    if (watchStyleObserver) { watchStyleObserver.disconnect(); watchStyleObserver = null; }
  }

  // ---------------- watch page: late-paint catcher -----------------
  // The dark box can come back three ways: element style/class
  // writes (the guard above catches those), DOM insertions (the feed
  // watcher re-runs the net), or a pure stylesheet/theme-token update
  // inside <head> — the one nobody was watching. Any of those marks
  // the page "dirty", and a slow interval re-runs clearWatchDark()
  // only when something actually changed, so it costs nothing at idle.
  let watchDirty = false;
  let watchNetTimer = null;
  let headObserver = null;
  let rootStyleObserver = null;
  let appStyleObserver = null;

  const markWatchDirty = () => { watchDirty = true; };

  // v68: cheap DOM fingerprint — skip expensive walks when nothing changed
  function domFingerprint() {
    const el = document.body;
    if (!el) return '';
    const count = el.getElementsByTagName('*').length;
    const hasFlexy = !!document.querySelector('ytd-watch-flexy');
    const hasGuide = !!document.getElementById('guide');
    const hasVideo = !!document.querySelector('video');
    const app = document.querySelector('ytd-app');
    const appCls = app ? (app.className || '').length : 0;
    return count + '|' + hasFlexy + hasGuide + hasVideo + '|' + appCls;
  }

  function startWatchNet() {
    if (watchNetTimer) return;
    let tickCount = 0;
    const doTick = () => {
      if (!document.body) return;
      tickCount++;
      const fp = domFingerprint();
      const changed = (fp !== lastDomFingerprint);

      // paintShells is cheap (~6 elements) — always run
      paintShells();

      // v68: only run expensive full-page walks when DOM changed
      // OR every 5th tick as a safety net (catches slow fades)
      if (changed || tickCount % 5 === 0) {
        if (onWatchPage()) huntDarkBands();
        if (document.querySelector('ytd-watch-flexy')) clearWatchDark();
        if (document.querySelector('ytd-watch-flexy')) pinkifyWatchSidebar();
      }

      // pinGuide + themeMiniplayer are cheaper — every other tick
      if (changed || tickCount % 2 === 0) {
        themeMiniplayer();
        pinGuide();
      }

      // v68: adaptive interval — back off when idle, snap back on change
      if (changed) {
        idleTicks = 0;
        if (currentInterval !== ADAPTIVE_BASE) {
          currentInterval = ADAPTIVE_BASE;
          clearInterval(watchNetTimer);
          watchNetTimer = setInterval(doTick, currentInterval);
        }
      } else {
        idleTicks++;
        if (idleTicks > 3 && currentInterval < ADAPTIVE_MAX) {
          currentInterval = Math.min(ADAPTIVE_MAX, currentInterval * 1.5);
          clearInterval(watchNetTimer);
          watchNetTimer = setInterval(doTick, currentInterval);
        }
      }
      lastDomFingerprint = fp;
    };
    watchNetTimer = setInterval(doTick, ADAPTIVE_BASE);
    if (document.head && !headObserver) {
      headObserver = new MutationObserver(markWatchDirty);
      headObserver.observe(document.head, { childList: true, subtree: true, attributes: true, characterData: true });
    }
    if (!rootStyleObserver) {
      rootStyleObserver = new MutationObserver(markWatchDirty);
      rootStyleObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    const app = document.querySelector('ytd-app');
    if (app && !appStyleObserver) {
      appStyleObserver = new MutationObserver(markWatchDirty);
      appStyleObserver.observe(app, { attributes: true, attributeFilter: ['style'] });
    }
  }

  function stopWatchNet() {
    if (watchNetTimer) { clearInterval(watchNetTimer); watchNetTimer = null; }
    if (headObserver) { headObserver.disconnect(); headObserver = null; }
    if (rootStyleObserver) { rootStyleObserver.disconnect(); rootStyleObserver = null; }
    if (appStyleObserver) { appStyleObserver.disconnect(); appStyleObserver = null; }
    watchDirty = false;
  }

  // ---------------- v43: subscriptions rail -> transparent + readable
  // The left rail (nav + subscribed channels) used to get an opaque
  // slab from theme.css (the friend's "all white" sidebar) — now
  // transparent, so the key art shows through like the rest of the
  // app. Its text lives in the guide's shadow tree, where light-DOM
  // CSS can't reach it, so pin it inline with the same proven walk
  // pinCard() uses: hot pink + glow (dark UI) / dark plum (light UI).
  function pinGuide() {
    if (!document.body) return 0;
    const ink = isDarkMode() ? INK_HOT : INK_INK;
    const roots = [];
    const push = (el) => { if (el && roots.indexOf(el) === -1) roots.push(el); };
    push(document.getElementById('guide'));
    push(document.getElementById('mini-guide'));
    for (const el of document.querySelectorAll('ytd-guide-renderer, ytd-miniguide-renderer, ytd-guide-view-model')) push(el);
    if (!roots.length) {
      // 2026 build may have renamed the rail's ids — hunt for it in
      // shadow roots too (findInDoc pierces open roots).
      for (const el of findInDoc('ytd-guide-renderer, ytd-miniguide-renderer, ytd-guide-view-model, [id*="guide" i]')) push(el);
    }
    if (!roots.length) return 0;
    let inked = 0;
    for (const r of roots) inked += pinCard(r, ink);
    console.log('[PSW] subscriptions rail pinned: ' + roots.length + ' rail(s), ' + inked + ' element(s) ' + ink);
    return roots.length;
  }

  function startFeedWatcher() {
    if (feedObserver || !document.body) return;
    const retheme = () => { pinkifyFeed(); pinkifyWatchTitle(); pinkifyWatchSidebar(); blueifyComments(); clearWatchDark(); themeMiniplayer(); themeTopbarButtons(); paintSearchBox(); paintHashtags(document); paintMicButton(); pinkifyHamburger(); paintSubscribeRow(); pinGuide(); };
    retheme();
    let timer = null;
    let mutationBatch = 0;
    // v68: longer debounce (800ms vs 400ms) — YouTube's DOM churn is
    // constant, and 400ms was firing retheme too often. 800ms is
    // imperceptible but halves the expensive walk calls.
    // If a huge batch of mutations hits (>50), wait even longer
    // so YouTube finishes its render pass before we re-walk.
    feedObserver = new MutationObserver((muts) => {
      mutationBatch += muts.length;
      if (timer) return;
      const wait = mutationBatch > 50 ? 1200 : 800;
      timer = setTimeout(() => { timer = null; mutationBatch = 0; retheme(); }, wait);
    });
    feedObserver.observe(document.body, { childList: true, subtree: true });
    startWatchStyleGuard();
    startWatchNet();
  }

  function stopFeedWatcher() {
    if (feedObserver) { feedObserver.disconnect(); feedObserver = null; }
    stopWatchStyleGuard();
    stopWatchNet();
    const unpin = (el) => {
      if (!el) return;
      if (styleOk(el)) {
        el.style.removeProperty('color');
        el.style.removeProperty('text-shadow');
      } else if (el.removeAttribute) {
        el.removeAttribute('style');
      }
    };
    const clear = (root) => {
      unpin(root);
      if (!root || !root.querySelectorAll) return;
      for (const el of root.querySelectorAll('*')) {
        unpin(el);
        if (el.shadowRoot) clear(el.shadowRoot);
      }
    };
    if (document.body) {
      for (const card of document.querySelectorAll(CARD_SELECTOR)) clear(card);
      for (const c of document.querySelectorAll(COMMENT_SELECTOR)) clear(c);
      for (const p of findInDoc(SIDEBAR_ROW_SEL + ', ' + SIDEBAR_TAB_SEL + ', ' + SIDEBAR_HEAD_SEL)) clear(p);
      for (const gid of ['guide', 'mini-guide']) {
        const g = document.getElementById(gid);
        if (g) clear(g);
      }
      unpinTopbarButtons();
      unpinHamburger();
      unpinSubscribeRow();
    }
  }

  // ---------------- one-shot home feed X-ray (v6) -------------------
  // Search titles are pink (ytd-video-renderer works there), but the HOME
  // feed titles stay white — the home feed must use markup we've never
  // seen. Instead of guessing again, X-ray it: anchor on a channel name
  // (known pink = known reachable) and dump the card around it, plus the
  // ancestor chain and container counts.
  function diagFeed() {
    try {
      const count = (s) => { try { return document.querySelectorAll(s).length; } catch (e) { return -1; } };
      console.log('[PSW-DIAG] path: ' + location.pathname);
      console.log('[PSW-DIAG] counts: ytd-video-renderer=' + count('ytd-video-renderer') +
        ' | [class*="video-details"]=' + count('[class*="video-details"]') +
        ' | [class*="video-title"]=' + count('[class*="video-title"]') +
        ' | ytd-rich-grid-media=' + count('ytd-rich-grid-media') +
        ' | ytd-item-section-renderer=' + count('ytd-item-section-renderer') +
        ' | yt-formatted-string=' + count('yt-formatted-string'));

      const names = document.querySelectorAll('.yt-channel-name, a.ytd-channel-name, .ytd-channel-name, yt-content-metadata-view-model, a.yt-simple-endpoint');
      if (!names.length) { console.log('[PSW-DIAG] no channel-name anchor found on this page'); return; }
      const name = names[names.length - 1]; // last in DOM = feed, not sidebar
      console.log('[PSW-DIAG] anchor: <' + name.tagName.toLowerCase() + '> class="' + String(name.className).slice(0, 80) + '" text="' + name.textContent.trim().slice(0, 30) + '"');

      const chain = [];
      let el = name;
      for (let i = 0; i < 8 && el; i++) {
        const cls = (el.className && typeof el.className === 'string') ? el.className.split(/\s+/).slice(0, 4).join('.') : '';
        let extra = '';
        try { if (el.shadowRoot) extra += ' [open-shadow]'; } catch (e) {}
        chain.push(el.tagName.toLowerCase() + (cls ? '.' + cls : '') + extra);
        const root = (el.getRootNode && el.getRootNode()) || null;
        el = el.parentElement || (root && root.host) || null;
      }
      console.log('[PSW-DIAG] chain name→top: ' + chain.join('  <  '));

      let card = name.parentElement;
      while (card && card.parentElement) {
        const t = card.tagName.toLowerCase();
        if (t.startsWith('ytd-') || t.startsWith('yt-')) break;
        card = card.parentElement;
      }
      if (card && card.outerHTML) {
        console.log('[PSW-DIAG] card html: ' + card.outerHTML.replace(/\s+/g, ' ').slice(0, 1500));
      }
    } catch (e) {
      console.log('[PSW-DIAG] diag error: ' + e.message);
    }
  }

  // ---------------- force dark mode -------------------------------
  // YouTube follows the SYSTEM color scheme, so on a light-mode OS
  // the whole UI goes white and every neon color washes out. This
  // theme is built for a dark UI, so while it is active we pin
  // YouTube to its own dark palette (the `dark` attribute on <html>)
  // no matter what the system says. When the extension is off we let
  // the system theme rule again.
  let darkObserver = null;

  function forceDark(on) {
    const html = document.documentElement;
    if (!html) return;
    if (on) {
      html.setAttribute('dark', 'dark');
      html.style.setProperty('color-scheme', 'dark');
      if (!darkObserver) {
        // YouTube strips the attribute whenever it re-evaluates the
        // theme (page load, navigation, settings poll). Put it back.
        darkObserver = new MutationObserver(() => {
          if (!document.documentElement.hasAttribute('dark')) {
            document.documentElement.setAttribute('dark', 'dark');
          }
          if (document.documentElement.style.getPropertyValue('color-scheme') !== 'dark') {
            document.documentElement.style.setProperty('color-scheme', 'dark');
          }
        });
        darkObserver.observe(html, { attributes: true, attributeFilter: ['dark', 'style'] });
      }
      console.log('[PSW] dark mode pinned (light-mode-proof)');
    } else if (darkObserver) {
      darkObserver.disconnect();
      darkObserver = null;
      if (html.hasAttribute('dark')) html.removeAttribute('dark');
      html.style.removeProperty('color-scheme');
    }
  }

  // ---------------- enable / disable -------------------------------
  function enable() {
    injectCss();
    buildDecor();
    updateDecorFullscreen();
    document.documentElement.classList.add('psw-on');
    forceDark(true);
    applyArt();
    startFeedWatcher();
    console.log('[PSW] Panty & Stocking theme ' + VERSION + ' active');
    // second pass: YouTube keeps rendering its shells for a while;
    // catch any late opaque layer, then run the gray hunter.
    setTimeout(applyArt, 2500);
    setTimeout(themeTopbarButtons, 900);
    setTimeout(paintSearchBox, 900);
    setTimeout(() => paintHashtags(document), 900);
    setTimeout(paintMicButton, 900);
    setTimeout(pinkifyHamburger, 900);
    setTimeout(paintSubscribeRow, 900);
    setTimeout(paintShells, 1200);
    setTimeout(pinkifyWatchSidebar, 1600);
    setTimeout(pinGuide, 1600);
    setTimeout(themeTopbarButtons, 2800);
    setTimeout(paintSearchBox, 2800);
    setTimeout(() => paintHashtags(document), 2800);
    setTimeout(paintMicButton, 2800);
    setTimeout(pinkifyHamburger, 2800);
    setTimeout(paintSubscribeRow, 2800);
    setTimeout(pinGuide, 2800);
    setTimeout(paintShells, 4500);
    setTimeout(huntGray, 3200);
    setTimeout(diagFeed, 4200);
  }

  function disable() {
    removeCss();
    clearDecor();
    stopFeedWatcher();
    forceDark(false);
  }

  // --- boot: apply saved preference --------------------------------
  chrome.storage.local.get({ [KEY]: true, [DIM_KEY]: 'off' }, (res) => {
    ambientDim = DIM_ALPHAS[res[DIM_KEY]] ? res[DIM_KEY] : 'off';
    if (res[KEY]) enable(); else disable();
  });

  // --- live toggle from the popup ----------------------------------
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[DIM_KEY]) {
      ambientDim = DIM_ALPHAS[changes[DIM_KEY].newValue] ? changes[DIM_KEY].newValue : 'off';
      // repaint right away — don't make the user wait for the 2s tick
      if (document.body) {
        paintShells();
        overpaintShells();
        console.log('[PSW] ambient dim set to: ' + ambientDim);
      }
    }
    if (changes[KEY]) {
      if (changes[KEY].newValue) enable(); else disable();
    }
  });

  // --- fullscreen: keep the decor off the video ---------------------
  document.addEventListener('fullscreenchange', updateDecorFullscreen, true);
})();
