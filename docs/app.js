{
const $ = (id) => document.getElementById(id);
const D = globalThis.MERIDIAN, engine = ProcurementEngine.create(D);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const inr = (n) => "₹" + n.toLocaleString("en-IN");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (t, o = {}) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...o });
const band = (amount) => ["white", "canary", "pink"][engine.requiredStages(amount).length - 1];
const paper = (amount) => `--c:var(--${band(amount)})`;
const REPO = "https://github.com/abhinav322/enterprise-procurement-business-analysis/tree/main/";

/* ---------- sound: made in the browser, off until asked for ---------- */
let audio = null;
$("sound").onclick = () => {
  if (audio) { audio.close(); audio = null; } else { audio = new (window.AudioContext || webkitAudioContext)(); thud(); }
  $("sound").textContent = audio ? "Sound on" : "Sound off";
  $("sound").setAttribute("aria-pressed", !!audio);
};
function thud(delay = 0) {
  if (!audio) return;
  const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
  g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.21);
  const b = audio.createBuffer(1, 2400, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3 * 0.35;
  const n = audio.createBufferSource(); n.buffer = b; n.connect(audio.destination); n.start(t);
}

/* ---------- requirements dock ---------- */
const REQS = [
  ["FR-01", "Create a request", "Checks the entries, works out the total and gives it a number", "BR-01"],
  ["FR-02", "Track your own requests", "An employee sees only what they asked for", "BR-01"],
  ["FR-03", "Show the approval stage", "Which desk has it, and what was decided", "BR-02"],
  ["FR-04", "Route by value", "₹50,000 and ₹2,50,000 decide who must sign", "BR-03"],
  ["FR-05", "Record a decision", "Approve or reject, with the time", "BR-03"],
  ["FR-06", "Pending approval queue", "Filter by desk or by overdue, oldest first", "BR-04"],
  ["FR-07", "Overdue flag", "Turns red after 48 hours at one desk", "BR-04"],
  ["FR-09", "Find invoice mismatches", "Compares order, receipt and invoice", "BR-06"],
  ["FR-10", "Track how they are resolved", "Assign, note, resolve or reopen, with history", "BR-06"],
  ["FR-11", "Role-based access", "The wrong desk cannot approve, and the attempt is recorded", "BR-07"],
];
const done = new Set();
function tested(...ids) {
  const fresh = ids.filter((id) => !done.has(id));
  if (!fresh.length) return;
  fresh.forEach((id) => done.add(id));
  drawDock();
  $("docknews").textContent = "Tested: " + fresh.map((id) => REQS.find((r) => r[0] === id)[1]).join(", ");
}
function drawDock() {
  $("dockcount").textContent = done.size === REQS.length ? "All 10 requirements tested" : `${done.size} of ${REQS.length} requirements tested`;
  $("boxes").innerHTML = REQS.map((r) => `<i class="${done.has(r[0]) ? "on" : ""}"></i>`).join("");
  $("reqlist").innerHTML = REQS.map(([id, name, text, br]) => `<li><b>${id}</b><span><b>${name}</b><small>${text}. Comes from ${br}.</small></span><b class="${done.has(id) ? "done" : ""}">${done.has(id) ? "Tested" : "Not yet"}</b></li>`).join("")
    + `<li><b>FR-08</b><span><b>Supplier reporting</b><small>Built in the Power BI dashboard.</small></span><b>Dashboard</b></li><li><b>FR-12</b><span><b>ERP data exchange</b><small>Left for a later phase.</small></span><b>Not built</b></li>`;
}
$("dockbtn").onclick = () => $("reqs").showModal();
drawDock();

/* ---------- the floor: 409 slips over eight months ---------- */
const floor = $("floor"), fx = floor.getContext("2d");
const T0 = Math.min(...D.requisitions.map((r) => r.created)) - 86400, T1 = D.snapshot;
const TRAYS = [["Department", "Manager"], ["Finance", "Controller"], ["Head of", "Procurement"], ["On", "order"], ["Matched", "and closed"], ["Invoice", "mismatch"], ["Rejected", ""]];
const DESK = { "Department Manager": 0, "Finance Controller": 1, "Head of Procurement": 2 };
const slips = D.requisitions.map((r, i) => ({ r, tray: -1, x: 0, y: 0, vx: 0, vy: 0, a: 0, color: { white: "#ffffff", canary: "#ffd83d", pink: "#ffb3c4" }[band(r.amount)], bad: !!ProcurementEngine.exceptionType(r), tilt: ((i * 37) % 13 - 6) / 70 }));
let boxes = [], W = 0, H = 0, clock = T0, playing = !calm, last = 0, settled = false;
if (calm) clock = T1;

