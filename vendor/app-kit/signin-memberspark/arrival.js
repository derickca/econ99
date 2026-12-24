// app-kit #91, #93: the page-side arrival check, shipped with handle() and
// served by it from the app's own origin at APP_ROUTES.arrivalScript, so a
// page never runs an old hand-copied checker beside a newer server. The
// question is the Site and Email Standards' (Part 11, Part A; MemberSpark
// #887): is the person who opened this page signed in with MemberSpark?
//
// Two roads, in order, and a bounce between them (#147):
//   1. FedCM (MemberSpark #910), where the browser has it and the app's
//      FedCM road stands on: the browser reads the centre's accounts
//      address itself, and with silent mediation a returning person is
//      signed in with no sheet shown. The token goes to the app's own
//      FedCM road, which signs in only a person already known.
//   2. The hidden frame (#887): the app's silent start, the centre's
//      prompt=none gate, the app's callback and its word page. Asked
//      wherever FedCM is absent, off, refused, or its token signed no one
//      in. FedCM's no is never a sign-out; only the frame's required word
//      is.
//   Before them (#160), once per browser session, only before first
//   paint and within a second of the page starting, the page goes
//   top-level to the app's arrive road (prompt=none) and back, where the
//   centre's Lax session rides. Never later, and never once the centre has
//   said 'no session' in this tab; the frame is asked on every later arrival.
//   On a fresh arrival the FedCM ask starts with the bounce decision,
//   bounded by the bounce's own window (#229): a FedCM sign-in inside
//   the window stands the bounce down, so the person road 1 exists for
//   pays no trip; the bounce fires when the ask settles without a
//   sign-in or the window closes, whichever comes first.
//   The head script (arrivalHeadScript, #167) holds its own going the
//   same way (#231): it starts the FedCM ask with its decision, leaves
//   the ask on the window, and goes only at the window's close if no
//   sign-in landed; the check reads the ask (the headFedcm power) and
//   asks nothing again for that arrival.
//   Two edges of that composition (#235). A sign-in whose token the
//   browser has already given, but whose POST - the app's own round
//   trip - runs past the window's close, still stands the going down:
//   once a token stands, the going waits for the ask's own answer.
//   #260 overruled #235's other half: an answer of no sign-in after a
//   token fires the bounce rather than releasing the arrival to the
//   frame road - the frame asks in a cross-site frame, where the
//   centre's Lax cookie is not carried, so its word is no verdict
//   where a bounce is due (#247's doctrine; FundingSpark #559). The
//   frame release remains only where the person's own navigation
//   stands the bounce down (#233), and there the frame's signed-out
//   word is heard as no answer and keeps no 'no session'. An ask
//   still waiting on the
//   browser at the close keeps #229's behaviour - the bounce is not
//   delayed. And a sign-in journey's landing is not a fresh arrival:
//   the callback road leaves a short-lived script-readable cookie
//   (app_ms_landed, handle.js) where it starts a session and lands a
//   page journey, and the head script and the check both stand down
//   where it stands - the arrival already stands answered there, and
//   the only ask is the one the app's own deliberate road makes.
//   The bounce's own return load is the same arrival completing, not a later
//   one (#225): its check excuses the frame - the bounce already answered
//   the frame's question - but FedCM still asks (#227), and its settling
//   without a sign-in settles the arrival signed out for that load. It
//   keeps no 'no session' (#247): the mark follows the centre's word,
//   FedCM's settle is the unproven shape - the ask may never have carried
//   the cookie, as the withheld word is on the frame road (#897) - and
//   only the frame's required word, a true negative, ever keeps it.
// proof/arrival.walk.mjs walks both in Chromium against the real centre.
//
// Everything stands inside arrivalKit(), so ARRIVAL_SCRIPT is that one
// function's own source: it imports nothing, and a Worker can serve it
// without reading a file. The source ships as a string literal in
// arrival-script.js (#122), written by scripts/arrival-script.mjs: a
// bundler rewrites function bodies (wrangler's esbuild keepNames adds
// __name calls it defines elsewhere), never a string's contents.
// A page imports checkArrival from the served address and calls
// checkArrival({ returnTo, onSignedIn(back), onSignedOut, onNoAnswer });
// onSignedIn means this app's session already stands, so the page reloads
// into its signed-in paint.

import { ARRIVAL_SOURCE } from "./arrival-script.js";

