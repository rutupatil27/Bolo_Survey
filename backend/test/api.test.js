// End-to-end API tests: real app, real SQLite, temporary data folder.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bolo-test-"));
delete process.env.GEMINI_API_KEY; // offline rules only

const { app } = require("../src/app");
const store = require("../src/db");

let base, server;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
test.after(() => server.close());

async function call(method, p, { token, body } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get("content-type") || "";
  return { status: res.status, body: type.includes("json") ? await res.json() : await res.text(), headers: res.headers };
}

const PHOTO = "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes").toString("base64");
const consent = { agreed: true, method: "voice", said: "haan", at: new Date().toISOString() };
const answer = { questionId: "tap_water", said: "haan", status: "clear", value: true };
const interview = (extra = {}) => ({ surveyId: "water-supply", mode: "surveyor", lang: "hi", block: "W1", respondentName: "Ramesh Kumar", location: "House 12", gps: { lat: 18.52, lng: 73.85, accuracy: 12 }, consent, answers: [answer], ...extra });

const T = {}; // tokens

test("first run: only setup is open, and it needs a strong password", async () => {
  assert.equal((await call("GET", "/auth/status")).body.needsSetup, true);
  assert.equal((await call("GET", "/surveys")).status, 401);
  assert.equal((await call("POST", "/auth/setup", { body: { name: "Admin", username: "admin", password: "short" } })).status, 400);
  const ok = await call("POST", "/auth/setup", { body: { name: "Office Admin", username: "admin", password: "Passw0rd123" } });
  assert.equal(ok.status, 201);
  T.admin = ok.body.token;
  assert.equal((await call("POST", "/auth/setup", { body: { name: "X", username: "x", password: "Passw0rd123" } })).status, 409);
});

