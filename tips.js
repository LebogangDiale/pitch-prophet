// Prophet Tips: structured betting suggestions shared for entertainment.
// Pitch Prophet never takes bets, deposits or payments, and there is no free-text posting anywhere.
export const MK = { "1X2": "Match Winner", DC: "Double Chance", OU25: "Over/Under 2.5 goals", BTTS: "Both Teams To Score" };
export const PK = { "1X2": ["H", "D", "A"], DC: ["1X", "12", "X2"], OU25: ["O", "U"], BTTS: ["Y", "N"] };
export const lab = t => ({
  "1X2": { H: t.home, D: "Draw", A: t.away },
  DC: { "1X": t.home + " or draw", "12": t.home + " or " + t.away, X2: "Draw or " + t.away },
  OU25: { O: "Over 2.5 goals", U: "Under 2.5 goals" },
  BTTS: { Y: "Both teams to score", N: "Not both teams to score" }
})[t.market][t.pick];
const RG = `<div class="rg"><b>18+ only. Gamble responsibly.</b> Betting can be addictive. Never bet more than you can afford to lose. Free help: SA Responsible Gambling Foundation, 0800 006 008. We never take bets or hold money. Odds are suggestions from tipsters and may differ from any bookmaker.</div>`;

export function initTips(c) {
  const { esc, fmt, $ } = c;
  let sub = "t", liked = {}, sus = false, cache = [], rpt = null;
  const ok18 = () => { try { return localStorage.getItem("pp_tips18") == "1"; } catch (e) { return false; } };
  const res = t => t.status == "pending" ? '<span class="rs">⏳ Awaiting approval</span>' : t.status == "rejected" ? '<span class="rs">Not approved</span>'
    : t.status == "flagged" || t.status == "removed" ? '<span class="rs">Removed</span>' : t.result == "won" ? '<span class="rs won">Won</span>'
    : t.result == "lost" ? '<span class="rs lost">Lost</span>' : t.result == "void" ? '<span class="rs">Void</span>' : '<span class="rs">Pending</span>';
  const card = (t, mine) => `<div class="tip ${t.official ? "off" : ""}"><div class="d-flex justify-content-between align-items-center"><span class="tag ${t.official ? "gold" : ""}">${t.official ? "👑 OFFICIAL" : "COMMUNITY · " + esc(t.byName)}</span>${res(t)}</div><div class="small text-secondary mt-2">${esc(t.comp)} · ${fmt(t.ko)}</div><div class="fw-semibold">${esc(t.home)} v ${esc(t.away)}</div><div class="mt-1">${MK[t.market]}: <b>${esc(lab(t))}</b> <span class="odds">@ ${Number(t.odds).toFixed(2)}</span></div>${mine ? "" : `<div class="d-flex gap-2 mt-2"><button class="pill ${liked[t.id] ? "on" : ""}" data-like="${t.id}">👍 ${t.likes || 0}</button><button class="pill" data-rep="${t.id}">⚑ Report</button></div>`}</div>`;

  async function load() {
    const fb = c.fb(), db = c.db(), u = c.user();
    cache = (await fb.getDocs(fb.query(fb.collection(db, "tips"), fb.where("status", "==", "approved"), fb.limit(150)))).docs.map(d => ({ id: d.id, ...d.data() }));
    liked = {}; sus = false;
    if (u) try {
      (await fb.getDocs(fb.query(fb.collection(db, "tipLikes"), fb.where("uid", "==", u.uid)))).docs.forEach(d => liked[d.data().tid] = 1);
      sus = (await fb.getDoc(fb.doc(db, "suspended", u.uid))).exists();
    } catch (e) { }
  }
  async function view() {
    if (!c.live) return RG + "<p class='text-secondary'>Prophet Tips goes live once Firebase is connected.</p>";
    if (!c.user()) return RG + "<p class='text-secondary'>Log in to see Prophet Tips. You must be 18 or older.</p>";
    if (!ok18()) return `<div class="gate"><h3>Prophet Tips</h3><p>Betting suggestions from the Pitch Prophet team and the community, shared for entertainment only. We do not take bets, hold money or link to bookmakers. You must be 18 or older to view this section.</p><button class="btn btn-accent w-100" data-g18>I am 18+ and understand</button></div>` + RG;
    const fb = c.fb(), db = c.db(), u = c.user(), now = Date.now();
    const pills = `<div class="pills">${[["t", "Tips"], ["l", "Leaderboard"], ["m", "My tips"]].map(([k, l]) => `<button class="pill ${sub == k ? "on" : ""}" data-sub="${k}">${l}</button>`).join("")}</div>`;
    if (!u && sub != "t") return RG + pills + "<p class='text-secondary'>Log in to see this.</p>";
    try {
      let body = "";
      if (sub == "l") {
        const s = await fb.getDocs(fb.query(fb.collection(db, "tipsters"), fb.orderBy("pts", "desc"), fb.limit(20)));
        body = `<p class="small text-secondary">Prophet Tips points are separate from match prediction points. 10 points for every verified win. Void tips do not count.</p>` + (s.docs.map((d, i) => { const x = d.data(), n = (x.won || 0) + (x.lost || 0); return `<div class="lbrow ${u && d.id == u.uid ? "me" : ""}"><span class="rk">${i + 1}</span><span class="av">${esc((x.username || "?")[0].toUpperCase())}</span><span class="flex-fill">${esc(x.username)}<br><small class="text-secondary">${x.won || 0}W ${x.lost || 0}L ${x.void || 0}V · ${n ? Math.round(100 * (x.won || 0) / n) + "% accuracy" : "no settled tips"}</small></span><b>${x.pts || 0}</b></div>`; }).join("") || "<p class='text-secondary'>No settled tips yet.</p>");
      } else if (sub == "m") {
        const s = await fb.getDocs(fb.query(fb.collection(db, "tips"), fb.where("by", "==", u.uid)));
        body = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at).map(t => card(t, true)).join("") || "<p class='text-secondary'>You have not shared any tips yet.</p>";
      } else {
        await load(); let off = "";
        try { const o = await fb.getDoc(fb.doc(db, "meta", "official")); if (o.exists()) { const d = o.data(); off = `<div class="strip"><span>👑 Official record</span><span><b>${d.won || 0}</b>W · <b>${d.lost || 0}</b>L · <b>${d.void || 0}</b>V</span></div>`; } } catch (e) { }
        const up = cache.filter(t => !t.result && t.ko > now).sort((a, b) => (b.official ? 1 : 0) - (a.official ? 1 : 0) || a.ko - b.ko);
        const hist = cache.filter(t => t.result || t.ko <= now).sort((a, b) => b.ko - a.ko).slice(0, 30);
        body = off + `<button class="btn btn-accent w-100 mb-3" id="tnew">+ Share a tip</button>` + (sus ? '<div class="text-danger small mb-2">Your account is suspended from Prophet Tips.</div>' : "") + `<h3 class="sec">Upcoming tips</h3>` + (up.map(t => card(t)).join("") || "<p class='text-secondary'>No tips yet. Be the first to share one!</p>") + `<h3 class="sec">Results history</h3>` + (hist.map(t => card(t)).join("") || "<p class='text-secondary small'>Settled tips appear here as Won, Lost or Void.</p>");
      }
      return RG + pills + body;
    } catch (e) { return RG + pills + "<p class='text-secondary'>Could not load. Try again.</p>"; }
  }
  const err = m => { $("#te").textContent = m; };
  function fillPicks() {
    const m = c.M().find(x => x.id == $("#tf").value), mk = $("#tmk").value; if (!m) return;
    $("#tpk").innerHTML = PK[mk].map(p => `<option value="${p}">${esc(lab({ market: mk, pick: p, home: m.home, away: m.away }))}</option>`).join("");
  }
  function openForm() {
    const u = c.user(); if (!u) return c.login();
    if (sus) return;
    const ms = c.M().filter(m => m.status != "FT" && m.date > Date.now()).sort((a, b) => a.date - b.date).slice(0, 40);
    $("#tb").innerHTML = ms.length ? `<select id="tf" class="form-select mb-2">${ms.map(m => `<option value="${m.id}">${esc(m.home)} v ${esc(m.away)} · ${fmt(m.date)}</option>`).join("")}</select><select id="tmk" class="form-select mb-2">${Object.entries(MK).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select><select id="tpk" class="form-select mb-2"></select><input id="tod" type="number" step="0.01" min="1.01" max="50" class="form-control mb-2" placeholder="Decimal odds, e.g. 2.10"><div class="small text-secondary mb-2">Up to 3 tips a day. An admin checks every tip before it appears. Odds are your own suggestion. We never take bets. 18+ only.</div><div class="text-danger small mb-2" id="te"></div><button class="btn btn-accent w-100" id="tsend">Send for approval</button>` : "No upcoming fixtures to tip on right now.";
    if (ms.length) fillPicks();
    c.modal("#tm").show();
  }
  async function send() {
    const fb = c.fb(), db = c.db(), u = c.user(), m = c.M().find(x => x.id == $("#tf").value), mk = $("#tmk").value, od = parseFloat($("#tod").value);
    if (!m || !(od >= 1.01 && od <= 50)) return err("Enter odds between 1.01 and 50.");
    const d = new Date(), qref = fb.doc(db, "quota", u.uid + "_" + d.getUTCFullYear() + "-" + (d.getUTCMonth() + 1) + "-" + d.getUTCDate());
    try {
      const q = await fb.getDoc(qref), n = q.exists() ? q.data().n : 0;
      if (n >= 3) return err("You have used your 3 tips for today.");
      const b = fb.writeBatch(db);
      b.set(qref, { n: n + 1 });
      b.set(fb.doc(db, "tips", u.uid + "_" + m.id + "_" + mk), { matchId: m.id, home: m.home, away: m.away, comp: m.comp, ko: m.date, market: mk, pick: $("#tpk").value, odds: Math.round(od * 100) / 100, by: u.uid, byName: u.name, official: false, status: "pending", result: null, counted: false, likes: 0, at: Date.now() });
      await b.commit(); c.modal("#tm").hide(); sub = "m"; c.render();
    } catch (e) { err("Could not send. You may already have a tip for this match and market, or you may be limited."); }
  }
  async function like(id) {
    const fb = c.fb(), db = c.db(), u = c.user(); if (!u) return c.login(); if (sus || liked[id]) return;
    try { const b = fb.writeBatch(db); b.set(fb.doc(db, "tipLikes", id + "_" + u.uid), { tid: id, uid: u.uid }); b.update(fb.doc(db, "tips", id), { likes: fb.increment(1) }); await b.commit(); liked[id] = 1; const t = cache.find(x => x.id == id); if (t) t.likes = (t.likes || 0) + 1; c.render(); } catch (e) { }
  }
  async function report(reason) {
    const fb = c.fb(), db = c.db(), u = c.user();
    try { await fb.setDoc(fb.doc(db, "reports", rpt + "_" + u.uid), { tid: rpt, by: u.uid, reason, at: Date.now() }); } catch (e) { }
    c.modal("#rm").hide();
  }
  document.addEventListener("change", e => { if (e.target.id == "tf" || e.target.id == "tmk") fillPicks(); });
  async function handle(e) {
    const g = e.target.closest("[data-g18]"), sb = e.target.closest("[data-sub]"), lk = e.target.closest("[data-like]"), rp = e.target.closest("[data-rep]"), rr = e.target.closest("[data-rr]");
    if (g) { try { localStorage.setItem("pp_tips18", "1"); } catch (x) { } c.render(); return true; }
    if (sb) { sub = sb.dataset.sub; c.render(); return true; }
    if (e.target.closest("#tnew")) { openForm(); return true; }
    if (e.target.closest("#tsend")) { send(); return true; }
    if (lk) { like(lk.dataset.like); return true; }
    if (rp) { if (!c.user()) { c.login(); return true; } rpt = rp.dataset.rep; c.modal("#rm").show(); return true; }
    if (rr) { report(rr.dataset.rr); return true; }
    return false;
  }
  return { view, handle };
}
