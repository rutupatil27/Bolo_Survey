// Bolo Survey API (Express). Exported without listening, so tests can load it.
//
// Roles:
//   admin       everything: surveys, users, verification, reports, exports, privacy
//   supervisor  verification + reports for the blocks assigned to them
//   enumerator  conducts interviews in their assigned blocks; sees only their own records
//
// Works with NO API key: answers are interpreted by the offline rules. With
// GEMINI_API_KEY set, Gemini interprets answers (rules as fallback) and can
// translate new questions.

const express = require("express");
const L = require("./languages");
const { interpretWithRules, displayFor } = require("./rules");
const { checkConstraints } = require("./constraints");
const gemini = require("./gemini");
const tts = require("./tts");
const roster = require("./roster");
const { draftOffline } = require("./draft");
const store = require("./db");
const sec = require("./security");
const { buildReport, buildCsv, buildJsonExport } = require("./report");
const { parseCommand, parseWithGemini } = require("./commands");

const app = express();
app.disable("x-powered-by");
// Only the app's own /api proxy reaches the backend (no public port), so trust
// private-network hops to read the device's real IP from X-Forwarded-For.
app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);
app.use(express.json({ limit: "3mb" })); // room for one compressed house photo + signature

// Basic security headers on every API response.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
});

const ROLES = ["admin", "supervisor", "enumerator"];
const TYPES = ["yesno", "number", "number_list", "date", "choice", "text", "text_list"];
const slug = (s, fallback) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 50) || fallback;
const bad = (res, error, code = 400) => res.status(code).json({ error });

// ---------- auth ----------

const bearer = (req) => {
  const h = req.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
};

function requireAuth(req, res, next) {
  const user = store.getSessionUser(bearer(req));
  if (!user) return bad(res, "Please log in.", 401);
  req.user = user;
  next();
}
const requireRole = (...roles) => (req, res, next) => (roles.includes(req.user?.role) ? next() : bad(res, "You don't have access to this.", 403));

// What part of the data a user may see.
function scopeFor(user) {
  if (user.role === "admin") return {};
  if (user.role === "supervisor") return { blocks: user.blocks };
  return { enumeratorId: user.id };
}
function canSeeResponse(user, r) {
  if (user.role === "admin") return true;
  if (user.role === "supervisor") return user.blocks.includes(r.block);
  return r.enumeratorId === user.id;
}

const cleanBlocks = (blocks) =>
  [...new Set((Array.isArray(blocks) ? blocks : String(blocks || "").split(","))
    .map((b) => String(b).trim().slice(0, 60)).filter(Boolean))].slice(0, 50);

// Who is logging in from where (shown in "Active sessions").
const deviceOf = (req) => ({ ip: req.ip, userAgent: req.get("user-agent") });

const publicUser = (u) => u && { id: u.id, username: u.username, name: u.name, role: u.role, blocks: u.blocks, active: u.active };

app.get("/api/auth/status", (req, res) => res.json({ needsSetup: store.countUsers() === 0 }));

// First run only: create the administrator account (no default password exists).
app.post("/api/auth/setup", (req, res) => {
  if (store.countUsers() > 0) return bad(res, "Setup is already done. Please log in.", 409);
  const { name, username, password } = req.body || {};
  if (!String(name || "").trim() || !/^[a-zA-Z0-9._-]{3,40}$/.test(String(username || ""))) {
    return bad(res, "Enter a name and a username of 3-40 letters or numbers.");
  }
  const problem = sec.passwordProblem(password);
  if (problem) return bad(res, problem);
  const user = store.createUser({ username, name, role: "admin", password, blocks: [] });
  store.audit(user.id, "setup.admin_created", { username: user.username });
  res.status(201).json({ token: store.createSession(user.id, deviceOf(req)), user: publicUser(user) });
});

app.post("/api/auth/login", (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const key = `${username.toLowerCase()}|${req.ip}`;
  if (sec.loginLocked(key)) return bad(res, "Too many wrong attempts. Try again in 10 minutes.", 429);
  const row = store.getUserWithHash(username);
  // Always run one hash check, so a wrong username takes as long as a wrong password.
  const ok = sec.verifyPassword(password, row ? row.pass_hash : sec.DUMMY_HASH) && row && row.active === 1;
  if (!ok) {
    sec.loginFailed(key);
    store.audit(row?.id, "login.failed", { username });
    return bad(res, "Wrong username or password.", 401);
  }
  sec.loginSucceeded(key);
  store.audit(row.id, "login", {});
  res.json({ token: store.createSession(row.id, deviceOf(req)), user: publicUser(store.getUser(row.id)) });
});

