const $ = id => document.getElementById(id);
const show = v => ["home", "send", "recv"].forEach(s => $(s).hidden = s !== v);
const fmt = n => { const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n < 10 ? 2 : 1) : n) + " " + u[i]; };
const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => ALPHA[b % ALPHA.length]).join("");
const esc = s => { const e = document.createElement("div"); e.textContent = s; return e.innerHTML; };

// STUN finds a direct path; TURN relays the data when a direct path is blocked (some Wi-Fi networks).
const PEER_OPTS = {
  config: {
    iceServers: [
      { urls: "stun:stun.relay.metered.ca:80" },
      { urls: "turn:global.relay.metered.ca:80", username: "d21e4eedde716c0f27f4cb39", credential: "Nf9onDK43KWVZgrJ" },
      { urls: "turn:global.relay.metered.ca:80?transport=tcp", username: "d21e4eedde716c0f27f4cb39", credential: "Nf9onDK43KWVZgrJ" },
      { urls: "turn:global.relay.metered.ca:443", username: "d21e4eedde716c0f27f4cb39", credential: "Nf9onDK43KWVZgrJ" },
      { urls: "turns:global.relay.metered.ca:443?transport=tcp", username: "d21e4eedde716c0f27f4cb39", credential: "Nf9onDK43KWVZgrJ" }
    ]
  }
};

// Optional artwork: drop your own picture at images/bg.jpg and it becomes the page background.
{ const t = new Image(); t.onload = () => document.documentElement.style.setProperty("--hero", "url(images/bg.jpg)"); t.src = "images/bg.jpg"; }

// Smoothed transfer speed over the last ~2 seconds, and UI updates limited to ~5 per second (keeps the page steady and fast).
const meter = { s: [], reset() { this.s = []; }, add(n) { const t = performance.now(); this.s.push([t, n]); while (this.s.length > 2 && t - this.s[0][0] > 2000) this.s.shift(); },
  rate() { const a = this.s[0], b = this.s[this.s.length - 1]; return this.s.length > 1 && b[1] > a[1] ? (b[1] - a[1]) / ((b[0] - a[0]) / 1000) : 0; } };
let lastUI = 0;
const due = done => { const n = performance.now(); if (done || n - lastUI > 200) { lastUI = n; return true; } return false; };
const setStatus = (p, msg, stat) => { $(p + "msg").textContent = msg; $(p + "stat").textContent = stat || ""; };
const setLanes = (li, pct) => { if (li) li.querySelectorAll(".lanes i").forEach((el, k) => el.style.setProperty("--w", Math.round(Math.max(0, Math.min(1, (pct - k * 33.333) / 33.333)) * 100) + "%")); };
const poster = (f, btn) => `<li class="poster" data-id="${f.id}"><span class="wanted">WANTED</span><span class="name">${esc(f.name)}</span>${btn || ""}<span class="bounty">Bounty: ${fmt(f.size)}</span><div class="lanes"><i></i><i></i><i></i></div></li>`;
const hold = async () => { try { return await navigator.wakeLock.request("screen"); } catch (e) { return null; } };

