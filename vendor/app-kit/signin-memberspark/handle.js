// app-kit #8: handle(), signin-memberspark's one entry point (spec 01,
// "signin-memberspark"). It owns every road the kit's apps wrote around
// the kit, with no framework, exactly as route() does:
//
//   const answer = await handle(request, env, ctx, hooks, options);
//   if (answer) return answer;   // null: not the kit's road
//
// Workers call it first in fetch; Pages Functions in _middleware.js.
//
// options:
//   kit          createMemberSparkKit(...), made once by the app
//   db           D1 holding signin-shared's migrations (app_kit_sessions,
//                held_acts, pending_arrivals, account_links); env.DB if unset
//                Optional with store (app-kit #41): with none, a first
//                visit, findLocal, requireFresh and the events road throw
//   store        the session store (app-kit #31), for an app whose sessions
//                live in its own table: it must pass adapter-contract.js,
//                and it reads and writes its own cookie. d1SessionStore(db)
//                unless set
//   secret       the app's secret for sealing cookies (16+ characters)
//   signInPage   the product's own sign-in address, e.g. "/sign-in" (app-kit
//                #99): a GET there starts the sign-in road at once, its
//                returnTo kept, so the product needs no button page; every
//                sign-in restart the kit sends goes there (app-kit #63)
//   callbackPath the callback address the app's MemberSpark client registered
//                before the kit, e.g. "/shop/owner-callback" (app-kit #63):
//                handle() answers the callback there too; the kit's
//                redirectUri names it
//   signedOutPage the post-logout address the app's MemberSpark client
//                registered, a path of its own such as "/signed-out" (app-kit
//                #73); APP_ROUTES.signedOut unless set
//   roads        switches: { signIn, popup, silent, initiateLogin, callback,
//                signOut, backchannelLogout, events, completionScript, arrivalScript }
//                are on unless set
//                false; { fedcm, recover } are off unless set true
//   publicDevice true when the product knows its device is public
//   lengths      sessionLengths(...), to shorten a session
//   within       the fresh sign-in window, 15 minutes at most
//   cookieName   the D1 store's session cookie, "app_session"
//   now          () => milliseconds, for tests
//
// hooks (the product's own screens and data):
//   account(identity)        the product's account id for a centre person, or null
//   firstVisit(arrival, req, signIn) its joining screen; arrival is { id, identity,
//                            returnTo, expires_at }. The joining screen ends
//                            with finishFirstVisit(request, account_id, hooks, options)
//   findLocal(email)         the ids of local accounts whose own verified email
//                            is this one, when the app moved from signin-local:
//                            turns on linkLocalAccount before firstVisit
//   erase(account_id)        deletes the product's own data for a deleted account
//   resume(act, session, req, signIn) runs a held act once its fresh proof is back
//   started(record, identity, grant, signIn) as a session starts, before it is
//                            stored (app-kit #31). grant is what the centre
//                            granted ({ access_token, token_type, expires_in,
//                            scope }), or null for FedCM. Returns { columns,
//                            setCookie }: columns are kept on the record (the
//                            app's own fields; expires_at may only move
//                            earlier, no other kit field may change), and
//                            setCookie lines go out after the session cookie
//                            Or { refuse: code, reason } (app-kit #45): a
//                            refusal code (suspended, not_allowed...); no
//                            session starts and the road refuses, told
//   signIn (app-kit #44)     { idToken, returnTo, request }: the sign-in just
//                            verified, for an acting write in the hook. The ID
//                            token is never kept; it is null in
//                            finishFirstVisit's and FedCM's started
//   refused(refusal, req)    the refusal log (app-kit #35): told of every
//                            refusal before it goes out, on the callback,
//                            firstVisit and FedCM roads alike; refusal is
//                            { road, code, reason }. A hook that throws
//                            changes no answer. recover's restart and
//                            pass-on are told too, as restarted and
//                            signed_in_already (app-kit #39), and the
//                            callback's cancelled, failed, no_flow and
//                            not_a_return answers (app-kit #42)
//   pages                    its words: { refusals: one { title, body } per
//                            code, productName }, and (app-kit #52)
//                            refusal(code, req, { road, code, reason }): the
//                            app's own answer to a refusal page, a Response,
//                            or null for the kit's page
//   eventHandlers            the kit's events() handlers, as route() takes them
//
// Also exported: currentSession, requireFresh, finishFirstVisit,
// sweepPendingArrivals(db, now) for the app's daily cron,
// erasePendingArrivals(db, sub),
// linkLocalAccount, APP_ROUTES, and (app-kit #38) fedcmNonce(request,
// options, env), seal(secret, purpose, value), unseal(secret, purpose, sealed).

import {
  ROUTES, routeName, signInNotReturnPage, WORDS, spentFlowCookies,
  POPUP_COMPLETE_TYPE, POPUP_FAILED_TYPE, POPUP_CANCELLED_TYPE, SILENT_REQUIRED_TYPE, SILENT_UNKNOWN_TYPE,
} from "./memberspark.js";
import { fedcmJudge } from "./fedcm.js";
import { arrivalScriptResponse } from "./arrival.js";
import { newSession, isShared, isLive, SESSION_LENGTHS, RENEWAL_GRACE } from "../signin-shared/sessions.js";
import { d1SessionStore } from "../signin-shared/d1-sessions.js";
import { refusalPages, REFUSAL_CODES } from "../signin-shared/refusals.js";
import { claimHeldAct, HELD_ACT_COOKIE } from "../signin-shared/held-acts.js";
import { requireFreshSignIn, proofIsFresh, FRESH_WITHIN } from "../signin-shared/fresh.js";
import { completionPage, completionScriptResponse } from "../signin-shared/guards.js";
import { htmlResponse, readCookie, safeReturnPath } from "../signin-shared/html.js";