app.post("/api/auth/logout", (req, res) => {
  const token = bearer(req);
  if (token) {
    const user = store.getSessionUser(token);
    store.deleteSession(token);
    if (user) store.audit(user.id, "logout", {});
  }
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req, res) => res.json(publicUser(req.user)));

// ---------- my sessions (every logged-in user) ----------

const sessionView = (s, currentId) => ({ ...s, current: s.id === currentId });

app.get("/api/auth/sessions", requireAuth, (req, res) =>
  res.json({
    sessions: store.listSessions(req.user.id).map((s) => sessionView(s, req.user.sessionId)),
    rules: { hours: store.SESSION_HOURS, idleHours: store.SESSION_IDLE_HOURS },
  })
);

// Sign out one device (not this one: use Log out for that).
app.delete("/api/auth/sessions/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.sessionId) return bad(res, "This is the device you are using. Use Log out instead.");
  if (!store.deleteSessionById(req.user.id, id)) return bad(res, "Session not found.", 404);
  store.audit(req.user.id, "session.revoked", { sessionId: id });
  res.json({ ok: true });
});

// Sign out every other device, keep this one.
app.post("/api/auth/logout-others", requireAuth, (req, res) => {
  const ended = store.deleteUserSessions(req.user.id, req.user.sessionId);
  store.audit(req.user.id, "session.revoked_others", { ended });
  res.json({ ok: true, ended });
});

app.post("/api/auth/password", requireAuth, (req, res) => {
  const { current, next } = req.body || {};
  const row = store.getUserWithHash(req.user.username);
  if (!sec.verifyPassword(String(current || ""), row.pass_hash)) return bad(res, "Current password is wrong.", 401);
  const problem = sec.passwordProblem(next);
  if (problem) return bad(res, problem);
  store.updateUser(req.user.id, { password: next });
  store.audit(req.user.id, "password.changed", {});
  res.json({ ok: true, token: store.createSession(req.user.id, deviceOf(req)) });
});

// ---------- health (public) ----------

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    engine: gemini.geminiEnabled() ? "gemini" : "rules",
    model: gemini.geminiEnabled() ? gemini.model() : null,
    tts: tts.ttsEnabled(), // Gemini voice for languages the phone cannot speak
    ttsAvailable: tts.available(), // false while the Gemini voice limit is used up
    languages: L.LANGS,
    message: gemini.geminiEnabled()
      ? "Gemini is set: answers are understood by AI (offline rules as backup), and new questions can be auto-translated."
      : "Gemini key not set: using offline rules. Add GEMINI_API_KEY to .env for AI understanding and auto-translation.",
  });
});

// Everything below needs a login.
app.use("/api", requireAuth);

// ---------- voice (Gemini text-to-speech) ----------
// Body: { text, lang, fixed?, prefetch? }. Returns audio/wav.
//   fixed:    a survey question or prompt, saved to disk and reused (never personal answers)
//   prefetch: warm the cache in the background; may wait longer for the rate limit, returns 204
app.post("/api/tts", async (req, res) => {
  if (!tts.ttsEnabled()) return bad(res, "Voice needs a Gemini key (GEMINI_API_KEY in .env).", 501);
  const { text, lang, fixed, prefetch } = req.body || {};
  if (!L.LANGS[lang]) return bad(res, "Unknown language.");
  if (typeof text !== "string" || !text.trim()) return bad(res, "No text.");
  try {
    if (prefetch && tts.isCached(text, lang)) return res.status(204).end();
    const wav = await tts.speech(text, lang, { fixed: !!fixed, maxWaitMs: prefetch ? 90000 : 20000 });
    if (prefetch) return res.status(204).end();
    res.set({ "Content-Type": "audio/wav", "Cache-Control": "private, max-age=86400" }).send(wav);
  } catch (e) {
    if (e.busy) return res.set("Retry-After", String(e.retryAfter)).status(429).json({ error: e.message });
    console.warn("[tts]", e.message);
    bad(res, "Voice is not available right now.", 502);
  }
});

