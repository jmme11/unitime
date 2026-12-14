import { api, sb, DEMO } from "./api.js";
import { timeField, getT, setT } from "./timepicker.js";

const DAYS = ["MON","TUE","WED","THU","FRI","SAT","SUN"];
let H0 = 6, H1 = 22;   // compact default: 6am to 10pm (toggles to 0–24)
// 8 distinct member colors (none collide with Emerald Free or Amber Almost-Free)
const PAL = [
  ["#635BFF", "#ECEBFF", "#3730A3"], // Indigo
  ["#EC4899", "#FCE7F3", "#9D174D"], // Rose / Magenta
  ["#0284C7", "#E0F2FE", "#075985"], // Sky Blue
  ["#EA580C", "#FFEDD5", "#9A3412"], // Tangerine
  ["#8B5CF6", "#F3E8FF", "#5B21B6"], // Violet
  ["#0D9488", "#CCFBF1", "#115E59"], // Deep Cyan-Teal
  ["#E11D48", "#FFE4E6", "#9F1239"], // Crimson
  ["#4F46E5", "#E0E7FF", "#312E81"]  // Royal Blue
];
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const STEP = 0.25, MINFREE = 0.5;
const fmt = h => { const hh = Math.floor(h), m = Math.round((h - hh) * 60); return (hh % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (hh < 12 ? "am" : "pm"); };
const dur = n => { const h = Math.floor(n), m = Math.round((n - h) * 60); return [h ? `${h} hr${h > 1 ? "s" : ""}` : "", m ? `${m} min` : ""].filter(Boolean).join(" "); };
const fmtR = (a, b) => {
  const ap = h => Math.floor(h) < 12 ? "am" : "pm";
  const t = h => { const hh = Math.floor(h), m = Math.round((h - hh) * 60); return (hh % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : ""); };
  return ap(a) === ap(b) ? `${t(a)}–${t(b)}${ap(b)}` : `${t(a)}${ap(a)}–${t(b)}${ap(b)}`;
};
const S = { user: null, groups: [], all: {}, gid: null, members: [], blocks: [], who: null, mode: "in", msg: null, unread: {}, flash: {}, recentEdit: {}, online: new Set(), live: false, pgid: null, pend: false, full24: false, dayOff: 0, addKind: "rec", editKind: "rec", mTab: "sched", showAllFree: false, minFreeH: 0.5, pickedSlot: null, focusCol: null, hoverCol: null, showAlmost: true, newGroupInvite: null, fr: { friends: [], incoming: [], outgoing: [], code: "", err: null } };
const C = { kind: "dm", peer: null, gid: null, name: "", msgs: [] };
let unsub = null, unsubF = null, unsubB = null, unsubP = null, D = null;
const HERO = "/img/students.jpg";

/* Unique color per member in active group + deterministic hash fallback */
function hashPal(id) {
  const s = String(id || "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return PAL[(h >>> 0) % PAL.length];
}
function colOf(id) {
  if (S.user && id === S.user.id) return PAL[0];
  const others = S.members.filter(m => !S.user || m.id !== S.user.id);
  const idx = others.findIndex(m => m.id === id);
  if (idx >= 0) return PAL[(idx + 1) % PAL.length];
  return hashPal(id);
}

/* ===== Date & Recurrence Helpers ===== */
const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dowOf = date => (date.getDay() + 6) % 7;

function parseMeta(b) {
  const raw = b.title || "";
  const once = raw.match(/^(.*)\s\[once:(\d{4}-\d{2}-\d{2})\]$/);
  if (once) return { label: once[1], kind: "once", date: once[2], until: "" };
  const rec = raw.match(/^(.*)\s\[until:(\d{4}-\d{2}-\d{2})\]$/);
  if (rec) return { label: rec[1], kind: "rec", date: "", until: rec[2] };
  return { label: raw, kind: "rec", date: "", until: "" };
}
function packTitle(label, kind, date, until) {
  const clean = label.trim();
  if (kind === "once" && date) return `${clean} [once:${date}]`;
  if (kind === "rec" && until) return `${clean} [until:${until}]`;
  return clean;
}
function activeOn(b, dateObj) {
  if (b.day !== dowOf(dateObj)) return false;
  const ds = isoDate(dateObj), m = parseMeta(b);
  if (m.kind === "once") return m.date === ds;
  if (m.until && ds > m.until) return false;
  return true;
}
function blocksOverlap(a, b) {
  if (a.day !== b.day) return false;
  const ma = parseMeta(a), mb = parseMeta(b);
  if (ma.kind === "once" && mb.kind === "once") return ma.date === mb.date;
  if (ma.kind === "once") return !mb.until || ma.date <= mb.until;
  if (mb.kind === "once") return !ma.until || mb.date <= ma.until;
  return true;
}

function syncHours() {
  const vis = weekDates();
  const need24 = S.full24 || S.blocks.some(b => on(b) && vis.some(dt => activeOn(b, dt)) && (b.start_h < 6 || b.end_h > 22));
  H0 = need24 ? 0 : 6;
  H1 = need24 ? 24 : 22;
}

/* ===== 4. App logic ===== */
async function refresh() {
  S.groups = await api.groups(S.user.id);
  if (!S.groups.find(g => g.id === S.gid)) S.gid = S.groups[0]?.id || null;
  if (S.gid) {
    S.all = Object.fromEntries(await Promise.all(S.groups.map(async x => [x.id, await api.members(x.id)])));
    S.members = S.all[S.gid];
    S.blocks = await api.blocks(S.members.map(m => m.id));
    if (!S.members.find(m => m.id === S.who)) S.who = S.user.id;
  } else { S.members = []; S.blocks = []; S.all = {}; }
  if (S.gid !== S.pgid) {
    unsubP?.(); S.pgid = S.gid; S.online = new Set([S.user.id]);
    unsubP = S.gid ? api.presence(S.gid, S.user.id, set => { S.online = set; live(); }) : null;
  }
  render();
  if (S.newGroupInvite) {
    const dlg = $("#dInv");
    if (dlg && !dlg.open) dlg.showModal();
  }
}

/* Computes both 100% Free runs and N-1 Almost Free runs */
function computeAvailability() {
  syncHours();
  const free = [], almost = [], M = 60, dates = weekDates();
  const totalM = S.members.length;
  for (let col = 0; col < 7; col++) {
    const dt = dates[col], d = dowOf(dt);
    const dayBlocks = S.blocks
      .filter(b => on(b) && activeOn(b, dt))
      .map(b => ({ uid: b.user_id, title: parseMeta(b).label, s: Math.round(b.start_h * M), e: Math.round(b.end_h * M) }));

    // 1. Everyone free
    let st = null;
    for (let m = H0 * M; m <= H1 * M; m++) {
      const ok = m < H1 * M && totalM > 0 && !dayBlocks.some(b => b.s <= m && b.e > m);
      if (ok && st === null) st = m;
      if (!ok && st !== null) {
        if ((m - st) / M >= MINFREE) {
          const s = st / M, n = (m - st) / M;
          free.push({ key: `f_${isoDate(dt)}_${s}`, kind: "free", col, d, date: dt, s, n });
        }
        st = null;
      }
    }

    // 2. Almost free (N - 1 members free; strictly 1 person busy)
    if (totalM >= 2) {
      let ast = null, curBlocker = null, curTitle = "";
      for (let m = H0 * M; m <= H1 * M; m++) {
        let busyUids = null, blocker = null, btitle = "";
        if (m < H1 * M) {
          busyUids = new Set();
          for (const b of dayBlocks) {
            if (b.s <= m && b.e > m) {
              busyUids.add(b.uid);
              blocker = b.uid;
              btitle = b.title;
            }
          }
        }
        const isAlmost = busyUids && busyUids.size === 1;
        if (isAlmost && ast === null) {
          ast = m; curBlocker = blocker; curTitle = btitle;
        } else if (isAlmost && blocker !== curBlocker) {
          if ((m - ast) / M >= MINFREE) {
            const s = ast / M, n = (m - ast) / M;
            const bm = S.members.find(x => x.id === curBlocker);
            almost.push({ key: `a_${isoDate(dt)}_${s}_${curBlocker}`, kind: "almost", col, d, date: dt, s, n, blockerId: curBlocker, blockerName: bm ? (bm.id === S.user.id ? "You" : bm.name) : "1 member", blockerTitle: curTitle });
          }
          ast = m; curBlocker = blocker; curTitle = btitle;
        } else if (!isAlmost && ast !== null) {
          if ((m - ast) / M >= MINFREE) {
            const s = ast / M, n = (m - ast) / M;
            const bm = S.members.find(x => x.id === curBlocker);
            almost.push({ key: `a_${isoDate(dt)}_${s}_${curBlocker}`, kind: "almost", col, d, date: dt, s, n, blockerId: curBlocker, blockerName: bm ? (bm.id === S.user.id ? "You" : bm.name) : "1 member", blockerTitle: curTitle });
          }
          ast = null; curBlocker = null; curTitle = "";
        }
      }
    }
  }
  return { free, almost };
}

function weekDates() {
  const t = new Date(), m = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  if (S.dayOff === 0) m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  else m.setDate(m.getDate() + S.dayOff);
  return DAYS.map((_, i) => { const x = new Date(m); x.setDate(m.getDate() + i); return x; });
}

function render() {
  const root = $("#root");
  if (!S.user) {
    const up = S.mode === "up";
    root.innerHTML = `${DEMO ? '<div class="demo">Demo mode: no backend connected. Any email works; data stays in this browser.</div>' : ""}
    <div class="ap"><section class="ap-form"><div class="brand"><span class="lg">${ico()}</span>Unitime</div>
    <div class="ap-in"><h1>${up ? "Create your account" : "Welcome back"}</h1>
    <p class="lead">${up ? "Sign up free and start comparing schedules with your group." : "Sign in to see when your group is free this week."}</p>
    <div class="seg"><button data-act="mode" data-m="in" class="${up ? "" : "on"}">Sign in</button><button data-act="mode" data-m="up" class="${up ? "on" : ""}">Create account</button></div>
    <form id="af">${up ? '<label class="f" for="nm">Display name</label><input id="nm" required maxlength="30" autocomplete="nickname" placeholder="What your friends call you">' : ""}
    <label class="f" for="em">Email</label><input id="em" type="email" required autocomplete="email" placeholder="you@gmail.com">
    <label class="f" for="pw">Password</label><div class="pwf"><input id="pw" type="password" required minlength="6" autocomplete="${up ? "new-password" : "current-password"}" placeholder="${up ? "At least 6 characters" : "Your password"}"><button type="button" class="eye" data-act="pw" aria-label="Show password">${eye()}</button></div>
    <button class="cta" type="submit">${up ? "Create account" : "Sign in"}</button></form>
    ${S.msg ? `<div class="msg ${S.msg.err ? "err" : ""}" role="status">${esc(S.msg.t)}</div>` : ""}</div>
    <p class="foot">${up ? "Already have an account?" : "New to Unitime?"} <button class="lnk" data-act="mode" data-m="${up ? "in" : "up"}">${up ? "Sign in" : "Create an account"}</button></p></section>
    <aside class="ap-photo"><img class="hero" src="${HERO}" alt="Students laughing together on a staircase">
    <div class="fc fc1"><i class="dotg"></i><div><b>Free together</b><span>Sun · 8am–12pm · 4 hrs</span></div><em class="tag">LONGEST</em></div>
    <div class="fc fc2"><div class="mw">${["M","T","W","T","F","S","S"].map((d, i) => `<span><small>${d}</small><i style="height:${[30,22,36,26,32,20,12][i]}px;background:${PAL[i % 4][1]};border-left:3px solid ${PAL[i % 4][0]}"></i></span>`).join("")}</div>
    <div class="fcr"><div class="avs">${["Mi","Do","Fa","Yo"].map((n, i) => av(n, PAL[i])).join("")}</div><div><b>Barkada</b><span>4 members · all free Sunday</span></div></div></div>
    <div class="cap"><h2>Find the hours your barkada has in common.</h2><p>Share your class schedule once. Unitime shows when everyone is free.</p></div></aside></div>`;
    return;
  }
  const dates = weekDates(), me = S.user.id;
  const avail = computeAvailability();
  const scopedFree = S.focusCol !== null ? avail.free.filter(r => r.col === S.focusCol) : avail.free;
  const best = scopedFree.slice().sort((a, b) => b.n - a.n || a.col - b.col || a.s - b.s)[0];
  const g = S.groups.find(x => x.id === S.gid);
  const initial = esc(S.user.name[0].toUpperCase());
  const totalUnread = Object.values(S.unread).reduce((a, b) => a + b, 0);
  const inv = S.newGroupInvite;
  root.innerHTML = `${DEMO ? '<div class="demo">Demo mode: no backend connected. Data stays in this browser.</div>' : ""}
  <div class="app mtab-${S.mTab}">${sidebar(me)}<main class="main"><div class="bar"><div class="logo"><span class="lg">${ico("cal")}</span>Unitime</div>
  <button class="me" data-act="out" aria-label="Sign out"><span>Sign out</span><i>${initial}</i></button></div>
  <div class="hello"><h1>Welcome, ${esc(S.user.name.split(" ")[0])}</h1><p>Switch between your groups to compare schedules.</p></div><div class="top"><button type="button" class="dt-btn" data-act="pickwk" title="Pick a starting date">${dates[0].toLocaleDateString("en", { month: "short", day: "numeric" })} – ${dates[6].toLocaleDateString("en", { month: "short", day: "numeric" })}<input type="date" id="wkPick" aria-label="Choose starting date"></button>${S.dayOff !== 0 ? '<button type="button" class="wkb-now" data-act="wknow">Today</button>' : ""}${g ? liveChip() : ""}
  ${g ? '<button class="cta desk-add" data-act="add">+ Add class / busy time</button>' : ""}</div>
  <div class="tabs">${S.groups.map(x => `<button class="tab ${x.id === S.gid ? "on" : ""}" data-act="grp" data-id="${x.id}">${esc(x.name)}</button>`).join("")}<button class="tab" data-act="newg" aria-label="Create or join a group">+</button></div>
  <div class="card">${!g ? `<div class="empty"><img src="${HERO}" alt="Friends laughing together"><div><h3>Start your barkada</h3><p>Create a group, or join a friend’s with an invite code. Everyone’s free hours will show up here.</p><button class="cta" data-act="newg">Create or join a group</button></div></div>` : `<div id="cal">${calHTML(avail)}</div>`}</div>
  <div id="bp">${bestHTML(best)}</div>
  ${g ? `<p class="invite">Invite friends with code <button type="button" class="code-btn" data-act="copycode" data-code="${esc(g.invite_code)}" title="Click to copy invite code">${esc(g.invite_code)}</button> · ${S.members.length} member${S.members.length > 1 ? "s" : ""}</p>` : ""}
  ${S.msg ? `<div class="msg ${S.msg.err ? "err" : ""}" style="margin:10px 12px" role="status">${esc(S.msg.t)}</div>` : ""}</main>${rightPanel(avail)}</div>
  <nav class="mnav" aria-label="Main navigation">
    <button type="button" class="mni ${S.mTab === "sched" ? "on" : ""}" data-act="mtab" data-t="sched">${ico()}<span>Schedule</span></button>
    <button type="button" class="mni ${S.mTab === "free" ? "on" : ""}" data-act="mtab" data-t="free">${icoSpark()}<span>Free</span></button>
    ${g ? `<button type="button" class="mni mni-add" data-act="add" aria-label="Add busy time">+</button>` : `<button type="button" class="mni mni-add" data-act="newg" aria-label="Create or join group">+</button>`}
    <button type="button" class="mni ${S.mTab === "social" ? "on" : ""}" data-act="mtab" data-t="social">${icoChat()}<span>Chat${totalUnread ? ` (${totalUnread})` : ""}</span></button>
    <button type="button" class="mni" data-act="newg">${icoUsers()}<span>Groups</span></button>
  </nav>
  <dialog id="dInv"><div class="inv-box">
    <h3>Group created!</h3>
    <p>Share this invite code with your friends so they can join <b>${esc(inv?.name || g?.name || "your group")}</b>:</p>
    <div class="inv-code-row">
      <code>${esc(inv?.code || g?.invite_code || "")}</code>
      <button type="button" class="cta" data-act="copycode" data-code="${esc(inv?.code || g?.invite_code || "")}">Copy code</button>
    </div>
    <div class="acts"><button class="cta ghost" type="button" data-act="closeinv">Done</button></div>
  </div></dialog>
  <dialog id="dAdd"><form method="dialog" id="fAdd"><h3>Add busy time</h3>
  <div class="seg" style="margin:10px 0 8px"><button type="button" data-act="akind" data-k="rec" class="on">Recurring</button><button type="button" data-act="akind" data-k="once">One-time</button></div>
  <label class="f" for="bt">What is it?</label><input id="bt" required maxlength="35" placeholder="e.g. Calculus">
  <div id="aRecFields">
    <div class="two">
      <div><label class="f" for="bd">Day</label><select id="bd">${["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].map((d, i) => `<option value="${i}">${d}</option>`).join("")}</select></div>
      <div><label class="f" for="buntil">Until (optional)</label><input type="date" id="buntil"></div>
    </div>
  </div>
  <div id="aOnceFields" hidden>
    <label class="f" for="bdate">Date</label><input type="date" id="bdate" value="${isoDate(new Date())}">
  </div>
  <div class="two"><div><label class="f" for="bsh">From</label>${timeField("bs", "Start time", 8)}</div><div><label class="f" for="beh">To</label>${timeField("be", "End time", 10)}</div></div>
  <p id="aerr" class="msg err" role="alert" hidden></p>
  <div class="acts"><button class="cta ghost" type="button" data-act="close">Cancel</button><button class="cta" type="submit">Save</button></div></form></dialog>
  <dialog id="dEdit"><form method="dialog" id="fEdit"><h3>Edit slot</h3>
  <div class="seg" style="margin:10px 0 8px"><button type="button" data-act="ekind" data-k="rec" class="on">Recurring</button><button type="button" data-act="ekind" data-k="once">One-time</button></div>
  <label class="f" for="et">What is it?</label><input id="et" required maxlength="35">
  <div id="eRecFields">
    <div class="two">
      <div><label class="f" for="ed">Day</label><select id="ed">${["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].map((d, i) => `<option value="${i}">${d}</option>`).join("")}</select></div>
      <div><label class="f" for="euntil">Until (optional)</label><input type="date" id="euntil"></div>
    </div>
  </div>
  <div id="eOnceFields" hidden>
    <label class="f" for="edate">Date</label><input type="date" id="edate">
  </div>
  <div class="two"><div><label class="f" for="esh">From</label>${timeField("es", "Start time", 8)}</div><div><label class="f" for="eeh">To</label>${timeField("ee", "End time", 9)}</div></div>
  <label class="sw"><input type="checkbox" id="eo"><span><b>Counts as busy</b><small>Turn off to skip this slot. It stays here so you can turn it back on.</small></span></label>
  <p id="eerr" class="msg err" role="alert" hidden></p>
  <div class="acts"><button class="cta ghost" type="button" data-act="delb">Delete</button><button class="cta ghost" type="button" data-act="close">Cancel</button><button class="cta" type="submit">Save</button></div></form></dialog>
  <dialog id="dFriend">${friendDialog()}</dialog>
  <dialog id="dGrp"><h3>Groups</h3><form id="fNew"><label class="f" for="gn" style="margin-bottom: 8px; margin-top: 5px;">Create a group</label><input id="gn" required maxlength="30" placeholder="e.g. Thesis Squad"><button class="cta" style="width:100%;margin-top:10px;margin-bottom:10px" type="submit">Create</button></form>
  <form id="fJoin"><label class="f" for="gc">Or join with an invite code</label><input id="gc" required maxlength="12" placeholder="e.g. abc123"><button class="cta ghost" style="width:100%;margin-top:10px;min-height:44px;margin-bottom: -5px" type="submit">Join</button></form>
  <div class="acts"><button class="cta ghost" type="button" data-act="close">Close</button></div></dialog>`;
}
const DN = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], av = (n, c) => `<span class="av" style="background:${c[1]};color:${c[2]}">${esc(n.slice(0, 2))}</span>`;
function sidebar(me) {
  const seen = new Map();
  S.fr.friends.forEach(f => { if (f.id !== me) seen.set(f.id, { ...f, gid: "" }); });
  S.groups.forEach(g => (S.all[g.id] || []).forEach(m => { if (m.id !== me) seen.set(m.id, { ...m, gid: g.id }); }));
  const curG = S.groups.find(x => x.id === S.gid);
  return `<aside class="side"><div class="logo"><span class="lg">${ico()}</span>Unitime</div>
  <div class="sl">Groups</div>${S.groups.map(g => `<button class="gi ${g.id === S.gid ? "on" : ""}" data-act="grp" data-id="${g.id}">${av(g.name, hashPal(g.id))}<span>${esc(g.name)}<small>${(S.all[g.id] || []).length} members</small></span></button>`).join("")}
  <button class="gi" data-act="newg"><span class="av ic">+</span><span>New or join</span></button>
  ${curG ? `<div class="sl">Group Chat</div><button class="gi" data-act="gchat" data-gid="${curG.id}">${av(curG.name, hashPal(curG.id))}<span>${esc(curG.name)}<small>${S.members.length} members</small></span>${S.unread["g:" + curG.id] ? `<span class="dot">${S.unread["g:" + curG.id]}</span>` : ""}</button>` : ""}
  <div class="sl">Friends</div>${[...seen.values()].map(m => `<button class="gi" data-act="chat" data-id="${m.id}" data-gid="${m.gid || ""}" aria-label="Chat with ${esc(m.name)}">${av(m.name, colOf(m.id))}<span>${esc(m.name)}</span>${S.unread[m.id] ? `<span class="dot">${S.unread[m.id]}</span>` : ""}</button>`).join("") || '<p class="hint">Add friends, or join a group, and they show up here.</p>'}
  <button class="gi" data-act="addf"><span class="av ic">+</span><span>Add friend${S.fr.incoming.length ? `<small>${S.fr.incoming.length} request${S.fr.incoming.length > 1 ? "s" : ""} waiting</small>` : ""}</span>${S.fr.incoming.length ? `<span class="dot">${S.fr.incoming.length}</span>` : ""}</button></aside>`;
}
function rightPanel(avail) {
  if (!S.gid) return '<aside class="right"></aside>';
  const { free, almost } = avail || computeAvailability();
  const dayScopedFree = S.focusCol !== null ? free.filter(r => r.col === S.focusCol) : free;
  const dayScopedAlmost = S.focusCol !== null ? almost.filter(r => r.col === S.focusCol) : almost;

  const filtered = dayScopedFree.filter(r => r.n >= S.minFreeH);
  const list = filtered.slice().sort((a, b) => b.n - a.n || a.col - b.col || a.s - b.s);
  const almostList = dayScopedAlmost.filter(r => r.n >= S.minFreeH).slice().sort((a, b) => b.n - a.n || a.col - b.col || a.s - b.s);

  const tot = list.reduce((t, r) => t + r.n, 0);
  const longestKey = list[0]?.key || "";
  const allCombined = [...list, ...(S.showAlmost ? almostList : [])];
  const activeSlot = allCombined.find(r => r.key === S.pickedSlot) || list[0] || (S.showAlmost ? almostList[0] : null);
  const visible = S.showAllFree ? list : list.slice(0, 4);
  const lab = r => `${DN[r.d]} ${r.date.getDate()} · ${fmt(r.s)}–${fmt(r.s + r.n)}`;

  const dates = weekDates();
  const dayBanner = S.focusCol !== null
    ? `<div class="day-scope-pill"><span>Showing <b>${DN[dowOf(dates[S.focusCol])]} ${dates[S.focusCol].getDate()}</b> only</span><button type="button" data-act="clearday">All days</button></div>`
    : "";

  const filters = [[0.5, "All"], [1, "1h+"], [2, "2h+"], [4, "4h+"]]
    .map(([h, lbl]) => `<button type="button" class="fchip ${S.minFreeH === h ? "on" : ""}" data-act="fmin" data-h="${h}">${lbl}</button>`)
    .join("");

  const inviteTxt = activeSlot
    ? (activeSlot.kind === "almost"
      ? `Hey! ${S.members.length - 1}/${S.members.length} of us are free ${lab(activeSlot)} (${dur(activeSlot.n)}) — only ${activeSlot.blockerName} has ${activeSlot.blockerTitle}. Can we make this work? (via Unitime)`
      : `Hey! Everyone's free ${lab(activeSlot)} (${dur(activeSlot.n)}). Want to hang out? (via Unitime)`)
    : "";

  return `<aside class="right" id="rp"><h2>Free together</h2><p>${dur(tot)} across ${list.length} slot${list.length === 1 ? "" : "s"}, all ${S.members.length} of you</p>
  ${dayBanner}
  <div class="fchips" role="group" aria-label="Minimum duration">${filters}</div>
  <div class="slots-list">${visible.map(r => {
    const isLongest = r.key === longestKey;
    const isPicked = activeSlot && r.key === activeSlot.key;
    return `<button type="button" class="slot ${isLongest ? "best" : ""} ${isPicked ? "sel" : ""}" data-act="pickslot" data-k="${r.key}" data-date="${isoDate(r.date)}">
      <div><b>${lab(r)}</b><span>${dur(r.n)}</span></div>
      ${isLongest ? '<span class="tag">LONGEST</span>' : (isPicked ? '<span class="tag sel-tag">SELECTED</span>' : "")}
    </button>`;
  }).join("") || '<p style="margin-top:12px">No 100% free slots match this filter.</p>'}</div>
  ${list.length > 4 ? `<button type="button" class="more-btn" data-act="togmore">${S.showAllFree ? "Show less" : `+ ${list.length - 4} more slots`}</button>` : ""}
  ${S.members.length >= 2 ? `<div class="af-head">
    <span>Almost free (${S.members.length - 1}/${S.members.length})</span>
    <button type="button" class="af-tog ${S.showAlmost ? "on" : ""}" data-act="togalmost">${S.showAlmost ? "Hide" : "Show"} (${almostList.length})</button>
  </div>` : ""}
  ${S.members.length >= 2 && S.showAlmost ? `<div class="slots-list af-list">${almostList.slice(0, 4).map(r => {
    const isPicked = activeSlot && r.key === activeSlot.key;
    return `<div class="slot almost ${isPicked ? "sel" : ""}" data-act="pickslot" data-k="${r.key}" data-date="${isoDate(r.date)}" role="button" tabindex="0">
      <div><b>${lab(r)}</b><span>${dur(r.n)} · Only <b>${esc(r.blockerName)}</b> (${esc(r.blockerTitle)})</span></div>
      ${r.blockerId !== S.user.id ? `<button type="button" class="ping-btn" data-act="chat" data-id="${r.blockerId}" title="Message ${esc(r.blockerName)}">Ping</button>` : '<span class="tag af-tag">YOU</span>'}
    </div>`;
  }).join("") || '<p class="hint" style="margin:6px 0">No almost-free gaps found.</p>'}</div>` : ""}
  ${activeSlot ? `<div class="rp-acts">
    <button class="btn" data-act="propose" data-t="${esc(inviteTxt)}">Copy hangout invite</button>
    <button class="btn ghost-btn" data-act="sendhangout" data-t="${esc(inviteTxt)}">Send to group chat</button>
  </div>` : ""}</aside>`;
}
const eye = () => '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const ico = () => '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10H3m13-8v4M8 2v4M7.8 22h8.4c1.7 0 2.5 0 3.2-.3a3 3 0 0 0 1.3-1.3c.3-.6.3-1.5.3-3.2V8.8c0-1.7 0-2.5-.3-3.2a3 3 0 0 0-1.3-1.3C18.7 4 17.9 4 16.2 4H7.8c-1.7 0-2.5 0-3.2.3a3 3 0 0 0-1.3 1.3C3 6.3 3 7.1 3 8.8v8.4c0 1.7 0 2.5.3 3.2a3 3 0 0 0 1.3 1.3c.6.3 1.5.3 3.2.3Z"/></svg>';
const icoSpark = () => '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>';
const icoChat = () => '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg>';
const icoUsers = () => '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>';

/* ===== Friends ===== */
function friendDialog() {
  const f = S.fr, row = (p, btns) => `<div class="fr-row">${av(p.name, colOf(p.id))}<span>${esc(p.name)}</span>${btns}</div>`;
  return `<h3>Add friend</h3>
  ${f.err ? `<p class="msg err" role="alert">Friends aren’t set up on the backend yet. Run <code>supabase/005_friends.sql</code> and <code>supabase/006_friends_by_username.sql</code> in the Supabase SQL Editor.</p>` : ""}
  <form id="fFriend"><input id="fh" required maxlength="30" autocomplete="off" placeholder="Enter username">
  <button class="cta" style="width:100%;margin-top:10px" type="submit">Send friend request</button></form>
  <p id="ferr" class="msg" role="status" hidden></p>
  ${f.incoming.length ? `<div class="fr-sub">Requests for you</div>${f.incoming.map(p => row(p, `<button class="mini" data-act="facc" data-id="${p.fid}">Accept</button><button class="mini no" data-act="fdel" data-id="${p.fid}">Decline</button>`)).join("")}` : ""}
  ${f.outgoing.length ? `<div class="fr-sub">Sent</div>${f.outgoing.map(p => row(p, `<button class="mini no" data-act="fdel" data-id="${p.fid}">Cancel</button>`)).join("")}` : ""}
  ${f.friends.length ? `<div class="fr-sub">Your friends</div>${f.friends.map(p => row(p, `<button class="mini no" data-act="fdel" data-id="${p.fid}" aria-label="Remove ${esc(p.name)}">Remove</button>`)).join("")}` : ""}
  <div class="acts"><button class="cta ghost" type="button" data-act="close">Close</button></div>`;
}
async function loadFriends() {
  try { S.fr = { ...(await api.friends(S.user.id)), err: null }; }
  catch (e) { S.fr = { friends: [], incoming: [], outgoing: [], code: "", err: e }; }
  const side = $(".side"); if (side) side.outerHTML = sidebar(S.user.id);
  const d = $("#dFriend"); if (d) { const v = $("#fh")?.value || "", open = d.open; d.innerHTML = friendDialog(); if (open && $("#fh")) $("#fh").value = v; }
}
const fnote = (t, err) => { const el = $("#ferr"); if (!el) return; el.textContent = t; el.className = "msg" + (err ? " err" : ""); el.hidden = false; };

/* ===== Live schedule editing ===== */
const EYE = `<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M2.42 12.713c-.136-.215-.204-.323-.242-.49a1.173 1.173 0 0 1 0-.446c.038-.167.106-.274.242-.49C3.546 9.505 6.895 5 12 5s8.455 4.505 9.58 6.287c.137.215.205.323.243.49.029.125.029.322 0 .446-.038.167-.106.274-.242.49C20.455 14.495 17.105 19 12 19c-5.106 0-8.455-4.505-9.58-6.287Z"></path><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"></path></svg>`, EYE_OFF = `<svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M10.743 5.092C11.149 5.032 11.569 5 12 5c5.105 0 8.455 4.505 9.58 6.287.137.215.205.323.243.49a1.16 1.16 0 0 1 0 .447c-.038.166-.107.274-.244.492-.3.474-.757 1.141-1.363 1.865M6.724 6.715c-2.162 1.467-3.63 3.504-4.303 4.57-.137.217-.205.325-.243.492a1.173 1.173 0 0 0 0 .446c.038.167.106.274.242.49C3.546 14.495 6.895 19 12 19c2.059 0 3.832-.732 5.289-1.723M3 3l18 18M9.88 9.879a3 3 0 1 0 4.243 4.243"></path></svg>`;
const on = b => b.enabled !== false;
const same = (a, b) => String(a) === String(b);
const findB = id => S.blocks.find(b => same(b.id, id));
const mine = () => S.blocks.filter(b => b.user_id === S.user.id);
const pick = b => [b.title, b.day, b.start_h, b.end_h, on(b)].join("|");
const liveChip = () => `<span id="lv" class="live-chip ${S.live ? "on" : ""}" role="status">${S.live ? "Live" : "Connecting…"}</span>`;
const bestHTML = best => best ? `<div class="fp mfp"><div><b>${DN[best.d]} ${best.date.getDate()} · ${fmt(best.s)}–${fmt(best.s + best.n)}</b><span>Longest shared free window</span></div><span class="tag">Longest</span></div>` : "";

function lastEditTs(uid) {
  let max = S.recentEdit[uid] || 0;
  S.blocks.forEach(b => {
    if (b.user_id !== uid) return;
    const raw = b.updated_at || b.created_at;
    const ts = raw ? Date.parse(raw) : (typeof b.id === "number" ? b.id : 0);
    if (ts > max) max = ts;
  });
  return max;
}

function bounds(b) {
  let lo = H0, hi = H1;
  if (on(b)) mine().forEach(o => {
    if (same(o.id, b.id) || !on(o) || !blocksOverlap(b, o)) return;
    if (o.end_h <= b.start_h) lo = Math.max(lo, o.end_h);
    if (o.start_h >= b.end_h) hi = Math.min(hi, o.start_h);
  });
  return { lo, hi };
}
function checkTimes(s, en) {
  if (Number.isNaN(s)) throw new Error("Enter a valid start time, like 9:05 AM.");
  if (Number.isNaN(en)) throw new Error("Enter a valid end time, like 10:30 AM.");
  if (s < 0 || en > 24) throw new Error(`Times must be between ${fmt(0)} and ${fmt(24)}.`);
  if (en <= s) throw new Error("End time must be after the start time.");
}
const clash = (cand, s, e, ignore) => mine().some(o => on(o) && !same(o.id, ignore) && blocksOverlap(cand, o) && o.start_h < e && o.end_h > s);

function dayBestBannerHTML(col, avail) {
  if (col === null || col === undefined) return "";
  const dates = weekDates(), dt = dates[col];
  if (!dt) return "";
  const dow = dowOf(dt);
  const { free, almost } = avail || computeAvailability();
  const dayFree = free.filter(r => r.col === col).sort((a, b) => b.n - a.n || a.s - b.s);
  const dayAlmost = almost.filter(r => r.col === col).sort((a, b) => b.n - a.n || a.s - b.s);
  const isPinned = S.focusCol === col;
  let body = "";
  if (dayFree.length) {
    const b = dayFree[0];
    body = `Best on <b>${DN[dow]} ${dt.getDate()}</b>: <span class="db-win">${fmt(b.s)}–${fmt(b.s + b.n)}</span> <small>(${dur(b.n)} · all ${S.members.length} free)</small>`;
  } else if (dayAlmost.length) {
    const b = dayAlmost[0];
    body = `No 100% free slot on <b>${DN[dow]} ${dt.getDate()}</b> · Almost free: <span class="db-win af">${fmt(b.s)}–${fmt(b.s + b.n)}</span> <small>(only ${esc(b.blockerName)} busy)</small>`;
  } else {
    body = `No shared free windows on <b>${DN[dow]} ${dt.getDate()}</b>`;
  }
  return `<div class="day-best-bar ${isPinned ? "pinned" : ""}">
    <span>${body}</span>
    ${isPinned ? `<button type="button" data-act="clearday">Clear day filter</button>` : `<small class="db-tip">Click day header to pin</small>`}
  </div>`;
}

function calHTML(avail) {
  syncHours();
  const me = S.user.id, dates = weekDates(), todayStr = new Date().toDateString(), mineView = S.who === me;
  const { free: runs, almost: almostRuns } = avail || computeAvailability();
  const whoCol = colOf(S.who || me);
  const whoMember = S.members.find(m => m.id === S.who);
  const whoLabel = mineView ? "Your busy slots" : `${esc(whoMember?.name || "Member")}'s busy slots`;
  const activeCol = S.focusCol !== null ? S.focusCol : S.hoverCol;

  const orderedMembers = S.members.slice().sort((a, b) => {
    if (a.id === me) return -1;
    if (b.id === me) return 1;
    return lastEditTs(b.id) - lastEditTs(a.id);
  });
  const pills = orderedMembers.map(m => { const c = colOf(m.id); return `<button class="pc ${m.id === S.who ? "on" : ""}" data-act="who" data-id="${m.id}" style="--c:${c[0]};--bg:${c[1]};--tx:${c[2]}"><i></i>${m.id === me ? "You" : esc(m.name)}${m.id !== me && S.online.has(m.id) ? '<u class="ol" title="Online now"></u>' : ""}</button>`; }).join("");
  const toggle24 = `<button class="pc ${H0 === 0 ? "on" : ""}" data-act="tog24" style="--c:#4A5168;--bg:#EDF0F6;--tx:#1F2433;margin-left:auto" title="Switch between 6am–10pm and full 24-hour view">${H0 === 0 ? "24h: ON" : "24h"}</button>`;
  const blk = b => {
    const c = colOf(b.user_id), off = !on(b), fl = S.flash[b.id] ? " flash" : "", tm = fmtR(b.start_h, b.end_h);
    const meta = parseMeta(b), label = esc(meta.label), badge = meta.kind === "once" ? " · 1x" : "";
    const st = `--s:${b.start_h - H0};--n:${b.end_h - b.start_h};--c:${c[0]};--bg:${c[1]};--tx:${c[2]}`;
    if (b.user_id === S.who && b.user_id !== me) return off ? "" : `<div class="b hi ro${fl}" style="${st}" title="${label} ${tm}">${label}</div>`;
    if (b.user_id === S.who) {
      const bd = bounds(b);
      return `<div class="b hi own${off ? " off" : ""}${b.end_h - b.start_h <= 0.5 ? " sm" : ""}${fl}" style="${st}">
        <span class="rz rt" data-edge="t" data-id="${b.id}" role="slider" tabindex="0" aria-label="Start time of ${label}" aria-valuemin="${bd.lo}" aria-valuemax="${b.end_h - STEP}" aria-valuenow="${b.start_h}" aria-valuetext="${fmt(b.start_h)}"></span>
        <button class="bt" data-act="edit" data-id="${b.id}" title="${label} ${tm}">${label}<small class="tm">${tm}${badge}${off ? " · off" : ""}</small></button>
        <button class="tg" data-act="tog" data-id="${b.id}" aria-pressed="${!off}" aria-label="${off ? "Switch on" : "Switch off"} ${label}">${off ? EYE_OFF : EYE}</button>
        <span class="rz rb" data-edge="b" data-id="${b.id}" role="slider" tabindex="0" aria-label="End time of ${label}" aria-valuemin="${b.start_h + STEP}" aria-valuemax="${bd.hi}" aria-valuenow="${b.end_h}" aria-valuetext="${fmt(b.end_h)}"></span></div>`;
    }
    return off ? "" : `<div class="b gray${fl}" style="${st}"></div>`;
  };
  const html = `<div class="pcs" role="group" aria-label="Highlight a person">${pills}${toggle24}</div>
  <p class="edit-hint">${mineView ? "Drag across a day to add a one-time slot, or click any <b>day header</b> to highlight that day's best time." : "Select <b>You</b> to edit your schedule, or click any <b>day header</b> to highlight that day.<br><br>"}</p>
  <div id="dayBestSlot">${dayBestBannerHTML(activeCol, avail)}</div>
  <div class="row dh-row"><div class="wk-nav"><button type="button" class="wkb" data-act="day" data-d="-1" aria-label="Previous day">‹</button></div>${dates.map((dt, i) => {
    const dow = dowOf(dt);
    const isFocus = S.focusCol === i;
    return `<div class="dh dh-click ${isFocus ? "focus" : ""}" data-act="focusday" data-col="${i}" role="button" tabindex="0" title="Click to highlight ${DAYS[dow]} ${dt.getDate()}"><small>${DAYS[dow]}</small><span class="${dt.toDateString() === todayStr ? "td" : ""}">${dt.getDate()}</span>${i === 6 ? '<button type="button" class="wkb wkb-r" data-act="day" data-d="1" aria-label="Next day">›</button>' : ""}</div>`;
  }).join("")}</div>
  <div class="row gb" style="--rows:${H1 - H0}"><div class="times">${Array.from({ length: H1 - H0 }, (_, i) => `<span>${fmt(H0 + i)}</span>`).join("")}</div>
  ${dates.map((dt, col) => {
    const d = dowOf(dt), ds = isoDate(dt);
    const colCls = S.focusCol !== null ? (S.focusCol === col ? " day-focus" : " day-dim") : "";
    const freeHTML = runs.filter(r => r.col === col).map(r => `<div class="free" style="--s:${r.s - H0};--n:${r.n}">${r.n >= 1 ? "Free" : ""}</div>`).join("");
    const almostHTML = (S.showAlmost && S.members.length >= 2)
      ? almostRuns.filter(r => r.col === col).map(r => `<div class="almost-free" style="--s:${r.s - H0};--n:${r.n}" title="${S.members.length - 1}/${S.members.length} free · Only ${esc(r.blockerName)} has ${esc(r.blockerTitle)}">${r.n >= 1 ? `${S.members.length - 1}/${S.members.length} · ${esc(r.blockerName)}` : ""}</div>`).join("")
      : "";
    return `<div class="day${mineView ? " edit" : ""}${colCls}" data-col="${col}" data-d="${d}" data-date="${ds}">${S.blocks.filter(b => activeOn(b, dt)).map(blk).join("")}${freeHTML}${almostHTML}</div>`;
  }).join("")}</div>
  <div class="leg">
    <span><i style="background:${whoCol[1]};border-left:3px solid ${whoCol[0]}"></i>${whoLabel}</span>
    <span><i style="background:#EDF0F6;border-left:3px solid #C9CFDD"></i>Others busy</span>
    <span><i style="background:#E3F8EC;border:1px dashed #2FB36F"></i>All ${S.members.length} free</span>
    ${S.members.length >= 2 ? `<span><i style="background:#FEF3C7;border:1px dashed #D97706"></i>Almost free (${S.members.length - 1}/${S.members.length})</span>` : ""}
  </div>`;
  S.flash = {};
  return html;
}
function paintLive() {
  const cal = $("#cal"); if (!cal) return;
  const avail = computeAvailability();
  cal.innerHTML = calHTML(avail);
  const rp = $("#rp"), bp = $("#bp"), lv = $("#lv");
  const scopedFree = S.focusCol !== null ? avail.free.filter(r => r.col === S.focusCol) : avail.free;
  if (rp) rp.outerHTML = rightPanel(avail);
  if (bp) bp.innerHTML = bestHTML(scopedFree.slice().sort((a, b) => b.n - a.n || a.col - b.col || a.s - b.s)[0]);
  if (lv) lv.outerHTML = liveChip();
}
const live = () => { if (D) S.pend = true; else paintLive(); };

async function mutate(id, patch) {
  const b = findB(id); if (!b) return; const prev = { ...b }; Object.assign(b, patch);
  S.recentEdit[b.user_id] = Date.now();
  live();
  try { Object.assign(b, await api.updateBlock(DEMO ? +id : id, patch)); }
  catch (e) { Object.assign(b, prev); live(); throw e; }
}
async function createBlock(nb) {
  const tmp = { ...nb, id: "tmp" + Date.now(), user_id: S.user.id, enabled: true }; S.blocks.push(tmp); S.who = S.user.id;
  S.recentEdit[S.user.id] = Date.now();
  live();
  try {
    const row = await api.addBlock({ ...nb, enabled: true }), i = S.blocks.indexOf(tmp);
    if (S.blocks.some(b => same(b.id, row.id))) S.blocks.splice(i, 1); else S.blocks[i] = row;
    live(); return row;
  } catch (e) { S.blocks.splice(S.blocks.indexOf(tmp), 1); live(); throw e; }
}
async function removeBlock(id) {
  const i = S.blocks.findIndex(b => same(b.id, id)); if (i < 0) return; const [b] = S.blocks.splice(i, 1);
  S.recentEdit[b.user_id] = Date.now();
  live();
  try { await api.delBlock(DEMO ? +id : id); } catch (e) { S.blocks.push(b); live(); throw e; }
}
function onBlockEvent(p) {
  const ids = S.members.map(m => m.id);
  if (p.eventType === "RELOAD") { api.blocks(ids).then(r => { if (!D) S.blocks = r; live(); }); return; }
  if (p.eventType === "DELETE") { const i = S.blocks.findIndex(b => same(b.id, p.old.id)); if (i >= 0) { S.recentEdit[S.blocks[i].user_id] = Date.now(); S.blocks.splice(i, 1); live(); } return; }
  const r = p.new; if (!r || !ids.includes(r.user_id) || (D && same(D.id, r.id))) return;
  const cur = findB(r.id);
  if (cur && pick(cur) === pick(r)) return;
  if (cur) Object.assign(cur, r); else S.blocks.push(r);
  S.recentEdit[r.user_id] = Date.now();
  if (r.user_id !== S.user.id) S.flash[r.id] = 1;
  live();
}

function setKindUI(prefix, kind) {
  const rec = kind === "rec";
  $(`#${prefix}RecFields`).hidden = !rec;
  $(`#${prefix}OnceFields`).hidden = rec;
  document.querySelectorAll(`[data-act="${prefix}kind"]`).forEach(btn => btn.classList.toggle("on", btn.dataset.k === kind));
}
function openAdd() {
  S.addKind = "rec";
  setKindUI("a", "rec");
  $("#bt").value = "";
  $("#buntil").value = "";
  $("#bdate").value = isoDate(weekDates()[0]);
  $("#aerr").hidden = true;
  $("#dAdd").showModal();
  $("#bt").focus();
}
function openEdit(id) {
  const b = findB(id), d = $("#dEdit"); if (!b || !d) return;
  const m = parseMeta(b);
  S.editKind = m.kind;
  setKindUI("e", m.kind);
  d.dataset.id = b.id;
  $("#et").value = m.label;
  $("#ed").value = b.day;
  $("#euntil").value = m.until || "";
  $("#edate").value = m.date || isoDate(weekDates()[0]);
  setT("es", b.start_h);
  setT("ee", b.end_h);
  $("#eo").checked = on(b);
  $("#eerr").hidden = true;
  d.showModal();
  $("#et").select();
}

/* ===== 5. Events ===== */
const run = async fn => { try { S.msg = null; await fn(); } catch (e) { S.msg = { t: e.message || String(e), err: true }; render(); } };
document.addEventListener("click", e => {
  const t = e.target.closest("[data-act]"); if (!t) return;
  const a = t.dataset.act, id = t.dataset.id;
  if (a === "mode") { S.mode = t.dataset.m; S.msg = null; render(); }
  else if (a === "out") run(async () => { unsub?.(); unsubB?.(); unsubP?.(); unsubF?.(); S.pgid = null; closeChat(); await api.signOut(); S.user = null; S.gid = null; S.mode = "in"; render(); });
  else if (a === "grp") { S.gid = id; S.mTab = "sched"; S.pickedSlot = null; S.showAllFree = false; S.focusCol = null; run(refresh); }
  else if (a === "mtab") { S.mTab = t.dataset.t; render(); }
  else if (a === "chat") { e.stopPropagation(); run(() => openChat(id, t.dataset.gid)); }
  else if (a === "gchat") run(() => openGroupChat(t.dataset.gid || S.gid));
  else if (a === "cclose") closeChat();
  else if (a === "pw") { const i = $("#pw"); i.type = i.type === "password" ? "text" : "password"; t.setAttribute("aria-label", i.type === "password" ? "Show password" : "Hide password"); }
  else if (a === "propose") { navigator.clipboard?.writeText(t.dataset.t).catch(() => {}); S.msg = { t: "Copied to your clipboard: " + t.dataset.t }; render(); }
  else if (a === "sendhangout") run(async () => {
    if (!S.gid) return;
    await openGroupChat(S.gid);
    const m = await sendGroupMsg(S.gid, t.dataset.t);
    C.msgs.push(m);
    paintMsgs();
  });
  else if (a === "fmin") { S.minFreeH = +t.dataset.h; S.showAllFree = false; paintLive(); }
  else if (a === "togmore") { S.showAllFree = !S.showAllFree; paintLive(); }
  else if (a === "togalmost") { S.showAlmost = !S.showAlmost; paintLive(); }
  else if (a === "focusday") {
    const c = +t.dataset.col;
    S.focusCol = S.focusCol === c ? null : c;
    S.showAllFree = false;
    paintLive();
  }
  else if (a === "clearday") { S.focusCol = null; S.hoverCol = null; paintLive(); }
  else if (a === "pickslot") {
    S.pickedSlot = t.dataset.k;
    if (t.dataset.date) {
      const picked = new Date(t.dataset.date + "T00:00:00");
      const vis = weekDates().map(isoDate);
      if (!vis.includes(t.dataset.date)) {
        const today = new Date(), base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const diff = Math.round((picked - base) / 864e5);
        S.dayOff = diff === -((base.getDay() + 6) % 7) ? 0 : diff;
        render(); return;
      }
    }
    paintLive();
  }
  else if (a === "copycode") {
    navigator.clipboard?.writeText(t.dataset.code).catch(() => {});
    S.msg = { t: "Invite code copied: " + t.dataset.code };
    S.newGroupInvite = null;
    render();
  }
  else if (a === "closeinv") { S.newGroupInvite = null; $("#dInv")?.close(); }
  else if (a === "who") { S.who = id; paintLive(); }
  else if (a === "tog24") { S.full24 = !S.full24; paintLive(); }
  else if (a === "day") {
    e.stopPropagation();
    const first = weekDates()[0], today = new Date(), base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    first.setDate(first.getDate() + +t.dataset.d);
    const diff = Math.round((first - base) / 864e5);
    S.dayOff = diff === -((base.getDay() + 6) % 7) ? 0 : diff;
    S.focusCol = null;
    render();
  }
  else if (a === "wknow") { S.dayOff = 0; S.focusCol = null; render(); }
  else if (a === "pickwk") { const inp = $("#wkPick"); if (inp?.showPicker) inp.showPicker(); else inp?.focus(); }
  else if (a === "akind") { S.addKind = t.dataset.k; setKindUI("a", S.addKind); }
  else if (a === "ekind") { S.editKind = t.dataset.k; setKindUI("e", S.editKind); }
  else if (a === "add") openAdd();
  else if (a === "edit") openEdit(id);
  else if (a === "tog") run(async () => {
    const b = findB(id), next = !on(b);
    if (next && clash(b, b.start_h, b.end_h, b.id)) throw new Error("That overlaps another slot of yours, so it can’t be switched on.");
    await mutate(id, { enabled: next });
  });
  else if (a === "delb") run(async () => { const d = $("#dEdit"); await removeBlock(d.dataset.id); d.close(); });
  else if (a === "newg") $("#dGrp").showModal();
  else if (a === "addf") { $("#dFriend").showModal(); loadFriends(); }
  else if (a === "facc") api.acceptFriend(id).then(loadFriends).catch(x => fnote(x.message || String(x), true));
  else if (a === "fdel") api.removeFriend(id).then(loadFriends).catch(x => fnote(x.message || String(x), true));
  else if (a === "close") t.closest("dialog").close();
});

/* Hover over any day column or day header to preview that day's best free window */
document.addEventListener("pointerover", e => {
  if (S.focusCol !== null || !S.gid) return;
  const colEl = e.target.closest?.("[data-col]");
  const nextCol = colEl ? +colEl.dataset.col : null;
  if (nextCol !== S.hoverCol) {
    S.hoverCol = nextCol;
    const slot = $("#dayBestSlot");
    if (slot) slot.innerHTML = dayBestBannerHTML(S.hoverCol);
  }
});
document.addEventListener("pointerleave", () => {
  if (S.focusCol !== null || S.hoverCol === null) return;
  S.hoverCol = null;
  const slot = $("#dayBestSlot");
  if (slot) slot.innerHTML = "";
});

document.addEventListener("change", e => {
  if (e.target.id !== "wkPick" || !e.target.value) return;
  const picked = new Date(e.target.value + "T00:00:00");
  const today = new Date(), base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((picked - base) / 864e5);
  S.dayOff = diff === -((base.getDay() + 6) % 7) ? 0 : diff;
  S.focusCol = null;
  render();
});
document.addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target.id;
  if (f === "af") run(async () => {
    const em = $("#em").value.trim(), pw = $("#pw").value;
    if (S.mode === "up") {
      const r = await api.signUp($("#nm").value.trim(), em, pw);
      if (!DEMO && !r.session) { S.msg = { t: `Almost there! We sent a confirmation link to ${em}. Open it, then sign in.` }; S.mode = "in"; return render(); }
    } else await api.signIn(em, pw);
    await boot();
  });
  if (f === "fAdd") (async () => {
    const err = $("#aerr"); err.hidden = true;
    try {
      const s = getT("bs"), en = getT("be"), kind = S.addKind;
      checkTimes(s, en);
      let day = +$("#bd").value, date = "", until = "";
      if (kind === "once") {
        date = $("#bdate").value;
        if (!date) throw new Error("Pick a date for this one-time slot.");
        day = dowOf(new Date(date + "T00:00:00"));
      } else {
        until = $("#buntil").value || "";
      }
      const title = packTitle($("#bt").value, kind, date, until);
      if (clash({ day, title }, s, en)) throw new Error("That overlaps another slot of yours.");
      await createBlock({ title, day, start_h: s, end_h: en });
      $("#dAdd").close();
    } catch (x) { err.textContent = x.message || String(x); err.hidden = false; }
  })();
  if (f === "fEdit") (async () => {
    const d = $("#dEdit"), id = d.dataset.id, s = getT("es"), en = getT("ee"), enabled = $("#eo").checked, kind = S.editKind, err = $("#eerr");
    err.hidden = true;
    try {
      checkTimes(s, en);
      let day = +$("#ed").value, date = "", until = "";
      if (kind === "once") {
        date = $("#edate").value;
        if (!date) throw new Error("Pick a date for this one-time slot.");
        day = dowOf(new Date(date + "T00:00:00"));
      } else {
        until = $("#euntil").value || "";
      }
      const title = packTitle($("#et").value, kind, date, until);
      if (enabled && clash({ day, title }, s, en, id)) throw new Error("That overlaps another slot of yours. Switch that one off or pick another time.");
      await mutate(id, { title, day, start_h: s, end_h: en, enabled });
      d.close();
    } catch (x) { err.textContent = x.message || String(x); err.hidden = false; }
  })();
  if (f === "fChat") run(async () => {
    const i = $("#cm"), body = i.value.trim(); if (!body) return;
    i.value = "";
    if (C.kind === "group" && C.gid) {
      const m = await sendGroupMsg(C.gid, body);
      C.msgs.push(m);
      paintMsgs();
    } else if (C.peer) {
      const m = await api.send(C.peer.id, body);
      C.msgs.push(m);
      paintMsgs();
    }
  });
  if (f === "fFriend") (async () => {
    const i = $("#fh"), h = i.value.trim(); if (!h) return;
    try { const r = await api.addFriend(h); i.value = ""; await loadFriends(); fnote(r === "accepted" ? "You’re now friends!" : "Request sent. They’ll see it in their Friends list."); }
    catch (x) { fnote(x.message || String(x), true); }
  })();
  if (f === "fNew") run(async () => {
    const gname = $("#gn").value.trim();
    S.gid = await api.createGroup(gname);
    $("#dGrp").close();
    await refresh();
    const created = S.groups.find(x => x.id === S.gid);
    if (created) {
      S.newGroupInvite = { name: created.name, code: created.invite_code };
      render();
      $("#dInv")?.showModal();
    }
  });
  if (f === "fJoin") run(async () => { S.gid = await api.joinGroup($("#gc").value); $("#dGrp").close(); await refresh(); });
});

