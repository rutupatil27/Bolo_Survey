// Optional demo admin for hosts whose disk is wiped on restart (e.g. Render's free plan).
//
// If DEMO_ADMIN_USER and DEMO_ADMIN_PASSWORD are set and the database has no users,
// this admin is created on start-up. So the app always opens at the login screen,
// and no stranger can claim the "create admin" setup page after a reset.
// Without these variables nothing changes: the first visit asks to create the admin.

const sec = require("./security");

function ensureDemoAdmin(store, env = process.env) {
  const username = String(env.DEMO_ADMIN_USER || "").trim();
  const password = String(env.DEMO_ADMIN_PASSWORD || "");
  if (!username && !password) return null;
  if (!username || !password) {
    console.warn("[demo] Set both DEMO_ADMIN_USER and DEMO_ADMIN_PASSWORD to create the demo admin.");
    return null;
  }
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
    console.warn("[demo] DEMO_ADMIN_USER must be 3-40 letters, numbers, dots, dashes or underscores.");
    return null;
  }
  const problem = sec.passwordProblem(password);
  if (problem) {
    console.warn(`[demo] DEMO_ADMIN_PASSWORD not used: ${problem}`);
    return null;
  }
  if (store.countUsers() > 0) return null; // real accounts exist: leave them alone
  const name = String(env.DEMO_ADMIN_NAME || "").trim() || "Demo Admin";
  const user = store.createUser({ username, name, role: "admin", password, blocks: [] });
  store.audit(user.id, "setup.demo_admin_created", { username: user.username });
  console.log(`[demo] Created the demo admin "${user.username}".`);
  return user;
}

module.exports = { ensureDemoAdmin };