test("login: wrong password is refused, and repeated failures lock the account", async () => {
  assert.equal((await call("POST", "/auth/login", { body: { username: "admin", password: "nope" } })).status, 401);
  assert.equal((await call("POST", "/auth/login", { body: { username: "ghost", password: "nope" } })).status, 401);
  for (let i = 0; i < 5; i++) await call("POST", "/auth/login", { body: { username: "locktest", password: "wrong1234" } });
  assert.equal((await call("POST", "/auth/login", { body: { username: "locktest", password: "wrong1234" } })).status, 429);
  const ok = await call("POST", "/auth/login", { body: { username: "admin", password: "Passw0rd123" } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.role, "admin");
});

test("admin creates a supervisor and enumerators with assigned blocks", async () => {
  const mk = (u, role, blocks) => call("POST", "/users", { token: T.admin, body: { username: u, name: u.toUpperCase(), role, password: "Field1234", blocks } });
  assert.equal((await mk("sup1", "supervisor", ["W1"])).status, 201);
  assert.equal((await mk("sup2", "supervisor", ["W2"])).status, 201);
  assert.equal((await mk("enum1", "enumerator", ["W1"])).status, 201);
  assert.equal((await mk("enum2", "enumerator", ["W2"])).status, 201);
  assert.equal((await mk("enum1", "enumerator", ["W1"])).status, 409); // duplicate
  for (const u of ["sup1", "sup2", "enum1", "enum2"]) {
    T[u] = (await call("POST", "/auth/login", { body: { username: u, password: "Field1234" } })).body.token;
  }
  assert.ok(T.enum1);
});

test("enumerators can only save in their own block, and only with consent", async () => {
  const ok = await call("POST", "/responses", { token: T.enum1, body: interview({ photo: PHOTO, clientId: "client-abc-123" }) });
  assert.equal(ok.status, 201);
  T.resp1 = ok.body.id;
  assert.equal((await call("POST", "/responses", { token: T.enum1, body: interview({ block: "W2" }) })).status, 403);
  assert.equal((await call("POST", "/responses", { token: T.enum1, body: interview({ consent: undefined }) })).status, 400);
  // The same offline interview synced twice is stored once.
  const again = await call("POST", "/responses", { token: T.enum1, body: interview({ clientId: "client-abc-123" }) });
  assert.deepEqual(again.body, { id: T.resp1, duplicate: true });
  assert.equal((await call("POST", "/responses", { token: T.enum2, body: interview({ block: "W2" }) })).status, 201);
});

test("each role sees only its own share of the records", async () => {
  const ids = async (who) => (await call("GET", "/responses", { token: T[who] })).body.map((r) => r.block);
  assert.deepEqual(await ids("enum1"), ["W1"]);
  assert.deepEqual(await ids("enum2"), ["W2"]);
  assert.deepEqual(await ids("sup1"), ["W1"]);
  assert.deepEqual(await ids("sup2"), ["W2"]);
  assert.equal((await ids("admin")).length, 2);
  const mine = (await call("GET", "/responses", { token: T.enum1 })).body[0];
  assert.equal(mine.surveyor, "ENUM1"); // recorded from the login, not typed
  assert.equal(mine.gps.lat, 18.52);
  assert.equal(mine.consent.method, "voice");
});

test("personal details are encrypted in the database", async () => {
  const raw = store.db.prepare("SELECT respondent_name, location, gps, photo FROM survey_responses WHERE id = ?").get(T.resp1);
  for (const v of Object.values(raw)) assert.match(String(v), /^enc:v1:/);
  assert.ok(!JSON.stringify(raw).includes("Ramesh"));
});

test("house photo: visible to allowed people only", async () => {
  const mine = await fetch(`${base}/responses/${T.resp1}/photo`, { headers: { Authorization: `Bearer ${T.enum1}` } });
  assert.equal(mine.status, 200);
  assert.equal(Buffer.from(await mine.arrayBuffer()).toString(), "fake-jpeg-bytes");
  assert.equal((await fetch(`${base}/responses/${T.resp1}/photo`, { headers: { Authorization: `Bearer ${T.enum2}` } })).status, 404);
});

test("what each role may not do", async () => {
  assert.equal((await call("PATCH", `/responses/${T.resp1}`, { token: T.enum1, body: { status: "verified" } })).status, 403);
  assert.equal((await call("PATCH", `/responses/${T.resp1}`, { token: T.sup2, body: { status: "verified" } })).status, 404);
  assert.equal((await call("POST", "/surveys", { token: T.enum1, body: { title: { en: "x" }, questions: [] } })).status, 403);
  assert.equal((await call("GET", "/surveys/water-supply/export.csv", { token: T.enum1 })).status, 403);
  assert.equal((await call("GET", "/users", { token: T.sup1 })).status, 403);
  const cmd = await call("POST", "/command", { token: T.enum1, body: { text: "create a new survey Test, add question is it ok yes or no" } });
  assert.equal(cmd.body.notAllowed, true);
  assert.equal(cmd.body.actions.length, 0);
});

test("supervisor verifies a record in their block", async () => {
  const r = await call("PATCH", `/responses/${T.resp1}`, { token: T.sup1, body: { status: "verified", notes: "checked" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "verified");
});

test("exports leave out personal details unless an admin asks", async () => {
  const plain = await call("GET", "/surveys/water-supply/export.csv", { token: T.sup1 });
  assert.equal(plain.status, 200);
  assert.ok(!plain.body.includes("Ramesh"));
  assert.ok(plain.body.includes("ENUM1"));
  const full = await call("GET", "/surveys/water-supply/export.csv?personal=1", { token: T.admin });
  assert.ok(full.body.includes("Ramesh Kumar"));
  assert.ok(full.body.includes("18.52"));
  const supTry = await call("GET", "/surveys/water-supply/export.csv?personal=1", { token: T.sup1 });
  assert.ok(!supTry.body.includes("Ramesh")); // supervisors never get personal columns

  const json = await call("GET", "/surveys/water-supply/export.json?personal=1", { token: T.admin });
  assert.equal(json.body.format, "bolo-survey-export/v1");
  const rec = json.body.records.find((x) => x.responseId === T.resp1);
  assert.equal(rec.household.head, "Ramesh Kumar");
  assert.equal(rec.answers.tap_water.value, true);
  assert.equal(rec.answers.hours_per_day.status, "not_asked");
});

test("spreadsheet formula injection is neutralised in CSV", async () => {
  await call("POST", "/responses", { token: T.enum1, body: interview({ answers: [{ questionId: "complaint", said: "=HYPERLINK(1)", status: "clear", value: "=HYPERLINK(1)" }] }) });
  const csv = (await call("GET", "/surveys/water-supply/export.csv", { token: T.admin })).body;
  assert.ok(csv.includes("'=HYPERLINK(1)"));
});

test("retention: personal details of old verified records are wiped, answers stay", async () => {
  store.db.prepare("UPDATE survey_responses SET verified_at = datetime('now', '-40 days') WHERE id = ?").run(T.resp1);
  const r = await call("POST", "/privacy/purge", { token: T.admin, body: { olderThanDays: 30 } });
  assert.equal(r.body.purged, 1);
  const after = store.getResponse(T.resp1);
  assert.equal(after.respondentName, null);
  assert.equal(after.gps, null);
  assert.equal(after.hasPhoto, false);
  assert.equal(after.answers[0].value, true);
});

test("the last admin cannot be demoted or deactivated; changes sign the user out", async () => {
  const admins = (await call("GET", "/users", { token: T.admin })).body.filter((u) => u.role === "admin");
  assert.equal((await call("PATCH", `/users/${admins[0].id}`, { token: T.admin, body: { active: false } })).status, 409);
  const enum1 = (await call("GET", "/users", { token: T.admin })).body.find((u) => u.username === "enum1");
  await call("PATCH", `/users/${enum1.id}`, { token: T.admin, body: { blocks: ["W3"] } });
  assert.equal((await call("GET", "/auth/me", { token: T.enum1 })).status, 401);
});

test("every sensitive action is in the audit log", async () => {
  const actions = (await call("GET", "/audit", { token: T.admin })).body.map((a) => a.action);
  for (const a of ["setup.admin_created", "login", "login.failed", "user.created", "response.saved", "response.reviewed", "export.csv", "privacy.purged"]) {
    assert.ok(actions.includes(a), a);
  }
});

// ---------- session management ----------

const loginAs = async (username, password, ua) => {
  const res = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(ua ? { "User-Agent": ua } : {}) },
    body: JSON.stringify({ username, password }),
  });
  return (await res.json()).token;
};