/* Drag to resize (handles) or to add (drag across an empty day -> always ONE-TIME). Snaps to 15 minutes. */
const snap = x => Math.round(x / STEP) * STEP;
const span = (a, b) => `${fmtR(a, b)} · ${dur(b - a)}`;
let tip = null;
function showTip(e, text) {
  if (!tip) { tip = document.createElement("div"); tip.className = "tip"; document.body.appendChild(tip); }
  tip.textContent = text; tip.style.left = e.clientX + 14 + "px"; tip.style.top = e.clientY - 36 + "px";
}
const hideTip = () => { tip?.remove(); tip = null; };
const cellAt = (d, y) => Math.min(H1 - STEP, Math.max(H0, H0 + Math.floor((y - d.r.top) / d.hh / STEP) * STEP));
document.addEventListener("pointerdown", e => {
  if (e.button !== 0 || !S.user) return;
  const rz = e.target.closest?.(".rz");
  if (rz) {
    const b = findB(rz.dataset.id); if (!b) return;
    const el = rz.closest(".b"), hh = el.parentElement.getBoundingClientRect().height / (H1 - H0), { lo, hi } = bounds(b);
    hg?.remove(); hg = null;
    D = { k: "rz", id: b.id, edge: rz.dataset.edge, y0: e.clientY, hh, s: b.start_h, e: b.end_h, ns: b.start_h, ne: b.end_h, el, lo, hi };
    el.classList.add("dragging"); showTip(e, span(b.start_h, b.end_h));
    rz.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  const day = e.target.closest?.(".day.edit");
  if (day && !e.target.closest(".b.own")) {
    const r = day.getBoundingClientRect(), d = +day.dataset.d, date = day.dataset.date, geo = { r, hh: r.height / (H1 - H0) }, h = cellAt(geo, e.clientY);
    const cand = { day: d, title: packTitle("New slot", "once", date, "") };
    if (clash(cand, h, h + STEP)) return;
    let lo = H0, hi = H1;
    mine().forEach(o => { if (!on(o) || !blocksOverlap(cand, o)) return; if (o.end_h <= h) lo = Math.max(lo, o.end_h); if (o.start_h > h) hi = Math.min(hi, o.start_h); });
    hg?.remove(); hg = null;
    D = { k: "new", d, date, day, ...geo, a: h, s: h, e: h + STEP, x0: e.clientX, y0: e.clientY, moved: false, lo, hi, el: null };
    day.setPointerCapture(e.pointerId); if (e.pointerType === "mouse") e.preventDefault();
  }
});
document.addEventListener("pointermove", e => {
  if (!D) return;
  if (D.k === "rz") {
    const dh = snap((e.clientY - D.y0) / D.hh);
    if (D.edge === "t") D.ns = Math.min(D.e - STEP, Math.max(D.lo, D.s + dh)); else D.ne = Math.max(D.s + STEP, Math.min(D.hi, D.e + dh));
    D.el.style.setProperty("--s", D.ns - H0); D.el.style.setProperty("--n", D.ne - D.ns);
    D.el.classList.toggle("sm", D.ne - D.ns <= 0.5);
    const tm = D.el.querySelector(".tm"); if (tm) tm.textContent = fmtR(D.ns, D.ne);
    showTip(e, span(D.ns, D.ne));
  } else {
    if (!D.moved && Math.hypot(e.clientX - D.x0, e.clientY - D.y0) < 4) return;
    D.moved = true;
    const cur = Math.min(D.hi - STEP, Math.max(D.lo, cellAt(D, e.clientY)));
    D.s = Math.min(D.a, cur); D.e = Math.max(D.a, cur) + STEP;
    if (!D.el) { const c = colOf(S.user.id); D.el = document.createElement("div"); D.el.className = "b new"; D.el.style.cssText = `--c:${c[0]};--bg:${c[1]};--tx:${c[2]}`; D.day.appendChild(D.el); }
    D.el.style.setProperty("--s", D.s - H0); D.el.style.setProperty("--n", D.e - D.s); D.el.textContent = D.e - D.s > 0.5 ? fmtR(D.s, D.e) : "";
    showTip(e, span(D.s, D.e));
  }
});
let hg = null;
document.addEventListener("pointermove", e => {
  if (D || e.pointerType !== "mouse") { hg?.remove(); hg = null; return; }
  const day = e.target.closest?.(".day.edit");
  if (!day || e.target.closest(".b")) { hg?.remove(); hg = null; return; }
  const r = day.getBoundingClientRect(), h = cellAt({ r, hh: r.height / (H1 - H0) }, e.clientY);
  if (!hg) { hg = document.createElement("div"); hg.className = "hg"; }
  if (hg.parentElement !== day) day.appendChild(hg);
  hg.style.setProperty("--s", h - H0);
  hg.dataset.t = fmt(h);
});
async function endDrag(cancel) {
  if (!D) return; const d = D; D = null; S.pend = false; hideTip();
  if (d.k === "new") d.el?.remove();
  try {
    if (d.k === "rz" && !cancel && (d.ns !== d.s || d.ne !== d.e)) await mutate(d.id, { start_h: d.ns, end_h: d.ne });
    else if (d.k === "new" && !cancel && d.moved) {
      const title = packTitle("New slot", "once", d.date, "");
      const row = await createBlock({ title, day: d.d, start_h: d.s, end_h: d.e });
      openEdit(row.id);
    }
  } catch (err) { S.msg = { t: err.message || String(err), err: true }; render(); return; }
  paintLive();
}
document.addEventListener("pointerup", () => endDrag(false));
document.addEventListener("pointercancel", () => endDrag(true));
document.addEventListener("keydown", e => {
  const rz = e.target.closest?.(".rz"); if (!rz || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault(); const b = findB(rz.dataset.id); if (!b) return;
  const { lo, hi } = bounds(b), step = e.shiftKey ? 1 : STEP, dir = (e.key === "ArrowUp" ? -1 : 1) * step, edge = rz.dataset.edge, id = b.id;
  const patch = edge === "t" ? { start_h: Math.min(b.end_h - STEP, Math.max(lo, b.start_h + dir)) } : { end_h: Math.max(b.start_h + STEP, Math.min(hi, b.end_h + dir)) };
  const p = mutate(id, patch); $(`.rz[data-id="${id}"][data-edge="${edge}"]`)?.focus(); run(() => p);
});

/* ===== Direct & Group Chat ===== */
const personName = id => Object.values(S.all).flat().find(m => m.id === id)?.name || S.fr.friends.find(f => f.id === id)?.name || "Friend";

async function loadGroupMsgs(gid) {
  if (api.groupMessages) return api.groupMessages(gid);
  const key = "ut_gchat_" + gid;
  return JSON.parse(localStorage.getItem(key) || "[]");
}
async function sendGroupMsg(gid, body) {
  if (api.sendGroup) return api.sendGroup(gid, body);
  const key = "ut_gchat_" + gid;
  const list = JSON.parse(localStorage.getItem(key) || "[]");
  const msg = { id: Date.now(), sender: S.user.id, sender_name: S.user.name, body, created_at: new Date().toISOString() };
  list.push(msg);
  localStorage.setItem(key, JSON.stringify(list));
  return msg;
}

async function openChat(id, gid) {
  if (gid && gid !== S.gid) { S.gid = gid; await refresh(); }
  if (S.members.some(m => m.id === id)) S.who = id; S.unread[id] = 0; render();
  C.kind = "dm"; C.peer = { id, name: personName(id) }; C.gid = null; C.name = C.peer.name;
  C.msgs = await api.messages(id);
  mountChatBox(C.name, `${S.online.has(id) ? "Online" : "Direct message"}`, colOf(id));
}
async function openGroupChat(gid) {
  if (!gid) return;
  if (gid !== S.gid) { S.gid = gid; await refresh(); }
  S.unread["g:" + gid] = 0; render();
  const g = S.groups.find(x => x.id === gid);
  C.kind = "group"; C.peer = null; C.gid = gid; C.name = g ? g.name : "Group chat";
  C.msgs = await loadGroupMsgs(gid);
  mountChatBox(C.name, `${S.members.length} member${S.members.length > 1 ? "s" : ""}`, hashPal(gid));
}
function mountChatBox(title, sub, pal) {
  let el = $("#chat"); if (!el) { el = document.createElement("div"); el.id = "chat"; document.body.appendChild(el); }
  el.innerHTML = `<section class="chat" role="dialog" aria-label="Chat: ${esc(title)}"><header>${av(title, pal)}<div style="flex:1;min-width:0"><b style="display:block">${esc(title)}</b><small style="color:var(--mut);font-size:11px">${esc(sub)}</small></div><button class="x" data-act="cclose" aria-label="Close chat">×</button></header>
  <div id="cl" class="cl" aria-live="polite"></div><form id="fChat"><input id="cm" maxlength="1000" required autocomplete="off" aria-label="Message" placeholder="Message ${esc(title)}"><button class="cta" type="submit">Send</button></form></section>`;
  paintMsgs(); $("#cm").focus();
}
function paintMsgs() {
  const l = $("#cl"); if (!l) return;
  l.innerHTML = C.msgs.length ? C.msgs.map(m => {
    const isMe = m.sender === S.user.id;
    const mc = colOf(m.sender);
    const who = C.kind === "group" && !isMe ? `<b style="display:block;font-size:10.5px;color:${mc[2]};margin-bottom:2px">${esc(m.sender_name || personName(m.sender))}</b>` : "";
    return `<div class="m ${isMe ? "me" : "them"}">${who}${esc(m.body)}<small>${new Date(m.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div>`;
  }).join("") : '<p class="hint">Say hi and plan something with the group.</p>';
  l.scrollTop = l.scrollHeight;
}
function closeChat() { C.peer = null; C.gid = null; $("#chat")?.remove(); }
function onIncoming(m) {
  if (m.group_id) {
    if (C.kind === "group" && C.gid === m.group_id) { C.msgs.push(m); paintMsgs(); }
    else if (m.sender !== S.user.id) { S.unread["g:" + m.group_id] = (S.unread["g:" + m.group_id] || 0) + 1; render(); }
    return;
  }
  if (C.kind === "dm" && C.peer && m.sender === C.peer.id) { C.msgs.push(m); paintMsgs(); }
  else if (m.sender !== S.user.id) { S.unread[m.sender] = (S.unread[m.sender] || 0) + 1; render(); }
}

async function boot() {
  S.user = await api.session();
  if (S.user) {
    S.who = S.user.id; await loadFriends(); await refresh(); unsubF?.(); unsubF = api.subscribeFriends(loadFriends); unsub?.(); unsub = api.subscribe(onIncoming);
    unsubB?.(); unsubB = api.subscribeBlocks(onBlockEvent, st => { S.live = st === "SUBSCRIBED"; paintLive(); });
  } else render();
}
if (!DEMO) sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") { S.user = null; render(); } });
run(boot);