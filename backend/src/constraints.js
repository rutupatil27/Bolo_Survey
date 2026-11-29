// Consistency checks across questions. Run after EITHER engine (rules or Gemini),
// so they are deterministic and never depend on the AI.
//
//   maxTotal: { total: "members", with: ["females"] }
//       this answer + the "with" answers must not exceed the "total" answer
//       (females <= members; females + males <= members)
//   countOf: "members"
//       a number_list must contain exactly as many numbers as that answer
//       (one age per household member)
//
// `context` = { questionId: value } of the answers recorded so far.

const L = require("./languages");
const roster = require("./roster");

function checkConstraints(question, result, context = {}) {
  if (result.status !== "clear") return result;
  const fail = (key, vars) => ({ ...result, status: "unclear", value: null, display: null, followUp: L.msgAll(key, vars), constraint: key });

  // "Parag" alone is not enough when a full name is asked: ask for the surname too.
  if (question.fullName && typeof result.value === "string" && !roster.isFullName(result.value)) {
    return { ...result, status: "unclear", value: null, display: null, followUp: roster.FULL_NAME_MSG, constraint: "fullName" };
  }

  const mt = question.maxTotal;
  if (mt && typeof context[mt.total] === "number" && typeof result.value === "number") {
    const others = (mt.with || []).map((id) => context[id]).filter((v) => typeof v === "number");
    const sum = result.value + others.reduce((a, b) => a + b, 0);
    if (sum > context[mt.total]) return fail("overTotal", { sum, total: context[mt.total] });
  }

  if (question.countOf && Array.isArray(result.value) && typeof context[question.countOf] === "number") {
    const n = context[question.countOf];
    if (result.value.length !== n) return fail("listCount", { n, m: result.value.length });
  }
  return result;
}

// Should this question be asked, given the answers so far? (skip logic)
function isVisible(question, context = {}) {
  const s = question.showIf;
  if (!s || !s.question) return true;
  return context[s.question] === s.equals;
}

module.exports = { checkConstraints, isVisible };