// ---------- users (admin) ----------

app.get("/api/users", requireRole("admin"), (req, res) =>
  res.json(store.listUsers().map((u) => ({ ...publicUser(u), sessions: store.countSessions(u.id) })))
);

// Admin: see where a person is logged in, and sign them out everywhere (lost phone, staff left).
app.get("/api/users/:id/sessions", requireRole("admin"), (req, res) => {
  const user = store.getUser(Number(req.params.id));
  if (!user) return bad(res, "User not found", 404);
  res.json(store.listSessions(user.id).map((s) => sessionView(s, req.user.sessionId)));
});
app.post("/api/users/:id/logout-all", requireRole("admin"), (req, res) => {
  const user = store.getUser(Number(req.params.id));
  if (!user) return bad(res, "User not found", 404);
  // Signing yourself out this way would end this page too: keep the admin's current session.
  const ended = store.deleteUserSessions(user.id, user.id === req.user.id ? req.user.sessionId : null);
  store.audit(req.user.id, "session.forced_logout", { userId: user.id, username: user.username, ended });
  res.json({ ok: true, ended });
});

app.post("/api/users", requireRole("admin"), (req, res) => {
  const { username, name, role, password, blocks } = req.body || {};
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(String(username || ""))) return bad(res, "Username: 3-40 letters, numbers, dot, dash or underscore.");
  if (!String(name || "").trim()) return bad(res, "Enter the person's name.");
  if (!ROLES.includes(role)) return bad(res, "Role must be admin, supervisor or enumerator.");
  const problem = sec.passwordProblem(password);
  if (problem) return bad(res, problem);
  if (store.getUserWithHash(username)) return bad(res, "That username is already taken.", 409);
  const user = store.createUser({ username, name, role, password, blocks: cleanBlocks(blocks) });
  store.audit(req.user.id, "user.created", { userId: user.id, username: user.username, role: user.role, blocks: user.blocks });
  res.status(201).json(publicUser(user));
});

app.patch("/api/users/:id", requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const cur = store.getUser(id);
  if (!cur) return bad(res, "User not found", 404);
  const { name, role, blocks, active, password } = req.body || {};
  if (role !== undefined && !ROLES.includes(role)) return bad(res, "Role must be admin, supervisor or enumerator.");
  if (password !== undefined) {
    const problem = sec.passwordProblem(password);
    if (problem) return bad(res, problem);
  }
  // Never lock everyone out: the last active admin can't be demoted or deactivated.
  const losingAdmin = cur.role === "admin" && ((role && role !== "admin") || active === false);
  if (losingAdmin && store.listUsers().filter((u) => u.role === "admin" && u.active).length <= 1) {
    return bad(res, "This is the only active admin. Add another admin first.", 409);
  }
  const user = store.updateUser(id, {
    name: name !== undefined ? String(name).trim() || cur.name : undefined,
    role,
    blocks: blocks !== undefined ? cleanBlocks(blocks) : undefined,
    active: active !== undefined ? !!active : undefined,
    password,
  });
  store.audit(req.user.id, "user.updated", { userId: id, changed: Object.keys(req.body || {}).filter((k) => k !== "password").concat(password ? ["password"] : []) });
  res.json(publicUser(user));
});

app.get("/api/audit", requireRole("admin"), (req, res) => res.json(store.listAudit(300)));

// ---------- privacy (admin) ----------

app.get("/api/privacy", requireRole("admin"), (req, res) => res.json({ retentionDays: store.getSetting("retentionDays", 0) }));

app.put("/api/privacy", requireRole("admin"), (req, res) => {
  const days = Number(req.body?.retentionDays);
  if (!Number.isInteger(days) || (days !== 0 && (days < 7 || days > 3650))) return bad(res, "Use 0 (keep) or between 7 and 3650 days.");
  store.setSetting("retentionDays", days);
  store.audit(req.user.id, "privacy.retention_set", { days });
  res.json({ retentionDays: days });
});

