// Aether transfer protocol. Works over any "connection" with send(), on(), and optionally dataChannel.
// Control messages are JSON strings ({t:"list"|"get"|"start"|"end"|"note"}); file data is sent as raw binary chunks.
(function (root) {
  // PeerJS starts queueing in memory at 8 MB, so we pause sending a little earlier than that.
  const HIGH = 6 * 1024 * 1024, LOW = 2 * 1024 * 1024, BLOCK = 4 * 1024 * 1024;

  const chunkSize = conn => {
    const pc = conn.peerConnection, max = (pc && pc.sctp && pc.sctp.maxMessageSize) || 65536;
    return Math.max(16 * 1024, Math.min(256 * 1024, max - 1024));
  };
  const needDrain = conn => !!conn.dataChannel && conn.dataChannel.bufferedAmount > HIGH;
  const drain = conn => new Promise(res => {
    const dc = conn.dataChannel; dc.bufferedAmountLowThreshold = LOW;
    const done = () => { dc.removeEventListener("bufferedamountlow", done); res(); };
    dc.addEventListener("bufferedamountlow", done);
  });
  const parse = m => { if (typeof m !== "string") return m; try { return JSON.parse(m); } catch (e) { return null; } };
  const isBinary = m => !!m && typeof m !== "string" && (ArrayBuffer.isView(m) || Object.prototype.toString.call(m) === "[object ArrayBuffer]");

  // Sender side. getFiles() returns the current File[]. Returns {list(), note(text)}.
  function serve(conn, getFiles, onProgress, getNote) {
    const ctl = o => conn.send(JSON.stringify(o));
    const list = () => ctl({ t: "list", files: getFiles().map((f, id) => ({ id, name: f.name, size: f.size, type: f.type })) });
    const note = text => ctl({ t: "note", text });
    const hello = () => { list(); const n = getNote && getNote(); if (n) note(n); };
    let queue = Promise.resolve();

    async function sendFile(id) {
      const f = getFiles()[id];
      if (!f) return;
      const chunk = chunkSize(conn);
      ctl({ t: "start", id, size: f.size });
      let next = f.size ? f.slice(0, BLOCK).arrayBuffer() : null;   // read the next block while the current one is sent
      for (let off = 0; next; ) {
        const ab = await next, end = off + ab.byteLength;
        next = end < f.size ? f.slice(end, end + BLOCK).arrayBuffer() : null;
        for (let p = 0; p < ab.byteLength; p += chunk) {
          if (needDrain(conn)) await drain(conn);
          conn.send(new Uint8Array(ab, p, Math.min(chunk, ab.byteLength - p)));
        }
        off = end;
        if (onProgress) onProgress(id, off, f.size);
      }
      ctl({ t: "end", id });
    }
    conn.on("open", hello);
    if (conn.open) hello();
    conn.on("data", raw => { const m = parse(raw); if (m && m.t === "get") queue = queue.then(() => sendFile(m.id)); });
    return { list, note };
  }

  // Receiver side. Call get(id, writer) where writer = {write(Uint8Array), close() -> Blob|null}.
  class Receiver {
    constructor(conn, h) {
      this.conn = conn; this.h = h; this.writers = new Map(); this.cur = null; this.pending = Promise.resolve();
      conn.on("data", m => this.onData(m));
    }
    get(id, writer) { this.writers.set(id, writer); this.conn.send(JSON.stringify({ t: "get", id })); }
    onData(raw) {
      if (isBinary(raw)) {
        const c = this.cur; if (!c) return;
        const u8 = ArrayBuffer.isView(raw) ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : new Uint8Array(raw);
        c.got += u8.byteLength;
        this.pending = this.pending.then(() => c.writer.write(u8));
        if (this.h.onProgress) this.h.onProgress(c.id, c.got, c.size);
        return;
      }
      const m = parse(raw); if (!m) return;
      if (m.t === "list") { if (this.h.onList) this.h.onList(m.files); }
      else if (m.t === "note") { if (this.h.onNote) this.h.onNote(m.text); }
      else if (m.t === "start") this.cur = { id: m.id, size: m.size, got: 0, writer: this.writers.get(m.id) };
      else if (m.t === "end") {
        const c = this.cur; this.cur = null;
        this.pending = this.pending.then(async () => {
          const blob = await c.writer.close();
          this.writers.delete(c.id);
          if (this.h.onDone) this.h.onDone(c.id, blob);
        });
      }
    }
  }

  function memoryWriter(type) {
    const parts = [];
    return { write(u8) { parts.push(u8); }, close() { return new Blob(parts, { type: type || "application/octet-stream" }); } };
  }

  const api = { serve, Receiver, memoryWriter };
  if (typeof module !== "undefined") module.exports = api; else root.AetherCore = api;
})(this);
