const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCommand } = require("../src/commands");
const { SEED_SURVEYS } = require("../src/seed");

const parse = (t) => parseCommand(t, SEED_SURVEYS).actions;

test("one sentence: create, add two questions, take the survey", () => {
  const a = parse("Create a new survey Electricity check, add first question does your home have electricity yes or no, add second question when did the light last go, date type and take the survey in Telugu with surveyor");
  assert.deepEqual(a.map((x) => x.action), ["create_survey", "add_question", "add_question", "start_survey"]);
  assert.equal(a[0].title, "Electricity check");
  assert.equal(a[1].type, "yesno");
  assert.equal(a[1].text, "Does your home have electricity?");
  assert.equal(a[2].type, "date");
  assert.equal(a[2].text, "When did the light last go?");
  assert.equal(a[3].lang, "te");
  assert.equal(a[3].mode, "interpret");
  assert.equal(a[3].surveyName, null); // -> the survey just created
});

test("question types are guessed when not said", () => {
  assert.equal(parse("add question what is the name of the head of family")[0].type, "text");
  assert.equal(parse("add question is water coming")[0].type, "yesno");
  assert.equal(parse("add question kya ghar mein shauchalay hai")[0].type, "yesno");
  assert.equal(parse("add question how many children go to school")[0].type, "number");
  assert.equal(parse("add question when did you get ration")[0].type, "date");
  const c = parse("add question what do you cook with, options LPG, wood or kerosene")[0];
  assert.equal(c.type, "choice");
  assert.deepEqual(c.options, ["LPG", "wood", "kerosene"]);
});

test("start an existing survey by name, language and mode", () => {
  const a = parse("start water supply survey in Hindi")[0];
  assert.equal(a.action, "start_survey");
  assert.equal(a.surveyId, "water-supply");
  assert.equal(a.lang, "hi");
  const b = parse("take the household census survey in marathi with surveyor")[0];
  assert.equal(b.surveyId, "household-census");
  assert.equal(b.lang, "mr");
  assert.equal(b.mode, "interpret");
  assert.equal(parse("water supply survey shuru karo")[0].surveyId, "water-supply");
});

test("Hindi commands", () => {
  const a = parse("नया सर्वे बिजली जांच, पहला सवाल जोड़ो क्या घर में बिजली है हाँ या नहीं");
  assert.equal(a[0].action, "create_survey");
  assert.equal(a[0].lang, "hi");
  assert.equal(a[1].action, "add_question");
  assert.equal(a[1].type, "yesno");
  assert.equal(parse("अगला घर")[0].action, "next_household");
});

test("next home, save, navigation", () => {
  assert.equal(parse("next home")[0].action, "next_household");
  assert.equal(parse("save the survey")[0].action, "save_survey");
  assert.deepEqual(parse("open reports for water supply")[0], { action: "navigate", to: "reports", surveyId: "water-supply" });
  assert.equal(parse("show verification")[0].to, "responses");
  assert.equal(parse("go home")[0].to, "home");
});

test("words inside a question do not trigger commands", () => {
  const a = parse("add question how long does it take to fetch water");
  assert.equal(a.length, 1);
  assert.equal(a[0].text, "How long does it take to fetch water?");
  assert.equal(parse("yes this is all correct").length, 0);
});
