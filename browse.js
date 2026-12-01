(async () => {
  const { esc, usd, big, pct, cls } = JW;
  const $ = id => document.getElementById(id);
  const KEY = "datatracker.shortlist", BOOK = "datatracker.book";
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const shortlist = new Set(load(KEY, []));
  let book = load(BOOK, {});  // item_id -> { side, entry, date }

  let rows;
  try { rows = await JW.loadHistory(); } catch (e) { $("summary").textContent = "No data yet — the first daily run has not completed."; return; }
  const items = JW.latestItems(rows), byId = Object.fromEntries(items.map(i => [i.item_id, i]));
  const state = { asc: true, only: false };
  [...new Set(items.map(i => i.source))].sort().forEach(s => $("source").insertAdjacentHTML("beforeend", `<option>${esc(s)}</option>`));
  const qs = new URLSearchParams(location.search).get("q"); if (qs) $("q").value = qs;  // ticker links land here

  const inTier = (rank, t) => rank !== null && (t === "1-10" ? rank <= 10 : t === "11-25" ? rank > 10 && rank <= 25 : rank > 25);

  function filtered() {
    const q = $("q").value.trim().toLowerCase(), src = $("source").value, tier = $("tier").value, dir = $("dir").value, key = $("sort").value;
    const out = items.filter(i =>
      (!state.only || shortlist.has(i.item_id)) && (!src || i.source === src) && (!tier || inTier(i.rank, tier)) &&
      (!dir || (i.pct !== null && (dir === "up" ? i.pct > 0 : i.pct < 0))) &&
      (!q || i.item.toLowerCase().includes(q) || i.symbol.toLowerCase().includes(q)));
    const sign = state.asc ? 1 : -1;
    out.sort((a, b) => {
      const x = a[key], y = b[key];
      if (x === null || x === undefined) return (y === null || y === undefined) ? 0 : 1;   // empty values always last
      if (y === null || y === undefined) return -1;
      return sign * (x - y) || a.item_id.localeCompare(b.item_id);
    });
    return out;
  }

  /* ---------- the book: paper trades scored against the latest price ---------- */
  function trade(id, side, x, y) {
    const i = byId[id]; if (!i || i.price_usd === null) return;
    book[id] = { side, entry: i.price_usd, date: i.date }; save(BOOK, book);
    const kind = side === "long" ? "green" : "red";
    Theme.flash(kind); Theme.burst(x ?? innerWidth / 2, y ?? 200, kind, 40);
    Theme.toast(`${side.toUpperCase()} ${esc(i.symbol)}`, `${esc(i.item)} opened at ${usd(i.price_usd)}. It is scored on every new daily run.`, kind);
    renderBook();
  }
  function renderBook() {
    const ids = Object.keys(book).filter(id => byId[id]);
    const pnl = id => { const p = book[id], now = byId[id].price_usd, r = JW.pctChange(p.entry, now); return r === null ? null : p.side === "long" ? r : -r; };
    const total = ids.length ? ids.reduce((s, id) => s + (pnl(id) ?? 0), 0) / ids.length : null;
    $("positions").innerHTML = ids.length
      ? ids.map(id => { const p = book[id], i = byId[id], r = pnl(id);
          return `<div class="pos"><span class="side ${p.side}">${p.side.toUpperCase()}</span><span>${esc(i.item)} <span class="muted">${esc(i.symbol)}</span> · ${usd(p.entry)} → ${usd(i.price_usd)}</span><strong class="${cls(r)}">${pct(r)}</strong><button class="mini" data-close="${esc(id)}" aria-label="Close position">✕</button></div>`; }).join("") +
        `<div class="pos"><span></span><span class="muted">Book average (equal weight)</span><strong class="${cls(total)}">${pct(total)}</strong><span></span></div>`
      : '<p class="muted">No positions yet. Place one and watch it move with the next daily run.</p>';
  }
  $("positions").addEventListener("click", e => { const b = e.target.closest("[data-close]"); if (!b) return; delete book[b.dataset.close]; save(BOOK, book); renderBook(); });

  /* ---------- the list ---------- */
  function render() {
    const out = filtered();
    $("summary").textContent = `${out.length} OF ${items.length} ITEMS MATCH`;
    $("shortlist-count").textContent = shortlist.size;
    $("order").textContent = state.asc ? "▲ Ascending" : "▼ Descending";
    $("results").innerHTML = out.length ? out.map(i => {
      const on = shortlist.has(i.item_id);
      return `<div class="coin"><button class="star" data-id="${esc(i.item_id)}" aria-pressed="${on}" aria-label="${on ? "Remove from" : "Add to"} shortlist">${on ? "★" : "☆"}</button>
        <button class="grip drag-coin" data-id="${esc(i.item_id)}" title="Drag onto LONG or SHORT" aria-label="Drag ${esc(i.item)} onto the book">⠿</button>
        <div><div class="t">${esc(i.item)} <span class="muted">${esc(i.symbol)}</span></div><div class="muted">${esc(i.source)} · rank ${i.rank ?? "—"} · ${esc(i.date)}${i.stale ? " (old)" : ""}</div></div>
        <div class="vals"><div><small>Price</small>${usd(i.price_usd)}</div><div><small>Market cap</small>${big(i.market_cap_usd)}</div><div><small>24h volume</small>${big(i.volume_24h_usd)}</div>
        <div><small>24h</small><span class="${cls(i.change_24h_pct)}">${pct(i.change_24h_pct)}</span></div><div><small>Since last run</small><span class="${cls(i.pct)}">${pct(i.pct)}</span></div>
        <div class="trade"><button class="mini long" data-side="long" data-id="${esc(i.item_id)}">LONG</button><button class="mini short" data-side="short" data-id="${esc(i.item_id)}">SHORT</button></div></div></div>`;
    }).join("") : JW.elfNote("Nothing matches. Loosen a filter.");
  }

  ["q", "source", "tier", "dir", "sort"].forEach(id => $(id).addEventListener("input", render));
  $("order").onclick = () => { state.asc = !state.asc; render(); };
  $("shortlist-only").onclick = e => { state.only = !state.only; e.currentTarget.setAttribute("aria-pressed", state.only); render(); };
  $("results").addEventListener("click", e => {
    const t = e.target.closest(".mini[data-side]");
    if (t) { const r = t.getBoundingClientRect(); trade(t.dataset.id, t.dataset.side, r.left + r.width / 2, r.top); return; }
    const b = e.target.closest(".star"); if (!b) return;
    const id = b.dataset.id, adding = !shortlist.has(id); adding ? shortlist.add(id) : shortlist.delete(id);
    if (adding) { const r = b.getBoundingClientRect(); Theme.burst(r.left + r.width / 2, r.top + r.height / 2, "green", 14); }
    save(KEY, [...shortlist]); render();
  });

  /* drag a coin onto LONG / SHORT */
  $("results").addEventListener("pointerdown", e => {
    const g = e.target.closest(".drag-coin"); if (!g || e.button) return;
    e.preventDefault();
    const i = byId[g.dataset.id], ghost = Object.assign(document.createElement("div"), { className: "ghost", textContent: `${i.symbol}  ${usd(i.price_usd)}` });
    document.body.appendChild(ghost);
    const zoneAt = (x, y) => [...document.querySelectorAll(".zone")].find(z => { const r = z.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
    const mv = ev => {
      ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px";
      const z = zoneAt(ev.clientX, ev.clientY); document.querySelectorAll(".zone").forEach(el => el.classList.toggle("hot", el === z));
      if (ev.clientY < 90) scrollBy(0, -14); else if (ev.clientY > innerHeight - 70) scrollBy(0, 14);
    };
    const up = ev => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      const z = zoneAt(ev.clientX, ev.clientY); ghost.remove(); document.querySelectorAll(".zone").forEach(el => el.classList.remove("hot"));
      if (z) trade(g.dataset.id, z.id === "zone-long" ? "long" : "short", ev.clientX, ev.clientY);
    };
    mv(e); addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  });

  renderBook(); render();
})();
