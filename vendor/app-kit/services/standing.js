// app-kit services: stats, problems, release and the audit standing. The
// centre no longer takes pushed summaries (MemberSpark #1511); it asks each
// product's operator door the standing questions adoption, errors,
// test_standing and audit (MemberSpark docs/spec/operator-doors.md; app-kit
// #13, #265). These calls build and check the product's answer, in the
// contract's own field names, with judged_at. The door itself (credential,
// assertion, audit write) is the product's own build.

const LOGS = ["server", "client", "workers", "pipeline"];
const GROUP_KINDS = ["daily", "hourly", "interval", "event"];
const RESULTS = ["pass", "fail"];
const KEEP_FINISHES = 30;
const KEEP_DAYS = 30;

function fail(what) {
  throw new TypeError(what);
}

const isCount = (v) => Number.isInteger(v) && v >= 0;
const isTime = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

function only(obj, allowed, where) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail(`${where}: ${k} is not a field the door contract names.`);
}

function count(obj, name, { required = false } = {}) {
  if (obj[name] === undefined) return required ? fail(`${name} is required.`) : undefined;
  if (!isCount(obj[name])) fail(`${name} must be a count (a whole number, 0 or more).`);
}

function time(obj, name, { required = false } = {}) {
  if (obj[name] === undefined) return required ? fail(`${name} is required.`) : undefined;
  if (!isTime(obj[name])) fail(`${name} must be an ISO time.`);
}

const ADOPTION = ["accounts_standing", "new_day", "new_week", "new_month", "active_day", "active_week", "active_month", "active_figure", "judged_at"];

export function adoption(answer, now) {
  only(answer, ADOPTION, "adoption");
  const a = answer.accounts_standing;
  if (a === undefined) fail("accounts_standing is required: a count, or the words 'not applicable'.");
  if (!isCount(a) && a !== "not applicable") fail("accounts_standing must be a count, or the words 'not applicable'.");
  for (const n of ADOPTION.slice(1, 7)) count(answer, n);
  if (answer.active_figure !== undefined) {
    const f = answer.active_figure;
    if (typeof f !== "object" || typeof f.name !== "string" || !f.name || !isCount(f.day) || !isCount(f.week) || !isCount(f.month)) {
      fail("active_figure needs name, day, week and month.");
    }
    only(f, ["name", "day", "week", "month"], "active_figure");
  }
  time(answer, "judged_at");
  return { ...answer, judged_at: answer.judged_at ?? new Date(now()).toISOString() };
}

const ERRORS = ["log_state", "window_start", "window_end", "window_total", "previous_window_total", "newest_at", "signatures", "judged_at"];
const SIGNATURE = ["signature", "count", "previous_count", "first_seen", "last_seen", "log"];

export function errors(answer, now) {
  only(answer, ERRORS, "errors");
  if (!["present", "none"].includes(answer.log_state)) fail("log_state must be 'present' or 'none'.");
  time(answer, "window_start", { required: true });
  time(answer, "window_end", { required: true });
  count(answer, "window_total", { required: true });
  count(answer, "previous_window_total");
  time(answer, "newest_at");
  time(answer, "judged_at");
  const sigs = answer.signatures ?? [];
  if (!Array.isArray(sigs)) fail("signatures must be a list.");
  if (answer.log_state === "none" && (answer.window_total !== 0 || sigs.length || answer.previous_window_total)) {
    fail("log_state 'none' stands with window totals of 0 and no signatures.");
  }
  for (const s of sigs) {
    only(s, SIGNATURE, "signature");
    if (typeof s.signature !== "string" || !s.signature) fail("signature is required on every signature line.");
    count(s, "count", { required: true });
    count(s, "previous_count", { required: true });
    time(s, "first_seen", { required: true });
    time(s, "last_seen", { required: true });
    if (s.log !== undefined && !LOGS.includes(s.log)) fail(`log must be one of ${LOGS.join(", ")}.`);
  }
  return { ...answer, judged_at: answer.judged_at ?? new Date(now()).toISOString() };
}

const AUDIT = ["families", "chains", "closed_days", "newest_closed_day", "chain_result", "heartbeat_at", "newest_at", "window_start", "window_end", "judged_at"];
const FAMILY = ["family", "high_risk", "audit_count", "witness_count", "witness", "by_account_key"];
const BY_ACCOUNT_KEY = ["society", "account_key", "action", "count"];
const CHAIN = ["society", "result", "count"];
const CLOSED_DAY = ["day", "chain_result", "digest"];
const CHAIN_RESULTS = ["checked", "broken", "unsealed"];

function name(obj, field, where) {
  if (typeof obj[field] !== "string" || !obj[field]) fail(`${field} is required on every ${where}.`);
}

function chainResult(obj, field) {
  if (obj[field] === undefined) return;
  if (!CHAIN_RESULTS.includes(obj[field])) fail(`${field} must be one of ${CHAIN_RESULTS.join(", ")}.`);
}