app.post("/api/privacy/purge", requireRole("admin"), (req, res) => {
  const days = Number(req.body?.olderThanDays ?? store.getSetting("retentionDays", 0));
  if (!Number.isInteger(days) || days < 0) return bad(res, "olderThanDays must be 0 or more.");
  const purged = store.purgePersonalData(days);
  store.audit(req.user.id, "privacy.purged", { olderThanDays: days, purged });
  res.json({ purged });
});

// ---------- surveys ----------

function langMap(obj) {
  const out = {};
  for (const code of L.LANG_CODES) if (obj && typeof obj[code] === "string" && obj[code].trim()) out[code] = obj[code].trim();
  return out;
}

// Validates a survey sent by the builder. Returns { survey } or { error }.
function cleanSurvey(body, id) {
  const title = langMap(body.title);
  if (!Object.keys(title).length) return { error: "The survey needs a title." };
  if (!Array.isArray(body.questions) || body.questions.length === 0) return { error: "Add at least one question." };
  const seen = new Set();
  const questions = [];
  for (const [i, raw] of body.questions.entries()) {
    const n = i + 1;
    let qid = slug(raw.id, `q${n}`);
    while (seen.has(qid)) qid += "_2";
    const before = new Set(seen); // checks may only point to EARLIER questions
    seen.add(qid);
    if (!TYPES.includes(raw.type)) return { error: `Question ${n}: unknown type "${raw.type}".` };
    const text = langMap(raw.text);
    if (!Object.keys(text).length) return { error: `Question ${n} has no text.` };
    const q = { id: qid, type: raw.type, text, label: Object.keys(langMap(raw.label)).length ? langMap(raw.label) : { ...text } };
    if (["number", "number_list"].includes(raw.type)) {
      if (raw.min !== undefined && raw.min !== "" && raw.min !== null) q.min = Number(raw.min);
      if (raw.max !== undefined && raw.max !== "" && raw.max !== null) q.max = Number(raw.max);
      if ([q.min, q.max].some((v) => v !== undefined && Number.isNaN(v))) return { error: `Question ${n}: min/max must be numbers.` };
    }
    if (raw.type === "number" && raw.maxTotal?.total) {
      if (!before.has(raw.maxTotal.total)) return { error: `Question ${n}: the total must be an earlier question.` };
      q.maxTotal = { total: raw.maxTotal.total, with: (raw.maxTotal.with || []).filter((w) => before.has(w)) };
    }
    if (raw.type === "text_list" && raw.countOf) {
      if (!before.has(raw.countOf)) return { error: `Question ${n}: "count must match" must be an earlier question.` };
      q.countOf = raw.countOf;
    }
    // Per-member settings ("Person {n}: full name?", "How old is {name}?") are kept as they are.
    if (["number_list", "text_list"].includes(raw.type) && raw.itemText && Object.keys(langMap(raw.itemText)).length) {
      q.itemText = langMap(raw.itemText);
      if (raw.itemTextNoName) q.itemTextNoName = langMap(raw.itemTextNoName);
      q.itemType = raw.type === "number_list" ? "number" : "text";
      if (raw.namesFrom && before.has(raw.namesFrom)) q.namesFrom = raw.namesFrom;
    }
    if (["text", "text_list"].includes(raw.type)) {
      if (raw.fullName) q.fullName = true;
      if (raw.personal) q.personal = true;
    }
    if (raw.type === "number_list" && raw.countOf) {
      if (!before.has(raw.countOf)) return { error: `Question ${n}: "count must match" must be an earlier question.` };
      q.countOf = raw.countOf;
    }
    if (raw.type === "date") q.pastOnly = raw.pastOnly !== false;
    if (raw.type === "choice") {
      const opts = (raw.options || []).map((o, k) => ({ value: slug(o.value || o.label?.en || Object.values(o.label || {})[0], `option_${k + 1}`), label: langMap(o.label), keywords: Array.isArray(o.keywords) ? o.keywords.filter(Boolean) : [] }));
      const valid = opts.filter((o) => Object.keys(o.label).length);
      if (valid.length < 2) return { error: `Question ${n}: a choice question needs at least 2 options.` };
      q.options = valid;
    }
    if (raw.showIf?.question) {
      if (!before.has(raw.showIf.question)) return { error: `Question ${n}: "only ask if" must point to an earlier question.` };
      q.showIf = { question: raw.showIf.question, equals: raw.showIf.equals };
    }
    questions.push(q);
  }
  return { survey: { id, title, description: String(body.description || "").slice(0, 500), questions } };
}

