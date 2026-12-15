// Admin News module: review collected headlines, edit, publish, mark breaking or featured, manage sources, check status.
import { CATS } from "./news.js";
export function adminNews(c) {
  const { s, db, $, esc, fmt } = c;
  const g = (col, ...q) => s.getDocs(q.length ? s.query(s.collection(db, col), ...q) : s.collection(db, col));
  const bt = (cls, a, t) => `<button class="btn btn-sm ${cls}" ${a}>${t}</button>`;
  const doms = v => String(v || "").split("\n").map(x => x.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean);
  const toItem = x => ({ id: x.id, t: x.title, u: x.url, d: x.source, p: x.publishedAt, c: x.cat, cs: x.cats || [x.cat], b: !!x.breaking, f: !!x.featured, ...(x.note ? { n: x.note } : {}) }); // same shape as sync.mjs
  async function rebuild() {
    const items = (await g("news", s.orderBy("publishedAt", "desc"), s.limit(300))).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.status === "published").slice(0, 120).map(toItem);
    await s.setDoc(s.doc(db, "meta", "newsFeed"), { items, at: Date.now() });
  }
  const row = n => `<div class="card bg-transparent p-2 mb-2" data-nid="${n.id}"><div class="small text-secondary">${esc(n.source)} · ${fmt(n.publishedAt)} · ${esc(n.status)}${n.breaking ? " · 🔴 breaking" : ""}${n.featured ? " · ⭐ featured" : ""}${n.auto ? "" : " · added by hand"}</div>
<input class="form-control form-control-sm my-1" data-f="title" value="${esc(n.title)}" aria-label="Headline"><input class="form-control form-control-sm mb-1" data-f="note" placeholder="Your own short note (optional, shown under the headline)" value="${esc(n.note || "")}" aria-label="Note">
<div class="d-flex gap-1 flex-wrap"><select class="form-select form-select-sm w-auto" data-f="cat" aria-label="Category">${CATS.map(k => `<option ${n.cat == k ? "selected" : ""}>${esc(k)}</option>`).join("")}</select>
${bt("btn-accent", 'data-n="save"', "Save")}${n.status == "published" ? bt("btn-outline-light", 'data-n="unpub"', "Unpublish") : bt("btn-accent", 'data-n="pub"', "Publish")}${bt("btn-outline-warning", `data-n="brk" data-v="${n.breaking ? 0 : 1}"`, n.breaking ? "Clear breaking" : "Mark breaking")}${bt("btn-outline-warning", `data-n="feat" data-v="${n.featured ? 0 : 1}"`, n.featured ? "Unfeature" : "Feature")}${bt("btn-outline-danger", 'data-n="del"', "Delete")}<a class="btn btn-sm btn-outline-light" href="${/^https?:\/\//.test(n.url) ? esc(n.url) : "#"}" target="_blank" rel="noopener">Open</a></div></div>`;
  async function load() {
    const [cs, ss] = await Promise.all([s.getDoc(s.doc(db, "newsConfig", "main")), s.getDoc(s.doc(db, "meta", "newsStatus"))]), cfg = cs.exists() ? cs.data() : {}, st = ss.exists() ? ss.data() : null;
    const all = (await g("news", s.orderBy("publishedAt", "desc"), s.limit(80))).docs.map(d => ({ id: d.id, ...d.data() })), pend = all.filter(n => n.status == "pending"), rest = all.filter(n => n.status != "pending").slice(0, 40);
    $("#nwrap").innerHTML = `<div class="small ${st && st.error ? "text-warning" : "text-secondary"} mb-2">${st ? `Last collection: ${fmt(st.at)} · ${st.paused ? "paused" : st.ok ? "OK" : "problem"} · fetched ${st.fetched} · added ${st.added} · waiting for approval ${pend.length}${st.error ? "<br>Problem: " + esc(st.error) : ""}` : "No collection has run yet. Run the sync from GitHub Actions."}</div>
<details class="mb-3"><summary class="small">Sources and settings</summary><div class="d-grid gap-2 mt-2">
<label class="form-check small"><input type="checkbox" class="form-check-input" id="n-auto" ${cfg.autoPublish === false ? "" : "checked"}> Publish collected headlines automatically (untick to approve each one)</label>
<label class="form-check small"><input type="checkbox" class="form-check-input" id="n-pause" ${cfg.paused ? "checked" : ""}> Pause collection</label>
<label class="small text-secondary">Allowed publisher domains, one per line. Leave empty to use the built-in trusted list (BBC Sport, Sky Sports, The Guardian, ESPN, Goal, KickOff, SuperSport, News24 and others).</label><textarea id="n-dom" rows="4" class="form-control form-control-sm">${esc((cfg.domains || []).join("\n"))}</textarea>
<button class="btn btn-sm btn-accent" data-n="cfg">Save settings</button></div></details>
<details class="mb-3"><summary class="small">Add an article by hand</summary><div class="d-grid gap-2 mt-2"><input id="m-t" class="form-control form-control-sm" placeholder="Headline"><input id="m-u" class="form-control form-control-sm" placeholder="Link to the original article (https://…)"><input id="m-p" class="form-control form-control-sm" placeholder="Publisher name"><select id="m-c" class="form-select form-select-sm">${CATS.map(k => `<option>${esc(k)}</option>`).join("")}</select><input id="m-s" class="form-control form-control-sm" placeholder="Your own short note (optional)"><button class="btn btn-sm btn-accent" data-n="add">Publish article</button></div></details>
${pend.length ? `<h4 class="fs-6">Waiting for approval (${pend.length})</h4>${pend.map(row).join("")}<h4 class="fs-6 mt-3">Recent</h4>` : ""}${rest.map(row).join("") || "<p class='small text-secondary'>No news yet.</p>"}`;
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button[data-n]"); if (!b) return;
    const k = b.dataset.n, card = b.closest("[data-nid]"), id = card && card.dataset.nid, f = n => card.querySelector(`[data-f="${n}"]`).value, ref = () => s.doc(db, "news", id);
    try {
      if (k == "cfg") { await s.setDoc(s.doc(db, "newsConfig", "main"), { autoPublish: $("#n-auto").checked, paused: $("#n-pause").checked, domains: doms($("#n-dom").value) }, { merge: true }); c.msg("News settings saved. They apply on the next sync."); load(); return; }
      if (k == "add") {
        const t = $("#m-t").value.trim(), u = $("#m-u").value.trim(), p = $("#m-p").value.trim();
        if (t.length < 8 || !/^https?:\/\//i.test(u) || !p) { c.msg("Enter a headline, a link starting with https:// and the publisher name."); return; }
        const now = Date.now(), cat = $("#m-c").value;
        await s.setDoc(s.doc(db, "news", "m" + now.toString(36)), { title: t.slice(0, 220), url: u, source: p, domain: new URL(u).hostname.replace(/^www\./, ""), publishedAt: now, cat, cats: [cat], status: "published", breaking: false, featured: false, auto: false, at: now, ...($("#m-s").value.trim() ? { note: $("#m-s").value.trim().slice(0, 300) } : {}) });
      } else if (k == "save") { const cat = f("cat"), note = f("note").trim().slice(0, 300); await s.updateDoc(ref(), { title: f("title").trim().slice(0, 220), cat, cats: [cat], note }); }
      else if (k == "pub") await s.updateDoc(ref(), { status: "published" });
      else if (k == "unpub") await s.updateDoc(ref(), { status: "unpublished" });
      else if (k == "brk") await s.updateDoc(ref(), { breaking: b.dataset.v == "1" });
      else if (k == "feat") await s.updateDoc(ref(), { featured: b.dataset.v == "1" });
      else if (k == "del") { if (!confirm("Delete this article?")) return; await s.deleteDoc(ref()); }
      else return;
      await rebuild(); c.msg("News updated."); load();
    } catch (x) { c.msg("Error: " + x.message); }
  });
  return { load, rebuild };
}