export const APP_ROUTES = Object.freeze({
  ...ROUTES, signOut: "/auth/memberspark/sign-out", fedcm: "/auth/memberspark/fedcm",
  completionScript: "/auth/memberspark/complete.js",
  // #93: the page-side arrival check (arrival.js), FedCM first and the frame second
  arrivalScript: "/auth/memberspark/arrival.js",
  // #147: the arrival check's top-level bounce, prompt=none and back
  arrive: "/auth/memberspark/arrive",
});
export const ARRIVAL_SECONDS = 15 * 60;
const ARRIVAL_COOKIE = "app_ms_arrival";
const RETRY_COOKIE = "app_ms_retry"; // #690: this callback has already been restarted once
const RETRY_SECONDS = 10 * 60;
const FEDCM_COOKIE = "app_ms_fedcm";
const FEDCM_SECONDS = 10 * 60;
// #235: the landed cookie. Where a page journey's callback starts a
// session and lands the person, this line goes out with the session
// cookie: script-readable on purpose (no HttpOnly), one minute - the
// landing follows within seconds. The page it lands on is a fresh
// tab's first document more often than not (the journey's hops are
// redirects, so the tab's sessionStorage stands empty, and the
// session cookie itself is HttpOnly), and without a script-readable
// word the arrival head script and check read that landing as a fresh
// arrival: a bounce is decided and a silent ask started on a page
// whose arrival the journey already answered, and the bounce's own
// callback re-lands the person for a second round of asks. Where the
// cookie stands, arrival.js stands down: the arrival already stands
// answered, and the only ask is the app's own deliberate one. The name
// is pinned against arrival.js's reading of it by
// arrival-landed-235.test.mjs.
const LANDED_COOKIE = "app_ms_landed";
const LANDED_SECONDS = 60;
// #252: the arrival bounce came back with MemberSpark's true 'no session'
// (login_required): one minute, script-readable, so the return load's check
// keeps the 24 h memo (#250). Never left for an error or a refusal.
const NO_SESSION_LINE = "app_ms_nosession=1; Path=/; Secure; SameSite=Lax; Max-Age=60";
const LANDED_LINE = `${LANDED_COOKIE}=1; Path=/; Secure; SameSite=Lax; Max-Age=${LANDED_SECONDS}`;
const ROADS_ON = { signIn: true, popup: true, silent: true, initiateLogin: true, callback: true, signOut: true, backchannelLogout: true, events: true, completionScript: true, arrivalScript: true, arrive: true, fedcm: false, recover: false };
const judges = new WeakMap();
const STORE_CALLS = ["create", "get", "touch", "end", "endBySid", "endBySub", "endAllForAccount", "readCookie", "cookieLines"];

function settings(options = {}, env = {}) {
  const { kit, secret } = options;
  const db = options.db ?? env.DB;
  if (!kit) throw new Error("handle: options.kit is required (createMemberSparkKit)");
  // #41, #58: an app with its own store needs no D1 until it asks for a
  // road or hook that keeps kit rows (needDb names it).
  if (!db && !options.store) throw new Error("handle: options.db (or env.DB) is required, unless options.store keeps the sessions");
  if (typeof secret !== "string" || secret.length < 16) throw new Error("handle: options.secret must be at least 16 characters");
  for (const key of Object.keys(options.roads || {})) if (!(key in ROADS_ON)) throw new Error(`handle: unknown road "${key}"`);
  const store = options.store ?? d1SessionStore(db, { cookieName: options.cookieName ?? "app_session" });
  for (const call of STORE_CALLS) if (typeof store[call] !== "function") throw new Error(`handle: options.store has no ${call}() (see adapter-contract.js)`);
  const ms = (options.now ?? Date.now)();
  return {
    kit, db, secret, store,
    roads: { ...ROADS_ON, ...(options.roads || {}) },
    publicDevice: options.publicDevice === true,
    lengths: options.lengths ?? SESSION_LENGTHS,
    within: options.within ?? FRESH_WITHIN,
    signedOutPage: signedOutPageOf(options),
    completionScriptSrc: completionScriptSrcOf(options),
    // #63: every sign-in restart the kit sends goes to the app's own
    // sign-in address when it has one, and the one-restart mark is
    // scoped to the callback the app's registration names.
    signInStart: signInPageOf(options) ?? APP_ROUTES.signIn,
    retryPath: callbackPathOf(options) ?? "/auth/memberspark",
    ms, now: Math.floor(ms / 1000),
  };
}

// #41, #58: what keeps kit rows (a first visit, local-account links, held
// acts, the events road's deletions) needs the D1; asked for with none,
// it is a loud error, never a silent no-op.
function needDb(o, what) {
  if (!o.db) throw new Error(`handle: options.db (or env.DB) is required for ${what}; an app with options.store alone has no first visit, findLocal, fresh sign-in or events road`);
}

function roadOf(pathname) {
  if (pathname === APP_ROUTES.signOut) return "signOut";
  if (pathname === APP_ROUTES.fedcm) return "fedcm";
  if (pathname === APP_ROUTES.completionScript) return "completionScript";
  if (pathname === APP_ROUTES.arrivalScript) return "arrivalScript";
  if (pathname === APP_ROUTES.arrive) return "arrive";
  return routeName(pathname);
}