// Where is this request at time t? Returns [tray, time it arrived].
function where(s, t) {
  const r = s.r;
  if (t < r.created) return null;
  for (const a of r.approvals) {
    if (a.decided == null || t < a.decided) return [DESK[a.role], a.assigned];
    if (a.decision === "Rejected") return [6, a.decided];
  }
  const o = r.order;
  if (!o || !o.delivered || t < o.delivered || !o.invoice || t < o.invoice.at) return [3, r.approvals.at(-1).decided];
  return [s.bad ? 5 : 4, o.invoice.at];
}
function fit(canvas, ctx) {
  const k = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * k; canvas.height = h * k; ctx.setTransform(k, 0, 0, k, 0, 0);
  return [w, h];
}
function layout() {
  [W, H] = fit(floor, fx);
  const small = W < 700, rows = small ? [[0, 1, 2], [3, 4], [5, 6]] : [[0, 1, 2, 3, 4, 5, 6]];
  const share = small ? { 3: 1, 4: 2.4 } : { 3: 0.75, 4: 1.55, 5: 0.9, 6: 0.8 };
  const heights = small ? [0.33, 0.39, 0.28] : [1];
  boxes = []; let top = 0;
  rows.forEach((row, n) => {
    const h = H * heights[n], gap = small ? 10 : 16, sum = row.reduce((s, i) => s + (share[i] || 1), 0);
    let x = 0;
    for (const i of row) { const w = (W - gap * (row.length - 1)) * (share[i] || 1) / sum; boxes[i] = { x, y: top, w, h: h - (small ? 12 : 0), small }; x += w + gap; }
    top += h;
  });
  drawSpark();
}
function frame(ms) {
  const dt = Math.min(50, ms - last || 16); last = ms;
  if (playing) {
    clock += (T1 - T0) * dt / 34000;
    if (clock >= T1) { clock = T1; playing = false; $("play").textContent = "Replay"; }
    $("time").value = (clock - T0) / (T1 - T0) * 1000;
  }
  draw(dt);
  requestAnimationFrame(frame);
}
function draw(dt) {
  const piles = TRAYS.map(() => []);
  for (const s of slips) {
    const at = where(s, clock);
    if (!at) { s.tray = -1; s.a = 0; continue; }
    if (s.tray < 0) { s.x = -20; s.y = boxes[0].y + boxes[0].h * 0.4; s.vx = s.vy = 0; }
    s.tray = at[0]; s.since = at[1]; piles[at[0]].push(s);
  }
  fx.clearRect(0, 0, W, H);
  piles.forEach((pile, i) => {
    const b = boxes[i], late = i < 3 ? pile.filter((s) => (clock - s.since) / 3600 > 48).length : 0;
    fx.fillStyle = "#182b7c"; fx.fillRect(b.x, b.y, b.w, b.h);
    fx.fillStyle = "#fff"; fx.textBaseline = "top";
    const pad = b.small ? 8 : 14, label = TRAYS[i].join(" ").trim();
    fx.font = `600 ${b.small ? 13 : 16}px Archivo, Arial`;
    const oneLine = fx.measureText(label).width < b.w - pad * 2;
    if (oneLine) fx.fillText(label, b.x + pad, b.y + pad); else TRAYS[i].forEach((l, k) => fx.fillText(l, b.x + pad, b.y + pad + k * (b.small ? 15 : 19)));
    const ty = b.y + pad + (b.small ? (oneLine && b.w > 170 ? 17 : 31) : 40);
    fx.font = `750 ${b.small ? 25 : 42}px Archivo, Arial`; fx.fillText(pile.length, b.x + pad, ty);
    if (late) {
      const w = fx.measureText(pile.length).width;
      fx.fillStyle = "#ff9d88"; fx.font = `600 ${b.small ? 13 : 16}px Archivo, Arial`;
      fx.fillText(`${late} late`, b.x + pad + w + 8, ty + (b.small ? 10 : 20));
    }
    // Slips are stacked from the bottom of the tray, newest on top.
    pile.sort((m, n) => m.since - n.since || m.r.id - n.r.id);
    const sw = b.small ? 9 : 13, sh = b.small ? 12 : 17, cols = Math.max(1, Math.floor((b.w - pad * 2 + 3) / (sw + 3)));
    const room = b.y + b.h - pad - (ty + (b.small ? 30 : 52)), rowsN = Math.ceil(pile.length / cols);
    const step = Math.min(sh + 3, rowsN > 1 ? (room - sh) / (rowsN - 1) : sh);
    pile.forEach((s, n) => {
      const tx = b.x + pad + (n % cols) * (sw + 3), tyy = b.y + b.h - pad - sh - Math.floor(n / cols) * step;
      if (calm || settled) { s.x = tx; s.y = tyy; } else {
        const k = dt / 1000; s.vx += ((tx - s.x) * 90 - s.vx * 15) * k; s.vy += ((tyy - s.y) * 90 - s.vy * 15) * k; s.x += s.vx * k; s.y += s.vy * k;
      }
      s.w = sw; s.h = sh; s.red = i < 3 && (clock - s.since) / 3600 > 48;
    });
  });
  settled = false;
  for (const pile of piles) for (const s of pile) {
    fx.save(); fx.translate(s.x + s.w / 2, s.y + s.h / 2);
    fx.rotate(s.tilt + Math.max(-0.5, Math.min(0.5, s.vx / 1500)));
    fx.fillStyle = s.red ? "#ff5a3c" : s.color; fx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
    fx.fillStyle = "#141b3a55"; fx.fillRect(-s.w / 2, s.h / 2 - 1, s.w, 1);
    fx.fillRect(-s.w / 2 + 2, -s.h / 2 + 3, s.w - 5, 1.2); fx.fillRect(-s.w / 2 + 2, -s.h / 2 + 6, s.w - 7, 1.2);
    fx.restore();
  }
  $("date").textContent = day(clock, { year: "numeric" });
}
// Behind the slider: how many requests were waiting for approval on each day.
function drawSpark() {
  const c = $("spark"), x = c.getContext("2d"), [w, h] = fit(c, x), n = 160, v = [];
  for (let i = 0; i <= n; i++) v.push(slips.filter((s) => { const p = where(s, T0 + (T1 - T0) * i / n); return p && p[0] < 3; }).length);
  const max = Math.max(...v); x.fillStyle = "#8fa3f0"; x.beginPath(); x.moveTo(0, h);
  v.forEach((k, i) => x.lineTo(w * i / n, h - 3 - k / max * (h - 6))); x.lineTo(w, h); x.fill();
}
$("play").onclick = () => {
  if (clock >= T1) { clock = T0; slips.forEach((s) => { s.tray = -1; }); }
  playing = !playing; $("play").textContent = playing ? "Pause" : "Play";
};
$("time").oninput = (e) => { playing = false; clock = T0 + (T1 - T0) * e.target.value / 1000; $("play").textContent = clock >= T1 ? "Replay" : "Play"; };
if (calm) { $("play").textContent = "Replay"; $("time").value = 1000; }
new ResizeObserver(() => { layout(); settled = true; }).observe(floor);
layout(); requestAnimationFrame(frame);

