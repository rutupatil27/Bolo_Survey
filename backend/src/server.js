// Starts the Bolo Survey API. All routes live in app.js.

require("dotenv").config({ path: require("node:path").join(__dirname, "..", "..", ".env") });
require("dotenv").config(); // also allow backend/.env

const { app } = require("./app");
const store = require("./db");
const gemini = require("./gemini");

// Daily housekeeping: drop expired logins, and wipe personal details of verified
// records older than the retention period (if the admin set one).
function housekeeping() {
  try {
    store.deleteExpiredSessions();
    const days = store.getSetting("retentionDays", 0);
    if (days > 0) {
      const purged = store.purgePersonalData(days);
      if (purged) {
        store.audit(null, "privacy.auto_purged", { olderThanDays: days, purged });
        console.log(`[privacy] removed personal details from ${purged} verified record(s) older than ${days} days`);
      }
    }
  } catch (err) {
    console.error("[housekeeping]", err);
  }
}
housekeeping();
require("./demo").ensureDemoAdmin(store);
setInterval(housekeeping, 24 * 60 * 60 * 1000).unref();

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`Bolo Survey API on http://localhost:${PORT}`);
  console.log(gemini.geminiEnabled() ? `Engine: Gemini (${gemini.model()}) + offline rules fallback` : "Engine: offline rules (no GEMINI_API_KEY set)");
  if (store.countUsers() === 0) console.log("First start: open the app and create the admin account.");
});