// Languages in which every question (and the title) has text.
const completeLanguages = (s) => L.LANG_CODES.filter((l) => s.title?.[l] && s.questions.every((q) => q.text?.[l]));

app.get("/api/surveys", (req, res) => {
  const scope = scopeFor(req.user);
  res.json(store.listSurveys().map((s) => ({
    ...s,
    languages: completeLanguages(s),
    responseCount: req.user.role === "admin" ? store.countResponses(s.id) : store.listResponses({ surveyId: s.id, scope, limit: 100000 }).length,
  })));
});

app.get("/api/surveys/:id", (req, res) => {
  const s = store.getSurvey(req.params.id);
  if (!s) return bad(res, "Survey not found", 404);
  res.json({ ...s, languages: completeLanguages(s), responseCount: store.countResponses(s.id) });
});

app.post("/api/surveys", requireRole("admin"), (req, res) => {
  let id = slug(req.body?.id || req.body?.title?.en || Object.values(req.body?.title || {})[0], "survey").replace(/_/g, "-");
  while (store.getSurvey(id)) id += "-2";
  const { survey, error } = cleanSurvey(req.body || {}, id);
  if (error) return bad(res, error);
  store.audit(req.user.id, "survey.created", { surveyId: id });
  res.status(201).json(store.saveSurvey(survey));
});

app.put("/api/surveys/:id", requireRole("admin"), (req, res) => {
  if (!store.getSurvey(req.params.id)) return bad(res, "Survey not found", 404);
  const { survey, error } = cleanSurvey(req.body || {}, req.params.id);
  if (error) return bad(res, error);
  store.audit(req.user.id, "survey.updated", { surveyId: req.params.id });
  res.json(store.saveSurvey(survey));
});

app.delete("/api/surveys/:id", requireRole("admin"), (req, res) => {
  if (store.countResponses(req.params.id) > 0) return bad(res, "This survey already has responses, so it cannot be deleted.", 409);
  store.deleteSurvey(req.params.id);
  store.audit(req.user.id, "survey.deleted", { surveyId: req.params.id });
  res.json({ ok: true });
});

// Translate question texts into other languages (needs Gemini).
app.post("/api/translate", requireRole("admin"), async (req, res) => {
  const { texts, from = "en", to } = req.body || {};
  if (!texts || typeof texts !== "object") return bad(res, "texts must be an object");
  if (!gemini.geminiEnabled()) return bad(res, "Auto-translate needs a Gemini key (GEMINI_API_KEY in .env). You can type translations by hand instead.", 501);
  const targets = (Array.isArray(to) ? to : L.LANG_CODES).filter((l) => l !== from && L.LANGS[l]);
  try {
    res.json(await gemini.translate(texts, from, targets));
  } catch (err) {
    console.warn("[translate]", err.message);
    bad(res, "Translation failed. Please try again or type it by hand.", 502);
  }
});

// Turn a spoken question into text + answer type (+ options).
app.post("/api/draft-question", requireRole("admin"), async (req, res) => {
  const { spoken, lang = "en" } = req.body || {};
  if (!spoken || typeof spoken !== "string") return bad(res, "spoken text is required");
  if (gemini.geminiEnabled()) {
    try {
      const d = await gemini.draftQuestion(spoken, lang);
      if (TYPES.includes(d.type) && d.text) return res.json({ ...d, engine: "gemini" });
    } catch (err) {
      console.warn("[draft] Gemini failed, using offline guess:", err.message);
    }
  }
  res.json({ ...draftOffline(spoken), engine: "rules" });
});

// ---------- voice commands ----------

app.post("/api/command", async (req, res) => {
  const { text } = req.body || {};
  if (typeof text !== "string" || !text.trim()) return bad(res, "text is required");
  const surveys = store.listSurveys();
  let out = { ...parseCommand(text, surveys), engine: "rules" };
  if (out.actions.length === 0 && gemini.geminiEnabled()) {
    try {
      out = await parseWithGemini(gemini, text, surveys);
    } catch (err) {
      console.warn("[command] Gemini failed:", err.message);
    }
  }
  // Building surveys is admin-only; drop those actions for others (the app explains).
  if (req.user.role !== "admin") {
    const adminOnly = new Set(["create_survey", "add_question", "save_survey"]);
    if (out.actions.some((a) => adminOnly.has(a.action))) out.notAllowed = true;
    out.actions = out.actions.filter((a) => !adminOnly.has(a.action));
  }
  res.json(out);
});

