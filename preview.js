// Match preview page: fixture details, community picks, form, head-to-head, league positions, team stats and an automatic results summary.
// Everything is computed from results already in our database. Nothing is invented, and nothing here is a prediction or betting advice.
export function initPreview(c) {
  const { esc, $ } = c;
  let id = null;
  const ord = n => { const v = n % 100; return n + (v >= 11 && v <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] || "th")); };
  const per = (n, x) => n ? (x / n).toFixed(1) : "–";
  const stats = t => { const s = { n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0, fts: 0 }; c.mine(t).forEach(m => { const [g, a] = c.gf(m, t), r = c.rs(m, t); s.n++; r == "W" ? s.w++ : r == "D" ? s.d++ : s.l++; s.gf += g; s.ga += a; if (!a) s.cs++; if (!g) s.fts++; }); return s; };
  const split = (t, home) => { let w = 0, d = 0, l = 0; const L = c.mine(t).filter(m => (m.home == t) == home); L.forEach(m => { const r = c.rs(m, t); r == "W" ? w++ : r == "D" ? d++ : l++; }); return L.length ? `${w}W ${d}D ${l}L` : "–"; };
  const formLines = t => `<div class="fw-semibold small mt-2">${esc(t)}</div>` + (c.mine(t).slice(0, 5).map(x => { const [g, a] = c.gf(x, t), r = c.rs(x, t); return `<div class="fr"><i class="dt ${r}">${r}</i><span>${x.home == t ? "vs " + esc(x.away) : "at " + esc(x.home)}</span><span>${g}–${a}</span></div>`; }).join("") || "<div class='fr'>No results yet</div>");
  function analysis(m, formOnly) {
    const out = [];
    for (const t of [m.home, m.away]) {
      const L = c.mine(t).slice(0, 5); if (L.length < 3) continue;
      const r = L.map(x => c.rs(x, t)), w = r.filter(x => x == "W").length; let un = 0; for (const x of r) { if (x == "L") break; un++; }
      if (w >= 4) out.push(`${t} have won ${w} of their last ${L.length} matches.`);
      else if (w == 0) out.push(`${t} have not won in their last ${L.length} matches.`);
      else if (un >= 3) out.push(`${t} are unbeaten in their last ${un} matches.`);
      const cs = L.filter(x => !c.gf(x, t)[1]).length; if (cs >= 3) out.push(`${t} kept a clean sheet in ${cs} of their last ${L.length} matches.`);
      if (L.every(x => c.gf(x, t)[0] > 0)) out.push(`${t} scored in each of their last ${L.length} matches.`);
    }
    if (formOnly) return out; // static SEO pages: only claims that cannot be skewed by gaps in our history
    const h = c.h2h(m.home, m.away);
    if (h.length >= 2) { const wh = h.filter(x => c.rs(x, m.home) == "W").length, wa = h.filter(x => c.rs(x, m.away) == "W").length; out.push(`In their last ${h.length} meetings, ${m.home} won ${wh}, ${m.away} won ${wa} and ${h.length - wh - wa} ${h.length - wh - wa == 1 ? "was" : "were"} drawn.`); }
    const T = c.tbl(m.comp), ih = T.findIndex(x => x.t == m.home), ia = T.findIndex(x => x.t == m.away);
    if (ih >= 0 && ia >= 0) out.push(`${m.home} are ${ord(ih + 1)} on ${T[ih].pts} points and ${m.away} are ${ord(ia + 1)} on ${T[ia].pts} points, based on results in our database.`);
    return out;
  }
  function view() {
    const m = c.M().find(x => x.id == id), back = '<button class="pill mb-3" data-t="m">← All matches</button>';
    if (!m) return back + "<p class='text-secondary'>This match could not be found. It may have been removed.</p>";
    const p = c.P()[m.id], open = m.status != "FT" && m.date > Date.now(), cw = m.crowd, sh = stats(m.home), sa = stats(m.away), T = c.tbl(m.comp), ih = T.findIndex(x => x.t == m.home), ia = T.findIndex(x => x.t == m.away);
    const url = location.origin + location.pathname + "#match-" + m.id, share = "https://wa.me/?text=" + encodeURIComponent(`${m.home} v ${m.away} on Pitch Prophet. Predict the score: ${url}`);
    const bar = (l, x) => { const pc = Math.round(100 * x / cw.n); return `<div class="small d-flex justify-content-between"><span>${l}</span><b>${pc}%</b></div><div class="bar"><span style="width:${pc}%"></span></div>`; };
    const crowd = cw && cw.n >= 5 ? `${bar(esc(m.home) + " win", cw.h)}${bar("Draw", cw.d)}${bar(esc(m.away) + " win", cw.a)}<div class="small text-secondary mt-2">${cw.n} players predicted · most predicted score ${esc(cw.top)} · average ${cw.avgH}–${cw.avgA}</div>` : "<p class='small text-secondary'>Not enough predictions yet to show the community's view (at least 5 needed).</p>";
    const row = (l, a, b) => `<tr><td>${a}</td><td class="text-secondary">${l}</td><td>${b}</td></tr>`, an = analysis(m), h = c.h2h(m.home, m.away);
    const pos = (t, i) => i >= 0 ? `${ord(i + 1)} · ${T[i].pts} pts (${T[i].p} played)` : "Not in our table yet";
    return back + `<div class="pvh"><div class="small text-secondary">${esc(m.comp)} · ${c.fmt(m.date)}${c.isDaily(m) && m.status != "FT" ? ' · <span class="dp">⚡ Daily Prophet 2× points</span>' : ""}</div><h1 class="pvt">${esc(m.home)} <span>v</span> ${esc(m.away)}</h1>${m.status == "FT" ? `<div class="fs-3 fw-semibold">${m.hg} – ${m.ag}</div>` : ""}</div>` +
      (c.follow ? `<div class="d-flex gap-2 flex-wrap mt-2">${[m.home, m.away].map(t => `<button class="pill" data-ftoggle="${esc(t)}">${c.follow.is(t) ? "★ Following" : "☆ Follow"} ${esc(t)}</button>`).join("")}</div>` : "") + `<h3 class="sec">Your prediction</h3>` + (open ? `<div class="pick d-flex justify-content-center align-items-center gap-2 my-2"><input id="pvh" type="number" min="0" max="20" class="form-control" value="${p ? p.h : ""}" aria-label="${esc(m.home)} goals"><span>–</span><input id="pva" type="number" min="0" max="20" class="form-control" value="${p ? p.a : ""}" aria-label="${esc(m.away)} goals"></div><button class="btn btn-accent w-100" data-pvsave="${m.id}">${p ? "Update prediction" : "Save prediction"}</button><div class="small text-danger mt-1" id="pvmsg"></div>` : `<p class="small text-secondary">Predictions are closed for this match.${p ? ` Your pick was ${p.h}–${p.a}.` : ""}</p>`) +
      `<a class="btn btn-outline-light w-100 mt-2" href="${share}" target="_blank" rel="noopener">Share this match on WhatsApp</a>` +
      `<h3 class="sec">What the community predicts</h3>${crowd}` +
      `<h3 class="sec">League positions</h3><div class="fr"><span>${esc(m.home)}</span><span></span><span>${pos(m.home, ih)}</span></div><div class="fr"><span>${esc(m.away)}</span><span></span><span>${pos(m.away, ia)}</span></div><p class="small text-secondary">Based on results in our database, which may not cover the whole season.</p>` +
      `<h3 class="sec">Recent form</h3>${formLines(m.home)}${formLines(m.away)}` +
      `<h3 class="sec">Head to head</h3>` + (h.length ? h.slice(0, 5).map(x => `<div class="fr"><span>${new Date(x.date).toLocaleDateString([], { day: "numeric", month: "short", year: "2-digit" })}</span><span>${esc(x.home)} v ${esc(x.away)}</span><span>${x.hg}–${x.ag}</span></div>`).join("") : "<div class='fr'>No previous meetings in our database</div>") +
      `<h3 class="sec">Team statistics</h3><table class="table table-sm text-center align-middle"><thead><tr><th>${esc(m.home)}</th><th></th><th>${esc(m.away)}</th></tr></thead><tbody>${row("Matches played", sh.n, sa.n)}${row("Won · drawn · lost", `${sh.w} · ${sh.d} · ${sh.l}`, `${sa.w} · ${sa.d} · ${sa.l}`)}${row("Goals scored per match", per(sh.n, sh.gf), per(sa.n, sa.gf))}${row("Goals conceded per match", per(sh.n, sh.ga), per(sa.n, sa.ga))}${row("Clean sheets", sh.cs, sa.cs)}${row("Matches without scoring", sh.fts, sa.fts)}${row("Home record · Away record", split(m.home, true), split(m.away, false))}</tbody></table><p class="small text-secondary">Based on ${sh.n} and ${sa.n} matches in our database.</p>` +
      `<h3 class="sec">Match analysis</h3>${an.length ? "<ul class='pvl'>" + an.map(x => `<li>${esc(x)}</li>`).join("") + "</ul>" : "<p class='small text-secondary'>Not enough recent results yet for an analysis.</p>"}<p class="small text-secondary">Automatic summary of results in our database. It is not a prediction or betting advice.</p>`;
  }
  async function handle(e) {
    const b = e.target.closest("[data-pvsave]"); if (!b) return false;
    const m = c.M().find(x => x.id == b.dataset.pvsave), h = parseInt($("#pvh").value, 10), a = parseInt($("#pva").value, 10), msg = $("#pvmsg");
    if (!m) return true;
    if (!(h >= 0 && h <= 20 && a >= 0 && a <= 20)) { msg.textContent = "Enter both scores (0 to 20)."; return true; }
    if (!c.user()) { c.signup(); return true; }
    try { await c.save(m, h, a); c.render(); } catch (x) { msg.textContent = "Could not save. Predictions may have locked."; }
    return true;
  }
  return { view, handle, set: v => { id = v; }, id: () => id, analysis };
}
