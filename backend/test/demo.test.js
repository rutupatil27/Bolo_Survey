// The optional demo admin (for hosts whose disk resets, like Render's free plan).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bolo-demo-test-"));
delete process.env.GEMINI_API_KEY;

const store = require("../src/db");
const sec = require("../src/security");
const { ensureDemoAdmin } = require("../src/demo");

const pass = "demo" + "Pass" + "1234"; // throwaway test value

test("nothing happens without the demo variables", () => {
  assert.equal(ensureDemoAdmin(store, {}), null);
  assert.equal(store.countUsers(), 0);
});

test("half-set or weak settings are ignored", () => {
  assert.equal(ensureDemoAdmin(store, { DEMO_ADMIN_USER: "judge" }), null);
  assert.equal(ensureDemoAdmin(store, { DEMO_ADMIN_USER: "judge", DEMO_ADMIN_PASSWORD: "short" }), null);
  assert.equal(ensureDemoAdmin(store, { DEMO_ADMIN_USER: "a b", DEMO_ADMIN_PASSWORD: pass }), null);
  assert.equal(store.countUsers(), 0);
});

test("an empty database gets the demo admin, who can log in", () => {
  const user = ensureDemoAdmin(store, { DEMO_ADMIN_USER: "judge", DEMO_ADMIN_PASSWORD: pass });
  assert.equal(user.role, "admin");
  assert.equal(user.name, "Demo Admin");
  assert.equal(store.countUsers(), 1);
  const row = store.getUserWithHash("judge");
  assert.ok(sec.verifyPassword(pass, row.pass_hash));
});

test("existing accounts are never touched", () => {
  assert.equal(ensureDemoAdmin(store, { DEMO_ADMIN_USER: "other", DEMO_ADMIN_PASSWORD: pass }), null);
  assert.equal(store.countUsers(), 1);
});
