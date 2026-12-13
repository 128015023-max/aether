const assert = require("assert");
const crypto = require("crypto");
const { serve, Receiver, memoryWriter } = require("./aether-core.js");

function pair() {
  const mk = () => ({ h: {}, open: true,
    on(e, f) { (this.h[e] = this.h[e] || []).push(f); },
    emit(e, d) { (this.h[e] || []).forEach(f => f(d)); } });
  const a = mk(), b = mk();
  a.send = d => setTimeout(() => b.emit("data", d), 0);
  b.send = d => setTimeout(() => a.emit("data", d), 0);
  return [a, b];
}
const sha = b => crypto.createHash("sha256").update(Buffer.from(b)).digest("hex");

(async () => {
  const big = crypto.randomBytes(3 * 1024 * 1024 + 123), small = Buffer.from("hello aether");
  const files = [new File([big], "big.bin"), new File([small], "small.txt", { type: "text/plain" })];
  const [s, r] = pair();
  let list = null, noteGot = null; const done = {}; let lastProgress = 0;
  const recv = new Receiver(r, { onList: l => list = l, onNote: n => noteGot = n, onProgress: (id, got) => lastProgress = got, onDone: async (id, blob) => done[id] = Buffer.from(await blob.arrayBuffer()) });
  const srv = serve(s, () => files, null, () => "remember the milk");
  await new Promise(res => setTimeout(res, 20));
  assert.strictEqual(list.length, 2, "receiver gets the file list");
  assert.deepStrictEqual(list.map(f => f.name), ["big.bin", "small.txt"]);
  // Request both at once: the sender must queue them so chunks never interleave
  recv.get(0, memoryWriter()); recv.get(1, memoryWriter());
  await new Promise(res => { const t = setInterval(() => { if (done[0] && done[1]) { clearInterval(t); res(); } }, 20); });
  assert.strictEqual(sha(done[0]), sha(big), "big file arrives intact");
  assert.strictEqual(done[1].toString(), "hello aether", "small file arrives intact");
  assert.strictEqual(lastProgress > 0, true);
  assert.strictEqual(noteGot, "remember the milk", "note sent on connect");
  srv.note("second note"); await new Promise(res => setTimeout(res, 20));
  assert.strictEqual(noteGot, "second note", "live note arrives");
  recv.conn.send(JSON.stringify({ t: "get", id: 99 })); // unknown id must be ignored, not crash
  await new Promise(res => setTimeout(res, 20));
  console.log("PASS: list, 3 MB checksum, queued second file, notes, unknown id ignored");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
