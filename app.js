import { firebaseConfig as C } from "./firebase-config.js";
import { initTips } from "./tips.js";
import { initNews } from "./news.js";
import { initTransfers } from "./transfers.js";
import { initPreview } from "./preview.js";
import { initHome } from "./home.js";
import { initFollow } from "./follow.js";
const live = !C.apiKey.startsWith("YOUR"), $ = s => document.querySelector(s), H = 36e5, DAY = 864e5;
const HS = { home: "h", matches: "m", tables: "t", leaderboard: "r", picks: "p", tips: "x", news: "n", transfers: "f" };
let fb, db, auth, user = null, M = [], P = {}, tab = HS[location.hash.slice(1)] || "h", mode = "login", pend = false, busy = false;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = d => new Date(d).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const FT = () => M.filter(m => m.status == "FT");

function demo() {
  const n = Date.now(), A = "Orlando Pirates", B = "Kaizer Chiefs", S = "Sundowns", T = "Stellenbosch";
  const f = [["PSL", A, B, 1, 1, 60], ["PSL", S, T, 2, 0, 55], ["PSL", B, S, 0, 1, 40], ["PSL", T, A, 1, 2, 35], ["PSL", A, S, 0, 0, 21], ["PSL", B, T, 2, 2, 18], ["PSL", S, A, 3, 1, 10], ["PSL", T, B, 0, 1, 7],
    ["EPL", "Arsenal", "Man City", 1, 2, 70], ["EPL", "Liverpool", "Chelsea", 2, 1, 60], ["EPL", "Man City", "Liverpool", 1, 1, 45], ["EPL", "Chelsea", "Arsenal", 0, 2, 40], ["EPL", "Arsenal", "Liverpool", 2, 2, 25], ["EPL", "Man City", "Chelsea", 3, 0, 20], ["EPL", "Liverpool", "Arsenal", 1, 0, 9], ["EPL", "Chelsea", "Man City", 1, 1, 6]];
  const u = [["PSL", A, B, 3], ["PSL", S, T, 26], ["EPL", "Arsenal", "Man City", 30], ["EPL", "Liverpool", "Chelsea", 50]];
  return f.map((x, i) => ({ id: "d" + i, comp: x[0], home: x[1], away: x[2], hg: x[3], ag: x[4], date: n - x[5] * DAY, status: "FT" }))
    .concat(u.map((x, i) => ({ id: "u" + i, comp: x[0], home: x[1], away: x[2], date: n + x[3] * H, status: "NS" })));
}
async function load() {
  if (live) { const s = await fb.getDocs(fb.collection(db, "matches")); M = s.docs.map(d => ({ id: d.id, ...d.data() })); } else M = demo();
  M.sort((a, b) => a.date - b.date); calcFeat();
}
async function loadP() {
  P = {}; if (!user) return;
  if (live) { const s = await fb.getDocs(fb.query(fb.collection(db, "predictions"), fb.where("uid", "==", user.uid))); s.docs.forEach(d => P[d.data().matchId] = d.data()); }
  else try { P = JSON.parse(localStorage.getItem("pp_p") || "{}"); } catch (e) { }
}
async function save(m, h, a) {
  const p = { uid: user.uid, matchId: m.id, h, a, at: Date.now() };
  if (live) await fb.setDoc(fb.doc(db, "predictions", user.uid + "_" + m.id), p);
  else try { localStorage.setItem("pp_p", JSON.stringify({ ...P, [m.id]: p })); } catch (e) { }
  P[m.id] = p;
}

