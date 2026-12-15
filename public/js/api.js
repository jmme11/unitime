/* Data layer: Supabase when configured, otherwise a localStorage demo. */
const CFG = window.UNITIME_CONFIG || {};
export const DEMO = !CFG.url;
export const sb = DEMO ? null : window.supabase.createClient(CFG.url, CFG.key);

<<<<<<< HEAD
=======
// Current user id, read from the locally stored session. Unlike sb.auth.getUser() this makes no network
// call, so it can't come back empty and can't sign you out as a side effect.
async function uid() {
  const { data } = await sb.auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw new Error("Your session expired. Please sign in again.");
  return id;
}

>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
const seed = {
  me: "1,9,11,Math;1,13,15,English;2,10,12,History;3,8,10,Physics;3,13,15,English;4,9,11,Math;4,14,16,Lab;5,10,12,History;6,10,12,Org Meeting",
  mika: "1,8,10,Biology;1,13,16,Chem Lab;2,9,11,Calculus;2,14,16,Statistics;3,11,13,Philosophy;4,9,11,Calculus;4,13,15,Biology;5,8,10,Chemistry;5,14,16,Statistics;6,9,11,Tutoring;7,12,14,Family Lunch",
  don: "1,10,12,Economics;1,14,16,Marketing;2,8,10,Accounting;2,14,15,Law;3,9,12,Business Math;4,10,12,Economics;4,15,17,Finance;5,9,11,Accounting;5,13,14,Law;6,13,17,Part-time Job;7,13,15,Part-time Job",
  fai: "1,9,11,Design;1,15,17,Studio;2,11,12,Typography;2,15,17,Drawing;3,8,10,Design;3,14,16,Art History;4,8,10,Design;4,13,15,Drawing;5,11,12,Typography;5,15,17,Studio;6,10,12,Studio"
};
function demoDB() {
  let d = JSON.parse(localStorage.getItem("unitime_demo") || "null");
  if (!d) {
    d = { blocks: [], n: 0 };
    for (const [u, s] of Object.entries(seed)) s.split(";").forEach(r => { const [dy, a, b, t] = r.split(","); d.blocks.push({ id: ++d.n, user_id: u, title: t, day: +dy - 1, start_h: +a, end_h: +b }); });
    localStorage.setItem("unitime_demo", JSON.stringify(d));
  }
  return d;
}
const save = d => localStorage.setItem("unitime_demo", JSON.stringify(d));

// Group message tag helpers (stores group messages inside the existing messages table without schema changes)
const GTAG = gid => `[grp:${gid}] `;
<<<<<<< HEAD
function parseRow(row) {
  const m = String(row.body || "").match(/^\[grp:([^\]]+)\]\s([\s\S]*)$/);
  return m ? { ...row, group_id: m[1], body: m[2] } : row;
=======
// Group invites sent as a DM are tagged "[inv:CODE:encoded-name] text" so the chat can show a Join card.
const INV = (code, name) => `[inv:${code}:${encodeURIComponent(name)}] Join my group “${name}” on Unitime with invite code ${code}`;
function parseRow(row) {
  const body = String(row.body || "");
  const g = body.match(/^\[grp:([^\]]+)\]\s([\s\S]*)$/);
  if (g) return { ...row, group_id: g[1], body: g[2] };
  const i = body.match(/^\[inv:([A-Za-z0-9_-]+):([^\]]*)\]\s?([\s\S]*)$/);
  if (i) { let name = i[2]; try { name = decodeURIComponent(name); } catch {} return { ...row, invite: { code: i[1], name }, body: i[3] }; }
  return row;
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
}

