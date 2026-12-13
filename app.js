const $ = id => document.getElementById(id);
const show = v => ["home", "send", "recv"].forEach(s => $(s).hidden = s !== v);
const fmt = n => { const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n < 10 ? 2 : 1) : n) + " " + u[i]; };
const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => ALPHA[b % ALPHA.length]).join("");
const esc = s => { const e = document.createElement("div"); e.textContent = s; return e.innerHTML; };
const rate = { t: 0, n: 0 };
function speed(got) { const now = performance.now(); let txt = ""; if (rate.t && now - rate.t > 400) { txt = " · " + fmt((got - rate.n) / ((now - rate.t) / 1000)) + "/s"; rate.t = now; rate.n = got; } else if (!rate.t) { rate.t = now; rate.n = got; } return txt; }

// ---------- sender ----------
let files = [], peer = null, conns = new Set(), refreshers = new Set(), lock = null;
const sentBytes = new Map();

function renderSendFiles() {
  $("sfiles").innerHTML = files.map((f, i) => `<li><span class="name">${esc(f.name)}</span><span class="meta">${fmt(f.size)}</span></li>`).join("");
}
function sendStatus(extra) {
  $("sstatus").textContent = (conns.size ? conns.size + " device" + (conns.size > 1 ? "s" : "") + " connected" : "Waiting for the other device to open the link…") + (extra || "");
}
async function startSend(picked) {
  files.push(...picked);
  show("send"); renderSendFiles();
  if (peer) { refreshers.forEach(r => r()); return; }
  const code = newCode();
  peer = new Peer("aether-" + code);
  peer.on("open", () => {
    const url = location.origin + location.pathname + "#" + code;
    $("link").value = url; $("codeOut").textContent = code; sendStatus();
    try { const qr = qrcode(0, "M"); qr.addData(url); qr.make(); $("qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0 }); } catch (e) {}
  });
  peer.on("connection", conn => {
    conns.add(conn); sendStatus();
    const refresh = AetherCore.serve(conn, () => files, (id, off, size) => sendStatus(` · sending ${files[id].name}: ${Math.round(off / size * 100)}%${speed(off)}`));
    refreshers.add(refresh);
    conn.on("close", () => { conns.delete(conn); refreshers.delete(refresh); sendStatus(); });
  });
  peer.on("error", e => { $("sstatus").textContent = "Connection problem (" + e.type + "). Reload the page and try again."; });
  try { lock = await navigator.wakeLock.request("screen"); } catch (e) {}
}

// ---------- receiver ----------
let rpeer = null, receiver = null, list = [];
function renderRecv() {
  $("rfiles").innerHTML = list.map(f => `<li data-id="${f.id}"><span class="name">${esc(f.name)}</span>
    <button data-dl="${f.id}">Download</button><span class="meta">${fmt(f.size)}</span><div class="bar"><i></i></div></li>`).join("");
}
function rowOf(id) { return document.querySelector(`#rfiles li[data-id="${id}"]`); }
function memWriter(f) { return AetherCore.memoryWriter(f.type); }

async function download(id) {
  const f = list[id]; let writer;
  if (window.showSaveFilePicker) {
    try {
      const w = await (await showSaveFilePicker({ suggestedName: f.name })).createWritable();
      writer = { write: u8 => w.write(u8), close: async () => { await w.close(); return null; } };
    } catch (e) { if (e && e.name === "AbortError") return; writer = memWriter(f); }
  } else writer = memWriter(f);
  rate.t = 0;
  rowOf(id).querySelector("button").disabled = true;
  receiver.get(id, writer);
}
function startRecv(code) {
  code = code.trim().toLowerCase();
  show("recv"); $("rstatus").textContent = "Connecting to the sender…";
  rpeer = new Peer();
  rpeer.on("open", () => {
    const conn = rpeer.connect("aether-" + code, { reliable: true });
    const timer = setTimeout(() => { $("rstatus").textContent = "Could not connect. Check the link, make sure the sender's tab is open, and try the same Wi-Fi if it keeps failing."; }, 15000);
    conn.on("open", () => { clearTimeout(timer); $("rstatus").textContent = "Connected. Choose a file to download."; });
    conn.on("close", () => { $("rstatus").textContent = "The sender closed the connection."; });
    receiver = new AetherCore.Receiver(conn, {
      onList: l => { list = l; renderRecv(); },
      onProgress: (id, got, size) => { const r = rowOf(id); if (!r) return; r.querySelector(".bar i").style.width = Math.round(got / size * 100) + "%"; $("rstatus").textContent = `Downloading ${list[id].name}: ${Math.round(got / size * 100)}%${speed(got)}`; },
      onDone: (id, blob) => {
        $("rstatus").textContent = `${list[id].name} downloaded.`;
        const r = rowOf(id); if (r) { r.querySelector(".bar i").style.width = "100%"; r.querySelector("button").disabled = false; r.querySelector("button").textContent = "Download again"; }
        if (blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = list[id].name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
      }
    });
  });
  rpeer.on("error", e => { $("rstatus").textContent = e.type === "peer-unavailable" ? "That link isn't active. Ask the sender to keep their Aether tab open, or send a fresh link." : "Connection problem (" + e.type + ")."; });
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
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("link").value); $("copy").textContent = "Copied"; } catch (e) { $("link").select(); } setTimeout(() => $("copy").textContent = "Copy", 1500); };
$("joinForm").onsubmit = e => { e.preventDefault(); if ($("code").value.trim().length === 6) startRecv($("code").value); };
$("rfiles").onclick = e => { const b = e.target.closest("[data-dl]"); if (b) download(+b.dataset.dl); };
if (/^#[a-z0-9]{6}$/i.test(location.hash)) startRecv(location.hash.slice(1));
