// Follow teams and save articles. Works for everyone on this device with no account.
// Logged-in players also sync to their account, so their teams and saved stories follow them across devices.
const KEY = "pp_prefs", MAX_TEAMS = 20, MAX_SAVED = 50;
const SPECIAL = { "Man City": ["Manchester City"], "Man United": ["Manchester United", "Man Utd"], Spurs: ["Tottenham"], Tottenham: ["Spurs"], Wolves: ["Wolverhampton"], Nottingham: ["Nottingham Forest"], "Brighton Hove": ["Brighton"] };
const STRIP = /\s+(City|United|Town|Hove|Albion|Rovers|FC|AFC|Hotspur)$/i, AMBIG = new Set(["sheffield", "manchester", "west", "real", "stoke"]);
const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), safe = u => /^https?:\/\//i.test(u || "") ? u : "#";
export function aliases(name) { // headlines rarely use the exact short name stored with our fixtures
  const a = new Set([name, ...(SPECIAL[name] || [])]), core = name.replace(STRIP, "").trim();
  if (core !== name && core.length >= 4 && !AMBIG.has(core.toLowerCase())) a.add(core);
  return [...a];
}
const cache = {}, teamRx = name => cache[name] ||= aliases(name).map(x => new RegExp("(^|[^\\p{L}])" + rxEsc(x) + "($|[^\\p{L}])", "iu"));
export const mentions = (name, text) => teamRx(name).some(r => r.test(text || ""));

