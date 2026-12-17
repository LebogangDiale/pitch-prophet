// Runs in GitHub Actions every few hours:
// 1) pulls fixtures/results from football-data.org (free tier) into Firestore
// 2) scores finished matches (3 exact, 1 correct result, x2 on the Daily Prophet match)
// 3) updates player stats, streaks, badges and weekly/monthly boards
// 4) crowns the Prophet of the Week
import admin from "firebase-admin";
import { createHash } from "node:crypto";
import https from "node:https";
import http from "node:http";
// The service account secret sometimes arrives with real line breaks inside the private key; repair that before parsing.
const fixJson = s => s.trim().replace(/"(?:[^"\\]|\\.)*"/gs, m => m.replace(/\r/g, "").replace(/\n/g, "\\n").replace(/\t/g, "\\t"));
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(fixJson(process.env.FIREBASE_SERVICE_ACCOUNT))) });
const db = admin.firestore(), inc = n => admin.firestore.FieldValue.increment(n), TOKEN = process.env.FOOTBALL_DATA_TOKEN, DAY = 864e5, now = Date.now();
const COMPS = { PL: "EPL", CL: "UCL" }; // add more free-tier codes here, e.g. PD (La Liga), SA (Serie A)
const iso = d => new Date(d).toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// South African time helpers (UTC+2). Keep in step with app.js.
const dkey = ms => new Date(ms + 72e5).toISOString().slice(0, 10), mkey = ms => dkey(ms).slice(0, 7);
function wkey(ms) {
  let d = new Date(ms + 72e5); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y = d.getUTCFullYear(), w = Math.ceil(((d - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
  return y + "-W" + String(w).padStart(2, "0");
}

async function syncMatches() {
  for (const [code, name] of Object.entries(COMPS)) {
    try {
      const r = await fetch(`https://api.football-data.org/v4/competitions/${code}/matches?dateFrom=${iso(now - 120 * DAY)}&dateTo=${iso(now + 21 * DAY)}`, { headers: { "X-Auth-Token": TOKEN } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const { matches } = await r.json(), b = db.batch();
      for (const m of matches) {
        const fin = m.status === "FINISHED" && m.score?.fullTime?.home != null;
        const doc = { comp: name, home: m.homeTeam.shortName || m.homeTeam.name, away: m.awayTeam.shortName || m.awayTeam.name, date: Date.parse(m.utcDate), status: fin ? "FT" : "NS" };
        if (fin) { doc.hg = m.score.fullTime.home; doc.ag = m.score.fullTime.away; }
        b.set(db.collection("matches").doc("fd_" + m.id), doc, { merge: true });
      }
      await b.commit(); console.log(code, matches.length, "matches synced");
    } catch (e) { console.error(code, e.message); }
    await sleep(7000); // free tier: 10 requests per minute
  }
}

// ---------- API-Football (api-sports.io): PSL and any other leagues you add ----------
const AF_LEAGUES = { 288: "PSL" }; // API-Football league ids. Add more here, e.g. 39 = EPL, 2 = Champions League (do not repeat a league that football-data.org already syncs)
const afDoc = x => {
  const ft = x.score?.fulltime, fin = ["FT", "AET", "PEN"].includes(x.fixture.status.short) && ft?.home != null; // 90-minute score
  const doc = { home: x.teams.home.name, away: x.teams.away.name, date: Date.parse(x.fixture.date), status: fin ? "FT" : "NS" };
  if (fin) { doc.hg = ft.home; doc.ag = ft.away; }
  return doc;
};
async function syncApiFootball() {
  const key = process.env.API_FOOTBALL_KEY; if (!key) return console.log("API-Football: no API_FOOTBALL_KEY secret set, skipping");
  const d0 = new Date(now), season = d0.getUTCMonth() >= 6 ? d0.getUTCFullYear() : d0.getUTCFullYear() - 1;
  for (const [id, name] of Object.entries(AF_LEAGUES)) {
    try {
      const r = await fetch(`https://v3.football.api-sports.io/fixtures?league=${id}&season=${season}&from=${iso(now - 120 * DAY)}&to=${iso(now + 21 * DAY)}`, { headers: { "x-apisports-key": key } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json(), errs = Array.isArray(j.errors) ? j.errors : Object.values(j.errors || {});
      if (errs.length) throw new Error(errs.join("; "));
      const b = db.batch();
      for (const x of j.response) b.set(db.collection("matches").doc("af_" + x.fixture.id), { comp: name, ...afDoc(x) }, { merge: true });
      await b.commit(); console.log("API-Football", name, "season", season + ":", j.response.length, "fixtures synced");
    } catch (e) { console.error("API-Football", name, e.message); }
  }
}

const sign = (h, a) => Math.sign(h - a);
function newBadges(u) {
  const d = u.d, t = k => (d[k] || 0) + (u.inc[k] || 0), best = u.best ?? d.best ?? 0, have = new Set(d.badges || []), add = [];
  const chk = (id, ok) => { if (ok && !have.has(id) && !add.includes(id)) add.push(id); };
  chk("first", t("correct") >= 1); chk("sharp", t("exact") >= 1); chk("oracle", t("exact") >= 5);
  chk("hat", best >= 3); chk("fire5", best >= 5); chk("reg", t("played") >= 10); chk("cent", t("points") >= 100);
  chk("daily", u.daily);
  return add;
}
async function awardPoints() {
  const all = (await db.collection("matches").get()).docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() }));
  const best = {}; // Daily Prophet match = last kickoff of each SA day (ties broken by id)
  for (const m of all) { const k = dkey(m.date), b = best[k]; if (!b || m.date > b.date || (m.date === b.date && m.id > b.id)) best[k] = m; }
  const todo = all.filter(m => m.status === "FT" && !m.scored).sort((a, b) => a.date - b.date);
  if (!todo.length) return;
  const U = new Map(), ops = [];
  const getU = async uid => {
    if (!U.has(uid)) { const s = await db.collection("users").doc(uid).get(); U.set(uid, s.exists ? { d: s.data(), inc: { points: 0, played: 0, exact: 0, correct: 0 }, wk: {}, mo: {}, daily: false } : null); }
    return U.get(uid);
  };
  for (const m of todo) {
    const daily = best[dkey(m.date)]?.id === m.id, w = wkey(m.date), mo = mkey(m.date);
    for (const p of (await db.collection("predictions").where("matchId", "==", m.id).get()).docs) {
      const q = p.data(), u = await getU(q.uid); if (!u) continue; // account was deleted
      const exact = q.h === m.hg && q.a === m.ag; let pts = exact ? 3 : sign(q.h, q.a) === sign(m.hg, m.ag) ? 1 : 0;
      if (daily) pts *= 2;
      ops.push([p.ref, { points: pts, daily }, "u"]);
      u.inc.points += pts; u.inc.played++; if (exact) u.inc.exact++; if (pts) u.inc.correct++;
      u.wk[w] = (u.wk[w] || 0) + pts; u.mo[mo] = (u.mo[mo] || 0) + pts;
      u.streak = pts ? (u.streak ?? u.d.streak ?? 0) + 1 : 0; u.best = Math.max(u.best ?? u.d.best ?? 0, u.streak);
      if (daily && pts) u.daily = true;
    }
  }
  for (const [uid, u] of U) {
    if (!u) continue;
    const nb = newBadges(u), ref = db.collection("users").doc(uid);
    ops.push([ref, { points: inc(u.inc.points), played: inc(u.inc.played), exact: inc(u.inc.exact), correct: inc(u.inc.correct), streak: u.streak, best: u.best, ...(nb.length ? { badges: admin.firestore.FieldValue.arrayUnion(...nb) } : {}) }, "u"]);
    for (const [k, v] of Object.entries(u.wk)) ops.push([db.doc(`boards/week-${k}/entries/${uid}`), { username: u.d.username, pts: inc(v) }, "s"]);
    for (const [k, v] of Object.entries(u.mo)) ops.push([db.doc(`boards/month-${k}/entries/${uid}`), { username: u.d.username, pts: inc(v) }, "s"]);
  }
  for (const m of todo) ops.push([m.ref, { scored: true }, "u"]); // flag matches last
  for (let i = 0; i < ops.length; i += 400) {
    const b = db.batch();
    for (const [r, data, mode] of ops.slice(i, i + 400)) mode === "u" ? b.update(r, data) : b.set(r, data, { merge: true });
    await b.commit();
  }
  console.log("scored", todo.length, "matches for", U.size, "players");
}


// Community predictions: anonymous totals per upcoming match. Individual picks are never exposed.
async function crowdStats() {
  const up = (await db.collection("matches").where("status", "==", "NS").get()).docs.filter(d => d.data().date > now && d.data().date < now + 14 * DAY); let n = 0;
  for (const d of up) {
    const ps = (await db.collection("predictions").where("matchId", "==", d.id).get()).docs.map(p => p.data()), cw = { n: ps.length, h: 0, d: 0, a: 0 }, tally = {}; let sh = 0, sa = 0;
    for (const p of ps) { p.h > p.a ? cw.h++ : p.h < p.a ? cw.a++ : cw.d++; sh += p.h; sa += p.a; const k = p.h + "-" + p.a; tally[k] = (tally[k] || 0) + 1; }
    const top = (Object.entries(tally).sort((x, y) => y[1] - x[1])[0] || [""])[0], prev = d.data().crowd;
    if (!ps.length ? prev : (!prev || prev.n !== cw.n || prev.top !== top || prev.h !== cw.h || prev.d !== cw.d || prev.a !== cw.a)) {
      await d.ref.update({ crowd: ps.length ? { ...cw, top, avgH: +(sh / cw.n).toFixed(1), avgA: +(sa / cw.n).toFixed(1) } : admin.firestore.FieldValue.delete() }); n++;
    }
  }
  console.log("crowd: updated", n, "of", up.length, "upcoming matches");
}

async function crownProphet() {
  const prev = wkey(now - 7 * DAY), ref = db.collection("meta").doc("prophet");
  let cur = await ref.get();
  if (cur.exists && !(await db.collection("users").doc(cur.data().uid).get()).exists) { await ref.delete(); cur = await ref.get(); } // winner deleted their account
  if (cur.exists && cur.data().week === prev) return;
  const top = await db.collection("boards").doc("week-" + prev).collection("entries").orderBy("pts", "desc").limit(1).get();
  if (top.empty || !top.docs[0].data().pts) return;
  const t = top.docs[0], u = await db.collection("users").doc(t.id).get(); if (!u.exists) return;
  await ref.set({ week: prev, uid: t.id, username: t.data().username, pts: t.data().pts });
  await u.ref.update({ badges: admin.firestore.FieldValue.arrayUnion("prophet") });
  console.log("Prophet of the Week:", t.data().username);
}

// ---------- Prophet Tips: settle, tally, flag ----------
const judge = (mk, pk, hg, ag) => mk === "1X2" ? pk === (hg > ag ? "H" : hg < ag ? "A" : "D")
  : mk === "DC" ? (pk === "1X" ? hg >= ag : pk === "X2" ? hg <= ag : hg !== ag)
  : mk === "OU25" ? (pk === "O" ? hg + ag > 2.5 : hg + ag < 2.5)
  : mk === "BTTS" ? (pk === "Y" ? hg > 0 && ag > 0 : !(hg > 0 && ag > 0)) : null;
const TIP_PTS = 10; // Prophet Tips points per verified win (kept separate from match-prediction points)
async function flush(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const b = db.batch();
    for (const [r, data, mode] of ops.slice(i, i + 400)) mode === "d" ? b.delete(r) : mode === "u" ? b.update(r, data) : b.set(r, data, { merge: true });
    await b.commit();
  }
}
async function settleTips() {
  const ops = [], T = new Map(), O = { won: 0, lost: 0, void: 0 }, alive = new Map();
  const exists = async uid => { if (!alive.has(uid)) alive.set(uid, (await db.collection("users").doc(uid).get()).exists); return alive.get(uid); };
  for (const d of (await db.collection("tips").where("status", "==", "pending").get()).docs) {
    const t = d.data();
    if (!(await exists(t.by))) ops.push([d.ref, null, "d"]); // author deleted their account
    else if (t.ko < now) ops.push([d.ref, { status: "rejected" }, "u"]); // never approved before kickoff
  }
  for (const d of (await db.collection("tips").where("status", "==", "approved").where("counted", "==", false).get()).docs) {
    const t = d.data();
    if (!t.official && !(await exists(t.by))) { ops.push([d.ref, null, "d"]); continue; }
    let res = t.result; // an admin may already have voided it
    if (!res) {
      const ms = await db.collection("matches").doc(t.matchId).get();
      if (!ms.exists) res = "void";
      else { const m = ms.data(); if (Math.abs(m.date - t.ko) > 12 * 36e5) res = "void"; else if (m.status === "FT") res = judge(t.market, t.pick, m.hg, m.ag) ? "won" : "lost"; }
    }
    if (!res) continue;
    ops.push([d.ref, { result: res, counted: true }, "u"]);
    if (t.official) O[res]++; else { const b = T.get(t.by) || { username: t.byName, won: 0, lost: 0, void: 0 }; b[res]++; T.set(t.by, b); }
  }
  for (const [uid, b] of T) ops.push([db.collection("tipsters").doc(uid), { username: b.username, won: inc(b.won), lost: inc(b.lost), void: inc(b.void), pts: inc(b.won * TIP_PTS) }, "s"]);
  if (O.won + O.lost + O.void) ops.push([db.collection("meta").doc("official"), { won: inc(O.won), lost: inc(O.lost), void: inc(O.void) }, "s"]);
  await flush(ops); console.log("tips: applied", ops.length, "changes");
}
async function flagReported() { // 3 or more reports hides a tip until a moderator reviews it
  const c = {}, ops = [];
  (await db.collection("reports").get()).docs.forEach(d => { const id = d.data().tid; c[id] = (c[id] || 0) + 1; });
  for (const [id, n] of Object.entries(c)) if (n >= 3) { const s = await db.collection("tips").doc(id).get(); if (s.exists && s.data().status === "approved" && !s.data().reviewed) ops.push([s.ref, { status: "flagged" }, "u"]); }
  await flush(ops);
}

// ---------- Football news (headline + publisher + link only; no article text or images are copied) ----------
// NEWS-START
const NEWS_DOMAINS = ["bbc.co.uk", "bbc.com", "skysports.com", "theguardian.com", "espn.com", "goal.com", "kickoff.com", "supersport.com", "news24.com", "timeslive.co.za", "iol.co.za", "citizen.co.za", "sabcnews.com", "90min.com", "fourfourtwo.com", "football365.com", "independent.co.uk", "farpost.co.za"];
const SRC = { "bbc.co.uk": "BBC Sport", "bbc.com": "BBC Sport", "skysports.com": "Sky Sports", "theguardian.com": "The Guardian", "espn.com": "ESPN", "goal.com": "Goal", "kickoff.com": "KickOff", "supersport.com": "SuperSport", "news24.com": "News24", "timeslive.co.za": "TimesLIVE", "iol.co.za": "IOL", "citizen.co.za": "The Citizen", "sabcnews.com": "SABC News", "90min.com": "90min", "fourfourtwo.com": "FourFourTwo", "football365.com": "Football365", "independent.co.uk": "The Independent", "farpost.co.za": "FARPost" };
const POS = /\b(football|soccer|premier league|champions league|europa league|conference league|la liga|serie a|bundesliga|ligue 1|psl|betway premiership|premiership|fifa|uefa|caf|afcon|world cup|striker|midfielder|goalkeeper|defender|winger|transfer (news|window|target|deal|rumou?rs?)|fa cup|carabao|hat-?trick|clean sheet|bafana|amakhosi|chiefs|pirates|sundowns|arsenal|chelsea|liverpool|man city|man utd|manchester|tottenham|spurs|newcastle|everton|barcelona|real madrid|atl[eé]tico|juventus|bayern|dortmund|psg|ajax|benfica)\b/i;
const NEG = /\b(nfl|nba|wnba|mlb|nhl|quarterback|super bowl|touchdown|college football|cfb|ncaa|rugby|cricket|afl|nrl|golf|tennis|formula 1|f1|ufc|boxing|baseball|basketball|hockey|olympics?|springboks|all blacks)\b/i;
const RULES = [
  ["South African Football", /\b(psl|betway premiership|premier soccer league|bafana|amakhosi|kaizer chiefs|orlando pirates|mamelodi sundowns|sundowns|stellenbosch fc|supersport united|cape town city|royal am|sekhukhune|golden arrows|richards bay|chippa united|polokwane city|magesi|ts galaxy|amazulu|banyana|nedbank cup|mtn8)\b/i],
  ["Injuries & Team News", /\b(injur\w*|ruled out|sidelined|hamstring|fitness (doubt|test)|suspen\w*|team news|line-?ups?)\b/i],
  ["Transfer News", /\b(transfer\w*|signs?|signing|signed|loan|bid for|agrees? (deal|terms)|linked|rumou?rs?|release clause|medical|joins?|set to join|extends? contract|contract extension)\b/i],
  ["Champions League", /\b(champions league|ucl)\b/i],
  ["Premier League", /\b(premier league|arsenal|chelsea|liverpool|man(chester)? (united|utd|city)|tottenham|spurs|newcastle|aston villa|everton|west ham|brighton|brentford|fulham|wolves|crystal palace|nottingham forest|bournemouth|leeds|burnley|sunderland)\b/i],
  ["La Liga", /\b(la liga|real madrid|barcelona|atl[eé]tico|sevilla|real betis|villarreal|athletic bilbao|real sociedad|girona)\b/i],
  ["Serie A", /\b(serie a|juventus|inter milan|ac milan|napoli|as roma|lazio|atalanta|fiorentina)\b/i],
  ["Bundesliga", /\b(bundesliga|bayern|dortmund|leverkusen|rb leipzig|eintracht|stuttgart)\b/i],
  ["Ligue 1", /\b(ligue 1|psg|paris saint-germain|marseille|lyon|lille|monaco)\b/i],
  ["African Football", /\b(caf|afcon|africa cup of nations|african|super eagles|pharaohs|atlas lions|black stars)\b/i],
  ["International Football", /\b(world cup|euro 20\d\d|nations league|fifa|uefa|national team|qualifier|copa)\b/i]
];
function classify(title) {
  if (NEG.test(title) || !POS.test(title)) return null;
  const cats = RULES.filter(([, re]) => re.test(title)).map(([n]) => n).slice(0, 3);
  return cats.length ? cats : ["International Football"];
}
const normTitle = t => t.toLowerCase().replace(/\s[-|–—]\s[^-|–—]{2,30}$/, "").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const words = t => new Set(normTitle(t).split(" ").filter(w => w.length > 2));
function similar(a, b) { let n = 0; for (const w of a) if (b.has(w)) n++; const u = a.size + b.size - n; return u > 0 && n / u >= 0.75; }
const parseSeen = s => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s || ""); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
const srcName = d => { const k = Object.keys(SRC).find(x => d === x || d.endsWith("." + x)); return k ? SRC[k] : d.replace(/^www\./, ""); };
const toItem = x => ({ id: x.id, t: x.title, u: x.url, d: x.source, p: x.publishedAt, c: x.cat, cs: x.cats || [x.cat], b: !!x.breaking, f: !!x.featured, ...(x.note ? { n: x.note } : {}) });
// NEWS-END

// GDELT is slow to accept connections from cloud servers. Node's built-in fetch gives up after 10 seconds, so use a patient request instead.
const httpGet = (url, ms = 60000) => new Promise((resolve, reject) => {
  const req = (url.startsWith("https") ? https : http).get(url, { headers: { "User-Agent": "PitchProphetBot/1.0 (+https://pitchprophet.co.za)" }, timeout: ms }, r => {
    let d = ""; r.setEncoding("utf8"); r.on("data", c => d += c); r.on("end", () => resolve(d)); r.on("error", reject);
  });
  req.on("timeout", () => req.destroy(Object.assign(new Error("no response in " + ms / 1000 + "s"), { code: "ETIMEDOUT" })));
  req.on("error", reject);
});
async function gdelt(domains) {
  const out = []; let ok = 0, last = "";
  for (let i = 0; i < domains.length; i += 8) {
    const q = `(football OR soccer OR PSL) (${domains.slice(i, i + 8).map(d => "domain:" + d).join(" OR ")}) sourcelang:english`;
    const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&format=json&maxrecords=250&timespan=1d&sort=datedesc`;
    for (let t = 0; t < 3; t++) {
      let text = "";
      try {
        text = await httpGet(url, 60000); out.push(...(JSON.parse(text).articles || [])); ok++; break;
      } catch (e) {
        // "fetch failed" hides the real reason in e.cause (timeout, DNS, connection reset, certificate...)
        last = e.name === "SyntaxError" ? "GDELT replied: " + text.slice(0, 100).replace(/\s+/g, " ") : e.message + (e.code ? " [" + e.code + "]" : e.cause ? " [" + (e.cause.code || e.cause.message) + "]" : "");
        console.error("news chunk", i / 8 + 1, "try", t + 1, "-", last);
        await sleep(5000 * (t + 1));
      }
    }
    await sleep(6000); // GDELT allows about one request every 5 seconds
  }
  if (!ok) throw new Error("GDELT unreachable: " + last);
  return out;
}
// Currents API (free key, no daily delay, commercial use allowed with attribution and a link to the source): more reliable than GDELT from GitHub's servers.
async function currents(key) {
  const Q = ["football", '"Premier League"', '"Champions League"', 'PSL OR "Kaizer Chiefs" OR "Orlando Pirates" OR "Mamelodi Sundowns" OR "Bafana Bafana"', '"La Liga" OR "Serie A" OR Bundesliga OR "Ligue 1"', 'AFCON OR "CAF Champions League" OR "African football"', "football transfer"];
  const out = []; let ok = 0, last = "";
  for (const q of Q) {
    try {
      const r = await fetch("https://api.currentsapi.services/v1/search?" + new URLSearchParams({ keywords: q, language: "en", page_size: "20" }), { headers: { Authorization: "Bearer " + key, "User-Agent": "PitchProphetBot/1.0 (+https://pitchprophet.co.za)" }, signal: AbortSignal.timeout(30000) });
      const text = await r.text(); if (!r.ok) throw new Error("HTTP " + r.status + " " + text.slice(0, 80).replace(/\s+/g, " "));
      const j = JSON.parse(text); if (j.status && j.status !== "ok") throw new Error(String(j.msg || j.message || j.status).slice(0, 100));
      for (const n of j.news || []) {
        const t = Date.parse(String(n.published || "").replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/, "$1T$2$3:$4")); let dom = "";
        try { dom = new URL(n.url).hostname.replace(/^www\./, ""); } catch (e) { }
        if (!isNaN(t) && dom) out.push({ url: n.url, title: n.title, domain: dom, seendate: new Date(t).toISOString().replace(/[-:]|\.\d+/g, "") });
      }
      ok++;
    } catch (e) { last = e.message + (e.cause ? " [" + (e.cause.code || e.cause.message) + "]" : ""); console.error("news currents:", q.slice(0, 24), "-", last); }
    await sleep(1500);
  }
  if (!ok) throw new Error("Currents: " + last);
  return out;
}
async function rebuildFeed() {
  const items = (await db.collection("news").orderBy("publishedAt", "desc").limit(300).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.status === "published").slice(0, 120).map(toItem);
  await db.collection("meta").doc("newsFeed").set({ items, at: Date.now() });
}
async function syncNews() {
  const cfgS = await db.collection("newsConfig").doc("main").get(), cfg = cfgS.exists ? cfgS.data() : {}, st = db.collection("meta").doc("newsStatus");
  const domains = cfg.domains?.length ? cfg.domains : NEWS_DOMAINS, auto = cfg.autoPublish !== false;
  if (cfg.paused) { await st.set({ at: now, ok: true, paused: true, fetched: 0, added: 0, error: "" }); return; }
  let fetched = 0, added = 0, error = "";
  try {
    const arts = process.env.CURRENTS_API_KEY ? await currents(process.env.CURRENTS_API_KEY) : await gdelt(domains), seen = new Set(), recent = (await db.collection("news").orderBy("publishedAt", "desc").limit(400).get()).docs.map(d => ({ id: d.id, w: words(d.data().title) }));
    const have = new Set(recent.map(r => r.id)), ops = [];
    fetched = arts.length;
    for (const a of arts.sort((x, y) => (y.seendate || "").localeCompare(x.seendate || ""))) {
      if (added >= 60) break;
      const dom = (a.domain || "").toLowerCase(), pub = parseSeen(a.seendate), title = (a.title || "").replace(/\s+/g, " ").trim();
      if (!/^https?:\/\//.test(a.url || "") || !title || title.length > 220 || !pub || !domains.some(d => dom === d || dom.endsWith("." + d))) continue;
      const cats = classify(title); if (!cats) continue;
      const id = createHash("sha1").update(a.url).digest("hex").slice(0, 20), w = words(title);
      if (have.has(id) || seen.has(id) || recent.some(r => similar(w, r.w))) continue;
      seen.add(id); recent.push({ id, w });
      ops.push([db.collection("news").doc(id), { title, url: a.url, source: srcName(dom), domain: dom, publishedAt: pub, cat: cats[0], cats, status: auto ? "published" : "pending", breaking: false, featured: false, auto: true, at: Date.now() }, "s"]);
      added++;
    }
    await flush(ops);
    const old = await db.collection("news").where("publishedAt", "<", now - 14 * DAY).limit(400).get();   // keep two weeks of headlines
    await flush(old.docs.filter(d => !d.data().featured).map(d => [d.ref, null, "d"]));
    await rebuildFeed();
  } catch (e) { error = e.message; console.error("news", e.message); }
  await st.set({ at: Date.now(), ok: !error, paused: false, fetched, added, error });
  console.log("news: collected", fetched, "added", added, error ? "(error: " + error + ")" : "");
}

await syncMatches();
await syncApiFootball();
await awardPoints().catch(e => console.error("scoring", e.message));
await crowdStats().catch(e => console.error("crowd", e.message));
await settleTips().catch(e => console.error("tips", e.message));
await flagReported().catch(e => console.error("reports", e.message));
await crownProphet().catch(e => console.error("prophet", e.message));
await syncNews().catch(e => console.error("news", e.message));