export function arrivalKit() {
  // The kit's word shapes (memberspark.js exports the same; a test pins them).
  const POPUP_COMPLETE_TYPE = "memberspark:sign-in-complete";
  const POPUP_FAILED_TYPE = "memberspark:sign-in-failed";
  const SILENT_REQUIRED_TYPE = "memberspark:sign-in-required";
  const SILENT_UNKNOWN_TYPE = "memberspark:sign-in-unknown";
  const SILENT_START_PATH = "/auth/memberspark/silent";
  const FEDCM_PATH = "/auth/memberspark/fedcm";
  const ARRIVE_PATH = "/auth/memberspark/arrive";
  const BOUNCED_KEY = "memberspark:arrival-bounced";
  const NO_SESSION_KEY = "memberspark:arrival-no-session"; // the centre's 'no session' answer, kept per browser for NO_SESSION_MS (#160, #250)
  const NO_SESSION_MS = 24 * 60 * 60 * 1000; // #250: how long the answer stands in localStorage
  const BOUNCE_ANSWERED_KEY = "memberspark:arrival-bounce-answered"; // the bounce whose own return load has been answered (#247)
  const BOUNCE_WINDOW_MS = 1000; // the bounce may only start this soon after the page began loading, and before first paint (#160)
  const RETURN_GAP_MS = 30000; // #169: the return watch asks no more often than this
  const BOUNCE_REST_MS = 60000; // the loop guard: a bounce's own return comes in seconds

  function safeReturnPath(value) {
    if (typeof value !== "string" || value.length === 0) return "/";
    if (value[0] !== "/" || value[1] === "/" || value[1] === "\\") return "/";
    if (/[\\<>\s\u0000-\u001f\u007f]/.test(value)) return "/";
    return value;
  }

  // The frame road (#887), sibling to the pop-up opener and built from
  // the same powers: it frames the product's silent start address in a
  // hidden frame, and hears the answer in the pop-up road's message shape
  // - the completion word for signed-in, the sign-in-required word for
  // signed-out. A failed word, the unknown word (#897: the centre's
  // negative arrived marked as one the browser may never have carried),
  // and a bound that passes with no word heard (the centre unreachable,
  // the frame refused), all answer onNoAnswer: the check learned nothing,
  // and the page stands exactly as it was - never a sign-out, which only
  // the required word may say. One live check per page, as with the
  // pop-up attempts (#212): a new check retires the last.
  const SILENT_TICK_MS = 500; // the checker's bound poll, the pop-up watch's own interval
  const SILENT_BOUND_MS = 10000; // a check that has heard nothing in ten seconds is no answer
  // A refused silent FedCM ask is answered only after the browser's own
  // delay (Chromium's, measured 2-22 s in proof/arrival.walk.mjs), and an
  // ask may never settle at all; past this bound the ask is withdrawn and
  // the frame asked, so FedCM can never stand in the frame road's way.
  const FEDCM_BOUND_MS = 8000;
  function silentChecker({ silentStartPath, origin }) {
    let liveSettle = null;
    function forBrowser(powers) {
      const framePower = powers && powers.frame;
      const hearMessage = powers && powers.addMessageListener;
      const unhearMessage = powers && powers.removeMessageListener;
      if (typeof framePower !== "function" || typeof hearMessage !== "function") {
        throw new Error("silentForBrowser needs the page's frame and addMessageListener");
      }
      const everyTimer = powers && powers.every;
      const stopEveryTimer = powers && powers.stopEvery;
      function startBound(tick) {
        try {
          if (typeof everyTimer === "function") {
            const handle = everyTimer(SILENT_TICK_MS, tick);
            if (typeof handle === "function") return handle;
            if (typeof stopEveryTimer === "function") return () => stopEveryTimer(handle);
            return () => {};
          }
          if (typeof globalThis.setInterval === "function") {
            const handle = globalThis.setInterval(tick, SILENT_TICK_MS);
            if (handle && typeof handle.unref === "function") handle.unref();
            return () => globalThis.clearInterval(handle);
          }
        } catch { /* no bound; the check stands until a word or a superseding call */ }
        return () => {};
      }
      function checkSignedIn({ returnTo = "/", onSignedIn, onSignedOut, onNoAnswer } = {}) {
        if (liveSettle) liveSettle();
        const own = new URL(silentStartPath, origin);
        const asked = safeReturnPath(returnTo);
        if (returnTo) own.searchParams.set("returnTo", asked);
        let finished = false;
        let removeFrame = () => {};
        let stopBound = () => {};
        let removeListener = () => {};
        function settle() {
          if (finished) return;
          finished = true;
          removeListener();
          stopBound();
          try { removeFrame(); } catch {}
          if (liveSettle === settle) liveSettle = null;
        }
        const listener = (event) => {
          if (finished || !event || event.origin !== origin) return;
          const data = event.data || {};
          if (data.type === POPUP_COMPLETE_TYPE) {
            const back = safeReturnPath(data.returnTo || asked);
            settle();
            if (typeof onSignedIn === "function") onSignedIn(back);
          } else if (data.type === SILENT_REQUIRED_TYPE) {
            settle();
            if (typeof onSignedOut === "function") onSignedOut();
          } else if (data.type === SILENT_UNKNOWN_TYPE) {
            settle();
            if (typeof onNoAnswer === "function") onNoAnswer();
          } else if (data.type === POPUP_FAILED_TYPE) {
            settle();
            if (typeof onNoAnswer === "function") onNoAnswer();
          }
        };
        const stopHearing = hearMessage(listener);
        if (typeof stopHearing === "function") removeListener = () => stopHearing();
        else if (typeof unhearMessage === "function") removeListener = () => unhearMessage(listener);
        liveSettle = settle;
        let elapsed = 0;
        stopBound = startBound(() => {
          elapsed += SILENT_TICK_MS;
          if (elapsed >= SILENT_BOUND_MS) {
            settle();
            if (typeof onNoAnswer === "function") onNoAnswer();
          }
        });
        try {
          const remover = framePower(own.toString());
          if (typeof remover === "function") removeFrame = remover;
        } catch {
          settle();
          if (typeof onNoAnswer === "function") onNoAnswer();
        }
        return { settle };
      }
      return { checkSignedIn };
    }
    function forBrowserFromWindow(win) {
      return forBrowser(framePowers(win));
    }
    return { forBrowser, forBrowserFromWindow };
  }

  // The FedCM road: true where the app's server made its session from the
  // browser's token; false where it learned nothing - FedCM absent, the
  // app's road off (it answers no ask), the browser refusing silent
  // mediation (no returning account, auto sign-in off, a quiet period), or
  // a token the server would not sign in with.
  // onToken (#235, optional) is told the moment the browser answers
  // with a token: from there the sign-in is completing on the app's own
  // round trip (the POST below), which is the stage the bounce's held
  // going waits for. Before it, the ask is still the browser's to
  // answer, and nothing about it may hold the going.
  async function fedcmSignIn(powers, withdraw = typeof AbortController === "function" ? new AbortController() : null, onToken = null) {
    if (typeof powers.getCredential !== "function") return false;
    const later = typeof powers.later === "function" ? powers.later : (ms) => new Promise((done) => setTimeout(done, ms));
    let bounded = false;
    const bound = later(FEDCM_BOUND_MS).then(() => {
      bounded = true;
      if (withdraw) withdraw.abort();
      return false;
    });
    return Promise.race([fedcmAsk(powers, withdraw, () => bounded, onToken), bound]);
  }
  async function fedcmAsk(powers, withdraw, bounded, onToken = null) {
    try {
      const asked = await powers.fetch(FEDCM_PATH, { credentials: "same-origin", cache: "no-store" });
      if (!asked.ok) return false;
      const { nonce, configURL, clientId } = await asked.json();
      if (bounded()) return false;
      if (!nonce || !configURL || !clientId) return false;
      const credential = await powers.getCredential({
        mediation: "silent",
        identity: { providers: [{ configURL, clientId, params: { nonce } }] },
        ...(withdraw ? { signal: withdraw.signal } : {}),
      });
      if (bounded()) return false;
      if (!credential || typeof credential.token !== "string") return false;
      if (typeof onToken === "function") { try { onToken(); } catch { /* the stage word never breaks the road */ } }
      const answered = await powers.fetch(FEDCM_PATH, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: credential.token }),
      });
      if (!answered.ok) return false;
      const { signedIn } = await answered.json();
      return signedIn === true;
    } catch {
      return false;
    }
  }

  // The bounce (#147; MemberSpark #1912, #1913 option A): Chromium refuses
  // a silent FedCM ask unless the browser holds a FedCM sign-in for this
  // app, and a cross-site frame never carries the centre's Lax session. A
  // top-level hop does: the page goes once per browser session to the
  // app's arrive road (prompt=none), which comes back to this same page,
  // signed in or as it stood. The try is kept before the page leaves, so
  // it never loops; where it cannot be kept, or cookies are off, there is
  // no bounce. Powers: here (the page's own path), cookies, remember
  // ({ get, set }, the session's store) and go (a top-level navigation).
  // The mark holds the time of the bounce (#149): sessionStorage lasts as
  // long as the tab, so a restored or long-open tab would carry a spent
  // bounce for good. A person's own act of arriving - fresh() says a
  // reload, or an arrival from outside the site - spends it afresh once
  // BOUNCE_REST_MS has passed; moving between the site's own pages, and
  // the bounce's own return, never do. Powers now and fresh are optional:
  // without fresh a spent mark stays spent, as before.
  // The decision half of the bounce: is a bounce due on this load, and
  // where to? The try is kept (the mark set) as part of the decision, as
  // it has always been kept before the page leaves, so a bounce can
  // never loop. Null where no bounce is due. #229 split the going from
  // the deciding: where the browser has FedCM, the check starts the
  // FedCM ask with the decision and holds the going for the window.
  function bouncePlan(powers) {
    if (typeof powers.go !== "function" || !powers.remember || powers.cookies !== true) return null;
    // #160: only before the page is shown. Without the power to say so, no bounce.
    if (typeof powers.beforePaint !== "function" || powers.beforePaint() !== true) return null;
    try { if (powers.remember.get(NO_SESSION_KEY)) return null; } catch { return null; }
    const now = typeof powers.now === "function" ? powers.now() : Date.now();
    const mark = String(now);
    try {
      const spent = powers.remember.get(BOUNCED_KEY);
      if (spent) {
        const at = Number(spent) || 0;
        if (!(typeof powers.fresh === "function" && powers.fresh() && now - at >= BOUNCE_REST_MS)) return null;
      }
      powers.remember.set(BOUNCED_KEY, mark);
      if (powers.remember.get(BOUNCED_KEY) !== mark) return null;
    } catch {
      return null;
    }
    return ARRIVE_PATH + "?returnTo=" + encodeURIComponent(safeReturnPath(powers.here));
  }

  // #229: the bounce's window watch. The window (#160) is open only
  // while beforePaint() says the page is unshown, so its close is the
  // moment that stops being true - watched on a short tick through the
  // page's own timer power, or the global interval where the page hands
  // none. Answers once, when the window closes. Where no timer stands
  // at all the watch never fires, and the FedCM ask's own settle (itself
  // bounded, in fedcmSignIn) is the only word - the bounce is late in a
  // browser with no timers, never lost where timers exist.
  const BOUNCE_WATCH_MS = 50; // a short tick against the one-second window
  function watchWindowClose(powers, onClose) {
    let stopped = false;
    let stopTimer = () => {};
    const stop = () => { if (stopped) return; stopped = true; stopTimer(); };
    const tick = () => {
      if (stopped) return;
      let open = false;
      try { open = typeof powers.beforePaint === "function" && powers.beforePaint() === true; } catch { open = false; }
      if (open) return;
      stop();
      onClose();
    };
    try {
      if (typeof powers.every === "function") {
        const handle = powers.every(BOUNCE_WATCH_MS, tick);
        if (typeof handle === "function") stopTimer = handle;
        else if (typeof powers.stopEvery === "function") stopTimer = () => powers.stopEvery(handle);
      } else if (typeof globalThis.setInterval === "function") {
        const handle = globalThis.setInterval(tick, BOUNCE_WATCH_MS);
        if (handle && typeof handle.unref === "function") handle.unref();
        stopTimer = () => globalThis.clearInterval(handle);
      }
    } catch { /* no watch; the FedCM settle alone decides */ }
    return stop;
  }

  // #254: the page's own answer watch. While a bounce is held, the
  // page's own session read may answer signed-in - the page learns of
  // its own session standing, and paints the signed-in face - and from
  // that moment the bounce may no longer fire: the page already knows
  // the person is signed in. The answer is the pageSignedIn power
  // (windowPowers reads the kit's own signed-in mark in the document);
  // where the power is absent the watch never answers, and the hold
  // behaves exactly as before. Ticks on the window watch's own short
  // beat, through the page's timer power or the global interval.
  function watchPageAnswer(powers, onAnswer) {
    let stopped = false;
    let stopTimer = () => {};
    const stop = () => { if (stopped) return; stopped = true; stopTimer(); };
    const tick = () => {
      if (stopped) return;
      let answered = false;
      try { answered = typeof powers.pageSignedIn === "function" && powers.pageSignedIn() === true; } catch { answered = false; }
      if (!answered) return;
      stop();
      onAnswer();
    };
    try {
      if (typeof powers.every === "function") {
        const handle = powers.every(BOUNCE_WATCH_MS, tick);
        if (typeof handle === "function") stopTimer = handle;
        else if (typeof powers.stopEvery === "function") stopTimer = () => powers.stopEvery(handle);
      } else if (typeof globalThis.setInterval === "function") {
        const handle = globalThis.setInterval(tick, BOUNCE_WATCH_MS);
        if (handle && typeof handle.unref === "function") handle.unref();
        stopTimer = () => globalThis.clearInterval(handle);
      }
    } catch { /* no watch; the fire-moment check alone decides */ }
    return stop;
  }

  // #225: the bounce's own return load. The bounce already asked the
  // centre the same question top-level, seconds earlier, and came back
  // signed out - a signed-in bounce makes the app's session, and the
  // page is not asking - but nothing kept that answer, so the return
  // load's check fell through to the frame and asked again: two
  // prompt=none trips for one arrival. The bounce is this arrival's
  // answer where the mark stands within its rest window (a bounce's own
  // return comes in seconds), this load is not a fresh arrival (fresh()
  // says the person arrived on purpose: a reload, or from outside the
  // site), and the centre's 'no session' is not already kept for the
  // tab. Any doubt - no fresh power, a stale mark, a fresh arrival, the
  // mark already kept - answers false, and the frame asks as before.
  // #247: a bounce whose return load has already been answered is not
  // a return load again either - the return keeps which bounce it
  // answered under BOUNCE_ANSWERED_KEY, since FedCM's settle keeps no
  // 'no session' there for the kept check above to spend.
  function bounceAnswered(powers) {
    if (!powers.remember || typeof powers.fresh !== "function") return false;
    let mark, kept, answered;
    try {
      mark = powers.remember.get(BOUNCED_KEY);
      kept = powers.remember.get(NO_SESSION_KEY);
      answered = powers.remember.get(BOUNCE_ANSWERED_KEY);
    } catch { return false; }
    if (!mark || kept || answered === mark) return false;
    const now = typeof powers.now === "function" ? powers.now() : Date.now();
    const age = now - (Number(mark) || 0);
    if (!(age >= 0 && age < BOUNCE_REST_MS)) return false;
    try { return powers.fresh() === false; } catch { return false; }
  }

  // The check over powers: { origin, fetch, getCredential (null where the
  // browser has no FedCM), and the frame road's frame, addMessageListener,
  // removeMessageListener, every, stopEvery }. One live check per page: a
  // new check retires the last.
  function arrivalCheck(powers) {
    const frameRoad = silentChecker({ silentStartPath: SILENT_START_PATH, origin: powers.origin }).forBrowser(powers);
    let live = null;
    function check({ returnTo = "/", onSignedIn, onSignedOut, onNoAnswer } = {}) {
      if (live) live.settle();
      // #250: a sign-in on this site ends the kept 'no session', whichever road tells it.
      const toldIn = onSignedIn;
      onSignedIn = (back) => {
        try { if (powers.remember && powers.remember.remove) powers.remember.remove(NO_SESSION_KEY); } catch { /* none kept */ }
        if (typeof toldIn === "function") toldIn(back);
      };
      const asked = safeReturnPath(returnTo);
      let settled = false;
      let framed = null;
      const mine = {
        settle() {
          settled = true;
          if (framed) framed.settle();
          if (live === mine) live = null;
        },
      };
      live = mine;
      // #252: the bounce's return with the centre's true 'no session'
      // (the server's one-minute app_ms_nosession cookie, left only on
      // login_required, never on an error or refusal): this is the one
      // page view a one-page visitor may make, so the answer is kept
      // now, per browser (#250), and the cookie spent. The frame
      // excuse is judged first, as the memo would end it.
      const answeredReturn = bounceAnswered(powers);
      if (powers.bounceNoSession === true) {
        try { if (powers.remember) powers.remember.set(NO_SESSION_KEY, "1"); } catch { /* unkept: asked again next page */ }
        try { if (typeof powers.ackBounceNoSession === "function") powers.ackBounceNoSession(); } catch { /* the cookie ends in a minute */ }
      }
      // #235: the journey's landing. Where the landed power stands, a
      // top-level road - the page journey, the first-visit finish -
      // started this browser's session and landed this arrival seconds
      // ago (the landed cookie, handle.js's callback road): the arrival
      // already stands answered, and the app's session already stands.
      // No bounce is decided and no road asks; the sign-in is told, so
      // a page that checks before its own session read paints as it
      // would on that read. The return watch never defers to it: its
      // silent check is built with the power nulled, as with headFedcm.
      if (powers.landed === true) {
        mine.settle();
        if (typeof onSignedIn === "function") onSignedIn(asked);
        return mine;
      }
      // #170: the two silent roads, run together. Chromium settles a
      // refused silent FedCM ask only after its own delay (seconds), so
      // the frame road never waits on it: the first signed-in answer
      // wins and settles the other, and the frame's signed-out or
      // no-answer word is told only once FedCM has settled without
      // signing in. Since #233 these are also the roads a held bounce
      // releases the arrival to when the page begins its own navigation
      // and the bounce stands down. excuseFrame is the bounce's own
      // return load (#225, #227): no frame there - FedCM's settling
      // without a sign-in settles the arrival signed out for that load,
      // and the return keeps which bounce it answered (#247), which
      // spends the stand-down as the mark used to. No 'no session' is
      // kept on that settle: as in the frame branch below, where the
      // mark is set only in the frame's signed-out callback and FedCM's
      // settle never sets it, the mark follows the centre's word, and
      // FedCM's settle is the unproven shape - the ask the browser may
      // never have carried the cookie on (#897). Only the frame's
      // required word, a true negative, keeps it.
      // #260: a released arrival - the held bounce stood down by the
      // person's own navigation (#233), or the check's deferral to the
      // head's ask released when the head stood down without a trip -
      // hears the frame's signed-out word as no answer and keeps no
      // 'no session' on it: on those roads the frame's login_required
      // cannot prove the negative, for the reason above. On the plain
      // roads (released false) its required word keeps the mark, as
      // #247 left it.
      const runRoads = (fedcm, withdraw, excuseFrame, released = false) => {
        const stopFedcm = () => { if (withdraw) { try { withdraw.abort(); } catch { /* already gone */ } } };
        const settleMine = mine.settle;
        mine.settle = () => { stopFedcm(); settleMine(); };
        fedcm.then((signedIn) => {
          if (settled || !signedIn) return;
          mine.settle();
          if (typeof onSignedIn === "function") onSignedIn(asked);
        });
        if (excuseFrame) {
          fedcm.then((signedIn) => {
            if (settled || signedIn) return; // a FedCM sign-in tells its own word above
            try {
              const mark = powers.remember.get(BOUNCED_KEY);
              if (mark) powers.remember.set(BOUNCE_ANSWERED_KEY, mark);
            } catch { /* unkept: the return is answered again next arrival */ }
            mine.settle();
            if (typeof onSignedOut === "function") onSignedOut();
          });
          return mine;
        }
        const afterFedcm = (tell) => fedcm.then((signedIn) => {
          if (settled || signedIn) return; // a FedCM sign-in tells its own word
          mine.settle();
          tell();
        });
        framed = frameRoad.checkSignedIn({
          returnTo: asked,
          onSignedIn: (back) => { if (settled) return; mine.settle(); if (typeof onSignedIn === "function") onSignedIn(back); },
          onSignedOut: () => afterFedcm(() => {
            if (released) { if (typeof onNoAnswer === "function") onNoAnswer(); return; } // #260: no verdict, no mark, on a released arrival
            try { if (powers.remember) powers.remember.set(NO_SESSION_KEY, "1"); } catch { /* unkept: asked again next page */ }
            if (typeof onSignedOut === "function") onSignedOut();
          }),
          onNoAnswer: () => afterFedcm(() => { if (typeof onNoAnswer === "function") onNoAnswer(); }),
        });
        return mine;
      };
      // #231: the head script's held bounce. Where the page carries
      // arrivalHeadScript and it decided a bounce on this load, the head
      // has already started the FedCM ask and holds the going for the
      // bounce window; the headFedcm power is that ask, left on the
      // window by the head and read by windowPowers. This arrival's
      // FedCM word is the head's ask, and no road asks again: a second
      // FedCM ask, or a frame started while the ask stands, would spend
      // the trip the held bounce exists to save. A sign-in is the
      // arrival's answer; the ask settling without one tells no word on
      // this load - the bounce fires at the window's close and the page
      // hears its word on the way back, exactly as the check's own
      // bounce settles wordless below.
      // #235: unless the head stood the going down without a trip - the
      // page's own navigation (#233), a journey's landing, or the
      // page's own signed-in answer (#254) - which leaves its mark
      // rewritten to "0". Then no way back is coming, and the ask
      // settling without a sign-in releases the arrival to the frame
      // road, the road that remains: the frame asks, and its word
      // settles the arrival - heard under #260: its signed-out word is
      // no answer there and keeps no 'no session', since the frame
      // cannot prove that negative. (A token answered past the window
      // is no longer a stand-down: the head fires its bounce on that
      // settle, #260, and the mark stands as the bounce's own.)
      if (powers.headFedcm && typeof powers.headFedcm.then === "function") {
        powers.headFedcm.then((signedIn) => {
          if (settled) return;
          if (signedIn === true) {
            mine.settle();
            if (typeof onSignedIn === "function") onSignedIn(asked);
            return;
          }
          let mark = null;
          try { mark = powers.remember ? powers.remember.get(BOUNCED_KEY) : null; } catch { mark = null; }
          if (mark !== "0") return; // the bounce fired: the word comes on the way back
          runRoads(powers.headFedcm, null, false, true);
        });
        return mine;
      }
      // #160: the bounce is decided first, before anything is shown (never a
      // late navigation after the visitor has begun reading); past that
      // decision the page asks FedCM and the frame, and stays put.
      // #229: where a bounce is due and the browser has FedCM, the FedCM
      // ask starts with the decision and the going is held for the
      // bounce's own window. A FedCM sign-in inside the window stands
      // the bounce down - the person road 1 exists for pays no trip and
      // no frame. The bounce fires the moment the ask settles without a
      // sign-in, or the moment the window closes, whichever comes first:
      // a refused ask that takes seconds in Chromium never delays the
      // bounce past its window. Where the browser has no FedCM, the
      // bounce fires at once, exactly as before.
      const bounceTo = bouncePlan(powers);
      if (bounceTo !== null && typeof powers.getCredential !== "function") {
        powers.go(bounceTo);
        mine.settle(); // the page is leaving; it hears its word on the way back
        return mine;
      }
      if (bounceTo !== null) {
        const withdraw = typeof AbortController === "function" ? new AbortController() : null;
        const stopFedcm = () => { if (withdraw) { try { withdraw.abort(); } catch { /* already gone */ } } };
        let stopWatch = () => {};
        let stopNavigate = () => {};
        let stopPageWatch = () => {};
        const settleMine = mine.settle;
        mine.settle = () => { stopWatch(); stopNavigate(); stopPageWatch(); stopFedcm(); settleMine(); };
        let decided = false;
        // #254: the page's own session read answering signed-in stands
        // the held bounce down for good: the page already knows the
        // person is signed in, and the bounce may not replace a page
        // that knows. The try is spent without a trip, as #233's
        // stand-down spends it, and the arrival is told signed-in, as
        // the landed arrival is told (#235) - the app's session the
        // page read already stands. The watch below asks while the
        // bounce is held; fireBounce asks again at the moment of
        // firing, so an answer that lands between ticks is honoured.
        const pageAnsweredIn = () => {
          try { return typeof powers.pageSignedIn === "function" && powers.pageSignedIn() === true; } catch { return false; }
        };
        const standDownIn = () => {
          if (decided || settled) return;
          decided = true;
          stopWatch();
          stopNavigate();
          stopPageWatch();
          try { powers.remember.set(BOUNCED_KEY, "0"); } catch { /* unkept: the mark stands, as before */ }
          mine.settle();
          if (typeof onSignedIn === "function") onSignedIn(asked);
        };
        const fireBounce = () => {
          if (decided || settled) return;
          if (pageAnsweredIn()) { standDownIn(); return; }
          decided = true;
          stopWatch();
          stopNavigate();
          stopPageWatch();
          stopFedcm(); // the page is leaving; the ask goes with it
          try {
            powers.go(bounceTo);
          } catch {
            try { powers.remember.set(BOUNCED_KEY, "0"); } catch { /* unkept: the mark stands, as before */ }
            mine.settle();
            if (typeof onNoAnswer === "function") onNoAnswer(); // the page stands exactly as it was
            return;
          }
          mine.settle(); // the page is leaving; it hears its word on the way back
        };
        // #235: the ask's stages. Once the browser has answered with a
        // token, the sign-in is completing on the app's own round trip,
        // and the going waits for the ask's own answer rather than
        // firing at the window's close under it: a sign-in completing
        // past the close stands the bounce down. #260 overruled the
        // release #235 gave the other answer: a settle without a
        // sign-in fires the bounce, waited window or not - the frame
        // road it released to cannot carry the centre's Lax cookie, so
        // its word was settling arrivals the bounce exists to sign in
        // (FundingSpark #559). The frame release remains only for the
        // person's own navigation standing the bounce down (#233,
        // standDown below), heard there as #260 rules. An ask still
        // waiting on the browser at the close - no token stands - keeps
        // #229's behaviour: the close fires the bounce, and a refused
        // ask that takes seconds in Chromium never delays it.
        let tokenStood = false;
        let askAnswered = false;
        stopWatch = watchWindowClose(powers, () => {
          if (tokenStood && !askAnswered) return; // the ask's own answer decides: a sign-in stands the bounce down, no sign-in fires it (#260)
          fireBounce();
        });
        stopPageWatch = watchPageAnswer(powers, standDownIn);
        const ask = fedcmSignIn(powers, withdraw, () => { tokenStood = true; });
        // #233: the page beginning its own navigation stands the held
        // bounce down for good - the person's own navigation is never
        // the bounce's to replace - and releases the arrival to the
        // roads: the ask already running, and the frame. The try is
        // spent without a trip: the mark is rewritten so no later load
        // takes it for the bounce's answer (its age reads past the
        // rest window at once), and the frame is not excused on the
        // journey's landing - the frame is the road that carries the
        // session the journey made.
        const standDown = () => {
          if (decided || settled) return;
          decided = true;
          stopWatch();
          stopNavigate();
          stopPageWatch();
          try { powers.remember.set(BOUNCED_KEY, "0"); } catch { /* unkept: the mark stands, as before */ }
          runRoads(ask, withdraw, false, true);
        };
        if (typeof powers.onNavigate === "function") {
          try { const stop = powers.onNavigate(standDown); if (typeof stop === "function") stopNavigate = stop; } catch { /* no hearing; the window watch alone decides */ }
        }
        ask.then((signedIn) => {
          askAnswered = true;
          if (decided || settled) return;
          if (!signedIn) {
            // #260: the ask's own answer, waited window or not: the
            // bounce fires. fireBounce itself honours the page's own
            // signed-in answer (#254) at the moment of firing.
            fireBounce();
            return;
          }
          decided = true;
          mine.settle();
          if (typeof onSignedIn === "function") onSignedIn(asked);
        });
        return mine;
      }
      // #225: the bounce's own return load. The bounce already answered
      // the frame's question, so the frame does not ask on this load.
      // #227: it never answered FedCM's - FedCM is the browser's own
      // record, a different road - so the FedCM ask still runs below,
      // and the arrival settles signed out once FedCM settles without
      // signing in, keeping no 'no session' on that settle (#247). A
      // FedCM ask is not a prompt=none trip, so the arrival still makes
      // the one trip #225 won.
      const bounceReturn = answeredReturn || powers.bounceNoSession === true;
      const withdraw = typeof AbortController === "function" ? new AbortController() : null;
      return runRoads(fedcmSignIn(powers, withdraw), withdraw, bounceReturn);
    }
    return { check };
  }

  // app-kit #169: the return watch. A tab whose arrival bounce was spent
  // stays signed out when the person signs in at MemberSpark in another tab.
  // When the tab is shown or focused again and the page is signed out, ask
  // the silent roads (FedCM, then the frame; never a navigation) once, and
  // not more often than every RETURN_GAP_MS; on a sign-in, hand it to
  // onSignedIn(back), which swaps the page in place (powers.swapAccount does
  // the header control) and the watch ends. A signed-out or no answer keeps
  // the watch. Powers: arrivalCheck's, plus onReturn(fn) -> stop,
  // onLeave(fn) -> stop (#223, optional), now().
  function watchReturn(powers, { signedOut, onSignedIn, onSignedOutAgain, returnTo } = {}) {
    if (typeof powers.onReturn !== "function") return { stop() {} };
    // #231: the head's ask belongs to the load's own check; a return asks
    // the roads afresh, so the watch's silent check never defers to it.
    // #235: the landed cookie likewise belongs to the load's own
    // arrival; a return asks the roads afresh, so it is nulled too.
    const silent = arrivalCheck({ ...powers, beforePaint: () => false, go: () => {}, headFedcm: null, landed: null });
    let asking = false;
    let last = null;
    // #223: a return implies a leave. Until the tab has been hidden or
    // blurred at least once since the watch was wired, a foregrounding is
    // not a return: the load check already asked, and asking again makes a
    // second prompt=none trip. Each ask spends the leave, so the next ask
    // needs a fresh one. A power that cannot report a leave (no onLeave)
    // keeps the old shape: every return event may ask.
    let left = false;
    let stopHearing = () => {};
    function ask() {
      if (asking || (typeof signedOut === "function" && !signedOut())) return;
      if (typeof powers.onLeave === "function" && !left) return;
      const now = typeof powers.now === "function" ? powers.now() : Date.now();
      if (last !== null && now - last < RETURN_GAP_MS) return;
      left = false;
      last = now;
      asking = true;
      const done = () => { asking = false; };
      silent.check({
        returnTo: returnTo || powers.here || "/",
        onSignedIn: (back) => { done(); stopHearing(); if (typeof onSignedIn === "function") onSignedIn(back); },
        onSignedOut: () => { done(); if (typeof onSignedOutAgain === "function") onSignedOutAgain(); },
        onNoAnswer: done,
      });
    }
    const stop = powers.onReturn(ask);
    const stopLeave = typeof powers.onLeave === "function" ? powers.onLeave(() => { left = true; }) : null;
    stopHearing = () => {
      if (typeof stop === "function") stop();
      if (typeof stopLeave === "function") stopLeave();
    };
    return { stop: () => stopHearing() };
  }

  // The frame road's powers from the page's window.
  function framePowers(win) {
    return {
      frame: (address) => {
        const f = win.document.createElement("iframe");
        f.style.display = "none";
        f.setAttribute("aria-hidden", "true");
        f.src = address;
        win.document.body.appendChild(f);
        return () => { try { f.remove(); } catch {} };
      },
      addMessageListener: (fn) => {
        win.addEventListener("message", fn);
        return () => win.removeEventListener("message", fn);
      },
      removeMessageListener: (fn) => win.removeEventListener("message", fn),
      every: (ms, fn) => {
        const handle = win.setInterval(fn, ms);
        return () => win.clearInterval(handle);
      },
    };
  }

  // #235: does a cookie stand in the page's jar? The head script's
  // unlessCookies reading, shared with the landed power below.
  function cookieStands(win, name) {
    try {
      const jar = ";" + String(win.document.cookie || "").split(" ").join("") + ";";
      return jar.indexOf(";" + name + "=") >= 0;
    } catch { return false; }
  }

  // Every power from the page's window.
  function windowPowers(win) {
    const nav = win.navigator;
    // #250: a sign-in or sign-out word from this origin ends the kept answer.
    try {
      win.addEventListener("message", (event) => {
        const type = event && event.data && event.data.type;
        if (event.origin !== win.location.origin || typeof type !== "string") return;
        if (type !== POPUP_COMPLETE_TYPE && !type.startsWith("memberspark:sign-out")) return;
        try { win.localStorage.removeItem(NO_SESSION_KEY); } catch { /* none kept there */ }
        try { win.sessionStorage.removeItem(NO_SESSION_KEY); } catch { /* none kept here */ }
      });
    } catch { /* no window to hear: nothing to clear */ }
    const hasFedcm = typeof win.IdentityCredential === "function" && !!nav && !!nav.credentials && typeof nav.credentials.get === "function";
    return {
      ...framePowers(win),
      origin: win.location.origin,
      fetch: (url, init) => win.fetch(url, init),
      getCredential: hasFedcm ? (ask) => nav.credentials.get(ask) : null,
      // #235: the landed cookie: handle.js's callback road leaves it
      // where a page journey's callback starts a session and lands the
      // person, and it stands for a minute. Where it stands, this
      // browser's arrival was just answered top-level.
      landed: cookieStands(win, "app_ms_landed"),
      // #252: the bounce's return with the centre's true 'no session'
      // (handle.js leaves the cookie; the check keeps the 24 h memo and
      // spends it).
      bounceNoSession: cookieStands(win, "app_ms_nosession"),
      ackBounceNoSession: () => { win.document.cookie = "app_ms_nosession=; Path=/; Max-Age=0"; },
      // #254: the page's own session read has answered signed-in: the
      // signed-in account control - the kit's own mark, the one
      // swapAccount fetches and the return watch reads - stands in the
      // document. A held bounce stands down on it (watchPageAnswer):
      // the page already knows the person is signed in.
      pageSignedIn: () => {
        try { return win.document.querySelector("[data-ms-account-in]") !== null; } catch { return false; }
      },
      // #231: the head script's FedCM ask, where the head script ran on
      // this load and started one; the load's check defers to it rather
      // than asking FedCM a second time for the same arrival.
      headFedcm: win.__membersparkArrivalFedcm && typeof win.__membersparkArrivalFedcm.then === "function" ? win.__membersparkArrivalFedcm : null,
      here: win.location.pathname + win.location.search + win.location.hash,
      cookies: !!nav && nav.cookieEnabled === true,
      // #250: the 'no session' answer is kept per browser, in localStorage
      // with the time it was kept, and stands for 24 h; every other mark
      // (the bounce's) stays per tab. Where localStorage is missing or
      // refuses, the answer is kept for the tab as it was before.
      remember: {
        remove: (key) => {
          try { win.localStorage.removeItem(key); } catch { /* none kept there */ }
          try { win.sessionStorage.removeItem(key); } catch { /* none kept here */ }
        },
        get: (key) => {
          if (key === NO_SESSION_KEY) {
            try {
              const ls = win.localStorage;
              const kept = ls ? ls.getItem(key) : null;
              if (kept) {
                const age = Date.now() - Number(kept);
                if (age >= 0 && age < NO_SESSION_MS) return "1";
                ls.removeItem(key);
              }
            } catch { /* unreadable: the tab's own answer, below */ }
          }
          return win.sessionStorage.getItem(key);
        },
        set: (key, value) => {
          if (key === NO_SESSION_KEY) {
            try {
              win.localStorage.setItem(key, String(Date.now()));
              return;
            } catch { /* refused: kept for the tab */ }
          }
          win.sessionStorage.setItem(key, value);
        },
      },
      go: (address) => win.location.assign(address),
      beforePaint: () => {
        try {
          const perf = win.performance;
          if (perf.getEntriesByType("paint").some((e) => e.name === "first-contentful-paint")) return false; // #166: a blank first-paint is not a shown page
          return perf.now() < BOUNCE_WINDOW_MS;
        } catch { return false; }
      },
      now: () => Date.now(),
      // #169: the tab is shown (visibilitychange to visible) or focused again.
      onReturn: (fn) => {
        const onVisible = () => { if (win.document.visibilityState === "visible") fn(); };
        win.document.addEventListener("visibilitychange", onVisible);
        win.addEventListener("focus", fn);
        return () => { win.document.removeEventListener("visibilitychange", onVisible); win.removeEventListener("focus", fn); };
      },
      // #223: the tab is hidden or the window blurred: a leave, which is
      // what makes a later showing or focus a return the watch may ask on.
      onLeave: (fn) => {
        const onHidden = () => { if (win.document.visibilityState === "hidden") fn(); };
        win.document.addEventListener("visibilitychange", onHidden);
        win.addEventListener("blur", fn);
        return () => { win.document.removeEventListener("visibilitychange", onHidden); win.removeEventListener("blur", fn); };
      },
      // #233: the page begins its own navigation: a click on the document
      // (capture, ahead of the page's own handlers and the navigation
      // they start) or the page hiding for good (pagehide). A held
      // bounce stands down on either: the person's own navigation is
      // never the bounce's to replace.
      onNavigate: (fn) => {
        win.document.addEventListener("click", fn, true);
        win.addEventListener("pagehide", fn);
        return () => { win.document.removeEventListener("click", fn, true); win.removeEventListener("pagehide", fn); };
      },
      // #169: the signed-in control from the page's own fresh render replaces
      // each signed-out control; no reload. The app re-wires on the event.
      swapAccount: async () => {
        try {
          const res = await win.fetch(win.location.pathname + win.location.search, { credentials: "same-origin", cache: "no-store" });
          if (!res.ok) return false;
          const fresh = new win.DOMParser().parseFromString(await res.text(), "text/html").querySelector("[data-ms-account-in]");
          if (!fresh) return false;
          const outs = Array.from(win.document.querySelectorAll("[data-ms-account-out]"));
          if (!outs.length) return false;
          for (const o of outs) o.outerHTML = fresh.outerHTML;
          win.document.dispatchEvent(new win.CustomEvent("memberspark:account-swapped"));
          return true;
        } catch { return false; }
      },
      fresh: () => {
        let type = "navigate";
        try {
          const nav = win.performance.getEntriesByType("navigation")[0];
          if (nav && nav.type) type = nav.type;
        } catch { /* no timing: an ordinary arrival */ }
        if (type === "reload") return true;
        if (type !== "navigate") return false;
        let from = "";
        try { from = win.document.referrer ? new URL(win.document.referrer).origin : ""; } catch { from = ""; }
        return from !== win.location.origin;
      },
    };
  }

  let pageWatch = null;
  // #169: the page's own watch: signed out means a signed-out control stands.
  function watchArrivalReturn(args = {}) {
    if (typeof window === "undefined") throw new Error("watchArrivalReturn needs the page's window");
    if (pageWatch) pageWatch.stop();
    const powers = windowPowers(window);
    pageWatch = watchReturn(powers, {
      signedOut: () => window.document.querySelector("[data-ms-account-out]") !== null,
      ...args,
      onSignedIn: async (back) => {
        const swapped = await powers.swapAccount();
        if (typeof args.onSignedIn === "function") args.onSignedIn(back, swapped);
      },
    });
    return pageWatch;
  }

  let pageCheck = null;
  function checkArrival(args) {
    if (typeof window === "undefined") throw new Error("checkArrival needs the page's window; hand powers to arrivalCheck instead");
    if (!pageCheck) pageCheck = arrivalCheck(windowPowers(window));
    return pageCheck.check(args);
  }

  return {
    WORD_TYPES: { complete: POPUP_COMPLETE_TYPE, failed: POPUP_FAILED_TYPE, required: SILENT_REQUIRED_TYPE, unknown: SILENT_UNKNOWN_TYPE },
    silentChecker, arrivalCheck, windowPowers, checkArrival, watchReturn, watchArrivalReturn,
  };
}

