// Page-load sync must never overwrite newer cloud data with a stale browser copy (29 Nov 2026 incident).
import fs from "fs";
import assert from "assert";

const html = fs.readFileSync(new URL("./content-task-tracker.html", import.meta.url), "utf8");
const m = html.match(/\/\/ SYNC_LIB_START([\s\S]*?)\/\/ SYNC_LIB_END/);
if (!m) throw new Error("sync library markers missing");
const { bootDecision, lossCount, AUTO_PUSH_MAX_LOSS } = new Function(
  m[1] + "\nreturn { bootDecision, lossCount, AUTO_PUSH_MAX_LOSS };"
)();

// stale local 817 vs cloud 797 -> take cloud, never push
assert.strictEqual(bootDecision(true, 797, 817), "cloud");
assert.strictEqual(bootDecision(true, 900, 817), "cloud");
// empty / invalid cloud -> push local
assert.strictEqual(bootDecision(true, 0, 817), "push");
assert.strictEqual(bootDecision(false, 0, 817), "push");
assert.strictEqual(bootDecision(false, 0, 0), "none");

// loss guard
const cloud = [
  { id: "a", productId: "p1" }, { id: "b", productId: "p2" }, { id: "c", noMatch: "missing" },
  { id: "d", productId: "" }, { id: "e", productId: "p5" }, { id: "f", productId: "p6" }, { id: "g", productId: "p7" },
];
const stale = [
  { id: "a", productId: "" }, { id: "b", productId: "" }, { id: "c" }, { id: "d", productId: "" },
  { id: "e", productId: "" }, { id: "f", productId: "" }, { id: "g", productId: "" }, { id: "z", productId: "" },
];
assert.deepStrictEqual(lossCount("sales", cloud, stale), { removed: 0, unbound: 6, total: 6 });
assert.ok(lossCount("sales", cloud, stale).total > AUTO_PUSH_MAX_LOSS);
assert.strictEqual(lossCount("sales", cloud, cloud).total, 0);
assert.deepStrictEqual(lossCount("posts", [{ id: 1 }, { id: 2 }], [{ id: 1 }]), { removed: 1, unbound: 0, total: 1 });
assert.deepStrictEqual(lossCount("products", { list: [{ id: "x" }, { id: "y" }] }, { list: [{ id: "x" }] }), { removed: 1, unbound: 0, total: 1 });
assert.strictEqual(lossCount("sales", null, stale).total, 0);

// replay the real incident if the backups are on this machine
const good = "/workspace/backup/pre-slim_20261128_180520/sales_decoded.json";
const bad = "/workspace/backup/pre-slim_20261124_134152/sales_decoded.json";
if (fs.existsSync(good) && fs.existsSync(bad)) {
  const g = JSON.parse(fs.readFileSync(good, "utf8")), b = JSON.parse(fs.readFileSync(bad, "utf8"));
  assert.strictEqual(bootDecision(true, g.length, b.length), "cloud");
  const l = lossCount("sales", g, b);
  assert.deepStrictEqual(l, { removed: 0, unbound: 168, total: 168 });
  console.log("incident replay: stale 817 vs cloud 797 -> cloud; guard would block loss", l);
}
console.log("sync-boot tests ok");
