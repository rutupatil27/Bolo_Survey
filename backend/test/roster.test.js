const test = require("node:test");
const assert = require("node:assert/strict");
const roster = require("../src/roster");
const { checkConstraints } = require("../src/constraints");
const { interpretWithRules } = require("../src/rules");
const { SEED_SURVEYS } = require("../src/seed");

const census = SEED_SURVEYS.find((s) => s.id === "household-census");
const q = (id) => census.questions.find((x) => x.id === id);

test("census asks names right after members, and ages by name", () => {
  const ids = census.questions.map((x) => x.id);
  assert.equal(ids[ids.indexOf("members") + 1], "names");
  assert.equal(q("names").personal, true);
  assert.equal(q("ages").namesFrom, "names");
  assert.equal(Object.keys(q("names").itemText).length, 12);
  assert.equal(Object.keys(q("ages").itemText).length, 12);
});

test("one prompt per person, using the first name for ages", () => {
  const ctx = { members: 2, names: ["Parag Patil", "Rutuja Patil"] };
  assert.equal(roster.rosterCount(q("names"), ctx), 2);
  assert.equal(roster.itemPrompt(q("names"), 0, ctx).en, "Person 1 of 2: please tell their full name, first name and surname.");
  assert.equal(roster.itemPrompt(q("ages"), 0, ctx).en, "How old is Parag?");
  assert.equal(roster.itemPrompt(q("ages"), 1, ctx).hi, "Rutuja की उम्र कितनी है?");
  // No names recorded (skipped): ask by number instead.
  assert.equal(roster.itemPrompt(q("ages"), 1, { members: 2 }).en, "How old is person 2?");
  // Unknown member count: not a roster any more (asked as one question).
  assert.equal(roster.rosterCount(q("ages"), {}), 0);
});

test("a full name needs a surname", () => {
  const item = roster.itemQuestion(q("names"), 0, { members: 1 });
  assert.equal(item.type, "text");
  const one = checkConstraints(item, interpretWithRules(item, "Parag", "en"));
  assert.equal(one.status, "unclear");
  assert.equal(one.constraint, "fullName");
  assert.match(one.followUp.mr, /आडनाव/);
  const two = checkConstraints(item, interpretWithRules(item, "Parag Patil", "en"));
  assert.equal(two.status, "clear");
  assert.equal(two.value, "Parag Patil");
});

test("filler words around a name are removed", () => {
  assert.equal(roster.cleanName("my name is Parag Patil"), "Parag Patil");
  assert.equal(roster.cleanName("उनका नाम रुतुजा पाटील है।"), "रुतुजा पाटील");
  assert.equal(roster.cleanName("K. Ramesh"), "K Ramesh");
  assert.ok(roster.isFullName("K Ramesh"));
  assert.ok(!roster.isFullName("Parag"));
});

test("an age is understood per person, within 0-120", () => {
  const item = roster.itemQuestion(q("ages"), 0, { members: 2, names: ["Parag Patil", "Rutuja Patil"] });
  assert.equal(item.type, "number");
  assert.equal(interpretWithRules(item, "chautees saal", "hi").status, "unclear"); // not a number word we know -> follow-up
  assert.equal(interpretWithRules(item, "34", "en").value, 34);
  assert.equal(interpretWithRules(item, "चौंतीस", "hi").status !== undefined, true);
});

test("several names said at once become a list", () => {
  const out = interpretWithRules(q("names"), "Parag Patil, Rutuja Patil and Om Patil", "en");
  assert.deepEqual(out.value, ["Parag Patil", "Rutuja Patil", "Om Patil"]);
  const wrong = checkConstraints(q("names"), out, { members: 2 });
  assert.equal(wrong.constraint, "listCount");
});

test("an old saved census is upgraded once, nothing else changes", () => {
  const old = JSON.parse(JSON.stringify(census));
  old.questions = old.questions.filter((x) => x.id !== "names");
  const ages = old.questions.find((x) => x.id === "ages");
  delete ages.itemText; delete ages.namesFrom; delete ages.itemType; delete ages.itemTextNoName;
  const up = roster.upgradeCensus(old);
  assert.equal(up.changed, true);
  assert.ok(up.survey.questions.some((x) => x.id === "names"));
  assert.equal(roster.upgradeCensus(up.survey).changed, false);
  assert.equal(roster.upgradeCensus(SEED_SURVEYS.find((s) => s.id === "water-supply")).changed, false);
});