const clear = (name, path = "/") => `${name}=; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function withCookies(response, lines) {
  const headers = new Headers(response.headers);
  for (const line of lines) headers.append("set-cookie", line);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// #40, #54: lines that carry the person on (the session cookie, an
// arrival) go out FIRST, ahead of the Set-Cookie lines the answer already
// carries (the kit's flow-cookie clears): a client that keeps only the
// first Set-Cookie (the Android WebView) still keeps the session.
function cookiesFirst(response, lines) {
  const theirs = response.headers.getSetCookie();
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const line of [...lines, ...theirs]) headers.append("set-cookie", line);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function seeOther(location, lines = []) {
  return withCookies(new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } }), lines);
}

function json(body, lines = []) {
  return withCookies(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } }), lines);
}

// app-kit #35: every refusal handle() gives, on any road, is told to
// hooks.refused({ road, code, reason }, request) first, so an operator can
// see why a person was turned away. A log that fails changes no answer.
async function told(hooks, refusal, request) {
  if (!hooks.refused) return;
  try { await hooks.refused(refusal, request); } catch { /* the answer stands */ }
}

async function refuse(hooks, code, lines, { road, reason, request }) {
  await told(hooks, { road, code, reason }, request);
  // #52: the app's own screen, where it gives one; the kit's page if not.
  // The kit's cookie lines (the flow clears) go out on either.
  const own = hooks.pages?.refusal ? await hooks.pages.refusal(code, request, { road, code, reason }) : null;
  if (own instanceof Response) {
    const answer = withCookies(own, lines);
    if (!answer.headers.has("x-refusal-code")) answer.headers.set("x-refusal-code", code);
    return answer;
  }
  return withCookies(refusalPages(hooks.pages?.refusals)(code), lines);
}

// A page that tells an opener or a parent frame its word (#30): no
// inline script, so it works under script-src 'self'. The word rides in
// data- attributes and the script is served at APP_ROUTES.completionScript.
function wordPage(o, type, returnTo, to, lines = []) {
  return withCookies(completionPage({ type, returnTo, to, title: WORDS.signInOrJoin, scriptSrc: o.completionScriptSrc }), lines);
}

// The kit's pop-up and silent answers, rebuilt as that page with the
// kit's cookies kept (the cleared flow, the completion marker). A
// full-page answer is a redirect and goes back untouched.
function answerPage(o, done) {
  const lines = done.redirect.headers.getSetCookie();
  if (done.mode === "silent") {
    const type = done.identity ? POPUP_COMPLETE_TYPE : done.noAnswer ? SILENT_UNKNOWN_TYPE : done.failed ? POPUP_FAILED_TYPE : SILENT_REQUIRED_TYPE;
    return wordPage(o, type, done.returnTo, "parent", lines);
  }
  if (done.mode === "popup") {
    const type = done.identity ? POPUP_COMPLETE_TYPE : done.cancelled ? POPUP_CANCELLED_TYPE : POPUP_FAILED_TYPE;
    return wordPage(o, type, done.returnTo, "opener", lines);
  }
  return done.redirect;
}

// The silent check's no-answer (#887): the frame tells its parent the
// failed word, which the page-side checker hears as no answer.
function silentFailed(o, lines = []) {
  return wordPage(o, POPUP_FAILED_TYPE, "/", "parent", lines);
}

// ---- sealed cookie values (HMAC-SHA256 with the app's secret) ----
function b64url(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(text) {
  return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
// Exported (app-kit #38): an app seals and reads its own notes the same
// way, and never copies the HMAC over purpose:body.
export async function seal(secret, purpose, value) {
  const body = b64url(new TextEncoder().encode(value));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(purpose + ":" + body));
  return `${body}.${b64url(sig)}`;
}
export async function unseal(secret, purpose, sealed) {
  if (!sealed) return null;
  const dot = sealed.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = sealed.slice(0, dot);
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sealed.slice(dot + 1)), new TextEncoder().encode(purpose + ":" + body));
    return ok ? new TextDecoder().decode(fromB64url(body)) : null;
  } catch {
    return null;
  }
}

// The nonce of the FedCM note this browser holds, while it stands; null
// for a missing, forged or spent-out note. Reading it does not spend it.
async function noteNonce(request, o) {
  let note = null;
  try { note = JSON.parse(await unseal(o.secret, "fedcm", readCookie(request, FEDCM_COOKIE))); } catch { note = null; }
  return note?.nonce && note.exp > o.now ? note.nonce : null;
}

// app-kit #38: an app's own road reads the kit's FedCM note through this.
export async function fedcmNonce(request, options, env) {
  return noteNonce(request, settings(options, env));
}

// ---- sessions ----
export async function currentSession(request, options, env) {
  const o = settings(options, env);
  const id = await o.store.readCookie(request);
  if (!id) return null;
  const record = await o.store.get(id);
  if (!isLive(record, o.now)) return null;
  await o.store.touch(id, o.now);
  return record;
}

// The app's own columns from hooks.started, kept on the record. A kit
// field may keep its value, and expires_at may move earlier (a session
// may be shortened, never lengthened); nothing else of the kit's changes.
function withColumns(record, columns) {
  for (const [key, value] of Object.entries(columns || {})) {
    if (!(key in record) || value === record[key]) continue;
    if (key === "expires_at" && Number.isInteger(value) && value < record.expires_at) continue;
    throw new Error(key === "expires_at" ? "hooks.started may shorten a session, never lengthen it" : `hooks.started may not change the session's ${key}`);
  }
  return { ...record, ...columns };
}

