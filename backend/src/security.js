// Security building blocks (Node's built-in crypto only — no extra packages).
//
//   Passwords   scrypt with a random salt, compared in constant time
//   Sessions    random 256-bit tokens; only their SHA-256 hash is stored
//   Encryption  AES-256-GCM for personal data at rest (name, address, GPS,
//               photo, consent). Key from DATA_KEY (base64, 32 bytes). Without
//               it, a key file is created in the data folder — fine for a demo,
//               NOT for production (the key would sit next to the data).
//   Login       a simple lock after repeated failed attempts

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// ---------- passwords ----------

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function verifyPassword(password, stored) {
  try {
    const [kind, n, saltB64, hashB64] = String(stored).split("$");
    if (kind !== "scrypt") return false;
    const expected = Buffer.from(hashB64, "base64");
    const actual = crypto.scryptSync(String(password), Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r: SCRYPT.r, p: SCRYPT.p });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// A real hash to compare against when the username doesn't exist, so a wrong
// username takes as long as a wrong password (no user enumeration by timing).
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString("hex"));

function passwordProblem(password) {
  const p = String(password || "");
  if (p.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "Password must contain letters and numbers.";
  return null;
}

// ---------- session tokens ----------

const newToken = () => crypto.randomBytes(32).toString("base64url");
const tokenHash = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// ---------- encryption of personal data ----------

const PREFIX = "enc:v1:";
let cachedKey = null;

function dataKey() {
  if (cachedKey) return cachedKey;
  const fromEnv = (process.env.DATA_KEY || "").trim();
  if (fromEnv) {
    const k = Buffer.from(fromEnv, "base64");
    if (k.length === 32 && /^[A-Za-z0-9+/]{43}=?$/.test(fromEnv)) {
      cachedKey = k;
      return k;
    }
    // Any other secret text (e.g. a host's "Generate" button) is turned into a
    // 32-byte key with SHA-256. It must still be long and random.
    if (fromEnv.length < 16) throw new Error("DATA_KEY is too short: use at least 16 random characters (openssl rand -base64 32).");
    cachedKey = crypto.createHash("sha256").update(fromEnv, "utf8").digest();
    return cachedKey;
  }
  const dir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, ".data-key");
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, crypto.randomBytes(32).toString("base64"), { mode: 0o600 });
    console.warn("[security] DATA_KEY not set: created a local key file. Set DATA_KEY in production and keep it outside the data folder.");
  }
  cachedKey = Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64");
  return cachedKey;
}

function encrypt(value) {
  if (value === null || value === undefined || value === "") return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", dataKey(), iv);
  const body = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

// Reads encrypted values, and also old plain-text rows from before encryption.
function decrypt(stored) {
  if (stored === null || stored === undefined) return null;
  const s = String(stored);
  if (!s.startsWith(PREFIX)) return s;
  try {
    const raw = Buffer.from(s.slice(PREFIX.length), "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", dataKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null; // wrong key or tampered: never return garbage
  }
}

const encryptJson = (v) => (v === null || v === undefined ? null : encrypt(JSON.stringify(v)));
const decryptJson = (s) => {
  const t = decrypt(s);
  if (t === null) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

// ---------- login lock ----------

const MAX_FAILS = 5;
const LOCK_MS = 10 * 60 * 1000;
const fails = new Map(); // key -> { count, until }

function loginLocked(key) {
  const f = fails.get(key);
  return !!(f && f.until && f.until > Date.now());
}
function loginFailed(key) {
  const f = fails.get(key) || { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= MAX_FAILS) {
    f.until = Date.now() + LOCK_MS;
    f.count = 0;
  }
  fails.set(key, f);
}
const loginSucceeded = (key) => fails.delete(key);

module.exports = {
  hashPassword, verifyPassword, passwordProblem, DUMMY_HASH,
  newToken, tokenHash,
  encrypt, decrypt, encryptJson, decryptJson,
  loginLocked, loginFailed, loginSucceeded,
};