export function audit(answer, now) {
  only(answer, AUDIT, "audit");
  const fams = answer.families;
  if (!Array.isArray(fams)) fail("families is required: the list of the families the answer covers.");
  for (const f of fams) {
    only(f, FAMILY, "audit family");
    name(f, "family", "family line");
    if (f.high_risk !== undefined && typeof f.high_risk !== "boolean") fail("high_risk must be true or false.");
    count(f, "audit_count");
    count(f, "witness_count");
    if (f.witness !== undefined && typeof f.witness !== "string") fail("witness must be the words naming what was counted.");
    if (f.witness_count !== undefined && f.witness === undefined) fail("witness_count stands with witness, the words naming what was counted.");
    if (f.witness !== undefined && f.witness_count === undefined && f.witness !== "not independently checkable") {
      fail("a witness with no witness_count carries the words 'not independently checkable'.");
    }
    if (f.by_account_key !== undefined) {
      if (f.high_risk !== true) fail("by_account_key rides a high-risk family only.");
      if (!Array.isArray(f.by_account_key)) fail("by_account_key must be a list.");
      for (const line of f.by_account_key) {
        only(line, BY_ACCOUNT_KEY, "by_account_key");
        for (const n of ["society", "account_key", "action"]) name(line, n, "by_account_key line");
        count(line, "count", { required: true });
      }
    }
  }
  const chains = answer.chains ?? [];
  if (!Array.isArray(chains)) fail("chains must be a list.");
  for (const c of chains) {
    only(c, CHAIN, "chain");
    name(c, "society", "chain line");
    if (c.result === undefined) fail("result is required on every chain line.");
    chainResult(c, "result");
    count(c, "count", { required: true });
  }
  const days = answer.closed_days ?? [];
  if (!Array.isArray(days)) fail("closed_days must be a list.");
  for (const d of days) {
    only(d, CLOSED_DAY, "closed day");
    if (typeof d.day !== "string" || !d.day || Number.isNaN(Date.parse(d.day))) fail("day is required on every closed day.");
    if (d.chain_result === undefined) fail("chain_result is required on every closed day.");
    chainResult(d, "chain_result");
    if (d.digest !== undefined && typeof d.digest !== "string") fail("digest must be a string.");
  }
  if (answer.newest_closed_day !== undefined && !isTime(answer.newest_closed_day)) fail("newest_closed_day must be a day.");
  chainResult(answer, "chain_result");
  time(answer, "heartbeat_at");
  time(answer, "newest_at");
  time(answer, "window_start");
  time(answer, "window_end");
  time(answer, "judged_at");
  return { ...answer, judged_at: answer.judged_at ?? new Date(now()).toISOString() };
}

function checks(list) {
  if (!Array.isArray(list)) fail("checks must be a list.");
  return list.map((c) => {
    if (typeof c?.name !== "string" || !c.name) fail("every check needs a name.");
    if (typeof c.ok !== "boolean") fail("every check needs ok, true or false.");
    only(c, ["name", "ok", "statement", "detail", "expected", "got"], "check");
    return { ...c };
  });
}

// One Release Review run, as the product records it.
export function releaseRun({ run, result, at, checks: list, ...extra }) {
  only(extra, [], "release run");
  if (typeof run !== "string" || !run) fail("run, the run's own id, is required.");
  if (result !== undefined && !RESULTS.includes(result)) fail("result must be 'pass' or 'fail'.");
  if ((result === undefined) !== (at === undefined)) fail(result === undefined ? "result is required where at is given." : "at is required where result is given.");
  if (at !== undefined && !isTime(at)) fail("at must be an ISO time.");
  const out = { run };
  if (result !== undefined) Object.assign(out, { result, at });
  if (list !== undefined) out.detail = { checks: checks(list) };
  return out;
}

const newestFirst = (a, b) => Date.parse(b.at) - Date.parse(a.at);

// The Release Review group row: every open run, then at least the newest
// thirty finishes and every finish of the last thirty days.
export function releaseGroup(records, now) {
  const runs = records.map((r) => ("detail" in r ? r : releaseRun(r)));
  const open = runs.filter((r) => r.result === undefined);
  const done = runs.filter((r) => r.result !== undefined).sort(newestFirst);
  const since = now() - KEEP_DAYS * 86400_000;
  const kept = done.filter((r, i) => i < KEEP_FINISHES || Date.parse(r.at) >= since);
  const row = { group: "Release Review", kind: "event", finishes: done.length };
  if (done.length) {
    const newest = done[0];
    Object.assign(row, { newest_finish_at: newest.at, result: newest.result, at: newest.at });
    if (newest.detail) row.detail = newest.detail;
  }
  row.runs = [...open, ...kept];
  return row;
}

const GROUP = ["group", "kind", "subject", "result", "at", "finishes", "newest_finish_at", "period_seconds", "due_after_seconds", "grace_seconds", "covered_ends", "runs", "detail"];

function groupRow(g) {
  only(g, GROUP, "test_standing group");
  if (typeof g.group !== "string" || !g.group) fail("group is required.");
  if (!GROUP_KINDS.includes(g.kind)) fail(`kind must be one of ${GROUP_KINDS.join(", ")}.`);
  count(g, "finishes", { required: true });
  if (g.kind === "interval") count(g, "period_seconds", { required: true });
  for (const n of ["due_after_seconds", "grace_seconds"]) count(g, n);
  if (g.result !== undefined && !RESULTS.includes(g.result) && g.result !== "stood-down") fail("result must be 'pass' or 'fail'.");
  if ((g.result === undefined) !== (g.at === undefined)) fail("result and at stand together.");
  time(g, "at");
  time(g, "newest_finish_at");
  if (g.covered_ends !== undefined && (!Array.isArray(g.covered_ends) || !g.covered_ends.every(isTime))) fail("covered_ends must be a list of ISO times.");
  if (g.runs !== undefined) {
    if (!Array.isArray(g.runs)) fail("runs must be a list.");
    g.runs.forEach((r) => releaseRun({ run: r.run, result: r.result, at: r.at, ...(r.detail ? { checks: r.detail.checks } : {}) }));
  }
  if (g.detail !== undefined) checks(g.detail.checks ?? []);
  return g;
}

export function testStanding(groups, now) {
  if (!Array.isArray(groups)) fail("groups must be a list.");
  return { groups: groups.map(groupRow), judged_at: new Date(now()).toISOString() };
}
