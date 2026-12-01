/* Trading-desk effects: a drifting chart in the background, flashes, toasts, particles and
   market alerts. All decoration; the pages work without it (and it is calmer when the visitor
   prefers reduced motion). */
const Theme = (() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rand = (a, b) => a + Math.random() * (b - a);
  let bg, bctx, fx, fctx, W = 0, H = 0, lines = [], parts = [], running = false, toasts;

  /* ---------- background: faint random-walk price lines and a grid ---------- */
  function seedLines() {
    lines = [0, 1, 2].map(k => {
      const pts = []; let y = H * (.35 + k * .2);
      for (let i = 0; i < Math.ceil(W / 8) + 4; i++) { y += rand(-9, 9); y = Math.max(H * .12, Math.min(H * .9, y)); pts.push(y); }
      return { pts, color: k === 1 ? "255,69,96" : "31,224,143", speed: .25 + k * .12, off: 0 };
    });
  }
  function drawBg() {
    bctx.clearRect(0, 0, W, H);
    bctx.strokeStyle = "rgba(120,150,190,.06)"; bctx.lineWidth = 1;
    for (let x = 0; x < W; x += 80) { bctx.beginPath(); bctx.moveTo(x, 0); bctx.lineTo(x, H); bctx.stroke(); }
    for (let y = 0; y < H; y += 80) { bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(W, y); bctx.stroke(); }
    lines.forEach(l => {
      bctx.beginPath();
      l.pts.forEach((y, i) => { const x = i * 8 - l.off; i ? bctx.lineTo(x, y) : bctx.moveTo(x, y); });
      bctx.strokeStyle = `rgba(${l.color},.16)`; bctx.lineWidth = 2; bctx.stroke();
      if (!reduce) { l.off += l.speed; if (l.off >= 8) { l.off -= 8; l.pts.shift(); let y = l.pts[l.pts.length - 1] + rand(-9, 9); l.pts.push(Math.max(H * .12, Math.min(H * .9, y))); } }
    });
  }

  /* ---------- particles: arrows and dollar signs ---------- */
  function burst(x, y, kind = "green", n = 36) {
    if (reduce || !fctx) return;
    const glyphs = kind === "red" ? ["▼", "$", "✕"] : ["▲", "$", "＋"], color = kind === "red" ? "#ff4560" : "#1fe08f";
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(1.5, 7);
      parts.push({ ch: glyphs[i % glyphs.length], x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, size: rand(11, 22), life: rand(50, 100), rot: rand(0, 6), vr: rand(-.15, .15), color });
    }
    start();
  }
  function frame() {
    if (bctx) drawBg();
    fctx.clearRect(0, 0, W, H);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.vy += .16; p.x += p.vx; p.y += p.vy; p.vx *= .99; p.rot += p.vr; p.life--;
      if (p.life <= 0 || p.y > H + 30) { parts.splice(i, 1); continue; }
      fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rot); fctx.globalAlpha = Math.min(1, p.life / 30);
      fctx.fillStyle = p.color; fctx.font = `700 ${p.size}px monospace`; fctx.textAlign = "center"; fctx.fillText(p.ch, 0, 0); fctx.restore();
    }
    running = !document.hidden && !reduce;
    if (running) requestAnimationFrame(frame);
  }
  function start() { if (!running && !document.hidden) { running = true; requestAnimationFrame(frame); } }

  /* ---------- flashes, toasts, shakes, market alerts ---------- */
  function flash(kind = "green") {
    const f = document.createElement("div"); f.className = `flash ${kind}`; document.body.appendChild(f); setTimeout(() => f.remove(), 900);
    const tape = document.getElementById("tape");
    if (tape) { tape.classList.remove("blip", "red"); void tape.offsetWidth; tape.classList.add("blip"); if (kind === "red") tape.classList.add("red"); }
  }
  function toast(title, msg, kind = "") {
    toasts = toasts || document.body.appendChild(Object.assign(document.createElement("div"), { className: "toasts", ariaLive: "polite" }));
    const t = document.createElement("div"); t.className = `toast ${kind}`; t.innerHTML = `<b>${title}</b>${msg}`;
    toasts.appendChild(t);
    while (toasts.children.length > 4) toasts.firstChild.remove();
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 450); }, 5200);
  }
  function shake(el) { if (reduce || !el) return; el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); setTimeout(() => el.classList.remove("shake"), 600); }

  /* A "stock happens": a market alert using a real coin and its real latest move. */
  async function marketEvent(x = W / 2, y = H / 3) {
    try {
      const items = JW.latestItems(await JW.loadHistory());
      const pool = JW.biggestMoves(items, 8); if (!pool.length) return flash("green");
      const m = pool[Math.floor(Math.random() * pool.length)], kind = m.pct >= 0 ? "green" : "red";
      flash(kind); burst(x, y, kind, 44);
      toast(`Market alert · ${JW.esc(m.symbol)}`, `${JW.esc(m.item)} ${JW.usd(m.prev.price_usd)} → ${JW.usd(m.price_usd)} (${JW.pct(m.pct)} since its last run)`, kind);
    } catch (e) { flash("green"); }
  }

  function resize() { W = innerWidth; H = innerHeight; [bg, fx].forEach(c => { c.width = W; c.height = H; }); seedLines(); drawBg(); }

  function init() {
    bg = Object.assign(document.createElement("canvas"), { id: "bg" }); fx = Object.assign(document.createElement("canvas"), { id: "fx" });
    [bg, fx].forEach(c => c.setAttribute("aria-hidden", "true"));
    document.body.prepend(bg); document.body.appendChild(fx);
    bctx = bg.getContext("2d"); fctx = fx.getContext("2d");
    resize(); addEventListener("resize", resize);
    document.addEventListener("visibilitychange", start);
    start();
  }
  document.addEventListener("DOMContentLoaded", init);

  return { burst, flash, toast, shake, marketEvent, reduce };
})();
