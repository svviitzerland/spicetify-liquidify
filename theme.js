// Liquidify for Spicetify: artwork backdrop, refracting glass, sidebar tiles, lyrics.
(async function liquidify() {
  if (window.liquidify) return; // installed twice, by hand and from the Marketplace
  window.liquidify = true;

  while (!window.Spicetify?.Player?.addEventListener || !Spicetify.Platform?.History || !document.querySelector(".Root__top-container")) {
    await new Promise((r) => setTimeout(r, 100));
  }

  const SVG = "http://www.w3.org/2000/svg";
  const h = (tag, attrs = {}, ...children) => {
    const el = document.createElementNS(SVG, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    el.append(...children);
    return el;
  };

  // ---------- Glass ----------
  // Same optics as Mystify's shader: flat in the middle, a quarter circle bevel at
  // the outline that bends the backdrop inwards, red more than blue. Lengths in px.
  const GLASS = [
    { at: ".Root__now-playing-bar", radius: 42, refraction: 34, depth: 26, outer: 4, blur: 7, dispersion: 0.12, dim: 0.84 },
    { at: ".main-globalNav-searchInputWrapper", radius: 24, refraction: 17, depth: 13, outer: 3, blur: 4, dispersion: 0.1 },
    { at: ".Root__nav-bar", radius: 30, refraction: 34, depth: 26, outer: 4, blur: 11, dispersion: 0.1 },
    { at: ".Root__right-sidebar", radius: 30, refraction: 34, depth: 26, outer: 4, blur: 11, dispersion: 0.1 },
  ];

  const defs = h("defs");
  const svg = h("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute" }, defs);
  document.body.append(svg);

  const bevel = (t) => {
    const u = 1 - Math.min(Math.max(t, 0), 1);
    return 1 - Math.sqrt(Math.max(1 - u * u, 0));
  };

  // Displacement map: red moves sideways, green up and down, 128 is still.
  function lensMap(w, h_, g, scale) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h_;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(w, h_);
    const px = img.data;
    const r = Math.min(g.radius, w / 2, h_ / 2);
    for (let y = 0, i = 0; y < h_; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const cx = x + 0.5 - w / 2;
        const cy = y + 0.5 - h_ / 2;
        const qx = Math.abs(cx) - w / 2 + r;
        const qy = Math.abs(cy) - h_ / 2 + r;
        let nx = 0, ny = 0, d;
        if (qx > 0 && qy > 0) {
          const l = Math.hypot(qx, qy);
          nx = qx / l; ny = qy / l; d = l - r;
        } else if (qx > qy) { nx = 1; d = qx - r; } else { ny = 1; d = qy - r; }
        const depth = Math.max(-d, 0);
        const s = g.outer * bevel(depth / 4) - g.refraction * bevel(depth / g.depth);
        px[i] = 127.5 + (255 * s * nx * Math.sign(cx)) / scale;
        px[i + 1] = 127.5 + (255 * s * ny * Math.sign(cy)) / scale;
        px[i + 2] = 128;
        px[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL();
  }

  let serial = 0;
  function buildLens(el, g) {
    const w = Math.round(el.offsetWidth);
    const ht = Math.round(el.offsetHeight);
    if (w < 24 || ht < 24) return;
    const scale = g.refraction * 2;
    const id = `my-lens-${++serial}`; // a new id each time, or Chromium keeps the old filter
    const only = (row) => [0, 1, 2].map((n) => (n === row ? [0, 1, 2, 3, 4].map((c) => +(c === row)).join(" ") : "0 0 0 0 0")).join(" ") + " 0 0 0 1 0";
    const bend = (k, row, name) => [
      h("feDisplacementMap", { in: "soft", in2: "map", scale: scale * k, xChannelSelector: "R", yChannelSelector: "G", result: `${name}0` }),
      h("feColorMatrix", { in: `${name}0`, type: "matrix", values: only(row), result: name }),
    ];
    const add = (a, b, result) => h("feComposite", { in: a, in2: b, operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0, result });
    const filter = h(
      "filter",
      { id, x: 0, y: 0, width: w, height: ht, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" },
      h("feImage", { href: lensMap(w, ht, g, scale), x: 0, y: 0, width: w, height: ht, preserveAspectRatio: "none", result: "map" }),
      h("feGaussianBlur", { in: "SourceGraphic", stdDeviation: g.blur, edgeMode: "duplicate", result: "soft" }),
      ...bend(1 + g.dispersion, 0, "r"),
      ...bend(1, 1, "g"),
      ...bend(1 - g.dispersion, 2, "b"),
      add("r", "g", "rg"),
      add("rg", "b", "rgb")
    );
    const old = el.myLens;
    defs.append(filter);
    el.myLens = filter;
    el.style.setProperty("--my-lens", `url(#${id}) saturate(1.45) brightness(${g.dim || 1})`);
    if (old) requestAnimationFrame(() => old.remove());
  }

  const timers = new WeakMap();
  const resized = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      clearTimeout(timers.get(target));
      timers.set(target, setTimeout(() => {
        const g = GLASS.find((x) => target.matches(x.at));
        if (g && target.isConnected) buildLens(target, g);
      }, 120));
    }
  });
  const glassy = new Map();

  // Spicetify.Player stays empty while another device plays; this one does not.
  const playing = () => Spicetify.Platform.PlayerAPI?.getState?.() || Spicetify.Player.data;

  // ---------- Backdrop ----------
  const backdrop = document.createElement("div");
  backdrop.id = "my-backdrop";
  backdrop.append(document.createElement("div"), document.createElement("div"));
  let shown = "";

  // How much to darken a cover: light ones would wash out the text on top.
  function dimFor(img) {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 8;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, 8, 8);
      const p = ctx.getImageData(0, 0, 8, 8).data;
      let sum = 0;
      for (let i = 0; i < p.length; i += 4) sum += 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
      return Math.min(1, 140 / Math.max(sum / 64, 1));
    } catch { return 1; }
  }

  async function paintBackdrop() {
    const m = playing()?.item?.metadata;
    const uri = m?.image_xlarge_url || m?.image_large_url || m?.image_url;
    if (!uri || uri === shown) return;
    shown = uri;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = uri.replace(/^spotify:image:/, "https://i.scdn.co/image/");
    try { await img.decode(); } catch { return; } // local files: keep the last one
    if (shown !== uri) return;
    const [a, b] = backdrop.children;
    const [next, prev] = a.classList.contains("on") ? [b, a] : [a, b];
    next.style.backgroundImage = `url("${img.src}")`;
    next.style.setProperty("--my-dim", dimFor(img));
    next.classList.add("on");
    prev.classList.remove("on");
  }

  // ---------- Sidebar tiles ----------
  const TILES = [
    ["Home", "/", "M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"],
    ["Recents", "/history", "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2"],
    ["Local files", "/collection/local-files", "M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z"],
  ];
  const tiles = document.createElement("div");
  tiles.id = "my-tiles";
  for (const [label, path, d] of TILES) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = label;
    b.dataset.path = path;
    b.setAttribute("aria-label", label);
    const text = document.createElement("span");
    text.textContent = label;
    b.append(h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, h("path", { d })), text);
    b.addEventListener("click", () => Spicetify.Platform.History.push(path));
    tiles.append(b);
  }
  function markTile() {
    const here = Spicetify.Platform.History.location.pathname;
    for (const b of tiles.children) {
      if (b.dataset.path === here) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
  }

  // ---------- Motion ----------
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const SPRING = "cubic-bezier(0.22, 1, 0.36, 1)";
  const MENU = '.main-contextMenu-menu, div[class^="e-"][class*="-menu "].encore-layout-themes';

  // A new page rises into place. Typing in the search field is not a new page.
  const section = (path) => (path.startsWith("/search") ? "/search" : path);
  let lastPage = section(Spicetify.Platform.History.location.pathname);
  function enterPage() {
    const page = section(Spicetify.Platform.History.location.pathname);
    if (page === lastPage) return;
    lastPage = page;
    requestAnimationFrame(() => {
      const el = document.querySelector(".main-view-container__scroll-node-child");
      el?.animate(
        calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: "0 14px" }, { opacity: 1, translate: "0 0" }],
        { duration: 420, easing: SPRING }
      );
    });
  }

  // The right panel slides in when it opens; switching between panels only fades.
  let lastPanel = document.querySelector(".Root__right-sidebar aside")?.getAttribute("aria-label") ?? null;
  function enterPanel() {
    const aside = document.querySelector(".Root__right-sidebar aside");
    const label = aside ? aside.getAttribute("aria-label") || "" : null;
    if (label === lastPanel) return;
    const opened = lastPanel === null;
    lastPanel = label;
    if (!aside) return;
    // Fade the content, not the glass: opacity on the panel would switch its backdrop off.
    aside.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
    if (opened && !calm.matches) {
      aside.closest(".Root__right-sidebar").animate([{ translate: "40px 0" }, { translate: "0 0" }], { duration: 420, easing: SPRING });
    }
  }

  // Spotify drops a closing menu at once, so a copy plays the exit in its place.
  let openMenu = null;
  // Spotify hangs the profile menu to the left of the avatar, which now sits at the left edge.
  const fitMenu = (el) => {
    const box = el.parentElement?.getBoundingClientRect();
    if (box) el.style.translate = box.left < 10 ? `${Math.round(10 - box.left)}px 0` : "";
  };
  const keepOnScreen = new ResizeObserver(([e]) => { if (e.target.isConnected) fitMenu(e.target); });
  const measureMenu = () => {
    if (openMenu?.el.isConnected) openMenu.rect = openMenu.el.getBoundingClientRect();
  };
  let fromAvatar = false;
  addEventListener("pointerdown", (e) => {
    fromAvatar = !!e.target.closest?.('[data-testid="user-widget-link"]');
    measureMenu();
  }, true);
  addEventListener("keydown", measureMenu, true);
  new MutationObserver(() => {
    if (openMenu && !openMenu.el.isConnected) {
      const { el, rect, origin } = openMenu;
      openMenu = null;
      document.getElementById("my-leaving")?.remove();
      const ghost = document.createElement("div");
      ghost.id = "my-leaving";
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      ghost.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
      const copy = el.cloneNode(true);
      copy.style.cssText += `;translate:none;width:${rect.width}px;height:${rect.height}px;max-height:none;transform-origin:${origin}`;
      ghost.append(copy);
      document.body.append(ghost);
      copy.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: calm.matches ? 1 : 0.94 }], { duration: 160, easing: "ease-out", fill: "forwards" })
        .finished.finally(() => ghost.remove());
    }
    if (!openMenu) {
      const el = [...document.querySelectorAll(MENU)].find((m) => !m.closest("#my-leaving"));
      if (el) {
        // Its last items arrive late and would widen it halfway through the animation.
        if (fromAvatar) el.style.minWidth = "336px";
        keepOnScreen.disconnect();
        keepOnScreen.observe(el);
        fitMenu(el);
        openMenu = { el, rect: el.getBoundingClientRect(), origin: getComputedStyle(el).transformOrigin };
        el.addEventListener("animationend", measureMenu, { once: true });
      }
    }
  }).observe(document.body, { childList: true, subtree: true });

  // ---------- Lyrics, Apple Music style ----------
  // Spotify keeps drawing and timing the lyrics; this only marks how far each line is
  // from the one being sung, and replaces the scroll with a springy, staggered one.
  const html = document.documentElement;
  const now = document.createElement("div");
  now.id = "my-now";
  const [nowArt, nowTitle, nowArtist] = ["img", "b", "span"].map((tag) => now.appendChild(document.createElement(tag)));
  nowArt.alt = "";

  function showNow() {
    const item = playing()?.item;
    const m = item?.metadata;
    if (!m) return;
    const art = (m.image_xlarge_url || m.image_large_url || m.image_url || "").replace(/^spotify:image:/, "https://i.scdn.co/image/");
    if (art && nowArt.src !== art) {
      nowArt.src = art;
      nowArt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: "ease-out" });
    } else if (!art) nowArt.removeAttribute("src");
    nowTitle.textContent = m.title || item.name || "";
    nowArtist.textContent = item.artists?.map((a) => a.name).join(", ") || m.artist_name || m.album_title || "";
  }
  const showPlaying = () => html.classList.toggle("my-playing", playing()?.isPaused === false);

  const SUNG = "rgb(255, 255, 254)";
  const TIMED = "rgb(255, 255, 253)";
  let lines = [];
  let linesIn = null;
  let browsing;

  function markLines() {
    if (!linesIn?.isConnected) return;
    lines = [...linesIn.children].filter((el) => el.matches('[dir="auto"]'));
    const colors = lines.map((el) => getComputedStyle(el).color);
    const at = colors.indexOf(SUNG);
    const timed = at >= 0 || colors.includes(TIMED);
    lines.forEach((el, i) => {
      const mark = timed ? String(Math.min(at < 0 ? i + 1 : Math.abs(i - at), 5)) : "plain";
      if (el.dataset.myLine !== mark) el.dataset.myLine = mark;
      const text = el.textContent.trim();
      el.toggleAttribute("data-my-gap", timed && (text === "" || text === "\u266a"));
      if (!Object.hasOwn(el, "scrollIntoView")) el.scrollIntoView = () => glide(el);
    });
  }

  function glide(line, still) {
    const view = line.closest("[data-overlayscrollbars-viewport]");
    const wrap = line.offsetParent;
    if (!view || !wrap) return Element.prototype.scrollIntoView.call(line, { block: "center" });
    const base = wrap.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const from = view.scrollTop;
    const height = view.clientHeight;
    view.scrollTop = from + base + line.offsetTop + line.offsetHeight / 2 - height * 0.42;
    const moved = view.scrollTop - from;
    html.classList.remove("my-browsing");
    if (!moved) return;
    const jump = still || calm.matches || Math.abs(moved) > height;
    const near = [];
    for (const el of lines) {
      const y = base + el.offsetTop;
      const seen = (top) => top < height + 60 && top + el.offsetHeight > -60;
      // Still gliding: carry on from where it is on screen.
      const offset = el.myGlide?.playState === "running" ? parseFloat(getComputedStyle(el).translate.split(" ")[1]) || 0 : 0;
      if (!jump && (seen(y) || seen(y - moved))) near.push([el, offset]);
      else el.myGlide?.cancel();
    }
    near.forEach(([el, offset], i) => {
      el.myGlide?.cancel();
      el.myGlide = el.animate([{ translate: `0 ${offset + moved}px` }, { translate: "0 0" }], {
        duration: 820,
        delay: Math.min(i * 32, 320),
        easing: "cubic-bezier(0.3, 1.08, 0.36, 1)",
        fill: "backwards",
      });
    });
  }

  let marking = false;
  const lineWatch = new MutationObserver(() => {
    if (marking) return;
    marking = true;
    queueMicrotask(() => { marking = false; markLines(); });
  });

  // The lines wrap differently in another window size: keep the sung one in place.
  const rewrap = new ResizeObserver(() => {
    const line = lines.find((el) => el.dataset.myLine === "0");
    if (line && !html.classList.contains("my-browsing")) glide(line, true);
  });

  function findLyrics() {
    const box = [...document.querySelectorAll('[style*="--lyrics-color-active"]')].find((el) => !el.closest(".Root__right-sidebar"));
    if (box) box.dataset.myLyrics = "";
    const holder = box?.querySelector('div[dir="auto"]')?.parentElement || null;
    const cinema = html.classList.contains("my-cinema");
    html.classList.toggle("my-lyrics", cinema && !!holder && !holder.closest(".Root__main-view"));
    if (holder === linesIn) return;
    lineWatch.disconnect();
    rewrap.disconnect();
    linesIn = holder;
    if (!holder) { lines = []; return; }
    if (holder.parentElement) holder.parentElement.dataset.myWrap = "";
    lineWatch.observe(holder, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    markLines();
    rewrap.observe(holder);
    rewrap.observe(holder.closest("[data-overlayscrollbars-viewport]") || holder);
  }

  const readCinema = () => {
    html.classList.toggle("my-cinema", ["during", "post"].some((s) => html.hasAttribute(`data-cinema-npv-${s}enter`)));
    findLyrics();
  };
  new MutationObserver(readCinema).observe(html, { attributes: true, attributeFilter: ["data-cinema-npv-duringenter", "data-cinema-npv-postenter"] });

  addEventListener("wheel", (e) => {
    if (!e.target.closest?.("[data-my-lyrics]")) return;
    html.classList.add("my-browsing");
    clearTimeout(browsing);
    browsing = setTimeout(() => html.classList.remove("my-browsing"), 3000);
  }, { passive: true, capture: true });

  // In full screen Spotify fades the player's content after a while: the glass goes with it.
  let playerBar;
  const readIdle = () => {
    if (playerBar) html.classList.toggle("my-idle", +getComputedStyle(playerBar).opacity < 0.5);
  };
  // "Playing on iPhone": the name moves into the device button, and Spotify's strip goes.
  function showDevice() {
    const d = Spicetify.Platform.ConnectAPI?.getState?.()?.activeDevice;
    const name = d && !d.isLocal ? d.name : "";
    const right = document.querySelector(".main-nowPlayingBar-right");
    const button = right?.querySelector('[aria-describedby="connect-message-nudge"]') || right?.querySelector('span[role="presentation"] > button');
    if (button && name && button.dataset.myDevice !== name) button.dataset.myDevice = name;
    if (button && !name) delete button.dataset.myDevice;
    html.classList.toggle("my-remote", !!(button && name));
  }

  const barWatch = new MutationObserver(() => { for (const t of [60, 400, 900]) setTimeout(readIdle, t); });

  // ---------- Marketplace: an entry in the profile menu instead of an icon on top ----------
  if (Spicetify.Menu?.Item && Spicetify.Config?.custom_apps?.includes("marketplace")) {
    const cart = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h2.4l2.4 11.2h10.4L20.5 7.5H6.2"/><circle cx="9.5" cy="19.5" r="1.2"/><circle cx="16.5" cy="19.5" r="1.2"/></svg>';
    new Spicetify.Menu.Item("Marketplace", false, () => Spicetify.Platform.History.push("/marketplace"), cart).register();
    document.documentElement.classList.add("my-market");
  }

  // ---------- Keep everything attached: Spotify re-renders these parts ----------
  const sidebarWidth = new ResizeObserver(([e]) => {
    document.documentElement.classList.toggle("my-rail", e.contentRect.width < 180);
  });
  let sidebar;

  function attach() {
    const root = document.querySelector(".Root__top-container");
    if (root && backdrop.parentElement !== root) root.prepend(backdrop);

    const nav = document.querySelector(".Root__nav-bar");
    if (nav && tiles.parentElement !== nav) nav.append(tiles);
    if (nav && nav !== sidebar) {
      sidebarWidth.disconnect();
      sidebarWidth.observe(nav);
      sidebar = nav;
    }

    if (root && now.parentElement !== root) root.append(now);
    const content = document.querySelector(".main-nowPlayingBar-container");
    if (content && content !== playerBar) {
      playerBar = content;
      barWatch.disconnect();
      barWatch.observe(content, { attributes: true, attributeFilter: ["class", "style"] });
      readIdle();
    }
    findLyrics();
    showDevice();

    for (const g of GLASS) {
      const el = document.querySelector(g.at);
      const old = glassy.get(g.at);
      if (el === old) continue;
      if (old) { resized.unobserve(old); old.myLens?.remove(); }
      if (el) { resized.observe(el); glassy.set(g.at, el); } else glassy.delete(g.at);
    }
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; attach(); enterPanel(); });
  }).observe(document.querySelector("#main") || document.body, { childList: true, subtree: true });

  attach();
  readCinema();
  showPlaying();
  markTile();
  Spicetify.Platform.History.listen(() => setTimeout(() => { markTile(); enterPage(); }));
  const refresh = () => { paintBackdrop(); showNow(); showPlaying(); showDevice(); };
  Spicetify.Player.addEventListener("songchange", refresh);
  Spicetify.Platform.PlayerAPI?._events?.addListener?.("update", refresh);
  // The player state arrives a moment after the page.
  for (let i = 0; i < 40 && !playing()?.item; i++) await new Promise((r) => setTimeout(r, 250));
  refresh();
})();