test("sessions: list my devices, sign out one, sign out all others", async () => {
  assert.equal((await call("POST", "/users", { token: T.admin, body: { username: "sess1", name: "Sess", role: "enumerator", password: "Field1234", blocks: ["W1"] } })).status, 201);
  const phone = await loginAs("sess1", "Field1234", "Mozilla/5.0 (Linux; Android 14) Chrome/150 Mobile");
  const laptop = await loginAs("sess1", "Field1234", "Mozilla/5.0 (Windows NT 10.0) Chrome/150");
  const tablet = await loginAs("sess1", "Field1234", "Mozilla/5.0 (iPad) Safari");

  const list = await call("GET", "/auth/sessions", { token: phone });
  assert.equal(list.status, 200);
  assert.equal(list.body.sessions.length, 3);
  assert.equal(list.body.sessions.filter((s) => s.current).length, 1);
  assert.match(list.body.sessions.find((s) => s.current).userAgent, /Android/);
  assert.equal(list.body.rules.hours, 12);
  assert.equal(JSON.stringify(list.body).includes(phone), false); // tokens are never shown

  // Can't end the current device here, and can't touch another person's session.
  const me = list.body.sessions.find((s) => s.current);
  assert.equal((await call("DELETE", `/auth/sessions/${me.id}`, { token: phone })).status, 400);
  const adminSession = (await call("GET", "/auth/sessions", { token: T.admin })).body.sessions[0];
  assert.equal((await call("DELETE", `/auth/sessions/${adminSession.id}`, { token: phone })).status, 404);

  // Sign out the laptop only.
  const lap = list.body.sessions.find((s) => /Windows/.test(s.userAgent));
  assert.equal((await call("DELETE", `/auth/sessions/${lap.id}`, { token: phone })).status, 200);
  assert.equal((await call("GET", "/auth/me", { token: laptop })).status, 401);
  assert.equal((await call("GET", "/auth/me", { token: tablet })).status, 200);

  // Sign out every other device: the tablet goes, the phone stays.
  const others = await call("POST", "/auth/logout-others", { token: phone });
  assert.equal(others.body.ended, 1);
  assert.equal((await call("GET", "/auth/me", { token: tablet })).status, 401);
  assert.equal((await call("GET", "/auth/me", { token: phone })).status, 200);
  T.sess1 = phone;
});

