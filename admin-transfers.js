// Admin Transfer Centre module: add, re-label and remove transfer entries. Every entry needs a named source and link.
import { TYPES } from "./transfers.js";
export function clean(f) {
  const t = v => String(v || "").trim();
  const o = { type: t(f.type), player: t(f.player).slice(0, 60), from: t(f.from).slice(0, 60), to: t(f.to).slice(0, 60), fee: t(f.fee).slice(0, 40), source: t(f.source).slice(0, 60), url: t(f.url), note: t(f.note).slice(0, 200) };
  if (!Object.keys(TYPES).includes(o.type)) return { error: "Choose a transfer type." };
  if (o.player.length < 2) return { error: "Enter the player's name." };
  if (!o.from && !o.to) return { error: "Enter at least one club." };
  if (!o.source) return { error: "Enter the source (publisher or club)." };
  if (!/^https:\/\/\S+$/i.test(o.url)) return { error: "Enter the source link starting with https://. Every entry needs a source." };
  return { ok: o };
}
export function adminTransfers(c) {
  const { s, db, $, esc, fmt } = c;
  const g = (col, ...q) => s.getDocs(s.query(s.collection(db, col), ...q));
  const opts = sel => Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${sel == k ? "selected" : ""}>${v[0]} ${v[1]}</option>`).join("");
  const toItem = x => ({ id: x.id, ty: x.type, p: x.player, f: x.from, t: x.to, fee: x.fee || "", s: x.source, u: x.url, n: x.note || "", d: x.date });
  async function rebuild() {
    const items = (await g("transfers", s.orderBy("date", "desc"), s.limit(120))).docs.map(d => toItem({ id: d.id, ...d.data() }));
    await s.setDoc(s.doc(db, "meta", "transferFeed"), { items, at: Date.now() });
  }
  let heads = [];
  async function load() {
    const [tr, nw] = await Promise.all([g("transfers", s.orderBy("date", "desc"), s.limit(40)), g("news", s.orderBy("publishedAt", "desc"), s.limit(80))]);
    heads = nw.docs.map(d => d.data()).filter(n => (n.cats || [n.cat]).includes("Transfer News") && n.status == "published").slice(0, 12);
    $("#twrap").innerHTML = `<details class="mb-3" open><summary class="small">Add a transfer</summary><div class="d-grid gap-2 mt-2">
<p class="small text-secondary mb-0">Confirmed, Loan deal and Departure are for transfers announced by the club or league. Use Rumour or Linked for anything else. Every entry needs a source.</p>
${heads.length ? `<select id="t-h" class="form-select form-select-sm"><option value="">Fill the source from a transfer headline…</option>${heads.map((n, i) => `<option value="${i}">${esc(n.title.slice(0, 70))} (${esc(n.source)})</option>`).join("")}</select>` : ""}
<select id="t-ty" class="form-select form-select-sm">${opts("rumour")}</select>
<input id="t-p" class="form-control form-control-sm" placeholder="Player name"><div class="d-flex gap-2"><input id="t-f" class="form-control form-control-sm" placeholder="From club"><input id="t-t" class="form-control form-control-sm" placeholder="To club"></div>
<input id="t-fee" class="form-control form-control-sm" placeholder="Fee, if reported (optional)"><input id="t-s" class="form-control form-control-sm" placeholder="Source name (e.g. BBC Sport or the club)"><input id="t-u" class="form-control form-control-sm" placeholder="Source link (https://…)"><input id="t-n" class="form-control form-control-sm" placeholder="Your own short note (optional)"><button class="btn btn-sm btn-accent" data-tr="add">Publish transfer</button></div></details>
${tr.docs.map(d => { const x = d.data(); return `<div class="card bg-transparent p-2 mb-2" data-tid="${d.id}"><div class="small text-secondary">${fmt(x.date)} · ${esc(x.source)}</div><div><b>${esc(x.player)}</b> · ${esc(x.from || "?")} → ${esc(x.to || "?")}${x.fee ? " · " + esc(x.fee) : ""}</div><div class="d-flex gap-1 mt-1 flex-wrap"><select class="form-select form-select-sm w-auto" data-ty>${opts(x.type)}</select><button class="btn btn-sm btn-accent" data-tr="save" data-old="${esc(x.type)}">Save label</button><button class="btn btn-sm btn-outline-danger" data-tr="del">Delete</button></div></div>`; }).join("") || "<p class='small text-secondary'>No transfers yet.</p>"}`;
  }
  document.addEventListener("change", e => {
    if (e.target.id != "t-h" || e.target.value === "") return;
    const n = heads[+e.target.value]; if (!n) return; $("#t-s").value = n.source || ""; $("#t-u").value = n.url || ""; if (!$("#t-p").value) $("#t-n").value = "";
  });
  document.addEventListener("click", async e => {
    const b = e.target.closest("button[data-tr]"); if (!b) return;
    try {
      if (b.dataset.tr == "add") {
        const r = clean({ type: $("#t-ty").value, player: $("#t-p").value, from: $("#t-f").value, to: $("#t-t").value, fee: $("#t-fee").value, source: $("#t-s").value, url: $("#t-u").value, note: $("#t-n").value });
        if (r.error) { c.msg(r.error); return; }
        const now = Date.now(); await s.setDoc(s.doc(db, "transfers", "x" + now.toString(36)), { ...r.ok, date: now, at: now });
      } else {
        const card = b.closest("[data-tid]"), ref = s.doc(db, "transfers", card.dataset.tid);
        if (b.dataset.tr == "save") { const ty = card.querySelector("[data-ty]").value; await s.updateDoc(ref, ty == "confirmed" && b.dataset.old != "confirmed" ? { type: ty, date: Date.now() } : { type: ty }); }
        else if (b.dataset.tr == "del") { if (!confirm("Delete this transfer?")) return; await s.deleteDoc(ref); }
      }
      await rebuild(); c.msg("Transfers updated."); load();
    } catch (x) { c.msg("Error: " + x.message); }
  });
  return { load, rebuild };
}