// The session cookie comes from the store, and the app's own cookies
// from hooks.started go out after it.
// signIn (#44) is { idToken, returnTo, request }: the sign-in just verified,
// handed to hooks.started and never kept. idToken is null where none is in
// hand (finishFirstVisit, FedCM).
async function startSession(request, o, identity, account_id, method, hooks = {}, grant = null, signIn = { idToken: null, returnTo: null, request }) {
  const was = await o.store.readCookie(request);
  // app-kit #269: a silent renewal of the same account does not end
  // the old session here. The new cookie reaches the browser only
  // with the answer this start is preparing, and a request the page
  // sends in between still holds the old cookie; ending the old
  // session now would tell it nobody is signed in. Instead the old
  // session is shortened to a short grace once its replacement
  // stands (below). The grace is narrow: the start must be a silent
  // one, the old session must be this same account's and this same
  // person's, and the store must carry shorten() -- a store without
  // it ends the old session at once, as every start did before #269.
  // Nothing else widens: sign-out ends its own session itself and
  // never comes through here, a fresh sign-in and a change of
  // account fail the tests above, and a revocation deletes the
  // graced row as it deletes any other.
  const old = was ? await o.store.get(was) : null;
  const graced = !!old && method === "silent"
    && old.account_id === account_id && old.sub === identity.sub
    && typeof o.store.shorten === "function";
  if (was && !graced) await o.store.end(was);
  let record = newSession({
    id: crypto.randomUUID(), account_id, sub: identity.sub, sid: identity.sid ?? null, method,
    shared: isShared({ token: identity.shared_device, product: o.publicDevice }),
    now: o.now, lengths: o.lengths, ops: identity.ops ?? null,
  });
  // Fresh only as far as the centre's proof is: an ordinary sign-in on a
  // standing centre session of an hour ago is not a fresh proof.
  record.fresh_at = proofIsFresh(identity.auth_time, o.now, o.within) ? identity.auth_time : null;
  let own = [];
  if (hooks.started) {
    const { columns, setCookie, refuse: code, reason } = (await hooks.started({ ...record }, identity, grant, signIn)) || {};
    // #45: the app may refuse the arrival (a suspended account): no
    // session starts, and the road answers the kit's refusal.
    if (code !== undefined) {
      if (!REFUSAL_CODES.includes(code)) throw new Error(`hooks.started refused with ${JSON.stringify(code)}, not a refusal code (${REFUSAL_CODES.join(", ")})`);
      // No session starts: the old one ends at once, grace or no grace.
      if (graced) await o.store.end(was);
      return { refused: { code, reason: reason ? String(reason) : `hooks.started refused the account: ${code}` } };
    }
    record = withColumns(record, columns);
    own = setCookie || [];
  }
  await o.store.create(record);
  if (graced) await o.store.shorten(was, o.now + RENEWAL_GRACE);
  return { record, cookies: [...(await o.store.cookieLines(record, o.now)), ...own] };
}

// app-kit #36: a person is named by sub; no sub names no one.
const hasSub = (identity) => typeof identity?.sub === "string" && identity.sub !== "";

async function accountFor(identity, hooks, o) {
  if (!hasSub(identity)) return null;
  const link = o.db && await o.db.prepare("SELECT local_id FROM account_links WHERE sub = ?").bind(identity.sub).first();
  if (link) return link.local_id;
  return hooks.account ? (await hooks.account(identity)) ?? null : null;
}

