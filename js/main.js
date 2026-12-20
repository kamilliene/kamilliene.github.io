(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- header border on scroll ---------- */
  const header = $(".site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("scrolled", scrollY > 8);
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------- live Almaty clock ---------- */
  const clock = $("[data-clock]");
  if (clock) {
    const fmt = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Almaty" });
    const tick = () => (clock.textContent = fmt.format(new Date()));
    tick();
    setInterval(tick, 15000);
  }

  /* ---------- typograph: no hanging short words ---------- */
  (() => {
    const short = /(^|[\s\u00A0(«])([А-Яа-яЁёA-Za-z]{1,2}|\d+)\s+(?=\S)/g;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => n.parentElement.closest("script,style,canvas,svg,.pixel-word,.nav-pill,.toc") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((n) => {
      const t = n.nodeValue;
      if (!/\S/.test(t)) return;
      let v = t.replace(short, "$1$2\u00A0").replace(short, "$1$2\u00A0").replace(/\s+—/g, "\u00A0—");
      if (v !== t) n.nodeValue = v;
    });
  })();

  /* ---------- reveal on scroll ---------- */
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
    { rootMargin: "0px 0px -10% 0px" }
  );
  $$(".reveal").forEach((el) => io.observe(el));

  /* ---------- folders open by scroll on touch screens ---------- */
  if (matchMedia("(hover: none)").matches) {
    const fo = new IntersectionObserver(
      (es) => es.forEach((e) => e.target.classList.toggle("open", e.isIntersecting)),
      { rootMargin: "-35% 0px -35% 0px" }
    );
    $$(".folder-card").forEach((el) => fo.observe(el));
  }

  /* ---------- pixel word ---------- */
  const pw = $(".pixel-word");
  if (pw) pixelWord(pw);

  function pixelWord(host) {
    const canvas = $("canvas", host);
    const ctx = canvas.getContext("2d");
    const text = host.dataset.text;
    let cells = [], cell = 8, W = 0, H = 0, dpr = 1, raf = 0, t0 = 0, last = 0, visible = true;
    let bands = [], sprites = [], sp = 4;
    const mouse = { x: -9999, y: -9999 };
    let ink, accent;

    /* tiny pixel characters that live on the letters */
    const PAL = {
      K: "#151514", G: "#8be04e", P: "#f6a5bd", B: null /* accent */, W: "#d9e3ff", Y: "#ffd23f",
      D: "#c98a00", O: "#ffae1a", L: "#a9b6ff", E: "#ffffff", R: "#f24e1e", T: "#3b3a36",
      C: "#f15f48", Q: "#ff7262", V: "#a259ff", A: "#1abcfe", N: "#0acf83",
    };
    const SPRITES = [
      { name: "kitty", speed: 0.022, map: [
        ".K......K.",
        ".KK....KK.",
        ".KPKKKKPK.",
        "KKKKKKKKKK",
        "KKGKKKKGKK",
        "KKKKPPKKKK",
        ".KKKKKKKK.",
        "..K.KK.K..",
        "..K....K..",
      ]},
      { name: "car", speed: 0.034, map: [
        "...BBBBB....",
        "..BWWBWWB...",
        ".BBWWBWWBBB.",
        "BBBBBBBBBBBY",
        "BBBBBBBBBBBB",
        ".TKT....TKT.",
        "..K......K..",
      ]},
      { name: "figma", noFlip: true, speed: 0.026, map: [
        ".RRRQQQ.",
        "RRRRQQQQ",
        "RRRRQQQQ",
        ".RRRQQQ.",
        ".VVV.AA.",
        "VVVVAAAA",
        "VVVVAAAA",
        ".VVV.AA.",
        ".NNN....",
        "NNNN....",
        "NNNN....",
        ".NN.....",
        "..K..K..",
        "..K..K..",
      ]},
      { name: "claude", speed: 0.02, map: [
        "..CCCCCCCC..",
        "..CKCCCCKC..",
        "CCCCCCCCCCCC",
        "CCCCCCCCCCCC",
        "..CCCCCCCC..",
        "..CCCCCCCC..",
        "..C.C..C.C..",
        "..C.C..C.C..",
      ]},
      { name: "tenge", speed: 0.028, map: [
        "..YYYY..",
        ".YDDDDY.",
        "YYYYYYYY",
        "YYDDDDYY",
        "YYYDDYYY",
        "YYYDDYYY",
        ".YYDDYY.",
        "..YYYY..",
      ]},
    ];

    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      ink = cs.getPropertyValue("--ink").trim();
      accent = cs.getPropertyValue("--accent").trim();
    };

    async function build() {
      readColors();
      try { await document.fonts.load('40px "Pixelify Sans"'); } catch (e) {}
      dpr = Math.min(devicePixelRatio || 1, 2);
      const r = host.getBoundingClientRect();
      W = r.width; H = r.height;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;

      const narrow = W < 640;
      const lines = narrow ? text.split(" ") : [text];
      cell = Math.max(4, Math.round(W / (narrow ? 62 : 190)));
      sp = Math.max(2, Math.round(cell * (narrow ? 0.5 : 0.55)));
      const cols = Math.floor(W / cell), rows = Math.floor(H / cell);
      const pad = Math.ceil((14 * sp) / cell) + 1; // room above the letters for the characters
      const off = document.createElement("canvas");
      off.width = cols; off.height = rows;
      const o = off.getContext("2d", { willReadFrequently: true });
      o.fillStyle = "#000";
      const lh = (rows - pad) / lines.length;
      let fs = lh * 0.95;
      o.font = `500 ${fs}px "Pixelify Sans"`;
      const widest = Math.max(...lines.map((l) => o.measureText(l).width));
      if (widest > cols) { fs *= cols / widest; o.font = `500 ${fs}px "Pixelify Sans"`; }
      lines.forEach((l, i) => o.fillText(l, 0, pad + lh * (i + 1) - lh * 0.16));
      const data = o.getImageData(0, 0, cols, rows).data;
      const on = (x, y) => data[(y * cols + x) * 4 + 3] > 110;

      cells = [];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++)
          if (on(x, y))
            cells.push({ hx: x * cell, hy: y * cell, x: x * cell, y: y * cell, vx: 0, vy: 0, d: Math.random() * 700 + (x / cols) * 500, hot: 0 });

      /* skyline per text line: the top of the letters, gaps bridged by a jump arc */
      bands = lines.map((_, i) => {
        const y0 = Math.floor(pad + lh * i), y1 = Math.floor(pad + lh * (i + 1));
        const top = new Array(cols).fill(-1);
        for (let x = 0; x < cols; x++)
          for (let y = y0; y < y1; y++) if (on(x, y)) { top[x] = y * cell; break; }
        let first = top.findIndex((v) => v >= 0), lastI = cols - 1;
        while (lastI > 0 && top[lastI] < 0) lastI--;
        const path = top.slice();
        for (let x = first; x <= lastI; x++) {
          if (path[x] >= 0) continue;
          let e = x; while (top[e] < 0) e++;
          const a = x - 1, yl = top[a], yr = top[e], span = e - a;
          const jump = Math.min(span * cell * 0.7, cell * 7);
          for (let c = x; c < e; c++) {
            const t = (c - a) / span;
            path[c] = yl + (yr - yl) * t - Math.sin(Math.PI * t) * jump;
          }
          x = e;
        }
        return { path, min: (first + 1) * cell, max: (lastI - 1) * cell };
      });

      /* place characters: spread along the lines */
      const per = Math.ceil(SPRITES.length / bands.length);
      sprites = SPRITES.map((s, i) => {
        const b = bands[Math.min(bands.length - 1, Math.floor(i / per))];
        const slot = (i % per + 0.5) / per;
        return {
          ...s, band: b, w: s.map[0].length * sp, h: s.map.length * sp,
          x: b.min + (b.max - b.min) * slot, dir: i % 2 ? -1 : 1,
          speed: s.speed * (narrow ? 0.7 : 1) * (0.85 + Math.random() * 0.3),
          hop: 0, vh: 0, pause: 0, tilt: 0,
        };
      });

      host.classList.add("ready");
      t0 = last = performance.now();
      start();
    }

    const pathY = (b, x) => {
      const c = x / cell, i = Math.floor(c), f = c - i;
      const a = b.path[i] ?? b.path[b.path.length - 1], n = b.path[i + 1] ?? a;
      return a + (n - a) * f;
    };

    function drawSprite(s, x, y) {
      const flip = s.dir < 0 && !s.noFlip;
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      if (s.tilt) ctx.rotate(s.tilt);
      for (let r = 0; r < s.map.length; r++) {
        const row = s.map[r];
        for (let c = 0; c < row.length; c++) {
          const ch = row[flip ? row.length - 1 - c : c];
          if (ch === ".") continue;
          ctx.fillStyle = ch === "B" ? accent : PAL[ch];
          ctx.fillRect(c * sp - s.w / 2, r * sp - s.h, sp, sp);
        }
      }
      ctx.restore();
    }

    function frame(now) {
      const t = now - t0;
      const dt = Math.min(48, now - last); last = now;
      ctx.clearRect(0, 0, W, H);
      let moving = false;
      const R = cell * 9;
      for (const c of cells) {
        if (!reduce && t < c.d) { moving = true; continue; }
        const appear = reduce ? 1 : Math.min(1, (t - c.d) / 260);
        if (appear < 1) moving = true;
        const dx = c.x + cell / 2 - mouse.x, dy = c.y + cell / 2 - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (!reduce && dist < R) {
          const f = (1 - dist / R) * 2.2;
          c.vx += (dx / (dist || 1)) * f;
          c.vy += (dy / (dist || 1)) * f;
          c.hot = 1;
        }
        c.vx += (c.hx - c.x) * 0.08; c.vy += (c.hy - c.y) * 0.08;
        c.vx *= 0.78; c.vy *= 0.78;
        c.x += c.vx; c.y += c.vy;
        c.hot *= 0.96;
        if (Math.abs(c.vx) + Math.abs(c.vy) > 0.02 || c.hot > 0.02) moving = true;
        const s = (cell - 1) * appear;
        ctx.fillStyle = c.hot > 0.15 ? accent : ink;
        ctx.fillRect(c.x + (cell - s) / 2, c.y + (cell - s) / 2, s, s);
      }

      /* characters show up after the letters have assembled */
      const alive = reduce ? 1 : Math.min(1, Math.max(0, (t - 1300) / 400));
      if (alive > 0) {
        ctx.globalAlpha = alive;
        for (const s of sprites) {
          const b = s.band;
          if (!reduce) {
            if (s.pause > 0) s.pause -= dt;
            else {
              s.x += s.dir * s.speed * dt;
              if (s.x > b.max) { s.x = b.max; s.dir = -1; }
              if (s.x < b.min) { s.x = b.min; s.dir = 1; }
              if (Math.random() < dt / 6000) s.pause = 600 + Math.random() * 1400; // stops to look around
              if (Math.random() < dt / 9000) s.dir *= -1;
            }
            // hop when the cursor comes close
            const near = Math.hypot(s.x - mouse.x, pathY(b, s.x) - s.h / 2 - mouse.y) < s.w * 1.6;
            if (near && s.hop === 0 && s.vh === 0) s.vh = -0.6 * sp;
            s.vh += 0.0016 * sp * dt;
            s.hop = Math.min(0, s.hop + s.vh * dt / 16);
            if (s.hop === 0) s.vh = 0;
            s.tilt = s.hop < 0 ? s.dir * 0.18 : 0;
          }
          const step = s.pause > 0 || reduce ? 0 : (Math.floor(now / 160) % 2) * -sp * 0.5;
          drawSprite(s, s.x, pathY(b, s.x) + s.hop + step);
        }
        ctx.globalAlpha = 1;
        if (!reduce) moving = true;
      } else moving = true;

      raf = moving && visible ? requestAnimationFrame(frame) : 0;
    }
    const start = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };

    new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); }).observe(host);
    document.addEventListener("visibilitychange", () => { visible = !document.hidden; start(); });
    host.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
      start();
    });
    host.addEventListener("pointerleave", () => { mouse.x = mouse.y = -9999; start(); });
    let rt;
    addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(build, 150); });
    build();
  }

  /* ---------- pixel kitty walking on the footer line ---------- */
  const walker = $(".walker");
  if (walker) {
    const cv = $(".pix-cat", walker);
    const cx = cv.getContext("2d");
    const COL = { K: "#151514", G: "#8be04e", P: "#f6a5bd", M: "#5d5d58" };
    const head = [".K......K.", ".KK....KK.", ".KPKKKKPK.", "KKKKKKKKKK"];
    const FR = {
      walk0: [...head, "KKGKKKKGKK", "KKKKPPKKKK", ".KKKKKKKK.", "..K.KK.K..", "..K....K.."],
      walk1: [...head, "KKGKKKKGKK", "KKKKPPKKKK", ".KKKKKKKK.", ".K..KK..K.", ".K......K."],
      sit:   [...head, "KKGKKKKGKK", "KKKKPPKKKK", ".KKKKKKKK.", "KKKKKKKKKK", ".KK.KK.KK."],
      sleep: ["..........", ".K......K.", ".KK....KK.", ".KPKKKKPK.", "KKKKKKKKKK", "KMMKKKKMMK", "KKKKPPKKKK", "KKKKKKKKKK", ".KKKKKKKK."],
    };
    let shown = "";
    const draw = (name) => {
      if (shown === name) return;
      shown = name;
      cx.clearRect(0, 0, 10, 9);
      FR[name].forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === ".") return;
        cx.fillStyle = COL[ch];
        cx.fillRect(x, y, 1, 1);
      }));
    };
    const ground = walker.parentElement;
    let x = 0, dir = 1, state = "walk", idle = 0, step = 0, last = performance.now(), visible = false;
    const setState = (s) => {
      if (state === s) return;
      state = s;
      walker.classList.toggle("sleeping", s === "sleep");
      draw(s === "walk" ? "walk0" : s);
    };
    draw("walk0");
    const wake = () => { idle = 0; if (state === "sleep") setState("walk"); };
    ["pointermove", "scroll", "keydown", "touchstart"].forEach((ev) => addEventListener(ev, wake, { passive: true }));
    walker.addEventListener("pointerenter", () => setState("sit"));
    walker.addEventListener("pointerleave", () => setState("walk"));
    new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(ground);

    const loop = (now) => {
      const dt = Math.min(64, now - last); last = now;
      idle += dt;
      if (idle > 7000 && state === "walk") setState("sleep");
      if (visible && state === "walk" && !reduce) {
        const max = ground.clientWidth - walker.offsetWidth;
        x += dir * dt * 0.06;
        if (x > max) { x = max; dir = -1; }
        if (x < 0) { x = 0; dir = 1; }
        cv.classList.toggle("flip", dir < 0);
        step += dt;
        draw(Math.floor(step / 160) % 2 ? "walk1" : "walk0");
        walker.style.transform = `translate(${Math.round(x)}px, 0)`;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* ---------- before / after switches ---------- */
  $$(".swap").forEach((sw) => {
    const btns = $$(".swap-tabs button", sw);
    const panes = [...$(".swap-stage", sw).children];
    btns.forEach((b, i) => b.addEventListener("click", () => {
      btns.forEach((x, j) => x.setAttribute("aria-pressed", String(i === j)));
      panes.forEach((p, j) => p.toggleAttribute("data-off", i !== j));
    }));
  });

  /* ---------- about: photo deck, click sends the top photo to the back ---------- */
  const deck = $(".deck");
  if (deck) {
    let busy = false;
    const next = () => {
      if (busy) return;
      const snaps = $$(".snap", deck);
      const top = snaps[snaps.length - 1];
      if (reduce) { deck.prepend(top); return; }
      busy = true;
      top.classList.add("out");
      setTimeout(() => {
        top.style.transition = "none";
        deck.prepend(top);
        top.classList.remove("out");
        void top.offsetWidth;
        top.style.transition = "";
        busy = false;
      }, 450);
    };
    deck.addEventListener("click", next);
  }

  /* ---------- case page: TOC + TL;DR ---------- */
  const toc = $(".toc");
  if (toc) {
    const links = $$("a", toc);
    const secs = links.map((a) => $(a.getAttribute("href"))).filter(Boolean);
    const so = new IntersectionObserver(
      (es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id));
      }),
      { rootMargin: "-30% 0px -60% 0px" }
    );
    secs.forEach((s) => so.observe(s));
  }
  $$(".len-toggle button").forEach((b) =>
    b.addEventListener("click", () => {
      const tl = b.dataset.len === "tldr";
      document.body.classList.toggle("tldr", tl);
      $$(".len-toggle button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    })
  );
})();