test("sessions: idle too long or past 12 hours ends the session", async () => {
  const t1 = await loginAs("sess1", "Field1234");
  const t2 = await loginAs("sess1", "Field1234");
  const hash = (t) => require("../src/security").tokenHash(t);
  store.db.prepare("UPDATE sessions SET last_seen_at = datetime('now', '-7 hours') WHERE token_hash = ?").run(hash(t1));
  store.db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 minute') WHERE token_hash = ?").run(hash(t2));
  assert.equal((await call("GET", "/auth/me", { token: t1 })).status, 401);
  assert.equal((await call("GET", "/auth/me", { token: t2 })).status, 401);
  store.deleteExpiredSessions();
  const left = store.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE token_hash IN (?, ?)").get(hash(t1), hash(t2)).n;
  assert.equal(left, 0);
});

test("sessions: at most 5 devices per person, the oldest is signed out", async () => {
  const first = await loginAs("sess1", "Field1234");
  store.db.prepare("UPDATE sessions SET created_at = datetime('now', '-1 hour') WHERE token_hash = ?").run(require("../src/security").tokenHash(first));
  for (let i = 0; i < 5; i++) await loginAs("sess1", "Field1234");
  assert.equal((await call("GET", "/auth/me", { token: first })).status, 401);
  assert.equal((await call("GET", "/auth/sessions", { token: await loginAs("sess1", "Field1234") })).body.sessions.length, 5);
});

test("sessions: admin sees a person's devices and signs them out everywhere", async () => {
  const t = await loginAs("sess1", "Field1234");
  const users = (await call("GET", "/users", { token: T.admin })).body;
  const u = users.find((x) => x.username === "sess1");
  assert.ok(u.sessions >= 1);
  assert.equal((await call("GET", `/users/${u.id}/sessions`, { token: T.admin })).status, 200);
  assert.equal((await call("POST", `/users/${u.id}/logout-all`, { token: t })).status, 403); // not an admin
  const r = await call("POST", `/users/${u.id}/logout-all`, { token: T.admin });
  assert.ok(r.body.ended >= 1);
  assert.equal((await call("GET", "/auth/me", { token: t })).status, 401);
  // An admin signing themself out everywhere keeps the page they are using.
  const adminId = users.find((x) => x.username === "admin").id;
  await call("POST", `/users/${adminId}/logout-all`, { token: T.admin });
  assert.equal((await call("GET", "/auth/me", { token: T.admin })).status, 200);
  const actions = (await call("GET", "/audit", { token: T.admin })).body.map((a) => a.action);
  for (const a of ["session.revoked", "session.revoked_others", "session.forced_logout"]) assert.ok(actions.includes(a), a);
});

test("logout ends the session and is logged", async () => {
  const t = await loginAs("sess1", "Field1234");
  assert.equal((await call("POST", "/auth/logout", { token: t })).status, 200);
  assert.equal((await call("GET", "/auth/me", { token: t })).status, 401);
  assert.ok((await call("GET", "/audit", { token: T.admin })).body.some((a) => a.action === "logout"));
});
