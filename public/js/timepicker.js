/* Exact-time picker.
   Desktop: type hour, minute and AM/PM (auto-advance, arrow keys, validation).
   Touch:   tap the field -> Hour -> Minute sheet, or "Type digits" with a numeric keypad.
   Value is kept as 24-hour "HH:mm" in the field's data-v and shown as "h:mm AM/PM".
   getT() converts it to decimal hours (9:10 -> 9.1667), the format the blocks table already stores. */
const $ = (s, r = document) => r.querySelector(s);
const pad = n => String(n).padStart(2, "0");
const to12 = v => { const [H, M] = v.split(":").map(Number); return { h: H % 12 || 12, m: M, pm: H >= 12 }; };
const to24 = (h, m, pm) => `${pad((h % 12) + (pm ? 12 : 0))}:${pad(m)}`;
const show = v => { const t = to12(v); return `${t.h}:${pad(t.m)} ${t.pm ? "PM" : "AM"}`; };
const fromHours = h => { const t = Math.round(h * 60); return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };

export const timeField = (id, text, hours) => {
  const v = fromHours(hours), t = to12(v);
  return `<div class="tp" id="${id}" data-v="${v}" role="group" aria-label="${text}">
  <div class="tp-d"><input id="${id}h" class="tp-h" inputmode="numeric" autocomplete="off" maxlength="2" aria-label="${text} hour" value="${t.h}"><b aria-hidden="true">:</b><input class="tp-n" inputmode="numeric" autocomplete="off" maxlength="2" aria-label="${text} minute" value="${pad(t.m)}"><button type="button" class="tp-ap" aria-label="${text} AM or PM">${t.pm ? "PM" : "AM"}</button></div>
  <button type="button" class="tp-t" aria-haspopup="dialog">${show(v)}</button></div>`;
};
export const getHM = id => $("#" + id)?.dataset.v || "";                       // "HH:mm", or "" when invalid
export const getT = id => { const v = getHM(id); if (!v) return NaN; const [H, M] = v.split(":").map(Number); return Math.round((H + M / 60) * 1e4) / 1e4; };
export const setT = (id, hours) => { const f = $("#" + id); if (f) setV(f, fromHours(hours)); };

function setV(f, v) {
  f.dataset.v = v; f.classList.remove("bad"); f.querySelectorAll("input").forEach(i => i.setAttribute("aria-invalid", "false"));
  const t = to12(v);
  $(".tp-h", f).value = t.h; $(".tp-n", f).value = pad(t.m); $(".tp-ap", f).textContent = t.pm ? "PM" : "AM"; $(".tp-t", f).textContent = show(v);
}
function read(f, tidy) {                       // typed boxes -> data-v; tidy = also reformat the boxes
  const hs = $(".tp-h", f).value, ms = $(".tp-n", f).value, pm = $(".tp-ap", f).textContent === "PM", h = +hs, m = ms === "" ? 0 : +ms;
  const ok = hs !== "" && h >= 1 && h <= 12 && m <= 59;
  if (ok) { if (tidy) setV(f, to24(h, m, pm)); else { f.dataset.v = to24(h, m, pm); f.classList.remove("bad"); } }
  else { f.dataset.v = ""; if (tidy) f.classList.add("bad"); }
  if (tidy && !ok) f.querySelectorAll("input").forEach(i => i.setAttribute("aria-invalid", "true"));
  return ok;
}

