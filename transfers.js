// Transfer Centre. Every entry is added by the admin with a named source and link.
// Only Confirmed, Loan deal and Departure are treated as announced facts. Rumour and Linked are always labelled unverified.
export const TYPES = { confirmed: ["✅", "Confirmed", "ok"], loan: ["🔄", "Loan deal", "ok"], departure: ["👋", "Departure", "ok"], rumour: ["💬", "Rumour – unconfirmed", "warn"], linked: ["🔗", "Linked – unconfirmed", "warn"] };
const FILTERS = [["all", "All"], ["confirmed", "✅ Confirmed"], ["loan", "🔄 Loans"], ["departure", "👋 Departures"], ["rumour", "💬 Rumours"], ["linked", "🔗 Linked"]];
const safe = u => /^https?:\/\//i.test(u || "") ? u : "#";

export function initTransfers(c) {
  const { esc, $ } = c;
  let items = null, at = 0, f = "all", q = "";
  const dt = ms => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
  async function ensure() {
    if (items && Date.now() - at < 6e5) return;
    items = []; at = Date.now();
    if (!c.live) return;
    try { const fb = c.fb(), s = await fb.getDoc(fb.doc(c.db(), "meta", "transferFeed")); if (s.exists()) items = (s.data().items || []).sort((a, b) => b.d - a.d); } catch (e) { }
  }
  const card = t => { const ty = TYPES[t.ty] || TYPES.rumour; // unknown types fall back to the unverified style
    return `<div class="tcard ${ty[2]}"><div class="tt"><span class="tbadge ${ty[2]}">${ty[0]} ${ty[1]}</span><span class="tdate">${dt(t.d)}</span></div><div class="tp">${esc(t.p)}</div><div class="tm2">${esc(t.f || "?")} → ${esc(t.t || "?")}${t.fee ? " · " + esc(t.fee) : ""}</div>${t.n ? `<div class="tn">${esc(t.n)}</div>` : ""}<a class="tsrc" href="${esc(safe(t.u))}" target="_blank" rel="noopener noreferrer nofollow">Source: ${esc(t.s)} ↗</a></div>`; };
  const list = () => { const ql = q.trim().toLowerCase(), L = (items || []).filter(t => (f == "all" || t.ty == f) && (!ql || [t.p, t.f, t.t, t.s].join(" ").toLowerCase().includes(ql)));
    return L.slice(0, 60).map(card).join("") || "<p class='text-secondary mt-3'>No transfers here yet.</p>"; };
  const heads = () => { const H = c.news ? c.news.byCat("Transfer News", 6) : []; return H.length ? `<h3 class="sec">Transfer headlines (unverified)</h3><p class="small text-secondary">Automatic headlines from publishers. They can include rumours. Check the original source.</p>${H.map(n => `<a class="thl" href="${esc(safe(n.u))}" target="_blank" rel="noopener noreferrer nofollow">${esc(n.t)}<span>${esc(n.d)} · ${dt(n.p)} ↗</span></a>`).join("")}` : ""; };
  async function view() {
    await ensure();
    if (!c.live) return "<p class='text-secondary'>The Transfer Centre goes live once Firebase is connected.</p>";
    return `<div class="tdisc"><b>How to read this page.</b> Only entries marked ✅ Confirmed, 🔄 Loan deal or 👋 Departure have been announced. 💬 Rumour and 🔗 Linked entries are unverified reports and may be wrong.</div><div class="pills scroll">${FILTERS.map(([k, l]) => `<button class="pill ${f == k ? "on" : ""}" data-tf="${k}">${l}</button>`).join("")}</div><input id="tq" class="form-control mb-3" placeholder="Search player or club…" value="${esc(q)}" aria-label="Search transfers"><div id="tlist">${list()}</div>${heads()}`;
  }
  const home = () => { const L = (items || []).filter(t => ["confirmed", "loan", "departure"].includes(t.ty)).slice(0, 3); return L.length ? `<h3 class="sec">Latest confirmed transfers</h3>${L.map(card).join("")}<button class="pill mb-2" data-t="f">Transfer Centre →</button>` : ""; };
  document.addEventListener("input", e => { if (e.target.id == "tq") { q = e.target.value; const l = $("#tlist"); if (l) l.innerHTML = list(); } });
  async function handle(e) { const b = e.target.closest("[data-tf]"); if (!b) return false; f = b.dataset.tf; c.render(); return true; }
  return { view, home, ensure, handle };
}
