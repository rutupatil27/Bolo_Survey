const test = require("node:test");
const assert = require("node:assert/strict");
const { interpretWithRules } = require("../src/rules");
const { checkConstraints, isVisible } = require("../src/constraints");
const { SEED_SURVEYS } = require("../src/seed");

const [census, water] = SEED_SURVEYS;
const q = (survey, id) => survey.questions.find((x) => x.id === id);
const NOW = new Date(2026, 10, 27); // 27 Nov 2026
const ask = (survey, id, text, lang = "hi") => interpretWithRules(q(survey, id), text, lang, NOW);

test("numbers in every language and script", () => {
  assert.equal(ask(census, "members", "char log hain").value, 4);
  assert.equal(ask(census, "members", "हमारे घर में पांच लोग हैं").value, 5);
  assert.equal(ask(census, "members", "पाच", "mr").value, 5);
  assert.equal(ask(census, "members", "ચાર", "gu").value, 4);
  assert.equal(ask(census, "members", "পাঁচ জন", "bn").value, 5);
  assert.equal(ask(census, "members", "ಆರು", "kn").value, 6);
  assert.equal(ask(census, "members", "మూడు", "te").value, 3);
  assert.equal(ask(census, "members", "৬", "bn").value, 6); // Bengali digit
  assert.equal(ask(census, "members", "main akela rehta hoon").value, 1);
});

test("a range asks which one; the follow-up reply wins", () => {
  const r = ask(census, "members", "teen-chaar log");
  assert.equal(r.status, "unclear");
  assert.match(r.followUp.en, /3 and 4/);
  assert.match(r.followUp.te, /3/);
  assert.equal(ask(census, "members", "teen chaar log | chaar").value, 4);
});

test("yes / no in every language", () => {
  const yes = ["haan", "हाँ है", "हो आहे", "હા", "হ্যাঁ আছে", "ಹೌದು", "అవును ఉంది", "yes"];
  const no = ["nahi hai", "नहीं", "नाही", "ના", "না নেই", "ಇಲ್ಲ", "లేదు", "no"];
  for (const t of yes) assert.equal(ask(census, "ration_card", t).value, true, t);
  for (const t of no) assert.equal(ask(census, "ration_card", t).value, false, t);
  assert.equal(ask(census, "ration_card", "maybe").status, "unclear");
});

test("dates: spoken, numeric, every language, relative", () => {
  assert.equal(ask(water, "last_water_date", "15 July 2026", "en").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "15/07/2026").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "पंद्रह जुलाई 2026").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "१५ जुलै २०२६", "mr").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "15 জুলাই 2026", "bn").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "15 ಜುಲೈ 2026", "kn").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "15 జూలై 2026", "te").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "15 જુલાઈ 2026", "gu").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "kal aaya tha").value, "2026-11-26");
  assert.equal(ask(water, "last_water_date", "परसों").value, "2026-11-25");
});

test("dates: missing year means the most recent one; future and nonsense are rejected", () => {
  assert.equal(ask(water, "last_water_date", "15 July", "en").value, "2026-07-15");
  assert.equal(ask(water, "last_water_date", "20 December", "en").value, "2025-12-20");
  assert.equal(ask(water, "last_water_date", "15 July 2027", "en").status, "unclear");
  assert.equal(ask(water, "last_water_date", "31/02/2026").status, "unclear");
  assert.equal(ask(water, "last_water_date", "pata nahi").status, "skipped");
  assert.match(ask(water, "last_water_date", "15 July 2027", "en").followUp.hi, /2027/);
});

test("date display is in the resident's language", () => {
  const r = ask(water, "last_water_date", "15 July 2026", "en");
  assert.equal(r.display.en, "15 July 2026");
  assert.match(r.display.hi, /जुलाई/);
  assert.match(r.display.te, /జులై|జూలై/);
});

test("choice: labels in any language, keywords, and the more specific option", () => {
  assert.equal(ask(water, "water_source", "gali ke handpump se").value, "handpump");
  assert.equal(ask(water, "water_source", "विहीर", "mr").value, "well");
  assert.equal(ask(water, "water_source", "টিউবওয়েল থেকে", "bn").value, "handpump");
  assert.equal(ask(water, "water_source", "బావి", "te").value, "well");
  assert.equal(ask(water, "water_source", "bottle wala paani").value, "bottled");
  const two = ask(water, "water_source", "kabhi tanker kabhi handpump");
  assert.equal(two.status, "unclear");
  assert.match(two.followUp.en, /Tanker/);
});