/* ---- Desktop typing ---- */
document.addEventListener("input", e => {
  const i = e.target, f = i.closest?.(".tp"); if (!f || !i.matches(".tp-h,.tp-n")) return;
  const raw = i.value;
  if (/[ap]/i.test(raw)) $(".tp-ap", f).textContent = /p/i.test(raw) ? "PM" : "AM";
  i.value = raw.replace(/\D/g, "").slice(0, 2);
  if (i.matches(".tp-h") && i.value && (i.value.length === 2 || +i.value > 1)) $(".tp-n", f).focus();
  else if (i.matches(".tp-n") && i.value) {
    if (+i.value[0] > 5) i.value = "0" + i.value[0];           // "7" can only mean 07
    if (i.value.length === 2) $(".tp-ap", f).focus();
  }
  read(f, false);
});
document.addEventListener("focusin", e => { if (e.target.matches?.(".tp-h,.tp-n")) e.target.select(); });
document.addEventListener("focusout", e => { const f = e.target.closest?.(".tp"); if (f && !f.contains(e.relatedTarget)) read(f, true); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && SH) { e.preventDefault(); closeSheet(); return; }
  const i = e.target, f = i.closest?.(".tp"); if (!f || i.matches(".tp-t")) return;
  const ap = $(".tp-ap", f);
  if (/^[ap]$/i.test(e.key)) { e.preventDefault(); ap.textContent = e.key.toLowerCase() === "p" ? "PM" : "AM"; read(f, false); return; }
  if (i === ap) { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); ap.click(); } else if (e.key === "Backspace") $(".tp-n", f).focus(); return; }
  if (i.matches(".tp-h") && [":", ".", " "].includes(e.key)) { e.preventDefault(); $(".tp-n", f).focus(); }
  else if (i.matches(".tp-n") && e.key === "Backspace" && !i.value) $(".tp-h", f).focus();
  else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault(); const d = e.key === "ArrowUp" ? 1 : -1, isH = i.matches(".tp-h"); let n = +i.value || (isH ? 12 : 0);
    n = isH ? ((n - 1 + d + 12) % 12) + 1 : (n + d * (e.shiftKey ? 5 : 1) + 60) % 60;
    i.value = isH ? n : pad(n); read(f, false);
  }
});
document.addEventListener("click", e => {
  const ap = e.target.closest?.(".tp-ap"); if (ap) { ap.textContent = ap.textContent === "AM" ? "PM" : "AM"; read(ap.closest(".tp"), false); return; }
  const tb = e.target.closest?.(".tp-t"); if (tb) { openSheet(tb.closest(".tp")); return; }
  if (e.target.classList?.contains("tps")) { closeSheet(); return; }
  const a = e.target.closest?.("[data-tps]"); if (a && SH) sheetAct(a.dataset.tps, a.dataset.n);
});

/* ---- Touch sheet: Hour -> Minute, or type digits ---- */
let SH = null;
function openSheet(f) {
  closeSheet(); const t = to12(f.dataset.v || "09:00");
  SH = { f, h: t.h, m: t.m, pm: t.pm, step: "h", keys: false, el: document.createElement("div") };
  SH.el.className = "tps";
  SH.el.innerHTML = `<div class="tps-p" role="dialog" aria-label="${f.getAttribute("aria-label")}" tabindex="-1">
    <div class="tps-h"><button type="button" class="tps-s" data-tps="step" data-n="h"></button><b>:</b><button type="button" class="tps-s" data-tps="step" data-n="m"></button>
    <div class="tps-ap"><button type="button" data-tps="ap" data-n="AM">AM</button><button type="button" data-tps="ap" data-n="PM">PM</button></div></div>
    <div class="tps-body"></div><p class="tps-e" role="alert" hidden></p>
    <div class="acts"><button type="button" class="cta ghost" data-tps="close">Cancel</button><button type="button" class="cta" data-tps="done">Done</button></div></div>`;
  (f.closest("dialog") || document.body).appendChild(SH.el); drawSheet(); $(".tps-p", SH.el).focus();
}
function closeSheet(refocus = true) { if (!SH) return; const f = SH.f; SH.el.remove(); SH = null; if (refocus) $(".tp-t", f)?.focus(); }
function drawSheet() {
  const s = SH, el = s.el, num = (n, on, extra = "") => `<button type="button" class="${on ? "on" : ""}" data-tps="pick" data-n="${n}" ${extra}>${s.step === "h" ? n : pad(n)}</button>`;
  const sh = $("[data-n=h]", el), sm = $("[data-n=m]", el);
  sh.textContent = s.h; sm.textContent = pad(s.m); sh.classList.toggle("on", !s.keys && s.step === "h"); sm.classList.toggle("on", !s.keys && s.step === "m");
  el.querySelectorAll("[data-tps=ap]").forEach(b => b.classList.toggle("on", (b.dataset.n === "PM") === s.pm));
  $(".tps-e", el).hidden = true;
  $(".tps-body", el).innerHTML = s.keys
    ? `<input class="tps-k" inputmode="numeric" autocomplete="off" maxlength="4" aria-label="Type the time as digits" placeholder="e.g. 905"><button type="button" class="lnk" data-tps="keys">Pick with buttons instead</button>`
    : `<div class="tps-g">${s.step === "h" ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => num(n, n === s.h)).join("") : Array.from({ length: 12 }, (_, i) => num(i * 5, i * 5 === s.m)).join("")}</div>
      ${s.step === "m" ? `<div class="tps-f"><button type="button" data-tps="nudge" data-n="-1" aria-label="One minute earlier">−</button><span>Exact minute <b>${pad(s.m)}</b></span><button type="button" data-tps="nudge" data-n="1" aria-label="One minute later">+</button></div>` : ""}
      <button type="button" class="lnk" data-tps="keys">Type digits instead</button>`;
  if (s.keys) $(".tps-k", el).focus();
}
function sheetAct(a, n) {
  const s = SH;
  if (a === "close") closeSheet();
  else if (a === "step") { s.step = n; s.keys = false; drawSheet(); }
  else if (a === "ap") { s.pm = n === "PM"; drawSheet(); }
  else if (a === "keys") { s.keys = !s.keys; drawSheet(); }
  else if (a === "pick") { if (s.step === "h") { s.h = +n; s.step = "m"; } else s.m = +n; drawSheet(); }
  else if (a === "nudge") { s.m = (s.m + +n + 60) % 60; drawSheet(); }
  else if (a === "done") {
    if (s.keys && !typed()) return;
    setV(s.f, to24(s.h, s.m, s.pm)); closeSheet();
  }
}
function typed() {                              // "905" -> 9:05, "1230" -> 12:30, "14" -> 2:00 PM
  const s = SH, d = $(".tps-k", s.el).value.replace(/\D/g, ""), err = $(".tps-e", s.el);
  let h = d.length <= 2 ? +d : +d.slice(0, d.length - 2), m = d.length <= 2 ? 0 : +d.slice(-2), pm = s.pm;
  if (!d || m > 59 || h > 23 || h === 0 && d.length <= 2) { err.textContent = "Enter a time like 905 or 1230."; err.hidden = false; return false; }
  if (h > 12) { h -= 12; pm = true; }
  s.h = h; s.m = m; s.pm = pm; return true;
}
document.addEventListener("input", e => {       // live preview while typing digits
  if (!SH || !e.target.matches?.(".tps-k")) return;
  e.target.value = e.target.value.replace(/\D/g, "");
  const err = $(".tps-e", SH.el); err.hidden = true;
  const d = e.target.value; if (!d) return;
  const h = d.length <= 2 ? +d : +d.slice(0, d.length - 2), m = d.length <= 2 ? 0 : +d.slice(-2);
  if (h >= 1 && h <= 23 && m <= 59) { SH.h = h > 12 ? h - 12 : h; SH.m = m; if (h > 12) SH.pm = true; $("[data-n=h]", SH.el).textContent = SH.h; $("[data-n=m]", SH.el).textContent = pad(SH.m); SH.el.querySelectorAll("[data-tps=ap]").forEach(b => b.classList.toggle("on", (b.dataset.n === "PM") === SH.pm)); }
});