// The link before firstVisit (spec 01, "Moving to MemberSpark later").
// Only a verified centre email looks for a local account, and only one
// match links. { linked: local_id } | { none: true } | { refused: why }.
export async function linkLocalAccount(db, identity, { findLocal, now }) {
  if (identity.email_verified !== true) return { refused: "unverified" };
  const found = [...new Set(await findLocal(identity.email))];
  if (found.length === 0) return { none: true };
  if (found.length > 1) return { refused: "several" };
  const r = await db.prepare("INSERT INTO account_links (local_id, sub, linked_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(found[0], identity.sub, now).run();
  if (r.meta.changes !== 1) return { refused: "taken" };
  return { linked: found[0] };
}

// ---- fresh sign-in ----
// null: the act may run. Otherwise a 303 the app returns: the act is
// held and the person is sent to sign in again with max_age=0.
export async function requireFresh(request, act, options, env) {
  const o = settings(options, env);
  needDb(o, "requireFresh");
  const session = await currentSession(request, options, env);
  const back = new URL(request.url);
  const returnTo = encodeURIComponent(safeReturnPath(back.pathname + back.search));
  if (!session) return seeOther(`${o.signInStart}?returnTo=${returnTo}`);
  const ask = await requireFreshSignIn(session, act, { within: o.within, db: o.db, secret: o.secret, now: o.now });
  if (!ask) return null;
  return seeOther(`${o.signInStart}?fresh=1&returnTo=${returnTo}`, [ask.cookie]);
}

// ---- first visit ----
// The grant waits beside the identity (#31), so hooks.started has it when
// the joining screen finishes. The row keeps only what starts the session
// (#71): never the email. The joining screen sees the whole identity once,
// as the arrival it is handed.
const ARRIVAL_KEPT = ["sub", "sid", "shared_device", "ops", "auth_time", "name"];

// Deletes every arrival that ran out or was claimed; answers how many.
export async function sweepPendingArrivals(db, now = Math.floor(Date.now() / 1000)) {
  const r = await db.prepare("DELETE FROM pending_arrivals WHERE expires_at <= ? OR claimed_at IS NOT NULL").bind(now).run();
  return r.meta?.changes ?? 0;
}

// Deletes one centre person's waiting arrivals (account.deleted); answers how many.
export async function erasePendingArrivals(db, sub) {
  const r = await db.prepare("DELETE FROM pending_arrivals WHERE json_extract(identity, '$.sub') = ?").bind(sub).run();
  return r.meta?.changes ?? 0;
}

async function holdArrival(o, identity, returnTo, method, grant) {
  const id = crypto.randomUUID();
  const shown = { ...identity };
  delete shown.hasOps;
  const kept = Object.fromEntries(ARRIVAL_KEPT.filter((k) => identity[k] !== undefined).map((k) => [k, identity[k]]));
  await sweepPendingArrivals(o.db, o.now);
  await o.db.prepare("INSERT INTO pending_arrivals (id, identity, return_to, method, created_at, expires_at, claimed_at, grant_json) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)")
    .bind(id, JSON.stringify(kept), returnTo, method, o.now, o.now + ARRIVAL_SECONDS, grant ? JSON.stringify(grant) : null).run();
  const cookie = `${ARRIVAL_COOKIE}=${await seal(o.secret, "arrival", id)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ARRIVAL_SECONDS}`;
  return { arrival: { id, identity: shown, returnTo, expires_at: o.now + ARRIVAL_SECONDS }, cookie };
}

// The product's joining screen made account_id for the pending arrival:
// the session starts and the person goes on. At most once.
export async function finishFirstVisit(request, account_id, hooks, options, env) {
  const o = settings(options, env);
  needDb(o, "finishFirstVisit");
  const id = await unseal(o.secret, "arrival", readCookie(request, ARRIVAL_COOKIE));
  const row = id && await o.db.prepare(
    "DELETE FROM pending_arrivals WHERE id = ? AND claimed_at IS NULL AND expires_at > ? RETURNING identity, return_to, method, grant_json",
  ).bind(id, o.now).first();
  if (!row) return refuse(hooks, "expired", [clear(ARRIVAL_COOKIE)], { road: "firstVisit", reason: "no pending arrival stands, or it was spent or ran out", request });
  const grant = row.grant_json ? JSON.parse(row.grant_json) : null;
  const signIn = { idToken: null, returnTo: safeReturnPath(row.return_to), request };
  const { cookies, refused } = await startSession(request, o, JSON.parse(row.identity), account_id, row.method, hooks, grant, signIn);
  if (refused) return refuse(hooks, refused.code, [clear(ARRIVAL_COOKIE)], { road: "firstVisit", reason: refused.reason, request });
  // #46: an arrival that came by pop-up finishes there, with the
  // completion word to its opener, as a pop-up callback does.
  if (row.method === "popup") return wordPage(o, POPUP_COMPLETE_TYPE, safeReturnPath(row.return_to), "opener", [...cookies, clear(ARRIVAL_COOKIE)]);
  // #235: the finish lands a session on a page, as a journey does:
  // the landed cookie goes out with it.
  return seeOther(safeReturnPath(row.return_to), [...cookies, clear(ARRIVAL_COOKIE), LANDED_LINE]);
}

// ---- the roads ----
// Callback recovery (#690): a callback that cannot finish is not the
// person's fault. Signed in here already: on to the start. Otherwise one
// automatic restart; a second failure in a row is the failed page. Both
// carry on to the page the journey began on, when its flow named one (#34).
async function recover(request, hooks, o, options, env, returnTo, why) {
  const to = returnTo ? safeReturnPath(returnTo) : "/";
  // #39: each failed callback is told to hooks.refused, the restarted one
  // and the one passed on too, so an app's log hears every failure once.
  if (await currentSession(request, options, env)) {
    await told(hooks, { road: "callback", code: "signed_in_already", reason: "the callback failed for a person already signed in, who goes on: " + why }, request);
    return seeOther(to);
  }
  if (readCookie(request, RETRY_COOKIE)) return refuse(hooks, "failed", [clear(RETRY_COOKIE, o.retryPath)], { road: "callback", reason: "the callback failed again after its one restart: " + why, request });
  await told(hooks, { road: "callback", code: "restarted", reason: "the callback failed, and sign-in restarts once: " + why }, request);
  const restart = o.signInStart + "?again=1" + (to === "/" ? "" : "&returnTo=" + encodeURIComponent(to));
  return seeOther(restart, [`${RETRY_COOKIE}=1; Path=${o.retryPath}; HttpOnly; Secure; SameSite=Lax; Max-Age=${RETRY_SECONDS}`]);
}

async function callbackRoad(request, hooks, o, options, env) {
  let done;
  try {
    done = await o.kit.callback(request);
  } catch (err) {
    // #74: whatever the answer, the refused flow's cookie is expired.
    return withCookies(await callbackRefused(request, err, hooks, o, options, env), spentFlowCookies(request));
  }
  return callbackDone(request, done, hooks, o, options, env);
}

async function callbackRefused(request, err, hooks, o, options, env) {
  // A silent frame's parent listens for a word, so a silent answer is
  // the failed word first, even from an unknown issuer (#37).
  // #62: a silent completion that threw is a failure, told as one; the
  // silent check's own verdicts (signed out, no answer) stay untold.
  if (err?.mode === "silent") {
    await told(hooks, { road: "callback", code: "failed", reason: "the silent check's completion failed: " + String(err?.message || err) }, request);
    return silentFailed(o);
  }
  // #147: the arrival bounce was no one's click, so whatever went wrong
  // it goes back to the page as it stood, told.
  if (err?.bounced) {
    await told(hooks, { road: "callback", code: "failed", reason: "the arrival bounce's completion failed: " + String(err?.message || err) }, request);
    return seeOther(safeReturnPath(err.returnTo));
  }
  // #97: a hidden frame whose flow cookie the browser withheld (the
  // centre's prompt=none answer reaches the callback by a cross-site
  // hop) learned nothing; its parent hears the failed word at once,
  // never a sign-in restart inside the frame.
  if (request.headers.get("sec-fetch-dest") === "iframe") return silentFailed(o);
  if (err?.unknownIssuer) {
    // #42, #53: told, as not_a_return (the page has no refusal code).
    await told(hooks, { road: "callback", code: "not_a_return", reason: "the answer names no MemberSpark issuer this kit trusts: " + String(err?.message || err) }, request);
    return htmlResponse(signInNotReturnPage({ productName: hooks.pages?.productName ?? "Home", homeUrl: "/" }), 400);
  }
  if (o.roads.recover) return recover(request, hooks, o, options, env, err?.returnTo, String(err?.message || err));
  if (err?.noFlow) {
    // #72: the restart keeps the request's own safe return path.
    const q = new URL(request.url).searchParams;
    const to = safeReturnPath(err.returnTo ?? q.get("returnTo") ?? q.get("next"));
    await told(hooks, { road: "callback", code: "no_flow", reason: "no sign-in flow stands for this answer, and sign-in restarts: " + String(err?.message || err) }, request);
    return seeOther(o.signInStart + "?again=1" + (to === "/" ? "" : "&returnTo=" + encodeURIComponent(to)));
  }
  return refuse(hooks, "failed", [], { road: "callback", reason: String(err?.message || err), request });
}

async function callbackDone(request, done, hooks, o, options, env) {
  // The word outcomes (a decline, a popup failure, the silent verdicts)
  // carry no identity: the kit's own word, as a page with no inline script.
  if (!done.identity) {
    // #51: a cancel and a failed pop-up word are told; the silent check's
    // verdicts and the kit's own prompt=none restart are not refusals.
    if (done.cancelled) await told(hooks, { road: "callback", code: "cancelled", reason: "the person cancelled at MemberSpark" }, request);
    else if (done.failed && done.bounced) await told(hooks, { road: "callback", code: "failed", reason: "MemberSpark answered the arrival bounce with an error: " + (new URL(request.url).searchParams.get("error") ?? "unknown") }, request);
    else if (done.failed && !done.silent) await told(hooks, { road: "callback", code: "failed", reason: "MemberSpark answered the pop-up with an error: " + (new URL(request.url).searchParams.get("error") ?? "unknown") }, request);
    if (done.bounced && done.noSession) return withCookies(answerPage(o, done), [NO_SESSION_LINE]);
    return answerPage(o, done);
  }
  const flowLines = done.redirect.headers.getSetCookie();
  // #147: a refusal of the arrival bounce, which no one clicked for, is
  // told and goes back to the page as it stood, never a refusal screen.
  const no = done.bounced
    ? async (code, lines, { road, reason }) => { await told(hooks, { road, code, reason }, request); return seeOther(safeReturnPath(done.returnTo), lines); }
    : (code, lines, info) => refuse(hooks, code, lines, info);
  const extra = o.roads.recover && readCookie(request, RETRY_COOKIE) ? [clear(RETRY_COOKIE, o.retryPath)] : [];
  const identity = done.identity;
  if (!hasSub(identity)) return no("failed", flowLines, { road: "callback", reason: "the identity is incomplete: it carries no sub", request });
  if (done.fresh && !proofIsFresh(identity.auth_time, o.now, o.within)) return no("needs_fresh_sign_in", flowLines, { road: "callback", reason: "a fresh sign-in was asked for, and the proof is older than the window", request });
  const method = done.mode === "popup" ? "popup" : done.mode === "silent" ? "silent" : "page";
  // #44: the verified sign-in, for an acting write in the hooks; never kept.
  const signIn = { idToken: done.idToken ?? null, returnTo: safeReturnPath(done.returnTo), request };
  let account_id = await accountFor(identity, hooks, o);
  // A background check signs in a person already known, and nothing more.
  if (!account_id && method === "silent") return silentFailed(o, flowLines);
  if (!account_id && hooks.findLocal) {
    const linked = await linkLocalAccount(o.db, identity, { findLocal: hooks.findLocal, now: o.now });
    if (linked.refused) return no("not_allowed", flowLines, { road: "callback", reason: "linking a local account was refused: " + linked.refused, request });
    if (linked.linked) account_id = linked.linked;
  }
  if (!account_id) {
    if (!hooks.firstVisit) return no("not_allowed", flowLines, { road: "callback", reason: "a person this product does not know, and it has no firstVisit hook", request });
    const { arrival, cookie } = await holdArrival(o, identity, safeReturnPath(done.returnTo), method, done.grant ?? null);
    return cookiesFirst(await hooks.firstVisit(arrival, request, signIn), [cookie, ...flowLines, ...extra]);
  }
  const { record, cookies, refused } = await startSession(request, o, identity, account_id, method, hooks, done.grant ?? null, signIn);
  if (refused) {
    if (method === "silent") {
      await told(hooks, { road: "callback", ...refused }, request);
      return silentFailed(o, [...flowLines, ...extra]);
    }
    return no(refused.code, [...flowLines, ...extra], { road: "callback", ...refused, request });
  }
  if (done.fresh) {
    const act = o.db && await claimHeldAct(o.db, request, { account_id, now: o.now, secret: o.secret });
    const lines = [...cookies, clear(HELD_ACT_COOKIE), ...(method === "page" ? [LANDED_LINE] : []), ...extra];
    if (act && hooks.resume) return cookiesFirst(await hooks.resume(act, record, request, signIn), [...lines, ...flowLines]);
    return cookiesFirst(answerPage(o, done), lines);
  }
  // #235: a page journey lands here: the landed cookie goes out with
  // the session, so the page it lands on stands down its arrival.
  return cookiesFirst(answerPage(o, done), [...cookies, ...(method === "page" ? [LANDED_LINE] : []), ...extra]);
}

async function signOutRoad(request, o) {
  if (request.method !== "POST") return new Response("Sign out with the sign-out button.", { status: 405, headers: { allow: "POST" } });
  const origin = new URL(request.url).origin;
  const from = request.headers.get("origin");
  if (from && from !== origin) return new Response("Sign-out refused from another site.", { status: 403 });
  const id = await o.store.readCookie(request);
  const session = id ? await o.store.get(id) : null;
  if (id) await o.store.end(id);
  return seeOther(o.kit.signOutUrl(session?.sid ?? null, origin + o.signedOutPage), await o.store.cookieLines(null, o.now));
}

function eventsRoad(request, hooks, o) {
  const handlers = { ...(hooks.eventHandlers || {}) };
  const theirs = handlers["account.deleted"];
  // The kit has confirmed the deletion with the centre before this runs.
  handlers["account.deleted"] = (event) => applyDeletion(event, null, hooks, o, theirs);
  return o.kit.events(request, handlers);
}

// One centre deletion, applied once per person (#28): the event and the
// daily read both come here, and the second word of it does nothing.
// Answers whether it applied.
async function applyDeletion(event, deleted_at, hooks, o, theirs) {
  const done = await o.db.prepare("SELECT 1 AS done FROM app_kit_deletions WHERE sub = ?").bind(event.sub).first();
  if (done) return false;
  const account_id = await accountFor({ sub: event.sub }, hooks, o);
  if (account_id) {
    await o.store.endAllForAccount(account_id);
    if (hooks.erase) await hooks.erase(account_id);
  }
  // #78: the person's sessions end by sub too, so an account hook that
  // names no one from the sub alone still leaves none standing.
  await o.store.endBySub(event.sub);
  await o.db.prepare("DELETE FROM account_links WHERE sub = ?").bind(event.sub).run();
  await erasePendingArrivals(o.db, event.sub);
  if (theirs) await theirs(event);
  // Recorded last, so a deletion that failed part-way is tried again.
  await o.db.prepare("INSERT OR IGNORE INTO app_kit_deletions (sub, deleted_at, applied_at) VALUES (?, ?, ?)")
    .bind(event.sub, deleted_at ?? null, o.now).run();
  return true;
}

// #28: the daily catch-up for a missed account.deleted (MemberSpark's
// adoption guide, step 9). An app calls it from its scheduled handler with
// the hooks and options it hands handle(). It reads the centre's
// deleted-accounts list from the latest deletion it applied (or from
// since), and applies each person as the event would, once.
// Answers { read, applied }.
export async function catchUpDeletions(env, hooks = {}, options = {}, { since } = {}) {
  const o = settings(options, env);
  needDb(o, "catchUpDeletions");
  if (!o.kit.members || typeof o.kit.members.deletedAccounts !== "function") {
    throw new Error("catchUpDeletions: options.kit has no members.deletedAccounts (createMemberSparkKit carries it)");
  }
  const from = since ?? (await o.db.prepare("SELECT MAX(deleted_at) AS at FROM app_kit_deletions").first())?.at ?? undefined;
  const { accounts = [] } = await o.kit.members.deletedAccounts(from);
  const theirs = (hooks.eventHandlers || {})["account.deleted"];
  let applied = 0;
  for (const { sub, deleted_at } of accounts) {
    if (!hasSub({ sub })) continue;
    if (await applyDeletion({ kind: "account.deleted", sub }, deleted_at, hooks, o, theirs)) applied += 1;
  }
  return { read: accounts.length, applied };
}

// FedCM (#954, moved in from GrabASpot): the GET seals a fresh nonce into
// a note the browser carries back with the POST, so a token minted for
// another ask, or another product, is refused on its nonce alone. The
// POST signs in a person already known, and nothing more: the token
// carries no verified email, so nothing links and no joining begins.
async function fedcmRoad(request, hooks, o) {
  const path = "/auth/memberspark";
  if (request.method === "GET") {
    const nonce = crypto.randomUUID();
    const note = await seal(o.secret, "fedcm", JSON.stringify({ nonce, exp: o.now + FEDCM_SECONDS }));
    // #93: the ask names the centre's config and this product, so the page holds no setting
    return json({ nonce, configURL: o.kit.issuer + "/fedcm/config.json", clientId: o.kit.clientId }, [`${FEDCM_COOKIE}=${note}; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=${FEDCM_SECONDS}`]);
  }
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "GET, POST" } });
  const from = request.headers.get("origin");
  if (from && from !== new URL(request.url).origin) return new Response("Refused from another site.", { status: 403 });
  const no = async (lines, code, reason) => {
    await told(hooks, { road: "fedcm", code, reason }, request);
    return json({ signedIn: false }, lines);
  };
  const nonce = await noteNonce(request, o);
  if (!nonce) return no([], "expired", "no FedCM note stands: never asked for, already spent, or past its ten minutes");
  const spent = [clear(FEDCM_COOKIE, path)];
  let body;
  try { body = await request.json(); } catch { return no(spent, "failed", "the FedCM answer is not JSON"); }
  if (!judges.has(o.kit)) judges.set(o.kit, fedcmJudge({ issuer: o.kit.issuer, audience: o.kit.clientId, fetchImpl: o.kit.fetch }));
  let claims;
  try {
    claims = await judges.get(o.kit)(body?.token, { nonce, now: o.ms });
  } catch (err) {
    return no(spent, "failed", "the FedCM token was refused: " + String(err?.message || err));
  }
  const identity = {
    sub: claims.sub, sid: claims.sid, name: claims.name, email: claims.email, iss: claims.iss,
    initials: claims.initials, initials_combo: claims.initials_combo, auth_time: claims.auth_time,
    ms_method: claims.ms_method, shared_device: claims.shared_device === true, email_verified: false,
  };
  const account_id = await accountFor(identity, hooks, o);
  if (!account_id) return no(spent, "not_allowed", "a person this product does not know; FedCM signs in only people already known");
  const { cookies, refused } = await startSession(request, o, identity, account_id, "silent", hooks, null);
  if (refused) return no(spent, refused.code, refused.reason);
  return json({ signedIn: true }, [...cookies, ...spent]);
}