// ---- stats (all computed from finished matches) ----
const mine = t => FT().filter(m => m.home == t || m.away == t).sort((a, b) => b.date - a.date);
const gf = (m, t) => m.home == t ? [m.hg, m.ag] : [m.ag, m.hg];
const rs = (m, t) => { const [g, a] = gf(m, t); return g > a ? "W" : g < a ? "L" : "D"; };
const dots = t => `<span class="dots">${mine(t).slice(0, 5).reverse().map(m => `<i class="dt ${rs(m, t)}">${rs(m, t)}</i>`).join("")}</span>`;
const h2h = (a, b) => FT().filter(m => [m.home, m.away].includes(a) && [m.home, m.away].includes(b)).sort((x, y) => y.date - x.date);
const ini = t => { const w = t.split(" "); return (w.length > 1 ? w.map(x => x[0]).join("") : t.slice(0, 3)).slice(0, 3).toUpperCase(); };
const bd = t => `<i class="bd">${esc(ini(t))}</i>`;
const hot = t => { const l = mine(t).slice(0, 3); return l.length == 3 && l.every(m => rs(m, t) == "W") ? " 🔥" : ""; };
const nm = t => `<span class="nm">${bd(t)}${esc(t)}${hot(t)}</span>`;
let NX = null;
function hero() {
  NX = M.find(m => m.status != "FT" && m.date > Date.now()); if (!NX) return "";
  return `<div class="hero mrow" data-id="${NX.id}"><small class="text-uppercase text-secondary" style="letter-spacing:.08em">Next kickoff · ${esc(NX.comp)}</small><div class="hv"><span>${bd(NX.home)}<b>${esc(NX.home)}</b></span><b class="cd" id="cd">--</b><span>${bd(NX.away)}<b>${esc(NX.away)}</b></span></div><span class="btn btn-accent w-100">Make your prediction</span></div>`;
}
setInterval(() => { const e = $("#cd"); if (!e || !NX) return; const s = Math.max(0, Math.floor((NX.date - Date.now()) / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), mi = Math.floor(s % 3600 / 60); e.textContent = (d ? d + "d " : "") + h + "h " + mi + "m " + (s % 60) + "s"; }, 1000);
const MSG = { "auth/invalid-credential": "Wrong email or password.", "auth/email-already-in-use": "That email already has an account.", "auth/weak-password": "Use at least 6 characters.", "auth/invalid-email": "That email address looks wrong.", "auth/too-many-requests": "Too many tries. Wait a few minutes.", "auth/operation-not-allowed": "Google sign-in is not switched on in Firebase yet.", "auth/unauthorized-domain": "This website is not in Firebase authorized domains yet.", "auth/popup-blocked": "Your browser blocked the Google popup. Allow popups and try again.", "auth/popup-closed-by-user": "Google sign-in was closed before it finished." };
function tbl(c) {
  const T = {};
  FT().filter(m => m.comp == c).forEach(m => [[m.home, m.hg, m.ag], [m.away, m.ag, m.hg]].forEach(([t, g, a]) => {
    const r = T[t] ||= { t, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    r.p++; r.gf += g; r.ga += a; if (g > a) { r.w++; r.pts += 3; } else if (g == a) { r.d++; r.pts++; } else r.l++;
  }));
  return Object.values(T).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga));
}