export function initFollow(c) {
  const { esc } = c;
  let teams = [], saved = [], uid = null, editing = false, fq = "";
  const clean = n => ({ id: String(n.id || n.u).slice(0, 80), t: String(n.t || "").slice(0, 220), u: String(n.u || "").slice(0, 500), d: String(n.d || "").slice(0, 60), p: +n.p || Date.now(), c: String(n.c || "").slice(0, 40) });
  try { const o = JSON.parse(localStorage.getItem(KEY) || "{}"); teams = (Array.isArray(o.teams) ? o.teams : []).filter(x => typeof x == "string").slice(0, MAX_TEAMS); saved = (Array.isArray(o.saved) ? o.saved : []).filter(x => x && typeof x.u == "string").map(clean).slice(0, MAX_SAVED); } catch (e) { }
  const write = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ teams, saved })); } catch (e) { }
    if (uid && c.live) { const fb = c.fb(); fb.setDoc(fb.doc(c.db(), "prefs", uid), { teams, saved, at: Date.now() }).catch(() => { }); }
  };
  async function setUser(next) { // called whenever the login state changes
    const prev = uid; uid = next;
    if (prev && !next) { teams = []; saved = []; try { localStorage.removeItem(KEY); } catch (e) { } return; } // leaving a shared phone: forget this account's choices
    if (next && c.live) {
      try {
        const fb = c.fb(), s = await fb.getDoc(fb.doc(c.db(), "prefs", next));
        if (s.exists()) { const d = s.data(); (d.teams || []).forEach(x => { if (typeof x == "string" && !teams.includes(x) && teams.length < MAX_TEAMS) teams.push(x); }); (d.saved || []).forEach(x => { if (x && typeof x.u == "string" && !saved.some(y => y.id == x.id) && saved.length < MAX_SAVED) saved.push(clean(x)); }); }
        write();
      } catch (e) { }
    }
  }
  const names = () => [...new Set(c.M().flatMap(m => [m.home, m.away]))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const is = t => teams.includes(t);
  const toggleTeam = t => { if (is(t)) teams = teams.filter(x => x != t); else if (teams.length < MAX_TEAMS) teams.push(t); write(); };
  const isSaved = id => saved.some(x => x.id == id);
  const toggleSave = n => { const id = String(n.id || n.u).slice(0, 80); if (isSaved(id)) saved = saved.filter(x => x.id != id); else saved = [clean({ ...n, id }), ...saved].slice(0, MAX_SAVED); write(); };
  const matchesAny = n => teams.some(t => mentions(t, (n.t || "") + " " + (n.n || "")));
  const chip = (t, on) => `<button class="chip ${on ? "on" : ""}" data-ftoggle="${esc(t)}" aria-pressed="${on}">${on ? "★" : "☆"} ${esc(t)}</button>`;
  const pickHtml = () => { const q = fq.trim().toLowerCase(), L = names().filter(t => !q || t.toLowerCase().includes(q)).slice(0, 80); return L.map(t => chip(t, is(t))).join("") || "<span class='small text-secondary'>No teams found yet. Teams appear as fixtures are loaded.</span>"; };
  const panel = () => { const pick = editing || !teams.length;
    return `<div class="fpanel"><div class="d-flex justify-content-between align-items-center"><b class="small">${teams.length ? `Following ${teams.length} team${teams.length == 1 ? "" : "s"}` : "Pick your teams"}</b>${teams.length ? `<button class="pill" data-fedit="1">${editing ? "Done" : "Edit teams"}</button>` : ""}</div>${teams.length ? `<div class="fchips">${teams.map(t => chip(t, true)).join("")}</div>` : ""}${pick ? `<input id="fq" class="form-control form-control-sm my-2" placeholder="Search teams…" value="${esc(fq)}" aria-label="Search teams"><div id="fpick" class="fchips">${pickHtml()}</div>` : ""}<p class="small text-secondary mb-0 mt-2">Saved on this device${uid ? " and in your account" : ". Log in to keep them on every device"}. You never need an account to browse.</p></div>`; };
  function home() {
    if (!teams.length) return `<div class="hcta mb-2"><b>⭐ Follow your teams</b><p>See their fixtures, results and news first. No account needed.</p><button class="btn btn-accent btn-sm" data-ncat="My teams">Choose your teams</button></div>`;
    const M = c.M(), now = Date.now(), items = c.news().all();
    return `<h3 class="sec">Your teams</h3>` + teams.slice(0, 3).map(t => {
      const mine = M.filter(m => m.home == t || m.away == t), next = mine.filter(m => m.status != "FT" && m.date > now).sort((a, b) => a.date - b.date)[0], last = mine.filter(m => m.status == "FT").sort((a, b) => b.date - a.date)[0], heads = items.filter(n => mentions(t, n.t)).slice(0, 2);
      return `<div class="myteam"><div class="d-flex justify-content-between align-items-center"><b>${esc(t)}</b><button class="pill" data-ftoggle="${esc(t)}">★ Following</button></div>${next ? `<button class="pill mt-2" data-pv="${esc(next.id)}">Next: ${esc(next.home)} v ${esc(next.away)} · ${c.fmt(next.date)}</button>` : ""}${last ? `<div class="small text-secondary mt-2">Last result: ${esc(last.home)} ${last.hg}–${last.ag} ${esc(last.away)}</div>` : ""}${heads.map(n => `<a class="thl" href="${esc(safe(n.u))}" target="_blank" rel="noopener noreferrer nofollow">${esc(n.t)}<span>${esc(n.d)} ↗</span></a>`).join("")}</div>`;
    }).join("") + `<button class="pill mb-2" data-ncat="My teams">All news for my teams →</button>`;
  }
  document.addEventListener("input", e => { if (e.target.id == "fq") { fq = e.target.value; const el = document.getElementById("fpick"); if (el) el.innerHTML = pickHtml(); } });
  async function handle(e) {
    const t = e.target.closest("[data-ftoggle]");
    if (t) { toggleTeam(t.dataset.ftoggle); c.render(); return true; }
    if (e.target.closest("[data-fedit]")) { editing = !editing; c.render(); return true; }
    const s = e.target.closest("[data-save]");
    if (s) { const it = c.news().find(s.dataset.save); if (it) toggleSave(it); c.render(); return true; }
    return false;
  }
  return { is, teams: () => teams.slice(), toggleTeam, isSaved, toggleSave, savedItems: () => saved.slice(), matchesAny, panel, home, handle, setUser };
}
