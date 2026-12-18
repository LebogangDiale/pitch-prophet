// Builds static, crawlable pages (match previews, transfers, news notes) plus the sitemap, so Google can index Pitch Prophet.
// Run after sync.mjs in the same GitHub Action. Only real data is used; pages without enough real content are not created.
import fs from "node:fs";
import { initPreview } from "./preview.js";

const SITE = "https://pitchprophet.co.za", DAY = 864e5;
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const slug = s => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
const sa = ms => new Date(ms + 72e5); // South African time (UTC+2)
const dayOf = ms => sa(ms).toISOString().slice(0, 10);
const whenOf = ms => sa(ms).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ", " + sa(ms).toISOString().slice(11, 16) + " SAST";
const short = ms => sa(ms).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const ld = o => JSON.stringify(o).replace(/</g, "\\u003c");
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "#";

function shell({ title, desc, path, body, json, noindex }) {
  return `<!doctype html>
<html lang="en-ZA" data-bs-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${path}">
${noindex ? '<meta name="robots" content="noindex">\n' : ""}<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0A1020">
<link rel="icon" href="/icon.png">
<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
<link href="/style.css" rel="stylesheet">
${json ? `<script type="application/ld+json">${ld(json)}</script>\n` : ""}</head>
<body>
<nav class="navbar border-bottom"><div class="container wrap"><a class="navbar-brand d-flex align-items-center gap-2" href="/"><img src="/icon.png" alt="" width="34" height="34" class="rounded-circle"><span>Pitch Prophet</span></a><a class="btn btn-sm btn-accent" href="/">Open the app</a></div></nav>
<main class="container wrap py-3 pb-5">
${body}
<p class="small text-secondary mt-4 text-center">Free to play. 18+. We never take bets or hold money.<br><a href="/matches/" class="link-secondary">Fixtures and previews</a> · <a href="/legal.html#privacy" class="link-secondary">Privacy</a> · <a href="/legal.html#terms" class="link-secondary">Terms</a><br>Football data provided by the Football-Data.org API</p>
</main>
</body>
</html>
`;
}