// ---- views ----
const row = m => `<div class="mrow" data-id="${m.id}"><div class="tm">${nm(m.home)}${dots(m.home)}</div><div class="sc">${m.status == "FT" ? `<b>${m.hg} – ${m.ag}</b><small>${m.comp} · FT</small>` : `<small>${m.comp}</small><small>${fmt(m.date)}</small>`}${isDaily(m) && m.status != "FT" ? '<small class="dp">⚡ 2× points</small>' : ""}${P[m.id] ? `<small class="ac">Your pick ${P[m.id].h}–${P[m.id].a}</small>` : ""}</div><div class="tm r">${nm(m.away)}${dots(m.away)}</div></div>`;
const banner = () => user ? "" : `<div class="welcome"><img src="logo.jpg" alt="Pitch Prophet" width="88" height="88"><div><b>Predict. Analyse. Win.</b><p>Pick the scores, beat your friends and climb the leaderboard. Free to play.</p><button class="btn btn-accent btn-sm" id="join">Sign up free</button></div></div>`;
const vm = () => {
  const n = Date.now(), up = M.filter(m => m.status != "FT" && m.date > n), wait = M.filter(m => m.status != "FT" && m.date <= n && n - m.date < 3 * 864e5);
  return N.breaking() + strip() + dailyCard() + hero() + `<h3 class="sec">Upcoming</h3>${up.map(row).join("") || "<p class='text-secondary'>No upcoming matches.</p>"}${wait.length ? `<h3 class="sec">Played, awaiting final score</h3>${wait.map(row).join("")}` : ""}<h3 class="sec">Recent results</h3>${FT().reverse().slice(0, 8).map(row).join("")}`;
};
const vt = () => [...new Set(M.map(m => m.comp))].map(c => `<h3 class="sec">${esc(c)}</h3><table class="table table-sm align-middle"><thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>${tbl(c).map((r, i) => `<tr><td>${i + 1}</td><td>${nm(r.t)}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join("")}</tbody></table>`).join("");
const BADGE = {
  first: ["🎯", "First Blood", "Get your first result right"], sharp: ["🔭", "Sharpshooter", "Nail an exact score"],
  oracle: ["🔮", "Oracle", "Nail 5 exact scores"], hat: ["🎩", "Hat-trick", "3 correct in a row"],
  fire5: ["🔥", "On Fire", "5 correct in a row"], reg: ["📅", "Regular", "Make 10 predictions"],
  cent: ["💯", "Centurion", "Reach 100 points"], daily: ["⚡", "Daily Prophet", "Win the Daily Prophet match"],
  prophet: ["👑", "Prophet of the Week", "Top scorer of a week"]
};
// South African time (UTC+2) helpers. Keep in step with sync/sync.mjs.
const dkey = ms => new Date(ms + 72e5).toISOString().slice(0, 10), mkey = ms => dkey(ms).slice(0, 7);
function wkey(ms) {
  let d = new Date(ms + 72e5); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y = d.getUTCFullYear(), w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return y + "-W" + String(w).padStart(2, "0");
}
const boardKeys = () => { const n = Date.now(); return ["week-" + wkey(n), "week-" + wkey(n - 7 * 864e5), "month-" + mkey(n), "month-" + mkey(n - 31 * 864e5)]; };
let FEAT = {}, lb = "w";
function calcFeat() { const b = {}; FEAT = {}; M.forEach(m => { const k = dkey(m.date), x = b[k]; if (!x || m.date > x.date || (m.date == x.date && m.id > x.id)) b[k] = m; }); for (const k in b) FEAT[k] = b[k].id; }
const isDaily = m => FEAT[dkey(m.date)] === m.id;
const strip = () => { if (!user) return ""; const s = user.stats || {}; return `<div class="strip"><span>🔥 Streak <b>${s.streak || 0}</b></span><span>🏆 Best <b>${s.best || 0}</b></span><span>⭐ <b>${s.points || 0}</b> pts</span></div>`; };
const dailyCard = () => {
  const m = M.find(x => x.status != "FT" && x.date > Date.now() && isDaily(x)); if (!m) return "";
  return `<div class="mrow daily" data-id="${m.id}"><div style="flex:1;min-width:0"><small class="dp">⚡ DAILY PROPHET CHALLENGE · 2× POINTS</small><div class="fw-semibold mt-1">${esc(m.home)} v ${esc(m.away)}</div><small class="text-secondary">${fmt(m.date)} · ${esc(m.comp)}</small></div><span class="btn btn-accent btn-sm">${P[m.id] ? "Edit pick" : "Predict"}</span></div>`;
};
async function vr() {
  const pills = `<div class="pills">${[["w", "This week"], ["m", "This month"], ["a", "All time"]].map(([k, l]) => `<button class="pill ${lb == k ? "on" : ""}" data-lb="${k}">${l}</button>`).join("")}</div>`;
  if (!live) return pills + "<p class='small text-secondary mt-3'>Leaderboards go live once Firebase is connected.</p>";
  let head = "", L = [];
  try { const pr = await fb.getDoc(fb.doc(db, "meta", "prophet")); if (pr.exists()) head = `<div class="prophet"><span>👑</span><div><b>Prophet of the Week</b><br><small>${esc(pr.data().username)} · ${pr.data().pts} pts</small></div></div>`; } catch (e) { }
  if (!user) return head + pills + "<p class='text-secondary mt-3'>Log in to see the leaderboards.</p>";
  try {
    const q = lb == "a" ? fb.query(fb.collection(db, "users"), fb.orderBy("points", "desc"), fb.limit(20))
      : fb.query(fb.collection(db, "boards", (lb == "w" ? "week-" + wkey(Date.now()) : "month-" + mkey(Date.now())), "entries"), fb.orderBy("pts", "desc"), fb.limit(20));
    L = (await fb.getDocs(q)).docs.map(d => [d.id, d.data().username, lb == "a" ? d.data().points : d.data().pts]);
  } catch (e) { return head + pills + "<p class='text-secondary mt-3'>Could not load the leaderboard. Try again.</p>"; }
  return head + pills + (L.map((r, i) => `<div class="lbrow ${r[0] == user.uid ? "me" : ""}" data-u="${r[0]}"><span class="rk">${i + 1}</span><span class="av">${esc((r[1] || "?")[0].toUpperCase())}</span><span class="flex-fill">${esc(r[1])}</span><b>${r[2] || 0}</b></div>`).join("") || "<p class='text-secondary mt-3'>No points yet this period. Be the first!</p>");
}
async function openProfile(uid) {
  let d = { username: user ? user.name : "Demo", points: 0 };
  if (live) { try { const s = await fb.getDoc(fb.doc(db, "users", uid)); if (!s.exists()) return; d = s.data(); } catch (e) { return; } }
  const pl = d.played || 0, have = d.badges || [];
  $("#pt").textContent = d.username;
  $("#pb").innerHTML = `<div class="stats">${[["Points", d.points || 0], ["Played", pl], ["Accuracy", pl ? Math.round(100 * (d.correct || 0) / pl) + "%" : "–"], ["Exact scores", d.exact || 0], ["Streak", d.streak || 0], ["Best streak", d.best || 0]].map(([l, v]) => `<div><b>${v}</b><span>${l}</span></div>`).join("")}</div><h3 class="sec">Badges ${have.length}/${Object.keys(BADGE).length}</h3><div class="bgrid">${Object.entries(BADGE).map(([k, b]) => `<div class="bg ${have.includes(k) ? "" : "off"}"><i>${b[0]}</i><b>${b[1]}</b><span>${b[2]}</span></div>`).join("")}</div>`;
  modal("#pm").show();
}
const vp = () => !user ? "<p class='text-secondary mt-3'>Log in to make and view your predictions.</p>" : (Object.values(P).map(p => M.find(m => m.id == p.matchId)).filter(Boolean).map(row).join("") || "<p class='text-secondary mt-3'>No predictions yet. Open a match to make one.</p>");
async function render() {
  if (tab == "h" || tab == "m" || tab == "n" || tab == "f") await Promise.all([N.ensure(), TR.ensure()]);
  $("#view").innerHTML = await ({ m: vm, t: vt, r: vr, p: vp, x: () => T.view(), n: () => N.view(), f: () => TR.view(), v: () => PV.view(), h: () => HOME.view() }[tab])();
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.t == tab));
  const on = document.querySelector("#tabs .active"); if (on && on.scrollIntoView) on.scrollIntoView({ inline: "center", block: "nearest" }); // keep the open tab visible in the scrolling tab bar
}
const ui = () => { $("#authBtn").textContent = user ? "👤 " + user.name : "Log in"; };
const modal = id => bootstrap.Modal.getOrCreateInstance($(id));
let N;
const FOL = initFollow({ live, esc, fmt, fb: () => fb, db: () => db, M: () => M, news: () => N, render: () => render() });
N = initNews({ live, esc, $, fb: () => fb, db: () => db, render: () => render(), follow: FOL, tab: () => tab, go: k => { tab = k; location.hash = Object.keys(HS).find(x => HS[x] == k); render(); window.scrollTo(0, 0); } });
const TR = initTransfers({ live, esc, $, fb: () => fb, db: () => db, render: () => render(), news: N });
const PV = initPreview({ follow: FOL, esc, $, M: () => M, P: () => P, user: () => user, save, render: () => render(), signup: () => { setMode("signup"); modal("#am").show(); }, fmt, mine, gf, rs, h2h, tbl, isDaily });
const HOME = initHome({ follow: FOL, M: () => M, P: () => P, user: () => user, esc, fmt, row, hero, dailyCard, strip, tbl, isDaily, render: () => render(), N, TR });
function route() { const mm = /^#match-(.+)$/.exec(location.hash); if (mm) { PV.set(decodeURIComponent(mm[1])); tab = "v"; } else tab = HS[location.hash.slice(1)] || tab; }
if (/^#match-/.test(location.hash)) route();
window.addEventListener("hashchange", () => { const was = tab, wasId = PV.id(); route(); if (tab != was || PV.id() != wasId) render(); });
const T = initTips({ live, esc, fmt, $, fb: () => fb, db: () => db, user: () => user, M: () => M, modal, render: () => render(), login: () => { setMode("login"); modal("#am").show(); } });

function lines(t) {
  const l = mine(t).slice(0, 5);
  return `<div class="fw-semibold small mt-2">${esc(t)}</div>${l.map(m => { const [g, a] = gf(m, t); return `<div class="fr"><i class="dt ${rs(m, t)}">${rs(m, t)}</i><span>${m.home == t ? "vs " + esc(m.away) : "at " + esc(m.home)}</span><span>${g}–${a}</span></div>`; }).join("") || "<div class='fr'>No results yet</div>"}`;
}
function openM(id) {
  const m = M.find(x => x.id == id), h = h2h(m.home, m.away), w = t => h.filter(x => rs(x, t) == "W").length, open = m.status != "FT" && m.date > Date.now(), p = P[id];
  $("#mt").textContent = `${m.home} v ${m.away}`;
  $("#mb").innerHTML = (m.status == "FT" ? `<div class="fs-3 text-center fw-semibold">${m.hg} – ${m.ag}</div>` : `<div class="text-center text-secondary small mb-2">${m.comp} · ${fmt(m.date)}</div>`) +
    (open ? `<div class="pick d-flex justify-content-center align-items-center gap-2 my-3"><input id="ph" type="number" min="0" max="20" class="form-control" value="${p ? p.h : ""}" aria-label="${esc(m.home)} goals"><span>–</span><input id="pa" type="number" min="0" max="20" class="form-control" value="${p ? p.a : ""}" aria-label="${esc(m.away)} goals"></div><button class="btn btn-accent w-100" id="sv" data-id="${id}">${p ? "Update prediction" : "Save prediction"}</button><div class="small text-danger mt-1" id="pe"></div>${p ? `<a class="btn btn-outline-light w-100 mt-2" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent("My pick: " + m.home + " " + p.h + "–" + p.a + " " + m.away + " on Pitch Prophet. Beat me: " + location.href.split("#")[0])}">Share on WhatsApp</a>` : ""}` : `<p class="small text-secondary text-center">Predictions are closed for this match.</p>`) +
    `<button class="btn btn-outline-light w-100 mt-3" data-pv="${id}">Open the full match preview →</button><h3 class="sec">Form (last 5)</h3>${lines(m.home)}${lines(m.away)}<h3 class="sec">Head to head</h3>` +
    (h.length ? `<div class="small mb-2">${esc(m.home)} ${w(m.home)} wins · ${h.length - w(m.home) - w(m.away)} draws · ${esc(m.away)} ${w(m.away)} wins</div>` + h.slice(0, 5).map(x => `<div class="fr"><span>${new Date(x.date).toLocaleDateString([], { day: "numeric", month: "short", year: "2-digit" })}</span><span>${esc(x.home)} v ${esc(x.away)}</span><span>${x.hg}–${x.ag}</span></div>`).join("") : "<div class='fr'>No previous meetings</div>");
  modal("#mm").show();
}
function setMode(x) {
  mode = x; const s = x == "signup", p = x == "profile";
  $("#un").hidden = $("#agew").hidden = !(s || p);
  $("#em").hidden = $("#pw").hidden = p; $("#em").required = $("#pw").required = !p;
  $("#fp").hidden = s || p; $("#sw").hidden = p; $("#gg").hidden = $("#or").hidden = p;
  $("#at").textContent = p ? "Choose a username" : s ? "Create account" : "Log in";
  $("#go").textContent = p ? "Continue" : s ? "Create account" : "Log in";
  $("#sw").textContent = s ? "Have an account? Log in" : "No account? Sign up";
  $("#pw").autocomplete = s ? "new-password" : "current-password"; $("#ae").textContent = ""; $("#ae").className = "text-danger small";
}

const isG = () => live && auth.currentUser.providerData.some(p => p.providerId == "google.com");
function openAcct() { $("#acn").textContent = user.name; $("#ace").textContent = live ? auth.currentUser.email : "demo mode"; $("#dpw").value = ""; $("#dpw").hidden = isG(); $("#adm").hidden = !user.admin; $("#dme").textContent = ""; modal("#sm").show(); }
async function logout() { if (live) await fb.signOut(auth); else { user = null; P = {}; ui(); render(); } modal("#sm").hide(); }
function dl() {
  const out = { username: user.name, email: live ? auth.currentUser.email : null, predictions: Object.values(P) };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" })); a.download = "pitch-prophet-my-data.json"; a.click();
}
async function del() {
  const pw = $("#dpw").value; if (live && !pw && !isG()) { $("#dme").textContent = "Enter your password to confirm."; return; }
  try {
    if (live) {
      const u = auth.currentUser;
      await (isG() ? fb.reauthenticateWithPopup(u, new fb.GoogleAuthProvider()) : fb.reauthenticateWithCredential(u, fb.EmailAuthProvider.credential(u.email, pw)));
      const s = await fb.getDocs(fb.query(fb.collection(db, "predictions"), fb.where("uid", "==", u.uid)));
      await Promise.all(s.docs.map(d => fb.deleteDoc(d.ref)));
      await Promise.allSettled([...boardKeys().map(k => fb.deleteDoc(fb.doc(db, "boards", k, "entries", u.uid))), fb.deleteDoc(fb.doc(db, "prefs", u.uid))]);
      for (const [col, f] of [["tips", "by"], ["tipLikes", "uid"], ["reports", "by"]]) { const q = await fb.getDocs(fb.query(fb.collection(db, col), fb.where(f, "==", u.uid))); await Promise.allSettled(q.docs.map(d => fb.deleteDoc(d.ref))); }
      await fb.deleteDoc(fb.doc(db, "tipsters", u.uid)).catch(() => { });
      await fb.deleteDoc(fb.doc(db, "users", u.uid));
      await fb.deleteUser(u);
    } else { try { localStorage.removeItem("pp_p"); } catch (e) { } user = null; P = {}; ui(); render(); }
    modal("#sm").hide();
  } catch (x) { $("#dme").textContent = MSG[x.code] || "Could not delete. Check your password and try again."; }
}
document.addEventListener("click", async e => {
  if (await FOL.handle(e)) return;
  if (await HOME.handle(e)) return;
  if (await PV.handle(e)) return;
  if (await N.handle(e)) return;
  if (await TR.handle(e)) return;
  if (await T.handle(e)) return;
  const t = e.target.closest("[data-t]"), r = e.target.closest("[data-id].mrow"), sv = e.target.closest("#sv");
  if (t) { tab = t.dataset.t; location.hash = Object.keys(HS).find(k => HS[k] == tab); render(); }
  else if (sv) {
    const m = M.find(x => x.id == sv.dataset.id), h = parseInt($("#ph").value, 10), a = parseInt($("#pa").value, 10);
    if (!(h >= 0 && a >= 0)) { $("#pe").textContent = "Enter both scores."; return; }
    if (!user) { modal("#mm").hide(); setMode("signup"); modal("#am").show(); return; }
    try { await save(m, h, a); render(); openM(m.id); } catch (x) { $("#pe").textContent = "Could not save. Predictions may have locked."; }
  } else if (e.target.closest("[data-lb]")) { lb = e.target.closest("[data-lb]").dataset.lb; render(); }
  else if (e.target.closest("[data-u]")) openProfile(e.target.closest("[data-u]").dataset.u);
  else if (e.target.closest("#mp")) { modal("#sm").hide(); openProfile(user.uid); }
  else if (e.target.closest("[data-pv]")) { const k = e.target.closest("[data-pv]").dataset.pv; PV.set(k); tab = "v"; location.hash = "match-" + k; modal("#mm").hide(); render(); window.scrollTo(0, 0); }
  else if (r) openM(r.dataset.id);
  else if (e.target.closest("#authBtn")) {
    if (user) openAcct();
    else { setMode("login"); modal("#am").show(); }
  } else if (e.target.closest("#lo")) logout();
  else if (e.target.closest("#dl")) dl();
  else if (e.target.closest("#del")) del();
  else if (e.target.closest("#gg")) {
    if (!live) { $("#ae").textContent = "Google sign-in works on the live site."; return; }
    try { await fb.signInWithPopup(auth, new fb.GoogleAuthProvider()); } catch (x) { $("#ae").textContent = MSG[x.code] || ("Google sign-in failed (" + (x.code || x.message) + "). Try email instead."); }
  } else if (e.target.closest("#join")) { setMode("signup"); modal("#am").show(); }
  else if (e.target.closest("#fp")) {
    const em = $("#em").value.trim(); if (!em) { $("#ae").textContent = "Type your email above first."; return; }
    try { if (live) await fb.sendPasswordResetEmail(auth, em); $("#ae").className = "text-success small"; $("#ae").textContent = "If that email has an account, a reset link is on its way. Check spam too."; }
    catch (x) { $("#ae").textContent = MSG[x.code] || "Could not send the email. Try again."; }
  } else if (e.target.closest("#sw")) setMode(mode == "login" ? "signup" : "login");
});
$("#am").addEventListener("hidden.bs.modal", () => { if (mode == "profile" && pend && live) fb.signOut(auth); });
$("#af").addEventListener("submit", async e => {
  e.preventDefault(); const em = $("#em").value, pw = $("#pw").value, un = $("#un").value.trim(); $("#ae").textContent = ""; $("#ae").className = "text-danger small";
  try {
    if (mode == "profile") {
      if (!$("#age").checked || un.length < 3) throw Error("Choose a username (3+ characters) and confirm you are 18+.");
      await fb.setDoc(fb.doc(db, "users", user.uid), { username: un, points: 0, created: Date.now() });
      user = { uid: user.uid, name: un }; pend = false; await loadP(); ui(); render(); modal("#am").hide(); return;
    }
    if (mode == "signup" && (!$("#age").checked || un.length < 3)) throw Error("Choose a username (3+ characters) and confirm you are 18+.");
    if (live) {
      if (mode == "signup") { busy = true; try { const c = await fb.createUserWithEmailAndPassword(auth, em, pw); await fb.setDoc(fb.doc(db, "users", c.user.uid), { username: un, points: 0, created: Date.now() }); user = { uid: c.user.uid, name: un }; FOL.setUser(c.user.uid); ui(); render(); } finally { busy = false; } }
      else await fb.signInWithEmailAndPassword(auth, em, pw);
    } else { user = { uid: "demo", name: un || "demo" }; await loadP(); ui(); render(); }
    modal("#am").hide();
  } catch (x) { $("#ae").textContent = MSG[x.code] || x.message.replace("Firebase: ", ""); }
});
(async () => {
  if (live) {
    const A = "https://www.gstatic.com/firebasejs/10.14.1/", [a, f, s] = await Promise.all([import(A + "firebase-app.js"), import(A + "firebase-auth.js"), import(A + "firebase-firestore.js")]);
    fb = { ...f, ...s }; db = fb.getFirestore(a.initializeApp(C)); auth = fb.getAuth();
  }
  await load();
  if (live) fb.onAuthStateChanged(auth, async u => {
    if (busy) return;
    user = null; pend = false;
    if (u) {
      const s = await fb.getDoc(fb.doc(db, "users", u.uid));
      user = { uid: u.uid, name: s.exists() ? s.data().username : "", stats: s.exists() ? s.data() : {} };
      if (!s.exists()) { pend = true; setMode("profile"); modal("#am").show(); }
      else { user.admin = (await fb.getDoc(fb.doc(db, "admins", u.uid))).exists(); modal("#am").hide(); }
    }
    await FOL.setUser(user && !pend ? user.uid : null);
    await loadP(); ui(); render();
  });
  else { await loadP(); ui(); render(); }
})();
