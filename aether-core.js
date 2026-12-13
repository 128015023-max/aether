// Aether transfer protocol. Works over any "connection" with send(), on(), and optionally dataChannel.
// Messages: {t:"list",files}, {t:"get",id}, {t:"start",id,size}, binary chunks, {t:"end",id}
(function (root) {
  const CHUNK = 64 * 1024, HIGH = 8 * 1024 * 1024;

  function waitDrain(conn) {
    const dc = conn.dataChannel;
    if (!dc || dc.bufferedAmount < HIGH) return Promise.resolve();
    return new Promise(res => {
      dc.bufferedAmountLowThreshold = HIGH / 2;
      const done = () => { dc.removeEventListener("bufferedamountlow", done); res(); };
      dc.addEventListener("bufferedamountlow", done);
    });
  }

  // Sender side. getFiles() returns the current File[]. Returns a function that re-sends the file list.
  function serve(conn, getFiles, onProgress) {
    const sendList = () => conn.send({ t: "list", files: getFiles().map((f, id) => ({ id, name: f.name, size: f.size, type: f.type })) });
    let queue = Promise.resolve();
    async function sendFile(id) {
      const f = getFiles()[id];
      if (!f) return;
      conn.send({ t: "start", id, size: f.size });
      for (let off = 0; off < f.size; ) {
        const buf = await f.slice(off, off + CHUNK).arrayBuffer();
        await waitDrain(conn);
        conn.send(buf);
        off += buf.byteLength;
        if (onProgress) onProgress(id, off, f.size);
      }
      conn.send({ t: "end", id });
    }
    conn.on("open", sendList);
    if (conn.open) sendList();
    conn.on("data", m => { if (m && m.t === "get") queue = queue.then(() => sendFile(m.id)); });
    return sendList;
  }

  const isBinary = m => !!m && (ArrayBuffer.isView(m) || Object.prototype.toString.call(m) === "[object ArrayBuffer]");

  // Receiver side. Call get(id, writer) where writer = {write(Uint8Array), close() -> Blob|null}.
  class Receiver {
    constructor(conn, h) {
      this.conn = conn; this.h = h; this.writers = new Map(); this.cur = null; this.pending = Promise.resolve();
      conn.on("data", m => this.onData(m));
    }
    get(id, writer) { this.writers.set(id, writer); this.conn.send({ t: "get", id }); }
    onData(m) {
      if (isBinary(m)) {
        const c = this.cur; if (!c) return;
        const u8 = ArrayBuffer.isView(m) ? new Uint8Array(m.buffer, m.byteOffset, m.byteLength) : new Uint8Array(m);
        c.got += u8.byteLength;
        this.pending = this.pending.then(() => c.writer.write(u8));
        if (this.h.onProgress) this.h.onProgress(c.id, c.got, c.size);
      } else if (m && m.t === "list") {
        if (this.h.onList) this.h.onList(m.files);
      } else if (m && m.t === "start") {
        this.cur = { id: m.id, size: m.size, got: 0, writer: this.writers.get(m.id) };
      } else if (m && m.t === "end") {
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

  const api = { serve, Receiver, memoryWriter, CHUNK };
  if (typeof module !== "undefined") module.exports = api; else root.AetherCore = api;
})(this);