// app-kit #99 (#98): the product's own sign-in address, when it names
// one, is the kit's sign-in road itself, so no product shows a button
// page between a person and MemberSpark. It must be a path of the
// product's own, and not one of the kit's addresses.
// #73: where the centre sends a person after sign-out. A path of the
// product's own; the kit's own signed-out address is the default.
function signedOutPageOf(options) {
  const page = options.signedOutPage;
  if (page === undefined) return APP_ROUTES.signedOut;
  if (typeof page !== "string" || safeReturnPath(page) !== page || page === "/" || (roadOf(page) && roadOf(page) !== "signedOut")) {
    throw new Error("handle: options.signedOutPage must be a path of the product's own, such as \"/signed-out\", and not a kit road");
  }
  return page;
}

// #80: the address every word page names for the completion script. A
// path of the product's own, served by handle() as the completionScript
// road, so an app whose routing reaches handle() only under its own
// prefixes keeps the script there; the kit's own address is the default
// and keeps serving it.
function completionScriptSrcOf(options) {
  const src = options.completionScriptSrc;
  if (src === undefined) return APP_ROUTES.completionScript;
  if (typeof src !== "string" || safeReturnPath(src) !== src || src === "/" || (roadOf(src) && roadOf(src) !== "completionScript")) {
    throw new Error("handle: options.completionScriptSrc must be a path of the product's own, such as \"/shop/complete.js\", and not another kit road");
  }
  return src;
}