/* ---------- the desks ---------- */
const SEATS = [
  { user: 1, name: "Asha Raman", role: "Employee, IT" },
  { user: 10, name: "Department Manager", desk: "Department Manager" },
  { user: 11, name: "Finance Controller", desk: "Finance Controller" },
  { user: 12, name: "Head of Procurement", desk: "Head of Procurement" },
];
let seat = 0, open = null, filter = "mine", mine = null, busy = false;
const form = { category: "Hardware", vendor: 1, item: "Laptops for new joiners", qty: 5, price: 9000, needed: "2026-11-30" };
const PRICES = [500, 1000, 2000, 3000, 4500, 6000, 7500, 9000, 10000, 10001, 12000, 15000, 20000, 30000, 40000, 50000, 50001, 60000, 75000, 90000];

const STAMP = { Approved: "", Rejected: "no" };
function signatures(amount, approvals = [], hit) {
  const need = engine.requiredStages(amount);
  return `<div class="sign">${Object.keys(DESK).map((role, i) => {
    const a = approvals.find((x) => x.role === role), needed = need.includes(role);
    const note = !needed ? "Not needed" : a ? (a.decided ? day(a.decided) : "Waiting here") : "";
    return `<div class="${needed ? "" : "off"}">${role}${a && a.decided ? `<span class="stamp ${STAMP[a.decision]} ${hit === role ? "hit" : ""}">${a.decision}</span>` : ""}<small>${note}</small></div>`;
  }).join("")}</div>`;
}
function drawSeats() {
  $("seats").innerHTML = SEATS.map((s, i) => {
    const n = s.desk ? engine.queue(s.user, { role: s.desk }).length : 0;
    const call = i !== seat && mine && s.desk && engine.pending(mine)?.role === s.desk;
    return `<button type="button" role="tab" aria-selected="${i === seat}" class="${call ? "call" : ""}" data-i="${i}">${s.name}<small>${call ? "Your request is here" : s.desk ? `${n} waiting` : s.role}</small></button>`;
  }).join("");
}
$("seats").onclick = (e) => { const b = e.target.closest("button"); if (b && !busy) sit(+b.dataset.i); };
$("seats").onkeydown = (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (step && !busy) { sit((seat + step + 4) % 4); $("seats").children[seat].focus(); }
};
function sit(i) {
  seat = i; filter = "mine"; open = null;
  const s = SEATS[i];
  if (s.desk) {
    const q = engine.queue(s.user, { role: s.desk });
    open = (mine && q.find((x) => x.r === mine) || q[0])?.r || null;
    tested("FR-06");
  } else tested("FR-02");
  drawTray(); drawBlotter("in");
}
function drawTray() {
  drawSeats();
  const s = SEATS[seat]; let rows;
  if (!s.desk) {
    $("traytitle").textContent = "Your requests";
    $("traynote").textContent = `${day(engine.state.now, { year: "numeric" })}. Only Asha’s own requests show here.`;
    $("filters").innerHTML = `<button type="button" data-f="new" aria-pressed="${!open}">New request</button>`;
    rows = engine.list(s.user).map((r) => ({ r, right: r.status, sub: r.status === "Pending" ? `With ${engine.pending(r).role}` : `Closed ${day(r.approvals.at(-1).decided)}` }));
  } else {
    const all = engine.queue(s.user), own = all.filter((x) => x.a.role === s.desk);
    const list = filter === "mine" ? own : filter === "late" ? own.filter((x) => engine.overdue(x.a)) : all;
    $("traytitle").textContent = "In-tray";
    $("traynote").textContent = `${day(engine.state.now, { year: "numeric" })}. Oldest first, red after 48 hours.`;
    $("filters").innerHTML = [["mine", `This desk ${own.length}`], ["late", `Late ${own.filter((x) => engine.overdue(x.a)).length}`], ["all", `All desks ${all.length}`]]
      .map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join("");
    rows = list.map(({ r, a }) => ({ r, right: inr(r.amount), sub: `${r.department}${filter === "all" ? `, with ${a.role}` : ""}`, age: engine.ageHours(a), late: engine.overdue(a) }));
  }
  const top = $("queue").scrollTop;
  $("queue").innerHTML = rows.map(({ r, right, sub, age, late }) => `<li><button type="button" data-id="${r.id}" aria-current="${r === open}" style="${paper(r.amount)}"><b>${r.id} ${r === mine ? "(yours)" : ""}</b><b>${right}</b><span>${sub}</span><span class="${late ? "late" : ""}">${age == null ? inr(r.amount) : age < 1 ? "Just now" : Math.round(age) + " hours"}</span></button></li>`).join("") || `<li class="empty">Nothing waiting. Try another desk.</li>`;
  $("queue").scrollTop = top;
}
$("filters").onclick = (e) => {
  const f = e.target.closest("button")?.dataset.f; if (!f || busy) return;
  if (f === "new") { open = null; drawBlotter("in"); } else { filter = f; $("queue").scrollTop = 0; if (f === "late") tested("FR-07"); }
  drawTray();
};
$("queue").onclick = (e) => {
  const b = e.target.closest("button"); if (!b || busy) return;
  open = engine.state.requisitions.find((r) => r.id === +b.dataset.id);
  tested("FR-03"); drawTray(); drawBlotter("in");
  if (innerWidth <= 900) $("seats").scrollIntoView({ block: "start" });
};
$("clock").onclick = () => { if (busy) return; engine.advance(24); tested("FR-07"); drawTray(); if (open) drawBlotter(); };