const kit = arrivalKit();
export const { WORD_TYPES, silentChecker, arrivalCheck, windowPowers, checkArrival, watchReturn, watchArrivalReturn } = kit;

export const ARRIVAL_SCRIPT =
  "// app-kit's page-side arrival check, served by handle() (app-kit #93).\n" +
  "const kit = (" + ARRIVAL_SOURCE + ")();\n" +
  "export const checkArrival = kit.checkArrival;\n" +
  "export const arrivalCheck = kit.arrivalCheck;\n" +
  "export const watchArrivalReturn = kit.watchArrivalReturn;\n";

export function arrivalScriptResponse() {
  return new Response(ARRIVAL_SCRIPT, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" },
  });
}

// app-kit #167: the head script. The bounce (above) may only happen before
// the page is shown, within a second of the page starting, so a page that
// starts checkArrival late - after its own session read, a dynamic import,
// a build flag - never signs a returning person in, while a page that
// starts it from an early inline module does. The right wiring is therefore
// one line in the <head> of every page the server renders signed out:
//   <script>${arrivalHeadScript({ unlessCookies: ["<the app's signed-in mark>"] })}</script>
// It makes the bounce decision at once, with this file's own marks, rules
// and address (so the checkArrival that runs later finds a spent bounce).
// #235: it also stands down where the landed cookie stands - the
// callback road leaves it where a page journey starts a session and
// lands, so the journey's own landing is not decided as a fresh
// arrival - and its held going waits past the window's close for a
// sign-in whose token already stands, as the check's does. #260:
// where that wait ends with no sign-in, the going fires on the ask's
// own answer rather than standing down - the check's road is the
// same - unless the page's own navigation stood it down (#233, and
// the stand-down stays hearable through the wait, since the deferred
// going can still fire) or the page's own read answered signed-in
// (#254).
// #231: where the browser has FedCM, it also starts the FedCM ask with
// the decision and holds the going for the bounce window, standing down
// for good if a sign-in lands - the held bounce the check gained in
// #229 - and leaves the ask on the window (__membersparkArrivalFedcm),
// where windowPowers reads it as the headFedcm power and the check
// defers to it, asking nothing again for that arrival. Where the browser
// has no FedCM there is no ask to hold for, and the going stays
// synchronous, exactly as it was. #233: the held going also stands
// down when the page begins its own navigation (a document click in
// the capture phase, or pagehide), spending the try without a trip
// and clearing the ask power where the ask has not signed in - a
// going that can be deferred can otherwise fire after the person has
// begun their own navigation from the same document and replace it,
// or never fire and leave the mark standing as if a trip happened. It is a classic script written as a
// string, for the reason ARRIVAL_SOURCE is: a bundler never touches a
// string's contents. unlessCookies names the cookies that mean this
// browser already has a session here (names only, plain characters).
export function arrivalHeadScript({ unlessCookies = [] } = {}) {
  if (!Array.isArray(unlessCookies) || !unlessCookies.every((n) => typeof n === "string" && /^[A-Za-z0-9_-]+$/.test(n))) {
    throw new Error("arrivalHeadScript: unlessCookies is a list of plain cookie names");
  }
  return '(function(){try{var w=window,s=w.sessionStorage,K="memberspark:arrival-bounced",N="memberspark:arrival-no-session",U=' + JSON.stringify(unlessCookies) + ',Z=function(){try{w.localStorage.removeItem(N)}catch(e){}};' +
    'if(w.self!==w.top||!w.navigator||w.navigator.cookieEnabled!==true)return;' +
    'var c=";"+String(w.document.cookie||"").split(" ").join("")+";";for(var i=0;i<U.length;i++){if(c.indexOf(";"+U[i]+"=")>=0){Z();return}}' +
    // #235: the landed cookie (handle.js's callback road leaves it
    // where a page journey starts a session and lands): this load is a
    // journey's own landing, its arrival already answered top-level.
    // Stand down - the try spent without a trip, as #233's stand-down
    // spends it - and ask nothing: the only ask on the landing is the
    // one the app's own deliberate road makes.
    'if(c.indexOf(";app_ms_landed=")>=0){Z();try{s.setItem(K,"0")}catch(e){}return}' +
    'var p=w.performance;if(p.getEntriesByType("paint").some(function(e){return e.name==="first-contentful-paint"})||!(p.now()<1000))return;' +
    // #250: the 'no session' answer is per browser (localStorage, the
    // time kept, good for 24 h); a stale or unreadable one is no answer.
    'var now=Date.now();try{var L=w.localStorage,v=L.getItem(N);if(v){v=now-v;if(v>=0&&v<864e5)return;L.removeItem(N)}}catch(e){}' +
    'if(s.getItem(N))return;var spent=s.getItem(K);' +
    'if(spent){var t="navigate";try{var n=p.getEntriesByType("navigation")[0];if(n&&n.type)t=n.type}catch(e){}' +
    'var f=t==="reload";if(!f&&t==="navigate"){var r="";try{r=w.document.referrer?new URL(w.document.referrer).origin:""}catch(e){}f=r!==w.location.origin}' +
    'if(!(f&&now-(Number(spent)||0)>=60000))return}' +
    'var m=String(now);s.setItem(K,m);if(s.getItem(K)!==m)return;' +
    'var h=w.location.pathname+w.location.search+w.location.hash;' +
    'if(h[0]!=="/"||h[1]==="/"||h[1]==="\\\\"||/[\\\\<>\\s\\u0000-\\u001f\\u007f]/.test(h))h="/";' +
    'var D="/auth/memberspark/arrive?returnTo="+encodeURIComponent(h);' +
    // #231: no FedCM in the browser - no ask to hold for, and the going
    // stays synchronous, exactly as it has always been.
    'var nav=w.navigator;' +
    'if(typeof w.IdentityCredential!=="function"||!nav.credentials||typeof nav.credentials.get!=="function"){w.location.assign(D);return}' +
    // The FedCM ask, fedcmSignIn's road walked from the head: the config
    // fetch, the silent credentials.get, the token POST; bounded at
    // 8000 ms like the check's ask, aborting as the bound answers false.
    'var F="/auth/memberspark/fedcm",ac=w.AbortController?new w.AbortController():null,bound=null,bd=false,signed=false,went=false,iv=null,tk=false,ad=false,wd=false;' +
    'var road=(async function(){try{' +
    'var r=await w.fetch(F,{credentials:"same-origin",cache:"no-store"});if(!r.ok)return false;' +
    'var cfg=await r.json();if(bd)return false;' +
    'if(!cfg||!cfg.nonce||!cfg.configURL||!cfg.clientId)return false;' +
    'var arg={mediation:"silent",identity:{providers:[{configURL:cfg.configURL,clientId:cfg.clientId,params:{nonce:cfg.nonce}}]}};if(ac)arg.signal=ac.signal;' +
    'var cred=await nav.credentials.get(arg);if(bd)return false;' +
    'if(!cred||typeof cred.token!=="string")return false;tk=true;' +
    'var r2=await w.fetch(F,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({token:cred.token})});if(!r2.ok)return false;' +
    'var a=await r2.json();return !!a&&a.signedIn===true;' +
    '}catch(e){return false}})();' +
    'var ask=Promise.race([road,new Promise(function(res){bound=w.setTimeout(function(){bd=true;if(ac){try{ac.abort()}catch(e){}}res(false)},8000)})]);' +
    'var cb=function(){if(bound!==null){w.clearTimeout(bound);bound=null}};' +
    'ask.then(cb,cb);' +
    // The ask is left on the window for the page's check (the headFedcm
    // power): the check defers to it and asks nothing again.
    'w.__membersparkArrivalFedcm=ask;' +
    'var stop=function(){if(iv!==null){w.clearInterval(iv);iv=null}};' +
    'ask.then(function(v){if(v){signed=true;stop();Z()}});' +
    // #235: the ask answered. Where the going waited past the window
    // for it (a token stood), the answer decides, as the check's does.
    // #260 overruled #235's stand-down for the no-sign-in answer: the
    // going fires on it - the frame road the release went to cannot
    // carry the centre's Lax cookie, so its word was settling
    // arrivals the bounce exists to sign in (FundingSpark #559). Two
    // stand-downs still spend the try without a trip, the mark
    // rewritten and the dead ask cleared: the page's own navigation
    // (#233, lf set), where the check, if it deferred, reads the mark
    // and releases the arrival to the frame road, hearing the frame
    // there as #260 rules; and the page's own session read answering
    // signed-in (#254), read here as the interval reads it at the
    // close and kept in lf for the one shape below.
    'ask.then(function(v){ad=true;if(v||!wd)return;' +
    'if(!lf){try{if(w.document.querySelector("[data-ms-account-in]"))lf=1}catch(e){}}' +
    'if(lf){try{s.setItem(K,"0")}catch(e){}if(!signed)w.__membersparkArrivalFedcm=null;return}' +
    'went=true;try{w.location.assign(D)}catch(e){try{s.setItem(K,"0")}catch(e){}w.__membersparkArrivalFedcm=null}});' +
    // #233: the page beginning its own navigation - a document click in
    // the capture phase, or pagehide - stands the held going down for
    // good: the person's own navigation is never the bounce's to
    // replace. Standing down spends the try without a trip (the mark
    // rewritten, so no later load takes it for the bounce's answer) and
    // clears the ask power where the ask has not signed in, so a check
    // reading the window afterwards asks its own roads.
    'var lf=0,sd=function(){if(lf||went)return;lf=1;stop();try{s.setItem(K,"0")}catch(e){}if(!signed)w.__membersparkArrivalFedcm=null};' +
    'try{w.document.addEventListener("click",sd,1);w.addEventListener("pagehide",sd)}catch(e){}' +
    // The going, held for the bounce window: watched on a short tick
    // through the head's own window gate, as watchWindowClose watches
    // the check's. A sign-in stands it down; at the close it fires and
    // withdraws the ask, so a refused ask that takes seconds in
    // Chromium never pushes the going past the window.
    'iv=w.setInterval(function(){' +
    'var p=w.performance,open=false;' +
    'try{open=!p.getEntriesByType("paint").some(function(e){return e.name==="first-contentful-paint"})&&p.now()<1000}catch(e){open=false}' +
    'if(open)return;stop();' +
    // #235: the window closed while a token stands and the ask's own
    // answer is still coming (the token POST, the app's round trip):
    // the going waits for that answer instead of firing under a
    // sign-in already completing. A sign-in stands it down (the ask's
    // own handler above); no sign-in stands it down without a trip.
    'if(signed||went||lf)return;' +
    // #254: the page's own session read has answered signed-in by the
    // time the held going would fire - the signed-in account control
    // (the kit's own mark) stands in the document: stand down in
    // #233's shape, the try spent and the dead ask cleared. A document
    // that cannot be read answers nothing, and the going fires as
    // before.
    'try{if(w.document.querySelector("[data-ms-account-in]")){s.setItem(K,"0");if(!signed)w.__membersparkArrivalFedcm=null;return}}catch(e){}' +
    'if(tk&&!ad){wd=true;return}went=true;cb();' +
    'if(ac){try{ac.abort()}catch(e){}}' +
    'try{w.location.assign(D)}catch(e){try{s.setItem(K,"0")}catch(e){}w.__membersparkArrivalFedcm=null}' +
    '},50)}catch(e){}})();';
}