function signInPageOf(options) {
  const page = options.signInPage;
  if (page === undefined) return null;
  if (typeof page !== "string" || !page.startsWith("/") || page.startsWith("//") || page.includes("\\") || roadOf(page)) {
    throw new Error("handle: options.signInPage must be a path of the product's own, such as \"/sign-in\", and not a kit address");
  }
  return page;
}

// #63: the callback address the app's MemberSpark client registered
// before the kit, such as "/shop/owner-callback"; the kit's own
// callback address answers as well.
function callbackPathOf(options) {
  const path = options.callbackPath;
  if (path === undefined) return null;
  if (typeof path !== "string" || safeReturnPath(path) !== path || path === "/" || roadOf(path)) {
    throw new Error("handle: options.callbackPath must be a path of the product's own, such as \"/shop/owner-callback\", and not another kit road");
  }
  return path;
}

export async function handle(request, env, ctx, hooks = {}, options = {}) {
  const pathname = new URL(request.url).pathname;
  const road = roadOf(pathname) ?? (pathname === signInPageOf(options) ? "signIn" : pathname === callbackPathOf(options) ? "callback" : pathname === options.completionScriptSrc ? "completionScript" : null);
  if (!road || road === "signedOut") return null; // signedOut: the product's own page
  const o = settings(options, env);
  if (!o.roads[road]) return null;
  if (!o.db) {
    if (hooks.firstVisit) needDb(o, "hooks.firstVisit");
    if (hooks.findLocal) needDb(o, "hooks.findLocal");
    if (o.roads.events) needDb(o, "the events road (turn it off with roads: { events: false })");
  }
  const url = new URL(request.url);
  switch (road) {
    case "signIn": {
      const fresh = url.searchParams.get("fresh") === "1";
      // app-kit #99: a restart the kit itself sends (again=1, after a
      // callback that lost its flow) goes to MemberSpark's own screen,
      // never prompt=none: a browser that does not carry the flow cookie
      // back would otherwise ride prompt=none round and round with no
      // person in it.
      const interactive = url.searchParams.get("again") === "1";
      return o.kit.signIn(request, { returnTo: url.searchParams.get("returnTo") || "/", ...(fresh ? { maxAge: 0 } : {}), ...(interactive ? { interactive } : {}) });
    }
    case "popup": return o.kit.startPopupSignIn(request);
    case "silent": return o.kit.startSilentCheck(request);
    case "arrive": return o.kit.startArrival(request);
    case "initiateLogin": return o.kit.initiateLogin(request);
    case "callback": return callbackRoad(request, hooks, o, options, env);
    case "signOut": return signOutRoad(request, o);
    case "backchannelLogout": return o.kit.backchannelLogout(request, async ({ sub, sid }) => { await (sid == null ? o.store.endBySub(sub) : o.store.endBySid(sid)); });
    case "events": return eventsRoad(request, hooks, o);
    case "fedcm": return fedcmRoad(request, hooks, o);
    case "completionScript": return completionScriptResponse();
    case "arrivalScript": return arrivalScriptResponse();
    default: return null;
  }
}