/* ---- Styles (kept here so they work regardless of styles.css) ---- */
const css = document.createElement("style");
css.textContent = `
<<<<<<< HEAD
.tp-d{display:flex;align-items:center;gap:2px;min-height:48px;padding:0 6px 0 12px;border:1.5px solid transparent;border-radius:24px;background:#F1F3F9}
.tp-d:focus-within{outline:2px solid var(--ind);outline-offset:2px}
.tp .tp-d input{width:34px;min-height:38px;padding:0;border-radius:12px;background:transparent;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}
.tp .tp-d input:focus-visible{outline:0;background:#E8EBFD}
.tp-d b{color:var(--mut)}
.tp-ap{margin-left:auto;min-height:36px;padding:0 14px;border:0;border-radius:18px;background:#E8EBFD;color:#3E4DD0;font-weight:600;cursor:pointer}
.tp.bad .tp-d{border-color:#EF6B6B;background:#FDE0E0}
.tp-t{display:none;width:100%;min-height:48px;padding:0 18px;border:0;border-radius:24px;background:#F1F3F9;text-align:left;font-weight:600;cursor:pointer}
@media (hover:none),(pointer:coarse),(max-width:600px){.tp-d{display:none}.tp-t{display:block}}
.two>div{min-width:0}\ndialog:has(.tp){width:min(420px,92vw)}\n.tps{position:fixed;inset:0;z-index:20;display:flex;align-items:flex-end;justify-content:center;background:rgba(31,36,51,.4)}
.tps-p{width:min(420px,100%);padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));border-radius:22px 22px 0 0;background:#fff;box-shadow:0 -10px 40px rgba(30,40,90,.25);outline:0}
.tps-h{display:flex;align-items:center;gap:6px}
.tps-h b{font-size:34px;color:var(--mut)}
.tps-s{flex:1;min-height:64px;border:0;border-radius:18px;background:#F1F3F9;font-size:36px;font-weight:600;font-variant-numeric:tabular-nums;cursor:pointer}
.tps-s.on,.tps-ap .on{background:#E8EBFD;color:#3E4DD0}
.tps-ap{display:flex;flex-direction:column;gap:4px;margin-left:6px}
.tps-ap button{min-height:30px;padding:0 12px;border:0;border-radius:15px;background:#F1F3F9;font-weight:600}
.tps-g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:16px 0 10px}
.tps-g button{min-height:56px;border:0;border-radius:28px;background:#F1F3F9;font-size:18px;font-weight:600;cursor:pointer}
.tps-g .on{background:var(--ind);color:#fff}
.tps-f{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;font-weight:600}
.tps-f button{width:52px;min-height:48px;border:0;border-radius:24px;background:#E8EBFD;color:#3E4DD0;font-size:22px;font-weight:600}
.tps-k{margin:16px 0 8px;font-size:22px;text-align:center;letter-spacing:.1em}
.tps .lnk{display:block;margin:6px auto 0;border:0;background:none;color:#3E4DD0;font-weight:600;text-decoration:underline;cursor:pointer}
.tps-e{margin:8px 0 0;padding:8px 12px;border-radius:12px;background:#FDE0E0;color:#A62F2F;font-weight:500}
=======
.tp-d{display:flex;align-items:center;gap:2px;min-height:48px;padding:0 6px 0 12px;border:1.5px solid transparent;border-radius:24px;background:var(--chip2)}
.tp-d:focus-within{outline:2px solid var(--ind);outline-offset:2px}
.tp .tp-d input{width:34px;min-height:38px;padding:0;border-radius:12px;background:transparent;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}
.tp .tp-d input:focus-visible{outline:0;background:var(--soft)}
.tp-d b{color:var(--mut)}
.tp-ap{margin-left:auto;min-height:36px;padding:0 14px;border:0;border-radius:18px;background:var(--soft);color:var(--soft-ink);font-weight:600;cursor:pointer}
.tp.bad .tp-d{border-color:var(--bad);background:var(--err-bg)}
.tp-t{display:none;width:100%;min-height:48px;padding:0 18px;border:0;border-radius:24px;background:var(--chip2);text-align:left;font-weight:600;cursor:pointer}
@media (hover:none),(pointer:coarse),(max-width:600px){.tp-d{display:none}.tp-t{display:block}}
.two>div{min-width:0}\ndialog:has(.tp){width:min(420px,92vw)}\n.tps{position:fixed;inset:0;z-index:20;display:flex;align-items:flex-end;justify-content:center;background:rgba(31,36,51,.4)}
.tps-p{width:min(420px,100%);padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));border-radius:22px 22px 0 0;background:var(--card);box-shadow:0 -10px 40px rgb(var(--sh) / .25);outline:0}
.tps-h{display:flex;align-items:center;gap:6px}
.tps-h b{font-size:34px;color:var(--mut)}
.tps-s{flex:1;min-height:64px;border:0;border-radius:18px;background:var(--chip2);font-size:36px;font-weight:600;font-variant-numeric:tabular-nums;cursor:pointer}
.tps-s.on,.tps-ap .on{background:var(--soft);color:var(--soft-ink)}
.tps-ap{display:flex;flex-direction:column;gap:4px;margin-left:6px}
.tps-ap button{min-height:30px;padding:0 12px;border:0;border-radius:15px;background:var(--chip2);font-weight:600}
.tps-g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:16px 0 10px}
.tps-g button{min-height:56px;border:0;border-radius:28px;background:var(--chip2);font-size:18px;font-weight:600;cursor:pointer}
.tps-g .on{background:var(--ind);color:var(--on-ind)}
.tps-f{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;font-weight:600}
.tps-f button{width:52px;min-height:48px;border:0;border-radius:24px;background:var(--soft);color:var(--soft-ink);font-size:22px;font-weight:600}
.tps-k{margin:16px 0 8px;font-size:22px;text-align:center;letter-spacing:.1em}
.tps .lnk{display:block;margin:6px auto 0;border:0;background:none;color:var(--soft-ink);font-weight:600;text-decoration:underline;cursor:pointer}
.tps-e{margin:8px 0 0;padding:8px 12px;border-radius:12px;background:var(--err-bg);color:var(--err-ink);font-weight:500}
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
.tps .acts{margin-top:12px}`;
document.head.appendChild(css);