// Demo friends: a few people who can be found by name, and one request already waiting for you.
const DEMO_USERS = { ria: { name: "Ria", code: "ria123" }, paolo: { name: "Paolo", code: "paolo1" }, jules: { name: "Jules", code: "jules1" } };
const frDB = () => { let d = JSON.parse(localStorage.getItem("unitime_demo_fr") || "null"); if (!d) { d = { n: 1, rows: [{ id: 1, peer: "jules", dir: "in", status: "pending" }] }; localStorage.setItem("unitime_demo_fr", JSON.stringify(d)); } return d; };
const frSave = d => localStorage.setItem("unitime_demo_fr", JSON.stringify(d));
let demoFrCb = null;
let demoCb = null;
export const api = DEMO ? {
  async session() { const u = localStorage.getItem("unitime_user"); return u ? { id: "me", name: u } : null; },
  async signUp(name, email) { localStorage.setItem("unitime_user", name); return { user: { id: "me", name } }; },
  async signIn(email) { localStorage.setItem("unitime_user", email.split("@")[0]); },
  async signOut() { localStorage.removeItem("unitime_user"); },
  async groups() { return [{ id: "g1", name: "Barkada", invite_code: "demo01" }]; },
  async members() { const n = localStorage.getItem("unitime_user") || "You"; return [{ id: "me", name: n }, { id: "mika", name: "Mika" }, { id: "don", name: "Don" }, { id: "fai", name: "Fai" }]; },
  async blocks() { return demoDB().blocks; },
  async addBlock(b) { const d = demoDB(), row = { enabled: true, ...b, id: ++d.n, user_id: "me" }; d.blocks.push(row); save(d); return row; },
  async updateBlock(id, patch) {
    const d = demoDB(), b = d.blocks.find(x => x.id === id && x.user_id === "me");
    if (!b) throw new Error("You can only edit your own schedule."); Object.assign(b, patch); save(d); return { ...b };
  },
  async delBlock(id) { const d = demoDB(); d.blocks = d.blocks.filter(x => x.id !== id); save(d); },
  async friends() {
    const out = { friends: [], incoming: [], outgoing: [], code: "you123" };
    frDB().rows.forEach(r => { const p = { fid: r.id, id: r.peer, name: DEMO_USERS[r.peer].name }; if (r.status === "accepted") out.friends.push(p); else if (r.dir === "in") out.incoming.push(p); else out.outgoing.push(p); });
    return out;
  },
  async addFriend(handle) {
    const h = handle.trim().replace(/^@/, "").toLowerCase(), key = Object.keys(DEMO_USERS).find(k => DEMO_USERS[k].name.toLowerCase() === h);
    if (!key) throw new Error("No user found with that name.");
    const d = frDB(), ex = d.rows.find(r => r.peer === key);
    if (ex) {
      if (ex.status === "accepted") throw new Error("You’re already friends.");
      if (ex.dir === "out") throw new Error("Request already sent.");
      ex.status = "accepted"; frSave(d); return "accepted";
    }
    const row = { id: ++d.n, peer: key, dir: "out", status: "pending" }; d.rows.push(row); frSave(d);
    setTimeout(() => { const c = frDB(), r = c.rows.find(x => x.id === row.id); if (r) { r.status = "accepted"; frSave(c); demoFrCb?.(); } }, 2500);
    return "sent";
  },
  async acceptFriend(fid) { const d = frDB(), r = d.rows.find(x => x.id === +fid); if (r) r.status = "accepted"; frSave(d); },
  async removeFriend(fid) { const d = frDB(); d.rows = d.rows.filter(x => x.id !== +fid); frSave(d); },
  subscribeFriends(cb) { demoFrCb = cb; return () => { demoFrCb = null; }; },
  async createGroup() { throw new Error("Groups need the Supabase backend. Add your keys to try it."); },
<<<<<<< HEAD
  async joinGroup() { throw new Error("Groups need the Supabase backend. Add your keys to try it."); },
=======
  async joinGroup(code) { if (String(code).trim().toLowerCase() === "demo01") return "g1"; throw new Error("Invalid invite code"); },
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
  async messages(peer) {
    return JSON.parse(localStorage.getItem("unitime_demo_msgs") || "[]")
      .map(parseRow)
      .filter(m => !m.group_id && (m.sender === peer || m.recipient === peer));
  },
  async send(peer, body) {
    const all = JSON.parse(localStorage.getItem("unitime_demo_msgs") || "[]"), m = { id: Date.now(), sender: "me", recipient: peer, body, created_at: new Date().toISOString() };
    all.push(m); localStorage.setItem("unitime_demo_msgs", JSON.stringify(all));
    setTimeout(() => {
      const r = { id: Date.now() + 1, sender: peer, recipient: "me", body: ["Sure, sounds good!", "I'm free then 👍", "Let's do it", "Can we move it a bit later?"][Math.floor(Math.random() * 4)], created_at: new Date().toISOString() };
      const cur = JSON.parse(localStorage.getItem("unitime_demo_msgs") || "[]"); cur.push(r); localStorage.setItem("unitime_demo_msgs", JSON.stringify(cur)); demoCb?.(r);
    }, 1200);
<<<<<<< HEAD
    return m;
=======
    return parseRow(m);
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
  },
  async groupMessages(gid) {
    return JSON.parse(localStorage.getItem("unitime_demo_msgs") || "[]")
      .map(parseRow)
      .filter(m => m.group_id === gid);
  },
  async sendGroup(gid, body) {
    const all = JSON.parse(localStorage.getItem("unitime_demo_msgs") || "[]");
    const raw = { id: Date.now(), sender: "me", recipient: "me", body: GTAG(gid) + body, created_at: new Date().toISOString() };
    all.push(raw); localStorage.setItem("unitime_demo_msgs", JSON.stringify(all));
    setTimeout(() => {
      const peers = ["mika", "don", "fai"];
      const from = peers[Math.floor(Math.random() * peers.length)];
      const r = { id: Date.now() + 1, sender: from, recipient: "me", body: GTAG(gid) + ["G!", "Works for me!", "What time are we meeting?", "Count me in 🙌"][Math.floor(Math.random() * 4)], created_at: new Date().toISOString() };
      const cur = JSON.parse(localStorage.getItem("unitime_demo_msgs") || "[]"); cur.push(r); localStorage.setItem("unitime_demo_msgs", JSON.stringify(cur));
      demoCb?.(parseRow(r));
    }, 1200);
    return parseRow(raw);
  },
  subscribe(cb) { demoCb = cb; return () => { demoCb = null; }; },
  subscribeBlocks(cb, onStatus) {
    const onStore = e => { if (e.key === "unitime_demo") cb({ eventType: "RELOAD" }); };
    addEventListener("storage", onStore);
    const t = setInterval(() => {
      const d = demoDB(), pool = d.blocks.filter(b => b.user_id !== "me"); if (!pool.length) return;
      const b = pool[Math.floor(Math.random() * pool.length)], r = Math.random();
      const clash = (s, e) => d.blocks.some(o => o !== b && o.user_id === b.user_id && o.day === b.day && o.enabled !== false && o.start_h < e && o.end_h > s);
      if (r < 0.4) { if (b.enabled === false && clash(b.start_h, b.end_h)) return; b.enabled = b.enabled === false; }
      else if (r < 0.7 && b.end_h < 17 && !clash(b.start_h, b.end_h + 0.25)) b.end_h += 0.25;
      else if (b.end_h - b.start_h > 0.5) b.end_h -= 0.25; else return;
      save(d); cb({ eventType: "UPDATE", new: { ...b } });
    }, 9000);
    setTimeout(() => onStatus?.("SUBSCRIBED"), 300);
    return () => { removeEventListener("storage", onStore); clearInterval(t); };
  },
  presence(gid, uid, cb) { const t = setTimeout(() => cb(new Set(["me", "mika", "fai"])), 400); return () => clearTimeout(t); }
} : {
  async session() { const { data } = await sb.auth.getSession(); const u = data.session?.user; return u ? { id: u.id, name: u.user_metadata?.display_name || u.email } : null; },
  async signUp(name, email, pw) {
    const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { display_name: name }, emailRedirectTo: location.origin + location.pathname } });
    if (error) throw error; return data;
  },
  async signIn(email, pw) { const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) throw error; },
  async signOut() { await sb.auth.signOut(); },
  async groups(uid) { const { data, error } = await sb.from("group_members").select("groups(id,name,invite_code)").eq("user_id", uid); if (error) throw error; return data.map(r => r.groups); },
  async members(gid) { const { data, error } = await sb.from("group_members").select("user_id, profiles(display_name)").eq("group_id", gid); if (error) throw error; return data.map(r => ({ id: r.user_id, name: r.profiles.display_name })); },
  async blocks(ids) { const { data, error } = await sb.from("blocks").select("*").in("user_id", ids); if (error) throw error; return data; },
  async addBlock(b) { const { data, error } = await sb.from("blocks").insert(b).select().single(); if (error) throw error; return data; },
  async updateBlock(id, patch) { const { data, error } = await sb.from("blocks").update(patch).eq("id", id).select().single(); if (error) throw error; return data; },
  async delBlock(id) { const { error } = await sb.from("blocks").delete().eq("id", id); if (error) throw error; },
  async friends(uid) {
    const { data: rows, error } = await sb.from("friendships").select("id,requester,addressee,status"); if (error) throw error;
    const other = r => r.requester === uid ? r.addressee : r.requester, peers = rows.map(other);
    let names = {};
    if (peers.length) { const { data, error: e2 } = await sb.from("profiles").select("id,display_name").in("id", peers); if (e2) throw e2; names = Object.fromEntries(data.map(p => [p.id, p.display_name])); }
    const { data: me, error: e3 } = await sb.from("profiles").select("friend_code").eq("id", uid).single(); if (e3) throw e3;
    const out = { friends: [], incoming: [], outgoing: [], code: me.friend_code };
    rows.forEach(r => { const p = { fid: r.id, id: other(r), name: names[other(r)] || "Friend" }; if (r.status === "accepted") out.friends.push(p); else if (r.addressee === uid) out.incoming.push(p); else out.outgoing.push(p); });
    return out;
  },
  async addFriend(handle) { const { data, error } = await sb.rpc("send_friend_request", { handle }); if (error) throw error; return data; },
  async acceptFriend(fid) { const { error } = await sb.rpc("accept_friend_request", { fid }); if (error) throw error; },
  async removeFriend(fid) { const { error } = await sb.from("friendships").delete().eq("id", fid); if (error) throw error; },
  subscribeFriends(cb) {
    const ch = sb.channel("friends-live").on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => cb()).subscribe();
    return () => sb.removeChannel(ch);
  },
  async createGroup(name) { const { data, error } = await sb.from("groups").insert({ name }).select().single(); if (error) throw error; return data.id; },
  async joinGroup(code) { const { data, error } = await sb.rpc("join_group", { code }); if (error) throw error; return data; },
  async messages(peer) {
<<<<<<< HEAD
    const me = (await sb.auth.getUser()).data.user.id;
=======
    const me = await uid();
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
    const { data, error } = await sb.from("messages").select("*")
      .or(`and(sender.eq.${me},recipient.eq.${peer}),and(sender.eq.${peer},recipient.eq.${me})`)
      .not("body", "like", "[grp:%")
      .order("created_at").limit(200);
<<<<<<< HEAD
    if (error) throw error; return data;
  },
  async send(peer, body) { const { data, error } = await sb.from("messages").insert({ recipient: peer, body }).select().single(); if (error) throw error; return data; },
  async groupMessages(gid) {
    const me = (await sb.auth.getUser()).data.user.id;
=======
    if (error) throw error; return data.map(parseRow);
  },
  async send(peer, body) { const { data, error } = await sb.from("messages").insert({ recipient: peer, body }).select().single(); if (error) throw error; return parseRow(data); },
  async groupMessages(gid) {
    const me = await uid();
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
    const { data, error } = await sb.from("messages").select("*")
      .eq("recipient", me)
      .like("body", `${GTAG(gid)}%`)
      .order("created_at").limit(200);
    if (error) throw error;
    return data.map(parseRow);
  },
  async sendGroup(gid, body) {
<<<<<<< HEAD
    const me = (await sb.auth.getUser()).data.user.id;
=======
    const me = await uid();
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
    const mems = await api.members(gid);
    const ids = [...new Set([me, ...mems.map(m => m.id)])];
    const tagged = GTAG(gid) + body;
    const rows = ids.map(uid => ({ recipient: uid, body: tagged }));
    const { data, error } = await sb.from("messages").insert(rows).select();
    if (error) throw error;
    const mineRow = data.find(r => r.recipient === me) || data[0];
    return parseRow(mineRow);
  },
  subscribeBlocks(cb, onStatus) {
    const ch = sb.channel("blocks-live").on("postgres_changes", { event: "*", schema: "public", table: "blocks" }, cb).subscribe(s => onStatus?.(s));
    return () => sb.removeChannel(ch);
  },
  presence(gid, uid, cb) {
    const ch = sb.channel("here-" + gid, { config: { presence: { key: uid } } });
    ch.on("presence", { event: "sync" }, () => cb(new Set(Object.keys(ch.presenceState())))).subscribe(s => { if (s === "SUBSCRIBED") ch.track({ at: Date.now() }); });
    return () => sb.removeChannel(ch);
  },
  subscribe(cb) {
<<<<<<< HEAD
    sb.auth.getUser().then(({ data }) => {
      const me = data.user.id;
=======
    uid().then(me => {
      if (api._ch) sb.removeChannel(api._ch);
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
      const ch = sb.channel("dm-" + me).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `recipient=eq.${me}` }, p => {
        const msg = parseRow(p.new);
        if (msg.group_id && msg.sender === me) return; // already appended optimistically on send
        cb(msg);
      }).subscribe();
      api._ch = ch;
<<<<<<< HEAD
    });
    return () => { if (api._ch) sb.removeChannel(api._ch); };
  }
};
=======
    }).catch(() => {});
    return () => { if (api._ch) { sb.removeChannel(api._ch); api._ch = null; } };
  }
};
// Invite a friend to one of your groups: sends them a DM with a Join card.
api.sendInvite = (peer, code, name) => api.send(peer, INV(code, name));
>>>>>>> ffc7c18763761b068ff855a2f66d8238af62aa62
