// Football news. Headlines are collected automatically by the sync (a free news index plus the Currents API, filtered to trusted publishers).
// We show the headline, publisher, time and a link to the original only. No article text or photos are copied.
export const CATS = ["Premier League", "Champions League", "La Liga", "Serie A", "Bundesliga", "Ligue 1", "South African Football", "African Football", "International Football", "Transfer News", "Injuries & Team News"];
const ICON = { "Premier League": "🦁", "Champions League": "⭐", "La Liga": "🇪🇸", "Serie A": "🇮🇹", "Bundesliga": "🇩🇪", "Ligue 1": "🇫🇷", "South African Football": "🇿🇦", "African Football": "🌍", "International Football": "🏆", "Transfer News": "🔁", "Injuries & Team News": "🩹" };
const safe = u => /^https?:\/\//i.test(u || "") ? u : "#";

export function initNews(c) {
  const { esc, $ } = c, F = c.follow;
  let items = null, at = 0, cat = "All", q = "";
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" }); };
  async function ensure() {
    if (items && Date.now() - at < 6e5) return;
    items = []; at = Date.now();
    if (!c.live) return;
    try { const fb = c.fb(), s = await fb.getDoc(fb.doc(c.db(), "meta", "newsFeed")); if (s.exists()) items = (s.data().items || []).sort((a, b) => b.p - a.p); } catch (e) { }
  }
  const card = (n, big) => { const sv = F && F.isSaved(n.id);
    return `<div class="news ${big ? "feat" : ""}"><a class="nl" href="${esc(safe(n.u))}" target="_blank" rel="noopener noreferrer nofollow"><div class="nt">${ICON[n.c] || "📰"}</div><div class="nb"><span class="ntag">${esc(n.c || "Football")}</span>${n.b ? '<span class="ntag red">🔴 Breaking</span>' : ""}<div class="nh">${esc(n.t)}</div>${n.n ? `<div class="ns">${esc(n.n)}</div>` : ""}<div class="nf">${esc(n.d)} · ${ago(n.p)} · Read on the publisher's site ↗</div></div></a>${F ? `<button class="sv ${sv ? "on" : ""}" data-save="${esc(n.id)}" aria-pressed="${!!sv}">${sv ? "✓ Saved" : "+ Save"}</button>` : ""}</div>`; };
  const list = () => {
    if (cat == "Saved" && F) { const S = F.savedItems(); return S.length ? S.map(n => card(n)).join("") : "<p class='text-secondary mt-3'>Nothing saved yet. Tap + Save on a story to read it later.</p>"; }
    const ql = q.trim().toLowerCase(), mt = cat == "My teams" && F, L = (items || []).filter(n => (cat == "All" || mt || (cat == "Breaking" ? n.b : (n.cs || [n.c]).includes(cat))) && (!mt || F.matchesAny(n)) && (!ql || (n.t + " " + n.d + " " + (n.n || "")).toLowerCase().includes(ql)));
    return (mt ? F.panel() : "") + (cat == "Transfer News" ? "<p class='small text-secondary'>Transfer stories can include rumours. Always check the original source before treating anything as confirmed.</p>" : "") + (mt && !F.teams().length ? "" : (L.slice(0, 60).map(n => card(n)).join("") || (mt ? "<p class='text-secondary mt-3'>No stories about your teams yet. New headlines arrive every few hours. Headlines are matched by team name.</p>" : "<p class='text-secondary mt-3'>No stories here yet. New headlines arrive every few hours.</p>")));
  };
  const breaking = () => { const n = (items || []).find(x => x.b); return n ? `<a class="brk" href="${esc(safe(n.u))}" target="_blank" rel="noopener noreferrer nofollow"><small>🔴 BREAKING</small><b>${esc(n.t)}</b><span>${esc(n.d)} · ${new Date(n.p).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></a>` : ""; };
  const latest = () => { const L = (items || []).filter(n => !n.b).slice(0, 4); return L.length ? `<h3 class="sec">Latest football news</h3>${L.map(n => card(n)).join("")}<button class="pill mb-2" data-t="n">All news →</button>` : ""; };
  const home = () => { const L = items || [], big = L.find(n => n.f && !n.b) || L.find(n => !n.b); if (!big) return ""; return `<h3 class="sec">Featured news</h3>${card(big, true)}${L.filter(n => !n.b && n !== big).slice(0, 3).map(n => card(n)).join("")}<button class="pill mb-2" data-t="n">All news →</button>`; };
  const count24 = () => (items || []).filter(n => Date.now() - n.p < 864e5).length;
  const byCat = (k, n) => (items || []).filter(x => (x.cs || [x.c]).includes(k)).slice(0, n);
  const find = id => (items || []).find(x => x.id == id) || (F ? F.savedItems().find(x => x.id == id) : null);
  const label = k => k == "Breaking" ? "🔴 Breaking" : k == "My teams" ? "⭐ My teams" : k == "Saved" ? `🔖 Saved${F && F.savedItems().length ? " (" + F.savedItems().length + ")" : ""}` : k;
  async function view() {
    await ensure();
    if (!c.live) return "<p class='text-secondary'>News goes live once Firebase is connected.</p>";
    const feat = cat == "All" && !q ? items.filter(n => n.f).slice(0, 3) : [];
    return breaking() + `<div class="pills scroll">${["All", ...(F ? ["My teams", "Saved"] : []), "Breaking", ...CATS].map(k => `<button class="pill ${cat == k ? "on" : ""}" data-ncat="${esc(k)}">${esc(label(k))}</button>`).join("")}</div><input id="nq" class="form-control mb-3" placeholder="Search teams, players, leagues…" value="${esc(q)}" aria-label="Search news">` + (feat.length ? `<h3 class="sec">Top stories</h3>${feat.map(n => card(n, true)).join("")}<h3 class="sec">Latest</h3>` : "") + `<div id="nlist">${list()}</div><p class="small text-secondary mt-3">Headlines are collected automatically from publishers via the Currents API (currentsapi.services) and other public news indexes, and link to the original article. Pitch Prophet does not own or copy their content.</p>`;
  }
  document.addEventListener("input", e => { if (e.target.id == "nq") { q = e.target.value; const l = $("#nlist"); if (l) l.innerHTML = list(); } });
  async function handle(e) {
    const b = e.target.closest("[data-ncat]"); if (!b) return false;
    cat = b.dataset.ncat; if (c.go && c.tab && c.tab() != "n") c.go("n"); else c.render(); return true;
  }
  return { view, handle, ensure, breaking, latest, byCat, home, count24, find, all: () => items || [] };
}
