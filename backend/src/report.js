// Builds the survey report: one summary per question, by answer type.

const { pick } = require("./rules");

const round1 = (n) => Math.round(n * 10) / 10;
const DAY = 86400000;

function summarize(question, answers, responses) {
  const recorded = answers.filter((a) => a.status === "clear" && a.value !== null && a.value !== undefined);
  const base = {
    id: question.id,
    type: question.type,
    label: question.label,
    text: question.text,
    answered: recorded.length,
    skipped: answers.filter((a) => a.status === "skipped").length,
    needsReview: answers.filter((a) => a.status === "needs_review").length,
    clarified: answers.filter((a) => a.followUps && a.followUps.length).length,
  };

  // Personal answers (member names): counts only, never the names themselves.
  if (question.personal) {
    return { ...base, personal: true, totalItems: recorded.reduce((n, a) => n + (Array.isArray(a.value) ? a.value.length : 1), 0) };
  }

  switch (question.type) {
    case "yesno": {
      const yes = recorded.filter((a) => a.value === true).length;
      return { ...base, yes, no: recorded.length - yes, yesPct: recorded.length ? Math.round((yes / recorded.length) * 100) : null };
    }
    case "number": {
      const v = recorded.map((a) => a.value).filter((n) => typeof n === "number");
      if (!v.length) return base;
      const sum = v.reduce((a, b) => a + b, 0);
      return { ...base, sum, avg: round1(sum / v.length), min: Math.min(...v), max: Math.max(...v) };
    }
    case "number_list": {
      const all = recorded.flatMap((a) => (Array.isArray(a.value) ? a.value : []));
      if (!all.length) return base;
      const buckets = [["0-5", 0, 5], ["6-14", 6, 14], ["15-17", 15, 17], ["18-35", 18, 35], ["36-59", 36, 59], ["60+", 60, Infinity]]
        .map(([name, lo, hi]) => ({ name, count: all.filter((n) => n >= lo && n <= hi).length }));
      return { ...base, totalItems: all.length, avg: round1(all.reduce((a, b) => a + b, 0) / all.length), min: Math.min(...all), max: Math.max(...all), buckets };
    }
    case "date": {
      const pairs = recorded.map((a) => ({ date: a.value, createdAt: a._createdAt })).filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date));
      if (!pairs.length) return base;
      const sorted = pairs.map((p) => p.date).sort();
      // How long ago was it, counted from the day of each interview?
      const gaps = pairs.map((p) => Math.max(0, Math.round((Date.parse(p.createdAt.slice(0, 10)) - Date.parse(p.date)) / DAY)));
      const byMonth = {};
      for (const d of sorted) byMonth[d.slice(0, 7)] = (byMonth[d.slice(0, 7)] || 0) + 1;
      return {
        ...base, earliest: sorted[0], latest: sorted[sorted.length - 1],
        avgDaysAgo: round1(gaps.reduce((a, b) => a + b, 0) / gaps.length), maxDaysAgo: Math.max(...gaps),
        byMonth: Object.entries(byMonth).map(([month, count]) => ({ month, count })),
      };
    }
    case "choice": {
      const counts = (question.options || []).map((o) => ({ value: o.value, label: o.label, count: recorded.filter((a) => a.value === o.value).length }));
      return { ...base, counts };
    }
    default:
      return { ...base, samples: recorded.slice(0, 20).map((a) => ({ text: Array.isArray(a.value) ? a.value.join(", ") : String(a.value), responseId: a._responseId })) };
  }
}

function buildReport(survey, responses) {
  const byQuestion = Object.fromEntries(survey.questions.map((q) => [q.id, []]));
  for (const r of responses) {
    for (const a of r.answers) {
      if (byQuestion[a.questionId]) byQuestion[a.questionId].push({ ...a, _createdAt: r.createdAt, _responseId: r.id });
    }
  }
  const count = (k, v) => responses.filter((r) => r[k] === v).length;
  return {
    survey: { id: survey.id, title: survey.title, description: survey.description },
    generatedAt: new Date().toISOString(),
    totals: {
      responses: responses.length,
      verified: count("status", "verified"),
      pending: count("status", "pending"),
      flagged: count("status", "flagged"),
      selfMode: count("mode", "self"),
      surveyorMode: responses.filter((r) => r.mode !== "self").length,
      assistMode: count("mode", "assist"),
      interpretMode: responses.filter((r) => r.mode === "interpret" || r.mode === "surveyor").length,
      byLanguage: responses.reduce((acc, r) => ((acc[r.lang] = (acc[r.lang] || 0) + 1), acc), {}),
      byBlock: responses.reduce((acc, r) => ((acc[r.block || "—"] = (acc[r.block || "—"] || 0) + 1), acc), {}),
      withGps: responses.filter((r) => r.gps).length,
      withPhoto: responses.filter((r) => r.hasPhoto).length,
    },
    questions: survey.questions.map((q) => summarize(q, byQuestion[q.id], responses)),
  };
}

