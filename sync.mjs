// Runs in GitHub Actions every few hours:
// 1) pulls fixtures/results from football-data.org (free tier) into Firestore
// 2) scores finished matches (3 exact, 1 correct result, x2 on the Daily Prophet match)
// 3) updates player stats, streaks, badges and weekly/monthly boards
// 4) crowns the Prophet of the Week
import admin from "firebase-admin";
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

await syncMatches();
await syncApiFootball();
await awardPoints().catch(e => console.error("scoring", e.message));
await settleTips().catch(e => console.error("tips", e.message));
await flagReported().catch(e => console.error("reports", e.message));
await crownProphet().catch(e => console.error("prophet", e.message));