export function buildSite({ matches, news = [], transfers = [], now }) {
  const M = matches, FT = () => M.filter(m => m.status === "FT");
  const mine = t => FT().filter(m => m.home === t || m.away === t).sort((a, b) => b.date - a.date);
  const gf = (m, t) => m.home === t ? [m.hg, m.ag] : [m.ag, m.hg];
  const rs = (m, t) => { const [g, a] = gf(m, t); return g > a ? "W" : g < a ? "L" : "D"; };
  const h2h = (a, b) => FT().filter(m => [m.home, m.away].includes(a) && [m.home, m.away].includes(b)).sort((x, y) => y.date - x.date);
  const PV = initPreview({ esc, $: () => null, M: () => M, P: () => ({}), user: () => null, save: async () => { }, render: () => { }, signup: () => { }, fmt: () => "", mine, gf, rs, h2h, tbl: () => [], isDaily: () => false });
  const files = {}, urls = [{ loc: "/", pri: "1.0", freq: "daily" }, { loc: "/legal.html", pri: "0.3", freq: "yearly" }];
  const mslug = m => `${slug(m.home)}-v-${slug(m.away)}-${dayOf(m.date)}`;

  const formBlock = t => `<h3 class="h6 mt-3">${esc(t)}</h3>${mine(t).slice(0, 5).map(x => { const [g, a] = gf(x, t), r = rs(x, t); return `<div class="fr"><i class="dt ${r}">${r}</i><span>${x.home === t ? "vs " + esc(x.away) : "at " + esc(x.home)}</span><span>${g}–${a}</span></div>`; }).join("")}`;
  const bar = (l, x, n) => { const p = Math.round(100 * x / n); return `<div class="small d-flex justify-content-between"><span>${l}</span><b>${p}%</b></div><div class="bar"><span style="width:${p}%"></span></div>`; };

  // 1) Match pages: upcoming (next 14 days) and recently finished (last 7 days), only when at least one team has real recent form
  const picked = M.filter(m => (m.status !== "FT" && m.date > now && m.date < now + 14 * DAY) || (m.status === "FT" && m.date > now - 7 * DAY && m.date <= now))
    .filter(m => mine(m.home).length >= 3 || mine(m.away).length >= 3).sort((a, b) => a.date - b.date);
  for (const m of picked) {
    const path = `/matches/${mslug(m)}/`, done = m.status === "FT", cw = m.crowd, h = h2h(m.home, m.away), an = PV.analysis(m, true);
    const title = done ? `${m.home} ${m.hg}-${m.ag} ${m.away}: ${m.comp} result and form | Pitch Prophet` : `${m.home} v ${m.away}: ${m.comp} preview, form and predictions | Pitch Prophet`;
    const desc = done ? `${m.home} ${m.hg}-${m.ag} ${m.away} in the ${m.comp} on ${short(m.date)}. Recent form for both teams and past meetings.` : `Preview of ${m.home} v ${m.away} in the ${m.comp} on ${whenOf(m.date)}: recent form${h.length ? ", recent meetings" : ""} and free score predictions.`;
    const body = `<p class="small text-secondary mb-1"><a href="/" class="link-secondary">Home</a> › <a href="/matches/" class="link-secondary">Fixtures</a></p>
<div class="pvh"><div class="small text-secondary">${esc(m.comp)} · ${whenOf(m.date)}</div><h1 class="pvt">${esc(m.home)} <span>v</span> ${esc(m.away)}</h1>${done ? `<div class="fs-3 fw-semibold">${m.hg} – ${m.ag}</div>` : ""}</div>
${done ? `<a class="btn btn-accent w-100 mt-2" href="/matches/">See the next fixtures</a>` : `<a class="btn btn-accent w-100 mt-2" href="/#match-${encodeURIComponent(m.id)}">Predict the score for free</a>`}
${!done && cw && cw.n >= 5 ? `<h2 class="sec">What the community predicts</h2>${bar(esc(m.home) + " win", cw.h, cw.n)}${bar("Draw", cw.d, cw.n)}${bar(esc(m.away) + " win", cw.a, cw.n)}<div class="small text-secondary">${cw.n} players predicted · most predicted score ${esc(cw.top)}</div>` : ""}
<h2 class="sec">Recent form</h2>${mine(m.home).length ? formBlock(m.home) : ""}${mine(m.away).length ? formBlock(m.away) : ""}
${h.length ? `<h2 class="sec">Recent meetings</h2>${h.slice(0, 5).map(x => `<div class="fr"><span>${short(x.date)}</span><span>${esc(x.home)} v ${esc(x.away)}</span><span>${x.hg}–${x.ag}</span></div>`).join("")}<p class="small text-secondary">Meetings recorded in our database.</p>` : ""}
${an.length ? `<h2 class="sec">Form summary</h2><ul class="pvl">${an.map(x => `<li>${esc(x)}</li>`).join("")}</ul><p class="small text-secondary">Automatic summary of recent results. It is not a prediction or betting advice.</p>` : ""}`;
    files[`matches/${mslug(m)}/index.html`] = shell({ title, desc, path, body, json: { "@context": "https://schema.org", "@type": "SportsEvent", name: `${m.home} v ${m.away}`, sport: "Football", startDate: new Date(m.date).toISOString(), eventStatus: "https://schema.org/EventScheduled", homeTeam: { "@type": "SportsTeam", name: m.home }, awayTeam: { "@type": "SportsTeam", name: m.away }, url: SITE + path } });
    urls.push({ loc: path, pri: done ? "0.4" : "0.7", freq: "daily" });
  }
  // Fixtures hub: gives Google and visitors one crawlable list of every preview page
  if (picked.length) {
    const up = picked.filter(m => m.status !== "FT"), dn = picked.filter(m => m.status === "FT").reverse();
    const li = m => `<a class="thl" href="/matches/${mslug(m)}/">${esc(m.home)} ${m.status === "FT" ? `${m.hg}-${m.ag}` : "v"} ${esc(m.away)}<span>${esc(m.comp)} · ${short(m.date)}</span></a>`;
    files["matches/index.html"] = shell({ title: "Football fixtures and match previews | Pitch Prophet", desc: "Upcoming football fixtures with form guides, recent meetings and free score predictions. PSL, Premier League and Champions League.", path: "/matches/", body: `<h1 class="pvt">Fixtures and previews</h1><p class="text-secondary">Form guides and free score predictions for upcoming matches.</p>${up.length ? `<h2 class="sec">Upcoming</h2>${up.map(li).join("")}` : ""}${dn.length ? `<h2 class="sec">Recent results</h2>${dn.map(li).join("")}` : ""}` });
    urls.push({ loc: "/matches/", pri: "0.8", freq: "daily" });
  }
  // 2) Transfers: only when there is enough real content
  const LABEL = { confirmed: "Confirmed", loan: "Loan deal", departure: "Departure", rumour: "Rumour – unconfirmed", linked: "Linked – unconfirmed" }, official = new Set(["confirmed", "loan", "departure"]);
  if (transfers.length >= 3) {
    const card = t => `<div class="tcard ${official.has(t.ty) ? "ok" : "warn"}"><div class="tt"><span class="tbadge ${official.has(t.ty) ? "ok" : "warn"}">${esc(LABEL[t.ty] || "Rumour – unconfirmed")}</span><span class="tdate">${short(t.d)}</span></div><div class="tp">${esc(t.p)}</div><div class="tm2">${esc(t.f || "?")} → ${esc(t.t || "?")}${t.fee ? " · " + esc(t.fee) : ""}</div>${t.n ? `<div class="tn">${esc(t.n)}</div>` : ""}<a class="tsrc" href="${esc(safeUrl(t.u))}" rel="nofollow noopener noreferrer" target="_blank">Source: ${esc(t.s)} ↗</a></div>`;
    const a = transfers.filter(t => official.has(t.ty)), b = transfers.filter(t => !official.has(t.ty));
    files["transfers/index.html"] = shell({ title: "Football transfer news: confirmed deals and rumours | Pitch Prophet", desc: "Confirmed football transfers, loans and departures, plus clearly labelled rumours, each with its source.", path: "/transfers/", body: `<h1 class="pvt">Transfer Centre</h1><div class="tdisc"><b>How to read this page.</b> Only entries marked Confirmed, Loan deal or Departure have been announced. Rumour and Linked entries are unverified reports and may be wrong.</div>${a.length ? `<h2 class="sec">Confirmed</h2>${a.map(card).join("")}` : ""}${b.length ? `<h2 class="sec">Rumours and links (unconfirmed)</h2>${b.map(card).join("")}` : ""}` });
    urls.push({ loc: "/transfers/", pri: "0.7", freq: "daily" });
  }
  // 3) News pages: only for stories where we added our own note. Plain headline links stay in the app (they would be thin pages).
  for (const n of news.filter(x => x.n && x.n.length >= 20 && /^https?:\/\//i.test(x.u || ""))) {
    const sl = `${slug(n.t).slice(0, 50)}-${slug(n.id).slice(0, 6)}`, path = `/news/${sl}/`;
    files[`news/${sl}/index.html`] = shell({ title: `${n.t} | Pitch Prophet News`, desc: n.n.slice(0, 155), path, body: `<p class="small text-secondary mb-1"><a href="/" class="link-secondary">Home</a> › News</p><div class="small text-secondary">${esc(n.c || "Football")} · ${short(n.p)}</div><h1 class="pvt">${esc(n.t)}</h1><p>${esc(n.n)}</p><a class="btn btn-outline-light" href="${esc(n.u)}" rel="nofollow noopener noreferrer" target="_blank">Read the original article on ${esc(n.d)} ↗</a><p class="small text-secondary mt-3">Headline and article belong to ${esc(n.d)}. The note above is Pitch Prophet's own.</p>`, json: { "@context": "https://schema.org", "@type": "WebPage", name: n.t, url: SITE + path, about: n.c || "Football", citation: n.u } });
    urls.push({ loc: path, pri: "0.5", freq: "weekly" });
  }
  const today = dayOf(now);
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${SITE}${u.loc}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join("\n")}\n</urlset>\n`;
  return { files, sitemap, urls };
}

// ---- run inside GitHub Actions ----
if (process.argv[1] && process.argv[1].endsWith("seo.mjs") && process.env.FIREBASE_SERVICE_ACCOUNT) {
  const admin = (await import("firebase-admin")).default;
  const fixJson = s => s.trim().replace(/"(?:[^"\\]|\\.)*"/gs, m => m.replace(/\r/g, "").replace(/\n/g, "\\n").replace(/\t/g, "\\t"));
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(fixJson(process.env.FIREBASE_SERVICE_ACCOUNT))) });
  const db = admin.firestore(), feed = async n => { const s = await db.collection("meta").doc(n).get(); return s.exists ? (s.data().items || []) : []; };
  const matches = (await db.collection("matches").get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const { files, sitemap } = buildSite({ matches, news: await feed("newsFeed"), transfers: await feed("transferFeed"), now: Date.now() });
  for (const d of ["matches", "news", "transfers"]) fs.rmSync(d, { recursive: true, force: true });
  for (const [p, html] of Object.entries(files)) { fs.mkdirSync(p.replace(/\/[^/]+$/, ""), { recursive: true }); fs.writeFileSync(p, html); }
  fs.writeFileSync("sitemap.xml", sitemap);
  console.log("seo:", Object.keys(files).length, "pages written");
}