// ---------- interviews ----------

// Interpret one spoken answer. `transcript` may hold earlier attempts joined by " | ".
// `context` = { questionId: value } of answers so far, for consistency checks.
app.post("/api/interpret", async (req, res) => {
  const { surveyId, questionId, transcript, lang = "en", context = {}, item } = req.body || {};
  const survey = store.getSurvey(surveyId);
  const asked = survey?.questions.find((q) => q.id === questionId);
  if (!asked) return bad(res, "Unknown survey or question");
  // Per-member questions are answered one person at a time (item = 0, 1, 2 ...).
  const isItem = Number.isInteger(item) && item >= 0 && roster.rosterCount(asked, context) > item;
  const question = isItem ? roster.itemQuestion(asked, item, context) : asked;
  if (typeof transcript !== "string") return bad(res, "transcript must be a string");

  // Privacy: names and other personal answers are understood here, never sent to
  // Gemini; "How old is Parag?" reaches Gemini as "How old is person 1?".
  const forAI = isItem && asked.namesFrom ? roster.itemQuestion(asked, item, { ...context, [asked.namesFrom]: null }) : question;
  let out = null;
  if (gemini.geminiEnabled() && transcript.trim() && !question.fullName && !question.personal) {
    try {
      out = await gemini.interpret(forAI, transcript, lang);
    } catch (err) {
      console.warn(`[interpret] Gemini failed, using rules: ${err.message}`);
    }
  }
  if (!out) out = interpretWithRules(question, transcript, lang);
  // Names: drop "my name is" / "उनका नाम ... है" around the name itself.
  if (question.fullName && out.status === "clear" && typeof out.value === "string") out.value = roster.cleanName(out.value);
  if (question.fullName && out.status === "clear" && Array.isArray(out.value)) out.value = out.value.map(roster.cleanName).filter(Boolean);
  if (out.status !== "unclear") out.display = displayFor(question, out.status, out.value);
  res.json(checkConstraints(question, out, context));
});

const isImage = (s, types, maxChars) => typeof s === "string" && s.length <= maxChars && new RegExp(`^data:image/(${types});base64,[A-Za-z0-9+/=]+$`).test(s);

function cleanGps(g) {
  if (!g || typeof g !== "object") return null;
  const lat = Number(g.lat), lng = Number(g.lng), accuracy = Number(g.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : null, at: String(g.at || "").slice(0, 40) || null };
}

function cleanConsent(c) {
  if (!c || typeof c !== "object" || c.agreed !== true) return null;
  const method = ["voice", "tap", "signature"].includes(c.method) ? c.method : "tap";
  const out = { agreed: true, method, said: String(c.said || "").slice(0, 300), at: String(c.at || "").slice(0, 40) || new Date().toISOString() };
  if (method === "signature") {
    if (!isImage(c.signature, "png", 400_000)) return null;
    out.signature = c.signature;
  }
  return out;
}

// Interviews collected offline arrive later: accept their real time if sensible.
function cleanCollectedAt(v) {
  const t = Date.parse(v);
  if (!Number.isFinite(t) || t > Date.now() + 5 * 60_000 || t < Date.now() - 60 * 86400000) return null;
  return new Date(t).toISOString().replace("T", " ").slice(0, 19);
}