function drawBlotter(cls = "", msg = "", hit) {
  const s = SEATS[seat], box = $("blotter");
  if (!open && s.desk) { box.innerHTML = `<p class="nothing">This desk is clear. Skip 24 hours, or raise a new request as Asha.</p>`; return; }
  if (!open) return drawForm(cls);
  const r = open, a = engine.pending(r), who = engine.actor(r.requester), v = D.vendors.find((x) => x.id === r.vendor);
  const status = r.status === "Pending" ? `Waiting for the ${a.role}${engine.overdue(a) ? `, ${Math.round(engine.ageHours(a))} hours so far` : ""}.` : `${r.status} on ${day(r.approvals.at(-1).decided)}.`;
  box.innerHTML = `<article class="sheet ${cls}" style="${paper(r.amount)}"><header><h3>Purchase requisition</h3><b>No. ${r.id}</b></header>
    <div class="cells"><div class="full">Item<output>${esc(r.item)}</output></div><div class="half mfull">Requested by<output>${esc(who.name)}, ${esc(r.department)}</output></div><div class="half mfull">Vendor<output>${esc(v.name)}</output></div>
    <div>Quantity<output>${r.qty}</output></div><div>Unit price<output>${inr(r.price)}</output></div><div class="mfull">Needed by<output>${day(Date.parse(r.needed) / 1000)}</output></div></div>
    <div class="total"><span>Total</span><strong>${inr(r.amount)}</strong></div>${signatures(r.amount, r.approvals, hit)}
    ${s.desk && r.status === "Pending" ? `<div class="acts"><button class="btn ok" type="button" data-d="Approved">Approve</button><button class="btn bad" type="button" data-d="Rejected">Reject</button></div>` : ""}
    <p class="msg" role="status">${msg || status}</p></article>`;
}
$("blotter").onclick = (e) => {
  const go = e.target.closest("[data-seat]"), act = e.target.closest("[data-d]");
  if (go) return sit(+go.dataset.seat);
  if (!act || busy) return;
  const s = SEATS[seat], r = open;
  try {
    engine.decide(r.id, s.user, act.dataset.d);
  } catch (err) {
    tested("FR-11"); thud(0.18);
    drawBlotter("jolt", `Refused: this one is with the ${engine.pending(r).role}. The attempt has been recorded.`);
    $("blotter").querySelector(".sheet").insertAdjacentHTML("beforeend", `<span class="stamp no big hit">Not your desk</span>`);
    return;
  }
  busy = true; tested("FR-05", "FR-03"); thud(0.18);
  drawBlotter("jolt", " ", s.desk);
  $("blotter").querySelector(".acts")?.remove();
  drawTray();
  const next = engine.pending(r), isMine = r === mine;
  setTimeout(() => {
    if (isMine) {
      busy = false;
      const i = next ? SEATS.findIndex((x) => x.desk === next.role) : 0;
      $("blotter").querySelector(".msg").innerHTML = next ? `Signed. It now goes to the ${next.role}. <button class="link" type="button" data-seat="${i}">Follow it there</button>`
        : `${r.status}. ${r.status === "Approved" ? "Every signature is in, so the order can go out." : "The request is closed and cannot move on."} <button class="link" type="button" data-seat="0">Back to Asha</button>`;
      return;
    }
    $("blotter").querySelector(".sheet").classList.add("away");
    setTimeout(() => {
      busy = false;
      const q = engine.queue(s.user, { role: s.desk, ...(filter === "late" ? { overdue: true } : {}) });
      open = q[0]?.r || null; drawTray(); drawBlotter("in");
    }, calm ? 0 : 480);
  }, calm ? 0 : 750);
};

