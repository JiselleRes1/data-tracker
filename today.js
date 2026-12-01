(async () => {
  const { esc, fmtTime, usd, pct, cls } = JW;
  let status, rows;
  try { [status, rows] = await Promise.all([JW.loadStatus(), JW.loadHistory()]); }
  catch (e) { document.getElementById("last-run").textContent = "No data yet — the first daily run has not completed."; return; }

  document.getElementById("last-run").textContent = `LAST RUN ${fmtTime(status.run_time)} · UTC DATE ${status.run_time.slice(0, 10)}`;
  const stat = (n, l, ico) => `<div class="stat"><span class="ico">${ico}</span><div class="n" data-to="${n}">0</div><div class="l">${l}</div></div>`;
  document.getElementById("stats").innerHTML =
    stat(status.days_with_success, "days with a successful run", "🗓") + stat(status.items, "items tracked", "🪙") +
    stat(status.new_today, "appeared today", "🆕") + stat(status.gone_today, "disappeared today", "🚪");
  document.querySelectorAll(".stat .n").forEach(el => {  // count up
    const to = Number(el.dataset.to); if (Theme.reduce || to < 2) { el.textContent = to.toLocaleString(); return; }
    const t0 = performance.now(); const step = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString(); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
  });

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