// ---------- sender ----------
let files = [], peer = null, conns = new Set(), servers = new Set(), noteText = "", lastOff = 0;
const srow = id => document.querySelector(`#sfiles li[data-id="${id}"]`);
function renderSend() { $("sfiles").innerHTML = files.map((f, id) => poster({ id, name: f.name, size: f.size })).join(""); }
function sendStatus(msg, stat) { setStatus("s", msg || (conns.size ? conns.size + " device" + (conns.size > 1 ? "s" : "") + " connected" : "Waiting for the other device to open the link…"), stat); }
async function startSend(picked) {
  files.push(...picked);
  show("send"); renderSend();
  if (peer) { servers.forEach(s => s.list()); return; }
  const code = newCode();
  peer = new Peer("aether-" + code, PEER_OPTS);
  peer.on("open", () => {
    const url = location.origin + location.pathname + "#" + code;
    $("link").value = url; $("codeOut").textContent = code; sendStatus();
    try { const qr = qrcode(0, "M"); qr.addData(url); qr.make(); $("qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0 }); } catch (e) {}
  });
  peer.on("connection", conn => {
    conns.add(conn); sendStatus();
    const srv = AetherCore.serve(conn, () => files, (id, off, size) => {
      if (off < lastOff) meter.reset(); lastOff = off; meter.add(off);
      if (!due(off >= size)) return;
      const pct = Math.round(off / size * 100); setLanes(srow(id), pct);
      sendStatus(`Sending ${files[id].name}`, off >= size ? "done" : `${pct}% · ${fmt(meter.rate())}/s`);
    }, () => noteText);
    servers.add(srv);
    conn.on("close", () => { conns.delete(conn); servers.delete(srv); sendStatus(); });
  });
  peer.on("error", e => sendStatus("Connection problem (" + e.type + "). Reload the page and try again."));
  hold();
}

// ---------- receiver ----------
let rpeer = null, receiver = null, list = [];
const rrow = id => document.querySelector(`#rfiles li[data-id="${id}"]`);
const renderRecv = () => { $("rfiles").innerHTML = list.map(f => poster(f, `<button data-dl="${f.id}">Download</button>`)).join(""); };
const memWriter = f => AetherCore.memoryWriter(f.type);

async function download(id) {
  const f = list[id]; let writer;
  if (window.showSaveFilePicker) {
    try {
      const w = await (await showSaveFilePicker({ suggestedName: f.name })).createWritable();
      writer = { write: u8 => w.write(u8), close: async () => { await w.close(); return null; } };
    } catch (e) { if (e && e.name === "AbortError") return; writer = memWriter(f); }
  } else writer = memWriter(f);
  meter.reset(); setLanes(rrow(id), 0);
  rrow(id).querySelector("button").disabled = true;
  receiver.get(id, writer);
}
function startRecv(code) {
  code = code.trim().toLowerCase();
  show("recv"); setStatus("r", "Connecting to the sender…"); hold();
  rpeer = new Peer(undefined, PEER_OPTS);
  rpeer.on("open", () => {
    const conn = rpeer.connect("aether-" + code, { reliable: true, serialization: "raw" });
    const timer = setTimeout(() => setStatus("r", "Could not connect. Check the link and keep the sender's tab open. If it keeps failing, ask the sender to reload and send a fresh link."), 15000);
    conn.on("open", () => { clearTimeout(timer); setStatus("r", "Connected. Choose a file to download."); });
    conn.on("close", () => setStatus("r", "The sender closed the connection."));
    receiver = new AetherCore.Receiver(conn, {
      onList: l => { list = l; renderRecv(); },
      onNote: t => { $("rnote").textContent = t; $("rnoteBox").hidden = !t; },
      onProgress: (id, got, size) => {
        meter.add(got); if (!due(got >= size)) return;
        const pct = Math.round(got / size * 100); setLanes(rrow(id), pct);
        setStatus("r", `Downloading ${list[id].name}`, `${pct}% · ${fmt(meter.rate())}/s`);
      },
      onDone: (id, blob) => {
        setStatus("r", `${list[id].name} downloaded.`, "done"); setLanes(rrow(id), 100);
        const b = rrow(id) && rrow(id).querySelector("button"); if (b) { b.disabled = false; b.textContent = "Download again"; }
        if (blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = list[id].name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
      }
    });
  });
  rpeer.on("error", e => setStatus("r", e.type === "peer-unavailable" ? "That link isn't active. Ask the sender to keep their Aether tab open, or send a fresh link." : "Connection problem (" + e.type + ")."));
}

// ---------- wiring ----------
const pick = $("pick"), drop = $("drop");
drop.onclick = () => pick.click();
drop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick.click(); } };
pick.onchange = () => { if (pick.files.length) startSend([...pick.files]); pick.value = ""; };
["dragover", "dragenter"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => { if (e.dataTransfer.files.length) startSend([...e.dataTransfer.files]); });
$("more").onclick = () => pick.click();
const flash = (b, txt) => { const old = b.textContent; b.textContent = txt; setTimeout(() => b.textContent = old, 1500); };
const copy = async (text, btn) => { try { await navigator.clipboard.writeText(text); flash(btn, "Copied"); } catch (e) { flash(btn, "Press Ctrl+C"); } };
$("copy").onclick = () => copy($("link").value, $("copy"));
$("copyNote").onclick = () => copy($("rnote").textContent, $("copyNote"));
$("sendNote").onclick = () => { noteText = $("note").value.trim(); servers.forEach(s => s.note(noteText)); flash($("sendNote"), "Sent"); };
$("joinForm").onsubmit = e => { e.preventDefault(); if ($("code").value.trim().length === 6) startRecv($("code").value); };
$("rfiles").onclick = e => { const b = e.target.closest("[data-dl]"); if (b) download(+b.dataset.dl); };
if (/^#[a-z0-9]{6}$/i.test(location.hash)) startRecv(location.hash.slice(1));
