/* Shared by every page: navigation, ticker tape, data loading, formatting, the calculations the
   Today and Browse pages use, and the drag-to-rearrange helper. Everything is computed in the
   browser from data/history.csv. */
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="9" fill="#05080b" stroke="#263040"/>
  <path d="M7 34 L17 23 L24 29 L35 14" stroke="#1fe08f" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M29 13.5 H36.5 V21" stroke="#1fe08f" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M7 16 L15 22 L22 18 L31 33" stroke="#ff4560" stroke-width="2.2" fill="none" stroke-dasharray="3 3" stroke-linecap="round"/></svg>`;

const JW = (() => {
  const PAGES = [["index.html", "Today"], ["browse.html", "Browse"], ["trends.html", "Trends"]];
  const NUMERIC = ["rank", "price_usd", "market_cap_usd", "volume_24h_usd", "change_24h_pct"];

  function nav() {
    const here = location.pathname.split("/").pop() || "index.html";
    const links = PAGES.map(([href, label]) =>
      `<a class="link" href="${href}"${href === here ? ' aria-current="page"' : ""}>${label}</a>`).join("");
    document.body.insertAdjacentHTML("afterbegin",
      `<div class="tape" id="tape" role="marquee" aria-label="Prices of every tracked coin"></div>` +
      `<header class="nav"><div class="nav-inner"><a class="brand" href="index.html">${LOGO}<span>Data Tracker<small>Trading desk</small></span></a>${links}</div></header>`);
    document.body.insertAdjacentHTML("beforeend", '<footer class="foot">PAPER TRADES · NOT ADVICE · DATA REFRESHED DAILY</footer>');
  }

  function parseCSV(text) {
    const rows = []; let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = ""; rows.push(row); row = [];
      } else field += c;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    const head = rows.shift() || [];
    return rows.filter(r => r.length === head.length).map(r => {
      const o = {}; head.forEach((h, i) => o[h] = r[i]);
      NUMERIC.forEach(k => o[k] = o[k] === "" || o[k] === undefined ? null : Number(o[k]));
      return o;
    });
  }

  async function getJSON(path) { const r = await fetch(path, { cache: "no-cache" }); if (!r.ok) throw new Error(path); return r.json(); }
  async function getText(path) { const r = await fetch(path, { cache: "no-cache" }); if (!r.ok) throw new Error(path); return r.text(); }
  const loadStatus = () => getJSON("data/status.json");
  let historyPromise = null;  // the history is fetched once per page and shared with the ticker
  const loadHistory = () => (historyPromise = historyPromise || getText("data/history.csv").then(parseCSV).catch(e => { historyPromise = null; throw e; }));

  /* ---- calculations shared by the pages ---- */
  const pctChange = (oldV, newV) => (oldV && newV !== null && newV !== undefined ? (newV - oldV) / oldV * 100 : null);

  /* One entry per item: its latest row, its previous row, and the price move between them. */
  function latestItems(rows) {
    const by = {};
    rows.forEach(r => (by[r.item_id] = by[r.item_id] || []).push(r));
    const maxDate = rows.reduce((m, r) => (r.date > m ? r.date : m), "");
    return Object.values(by).map(list => {
      list.sort((a, b) => a.date.localeCompare(b.date));
      const last = list[list.length - 1], prev = list.length > 1 ? list[list.length - 2] : null;
      return { ...last, prev, pct: prev ? pctChange(prev.price_usd, last.price_usd) : null, stale: last.date !== maxDate };
    });
  }
  /* The move rule (same as the pipeline): top 10 items by size of the price move. */
  const biggestMoves = (items, n = 10) =>
    items.filter(i => i.pct !== null).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct) || a.item_id.localeCompare(b.item_id)).slice(0, n);

  /* ---- formatting ---- */
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtTime = iso => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const usd = v => v === null || v === undefined ? "—" : Math.abs(v) >= 1 ? "$" + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "$" + Number(v.toPrecision(3)).toString();
  const big = v => {
    if (v === null || v === undefined) return "—";
    const a = Math.abs(v);
    return "$" + (a >= 1e12 ? (v / 1e12).toFixed(2) + "T" : a >= 1e9 ? (v / 1e9).toFixed(2) + "B" : a >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v.toLocaleString());
  };
  const pct = v => v === null || v === undefined ? "—" : (v > 0 ? "+" : "") + v.toFixed(2) + "%";
  const cls = v => v === null || v === undefined || v === 0 ? "" : v > 0 ? "up" : "down";

  /* ---- the ticker tape: every tracked coin, scrolling ---- */
  async function ticker() {
    const el = document.getElementById("tape"); if (!el) return;
    try {
      const items = latestItems(await loadHistory()).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.item_id.localeCompare(b.item_id));
      const cell = i => { const c = i.change_24h_pct ?? i.pct; return `<a class="tk" href="browse.html?q=${encodeURIComponent(i.symbol)}"><b>${esc(i.symbol)}</b><span>${usd(i.price_usd)}</span><em class="${cls(c)}">${c === null ? "" : (c >= 0 ? "▲ " : "▼ ") + Math.abs(c).toFixed(2) + "%"}</em></a>`; };
      const html = items.map(cell).join("");
      el.innerHTML = `<div class="track" style="animation-duration:${Math.max(40, items.length * 3)}s">${html}${html}</div>`;
    } catch (e) { el.remove(); }
  }

  /* ---- drag cards to rearrange them (pointer events: mouse, touch and pen) ---- */
  function sortable(container, key, onDrop) {
    const cards = () => [...container.querySelectorAll(":scope > .widget")];
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      saved.forEach(id => { const c = cards().find(x => x.dataset.w === id); if (c) container.appendChild(c); });
    } catch (e) {}
    container.addEventListener("pointerdown", e => {
      const grip = e.target.closest(".grip"); if (!grip || e.button) return;
      const card = grip.closest(".widget"); if (!card || card.parentElement !== container) return;
      e.preventDefault();
      const start = card.getBoundingClientRect(), gx = e.clientX - start.left, gy = e.clientY - start.top;
      card.classList.add("dragging"); card.style.width = start.width + "px";
      const place = ev => {
        card.style.transform = "";
        const r = card.getBoundingClientRect();
        card.style.transform = `translate(${ev.clientX - gx - r.left}px, ${ev.clientY - gy - r.top}px)`;
      };
      place(e);
      const move = ev => {
        place(ev);
        const under = document.elementsFromPoint(ev.clientX, ev.clientY).map(el => el.closest(".widget")).find(w => w && w !== card);
        if (under && under !== card && under.parentElement === container) {
          const r = under.getBoundingClientRect(), narrow = r.width < container.clientWidth * .75;
          const after = narrow ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
          container.insertBefore(card, after ? under.nextSibling : under);
          place(ev);
        }
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
        card.classList.remove("dragging"); card.style.transform = ""; card.style.width = "";
        card.classList.add("landed"); setTimeout(() => card.classList.remove("landed"), 600);
        try { localStorage.setItem(key, JSON.stringify(cards().map(c => c.dataset.w))); } catch (e) {}
        onDrop?.(card, cards().indexOf(card) + 1);
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    });
  }

  function offlineBanner() {
    const show = () => { if (!document.querySelector(".offline")) document.body.insertAdjacentHTML("afterbegin", '<div class="offline">You are offline — showing the last data this device loaded.</div>'); };
    const hide = () => document.querySelector(".offline")?.remove();
    window.addEventListener("offline", show); window.addEventListener("online", hide);
    if (!navigator.onLine) show();
  }

  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  document.addEventListener("DOMContentLoaded", () => { nav(); offlineBanner(); ticker(); });

  return { loadStatus, loadHistory, parseCSV, latestItems, biggestMoves, pctChange, sortable, esc, fmtTime, usd, big, pct, cls,
    elfNote: msg => `<div class="note">${LOGO}<span>${msg}</span></div>` };
})();