test("age list keeps order and repeats", () => {
  assert.deepEqual(ask(census, "ages", "45, 40, 12 aur 8 saal").value, [45, 40, 12, 8]);
  assert.deepEqual(ask(census, "ages", "8 8").value, [8, 8]);
  assert.equal(ask(census, "ages", "150").status, "unclear");
});

test("consistency: females + males cannot exceed members; ages must match members", () => {
  const ctx = { members: 5, females: 3 };
  const males = checkConstraints(q(census, "males"), ask(census, "males", "3"), ctx);
  assert.equal(males.status, "unclear");
  assert.match(males.followUp.en, /6.*5/);
  assert.equal(checkConstraints(q(census, "males"), ask(census, "males", "2"), ctx).status, "clear");
  assert.equal(checkConstraints(q(census, "females"), ask(census, "females", "7"), ctx).status, "unclear");
  const ages = checkConstraints(q(census, "ages"), ask(census, "ages", "40 38 10"), ctx);
  assert.equal(ages.status, "unclear");
  assert.match(ages.followUp.en, /5 numbers but heard 3/);
});

test("skip logic: hours asked only when tap water is coming", () => {
  assert.equal(isVisible(q(water, "hours_per_day"), { tap_water: true }), true);
  assert.equal(isVisible(q(water, "hours_per_day"), { tap_water: false }), false);
});

test("new languages: Odia, Punjabi, Malayalam, Assamese, Urdu", () => {
  // numbers: words and native digits
  assert.equal(ask(census, "members", "ପାଞ୍ଚ", "or").value, 5);
  assert.equal(ask(census, "members", "୫", "or").value, 5); // Odia digit
  assert.equal(ask(census, "members", "ਚਾਰ ਲੋਕ", "pa").value, 4);
  assert.equal(ask(census, "members", "੬", "pa").value, 6); // Gurmukhi digit
  assert.equal(ask(census, "members", "മൂന്ന്", "ml").value, 3);
  assert.equal(ask(census, "members", "൭", "ml").value, 7); // Malayalam digit
  assert.equal(ask(census, "members", "চাৰি জন", "as").value, 4);
  assert.equal(ask(census, "members", "پانچ", "ur").value, 5);
  assert.equal(ask(census, "members", "۶", "ur").value, 6); // Urdu digit
  // yes / no
  for (const [t, l] of [["ହଁ", "or"], ["ਹਾਂ ਜੀ", "pa"], ["അതെ ഉണ്ട്", "ml"], ["হয় আছে", "as"], ["ہاں ہے", "ur"]]) {
    assert.equal(ask(census, "ration_card", t, l).value, true, t);
  }
  for (const [t, l] of [["ନାହିଁ", "or"], ["ਨਹੀਂ ਹੈ", "pa"], ["ഇല്ല", "ml"], ["নাই", "as"], ["نہیں ہے", "ur"]]) {
    assert.equal(ask(census, "ration_card", t, l).value, false, t);
  }
  assert.equal(ask(census, "ration_card", "پتہ نہیں", "ur").status, "skipped");
  // dates with month names in each script
  for (const [t, l] of [["15 ଜୁଲାଇ 2026", "or"], ["15 ਜੁਲਾਈ 2026", "pa"], ["15 ജൂലൈ 2026", "ml"], ["15 জুলাই 2026", "as"], ["15 جولائی 2026", "ur"]]) {
    assert.equal(ask(water, "last_water_date", t, l).value, "2026-07-15", t);
  }
  assert.equal(ask(water, "last_water_date", "کل", "ur").value, "2026-11-26");
  // choices by their translated labels
  assert.equal(ask(water, "water_source", "ਖੂਹ", "pa").value, "well");
  assert.equal(ask(water, "water_source", "കിണർ", "ml").value, "well");
  assert.equal(ask(water, "water_source", "ہینڈ پمپ سے", "ur").value, "handpump");
  // follow-ups come back in the resident's language
  assert.match(ask(census, "members", "3 4", "ur").followUp.ur, /صحیح/);
  assert.match(ask(census, "members", "3 4", "ml").followUp.ml, /ശരി/);
});

test("starter surveys are complete in all 12 languages", () => {
  const L = require("../src/languages");
  assert.equal(L.LANG_CODES.length, 12);
  for (const s of [census, water]) {
    for (const l of L.LANG_CODES) {
      assert.ok(s.title[l], `${s.id} title ${l}`);
      for (const q of s.questions) {
        assert.ok(q.text[l], `${s.id}.${q.id} text ${l}`);
        assert.ok(q.label[l], `${s.id}.${q.id} label ${l}`);
        for (const o of q.options || []) assert.ok(o.label[l], `${s.id}.${q.id}.${o.value} ${l}`);
      }
    }
  }
});
