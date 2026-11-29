// Storage: Node's built-in SQLite (node:sqlite), so there is no native module to compile.
//   surveys           one row per survey; questions kept as JSON
//   survey_responses  one row per completed interview: every answer as SAID and
//                     as RECORDED, verification status, who collected it, where
//                     (block + GPS), photo and consent. Personal fields are
//                     ENCRYPTED at rest (see security.js).
//   users / sessions  logins for admins, supervisors and enumerators
//   audit_log         who did what (logins, verifications, edits, exports, purges)
//   settings          small key/value settings (e.g. data retention days)
//
// Statements are prepared per call from `db` on purpose: if only cached statements
// were kept, the database object could be garbage-collected and closed.

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { SEED_SURVEYS, addMissingLanguages } = require("./seed");
const sec = require("./security");
const { upgradeCensus } = require("./roster");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "bolo-survey.db"));
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS surveys (
    id          TEXT PRIMARY KEY,
    data        TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS survey_responses (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_id    TEXT NOT NULL,
    mode         TEXT NOT NULL,              -- 'assist' (surveyor asks) | 'interpret' (app asks) | 'self' (resident alone); old rows: 'surveyor'
    lang         TEXT NOT NULL,
    surveyor     TEXT,
    location     TEXT,
    answers      TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'pending', -- pending | verified | flagged
    notes        TEXT,
    verified_at  TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL,               -- admin | supervisor | enumerator
    pass_hash   TEXT NOT NULL,
    blocks      TEXT NOT NULL DEFAULT '[]',  -- JSON list of assigned block / ward / village codes
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at  TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_log (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    at       TEXT NOT NULL DEFAULT (datetime('now')),
    user_id  INTEGER,
    action   TEXT NOT NULL,
    detail   TEXT
  );
  CREATE TABLE IF NOT EXISTS settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
  );
`);

// Columns added after the first version (safe to re-run).
for (const col of [
  "respondent_name TEXT",
  "enumerator_id INTEGER",
  "enumerator_name TEXT",
  "block TEXT",
  "gps TEXT",
  "photo TEXT",
  "consent TEXT",
  "client_id TEXT",
  "pii_purged_at TEXT",
]) {
  try {
    db.exec(`ALTER TABLE survey_responses ADD COLUMN ${col}`);
  } catch {
    // column already exists
  }
}
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_responses_client_id ON survey_responses(client_id) WHERE client_id IS NOT NULL");

// One-time: encrypt personal fields saved in plain text before encryption existed.
for (const r of db.prepare("SELECT id, respondent_name, location FROM survey_responses").all()) {
  const plain = (v) => v && !String(v).startsWith("enc:v1:");
  if (plain(r.respondent_name) || plain(r.location)) {
    db.prepare("UPDATE survey_responses SET respondent_name = ?, location = ? WHERE id = ?").run(
      plain(r.respondent_name) ? sec.encrypt(r.respondent_name) : r.respondent_name,
      plain(r.location) ? sec.encrypt(r.location) : r.location,
      r.id
    );
  }
}

// First start: load the ready-made surveys.
if (db.prepare("SELECT COUNT(*) AS n FROM surveys").get().n === 0) {
  for (const s of SEED_SURVEYS) db.prepare("INSERT INTO surveys (id, data) VALUES (?, ?)").run(s.id, JSON.stringify(s));
}
// Starter surveys saved before new languages existed: add the missing languages.
for (const r of db.prepare("SELECT id, data FROM surveys WHERE id IN ('household-census', 'water-supply')").all()) {
  const a = addMissingLanguages(JSON.parse(r.data));
  const b = upgradeCensus(a.survey); // per-member names + "How old is Parag?"
  if (a.changed || b.changed) db.prepare("UPDATE surveys SET data = ? WHERE id = ?").run(JSON.stringify(b.survey), r.id);
}

// ---------- surveys ----------

// Answers to questions marked `personal` (e.g. member names) are encrypted like
// the household head's name: { enc } holds value, display, said and follow-ups.
function personalIds(surveyId) {
  const r = db.prepare("SELECT data FROM surveys WHERE id = ?").get(surveyId);
  if (!r) return new Set();
  return new Set((JSON.parse(r.data).questions || []).filter((q) => q.personal).map((q) => q.id));
}
const SEALED = ["value", "display", "said", "followUps", "originalValue"];
function sealAnswers(surveyId, answers) {
  const ids = personalIds(surveyId);
  if (!ids.size) return answers;
  return answers.map((a) => {
    if (!ids.has(a.questionId) || a.enc !== undefined) return a;
    const out = { ...a };
    const secret = {};
    for (const k of SEALED) if (k in out) { secret[k] = out[k]; delete out[k]; }
    out.enc = sec.encryptJson(secret);
    return out;
  });
}
function openAnswers(answers) {
  return answers.map((a) => {
    if (a.enc === undefined) return a;
    const { enc, ...rest } = a;
    if (!enc) return { ...rest, value: null, display: { en: "(removed)" }, said: "", followUps: [] };
    return { ...rest, ...(sec.decryptJson(enc) || {}) };
  });
}

const rowToSurvey = (r) => ({ ...JSON.parse(r.data), id: r.id, createdAt: r.created_at, updatedAt: r.updated_at });

function listSurveys() {
  return db.prepare("SELECT * FROM surveys ORDER BY created_at, id").all().map(rowToSurvey);
}
function getSurvey(id) {
  const r = db.prepare("SELECT * FROM surveys WHERE id = ?").get(id);
  return r ? rowToSurvey(r) : null;
}
function saveSurvey(survey) {
  const { id, createdAt, updatedAt, ...data } = survey;
  db.prepare(
    `INSERT INTO surveys (id, data) VALUES (?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`
  ).run(id, JSON.stringify({ ...data, id }));
  return getSurvey(id);
}
function deleteSurvey(id) {
  db.prepare("DELETE FROM surveys WHERE id = ?").run(id);
}
function countResponses(surveyId) {
  return db.prepare("SELECT COUNT(*) AS n FROM survey_responses WHERE survey_id = ?").get(surveyId).n;
}

// ---------- responses ----------

const rowToResponse = (r) => ({
  id: r.id,
  surveyId: r.survey_id,
  mode: r.mode,
  lang: r.lang,
  surveyor: r.enumerator_name || r.surveyor,
  enumeratorId: r.enumerator_id,
  block: r.block,
  location: sec.decrypt(r.location),
  respondentName: sec.decrypt(r.respondent_name),
  gps: sec.decryptJson(r.gps),
  consent: sec.decryptJson(r.consent),
  hasPhoto: !!r.photo,
  piiPurgedAt: r.pii_purged_at,
  status: r.status,
  notes: r.notes,
  verifiedAt: r.verified_at,
  createdAt: r.created_at,
  answers: openAnswers(JSON.parse(r.answers)),
});

function findByClientId(clientId) {
  if (!clientId) return null;
  const r = db.prepare("SELECT id FROM survey_responses WHERE client_id = ?").get(clientId);
  return r ? r.id : null;
}

function saveResponse(x) {
  const info = db
    .prepare(
      `INSERT INTO survey_responses
         (survey_id, mode, lang, surveyor, enumerator_id, enumerator_name, block, location, respondent_name, gps, photo, consent, client_id, answers, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')))`
    )
    .run(
      x.surveyId, x.mode, x.lang, x.enumeratorName || null, x.enumeratorId || null, x.enumeratorName || null, x.block || null,
      sec.encrypt(x.location), sec.encrypt(x.respondentName), sec.encryptJson(x.gps), sec.encrypt(x.photo), sec.encryptJson(x.consent),
      x.clientId || null, JSON.stringify(sealAnswers(x.surveyId, x.answers)), x.collectedAt || null
    );
  return Number(info.lastInsertRowid);
}

// `scope` limits rows: { enumeratorId } = own records only; { blocks: [...] } = those blocks only.
function listResponses({ surveyId, status, scope = {}, limit = 500 } = {}) {
  const where = [], args = [];
  if (surveyId) { where.push("survey_id = ?"); args.push(surveyId); }
  if (status) { where.push("status = ?"); args.push(status); }
  if (scope.enumeratorId) { where.push("enumerator_id = ?"); args.push(scope.enumeratorId); }
  if (scope.blocks) {
    if (!scope.blocks.length) return [];
    where.push(`block IN (${scope.blocks.map(() => "?").join(",")})`);
    args.push(...scope.blocks);
  }
  const sql = `SELECT * FROM survey_responses ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT ?`;
  return db.prepare(sql).all(...args, limit).map(rowToResponse);
}
function getResponse(id) {
  const r = db.prepare("SELECT * FROM survey_responses WHERE id = ?").get(id);
  return r ? rowToResponse(r) : null;
}
function getPhoto(id) {
  const r = db.prepare("SELECT photo FROM survey_responses WHERE id = ?").get(id);
  return r ? sec.decrypt(r.photo) : null;
}
function updateResponse(id, { status, notes, answers }) {
  const cur = getResponse(id);
  if (!cur) return null;
  const next = { status: status ?? cur.status, notes: notes ?? cur.notes, answers: answers ?? cur.answers };
  db.prepare(
    `UPDATE survey_responses SET status = ?, notes = ?, answers = ?,
       verified_at = CASE WHEN ? IN ('verified','flagged') THEN datetime('now') ELSE verified_at END
     WHERE id = ?`
  ).run(next.status, next.notes, JSON.stringify(sealAnswers(cur.surveyId, next.answers)), next.status, id);
  return getResponse(id);
}

// Data retention: wipe personal details (name, address, GPS, photo, consent) of
// VERIFIED records older than `days`. Answers and block stay, so reports still work.
function purgePersonalData(days) {
  const rows = db
    .prepare(
      `SELECT id, answers FROM survey_responses
       WHERE status = 'verified' AND pii_purged_at IS NULL
         AND verified_at IS NOT NULL AND verified_at <= datetime('now', ?)`
    )
    .all(`-${Number(days)} days`);
  for (const r of rows) {
    // Personal answers (member names) go too; the other answers stay for reports.
    const answers = JSON.parse(r.answers).map((a) => (a.enc !== undefined ? { ...a, enc: null } : a));
    db.prepare(
      `UPDATE survey_responses
         SET respondent_name = NULL, location = NULL, gps = NULL, photo = NULL, consent = NULL, answers = ?, pii_purged_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(answers), r.id);
  }
  return rows.length;
}

// ---------- users & sessions ----------

// Session rules:
//   absolute limit  SESSION_HOURS after login (one working day)
//   idle limit      SESSION_IDLE_HOURS without any request ends the session
//   per user        at most MAX_SESSIONS devices; the oldest is signed out
const SESSION_HOURS = 12;
const SESSION_IDLE_HOURS = Math.max(1, Number(process.env.SESSION_IDLE_HOURS) || 6);
const MAX_SESSIONS = 5;
for (const col of ["last_seen_at TEXT", "ip TEXT", "user_agent TEXT"]) {
  try {
    db.exec(`ALTER TABLE sessions ADD COLUMN ${col}`);
  } catch {
    // column already exists
  }
}
const rowToUser = (r) => r && { id: r.id, username: r.username, name: r.name, role: r.role, blocks: JSON.parse(r.blocks || "[]"), active: r.active === 1, createdAt: r.created_at };

const countUsers = () => db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
const listUsers = () => db.prepare("SELECT * FROM users ORDER BY role, name").all().map(rowToUser);
const getUser = (id) => rowToUser(db.prepare("SELECT * FROM users WHERE id = ?").get(id));
const getUserWithHash = (username) => db.prepare("SELECT * FROM users WHERE username = ?").get(String(username || "").trim());

function createUser({ username, name, role, password, blocks = [] }) {
  const info = db
    .prepare("INSERT INTO users (username, name, role, pass_hash, blocks) VALUES (?, ?, ?, ?, ?)")
    .run(String(username).trim(), String(name).trim(), role, sec.hashPassword(password), JSON.stringify(blocks));
  return getUser(Number(info.lastInsertRowid));
}
function updateUser(id, { name, role, blocks, active, password }) {
  const cur = getUser(id);
  if (!cur) return null;
  db.prepare("UPDATE users SET name = ?, role = ?, blocks = ?, active = ? WHERE id = ?").run(
    name ?? cur.name, role ?? cur.role, JSON.stringify(blocks ?? cur.blocks), (active ?? cur.active) ? 1 : 0, id
  );
  if (password) db.prepare("UPDATE users SET pass_hash = ? WHERE id = ?").run(sec.hashPassword(password), id);
  // Role, area, deactivation or a new password: sign the user out everywhere.
  if (password || active === false || role || blocks) db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  return getUser(id);
}

// `meta` = { ip, userAgent } of the device that logged in (shown in "Active sessions").
function createSession(userId, meta = {}) {
  const token = sec.newToken();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, last_seen_at, ip, user_agent)
     VALUES (?, ?, datetime('now', ?), datetime('now'), ?, ?)`
  ).run(sec.tokenHash(token), userId, `+${SESSION_HOURS} hours`, String(meta.ip || "").slice(0, 64) || null, String(meta.userAgent || "").slice(0, 300) || null);
  // Keep only the newest MAX_SESSIONS devices for this user.
  db.prepare(
    `DELETE FROM sessions WHERE user_id = ? AND rowid NOT IN
       (SELECT rowid FROM sessions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`
  ).run(userId, userId, MAX_SESSIONS);
  return token;
}
const LIVE = `s.expires_at > datetime('now') AND COALESCE(s.last_seen_at, s.created_at) > datetime('now', '-${SESSION_IDLE_HOURS} hours')`;

// The logged-in user (with `sessionId`), or null if the session is unknown, expired or idle too long.
function getSessionUser(token) {
  if (!token) return null;
  const hash = sec.tokenHash(token);
  const r = db
    .prepare(`SELECT u.*, s.rowid AS sid FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND ${LIVE} AND u.active = 1`)
    .get(hash);
  if (!r) return null;
  // Record activity at most once a minute (keeps the idle timer fresh without a write per request).
  db.prepare("UPDATE sessions SET last_seen_at = datetime('now') WHERE token_hash = ? AND (last_seen_at IS NULL OR last_seen_at < datetime('now', '-1 minute'))").run(hash);
  return { ...rowToUser(r), sessionId: r.sid };
}
function listSessions(userId) {
  return db
    .prepare(`SELECT s.rowid AS id, s.created_at, s.last_seen_at, s.expires_at, s.ip, s.user_agent FROM sessions s WHERE s.user_id = ? AND ${LIVE} ORDER BY COALESCE(s.last_seen_at, s.created_at) DESC`)
    .all(userId)
    .map((r) => ({ id: r.id, createdAt: r.created_at, lastSeenAt: r.last_seen_at || r.created_at, expiresAt: r.expires_at, ip: r.ip, userAgent: r.user_agent }));
}
const countSessions = (userId) => db.prepare(`SELECT COUNT(*) AS n FROM sessions s WHERE s.user_id = ? AND ${LIVE}`).get(userId).n;
function deleteSession(token) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sec.tokenHash(token));
}
// Deletes one of the user's sessions by id; returns true if it existed.
const deleteSessionById = (userId, id) => db.prepare("DELETE FROM sessions WHERE user_id = ? AND rowid = ?").run(userId, Number(id)).changes > 0;
// Signs the user out everywhere, except `keepId` if given; returns how many were ended.
const deleteUserSessions = (userId, keepId = null) =>
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND rowid IS NOT ?").run(userId, keepId == null ? null : Number(keepId)).changes;
function deleteExpiredSessions() {
  db.prepare(`DELETE FROM sessions WHERE NOT (${LIVE.replace(/\bs\./g, "")})`).run();
}

// ---------- audit & settings ----------

function audit(userId, action, detail) {
  db.prepare("INSERT INTO audit_log (user_id, action, detail) VALUES (?, ?, ?)").run(userId || null, action, detail ? JSON.stringify(detail) : null);
}
function listAudit(limit = 200) {
  return db
    .prepare(`SELECT a.*, u.username FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ?`)
    .all(limit)
    .map((r) => ({ id: r.id, at: r.at, userId: r.user_id, username: r.username, action: r.action, detail: r.detail ? JSON.parse(r.detail) : null }));
}
function getSetting(key, fallback) {
  const r = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return r ? JSON.parse(r.value) : fallback;
}
function setSetting(key, value) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}

module.exports = {
  db,
  listSurveys, getSurvey, saveSurvey, deleteSurvey, countResponses,
  saveResponse, findByClientId, listResponses, getResponse, getPhoto, updateResponse, purgePersonalData,
  countUsers, listUsers, getUser, getUserWithHash, createUser, updateUser,
  createSession, getSessionUser, deleteSession, deleteExpiredSessions,
  listSessions, countSessions, deleteSessionById, deleteUserSessions, SESSION_HOURS, SESSION_IDLE_HOURS,
  audit, listAudit, getSetting, setSetting,
};