const total = () => form.qty * form.price;
function drawForm(cls) {
  const cats = [...new Set(D.vendors.map((v) => v.category))];
  const today = new Date((engine.state.now + 86400) * 1000).toISOString().slice(0, 10);
  $("blotter").innerHTML = `<form class="sheet ${cls}" id="newreq" style="${paper(total())}" novalidate><header><h3>Purchase requisition</h3><b>New</b></header>
    <div class="cells"><label class="full">Item<input id="f-item" maxlength="80" value="${esc(form.item)}"></label>
    <label class="half mfull">Category<select id="f-category">${cats.map((c) => `<option ${c === form.category ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    <label class="half mfull">Vendor<select id="f-vendor">${D.vendors.filter((v) => v.category === form.category).map((v) => `<option value="${v.id}" ${v.id === form.vendor ? "selected" : ""}>${v.name}</option>`).join("")}</select></label>
    <label>Quantity<input id="f-qty" type="number" inputmode="numeric" min="1" max="999" value="${form.qty}"></label><label>Unit price (₹)<input id="f-price" type="number" inputmode="numeric" min="1" value="${form.price}"></label>
    <label class="mfull">Needed by<input id="f-needed" type="date" min="${today}" value="${form.needed}"></label></div>
    <div class="total"><span>Total</span><strong id="f-total"></strong></div>
    <input class="price" id="f-slide" type="range" min="0" max="${PRICES.length - 1}" aria-label="Slide the unit price">
    <div id="f-sign"></div>
    <div class="acts"><button class="btn blue" type="submit">Send for approval</button></div><p class="msg" id="f-msg" role="status">Slide the price and watch who has to sign.</p></form>`;
  const near = PRICES.reduce((b, p, i) => Math.abs(p - form.price) < Math.abs(PRICES[b] - form.price) ? i : b, 0);
  $("f-slide").value = near; refresh();
}
function refresh() {
  const t = total(), ok = form.qty > 0 && form.price > 0;
  $("newreq").style.setProperty("--c", `var(--${band(ok ? t : 1)})`);
  $("f-total").textContent = ok ? inr(t) : "Check amounts";
  $("f-sign").innerHTML = signatures(ok ? t : 1);
}
$("blotter").oninput = (e) => {
  const id = e.target.id, v = e.target.value;
  if (id === "f-item") form.item = v;
  if (id === "f-needed") form.needed = v;
  if (id === "f-qty") form.qty = Math.trunc(+v);
  if (id === "f-price") form.price = Math.trunc(+v);
  if (id === "f-slide") { form.price = PRICES[+v]; $("f-price").value = form.price; }
  if (id === "f-vendor") form.vendor = +v;
  if (id === "f-category") { form.category = v; form.vendor = D.vendors.find((x) => x.category === v).id; drawForm(""); $("f-category").focus(); return; }
  if (["f-qty", "f-price", "f-slide"].includes(id)) { refresh(); tested("FR-04"); }
};
$("blotter").onsubmit = (e) => {
  e.preventDefault(); if (busy) return;
  if (form.item.trim().length < 3) { $("f-msg").textContent = "Say what you need, in at least 3 letters."; return $("f-item").focus(); }
  try {
    mine = engine.createRequest({ ...form, item: form.item.trim(), requester: 1 });
  } catch (err) {
    $("f-msg").textContent = err.detail === "needed_by must be a future date" ? "Choose a needed-by date in the future." : err.detail + ".";
    return;
  }
  busy = true; tested("FR-01", "FR-04"); thud();
  $("newreq").classList.add("away");
  setTimeout(() => {
    busy = false; open = mine; drawTray();
    drawBlotter("in", `Sent. It is on the Department Manager’s desk. <button class="link" type="button" data-seat="1">Go and sign it</button>`);
  }, calm ? 0 : 480);
};
drawTray(); drawBlotter();

/* ---------- three-way match ---------- */
const cases = engine.exceptions(11);
let at = cases.findIndex((c) => c.id === 4009);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function explain(c) {
  const r = c.req, o = r.order, v = D.vendors.find((x) => x.id === r.vendor).name;
  if (c.type === "Missing goods receipt") return `${v} has already sent an invoice for ${inr(o.invoice.amount)}, but nothing has been delivered yet.`;
  if (c.type === "Accepted quantity mismatch") return `${v} billed for ${o.invoice.qty}, but only ${plural(o.accepted, "unit")} of the ${r.qty} ordered passed inspection.`;
  if (c.type === "Invoice quantity mismatch") return `All ${r.qty} units arrived, but ${v} billed for ${o.invoice.qty}.`;
  return `The quantities agree, but ${v} billed ${inr(Math.abs(c.amountVariance))} ${c.amountVariance > 0 ? "more" : "less"} than the order.`;
}
const RING = `<svg class="ring" viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M14 41C-6 28 4 7 42 4c38-4 60 7 54 24-5 17-52 24-80 13C6 37 2 26 11 15"/></svg>`;
function drawCase(hit) {
  const c = cases[at], r = c.req, o = r.order, i = o.invoice, left = cases.filter((x) => x.status === "Open").length;
  const none = o.accepted == null;
  $("casepos").textContent = `Case ${at + 1} of ${cases.length}, ${left} still open`;
  $("finding").textContent = explain(c);
  const row = (k, v, ring) => `<div><dt>${k}</dt><dd>${v}${ring ? RING : ""}</dd></div>`;
  $("papers").innerHTML = `
    <article class="sheet" style="--c:#fff"><header><h3>Purchase order</h3><b>${o.id}</b></header><dl>${row("Ordered", r.qty)}${row("Unit price", inr(r.price))}${row("Value", inr(r.amount))}</dl></article>
    <article class="sheet" style="--c:#fff4bf"><header><h3>Goods receipt</h3><b>${none ? "None" : "PO " + o.id}</b></header><dl>${row("Delivered", o.delivered ? day(o.delivered) : "Not yet")}${row("Accepted", none ? "0" : o.accepted, none || o.accepted !== r.qty)}</dl></article>
    <article class="sheet ${hit ? "jolt" : ""}" style="--c:var(--pink)"><header><h3>Invoice</h3><b>${i.id}</b></header><dl>${row("Billed", i.qty, !none && o.accepted === r.qty && i.qty !== r.qty)}${row("Dated", day(i.at))}${row("Amount", inr(i.amount), c.type === "Invoice amount mismatch")}</dl>${c.status === "Resolved" ? `<span class="stamp big ${hit ? "hit" : ""}" style="font-size:36px;border-width:5px">Resolved</span>` : ""}</article>`;
  const gone = c.status === "Resolved";
  $("assign").disabled = c.assigned === 4 || gone; $("assign").textContent = c.assigned === 4 ? "Assigned to Karan Nair" : "Assign to Karan Nair, Finance";
  $("resolvebtn").textContent = gone ? "Reopen" : "Resolve";
  document.querySelector(".resolve label").textContent = gone ? "Reason for reopening" : "Reason for closing";
  $("history").innerHTML = c.history.map((h) => `<li>${day(h.at)}: ${esc(h.action)}${h.note ? `. “${esc(h.note)}”` : ""}</li>`).join("");
}
function change(update, text) {
  try { engine.updateException(cases[at].id, { user: 11, ...update }); } catch (err) { $("casemsg").textContent = err.status === 400 ? "Write a short reason first. It is kept in the history." : err.detail; $("note").focus(); return false; }
  $("casemsg").textContent = text; tested("FR-10"); return true;
}
$("assign").onclick = () => { change({ assigned: 4 }, "Assigned.") && drawCase(); };
$("resolve").onsubmit = (e) => {
  e.preventDefault();
  const closing = cases[at].status === "Open";
  if (change({ status: closing ? "Resolved" : "Open", note: $("note").value }, closing ? "Case closed. The change is in the history below." : "Case reopened.")) { $("note").value = ""; if (closing) thud(0.18); drawCase(closing); }
};
const turn = (n) => { at = (at + n + cases.length) % cases.length; $("casemsg").textContent = ""; $("note").value = ""; tested("FR-09"); drawCase(); };
$("prev").onclick = () => turn(-1); $("next").onclick = () => turn(1);
drawCase();

/* ---------- documents ---------- */
$("folders").innerHTML = [
  ["01_Business_Discovery", "Project charter", "The problem, the goals and what is out of scope"],
  ["02_Stakeholder_Analysis", "Stakeholders", "Who is affected and what to ask each of them"],
  ["03_Business_Requirements", "Business requirements", "Seven things the business needs"],
  ["04_Functional_Requirements", "Functional requirements", "Twelve things the system must do"],
  ["05_Process_Modelling", "Process models", "How it works today and how it should work"],
  ["06_Database_Design", "Database design", "Tables, keys and relationships"],
  ["07_SQL_Business_Analysis", "SQL analysis", "Eight questions answered from the data"],
  ["08_PowerBI_Dashboard", "Power BI dashboard", "Six KPIs with department and vendor views"],
  ["09_System_Design", "API and system design", "The working Python API and its tests"],
  ["10_UAT_and_Testing", "Test pack", "Twelve scenarios and what was observed"],
  ["11_Requirements_Traceability", "Traceability matrix", "From business need to test result"],
  ["12_Business_Impact", "Business impact", "Recommendations and how to measure them"],
].map(([f, t, p], i) => `<li><a href="${REPO}${f}" data-n="${i + 1}"><h3>${t}</h3><p>${p}</p></a></li>`).join("");

/* ---------- guided tour: watches what the visitor does and points at the next click ---------- */
const denials = () => engine.state.audit.filter((x) => x.type === "APPROVAL_DENIED").length;
const resolved = () => cases.filter((c) => c.status === "Resolved").length;
const seatTab = (i) => $("seats").children[i];
const act = (d) => $("blotter").querySelector(`[data-d=${d}]`);
const inTray = (test) => [...$("queue").querySelectorAll("button[data-id]")].find((b) => test(engine.state.requisitions.find((r) => r.id === +b.dataset.id)));
const click = (el) => el && el.click();
const TOUR = [
  { say: "Red slips are stuck", why: "It is 9 November. 65 requests are waiting and 59 are late. Most sit on the first desk, the Department Manager’s.", go: "Next",
    enter() { playing = false; clock = T1; settled = true; $("time").value = 1000; $("play").textContent = "Replay"; }, target: () => $("floor") },
  { say: "Slide the price until the paper turns pink", why: "You are Asha, and you need laptops. The bigger the purchase, the more people have to sign.",
    enter() { Object.assign(form, { category: "Hardware", vendor: 1, qty: 5, price: 9000 }); sit(0); },
    target: () => $("f-slide"), done: () => band(total()) === "pink",
    auto() { const s = $("f-slide"), end = PRICES.indexOf(60000), run = setInterval(() => { s.value = +s.value + 1; s.dispatchEvent(new Event("input", { bubbles: true })); if (+s.value >= end || !tour) clearInterval(run); }, calm ? 0 : 130); } },
  { say: "Send it for approval", why: "The form is checked first. Then the request gets a number and lands on the first desk.",
    enter() { this.before = mine; }, target: () => $("newreq")?.querySelector("[type=submit]"), done() { return mine !== this.before; } },
  { say() { const a = engine.pending(mine); return !a ? "Fully signed" : SEATS[seat].desk === a.role ? "Approve the request" : `Go to the ${a.role}’s desk`; },
    why: "Each person signs in turn, and nobody can be skipped. That is the approval rule at work.",
    target() { const a = engine.pending(mine); if (!a) return null; const i = SEATS.findIndex((x) => x.desk === a.role); return seat !== i ? seatTab(i) : open !== mine ? inTray((r) => r === mine) : act("Approved"); },
    done: () => mine.status !== "Pending" },
  { say() { return !SEATS[seat].desk ? "Sit at an approver’s desk" : filter !== "all" ? "Now try to cheat: open All desks" : this.wrong() ? "Try to approve it anyway" : "Pick a request that belongs to another desk"; },
    why: "A good process also stops the wrong person. See what happens.",
    wrong: () => open && engine.pending(open) && engine.pending(open).role !== SEATS[seat].desk,
    enter() { this.before = denials(); },
    target() { return !SEATS[seat].desk ? seatTab(3) : filter !== "all" ? $("filters").querySelector("[data-f=all]") : this.wrong() ? act("Approved") : inTray((r) => engine.pending(r).role !== SEATS[seat].desk); },
    done() { return denials() > this.before; } },
  { say() { return resolved() > this.before ? "Case closed" : cases[at].status === "Resolved" ? "Open the next case" : $("note").value.trim() ? "Close the case" : "Find the red ring, then write a reason"; },
    why: "The invoice does not match the order, so it should not be paid yet. Every change is kept with its reason.",
    enter() { this.before = resolved(); tested("FR-09"); if (cases[at].status === "Resolved") turn(1); },
    target: () => cases[at].status === "Resolved" ? $("next") : $("note").value.trim() ? $("resolvebtn") : $("note"),
    look: () => $("papers"), done() { return resolved() > this.before; },
    auto() { if (this.target() === $("note")) $("note").value = "Credit note received from vendor"; else click(this.target()); } },
  { say: "You ran the whole process", why: "Behind it are the requirements, process maps, SQL, Power BI dashboard and tests. The bar below shows which requirements you just tried.", go: "Finish",
    enter() { $("tourlinks").hidden = false; }, target: () => null },
];
let tour = 0, step = null, seen = null, holdUntil = 0, pressing = false;
const read = (v) => typeof v === "function" ? v.call(step) : v;
addEventListener("pointerdown", () => { pressing = true; }, true);
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { pressing = false; }, true);
function goTo(n) {
  if (n > TOUR.length) return endTour();
  tour = n; step = TOUR[n - 1]; seen = null; holdUntil = 0;
  $("tourlinks").hidden = true; $("coach").hidden = false;
  step.enter?.();
  $("tourcount").textContent = `Step ${n} of ${TOUR.length}`;
  $("tourwhy").textContent = read(step.why);
  $("tourgo").textContent = step.go || "Do it for me";
  $("tourend").hidden = n === TOUR.length;
}
function endTour() { tour = 0; step = null; $("coach").hidden = $("ringbox").hidden = true; }
// Put the thing to look at in the space above the tour card.
function bring(el) {
  const inner = $("queue");
  if (inner.contains(el)) inner.scrollTop += el.getBoundingClientRect().top - inner.getBoundingClientRect().top - 60;
  const r = (step.look ? step.look() : el).getBoundingClientRect(), room = $("coach").getBoundingClientRect().top;
  const t = el.getBoundingClientRect(), top = Math.min(r.top, t.top), low = Math.max(r.bottom, t.bottom);
  const y = low - top < room - 24 ? (top + low) / 2 - room / 2 : t.bottom - room + 26;
  scrollBy({ top: y, behavior: calm ? "auto" : "smooth" });
}
function watch() {
  if (step) {
    const say = read(step.say);
    if ($("toursay").textContent !== say) $("toursay").textContent = say;
    const el = busy ? null : step.target(), ring = $("ringbox");
    if (el) {
      const key = el.id || el.dataset.i || el.dataset.f || el.dataset.id || el.dataset.d || el.type;
      if (key !== seen) { seen = key; bring(el); }
      const r = el.getBoundingClientRect();
      Object.assign(ring.style, { left: r.left - 3 + "px", top: r.top - 3 + "px", width: r.width + 6 + "px", height: r.height + 6 + "px" });
    }
    ring.hidden = !el || holdUntil > 0;
    $("tourgo").disabled = !step.go && (!el || holdUntil > 0);
    if (step.done?.() && !busy && !pressing) {
      const now = performance.now();
      if (!holdUntil) holdUntil = now + (calm ? 300 : 1500); else if (now > holdUntil) goTo(tour + 1);
    } else holdUntil = 0;
  }
  requestAnimationFrame(watch);
}
$("tourgo").onclick = () => { if (step.go) goTo(tour + 1); else if (step.auto) step.auto(); else click(step.target()); };
$("tourend").onclick = endTour;
$("tourlinks").onclick = endTour;
$("starttour").onclick = () => goTo(1);
addEventListener("keydown", (e) => { if (e.key === "Escape" && tour && !$("reqs").open) endTour(); });
if (location.hash === "#tour") goTo(1);
watch();
}
