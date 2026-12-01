(async () => {
  const { esc, fmtTime, usd, pct, cls } = JW;
  let status, rows;
  try { [status, rows] = await Promise.all([JW.loadStatus(), JW.loadHistory()]); }
  catch (e) { document.getElementById("last-run").textContent = "No data yet — the first daily run has not completed."; return; }

  document.getElementById("last-run").textContent = `LAST RUN ${fmtTime(status.run_time)} · UTC DATE ${status.run_time.slice(0, 10)}`;
  /* status counts (from data/status.json) as a slim strip */
  const ok = status.sources.filter(s => s.ok).length;
  document.getElementById("strip").innerHTML =
    `<span><b>${status.days_with_success}</b> days with a successful run</span><span><b>${status.items}</b> items tracked</span>` +
    `<span><b>${status.new_today}</b> appeared today</span><span><b>${status.gone_today}</b> disappeared today</span><span><b class="${ok === status.sources.length ? "up" : "down"}">${ok}/${status.sources.length}</b> sources online</span>`;

  /* headline cards: all computed in the browser from the history file */
  const all = JW.latestItems(rows), movers = all.filter(i => i.pct !== null);
  const gain = [...movers].sort((x, y) => y.pct - x.pct)[0], lose = [...movers].sort((x, y) => x.pct - y.pct)[0];
  const upCount = movers.filter(i => i.pct > 0).length, mood = movers.length ? Math.round(upCount / movers.length * 100) : null;
  const moodLabel = m => m === null ? "NO DATA YET" : m < 20 ? "EXTREME FEAR" : m < 40 ? "FEAR" : m < 60 ? "NEUTRAL" : m < 80 ? "GREED" : "EXTREME GREED";
  const both = all.filter(i => i.prev && i.market_cap_usd > 0 && i.prev.market_cap_usd > 0);
  const capNow = all.reduce((s, i) => s + (i.market_cap_usd || 0), 0);
  const capMove = both.length ? JW.pctChange(both.reduce((s, i) => s + i.prev.market_cap_usd, 0), both.reduce((s, i) => s + i.market_cap_usd, 0)) : null;
  const spot = (ico, label, i, kind) => i ? `<a class="stat spot" href="browse.html?q=${encodeURIComponent(i.symbol)}"><span class="ico">${ico}</span><div class="l">${label}</div><div class="n ${kind}">${esc(i.symbol)}</div><div class="${kind} mv">${pct(i.pct)}</div><div class="l">${esc(i.item)} · ${usd(i.price_usd)} · since last run</div></a>`
    : `<div class="stat spot"><span class="ico">${ico}</span><div class="l">${label}</div><div class="n">—</div><div class="l">after the second run</div></div>`;
  const deg = mood === null ? -90 : -90 + mood * 1.8;
  document.getElementById("headline").innerHTML =
    spot("🚀", "Top gainer", gain, "up") + spot("📉", "Top loser", lose, "down") +
    `<div class="stat mood"><div class="l">Market mood · ${upCount} of ${movers.length} coins up</div>
       <svg viewBox="0 0 120 70" aria-label="Market mood gauge"><path d="M10 62 A50 50 0 0 1 110 62" fill="none" stroke="url(#mg)" stroke-width="10" stroke-linecap="round"/>
         <defs><linearGradient id="mg"><stop offset="0" stop-color="#ff4560"/><stop offset=".5" stop-color="#ffb81f"/><stop offset="1" stop-color="#1fe08f"/></linearGradient></defs>
         <g class="needle" style="transform:rotate(${deg}deg)"><line x1="60" y1="62" x2="60" y2="22" stroke="#e7eaef" stroke-width="3" stroke-linecap="round"/></g><circle cx="60" cy="62" r="5" fill="#e7eaef"/></svg>
       <div class="n mv" style="color:${mood === null ? "var(--muted)" : mood >= 60 ? "var(--green)" : mood < 40 ? "var(--red)" : "var(--amber)"}">${moodLabel(mood)}</div></div>` +
    `<div class="stat spot"><span class="ico">🏦</span><div class="l">Tracked market cap</div><div class="n">${JW.big(capNow)}</div><div class="${JW.cls(capMove)} mv">${capMove === null ? "—" : pct(capMove)}</div><div class="l">change since last run</div></div>`;
  if (!Theme.reduce) requestAnimationFrame(() => document.querySelector(".needle")?.classList.add("swing"));

  document.getElementById("sources").innerHTML = status.sources.map(s =>
    `<tr><td>${esc(s.name)}</td><td><span class="pill ${s.ok ? "ok" : "bad"}">${s.ok ? "online" : "down"}</span></td><td class="num">${s.count.toLocaleString()}</td></tr>`).join("");

  const items = JW.latestItems(rows);
  const moves = JW.biggestMoves(items);
  document.getElementById("moves").innerHTML = moves.length
    ? moves.map(i => `<li><strong>${esc(i.item)}</strong> <span class="muted">${esc(i.symbol)}</span><div class="num" style="text-align:left">${usd(i.prev.price_usd)} → ${usd(i.price_usd)} <span class="${cls(i.pct)}"><strong>${pct(i.pct)}</strong></span></div></li>`).join("")
    : `<li class="empty">${JW.elfNote("Nothing to compare yet — moves appear after the second daily run.")}</li>`;

  document.getElementById("latest").innerHTML = [...items].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.item_id.localeCompare(b.item_id)).map(i =>
    `<tr><td>${esc(i.item)} <span class="muted">${esc(i.symbol)}</span>${i.stale ? ' <span class="pill bad">old</span>' : ""}</td><td>${esc(i.source)}</td>` +
    `<td class="num">${usd(i.price_usd)}</td><td class="num ${cls(i.pct)}">${pct(i.pct)}</td><td class="num ${cls(i.change_24h_pct)}">${pct(i.change_24h_pct)}</td></tr>`).join("");

  /* ---------- the tower: pull blocks out, don't let it fall ---------- */
  const tower = document.getElementById("tower"), info = document.getElementById("tower-info");
  const WOOD = [["#d9b77e", "#c29a5b"], ["#cfa86b", "#b78d4d"], ["#e0c08a", "#c9a263"]];
  const LIMIT = 50;  // % of the tower's market cap you can pull before it falls
  const top = items.filter(i => i.market_cap_usd > 0).sort((a, b) => b.market_cap_usd - a.market_cap_usd).slice(0, 10);
  const total = top.reduce((s, i) => s + i.market_cap_usd, 0);
  let removed, pulled, fallen;

  function build() {
    removed = 0; pulled = 0; fallen = false;
    tower.className = "tower"; tower.style.removeProperty("--amp");
    tower.innerHTML = [...top].reverse().map((i, k) => {  // smallest on top, largest at the base
      const w = WOOD[k % 3], off = ((k * 37) % 11) - 5;
      return `<button class="block" data-id="${esc(i.item_id)}" data-share="${i.market_cap_usd / total * 100}" style="--wood1:${w[0]};--wood2:${w[1]};--off:${off}px;margin-left:${off}px;margin-right:${-off}px" aria-label="Pull ${esc(i.item)} out of the tower"><span>${esc(i.symbol)}</span><span>${(i.market_cap_usd / total * 100).toFixed(1)}%</span></button>`;
    }).join("");
    meter();
  }
  function meter(msg) {
    const k = Math.min(100, removed / LIMIT * 100);
    info.innerHTML = `<div class="crash">${fallen ? "The tower fell." : "Steady… for now"}</div>
      <div class="muted">${msg || `Blocks pulled: <b>${pulled}</b> · share of the tower removed: <b>${removed.toFixed(1)}%</b> of the ${LIMIT}% it can lose`}</div>
      <div class="meter" aria-label="Collapse risk"><i style="width:${k}%"></i></div>
      <p class="muted">${fallen ? "Everyone assumed the base was safe. The top ten coins hold " + total.toLocaleString(undefined, { style: "currency", currency: "USD", notation: "compact" }) + " of market cap, and it all rested on the first few blocks." : "Hint: look at the bottom block and its share before you touch anything."}</p>
      <button id="rebuild">${fallen ? "Rebuild the tower" : "Reset"}</button>`;
    document.getElementById("rebuild").onclick = () => { build(); };
  }
  function collapse(culprit) {
    fallen = true; tower.classList.remove("wobble");
    [...tower.querySelectorAll(".block")].forEach(b => {
      b.classList.add("fall"); b.style.transform = `translate(${(Math.random() - .5) * 420}px, ${180 + Math.random() * 160}px) rotate(${(Math.random() - .5) * 140}deg)`;
    });
    Theme.flash("red"); Theme.shake(document.querySelector('[data-w="tower"]'));
    const r = tower.getBoundingClientRect(); Theme.burst(r.left + r.width / 2, r.top + r.height / 2, "red", 60);
    Theme.toast("Market crash", `${esc(culprit)} was holding it up. The tower is down.`, "red");
    meter();
  }
  function pull(block) {
    if (fallen || !block.isConnected) return;
    const share = Number(block.dataset.share), name = block.querySelector("span").textContent;
    removed += share; pulled++;
    block.classList.add("out"); block.style.transform = `translateX(${(Number(block.dataset.dir) || 1) * 360}px) rotate(${(Number(block.dataset.dir) || 1) * 18}deg)`;
    setTimeout(() => block.remove(), 600);
    if (removed >= LIMIT) { collapse(name); return; }
    tower.style.setProperty("--amp", (removed / LIMIT * 3.2).toFixed(2)); tower.classList.add("wobble");
    Theme.toast("Block pulled", `${esc(name)} out. ${share.toFixed(1)}% of the tower gone.`, "");
    meter();
  }
  build();
  tower.addEventListener("pointerdown", e => {
    const b = e.target.closest(".block"); if (!b || fallen) return;
    b.setPointerCapture?.(e.pointerId); b.classList.add("drag");
    const x0 = e.clientX; let dx = 0;
    const mv = ev => { dx = ev.clientX - x0; b.style.transform = `translateX(${dx}px)`; };
    const up = () => {
      b.removeEventListener("pointermove", mv); b.removeEventListener("pointerup", up); b.removeEventListener("pointercancel", up); b.classList.remove("drag");
      if (Math.abs(dx) > 80) { b.dataset.dir = dx > 0 ? 1 : -1; pull(b); } else b.style.transform = "";
    };
    b.addEventListener("pointermove", mv); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
  });
  tower.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("block")) { e.preventDefault(); pull(e.target); } });

  JW.sortable(document.getElementById("board"), "datatracker.order.today", (card, n) => {
    const x = card.getBoundingClientRect(); Theme.marketEvent(x.left + x.width / 2, x.top + 40);
    Theme.toast("Portfolio rebalanced", `Card moved to position ${n}.`, "");
  });
})();
