// Admin News module: review collected headlines, edit, publish, mark breaking or featured, manage sources, check status.
import { CATS } from "./news.js";
export function adminNews(c) {
  const { s, db, $, esc, fmt } = c;
  const g = (col, ...q) => s.getDocs(q.length ? s.query(s.collection(db, col), ...q) : s.collection(db, col));
  const CT = CATS.filter(([k]) => k != "all" && k != "breaking");
  const bt = (cls, a, t) => `<button class="btn btn-sm ${cls}" ${a}>${t}</button>`;
  const lines = v => String(v || "").split("\n").map(x => x.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean);
  async function rebuild() {
    const items = (await g("news", s.where("added", ">", Date.now() - 7 * 864e5))).docs.map(d => ({ id: d.id, ...d.data() })).filter(n => n.status === "published").sort((a, b) => b.seen - a.seen).slice(0, 120)
      .map(n => ({ id: n.id, t: n.title, u: n.url, d: n.domain, p: n.publisher, c: n.cat, s: n.seen, b: !!n.breaking, f: !!n.featured, m: n.summary || "", a: !!n.auto }));
    await s.setDoc(s.doc(db, "meta", "newsFeed"), { items, at: Date.now() });
  }
  const row = n => `<div class="card bg-transparent p-2 mb-2" data-nid="${n.id}"><div class="small text-secondary">${esc(n.publisher)} · ${fmt(n.seen)} · ${n.status}${n.breaking ? " · 🔴 breaking" : ""}${n.featured ? " · ⭐ featured" : ""}${n.auto ? "" : " · manual"}</div>
<input class="form-control form-control-sm my-1" data-f="title" value="${esc(n.title)}" aria-label="Headline"><input class="form-control form-control-sm mb-1" data-f="summary" placeholder="Your own short summary (optional)" value="${esc(n.summary || "")}" aria-label="Summary">
<div class="d-flex gap-1 flex-wrap"><select class="form-select form-select-sm w-auto" data-f="cat" aria-label="Category">${CT.map(([k, l]) => `<option value="${k}" ${n.cat == k ? "selected" : ""}>${l}</option>`).join("")}</select>
${bt("btn-accent", 'data-n="save"', "Save")}${n.status == "published" ? bt("btn-outline-light", 'data-n="unpub"', "Unpublish") : bt("btn-accent", 'data-n="pub"', "Publish")}${bt("btn-outline-warning", 'data-n="brk"', n.breaking ? "Clear breaking" : "Mark breaking")}${bt("btn-outline-warning", 'data-n="feat"', n.featured ? "Unfeature" : "Feature")}${bt("btn-outline-danger", 'data-n="del"', "Delete")}<a class="btn btn-sm btn-outline-light" href="${/^https?:\/\//.test(n.url) ? esc(n.url) : "#"}" target="_blank" rel="noopener">Open</a></div></div>`;
  async function load() {
    const [cs, ss] = await Promise.all([s.getDoc(s.doc(db, "newsConfig", "main")), s.getDoc(s.doc(db, "newsConfig", "status"))]), cfg = cs.exists() ? cs.data() : {}, st = ss.exists() ? ss.data() : null;
    const all = (await g("news", s.where("added", ">", Date.now() - 7 * 864e5))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.seen - a.seen);
    const pend = all.filter(n => n.status == "pending"), rest = all.filter(n => n.status != "pending").slice(0, 40);
    $("#nwrap").innerHTML = `<div class="small ${st && st.errors && st.errors.length ? "text-warning" : "text-secondary"} mb-2">${st ? `Last collection: ${fmt(st.at)} · fetched ${st.fetched} · added ${st.added} · waiting for approval ${pend.length}${st.errors && st.errors.length ? "<br>Problems: " + esc(st.errors.join(" | ")) : ""}` : "No collection has run yet. Run the sync from GitHub Actions."}</div>
<details class="mb-3"><summary class="small">Sources and settings</summary><div class="d-grid gap-2 mt-2">
<label class="form-check small"><input type="checkbox" class="form-check-input" id="n-auto" ${cfg.auto === false ? "" : "checked"}> Publish collected headlines automatically (untick to approve each one)</label>
<label class="form-check small"><input type="checkbox" class="form-check-input" id="n-pause" ${cfg.paused ? "checked" : ""}> Pause collection</label>
<label class="small text-secondary">Allowed publisher domains, one per line. Leave empty to use the built-in trusted list.</label><textarea id="n-dom" rows="4" class="form-control form-control-sm">${esc((cfg.domains || []).join("\n"))}</textarea>
${st && st.allowed ? `<div class="small text-secondary">Built-in list in use: ${esc(st.allowed.join(", "))}</div>` : ""}
<label class="small text-secondary">Blocked domains, one per line</label><textarea id="n-blk" rows="2" class="form-control form-control-sm">${esc((cfg.blocked || []).join("\n"))}</textarea>
<button class="btn btn-sm btn-accent" data-n="cfg">Save settings</button></div></details>
<details class="mb-3"><summary class="small">Add an article by hand</summary><div class="d-grid gap-2 mt-2"><input id="m-t" class="form-control form-control-sm" placeholder="Headline"><input id="m-u" class="form-control form-control-sm" placeholder="Link to the original article (https://…)"><input id="m-p" class="form-control form-control-sm" placeholder="Publisher name"><select id="m-c" class="form-select form-select-sm">${CT.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select><input id="m-s" class="form-control form-control-sm" placeholder="Your own short summary (optional)"><button class="btn btn-sm btn-accent" data-n="add">Publish article</button></div></details>
${pend.length ? `<h4 class="fs-6">Waiting for approval (${pend.length})</h4>${pend.map(row).join("")}<h4 class="fs-6 mt-3">Recent</h4>` : ""}${rest.map(row).join("") || "<p class='small text-secondary'>No news yet.</p>"}`;
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button[data-n]"); if (!b) return;
    const k = b.dataset.n, card = b.closest("[data-nid]"), id = card && card.dataset.nid, f = n => card.querySelector(`[data-f="${n}"]`).value;
    try {
      if (k == "cfg") { await s.setDoc(s.doc(db, "newsConfig", "main"), { auto: $("#n-auto").checked, paused: $("#n-pause").checked, domains: lines($("#n-dom").value), blocked: lines($("#n-blk").value) }); c.msg("News settings saved."); load(); return; }
      if (k == "add") {
        const t = $("#m-t").value.trim(), u = $("#m-u").value.trim(), p = $("#m-p").value.trim();
        if (t.length < 8 || !/^https?:\/\//i.test(u) || !p) { c.msg("Enter a headline, a link starting with https:// and the publisher name."); return; }
        const now = Date.now(), host = new URL(u).hostname.replace(/^www\./, "");
        await s.setDoc(s.doc(db, "news", "m" + now.toString(36)), { title: t.slice(0, 200), url: u, domain: host, publisher: p, cat: $("#m-c").value, seen: now, added: now, day: new Date(now + 72e5).toISOString().slice(0, 10), tkey: t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70), status: "published", breaking: false, featured: false, summary: $("#m-s").value.trim().slice(0, 300), auto: false });
      } else if (k == "save") await s.updateDoc(s.doc(db, "news", id), { title: f("title").trim().slice(0, 200), summary: f("summary").trim().slice(0, 300), cat: f("cat") });
      else if (k == "pub") await s.updateDoc(s.doc(db, "news", id), { status: "published" });
      else if (k == "unpub") await s.updateDoc(s.doc(db, "news", id), { status: "unpublished" });
      else if (k == "brk") await s.updateDoc(s.doc(db, "news", id), { breaking: !/Clear/.test(b.textContent) });
      else if (k == "feat") await s.updateDoc(s.doc(db, "news", id), { featured: !/Unfeature/.test(b.textContent) });
      else if (k == "del") { if (!confirm("Delete this article?")) return; await s.deleteDoc(s.doc(db, "news", id)); }
      else return;
      await rebuild(); c.msg("News updated."); load();
    } catch (x) { c.msg("Error: " + x.message); }
  });
  return { load, rebuild };
}