app.post("/api/responses", (req, res) => {
  const { surveyId, mode, lang, block, location, respondentName, answers, gps, photo, consent, clientId, collectedAt } = req.body || {};
  const survey = store.getSurvey(surveyId);
  if (!survey) return bad(res, "Unknown survey");
  if (!Array.isArray(answers) || answers.length === 0) return bad(res, "answers must be a non-empty array");

  // Offline sync may send the same interview twice: answer with the first copy.
  const cid = typeof clientId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(clientId) ? clientId : null;
  const existing = store.findByClientId(cid);
  if (existing) return res.json({ id: existing, duplicate: true });

  // Enumerators and supervisors may only work in the blocks assigned to them.
  const blk = String(block || "").trim().slice(0, 60);
  if (req.user.role !== "admin") {
    if (!req.user.blocks.length) return bad(res, "No blocks are assigned to you yet. Ask the admin.", 403);
    if (!req.user.blocks.includes(blk)) return bad(res, `Block "${blk || "(none)"}" is not assigned to you.`, 403);
  }
  const agreed = cleanConsent(consent);
  if (!agreed) return bad(res, "The resident's consent is required before saving.");
  if (photo !== undefined && photo !== null && !isImage(photo, "jpeg|png|webp", 2_000_000)) return bad(res, "Photo must be a JPEG/PNG image under 1.5 MB.");

  const byId = Object.fromEntries(survey.questions.map((q) => [q.id, q]));
  const clean = answers
    .filter((a) => a && byId[a.questionId])
    .map((a) => {
      const q = byId[a.questionId];
      const status = ["clear", "skipped", "needs_review"].includes(a.status) ? a.status : "needs_review";
      return {
        questionId: q.id,
        said: String(a.said || "").slice(0, 1000),
        followUps: Array.isArray(a.followUps) ? a.followUps.slice(0, 5).map(String) : [],
        status,
        value: status === "clear" ? a.value ?? null : null,
        display: status === "needs_review" ? { en: String(a.said || "") } : displayFor(q, status, a.value),
        engine: String(a.engine || "rules"),
        corrected: !!a.corrected,
        surveyorChecked: !!a.surveyorChecked,
        offline: !!a.offline,
      };
    });
  if (clean.length === 0) return bad(res, "no valid answers");
  const id = store.saveResponse({
    surveyId,
    // assist = surveyor speaks the resident's language and asks; interpret = the app asks
    // in the resident's language; self = resident alone. ("surveyor" = older interpret.)
    mode: ["assist", "interpret", "self"].includes(mode) ? mode : mode === "surveyor" ? "interpret" : "self",
    lang: L.LANGS[lang] ? lang : "en",
    enumeratorId: req.user.id,
    enumeratorName: req.user.name,
    block: blk || null,
    location: String(location || "").slice(0, 200),
    respondentName: String(respondentName || "").slice(0, 200),
    gps: cleanGps(gps),
    photo: photo || null,
    consent: agreed,
    clientId: cid,
    collectedAt: cleanCollectedAt(collectedAt),
    answers: clean,
  });
  store.audit(req.user.id, "response.saved", { responseId: id, surveyId, block: blk || null, offline: !!collectedAt });
  res.status(201).json({ id });
});

app.get("/api/responses", (req, res) => {
  res.json(store.listResponses({ surveyId: req.query.surveyId, status: req.query.status, scope: scopeFor(req.user) }));
});

app.get("/api/responses/:id/photo", (req, res) => {
  const r = store.getResponse(Number(req.params.id));
  if (!r || !canSeeResponse(req.user, r)) return bad(res, "Not found", 404);
  const data = store.getPhoto(r.id);
  const m = data && data.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!m) return bad(res, "No photo", 404);
  res.setHeader("Content-Type", m[1]);
  res.send(Buffer.from(m[2], "base64"));
});

// Turns what a verifier typed/picked into a proper value for the question type.
function coerce(q, input) {
  if (input === null || input === undefined || input === "") return { ok: false };
  switch (q.type) {
    case "number": { const n = Number(input); return Number.isInteger(n) ? { ok: true, value: n } : { ok: false }; }
    case "number_list": {
      const arr = Array.isArray(input) ? input.map(Number) : String(input).split(/[\s,]+/).filter(Boolean).map(Number);
      return arr.length && arr.every(Number.isInteger) ? { ok: true, value: arr } : { ok: false };
    }
    case "text_list": {
      const arr = (Array.isArray(input) ? input : String(input).split(/\s*[,;]\s*/)).map((s) => String(s).trim()).filter(Boolean);
      return arr.length ? { ok: true, value: arr } : { ok: false };
    }
    case "date": return /^\d{4}-\d{2}-\d{2}$/.test(input) && !Number.isNaN(Date.parse(input)) ? { ok: true, value: input } : { ok: false };
    case "yesno": return { ok: true, value: input === true || input === "true" || input === "yes" };
    case "choice": return (q.options || []).some((o) => o.value === input) ? { ok: true, value: input } : { ok: false };
    default: return { ok: true, value: String(input) };
  }
}

