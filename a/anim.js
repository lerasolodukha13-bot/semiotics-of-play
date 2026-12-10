/* Animated game schemes for the web edition.
   Every scheme is the book's own vector drawing, laid exactly over the page and played in place; the animation adds tokens, dice and highlights. */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const PW = 419.528;
  const K = 0.59927;                       // preview px (1400-wide spread) → pt
  // left pages of the current edition sit ~3 pt further out than the drawing these coordinates were taken from
  const P = (x, y) => { let X = x * K; if (X < PW) X = X * 1.0076 - 3.0; return [X, y * K]; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // Keep everything vector-sharp: a finished "forwards" animation is written back into the element's style and
  // dropped, so the browser re-draws the shape as vector instead of keeping a bitmap of it from the animation.
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function (kf, opts) {
    const a = nativeAnimate.call(this, kf, opts);
    if (opts && typeof opts === 'object' && opts.fill === 'forwards' && this instanceof SVGElement) {
      a.finished.then(() => { try { a.commitStyles(); a.cancel(); } catch (_) {} }).catch(() => {});
    }
    return a;
  };

  // ---------- toolkit ----------
  function Ctx(svg, tk, W, bg) {
    const c = { svg, W: W || [], I: '#000000', B: bg || '#F1A3C5' };
    c.on = () => tk.on;
    c.wait = ms => new Promise(r => setTimeout(() => r(tk.on), ms));
    const mk = (tag, attrs, parent) => {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(e);
      return e;
    };
    c.mk = mk;
    c.layer = mk('g', {}, svg);
    c.top = () => svg.appendChild(c.layer);
    // overlay objects live at the origin and are positioned by translate()
    c.place = (g, x, y) => { g._x = x; g._y = y; g.style.transform = `translate(${x}px,${y}px)`; return g; };
    // put pieces back on their start squares between rounds: fade out, move, fade in (no jumping)
    c.regroup = async pairs => {
      const away = pairs.filter(([g, x, y]) => Math.hypot((g._x || 0) - x, (g._y || 0) - y) > .5);
      if (!away.length) { pairs.forEach(([g, x, y]) => c.place(g, x, y)); c.show(pairs.map(p => p[0]), 250); return c.wait(250); }
      c.hide(away.map(p => p[0]), 280); if (!await c.wait(320)) return false;
      pairs.forEach(([g, x, y]) => { g.getAnimations().forEach(a => a.cancel()); c.place(g, x, y); });
      c.show(pairs.map(p => p[0]), 300); return c.wait(350);
    };
    c.shake = g => g.animate([0, -2.5, 2.5, -1.5, 0].map(d => ({ transform: `translate(${g._x + d}px,${g._y}px)` })), { duration: 380 }).finished.catch(() => {});
    c.dot = (x, y, r = 4.2, o = {}) => {
      const g = mk('g', {}, c.layer);
      mk('circle', { cx: 0, cy: 0, r, fill: o.fill || c.I, stroke: o.stroke || c.B, 'stroke-width': o.sw ?? 0.8 }, g);
      if (o.inner) mk('circle', { cx: 0, cy: 0, r: o.inner, fill: c.I }, g);
      return c.place(g, x, y);
    };
    c.card = (x, y, w = 7, h = 10, o = {}) => {
      const g = mk('g', {}, c.layer);
      mk('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 1, fill: o.fill || c.I, stroke: o.stroke || c.B, 'stroke-width': 0.6 }, g);
      return c.place(g, x, y);
    };
    c.move = (g, x, y, ms = 380, hop = 0, ease = 'ease-in-out') => {
      const kf = [{ transform: `translate(${g._x}px,${g._y}px)` }];
      if (hop) kf.push({ transform: `translate(${(g._x + x) / 2}px,${(g._y + y) / 2 - hop}px)` });
      kf.push({ transform: `translate(${x}px,${y}px)` });
      g._x = x; g._y = y;
      return g.animate(kf, { duration: ms, easing: ease, fill: 'forwards' }).finished.catch(() => {});
    };
    c.walk = async (g, pts, ms = 230, hop = 5) => {
      for (const [x, y] of pts) { await c.move(g, x, y, ms, hop); if (!tk.on) return false; }
      return true;
    };
    c.curve = (g, cx, cy, x, y, ms = 700, steps = 24) => {   // quadratic Bézier flight
      const x0 = g._x, y0 = g._y, kf = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
        kf.push({ transform: `translate(${a * x0 + b * cx + d * x}px,${a * y0 + b * cy + d * y}px)` });
      }
      g._x = x; g._y = y;
      return g.animate(kf, { duration: ms, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
    };
    c.along = (g, pts, ms) => {                               // polyline at constant speed
      let L = 0; const seg = [];
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
      let acc = 0; const kf = [{ transform: `translate(${pts[0][0]}px,${pts[0][1]}px)`, offset: 0 }];
      for (let i = 1; i < pts.length; i++) { acc += seg[i - 1]; kf.push({ transform: `translate(${pts[i][0]}px,${pts[i][1]}px)`, offset: L ? acc / L : 1 }); }
      const e = pts[pts.length - 1]; g._x = e[0]; g._y = e[1];
      return g.animate(kf, { duration: ms, easing: 'linear', fill: 'forwards' }).finished.catch(() => {});
    };
    c.fade = (els, o, ms = 300, delay = 0) => [].concat(els).forEach(e => e && e.animate([{ opacity: o }], { duration: ms, delay, fill: 'forwards', easing: 'ease' }));
    c.show = (els, ms = 260, delay = 0) => c.fade(els, 1, ms, delay);
    c.hide = (els, ms = 260, delay = 0) => c.fade(els, 0, ms, delay);
    c.set = (els, o) => [].concat(els).forEach(e => { if (e) { e.getAnimations().forEach(a => a.cancel()); e.style.opacity = o; } });
    c.pop = (e, ms = 320, delay = 0) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, delay, easing: 'ease-out', fill: 'forwards' });
    c.pulse = (e, s = 1.35, ms = 480) => e.animate([{ opacity: 1 }, { opacity: .25 }, { opacity: 1 }], { duration: ms, easing: 'ease-in-out' });
    // frame-by-frame tween that rewrites SVG attributes, so the browser always draws true vectors
    c.tween = (ms, fn, ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) => new Promise(res => {
      const t0 = performance.now();
      const step = now => { if (!tk.on) return res(false); const t = Math.min(1, (now - t0) / ms); fn(ease(t)); if (t < 1) requestAnimationFrame(step); else res(true); };
      requestAnimationFrame(step);
    });
    c.ring = (x, y, r = 9, ms = 700) => {                    // expanding ring = "something happens here"
      const e = mk('circle', { cx: x, cy: y, r: r * .5, fill: 'none', stroke: c.I, 'stroke-width': 1 }, c.layer);
      c.tween(ms, t => { e.setAttribute('r', r * (.5 + 1.3 * t)); e.setAttribute('opacity', .9 * (1 - t)); }, t => 1 - (1 - t) * (1 - t)).then(() => e.remove());
    };
    c.spin = (g, from, to, cx, cy, ms) => c.tween(ms, t => g.setAttribute('transform', `rotate(${from + (to - from) * t} ${cx} ${cy})`));
    c.reveal = (el, x, y, w, h, ms = 700) => {               // wipe something in from the left with a growing clip
      const id = 'rv' + Math.random().toString(36).slice(2, 8);
      const d = mk('defs', {}, c.layer), cp = mk('clipPath', { id }, d), r = mk('rect', { x, y, width: 0, height: h }, cp);
      el.setAttribute('clip-path', `url(#${id})`);
      return c.tween(ms, t => r.setAttribute('width', w * t)).then(ok => { if (ok) { el.removeAttribute('clip-path'); d.remove(); } return ok; });
    };
    c.box = (x, y, w, h, o = {}) => {                       // highlight box, starts invisible
      const e = mk('rect', { x, y, width: w, height: h, rx: o.rx || 0, fill: o.fill || c.I, stroke: o.stroke || 'none', 'stroke-width': o.sw || 1 }, o.under ? null : c.layer);
      if (o.under) svg.insertBefore(e, svg.firstChild.nextSibling);
      e.style.opacity = o.opacity ?? 0;
      return e;
    };
    c.flash = (e, peak = .9, ms = 650) => e.animate([{ opacity: 0 }, { opacity: peak, offset: .3 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
    c.line = (x1, y1, x2, y2, o = {}) => mk('line', { x1, y1, x2, y2, stroke: c.I, 'stroke-width': o.sw || 1.2, 'stroke-linecap': 'round', 'stroke-dasharray': o.dash || '' }, c.layer);
    c.draw = (e, ms = 500, delay = 0) => {                  // reveal a solid line
      const L = e.getTotalLength ? e.getTotalLength() : 100;
      e.style.strokeDasharray = L; e.style.strokeDashoffset = L;
      return e.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: ms, delay, easing: 'ease-in-out', fill: 'forwards' });
    };
    // dice
    const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
      5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    c.die = (x, y, s = 11) => {
      const g = mk('g', {}, c.layer);
      mk('rect', { x: -s / 2, y: -s / 2, width: s, height: s, rx: s * .18, fill: c.B, stroke: c.I, 'stroke-width': .8 }, g);
      const pg = mk('g', {}, g);
      c.place(g, x, y);
      const d = {
        g,
        show(n) { pg.innerHTML = ''; for (const [a, b] of PIPS[n]) mk('circle', { cx: a * s * .26, cy: b * s * .26, r: s * .085, fill: c.I }, pg); },
        async roll(n) { for (let i = 0; i < 7; i++) { d.show(1 + Math.floor(Math.random() * 6)); if (!await c.wait(55)) return false; } d.show(n); c.pulse(g, 1.25, 300); return c.wait(300); }
      };
      d.show(1 + Math.floor(Math.random() * 6));
      g.style.opacity = 0; c.show(g, 250);
      return d;
    };
    // words of the page: [text, x0, top, x1, bottom]
    c.wd = (t, n = 0) => { const m = c.W.filter(w => w[0] === String(t)); return m[n] || null; };
    c.wc = (t, n = 0) => { const w = c.wd(t, n); return w ? [(w[1] + w[3]) / 2, (w[2] + w[4]) / 2] : null; };
    // geometry of the book's own drawing, in svg coordinates
    let cache = null;
    c.items = (r, f) => {
      if (!cache) {
        cache = [];
        const inv = svg.getScreenCTM().inverse();
        for (const e of svg.querySelectorAll('path,use')) {
          if (c.layer.contains(e) || e.closest('defs')) continue;
          let b; try { b = e.getBBox(); } catch (_) { continue; }
          const sc = e.getScreenCTM(); if (!sc) continue;
          const m = inv.multiply(sc);
          const q = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
          const xs = q.map(p => p.x), ys = q.map(p => p.y);
          const it = { e, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
          if (it.x1 - it.x0 > 380 && it.y1 - it.y0 > 500) continue;          // page ground
          it.w = it.x1 - it.x0; it.h = it.y1 - it.y0; it.cx = (it.x0 + it.x1) / 2; it.cy = (it.y0 + it.y1) / 2;
          it.fill = e.getAttribute('fill') || (e.parentNode.getAttribute && e.parentNode.getAttribute('fill')) || '';
          it.stroked = e.getAttribute('fill') === 'none';
          it.dashed = !!e.getAttribute('stroke-dasharray');
          cache.push(it);
        }
      }
      let out = r ? cache.filter(i => i.cx >= r[0] && i.cx <= r[2] && i.cy >= r[1] && i.cy <= r[3]) : cache.slice();
      return f ? out.filter(f) : out;
    };
    c.near = (x, y, rad, f) => c.items([x - rad, y - rad, x + rad, y + rad], f);
    c.explode = (r) => {                                     // split stroke-only multi-part paths into single shapes
      let n = 0;
      for (const it of c.items(r)) {
        const e = it.e;
        if (e.tagName !== 'path' || e.getAttribute('fill') !== 'none') continue;
        const parts = e.getAttribute('d').split(/(?=M)/).filter(s => s.trim());
        if (parts.length < 2) continue;
        for (const d of parts) { const q = e.cloneNode(); q.setAttribute('d', d); e.parentNode.insertBefore(q, e); }
        e.remove(); n++;
      }
      if (n) cache = null;
      return n;
    };
    c.wrap = (its) => {                                      // group original drawing parts so they can move together
      its = [].concat(its).filter(Boolean);
      if (!its.length) { const g = c.mk('g', {}, c.layer); g._x = 0; g._y = 0; return g; }
      const first = its[0].e || its[0];
      const g = mk('g', {});
      first.parentNode.insertBefore(g, first);
      for (const it of its) {
        const e = it.e || it, par = e.parentNode;
        if (par !== g && par.getAttribute && par.getAttribute('fill') && !e.getAttribute('fill')) e.setAttribute('fill', par.getAttribute('fill'));
        g.appendChild(e);
      }
      g._x = 0; g._y = 0;
      return g;
    };
    c.shift = (g, dx, dy, ms = 420, hop = 0) => c.move(g, dx, dy, ms, hop);
    let hatchId = null;
    c.hatch = (x, y, w, h) => {                              // re-draw diagonal hatching on a square a piece has left
      if (!hatchId) {
        hatchId = 'h' + Math.random().toString(36).slice(2, 8);
        const d = mk('defs', {}); svg.insertBefore(d, svg.firstChild);
        const pt = mk('pattern', { id: hatchId, width: 3.2, height: 3.2, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, d);
        mk('line', { x1: 0, y1: 0, x2: 0, y2: 3.2, stroke: c.I, 'stroke-width': .3 }, pt);
      }
      const r = mk('rect', { x, y, width: w, height: h, fill: `url(#${hatchId})` });
      let first = svg.firstChild; while (first && first.tagName === 'defs') first = first.nextSibling;
      svg.insertBefore(r, first);
      r.style.opacity = 0; r.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'forwards' });
      return r;
    };
    c.round = i => i.e.tagName === 'use' || /C/.test(i.e.getAttribute('d') || '');      // circles and letters, not hatching
    // ---- helpers for the street schemes ----
    const toSvg = e => svg.getScreenCTM().inverse().multiply(e.getScreenCTM());
    c.dashPts = it => {                                      // centres of the dashes of a dashed line, in drawing order, svg coords
      const m = toSvg(it.e), out = [];
      for (const sp of it.e.getAttribute('d').split('M').slice(1)) {
        const n = sp.match(/-?[\d.]+/g); if (!n || n.length < 4) continue;
        let x = 0, y = 0, k = 0; for (let i = 0; i + 1 < n.length; i += 2) { x += +n[i]; y += +n[i + 1]; k++; }
        const q = new DOMPoint(x / k, y / k).matrixTransform(m);
        const l = out[out.length - 1]; if (!l || Math.hypot(l[0] - q.x, l[1] - q.y) > .5) out.push([q.x, q.y]);
      }
      return out;
    };
    c.route = pts => {                                       // polyline with arc-length lookup
      const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const L = acc[acc.length - 1];
      return { L, at(t) { const d = Math.max(0, Math.min(1, t)) * L; let i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
        const u = (d - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]; } };
    };
    c.clipX = its => {                                       // show the book's own drawing only left of x (svg coords)
      const parts = [].concat(its).map(it => {
        const e = it.e || it, par = e.parentNode, id = 'cx' + Math.random().toString(36).slice(2, 8);
        const mi = toSvg(par).inverse();
        const d = mk('defs', {}), cp = mk('clipPath', { id }, d), r = mk('rect', { x: -1e5, y: -1e5, width: 0, height: 2e5 }, cp);
        const g = mk('g', { 'clip-path': `url(#${id})` });
        par.insertBefore(d, e); par.insertBefore(g, e); g.appendChild(e);
        return { mi, r };
      });
      return { set(x) { for (const p of parts) { const lx = new DOMPoint(x, 0).matrixTransform(p.mi).x; p.r.setAttribute('width', Math.max(0, lx + 1e5)); } } };
    };
    c.frames = fn => new Promise(res => {                    // fn(elapsed ms) every frame until it returns false
      const t0 = performance.now();
      const step = now => { if (!tk.on) return res(false); if (fn(now - t0) === false) return res(true); requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    c.at = (g, x, y) => g.setAttribute('transform', `translate(${x} ${y})`);
    c.player = (x, y) => ({ g: c.wrap(c.near(...P(x, y), 4, i => i.w < 14)), x, y });          // a ○ / ⊗ of the book, preview px
    c.go = (pl, x, y, ms = 700, ease = 'ease-in-out') => c.move(pl.g, (x - pl.x) * K, (y - pl.y) * K, ms, 0, ease);
    c.piece = (x, y, rad = 8) => c.wrap(c.near(x, y, rad + 6, i => c.round(i) && i.w < 30 && Math.hypot(i.cx - x, i.cy - y) < rad));
    return c;
  }

  // =====================================================================
  //                               SCHEMES
  // =====================================================================
  const S = {};

  // ---------- 1. «Гусёк», Орлеан: strips (goose doubles the throw; 63 only by exact throw) ----------
  S['48'] = async c => {
    const cell = n => { const w = c.wd(n); return n >= 56 ? [w[1] + 9.4, 300] : [w[1] + 7.2, 208]; };
    const d1 = c.die(...P(133, 386), 13), d2 = c.die(...P(171, 386), 13), d3 = c.die(...P(410, 497), 13);
    const tk = c.dot(...cell(2), 4.2), t2 = c.dot(...cell(60), 4.2);
    if (!await c.wait(700)) return;
    while (c.on()) {
      if (!await c.regroup([[tk, ...cell(2)], [t2, ...cell(60)]])) return;
      await d1.roll(3); await d2.roll(4); if (!await c.wait(250)) return;
      if (!await c.walk(tk, [3, 4, 5, 6, 7, 8, 9].map(cell))) return;
      c.ring(...cell(9), 8); if (!await c.wait(500)) return;          // goose: the same 7 again
      if (!await c.walk(tk, [10, 11, 12, 13, 14, 15, 16].map(cell))) return;
      if (!await c.wait(600)) return;
      await d3.roll(5); if (!await c.wait(200)) return;
      if (!await c.walk(t2, [61, 62, 63].map(cell), 260)) return;
      c.ring(...cell(63), 9);
      if (!await c.walk(t2, [62, 61].map(cell), 260)) return;           // bounce back from 63
      if (!await c.wait(1300)) return;
    }
  };

  // ---------- 1. «Гусёк»: the spiral of 63 ----------
  S['49'] = async c => {
    const cell = n => n === 0 ? P(768, 889) : [c.wd(n)[1] + 15.5, c.wd(n)[2] + 29];
    const da = c.die(...P(712, 800), 14), db = c.die(...P(712, 835), 14);
    const tk = c.dot(...cell(0), 5);
    const seq = n => Array.from({ length: n }, (_, i) => i);
    const go = async (from, to) => c.walk(tk, seq(to - from).map(i => cell(from + i + 1)), 210, 5);
    if (!await c.wait(700)) return;
    while (c.on()) {
      if (!await c.regroup([[tk, ...cell(0)]])) return;
      await da.roll(6); await db.roll(3);                          // first throw 6+3 → straight to 26
      await c.curve(tk, ...P(760, 500), ...cell(26), 900); c.ring(...cell(26), 10);
      if (!await c.wait(500)) return;
      await da.roll(4); await db.roll(3); if (!await go(26, 33)) return;
      await da.roll(3); await db.roll(2); if (!await go(33, 38)) return;
      await da.roll(2); await db.roll(1); if (!await go(38, 41)) return;   // goose: the same 3 again
      c.ring(...cell(41), 10); if (!await c.wait(350)) return;
      if (!await go(41, 44)) return;
      await da.roll(6); await db.roll(5); if (!await go(44, 55)) return;
      await da.roll(4); await db.roll(4); if (!await go(55, 63)) return;   // exact throw → finish
      c.ring(...cell(63), 12); c.pulse(tk, 1.8, 600);
      if (!await c.wait(1500)) return;
    }
  };

  // ---------- 2. Домино: building the chain, dealing the hand ----------
  S['84'] = async c => {
    const chain = [[343, 0], [293, 1], [408, 0], [243, 0], [458, 1], [193, 1], [508, 0], [143, 0]]
      .map(([x, v]) => { const [cx, cy] = P(x, 416); const hw = v ? 10 : 19, hh = v ? 19 : 10; return c.wrap(c.items([cx - hw, cy - hh, cx + hw, cy + hh])); });
    const hand = [108, 181, 253, 326, 398, 471, 543].map(x => { const [cx, cy] = P(x, 591); return c.wrap(c.items([cx - 19, cy - 10, cx + 19, cy + 10])); });
    const ends = [c.wrap(c.items([...P(70, 405), ...P(112, 428)])), c.wrap(c.items([...P(536, 405), ...P(580, 428)]))];
    c.set([...chain, ...hand, ...ends], 0);
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (let i = 0; i < hand.length; i++) c.pop(hand[i], 300, i * 110);
      if (!await c.wait(1300)) return;
      for (const t of chain) { c.pop(t, 360); if (!await c.wait(380)) return; }
      for (const e of ends) c.pop(e, 400);
      if (!await c.wait(1800)) return;
      c.fade([...chain, ...hand, ...ends], 0, 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- 2. Домино: 28 tiles, every number 8 times ----------
  S['85'] = async c => {
    const X = [855, 928, 1000, 1073, 1146, 1218, 1291], Y = [343, 400, 458, 516, 573, 631, 688];
    const tiles = [];
    for (let r = 0; r < 7; r++) for (let k = r; k < 7; k++) {
      const [cx, cy] = P(X[k], Y[r]);
      tiles.push({ r, k, cx, cy, g: c.wrap(c.items([cx - 20, cy - 10, cx + 20, cy + 10])), hl: c.box(cx - 20.5, cy - 10.5, 41, 21, { fill: 'none', stroke: c.I, sw: 1.6, rx: 1.5 }) });
    }
    c.set(tiles.map(t => t.g), 0);
    if (!await c.wait(650)) return;
    while (c.on()) {
      tiles.forEach((t, i) => c.pop(t.g, 300, (t.r * 2 + t.k) * 70));
      if (!await c.wait(1900)) return;
      tiles.filter(t => t.r === t.k).forEach((t, i) => { c.show(t.hl, 200, i * 120); });   // the 7 doubles
      if (!await c.wait(1500)) return;
      c.hide(tiles.map(t => t.hl), 250);
      for (let n = 0; n <= 6; n++) {                                           // each number appears on 8 halves
        const on = tiles.filter(t => t.r === n || t.k === n);
        c.fade(tiles.map(t => t.g), .25, 220); c.fade(on.map(t => t.g), 1, 220);
        on.forEach(t => c.show(t.hl, 180)); if (!await c.wait(900)) return;
        c.hide(on.map(t => t.hl), 180);
      }
      c.fade(tiles.map(t => t.g), 1, 300);
      if (!await c.wait(900)) return;
      c.fade(tiles.map(t => t.g), 0, 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- 3. Трик-трак: white and black run towards each other ----------
  S['96'] = async c => {
    const W = [[183, 764], [1290, 764], [1308, 757], [1315, 740], [1315, 295], [1308, 278], [1290, 271], [115, 271]].map(([x, y]) => P(x, y));
    const Bk = [[183, 241], [1320, 241], [1340, 249], [1350, 270], [1350, 770], [1340, 788], [1320, 794], [115, 794]].map(([x, y]) => P(x, y));
    const prep = pts => { const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, d, L: d[d.length - 1] }; };
    const at = (R, t) => { const s = t * R.L; let i = 1; while (i < R.d.length - 1 && R.d[i] < s) i++; const f = (s - R.d[i - 1]) / ((R.d[i] - R.d[i - 1]) || 1); const a = R.pts[i - 1], b = R.pts[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    const RW = prep(W), RB = prep(Bk);
    const seg = (R, a, b) => { const p = []; for (let i = 0; i <= 20; i++) p.push(at(R, a + (b - a) * i / 20)); return p; };
    const d1 = c.die(...P(43, 148), 14), d2 = c.die(...P(78, 148), 14);
    const tw = c.dot(...W[0], 5.5, { fill: c.B, stroke: c.I, sw: 1.2 }), tb = c.dot(...Bk[0], 5.5);
    if (!await c.wait(700)) return;
    while (c.on()) {
      let a = 0, b = 0; if (!await c.regroup([[tw, ...W[0]], [tb, ...Bk[0]]])) return;
      const rolls = [[5, 3], [6, 2], [4, 4], [3, 1], [6, 5], [2, 4], [5, 5], [6, 6], [4, 3], [5, 6], [6, 4], [6, 6], [5, 4], [6, 3]];
      for (let i = 0; i < rolls.length; i++) {
        const [x, y] = rolls[i]; await d1.roll(x); await d2.roll(y); if (!c.on()) return;
        const step = (x + y) / 62;
        if (i % 2 === 0) { const n = Math.min(1, a + step); await c.along(tw, seg(RW, a, n), 500 + step * 2200); a = n; if (a >= 1) c.hide(tw, 400); }
        else { const n = Math.min(1, b + step); await c.along(tb, seg(RB, b, n), 500 + step * 2200); b = n; if (b >= 1) c.hide(tb, 400); }
        if (!await c.wait(220)) return;
      }
      if (!await c.wait(1200)) return;
    }
  };

  // ---------- 4. Лото: the drawn barrels are circled in the order they come out ----------
  S['110'] = async c => {
    const order = [33, 15, 58, 2, 61, 74, 27, 81, 4, 36];
    const rings = order.map(n => { const [x, y] = c.wc(n); return c.wrap(c.near(x, y, 9, i => i.stroked && i.w > 12 && i.w < 22)); });
    c.set(rings, 0);
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (let i = 0; i < order.length; i++) { c.pop(rings[i], 380); c.ring(...c.wc(order[i]), 9); if (!await c.wait(650)) return; }
      if (!await c.wait(1600)) return;
      c.hide(rings, 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- 4. Лото: draw, cover the card, close the row ----------
  S['111'] = async c => {
    const balls = [825, 880, 935, 991, 1046, 1101, 1156, 1211, 1266, 1321].map((x, i) => { const [cx, cy] = P(x, 399); return c.wrap(c.items([cx - (i ? 22 : 12), cy - 12, cx + 12, cy + 12])); });
    const nums = [33, 15, 58, 2, 61, 74, 27, 81, 4, 36];
    const chipAt = { 4: [819, 519], 15: [879, 579], 27: [939, 579], 36: [999, 579], 58: [1119, 579], 74: [1239, 579] };
    const chips = {}; for (const n in chipAt) { const [x, y] = P(...chipAt[n]); chips[n] = c.wrap(c.items([x - 13, y - 13, x + 13, y + 13], i => !i.stroked || i.w < 28)); }
    const strikeIts = c.items(null, i => i.h < 1.5 && i.w > 300), strike = c.wrap(strikeIts);
    const sb = strikeIts.reduce((a, i) => [Math.min(a[0], i.x0), Math.min(a[1], i.y0), Math.max(a[2], i.x1), Math.max(a[3], i.y1)], [1e9, 1e9, -1e9, -1e9]);
    c.set([...balls, ...Object.values(chips), strike], 0);
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (let i = 0; i < 10; i++) {
        c.pop(balls[i], 360); if (!await c.wait(380)) return;
        if (chips[nums[i]]) { c.pop(chips[nums[i]], 380); if (!await c.wait(400)) return; }
        if (!await c.wait(250)) return;
      }
      c.set(strike, 1); c.reveal(strike, sb[0] - 2, sb[1] - 3, sb[2] - sb[0] + 4, sb[3] - sb[1] + 6, 700);
      if (!await c.wait(2000)) return;
      c.hide([...balls, ...Object.values(chips), strike], 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- 5. Шахматы: the Italian opening ----------
  S['122'] = async c => {
    const sq = (f, r) => P(107 + (f + .5) * 57.5, 245 + (8 - r + .5) * 59.9);
    const piece = (f, r) => c.piece(...sq(f, r), 9);
    const F = s => [s.charCodeAt(0) - 97, +s[1]];
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'];
    const hatches = [];
    if (!await c.wait(700)) return;
    while (c.on()) {
      const done = [];
      for (const m of moves) {
        const a = F(m.slice(0, 2)), b = F(m.slice(2));
        const g = piece(...a), [x0, y0] = sq(...a), [x1, y1] = sq(...b);
        if ((a[0] + a[1]) % 2 === 1) hatches.push(c.hatch(x0 - 57.5 * K / 2, y0 - 59.9 * K / 2, 57.5 * K, 59.9 * K));
        await c.shift(g, x1 - x0, y1 - y0, 650, 6); done.push(g);
        if (!await c.wait(500)) return;
      }
      if (!await c.wait(1500)) return;
      for (const g of done) { g.animate([{ transform: `translate(${g._x}px,${g._y}px)` }, { transform: 'translate(0px,0px)' }], { duration: 500, fill: 'forwards', easing: 'ease-in-out' }); g._x = 0; g._y = 0; }
      hatches.splice(0).forEach(h => h.remove());
      if (!await c.wait(900)) return;
      // unwrap so the next round finds the pieces on their home squares again
      for (const g of done) { g.getAnimations().forEach(a => a.cancel()); g.style.transform = ''; while (g.firstChild) g.parentNode.insertBefore(g.firstChild, g); g.remove(); }
      c.items(); // keep cache
    }
  };

  // ---------- 5. How each piece moves ----------
  S['123'] = async c => {
    const B = [[748, 318, 820, 389], [978, 318, 1050, 389], [1209, 318, 1281, 389], [748, 537, 820, 609], [978, 537, 1050, 609], [1209, 537, 1281, 649]];
    const boards = B.map(([x, y, px, py]) => {
      const [x0, y0] = P(x, y), [x1, y1] = P(x + 145, y + 210), [cx, cy] = P(px, py);
      const its = c.items([x0, y0, x1, y1]);
      const dots = its.filter(i => !i.stroked && i.w < 4.5 && i.h < 4.5 && Math.hypot(i.cx - cx, i.cy - cy) > 6).sort((a, b) => Math.hypot(a.cx - cx, a.cy - cy) - Math.hypot(b.cx - cx, b.cy - cy));
      const dg = dots.map(d => c.wrap([d]));
      return { all: c.wrap(its.filter(i => !dots.includes(i))), dg, cx, cy };
    });
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (const b of boards) {
        boards.forEach(o => { c.fade(o.all, o === b ? 1 : .2, 250); c.fade(o.dg, o === b ? 0 : .2, 250); });
        if (!await c.wait(300)) return;
        b.dg.forEach((d, i) => c.pop(d, 260, i * 70));
        c.ring(b.cx, b.cy, 8);
        if (!await c.wait(Math.max(900, b.dg.length * 70 + 700))) return;
      }
      boards.forEach(o => { c.fade(o.all, 1, 300); c.fade(o.dg, 1, 300); });
      if (!await c.wait(1500)) return;
    }
  };

  // ---------- 6. Шашки: move, capture, recapture ----------
  S['140'] = async c => {
    const sq = (r, k) => P(98 + (k + .5) * 45.1, 271 + (r + .5) * 45.1);
    const piece = (r, k) => c.piece(...sq(r, k), 8);
    const step = async (g, from, to, ms = 600) => { const [a, b] = sq(...from), [x, y] = sq(...to); await c.shift(g, g._x + x - a - (g._fx || 0), g._y + y - b - (g._fy || 0), ms, 7); };
    if (!await c.wait(700)) return;
    while (c.on()) {
      const W1 = piece(6, 3), B1 = piece(3, 6), B2 = piece(2, 7);
      const hs = [], cw = 45.1 * K;
      const go = async (g, a, b) => { const [x0, y0] = sq(...a), [x1, y1] = sq(...b); hs.push(c.hatch(x0 - cw / 2, y0 - cw / 2, cw, cw)); await c.shift(g, g._x + x1 - x0, g._y + y1 - y0, 600, 7); };
      await go(W1, [6, 3], [5, 4]); if (!await c.wait(500)) return;
      await go(B1, [3, 6], [4, 5]); if (!await c.wait(500)) return;
      await go(W1, [5, 4], [3, 6]); c.hide(B1, 300); hs.push(c.hatch(...sq(4, 5).map(v => v - cw / 2), cw, cw)); c.ring(...sq(4, 5), 10); if (!await c.wait(700)) return;   // white jumps
      await go(B2, [2, 7], [4, 5]); c.hide(W1, 300); hs.push(c.hatch(...sq(3, 6).map(v => v - cw / 2), cw, cw)); c.ring(...sq(3, 6), 10); if (!await c.wait(1400)) return;  // black recaptures
      for (const g of [W1, B1]) { g.getAnimations().forEach(a => a.cancel()); c.place(g, 0, 0); }   // back home, still invisible
      c.shift(B2, 0, 0, 700, 6); hs.forEach(h => h.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' }));
      c.show([W1, B1], 500, 250); if (!await c.wait(900)) return;
      hs.forEach(h => h.remove());
      for (const g of [W1, B1, B2]) { g.getAnimations().forEach(a => a.cancel()); g.style.transform = ''; g.style.opacity = ''; while (g.firstChild) g.parentNode.insertBefore(g.firstChild, g); g.remove(); }
      c.items().forEach(() => {}); if (!await c.wait(400)) return;
    }
  };

  // ---------- 6. Шашки: move, compulsory capture, flying king ----------
  S['141'] = async c => {
    const p = (x, y) => P(x, y);
    const boxes = [[747, 150, 1045, 520], [1066, 150, 1364, 520], [747, 540, 1045, 900]].map(([a, b, x, y]) => c.wrap(c.items([...p(a, b), ...p(x, y)])));
    const t1 = c.piece(...p(896, 341), 8), b1 = c.piece(...p(1215, 341), 8), b2 = c.piece(...p(1300, 341), 8);
    const w2 = c.piece(...p(1172, 383), 8), k3 = c.piece(...p(768, 773), 9);
    const d = (a, b) => [(b[0] - a[0]) * K, (b[1] - a[1]) * K];
    if (!await c.wait(650)) return;
    const focus = i => boxes.forEach((b, j) => c.fade(b, j === i ? 1 : .2, 250));
    while (c.on()) {
      focus(0);
      for (const tgt of [[856, 297], [896, 341], [938, 297], [896, 341]]) { await c.shift(t1, ...d([896, 341], tgt), 520, 5); if (!await c.wait(300)) return; }
      focus(1); if (!await c.wait(300)) return;
      await c.shift(w2, ...d([1172, 383], [1258, 299]), 650, 9); c.hide(b1, 300); c.ring(...p(1215, 341), 10); if (!await c.wait(500)) return;
      await c.shift(w2, ...d([1172, 383], [1343, 383]), 650, 9); c.hide(b2, 300); c.ring(...p(1300, 341), 10); if (!await c.wait(900)) return;
      c.hide(w2, 250); if (!await c.wait(280)) return; c.shift(w2, 0, 0, 1); c.show([w2, b1, b2], 300); if (!await c.wait(350)) return;
      focus(2); if (!await c.wait(300)) return;
      await c.shift(k3, ...d([768, 773], [980, 563]), 1100); if (!await c.wait(500)) return;
      await c.shift(k3, 0, 0, 900); if (!await c.wait(400)) return;
    }
  };

  // ---------- 7. Змеи и лестницы: ladder up, snake down ----------
  S['160'] = async c => {
    const cell = (n, k = 0) => { const w = c.wd(n, k); return [w[1] + 9, w[2] + 8]; };
    const die = c.die(...P(441, 350), 13);
    const t = c.dot(...cell(2), 4.2), u = c.dot(...cell(41), 4.2);
    if (!await c.wait(700)) return;
    while (c.on()) {
      if (!await c.regroup([[t, ...cell(2)], [u, ...cell(41)]])) return;
      await die.roll(2);
      if (!await c.walk(t, [cell(3), cell(4)])) return;
      await c.move(t, ...cell(14), 900, 0); c.ring(...cell(14), 9);          // ladder 4 → 14
      if (!await c.wait(700)) return;
      await die.roll(6);
      if (!await c.walk(u, [42, 43, 44, 45, 46, 47].map(n => cell(n)))) return;
      c.ring(...cell(47), 9); if (!await c.wait(300)) return;
      await c.curve(u, ...P(250, 520), ...cell(26), 1000);                      // snake 47 → 26
      if (!await c.wait(1500)) return;
    }
  };

  S['161'] = async c => {
    const cell = n => n === 0 ? [c.wd(1)[1] - 14, c.wd(1)[2] + 12] : [c.wd(n)[1] + 14, c.wd(n)[2] + 12.5];
    const jump = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100, 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
    const die = c.die(...P(735, 700), 14);
    const t = c.dot(...cell(0), 4.6);
    const rolls = [4, 2, 3, 5, 3, 2, 6, 5, 5];               // 4↑14, 16↓6, 9↑31, 36↑44, 47↓26, 28↑84, 90, 95↓75, 80↑100
    if (!await c.wait(700)) return;
    while (c.on()) {
      let pos = 0; if (!await c.regroup([[t, ...cell(0)]])) return;
      for (const r of rolls) {
        await die.roll(r);
        const path = []; for (let i = 1; i <= r; i++) path.push(cell(Math.min(100, pos + i)));
        pos = Math.min(100, pos + r);
        if (!await c.walk(t, path, 200, 5)) return;
        if (jump[pos]) { c.ring(...cell(pos), 10); if (!await c.wait(250)) return; await c.move(t, ...cell(jump[pos]), 900, 0); pos = jump[pos]; }
        if (!await c.wait(350)) return;
        if (pos === 100) break;
      }
      c.ring(...cell(100), 14); c.pulse(t, 1.8, 600);
      if (!await c.wait(1600)) return;
    }
  };

  // ---------- 8. Людо: the four rules ----------
  S['168'] = async c => {
    const hide = (x, y, r = 9) => c.set(c.wrap(c.near(...P(x, y), r * K * 1.7, i => !i.stroked && i.w < 14)), 0);
    hide(160, 283); hide(125, 449); hide(265, 617); hide(195, 777);
    const dice = [[450, 284, 6], [422, 449, 4], [0, 0, 0], [387, 777, 3]].map(([x, y, n]) => n ? c.die(...P(x, y), 14) : null);
    const cellX = (x0, i) => x0 + 35 * i;
    const t1 = c.dot(...P(160, 283), 5), t2 = c.dot(...P(125, 449), 5), t3 = c.dot(...P(195, 617), 5), v3 = c.dot(...P(265, 617), 4.5, { fill: c.B, stroke: c.I, sw: 1 }), t4 = c.dot(...P(195, 777), 5);
    if (!await c.wait(700)) return;
    while (c.on()) {
      if (!await c.regroup([[t1, ...P(160, 283)], [t2, ...P(125, 449)], [t3, ...P(195, 617)], [v3, ...P(265, 617)], [t4, ...P(195, 777)]])) return;
      await dice[0].roll(3); await c.shake(t1); if (!await c.wait(350)) return;                       // no six — stays at home
      await dice[0].roll(6); await c.curve(t1, ...P(205, 230), ...P(255, 283), 700); if (!await c.wait(500)) return;
      await dice[1].roll(4); if (!await c.walk(t2, [160, 195, 230, 265].map(x => P(x, 449)), 260, 7)) return; if (!await c.wait(400)) return;
      await c.move(t3, ...P(265, 617), 450, 6); c.ring(...P(265, 617), 10);
      await c.curve(v3, ...P(330, 545), ...P(388, 609), 800); if (!await c.wait(500)) return;
      await dice[3].roll(5); await c.shake(t4); if (!await c.wait(350)) return;                       // too many — the piece waits
      await dice[3].roll(3); if (!await c.walk(t4, [P(230, 777), P(268, 777), P(310, 777)], 300, 7)) return;   // exactly three → centre
      c.ring(...P(310, 777), 12);
      if (!await c.wait(1500)) return;
    }
  };

  S['169'] = async c => {
    const route = [[836, 458], [1000, 458], [1022, 440], [1022, 235], [1098, 235], [1098, 440], [1118, 458], [1325, 458], [1325, 535], [1118, 535], [1098, 555],
      [1098, 760], [1022, 760], [1022, 555], [1000, 535], [800, 535], [800, 497], [985, 497]].map(([x, y]) => P(x, y));
    // sample the route every cell (≈37.5px)
    const pts = [route[0]];
    for (let i = 1; i < route.length; i++) {
      const [ax, ay] = route[i - 1], [bx, by] = route[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / (37.5 * K)));
      for (let j = 1; j <= n; j++) pts.push([ax + (bx - ax) * j / n, ay + (by - ay) * j / n]);
    }
    const home = c.wrap(c.near(...P(855, 290), 8, i => !i.stroked && i.w < 14));
    const startTok = c.wrap(c.near(...pts[0], 8, i => !i.stroked && i.w < 14));   // the book draws this piece already on its start square
    const die = c.die(...P(1372, 497), 15);
    const t = c.dot(...P(855, 290), 6);
    if (!await c.wait(700)) return;
    while (c.on()) {
      c.set(home, 0); c.place(t, ...P(855, 290)); c.set(t, 1); c.hide(startTok, 250);
      await die.roll(6); await c.curve(t, ...P(800, 380), ...pts[0], 700); if (!await c.wait(300)) return;
      let i = 0; const last = pts.length - 1;
      const rolls = [5, 6, 4, 6, 3, 5, 6, 2, 6, 4, 5, 3, 6, 6, 4, 5];
      const throwMove = async r => {
        await die.roll(r);
        if (i + r > last) { await c.shake(t); return c.wait(300); }           // only an exact throw takes it into the centre
        const seg = pts.slice(i + 1, i + 1 + r); i += r;
        if (!await c.walk(t, seg, 150, 3)) return false;
        return c.wait(200);
      };
      for (const r of rolls) { if (i >= last) break; if (!await throwMove(r)) return; }
      while (i < last) { const left = last - i; if (!await throwMove(left <= 6 ? left : 6)) return; }
      c.ring(...pts[last], 14); c.pulse(t, 1.8, 600);
      if (!await c.wait(1500)) return;
      c.hide(t, 300); c.show([home, startTok], 300); if (!await c.wait(400)) return;
    }
  };

  // ---------- 9. Карты Jaques: families and Black Peter ----------
  S['180'] = async c => {
    const R = (a, b, x, y) => [...P(a, b), ...P(x, y)];
    const decks = [R(180, 258, 460, 362), R(230, 440, 410, 592), R(218, 670, 420, 772)];
    const grids = decks.map(r => { c.explode(r); return c.items(r, i => i.stroked && i.w > 5 && i.w < 14 && i.h > 8); });
    const peter = R(60, 848, 590, 876); c.explode(peter);
    const row = c.items(peter, i => i.w > 4 && i.w < 14 && i.h > 7).sort((a, b) => a.cx - b.cx);
    const hl = (its, o) => its.map(i => c.box(i.x0, i.y0, i.w, i.h, { rx: .8, opacity: o || 0 }));
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (const g of grids) {
        const cols = {}; g.forEach(i => { const k = Math.round(i.cx); (cols[k] = cols[k] || []).push(i); });
        const keys = Object.keys(cols).map(Number).sort((a, b) => a - b);
        const boxes = [];
        for (const k of keys) { const b = hl(cols[k]); boxes.push(...b); b.forEach((e, j) => c.show(e, 160, j * 40)); if (!await c.wait(260)) return; }
        if (!await c.wait(700)) return;
        c.hide(boxes, 300); setTimeout(() => boxes.forEach(e => e.remove()), 400);
      }
      // Black Peter: pairs go, the odd card stays
      const cards = row.slice(0, -1), last = row[row.length - 1];
      const wr = cards.map(i => c.wrap([i]));
      for (let k = 0; k + 1 < wr.length; k += 2) { c.hide([wr[k], wr[k + 1]], 220); if (!await c.wait(140)) return; }
      c.ring(last.cx, last.cy, 8); if (!await c.wait(900)) return;
      c.show(wr, 300); if (!await c.wait(700)) return;
    }
  };

  S['181'] = async c => {
    const Q = (x, y) => P(x, y);
    const card = c.card(...Q(920, 498), 6, 8.5), ask = c.dot(...Q(920, 272), 3.2, { fill: 'none', stroke: c.I, sw: 1.1 });
    const n1 = Q(920, 259), n3 = Q(920, 498);
    const b = [Q(920, 579), Q(1019, 679), Q(920, 779), Q(819, 679)], ctr = Q(920, 679);
    const pc = c.card(...b[0], 6, 8.5);
    if (!await c.wait(650)) return;
    while (c.on()) {
      c.place(ask, ...n1); c.show(ask, 200); c.place(card, ...n3); c.set(card, 0);
      c.ring(...n1, 9); if (!await c.wait(400)) return;
      await c.curve(ask, ...Q(990, 378), ...n3, 900); c.hide(ask, 150); c.ring(...n3, 9);   // 1 asks player 3 for a card
      c.show(card, 200); if (!await c.wait(400)) return;
      await c.curve(card, ...Q(855, 378), ...n1, 1000); c.ring(...n1, 9);                  // 3 has it — hands it over
      if (!await c.wait(600)) return; c.hide(card, 300); if (!await c.wait(300)) return;
      c.place(pc, ...b[0]); c.show(pc, 1);
      for (let i = 1; i <= 4; i++) {
        const a = b[i - 1], z = b[i % 4], mid = [(a[0] + z[0]) / 2 + (z[0] - a[0] === 0 ? 0 : 0), (a[1] + z[1]) / 2];
        const cx = ctr[0] + (mid[0] - ctr[0]) * 1.9, cy = ctr[1] + (mid[1] - ctr[1]) * 1.9;
        await c.curve(pc, cx, cy, ...z, 800);
        const pair = [c.card(...z, 5, 7.5), c.card(z[0] + 4, z[1], 5, 7.5)];
        await Promise.all(pair.map((p, j) => c.move(p, ctr[0] - 2.5 + j * 5, ctr[1], 600)));
        c.hide(pair, 300); setTimeout(() => pair.forEach(p => p.remove()), 400);
        if (!await c.wait(250)) return;
      }
      c.ring(...b[0], 10); if (!await c.wait(1200)) return;
    }
  };

  // ---------- 10. Клуэдо: the secret envelope, and the house ----------
  S['194'] = async c => {
    const env = P(507, 425);
    const secret = [363, 432, 501].map(y => c.wrap(c.near(...P(115, y), 12, i => !i.stroked && i.w > 8)));
    const ctrl = [P(330, 330), P(330, 430), P(330, 520)];
    const steps = [620, 650, 680, 730].map(y => P(37, y));
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (let i = 0; i < 3; i++) {
        const g = secret[i], [x0, y0] = P(115, [363, 432, 501][i]);
        const kf = []; for (let s = 0; s <= 24; s++) { const t = s / 24, a = (1 - t) ** 2, bb = 2 * (1 - t) * t, d = t * t; kf.push({ transform: `translate(${bb * (ctrl[i][0] - x0) + d * (env[0] - x0)}px,${bb * (ctrl[i][1] - y0) + d * (env[1] - y0)}px)`, opacity: 1 - .9 * t }); }
        g.animate(kf, { duration: 1100, easing: 'ease-in-out', fill: 'forwards' });
        if (!await c.wait(450)) return;
      }
      if (!await c.wait(800)) return;
      c.ring(...env, 16);
      for (const s of steps) { c.ring(...s, 9); if (!await c.wait(700)) return; }
      if (!await c.wait(600)) return;
      secret.forEach(g => g.animate([{ transform: 'none', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, fill: 'forwards' }));
      if (!await c.wait(700)) return;
    }
  };

  S['195'] = async c => {
    const t = c.dot(...P(805, 598), 5);
    const die = c.die(...P(1308, 228), 14);
    const room = c.box(...P(795, 407), 178 * K, 156 * K, { opacity: 0 });
    const kitchen = P(860, 300), cabinet = P(1277, 705);
    const envR = P(1075, 505);
    if (!await c.wait(700)) return;
    while (c.on()) {
      if (!await c.regroup([[t, ...P(805, 598)]])) return;
      await die.roll(3);
      if (!await c.walk(t, [P(840, 598), P(880, 598), P(880, 572)], 300, 6)) return;
      c.flash(room, .35, 1200); c.ring(...P(880, 545), 10);               // in the room: a suggestion
      if (!await c.wait(1300)) return;
      c.hide(t, 200); if (!await c.wait(250)) return;
      c.place(t, ...kitchen); c.show(t, 200); c.ring(...kitchen, 10); if (!await c.wait(400)) return;
      await c.curve(t, ...P(1000, 640), ...cabinet, 1500);                    // secret passage
      c.ring(...cabinet, 10); if (!await c.wait(600)) return;
      c.ring(...envR, 18); if (!await c.wait(1400)) return;                  // the accusation: open the envelope
    }
  };

  // ---------- 11. Монополия ----------
  S['204'] = async c => {
    const sx = [945, 875, 805, 735, 665, 595, 525, 455, 385];
    const cell = i => {
      i = ((i % 40) + 40) % 40;
      if (i === 0) return P(1030, 885); if (i < 10) return P(sx[i - 1], 885);
      if (i === 10) return P(299, 885); if (i < 20) return P(299, 885 - 70 * (i - 10) - 15);
      if (i === 20) return P(299, 155); if (i < 30) return P(sx[29 - i], 155);
      if (i === 30) return P(1030, 155); return P(1030, 155 + 70 * (i - 30) + 15);
    };
    const d1 = c.die(...P(640, 640), 18), d2 = c.die(...P(690, 640), 18);
    const t = c.dot(...cell(0), 6);
    // 6, 14, double → 26 and again, double → «в тюрьму»; out of jail only with a double (no extra throw), then past START (+200)
    const plan = [[2, 4], [5, 3], [6, 6], [2, 2], [3, 3], [6, 4], [6, 5], [4, 3]];
    if (!await c.wait(700)) return;
    while (c.on()) {
      let pos = 0, jailed = false; if (!await c.regroup([[t, ...cell(0)]])) return;
      for (const [a, b] of plan) {
        const fromJail = jailed; jailed = false;
        await d1.roll(a); await d2.roll(b);
        const path = []; for (let k = 1; k <= a + b; k++) path.push(cell(pos + k));
        if (!await c.walk(t, path, 170, 5)) return;
        const passed = pos + a + b >= 40; pos = (pos + a + b) % 40;
        if (passed) c.ring(...cell(0), 16);                       // +200 for passing START
        if (pos === 30) { c.ring(...cell(30), 14); if (!await c.wait(400)) return; await c.move(t, ...cell(10), 1200); pos = 10; c.ring(...cell(10), 14); jailed = true; if (!await c.wait(500)) return; continue; }
        else c.ring(...cell(pos), 12);
        if (!await c.wait(a === b && !fromJail ? 250 : 550)) return;
      }
      if (!await c.wait(1300)) return;
    }
  };

  // ---------- 12. Путешествие по Германии ----------
  S['224'] = async c => {
    const xs = [73, 110, 326, 435, 462, 589];
    const marks = xs.map(x => c.wrap(c.items([...P(x - 20, 375), ...P(x + 20, 452)], i => i.cx > (x - 14) * K && i.cx < (x + 14) * K && !(i.h < 1.6 && i.w > 30))));
    c.set(marks, 0);
    const cur = c.line(...P(37, 432), ...P(37, 455), { sw: 1.4 });
    if (!await c.wait(650)) return;
    while (c.on()) {
      cur.style.transform = 'translate(0px,0px)';
      const anim = cur.animate([{ transform: 'translate(0px,0px)' }, { transform: `translate(${588 * K}px,0px)` }], { duration: 5200, easing: 'linear', fill: 'forwards' });
      for (let i = 0; i < xs.length; i++) {
        const tt = (xs[i] - 37) / 588 * 5200, prev = i ? (xs[i - 1] - 37) / 588 * 5200 : 0;
        if (!await c.wait(tt - prev)) return;
        c.pop(marks[i], 380);
      }
      if (!await c.wait(1800)) return;
      c.hide(marks, 400); if (!await c.wait(500)) return;
    }
  };

  S['225'] = async c => {
    const r = [[835, 303], [873, 415], [972, 390], [1085, 428], [1060, 553], [1172, 522], [1135, 628]].map(([x, y]) => P(x, y));
    const die = c.die(...P(1335, 303), 15);
    const t = c.dot(...r[0], 5.5);
    const segs = [];
    if (!await c.wait(700)) return;
    while (c.on()) {
      c.hide(segs, 300); if (!await c.regroup([[t, ...r[0]]])) return; segs.forEach(s => s.remove()); segs.length = 0;
      await die.roll(6);
      for (let i = 1; i < r.length; i++) {
        const l = c.line(...r[i - 1], ...r[i], { sw: 2 }); segs.push(l); c.top();
        c.draw(l, 420);
        await c.move(t, ...r[i], 420); if (!await c.wait(160)) return;
      }
      c.ring(...r[6], 12); if (!await c.wait(1600)) return;
    }
  };

  // ---------- 13. Мемори / Mille Bornes ----------
  S['234'] = async c => {
    const defs = c.mk('defs', {}, c.layer);
    const pat = c.mk('pattern', { id: 'hatch234', width: 3, height: 3, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    c.mk('line', { x1: 0, y1: 0, x2: 0, y2: 3, stroke: c.I, 'stroke-width': .35 }, pat);
    const cell = (x, y) => { const [cx, cy] = P(x, y); const g = c.mk('g', {}, c.layer);
      c.mk('rect', { x: cx - 8.9, y: cy - 8.9, width: 17.8, height: 17.8, fill: c.B }, g);
      c.mk('rect', { x: cx - 8.4, y: cy - 8.4, width: 16.8, height: 16.8, fill: 'url(#hatch234)', stroke: c.I, 'stroke-width': .35 }, g); return g; };
    const A = cell(218, 398), B = cell(347, 496), Cq = cell(445, 431), D = cell(283, 561);
    [[A, 218, 398], [B, 347, 496], [Cq, 445, 431], [D, 283, 561]].forEach(([e, x, y]) => { e._cx = P(x, y)[0]; });
    const dash = c.line(...P(218, 398), ...P(347, 496), { sw: 1.4 }); dash.style.opacity = 0;
    const flip = (e, open) => c.tween(300, t => { const k = Math.max(.001, open ? 1 - t : t); e.setAttribute('transform', `translate(${e._cx} 0) scale(${k} 1) translate(${-e._cx} 0)`); });
    if (!await c.wait(700)) return;
    while (c.on()) {
      flip(Cq, true); if (!await c.wait(600)) return; flip(D, true); if (!await c.wait(1100)) return;   // not a pair
      flip(Cq, false); flip(D, false); if (!await c.wait(800)) return;
      flip(A, true); if (!await c.wait(600)) return; flip(B, true); if (!await c.wait(500)) return;   // a pair
      dash.style.opacity = 1; c.draw(dash, 500); if (!await c.wait(900)) return;
      if (!await c.wait(1200)) return;
      dash.getAnimations().forEach(a => a.cancel()); dash.style.opacity = 0; flip(A, false); flip(B, false); if (!await c.wait(900)) return;
    }
  };

  S['235'] = async c => {
    const rows = [365, 415, 465, 515, 565];
    const G = (x0, x1, y) => c.wrap(c.items([...P(x0, y - 16), ...P(x1, y + 14)]));
    const R = rows.map(y => [G(740, 820, y), G(890, 930, y), G(930, 1075, y), G(1115, 1155, y), G(1155, 1185, y)]);
    const dist = [789, 913, 1038, 1171, 1281].map(x => G(x - 45, x + 45, 732));
    const all = [...R.flat(), ...dist];
    c.set(all, .15);
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (const g of R) { for (const p of g) { c.fade(p, 1, 250); if (!await c.wait(260)) return; } if (!await c.wait(350)) return; }
      for (const d of dist) { c.fade(d, 1, 250); c.pulse(d, 1.12, 400); if (!await c.wait(350)) return; }
      if (!await c.wait(1600)) return;
      c.fade(all, .15, 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- 14. How to be a dot.com billionaire ----------
  S['248'] = async c => {
    const cell = n => { const w = c.wd(n); return [w[1] + 17, w[2] + 17]; };
    const die = c.die(...P(560, 610), 18);
    const A = c.dot(...cell(1), 6), B = c.dot(...cell(1), 6, { fill: c.B, stroke: c.I, sw: 1.4 });
    const ra = [2, 4, 5, 5, 4], rb = [3, 5, 6, 5, 6, 4, 3];
    if (!await c.wait(700)) return;
    while (c.on()) {
      let a = 1, b = 1, sold = false; if (!await c.regroup([[A, ...cell(1)], [B, ...cell(1)]])) return;
      for (let i = 0; i < rb.length; i++) {
        if (!sold && a === 21) {                                              // its turn: sells instead of moving — at the peak
          c.ring(...cell(21), 18); c.pulse(A, 1.8, 500); if (!await c.wait(600)) return; c.hide(A, 400); sold = true; if (!await c.wait(400)) return;
        } else if (!sold && i < ra.length) {
          await die.roll(ra[i]); const pa = []; for (let k = 1; k <= ra[i]; k++) pa.push(cell(a + k)); a += ra[i];
          if (!await c.walk(A, pa, 170, 6)) return;
        }
        await die.roll(rb[i]); const pb = []; const n = Math.min(32, b + rb[i]); for (let k = b + 1; k <= n; k++) pb.push(cell(k)); b = n;
        if (!await c.walk(B, pb, 170, 6)) return;
        if (b === 32) { c.ring(...cell(32), 14); c.hide(B, 900); break; }   // reached the end unsold: worthless
      }
      if (!await c.wait(1500)) return;
    }
  };

  // ---------- 15. Reshuffle ----------
  S['256'] = async c => {
    const colX = [62, 220, 378, 537, 781, 940, 1100, 1259], rowY = [207, 317, 417, 527];
    const cards = colX.map(x => rowY.map(y => c.wrap(c.items([...P(x - 36, y - 50), ...P(x + 36, y + 50)]))));
    const deck = P(340, 690);
    const turn = [P(1073, 627), P(1146, 697), P(1073, 767), P(999, 697)];
    const ring = c.dot(...turn[0], 7.5, { fill: 'none', stroke: c.I, sw: 1.6 });
    c.set(cards.flat(), .18);
    if (!await c.wait(650)) return;
    while (c.on()) {
      let tn = 0;
      for (let f = 0; f < 8; f++) {
        for (let s = 0; s < 4; s++) {
          const [x, y] = P(colX[f], rowY[s]);
          const src = turn[tn], fly = c.card(...src, 20, 28, { fill: c.B, stroke: c.I });
          await c.curve(fly, (src[0] + x) / 2, Math.min(src[1], y) - 40, x, y, 420);
          fly.remove(); c.fade(cards[f][s], 1, 160);
        }
        c.ring(...P(colX[f], 370), 30);
        tn = (tn + 1) % 4; c.move(ring, ...turn[tn], 380, 6);
        if (!await c.wait(250)) return;
      }
      if (!await c.wait(1500)) return;
      c.fade(cards.flat(), .18, 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- Russia. Штосс ----------
  S['462'] = async c => {
    const center = P(326, 426), L = P(198, 463), R = P(453, 463), stake = P(326, 559);
    const banker = P(325, 351), punter = P(325, 646);
    if (!await c.wait(700)) return;
    while (c.on()) {
      for (const [side, win] of [[[L, R, L, R, L], L], [[L, R, L, R], R]]) {
        for (let j = 0; j < side.length; j++) {
          const s = side[j], k = c.card(...center, 13, 21, { fill: c.B, stroke: c.I });
          await c.curve(k, (center[0] + s[0]) / 2, center[1] - 28, ...s, 520);
          if (!await c.wait(120)) return;
          const match = j === side.length - 1;                                   // the punter's rank turns up
          if (match) { k.firstChild.setAttribute('stroke-width', 2); c.pulse(k); }
          k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: match ? 1500 : 300, fill: 'forwards' }); setTimeout(() => k.remove(), match ? 1900 : 700);
        }
        c.ring(...win, 20); c.ring(...stake, 16); c.ring(...(win === L ? banker : punter), 14);   // the stake card's rank fell on this side
        if (!await c.wait(1500)) return;
      }
    }
  };

  const deckFill = async (c, cells) => {     // fill a 13×4 deck grid
    const boxes = cells.map(i => c.box(i.x0, i.y0, i.w, i.h, { rx: .8 }));
    boxes.forEach((b, j) => c.show(b, 160, j * 24));
    if (!await c.wait(52 * 24 + 1100)) return false;
    c.hide(boxes, 400); if (!await c.wait(500)) return false;
    boxes.forEach(b => b.remove()); return true;
  };
  S['463'] = async c => {
    const r = c.items(null, i => i.stroked); c.explode();
    const cells = c.items(null, i => i.stroked && i.w > 12 && i.w < 26 && i.h > 18).sort((a, b) => (a.cy - b.cy) || (a.cx - b.cx));
    if (!await c.wait(650)) return;
    while (c.on()) { if (!await deckFill(c, cells)) return; if (!await c.wait(500)) return; }
  };

  // ---------- Гусёк, Москва ----------
  S['472'] = async c => {
    const cell = i => P(51 + 27.5 * i, 549);
    const t = c.dot(...cell(0), 4.5);
    const plus = [5, 13], minus = [9, 17];
    if (!await c.wait(650)) return;
    while (c.on()) {
      if (!await c.regroup([[t, ...cell(0)]])) return;
      for (const stop of [5, 9, 13, 17, 20]) {
        const path = []; for (let i = (t._i || 0) + 1; i <= stop; i++) path.push(cell(i));
        if (!await c.walk(t, path, 170, 4)) return; t._i = stop;
        if (plus.includes(stop)) { c.ring(...cell(stop), 9); c.pulse(t, 1.6, 450); }
        if (minus.includes(stop)) { c.ring(...cell(stop), 9); t.animate([{ transform: `translate(${t._x}px,${t._y}px)` }, { transform: `translate(${t._x - 3}px,${t._y}px)` }, { transform: `translate(${t._x + 3}px,${t._y}px)` }, { transform: `translate(${t._x}px,${t._y}px)` }], { duration: 300 }); }
        if (!await c.wait(500)) return;
      }
      t._i = 0; if (!await c.wait(1200)) return;
    }
  };

  S['473'] = async c => {
    const kassa = P(948, 479), fin = P(1170, 663);
    const players = [P(948, 326), P(798, 476), P(1098, 476), P(948, 626)];
    if (!await c.wait(650)) return;
    while (c.on()) {
      const coins = [];
      for (let round = 0; round < 2; round++) {
        for (const p of players) {
          const k = c.dot(...p, 2.4); coins.push(k);
          c.move(k, kassa[0] + (Math.random() - .5) * 18, kassa[1] + (Math.random() - .5) * 18, 700);
          if (!await c.wait(220)) return;
        }
        if (!await c.wait(600)) return; c.ring(...kassa, 26);
      }
      if (!await c.wait(700)) return;
      coins.forEach((k, i) => setTimeout(() => c.move(k, fin[0], fin[1], 900), i * 60));
      if (!await c.wait(1500)) return;
      c.ring(...fin, 14); coins.forEach(k => c.hide(k, 300));
      if (!await c.wait(900)) return; coins.forEach(k => k.remove());
    }
  };

  // ---------- Игральные карты: deck sizes and rank ----------
  S['486'] = async c => {
    const cx = i => (123 + 33.8 * i) * K;
    const boxes = Array.from({ length: 13 }, (_, i) => c.box(cx(i) - 9, 473 * K - 11.5, 18, 23, { rx: .8 }));
    const ranges = [[0, 517], [4, 547], [5, 587]];
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (const [from, y] of ranges) {
        boxes.forEach((b, i) => c.fade(b, i >= from ? .9 : 0, 200, i >= from ? (i - from) * 35 : 0));
        c.ring((109 + 543) / 2 * K + from * 16, y * K, 12);
        if (!await c.wait(1500)) return;
      }
      c.hide(boxes, 250); if (!await c.wait(300)) return;
      for (let i = 0; i < 13; i++) { boxes[i].animate([{ opacity: 0 }, { opacity: .25 + .75 * i / 12 }], { duration: 200, fill: 'forwards' }); if (!await c.wait(110)) return; }
      if (!await c.wait(1300)) return;
      c.hide(boxes, 300); if (!await c.wait(500)) return;
    }
  };

  S['487'] = async c => {
    const marks = [[795, 395, 950, 452], [1020, 378, 1185, 452], [1195, 395, 1310, 452]].map(([a, b, x, y]) => c.wrap(c.items([...P(a, b), ...P(x, y)], i => !(i.w > 200) && !(i.w < 1 && i.h < 6))));
    c.set(marks, 0);
    const card = c.wrap(c.items([...P(1003, 529), ...P(1083, 645)])), [ccx, ccy] = P(1043, 587);
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (const m of marks) { c.pop(m, 380); if (!await c.wait(600)) return; }
      for (let k = 0; k < 2; k++) { if (!await c.spin(card, 0, 180, ccx, ccy, 1100)) return; card.removeAttribute('transform'); if (!await c.wait(500)) return; }
      c.hide(marks, 300); if (!await c.wait(500)) return;
    }
  };

  // ---------- Исторические лото ----------
  S['504'] = async c => {
    const order = [1, 3, 8, 12, 17, 26, 27, 30, 35, 44, 55, 59];
    const chips = {};
    for (const n of order) {
      const w = c.wd(n); const x = (w[1] + w[3]) / 2;
      chips[n] = c.wrap(c.items([x - 30, w[2] - 85, x + 30, w[2] - 20], i => !i.stroked && i.w > 18));
    }
    c.set(Object.values(chips), 0);
    const card = c.box(...P(24, 604), 604 * K, 220 * K, { fill: 'none', stroke: c.I, sw: 2 });
    if (!await c.wait(650)) return;
    while (c.on()) {
      for (const n of order) { c.pop(chips[n], 380); if (!await c.wait(520)) return; }
      c.flash(card, 1, 1400); if (!await c.wait(1800)) return;
      c.hide(Object.values(chips), 400); if (!await c.wait(600)) return;
    }
  };

  // ---------- Волк и овцы ----------
  S['524'] = async c => {
    const C = P(323, 493), r = 50 * K;
    const node = (ring, ang) => [C[0] + r * ring * Math.cos(ang * Math.PI / 180), C[1] + r * ring * Math.sin(ang * Math.PI / 180)];
    const pick = (x, y) => c.wrap(c.near(x, y, 10, i => Math.hypot(i.cx - x, i.cy - y) < 4 && (c.round(i) ? i.w < 16 && i.w > 6.5 : i.w < 9)));
    const wolf = pick(...C), guard = pick(...node(4, 0)), sheep = pick(...node(3, 180));
    const mv = (g, from, to, ms = 550) => c.shift(g, to[0] - from[0], to[1] - from[1], ms, 5);
    if (!await c.wait(700)) return;
    while (c.on()) {
      await mv(wolf, C, node(1, 0)); if (!await c.wait(350)) return;
      await mv(sheep, node(3, 180), node(2, 180)); if (!await c.wait(350)) return;
      await mv(wolf, C, node(2, 0)); if (!await c.wait(350)) return;
      await mv(guard, node(4, 0), node(3, 0)); c.ring(...node(3, 0), 9); if (!await c.wait(500)) return;   // the guard blocks the way
      await mv(wolf, C, node(2, -45)); if (!await c.wait(350)) return;
      await mv(sheep, node(3, 180), node(1, 180)); if (!await c.wait(900)) return;
      await Promise.all([c.shift(wolf, 0, 0, 700), c.shift(guard, 0, 0, 700), c.shift(sheep, 0, 0, 700)]);
      if (!await c.wait(600)) return;
    }
  };

  S['525'] = async c => {
    const sq = (r, k) => P(893 + (k + .5) * 45, 317 + (r + .5) * 45);
    const pick = (r, k) => { const [x, y] = sq(r, k); return c.wrap(c.near(x, y, 12, i => Math.hypot(i.cx - x, i.cy - y) < 6 && (c.round(i) ? i.w < 24 : i.w < 16))); };
    const wolf = pick(0, 5), s = [pick(7, 0), pick(7, 2), pick(7, 4), pick(7, 6)];
    const at = new Map([[wolf, [0, 5]], [s[0], [7, 0]], [s[1], [7, 2]], [s[2], [7, 4]], [s[3], [7, 6]]]);
    const home = new Map(at);
    const go = async (g, r, k) => { const [hr, hk] = home.get(g); const [x0, y0] = sq(hr, hk), [x1, y1] = sq(r, k); at.set(g, [r, k]); await c.shift(g, x1 - x0, y1 - y0, 550, 6); };
    const plan = [[s[1], 6, 3], [wolf, 1, 4], [s[2], 6, 5], [wolf, 2, 3], [s[0], 6, 1], [wolf, 3, 4], [s[3], 6, 7], [wolf, 4, 3]];
    if (!await c.wait(700)) return;
    while (c.on()) {
      for (const [g, r, k] of plan) { await go(g, r, k); if (!await c.wait(380)) return; }
      if (!await c.wait(1200)) return;
      await Promise.all([wolf, ...s].map(g => c.shift(g, 0, 0, 600))); if (!await c.wait(500)) return;
    }
  };

  // ---------- Осада крепости ----------
  S['542'] = async c => {
    const att = []; for (const y of [297, 377, 457]) for (let i = 0; i < 8; i++) att.push(c.wrap(c.near(...P(57 + 76.7 * i, y), 15, i2 => i2.w < 30)));
    const def = [287, 364].map(x => c.wrap(c.near(...P(x, 617), 15, i => i.w < 30)));
    c.set([...att, ...def], 0);
    if (!await c.wait(650)) return;
    while (c.on()) {
      att.forEach((g, i) => c.pop(g, 280, i * 70));
      if (!await c.wait(24 * 70 + 500)) return;
      def.forEach((g, i) => c.pop(g, 400, i * 300));
      if (!await c.wait(2200)) return;
      c.hide([...att, ...def], 400); if (!await c.wait(600)) return;
    }
  };

  S['543'] = async c => {
    const X = [781, 874, 968, 1061, 1155, 1248, 1341], Y = [183, 276, 370, 463, 557, 650, 743];
    const pts = [];
    for (let r = 0; r < 7; r++) for (let k = 0; k < 7; k++) {
      const cross = (k >= 2 && k <= 4) || (r >= 2 && r <= 4);
      if (cross) pts.push([r, k]);
    }
    const fort = ([r, k]) => r <= 2 && k >= 2 && k <= 4;
    const pos = (r, k) => P(X[k], Y[r]);
    if (!await c.wait(650)) return;
    while (c.on()) {
      const A = new Map();
      pts.filter(p => !fort(p)).forEach(([r, k], i) => { const t = c.dot(...pos(r, k), 7, { fill: c.B, stroke: c.I, sw: 1, inner: 2.4 }); t.style.opacity = 0; c.pop(t, 260, i * 60); A.set(r + ',' + k, t); });
      const D1 = c.dot(...pos(1, 3), 7.5, { fill: c.I, stroke: c.I }), D2 = c.dot(...pos(0, 4), 7.5, { fill: c.I, stroke: c.I });
      [D1, D2].forEach((d, i) => { d.style.opacity = 0; c.pop(d, 320, 1600 + i * 200); });
      if (!await c.wait(2500)) return;
      const a1 = A.get('3,3'); await c.move(a1, ...pos(2, 3), 500, 5); A.delete('3,3'); A.set('2,3', a1); if (!await c.wait(500)) return;   // attacker steps in
      await c.move(D1, ...pos(3, 3), 650, 10); c.hide(a1, 300); c.ring(...pos(2, 3), 10); if (!await c.wait(600)) return;               // defender jumps and takes
      const a2 = A.get('3,2'); await c.move(a2, ...pos(2, 2), 500, 5); if (!await c.wait(400)) return;
      const a3 = A.get('3,4'); await c.move(a3, ...pos(2, 4), 500, 5); if (!await c.wait(1400)) return;
      c.hide([...A.values(), D1, D2], 400); if (!await c.wait(500)) return;
      [...A.values(), D1, D2, a1].forEach(t => t.remove());
    }
  };

  // ---------- Дадим сырьё заводам ----------
  S['554'] = async c => {
    const cell = n => { const w = c.wd(n); return [w[1] + 17, w[2] + 16]; };
    const fx = { 7: 3, 23: 3, 41: 3, 58: 3, 75: 3, 12: 2, 30: 2, 47: 2, 66: 2, 17: 1, 36: 1, 53: 1, 70: 1, 33: -5, 55: -5, 81: -5 };
    const again = [26, 62], skip = [20, 44, 79];
    const die = c.die(...P(700, 600), 18);
    const t = c.dot(...cell(1), 6);
    const rolls = [6, 2, 3, 2, 6, 4, 1, 6, 5, 2, 6, 4, 4, 1, 3, 5, 6, 5, 2];
    const walkTo = async (from, to) => { const step = to > from ? 1 : -1, p = []; for (let n = from + step; step > 0 ? n <= to : n >= to; n += step) p.push(cell(n)); return c.walk(t, p, 160, 5); };
    if (!await c.wait(700)) return;
    while (c.on()) {
      let pos = 1; if (!await c.regroup([[t, ...cell(1)]])) return;
      for (const r of rolls) {
        await die.roll(r);
        const to = Math.min(84, pos + r); if (!await walkTo(pos, to)) return; pos = to;
        if (fx[pos]) { c.ring(...cell(pos), 14); if (!await c.wait(350)) return; const nx = Math.max(1, Math.min(84, pos + fx[pos])); if (!await walkTo(pos, nx)) return; pos = nx; }
        if (again.includes(pos)) { c.ring(...cell(pos), 14); if (!await c.wait(250)) return; continue; }   // Госторг: throw again
        if (skip.includes(pos)) { c.ring(...cell(pos), 14); c.pulse(t, .6, 600); if (!await c.wait(700)) return; }
        if (!await c.wait(300)) return;
        if (pos >= 84) break;
      }
      c.ring(...cell(84), 18); c.pulse(t, 1.8, 600);                            // reached the warehouse
      if (!await c.wait(1600)) return;
    }
  };

  // ---------- Путешествие в Швамбранию ----------
  S['582'] = async c => {
    const ctr = P(700, 460);
    const ink = i => /^rgb\((0%|13)/.test(i.fill);
    const stops = c.items([...P(140, 130), ...P(1262, 790)], i => (i.stroked && i.w > 9 && i.w < 16 && Math.abs(i.w - i.h) < 2) || (!i.stroked && ink(i) && i.e.getAttribute('d') && i.e.getAttribute('d').length < 400 && i.w > 14 && i.w < 24 && Math.abs(i.w - i.h) < 3 && i.cy > 90));   // rings and the black port squares
    const uniq = []; for (const s of stops) if (!uniq.some(u => Math.hypot(u.cx - s.cx, u.cy - s.cy) < 6)) uniq.push(s);
    const ang = s => Math.atan2(s.cy - ctr[1], s.cx - ctr[0]) * 180 / Math.PI;
    const A = P(572, 759), portA = uniq.filter(s => !s.stroked).sort((a, b) => Math.hypot(a.cx - A[0], a.cy - A[1]) - Math.hypot(b.cx - A[0], b.cy - A[1]))[0], a0 = ang(portA);
    const order = uniq.map(s => ({ s, a: ((ang(s) - a0) % 360 + 360) % 360 })).sort((x, y) => x.a - y.a);
    const ring = order.map(o => [o.s.cx, o.s.cy]), isPort = order.map(o => !o.s.stroked);   // ring[0] is the home port А
    const sp = P(120, 199), sr = 38 * K;
    const needle = c.line(sp[0], sp[1], sp[0], sp[1] - sr, { sw: 1.6 });
    const secAng = { 1: 30, 2: 90, 3: 150, 4: 210, 5: 270, 6: 330 };
    let na = 0;
    const spin = async n => { const to = na - na % 360 + 720 + secAng[n], from = na; na = to; const ok = await c.tween(1100, t => needle.setAttribute('transform', `rotate(${from + (to - from) * t} ${sp[0]} ${sp[1]})`), t => 1 - Math.pow(1 - t, 3)); return ok && c.wait(50); };
    const t = c.dot(...ring[0], 6);
    if (!await c.wait(700)) return;
    while (c.on()) {
      let i = 0; if (!await c.regroup([[t, ...ring[0]]])) return;
      for (const n of [4, 6, 3, 5, 2, 6, 4, 5, 6, 5]) {                // 46 stops: round the island and back to А
        if (!await spin(n)) return;
        const p = []; for (let k = 1; k <= n; k++) p.push(ring[(i + k) % ring.length]);
        if (!await c.walk(t, p, 200, 6)) return; i = (i + n) % ring.length;
        if (i === 0) { c.ring(...ring[0], 18); c.pulse(t, 1.8, 600); if (!await c.wait(1400)) return; break; }   // home port: the voyage is won
        if (isPort[i]) {                                                   // a port: answer a question on its letter
          const [qx, qy] = ring[i], q = c.mk('text', { x: qx, y: qy - 12, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, 'font-family': 'sans-serif', fill: c.I }, c.layer);
          q.textContent = '?'; c.pop(q, 250); c.ring(qx, qy, 16);
          if (!await c.wait(1000)) return; c.hide(q, 250); setTimeout(() => q.remove(), 300);
        } else c.ring(...ring[i], 12);
        if (!await c.wait(400)) return;
      }
      if (!await c.wait(600)) return;
    }
  };

  // ---------- Путешествие на аэроплане по СССР ----------
  S['590'] = async (c, G) => {
    const N = G.n, adj = {};
    for (const [a, b] of G.e) { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); }
    const bfs = (s, t) => { const prev = { [s]: null }, q = [s]; while (q.length) { const u = q.shift(); if (u === t) break; for (const v of adj[u] || []) if (!(v in prev)) { prev[v] = u; q.push(v); } } const p = []; let u = t; while (u != null) { p.unshift(u); u = prev[u]; } return p; };
    const die = c.die(...P(700, 560), 18);
    const plane = c.dot(...N[1], 6.5);
    const targets = [2, 7, 47, 50, 64, 83];
    const marks = targets.map(n => { const m = c.dot(...N[n], 10, { fill: 'none', stroke: c.I, sw: 1.6 }); m.style.opacity = 0; return m; });
    if (!await c.wait(700)) return;
    while (c.on()) {
      let cur = 1; c.hide(marks, 300); if (!await c.regroup([[plane, ...N[1]]])) return;
      for (let ti = 0; ti < targets.length; ti++) {
        const path = bfs(cur, targets[ti]).slice(1);
        while (path.length) {
          const r = Math.min(6, Math.max(1, path.length <= 6 ? path.length : 2 + Math.floor(Math.random() * 5)));
          await die.roll(r);
          const hop = path.splice(0, r);
          if (!await c.walk(plane, hop.map(n => N[n]), 260, 8)) return;
          cur = hop[hop.length - 1];
          if (!await c.wait(200)) return;
        }
        c.pop(marks[ti], 400); c.ring(...N[targets[ti]], 12);
        if (!await c.wait(500)) return;
      }
      if (!await c.wait(1600)) return;
    }
  };

  // ---------- Главный экспонат ----------
  S['604'] = async c => {
    const loop = (x0, x1) => {
      const xs = Array.from({ length: 8 }, (_, i) => x0 + (x1 - x0) * i / 7), ys = Array.from({ length: 9 }, (_, i) => 139 + 80 * i);
      return { xs, ys };
    };
    const M = loop(57, 595), Sg = loop(804, 1342);
    const msk = [];
    M.xs.forEach(x => msk.push(P(x, 139)));                  // top, start → аукцион
    M.ys.slice(1).forEach(y => msk.push(P(595, y)));         // right side down → вокзал
    const vokM = msk.length - 1;
    const spb = [];
    Sg.ys.slice().reverse().forEach(y => spb.push(P(804, y)));   // вокзал up to аукцион
    Sg.xs.slice(1).forEach(x => spb.push(P(x, 139)));            // → отдых
    Sg.ys.slice(1).forEach(y => spb.push(P(1342, y)));           // ↓ ярмарка
    Sg.xs.slice(0, -1).reverse().forEach(x => spb.push(P(x, 779))); // ← back to вокзал
    const die = c.die(...P(700, 300), 18);
    const t = c.dot(...msk[0], 6);
    if (!await c.wait(700)) return;
    while (c.on()) {
      let i = 0; if (!await c.regroup([[t, ...msk[0]]])) return;
      for (const r of [3, 4, 5, 4]) {
        await die.roll(r); const n = Math.min(vokM, i + r); if (!await c.walk(t, msk.slice(i + 1, n + 1), 180, 5)) return; i = n;
        c.ring(...msk[i], 12); if (!await c.wait(350)) return;
      }
      await c.move(t, ...spb[0], 1200); c.ring(...spb[0], 14); if (!await c.wait(400)) return;   // the train
      let j = 0;
      for (const r of [5, 6, 4, 6, 5, 4]) {
        await die.roll(r); const n = Math.min(spb.length - 1, j + r); if (!await c.walk(t, spb.slice(j + 1, n + 1), 170, 5)) return; j = n;
        c.ring(...spb[j], 12); if (!await c.wait(300)) return;
        if (j >= spb.length - 1) break;
      }
      if (!await c.wait(1400)) return;
    }
  };

  // =====================================================================
  //                          STREET GAMES
  // =====================================================================

  // ---------- Йо-йо: thrown down, the string runs out, it "sleeps" spinning, climbs back to the hand ----------
  S['382'] = async c => {
    const R = 21.5 * K, hy = 154 * K;
    const st = [[150, 204], [333, 404], [517, 740], [868, 740], [1051, 404], [1234, 204]].map(([x, y]) => P(x, y));
    const str = c.line(st[0][0], hy, st[0][0], st[0][1] - R, { sw: .9 });
    const yo = c.mk('g', {}, c.layer);
    c.mk('circle', { cx: 0, cy: 0, r: R, fill: c.I }, yo);
    const sp = c.mk('g', {}, yo);
    for (const a of [0, 120, 240]) { const r = a * Math.PI / 180;
      c.mk('line', { x1: Math.cos(r) * R * .42, y1: Math.sin(r) * R * .42, x2: Math.cos(r) * R * .8, y2: Math.sin(r) * R * .8, stroke: c.B, 'stroke-width': 1.3, 'stroke-linecap': 'round' }, sp); }
    c.mk('circle', { cx: 0, cy: 0, r: R * .28, fill: c.B }, yo);
    const put = (x, y) => { c.at(yo, x, y); str.setAttribute('x1', x); str.setAttribute('x2', x); str.setAttribute('y2', y - R); };
    let ang = 0, rate = 0, last = performance.now();
    c.frames(() => { const now = performance.now(); ang = (ang + rate * (now - last)) % 360; last = now; sp.setAttribute('transform', `rotate(${ang})`); });
    const seg = (a, b, ms, r, ease) => { rate = r; return c.tween(ms, t => put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), ease); };
    put(...st[0]); c.set([yo, str], 0);
    if (!await c.wait(500)) return;
    while (c.on()) {
      put(...st[0]); rate = 0; c.show([yo, str], 300); if (!await c.wait(800)) return;
      if (!await seg(st[0], st[1], 650, .35, t => t * t)) return;                       // throw
      if (!await seg(st[1], st[2], 750, .8, t => t * (2 - t))) return;                  // string runs out
      c.ring(...st[2], 20);
      if (!await seg(st[2], st[3], 2000, 1.3, t => t)) return;                          // sleeps, spinning
      c.ring(...st[3], 20);
      if (!await seg(st[3], st[4], 800, .9, t => t * t)) return;                        // tug → it climbs
      if (!await seg(st[4], st[5], 650, .4, t => 1 - (1 - t) * (1 - t))) return;
      rate = .05; if (!await c.wait(1100)) return;
      c.hide([yo, str], 350); if (!await c.wait(600)) return;
    }
  };

  // ---------- Клакеры: two balls swing on their strings and knock below and above the hand ----------
  const CLACK = 600;                                       // half a swing, ms — page 393 keeps the same beat
  S['392'] = async c => {
    const [cx, cy] = P(326, 450), Rr = 200 * K, br = 16 * K, d0 = Math.asin(14.5 / 200);
    c.explode([...P(330, 440), ...P(360, 475)]);
    const old = [
      ...c.items([...P(290, 230), ...P(362, 272)]), ...c.items([...P(290, 628), ...P(362, 672)]),
      ...c.items([...P(300, 330), ...P(352, 570)], i => i.h > 150 * K && i.w < 20 * K),
      ...c.items([...P(215, 470), ...P(435, 500)], i => i.w > 150 * K && i.w < 200 * K),
      ...c.items([...P(497, 502), ...P(531, 536)], i => i.w < 40 * K), ...c.items([...P(121, 502), ...P(155, 536)], i => i.w < 40 * K)];
    const low = c.mk('g', {}); c.svg.insertBefore(low, c.svg.firstChild.nextSibling);         // under the book's drawing: the hand ring stays on top
    const strs = [-1, 1].map(() => c.mk('line', { x1: cx, y1: cy, x2: cx, y2: cy + Rr, stroke: c.I, 'stroke-width': .55 }, low));
    const balls = [-1, 1].map(() => c.mk('circle', { r: br, fill: c.I, stroke: c.I, 'stroke-width': .8 }, low));
    const pose = th => [-1, 1].forEach((s, k) => {
      const f = d0 + th, x = cx + s * Rr * Math.sin(f), y = cy + Rr * Math.cos(f);
      balls[k].setAttribute('cx', x); balls[k].setAttribute('cy', y); balls[k].setAttribute('fill', Math.cos(th) > 0 ? c.I : c.B);
      strs[k].setAttribute('x2', x); strs[k].setAttribute('y2', y);
    });
    pose(0); c.set([...strs, ...balls], 0);
    old.forEach(i => i.e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }));
    c.show([...strs, ...balls], 400);
    if (!await c.wait(600)) return;
    const TH = Math.PI - 2 * d0; let lastHalf = -1;
    await c.frames(ms => {
      const ph = ms / (2 * CLACK), half = Math.floor(ms / CLACK);
      pose(TH * (1 - Math.cos(2 * Math.PI * ph)) / 2);
      if (half !== lastHalf) { lastHalf = half; const top = half % 2 === 1; c.ring(cx, top ? cy - Rr : cy + Rr, 14); }
    });
  };

  // ---------- Клакеры: the rhythm, knock below — knock above ----------
  S['393'] = async c => {
    const y = 464 * K, v = 43 * K / CLACK, x0 = 838 * K;
    const ev = [838, 880, 923, 966, 1009, 1052, 1095, 1138, 1180, 1223, 1266, 1309].map((x, i) => [x * K, (i % 2 ? 414 : 514) * K]);
    const head = c.mk('g', {}, c.layer);
    c.mk('line', { x1: 0, y1: -62 * K, x2: 0, y2: 62 * K, stroke: c.I, 'stroke-width': .6, 'stroke-dasharray': '1.5 1.5' }, head);
    c.mk('circle', { r: 2.6, fill: c.I }, head);
    const hit = ev.map(([x, yy]) => { const e = c.mk('circle', { cx: x, cy: yy, r: 10 * K, fill: c.I }, c.layer); e.style.opacity = 0; return e; });
    head.style.opacity = 0;
    if (!await c.wait(600)) return;
    const cycle = 14 * CLACK; let lastI = -1, lastLoop = -1;
    await c.frames(ms => {
      const loop = Math.floor(ms / cycle), t = ms % cycle, x = x0 + v * t;
      if (loop !== lastLoop) { lastLoop = loop; lastI = -1; }
      c.at(head, x, y);
      head.style.opacity = x < 1330 * K ? 1 : Math.max(0, 1 - (x - 1330 * K) / 12);
      const i = Math.floor(t / CLACK);
      if (i !== lastI && i < ev.length) { lastI = i; const e = hit[i]; e.style.opacity = 0; e.animate([{ opacity: 0 }, { opacity: .95, offset: .15 }, { opacity: 0 }], { duration: 2 * CLACK }); c.ring(...ev[i], 16); }
    });
  };

  // ---------- Паркур: the runner takes the city route, drawing the dashed line behind ----------
  S['420'] = async c => {
    const dash = c.items(null, i => i.w > 1200 * K && i.h > 250 * K && /^rgb\((13|0%)/.test(i.fill));
    const arrow = c.near(...P(1322, 736), 6, i => i.w < 10 * K);
    let pts = c.dashPts(dash[0]); if (pts[0][0] > pts[pts.length - 1][0]) pts.reverse();
    const rt = c.route(pts), clip = c.clipX(dash);
    const run = c.mk('g', {}, c.layer);
    c.mk('circle', { r: 5, fill: c.I, stroke: c.B, 'stroke-width': 1 }, run);
    run.style.opacity = 0;
    clip.set(-1e4); c.set(arrow.map(i => i.e), 0);
    if (!await c.wait(400)) return;
    while (c.on()) {
      dash.forEach(i => i.e.style.opacity = 1); clip.set(-1e4); c.at(run, ...rt.at(0)); c.show(run, 250);
      if (!await c.wait(400)) return;
      if (!await c.tween(5200, t => { const q = rt.at(t); c.at(run, ...q); clip.set(q[0]); }, t => t)) return;
      clip.set(1e4); c.show(arrow.map(i => i.e), 200); c.ring(...rt.at(1), 14);
      if (!await c.wait(1300)) return;
      c.hide([run, ...dash.map(i => i.e), ...arrow.map(i => i.e)], 450); if (!await c.wait(700)) return;
    }
  };

  // ---------- Боссабол: the attacker bounces on the trampoline and sends the ball over the net onto the rivals' trampoline ----------
  S['432'] = async c => {
    const ballIts = c.near(...P(383, 414), 4, i => i.w < 8);
    const [bx, by] = P(383, 414), ball = c.wrap(ballIts);
    const arc = c.items(null, i => Math.abs(i.w - 611 * K) < 12 && /^rgb\((13|0%)/.test(i.fill));
    const arrow = c.near(...P(996, 476), 6, i => i.w < 10 * K);
    let pts = c.dashPts(arc[0]); if (Math.hypot(pts[0][0] - bx, pts[0][1] - by) > Math.hypot(pts[pts.length - 1][0] - bx, pts[pts.length - 1][1] - by)) pts.reverse();
    pts = [[bx, by], ...pts, P(1001, 481)];
    const rt = c.route(pts), clip = c.clipX(arc);
    const rivals = [c.player(833, 264), c.player(1250, 280), c.player(1250, 647)];
    const mates = [c.player(149, 280), c.player(149, 647), c.player(566, 664)];
    const put = (x, y) => ball.setAttribute('transform', `translate(${x - bx} ${y - by})`);
    clip.set(-1e4); c.set(arrow.map(i => i.e), 0);
    if (!await c.wait(500)) return;
    while (c.on()) {
      for (let k = 0; k < 2; k++) {                                     // bounces on its own trampoline
        if (!await c.tween(300, t => put(bx, by - 26 * K * t), t => 1 - (1 - t) * (1 - t))) return;
        if (!await c.tween(300, t => put(bx, by - 26 * K * (1 - t)), t => t * t)) return;
        c.ring(...P(366, 464), 14);
      }
      c.go(mates[2], 600, 600, 900); c.go(rivals[0], 900, 330, 1300); c.go(rivals[1], 1170, 360, 1300);
      if (!await c.tween(1500, t => { const q = rt.at(t); put(...q); clip.set(q[0]); }, t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)) return;
      clip.set(1e4); c.show(arrow.map(i => i.e), 200);
      c.ring(...P(1033, 464), 22); if (!await c.wait(350)) return; c.ring(...P(1033, 464), 22);
      if (!await c.wait(1200)) return;
      c.hide([ball, ...arc.map(i => i.e), ...arrow.map(i => i.e)], 400);
      [...rivals, ...mates].forEach(p => c.go(p, p.x, p.y, 900));
      if (!await c.wait(950)) return;
      put(bx, by); clip.set(-1e4); arc.forEach(i => { i.e.getAnimations().forEach(a => a.cancel()); i.e.style.opacity = 1; });
      c.show(ball, 300); if (!await c.wait(700)) return;
    }
  };

  // ---------- «Золотая шайба»: the team carries the puck up the ice, passes and scores ----------
  S['752'] = async c => {
    const puck = { g: c.wrap(c.near(...P(603, 419), 3, i => i.w < 9)), x: 603, y: 419 };
    const A = c.player(599, 429), B = c.player(583, 596), C = c.player(449, 496), D = c.player(366, 346), E = c.player(366, 646);
    const a = c.player(817, 396), b = c.player(800, 563), m = c.player(950, 496), d = c.player(1033, 346), e = c.player(1033, 646), g = c.player(1226, 496);
    const all = [A, B, C, D, E, a, b, m, d, e, g];
    if (!await c.wait(700)) return;
    while (c.on()) {
      c.go(A, 700, 400, 900); c.go(puck, 704, 390, 900); c.go(B, 720, 605, 900); c.go(C, 560, 496, 900); c.go(D, 470, 330, 900); c.go(E, 470, 660, 900);
      c.go(a, 790, 420, 900); c.go(b, 770, 560, 900); c.go(m, 920, 500, 900);
      if (!await c.wait(950)) return;
      await c.go(puck, 716, 596, 420, 'ease-out'); if (!c.on()) return;               // pass
      c.go(B, 890, 630, 800); c.go(puck, 906, 622, 800); c.go(b, 860, 590, 800); c.go(e, 1010, 610, 800); c.go(g, 1226, 530, 800);
      if (!await c.wait(850)) return;
      await c.go(puck, 1283, 498, 380, 'ease-in'); if (!c.on()) return;               // shot — goal
      c.ring(...P(1286, 496), 18); if (!await c.wait(300)) return; c.ring(...P(1286, 496), 18);
      if (!await c.wait(1000)) return;
      c.hide(puck.g, 300); all.forEach(p => c.go(p, p.x, p.y, 1000));
      if (!await c.wait(1050)) return;
      c.go(puck, puck.x, puck.y, 10); c.show(puck.g, 300); if (!await c.wait(900)) return;
    }
  };

  // ---------- «Кожаный мяч»: a dribble, then the long ball over the defence, and a goal ----------
  S['768'] = async c => {
    const ballIts = c.near(...P(519, 446), 3, i => i.w < 8);
    const [bx, by] = P(519, 446), ball = c.wrap(ballIts);
    const arc = c.items(null, i => Math.abs(i.w - 674 * K) < 12 && /^rgb\((13|0%)/.test(i.fill));
    const arrow = c.near(...P(1205, 459), 6, i => i.w < 10 * K);
    let pts = c.dashPts(arc[0]); if (Math.hypot(pts[0][0] - bx, pts[0][1] - by) > Math.hypot(pts[pts.length - 1][0] - bx, pts[pts.length - 1][1] - by)) pts.reverse();
    const put = (x, y) => ball.setAttribute('transform', `translate(${x - bx} ${y - by})`);
    const rt = c.route([[bx, by], ...pts, P(1208, 462)]), clip = c.clipX(arc);
    const K1 = c.player(499, 446), F = c.player(599, 296), L1 = c.player(549, 646), U = c.player(316, 329), V = c.player(316, 663);
    const r1 = c.player(850, 346), r2 = c.player(900, 546), r3 = c.player(800, 696), r4 = c.player(1083, 329), r5 = c.player(1083, 663), gk = c.player(1276, 496);
    const all = [K1, F, L1, U, V, r1, r2, r3, r4, r5, gk];
    clip.set(-1e4); c.set(arrow.map(i => i.e), 0);
    if (!await c.wait(600)) return;
    while (c.on()) {
      // the long ball, drawing its dashed line
      c.go(F, 1060, 420, 1500); c.go(L1, 760, 600, 1500); c.go(r1, 980, 400, 1500); c.go(r2, 1000, 520, 1500); c.go(gk, 1260, 470, 1500);
      if (!await c.tween(1500, t => { const q = rt.at(t); put(...q); clip.set(q[0]); }, t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)) return;
      clip.set(1e4); c.show(arrow.map(i => i.e), 200);
      const [ex, ey] = P(1208, 462), [gx, gy] = P(1330, 492);
      if (!await c.tween(320, t => put(ex + (gx - ex) * t, ey + (gy - ey) * t), t => t * t)) return;   // into the net
      c.ring(...P(1337, 496), 20); if (!await c.wait(300)) return; c.ring(...P(1337, 496), 20);
      if (!await c.wait(1100)) return;
      c.hide([ball, ...arc.map(i => i.e), ...arrow.map(i => i.e)], 350); all.forEach(p => c.go(p, p.x, p.y, 1000));
      if (!await c.wait(1050)) return;
      put(bx, by); clip.set(-1e4); arc.forEach(i => { i.e.getAnimations().forEach(a => a.cancel()); i.e.style.opacity = 1; });
      c.show(ball, 300); if (!await c.wait(800)) return;
    }
  };

  // ---------- registry ----------
  window.GAME_SCHEMES = { S, Ctx, sleep };
})();