// One answer as a plain English cell.
function csvValue(q, a, personal = false) {
  if (!a) return "";
  if (q.personal && !personal) return a.status === "clear" ? "(personal)" : "";
  if (a.status === "skipped") return "(skipped)";
  if (a.status === "needs_review") return `(needs review) ${a.said || ""}`;
  if (q.type === "yesno") return a.value ? "Yes" : "No";
  if (q.type === "choice") return a.display?.en ?? a.value;
  return Array.isArray(a.value) ? a.value.join(q.type === "text_list" ? "; " : " ") : a.value ?? "";
}

// CSV with one row per interview and one column per question (English values).
// Personal columns (head of household, address, GPS) only when `personal` is set.
function buildCsv(survey, responses, { personal = false } = {}) {
  const esc = (v) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "response_id", "collected_at", "status", "verified_at", "mode", "language", "enumerator", "block",
    ...(personal ? ["household_head", "address", "gps_lat", "gps_lng", "gps_accuracy_m"] : []),
    "consent", "has_photo",
    ...survey.questions.map((q) => pick(q.label, "en") || q.id),
  ];
  const rows = responses.map((r) => {
    const byId = Object.fromEntries(r.answers.map((a) => [a.questionId, a]));
    return [
      r.id, r.createdAt, r.status, r.verifiedAt, r.mode, r.lang, r.surveyor, r.block,
      ...(personal ? [r.respondentName, r.location, r.gps?.lat, r.gps?.lng, r.gps?.accuracy] : []),
      r.consent ? r.consent.method : "", r.hasPhoto ? "yes" : "no",
      ...survey.questions.map((q) => csvValue(q, byId[q.id], personal)),
    ];
  });
  return "﻿" + [header, ...rows].map((row) => row.map(esc).join(",")).join("\r\n");
}

// Machine-readable export with a stable, versioned shape (see README) so other
// government systems can import Bolo data instead of re-typing it.
function buildJsonExport(survey, responses, { personal = false, status = null } = {}) {
  return {
    format: "bolo-survey-export/v1",
    exportedAt: new Date().toISOString(),
    filter: { status, personalDetails: personal },
    survey: {
      id: survey.id,
      title: survey.title,
      questions: survey.questions.map((q) => ({
        id: q.id,
        type: q.type,
        label: pick(q.label, "en"),
        text: q.text,
        ...(q.options ? { options: q.options.map((o) => ({ value: o.value, label: pick(o.label, "en") })) } : {}),
      })),
    },
    records: responses.map((r) => ({
      responseId: r.id,
      collectedAt: r.createdAt,
      status: r.status,
      verifiedAt: r.verifiedAt,
      mode: r.mode,
      language: r.lang,
      enumerator: { id: r.enumeratorId, name: r.surveyor },
      block: r.block,
      ...(personal
        ? { household: { head: r.respondentName, address: r.location }, gps: r.gps ? { lat: r.gps.lat, lng: r.gps.lng, accuracyM: r.gps.accuracy } : null }
        : {}),
      consent: r.consent ? { method: r.consent.method, at: r.consent.at } : null,
      hasPhoto: r.hasPhoto,
      answers: Object.fromEntries(
        survey.questions.map((q) => {
          const a = r.answers.find((x) => x.questionId === q.id);
          if (a && q.personal && !personal) return [q.id, { status: a.status, value: null, personal: true }];
          return [q.id, a ? {
            status: a.status,
            value: a.value ?? null,
            display: a.display?.en ?? null,
            said: a.said || null,
            clarified: !!(a.followUps && a.followUps.length),
            editedByOffice: !!a.editedByVerifier,
            ...(a.editedByVerifier ? { originalValue: a.originalValue ?? null } : {}),
          } : { status: "not_asked", value: null }];
        })
      ),
    })),
  };
}

module.exports = { buildReport, buildCsv, buildJsonExport };