// Verification: mark verified / flagged, add a note, or correct answers.
app.patch("/api/responses/:id", requireRole("admin", "supervisor"), (req, res) => {
  const cur = store.getResponse(Number(req.params.id));
  if (!cur || !canSeeResponse(req.user, cur)) return bad(res, "Response not found", 404);
  const survey = store.getSurvey(cur.surveyId);
  const { status, notes, edits } = req.body || {};
  if (status && !["pending", "verified", "flagged"].includes(status)) return bad(res, "Invalid status");
  let answers;
  if (Array.isArray(edits) && edits.length) {
    answers = cur.answers.map((a) => ({ ...a }));
    for (const e of edits) {
      const q = survey?.questions.find((x) => x.id === e.questionId);
      if (!q) return bad(res, `Unknown question ${e.questionId}`);
      const c = coerce(q, e.value);
      if (!c.ok) return bad(res, `"${e.value}" is not a valid answer for "${q.label?.en || q.id}".`);
      let a = answers.find((x) => x.questionId === q.id);
      if (!a) answers.push((a = { questionId: q.id, said: "", followUps: [], engine: "verifier" }));
      a.originalValue = a.originalValue !== undefined ? a.originalValue : a.value ?? null;
      a.value = c.value;
      a.status = "clear";
      a.display = displayFor(q, "clear", c.value);
      a.editedByVerifier = true;
    }
  }
  store.audit(req.user.id, "response.reviewed", { responseId: cur.id, status: status || null, edited: (edits || []).map((e) => e.questionId) });
  res.json(store.updateResponse(cur.id, { status, notes: notes !== undefined ? String(notes).slice(0, 1000) : undefined, answers }));
});

// ---------- reports & exports (admin, supervisor) ----------

function reportRows(req, survey) {
  return store.listResponses({ surveyId: survey.id, status: req.query.status, scope: scopeFor(req.user), limit: 100000 });
}

app.get("/api/surveys/:id/report", requireRole("admin", "supervisor"), (req, res) => {
  const survey = store.getSurvey(req.params.id);
  if (!survey) return bad(res, "Survey not found", 404);
  res.json(buildReport(survey, reportRows(req, survey)));
});

// Personal details (name, address, GPS) are left out of exports unless an admin asks for them.
const wantsPersonal = (req) => req.user.role === "admin" && req.query.personal === "1";

app.get("/api/surveys/:id/export.csv", requireRole("admin", "supervisor"), (req, res) => {
  const survey = store.getSurvey(req.params.id);
  if (!survey) return bad(res, "Survey not found", 404);
  const rows = reportRows(req, survey).reverse();
  store.audit(req.user.id, "export.csv", { surveyId: survey.id, rows: rows.length, personal: wantsPersonal(req) });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${survey.id}-responses.csv"`);
  res.send(buildCsv(survey, rows, { personal: wantsPersonal(req) }));
});

// Machine-readable export for other government systems (documented in README).
app.get("/api/surveys/:id/export.json", requireRole("admin", "supervisor"), (req, res) => {
  const survey = store.getSurvey(req.params.id);
  if (!survey) return bad(res, "Survey not found", 404);
  const rows = reportRows(req, survey).reverse();
  store.audit(req.user.id, "export.json", { surveyId: survey.id, rows: rows.length, personal: wantsPersonal(req) });
  res.setHeader("Content-Disposition", `attachment; filename="${survey.id}-responses.json"`);
  res.json(buildJsonExport(survey, rows, { personal: wantsPersonal(req), status: req.query.status || null }));
});

// Unknown routes and errors always answer in JSON, never an HTML page.
app.use("/api", (req, res) => bad(res, "Not found", 404));
app.use((err, req, res, next) => {
  if (err.type === "entity.too.large") return bad(res, "Upload is too large.", 413);
  if (err.type === "entity.parse.failed") return bad(res, "Invalid JSON.", 400);
  console.error("[error]", err);
  res.status(err.status || 500).json({ error: err.expose ? err.message : "Internal server error" });
});

module.exports = { app };
