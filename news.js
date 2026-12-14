// Football news. Headlines are collected automatically (see sync.mjs) from trusted publishers.
// We show the headline, publisher, time and a link to the original only. No article text or photos are copied.
export const CATS = [["all", "All"], ["breaking", "🔴 Breaking"], ["epl", "Premier League"], ["ucl", "Champions League"], ["laliga", "La Liga"], ["seriea", "Serie A"], ["bundesliga", "Bundesliga"], ["ligue1", "Ligue 1"], ["sa", "South African"], ["africa", "African"], ["intl", "International"], ["transfers", "Transfers"], ["injuries", "Injuries & team news"]];
const CN = Object.fromEntries(CATS);
const ICON = { epl: "🦁", ucl: "⭐", laliga: "🇪🇸", seriea: "🇮🇹", bundesliga: "🇩🇪", ligue1: "🇫🇷", sa: "🇿🇦", africa: "🌍", intl: "🏆", transfers: "🔁", injuries: "🩹" };
const safe = u => /^https?:\/\//i.test(u || "") ? u : "#";

export function initNews(c) {
  const { esc, $ } = c;
  let items = null, at = 0, cat = "all", q = "";
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" }); };
  async function ensure() {
    if (items && Date.now() - at < 6e5) return;
    items = []; at = Date.now();
    if (!c.live) return;
    try { const fb = c.fb(), s = await fb.getDoc(fb.doc(c.db(), "meta", "newsFeed")); if (s.exists()) items = (s.data().items || []).sort((a, b) => b.s - a.s); } catch (e) { }
  }
  const card = (n, big) => `<a class="news ${big ? "feat" : ""}" href="${esc(safe(n.u))}" target="_blank" rel="noopener noreferrer nofollow"><div class="nt">${ICON[n.c] || "📰"}</div><div class="nb"><span class="ntag">${esc(CN[n.c] || "News")}</span>${n.b ? '<span class="ntag red">🔴 Breaking</span>' : ""}<div class="nh">${esc(n.t)}</div>${n.m ? `<div class="ns">${esc(n.m)}</div>` : ""}<div class="nf">${esc(n.p)} · ${ago(n.s)}${n.a ? " · auto-collected headline" : ""} · Read on publisher's site ↗</div></div></a>`;
  const list = () => {
    const ql = q.trim().toLowerCase(), L = (items || []).filter(n => (cat == "all" || (cat == "breaking" ? n.b : n.c == cat)) && (!ql || (n.t + " " + n.p + " " + (n.m || "")).toLowerCase().includes(ql)));
    return (cat == "transfers" ? "<p class='small text-secondary'>Transfer stories can include rumours. Always check the original source before treating anything as confirmed.</p>" : "") + (L.slice(0, 60).map(n => card(n)).join("") || "<p class='text-secondary mt-3'>No stories here yet. New headlines arrive every few hours.</p>");
  };
  const breaking = () => { const n = (items || []).find(x => x.b); return n ? `<a class="brk" href="${esc(safe(n.u))}" target="_blank" rel="noopener noreferrer nofollow"><small>🔴 BREAKING</small><b>${esc(n.t)}</b><span>${esc(n.p)} · ${new Date(n.s).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></a>` : ""; };
  const latest = () => { const L = (items || []).filter(n => !n.b).slice(0, 4); return L.length ? `<h3 class="sec">Latest football news</h3>${L.map(n => card(n)).join("")}<button class="pill mb-2" data-t="n">All news →</button>` : ""; };
  async function view() {
    await ensure();
    if (!c.live) return "<p class='text-secondary'>News goes live once Firebase is connected.</p>";
    const feat = cat == "all" && !q ? items.filter(n => n.f).slice(0, 3) : [];
    return breaking() + `<div class="pills scroll">${CATS.map(([k, l]) => `<button class="pill ${cat == k ? "on" : ""}" data-ncat="${k}">${l}</button>`).join("")}</div><input id="nq" class="form-control mb-3" placeholder="Search teams, players, leagues…" value="${esc(q)}" aria-label="Search news">` + (feat.length ? `<h3 class="sec">Top stories</h3>${feat.map(n => card(n, true)).join("")}<h3 class="sec">Latest</h3>` : "") + `<div id="nlist">${list()}</div><p class="small text-secondary mt-3">Headlines are collected automatically from publishers and link to the original article. Pitch Prophet does not own or copy their content.</p>`;
  }
  document.addEventListener("input", e => { if (e.target.id == "nq") { q = e.target.value; const l = $("#nlist"); if (l) l.innerHTML = list(); } });
  async function handle(e) {
    const b = e.target.closest("[data-ncat]"); if (!b) return false;
    cat = b.dataset.ncat; c.render(); return true;
  }
  return { view, handle, ensure, breaking, latest };
}
