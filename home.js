// Home: a front page that pulls together everything on the site.
// Sections with nothing to show are left out, and no figure is ever invented.
export function initHome(c) {
  const { esc } = c;
  let comp = null;
  const pct = (x, n) => Math.round(100 * x / n), ORDER = ["PSL", "EPL", "UCL"];
  function view() {
    const M = c.M(), n = Date.now(), user = c.user(), P = c.P(), heads = c.N.count24();
    const up = M.filter(m => m.status != "FT" && m.date > n).sort((a, b) => a.date - b.date), fin = M.filter(m => m.status == "FT").sort((a, b) => b.date - a.date);
    const week = up.filter(m => m.date < n + 7 * 864e5).length, chips = [week ? `⚽ ${week} match${week == 1 ? "" : "es"} this week` : "", heads ? `📰 ${heads} new headline${heads == 1 ? "" : "s"} today` : ""].filter(Boolean);
    const hero = `<section class="hhero"><img src="logo.jpg" alt="Pitch Prophet" width="92" height="92"><div class="flex-fill"><h1 class="hh1">Predict. Analyse. Win.</h1><p>Free football predictions, news and transfers for the PSL, Premier League and Champions League.</p>${chips.length ? `<div class="hchips">${chips.map(x => `<span>${x}</span>`).join("")}</div>` : ""}${user ? "" : `<div class="d-flex gap-2"><button class="btn btn-accent btn-sm" id="join">Sign up free</button><button class="btn btn-outline-light btn-sm" data-t="m">Browse matches</button></div>`}</div></section>`;
    const fx = m => { const p = P[m.id]; return `<div class="fx"><div class="small text-secondary">${esc(m.comp)} · ${c.fmt(m.date)}</div><div class="fxt"><b>${esc(m.home)}</b><span>v</span><b>${esc(m.away)}</b></div>${c.isDaily(m) ? '<div class="dp small">⚡ Daily Prophet · 2× points</div>' : ""}${p ? `<div class="small" style="color:var(--ac)">Your pick ${p.h}–${p.a}</div>` : ""}<button class="btn btn-accent btn-sm w-100 mt-2" data-pv="${m.id}">${p ? "Edit your pick" : "Predict the score"}</button></div>`; };
    const pop = up.filter(m => m.crowd && m.crowd.n >= 5).sort((a, b) => b.crowd.n - a.crowd.n).slice(0, 3);
    const popCard = m => { const k = m.crowd; return `<div class="pop"><div class="small text-secondary">${esc(m.comp)} · ${c.fmt(m.date)}</div><div class="fw-semibold">${esc(m.home)} v ${esc(m.away)}</div><div class="tri"><span style="width:${pct(k.h, k.n)}%"></span><span style="width:${pct(k.d, k.n)}%"></span><span style="width:${pct(k.a, k.n)}%"></span></div><div class="small text-secondary">${esc(m.home)} ${pct(k.h, k.n)}% · Draw ${pct(k.d, k.n)}% · ${esc(m.away)} ${pct(k.a, k.n)}%</div><div class="small text-secondary">${k.n} players · most predicted score ${esc(k.top)}</div><button class="pill mt-2" data-pv="${m.id}">Open match preview →</button></div>`; };
    const comps = [...new Set(fin.map(m => m.comp))].sort((a, b) => (ORDER.indexOf(a) + 1 || 9) - (ORDER.indexOf(b) + 1 || 9));
    if (!comp || !comps.includes(comp)) comp = comps[0];
    const T = comp ? c.tbl(comp).slice(0, 5) : [];
    const parts = [
      c.N.breaking(), c.dailyCard(), c.hero(),
      up.length ? `<h3 class="sec">Upcoming fixtures</h3><div class="hscroll">${up.slice(0, 8).map(fx).join("")}</div>` : "",
      c.follow ? c.follow.home() : "",
      c.N.home(),
      pop.length ? `<h3 class="sec">Popular predictions</h3>${pop.map(popCard).join("")}` : "",
      fin.length ? `<h3 class="sec">Latest results</h3>${fin.slice(0, 5).map(c.row).join("")}<button class="pill mb-2" data-t="m">All matches →</button>` : "",
      c.TR.home(),
      T.length ? `<h3 class="sec">League standings</h3><div class="pills scroll">${comps.map(k => `<button class="pill ${k == comp ? "on" : ""}" data-hs="${esc(k)}">${esc(k)}</button>`).join("")}</div><table class="table table-sm align-middle"><thead><tr><th>#</th><th>Team</th><th>P</th><th>GD</th><th>Pts</th></tr></thead><tbody>${T.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.t)}</td><td>${r.p}</td><td>${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join("")}</tbody></table><p class="small text-secondary mb-1">Based on results in our database.</p><button class="pill mb-2" data-t="t">Full tables →</button>` : ""
    ].filter(Boolean);
    const cta = user ? "" : `<div class="hcta"><b>Join the game. It's free.</b><p>Save your predictions, climb the leaderboards and earn badges.</p><button class="btn btn-accent" id="join">Create your free account</button><div class="small text-secondary mt-2">18+ only. Free to play. No prizes and we never take bets or money.</div></div>`;
    return hero + user_strip(user, c) + (parts.join("") || "<p class='text-secondary text-center mt-4'>Fixtures, news and transfers will appear here as soon as the first sync finishes.</p>") + cta;
  }
  const user_strip = (u, k) => u ? k.strip() : "";
  async function handle(e) { const b = e.target.closest("[data-hs]"); if (!b) return false; comp = b.dataset.hs; c.render(); return true; }
  return { view, handle };
}
