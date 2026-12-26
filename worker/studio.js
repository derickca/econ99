// Open Source Comics Studio backend for Econ99:
// - MemberSpark sign-in (/auth/memberspark/*) via vendored app-kit signin-memberspark
// - AI Agent key auth (Authorization: Bearer msk_...) and /api/studio/directions via app-kit agents/
// - Official publish standing judged live via opsCovers(session.ops, "econ99") & agents.adminKeyCheck(key)
// - Cloudflare D1 drafts/submissions/official comics API (/api/studio/*)
// - Certifiable Media Reader Feedback route (/feedback) via vendored app-kit services/feedback
import studioCatalog from './studio-catalog.json' with { type: 'json' };
import { SIGNED_OUT_HTML } from './signed-out-page.js';
import { createMemberSparkKit, opsCovers } from '../vendor/app-kit/signin-memberspark/memberspark.js';
import { handle as handleMemberSpark, currentSession } from '../vendor/app-kit/signin-memberspark/handle.js';
import { createAgents } from '../vendor/app-kit/agents/agents.js';
import { init as initServices } from '../vendor/app-kit/services/index.js';
import { accountMenuHtml, signOutHtml, initialsSvg, DEFAULT_INITIALS_COMBO } from '../vendor/app-kit/ui-memberspark/initials.js';

export const PRODUCT_ID = 'econ99';
export const ISSUER = 'https://api.memberspark.ca';
export const API_BASE = 'https://api.memberspark.ca/v1';
export const REDIRECT_URI = 'https://econ99.certifiable.media/auth/memberspark/callback';
export const RESERVED_OFFICIAL_IDS = new Set(['007-national-prosperity', '008-ahead-of-my-time']);

export const MAX_FRAMES = 12;
export const MAX_LAYERS_PER_FRAME = 20;
export const MAX_BUBBLES_PER_FRAME = 8;
export const MAX_BUBBLE_CHARS = 160;
export const MAX_SCRIPT_BYTES = 48000;
export const MAX_DRAFTS_PER_AUTHOR = 250;

// Basic safety filter for public submissions (everyday mild language allowed; slurs/hate blocked).
const BLOCKED_TERMS = [
  /\bn[i1]gg(?:er|a)s?\b/i,
  /\bf[a@]gg?[o0]ts?\b/i,
  /\bk[i1]kes?\b/i,
  /\bsp[i1]cs?\b/i,
  /\bch[i1]nks?\b/i,
  /\bkill\s+all\s+(?:jews|muslims|christians|blacks|whites|immigrants|women|men)\b/i,
  /\bheil\s+hitler\b/i,
];

export const STUDIO_AGENT_LINES = [
  'Econ99 Open Source Comics Studio ("No Charge") — Agent API',
  'All art comes from curated No Charge sets, transparent character sprites, foregrounds, and props.',
  'Read the live asset catalog (no auth needed): GET /api/studio/catalog',
  'List published official strips (no auth needed): GET /api/studio/comics?scope=official',
  'List your drafts (Bearer msk_... read or write key): GET /api/studio/comics?scope=mine',
  'Create or update a draft comic (Bearer msk_... write key): POST /api/studio/comics',
  'Submit a draft for official review (Bearer msk_... write key): POST /api/studio/comics/<id>/publish with {"target":"submitted"}',
  'Official publish (requires econ99 ops standing on your key, checked live): POST /api/studio/comics/<id>/publish with {"target":"official"}',
  'Delete your draft (Bearer msk_... write key): DELETE /api/studio/comics/<id>',
  `Limits: up to ${MAX_FRAMES} frames per comic, ${MAX_LAYERS_PER_FRAME} layers per frame, ${MAX_BUBBLES_PER_FRAME} bubbles per frame, ${MAX_BUBBLE_CHARS} characters per bubble, ${MAX_SCRIPT_BYTES} bytes per script JSON, and ${MAX_DRAFTS_PER_AUTHOR} drafts per account.`,
];

const json = (data, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders },
  });

const slugify = s =>
  String(s || 'untitled')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'untitled';

const extractBearer = req => {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : null;
};

// Idempotent per-isolate schema bootstrap matching migrations/0001..0009.
// Runs at most once per isolate when a request actually uses DB (quiet-day writes: 0).
const initializedDbs = new WeakSet();
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS held_acts (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, act TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, claimed_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS held_acts_expires ON held_acts (expires_at)`,
  `CREATE TABLE IF NOT EXISTS pending_arrivals (id TEXT PRIMARY KEY, identity TEXT NOT NULL, return_to TEXT NOT NULL, method TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, claimed_at INTEGER, grant_json TEXT)`,
  `CREATE INDEX IF NOT EXISTS pending_arrivals_expires ON pending_arrivals (expires_at)`,
  `CREATE TABLE IF NOT EXISTS account_links (local_id TEXT PRIMARY KEY, sub TEXT NOT NULL UNIQUE, linked_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS app_kit_sessions (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, sub TEXT, sid TEXT, method TEXT NOT NULL CHECK (method IN ('popup', 'page', 'silent', 'email_link', 'passkey')), shared INTEGER NOT NULL CHECK (shared IN (0, 1)), created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, fresh_at INTEGER, acting_token TEXT, ops TEXT)`,
  `CREATE INDEX IF NOT EXISTS app_kit_sessions_sid ON app_kit_sessions (sid)`,
  `CREATE INDEX IF NOT EXISTS app_kit_sessions_account ON app_kit_sessions (account_id)`,
  `CREATE INDEX IF NOT EXISTS app_kit_sessions_sub ON app_kit_sessions (sub)`,
  `CREATE TABLE IF NOT EXISTS app_kit_deletions (sub TEXT PRIMARY KEY, deleted_at TEXT, applied_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS studio_accounts (id TEXT PRIMARY KEY, sub TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '', initials TEXT NOT NULL DEFAULT '', initials_combo TEXT NOT NULL DEFAULT 'Aurora', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS studio_comics (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, author_sub TEXT NOT NULL, author_name TEXT NOT NULL DEFAULT '', author_type TEXT NOT NULL DEFAULT 'human', status TEXT NOT NULL DEFAULT 'draft', title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '', parent_id TEXT, script_json TEXT NOT NULL, article_note TEXT NOT NULL DEFAULT '', article_link TEXT NOT NULL DEFAULT '/explore/', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, published_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_studio_comics_author ON studio_comics (author_sub, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_studio_comics_status ON studio_comics (status, published_at DESC, updated_at DESC)`,
];

async function ensureSchema(db) {
  if (!db || initializedDbs.has(db)) return;
  await db.batch(SCHEMA_STATEMENTS.map(sql => db.prepare(sql)));
  // Safe idempotent column upgrade for pre-existing production studio_accounts tables
  for (const colSql of [
    "ALTER TABLE studio_accounts ADD COLUMN initials TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE studio_accounts ADD COLUMN initials_combo TEXT NOT NULL DEFAULT 'Aurora'",
  ]) {
    try {
      await db.prepare(colSql).run();
    } catch (err) {
      if (!/duplicate column/i.test(String(err && err.message ? err.message : err))) {
        console.warn('Schema alter skipped:', err && err.message ? err.message : err);
      }
    }
  }
  initializedDbs.add(db);
}

// Keep one MemberSpark kit + agents instance per secret/issuer combo per Worker isolate
// (memberspark.js keeps its replay jti cache on the kit instance).
let cachedRuntime = null;
function runtimeFor(env, overrides = {}) {
  const secret = env.MEMBERSPARK_CLIENT_SECRET || '';
  const issuer = overrides.issuer || env.MEMBERSPARK_ISSUER || ISSUER;
  const apiBase = overrides.apiBase || env.MEMBERSPARK_API_BASE || API_BASE;
  const redirectUri = overrides.redirectUri || env.MEMBERSPARK_REDIRECT_URI || REDIRECT_URI;
  const customFetch = overrides.fetch || undefined;

  if (!customFetch && cachedRuntime && cachedRuntime.secret === secret && cachedRuntime.issuer === issuer) {
    return cachedRuntime;
  }

  const kit = createMemberSparkKit({
    clientId: PRODUCT_ID,
    clientSecret: secret,
    redirectUri,
    issuer,
    apiBase,
    ...(customFetch ? { fetch: customFetch } : {}),
  });
  const agents = createAgents(kit);
  const rt = { secret, issuer, kit, agents };
  if (!customFetch) cachedRuntime = rt;
  return rt;
}

function authOptionsFor(env, rt) {
  return {
    kit: rt.kit,
    db: env.DB,
    secret: env.APP_SECRET || '',
  };
}

function authHooksFor(env) {
  return {
    async account(identity) {
      if (!env.DB || !identity?.sub) return null;
      const existing = await env.DB
        .prepare('SELECT id, name, initials, initials_combo FROM studio_accounts WHERE sub = ?')
        .bind(identity.sub)
        .first();
      const now = new Date().toISOString();
      const initials = String(identity.initials || '').slice(0, 4);
      const combo = String(identity.initials_combo || DEFAULT_INITIALS_COMBO).slice(0, 40);
      if (existing) {
        const nextName = identity.name ? String(identity.name).slice(0, 120) : existing.name;
        const nextInit = initials || existing.initials || '';
        const nextCombo = identity.initials_combo ? combo : (existing.initials_combo || DEFAULT_INITIALS_COMBO);
        if (nextName !== existing.name || nextInit !== existing.initials || nextCombo !== existing.initials_combo) {
          await env.DB
            .prepare('UPDATE studio_accounts SET name = ?, initials = ?, initials_combo = ?, updated_at = ? WHERE id = ?')
            .bind(nextName, nextInit, nextCombo, now, existing.id)
            .run();
        }
        return existing.id;
      }
      // When applyDeletion probes with { sub } alone (no name/iss/email), do not create an account.
      if (!identity.iss && !identity.name && !identity.email) return null;
      const id = identity.sub;
      await env.DB
        .prepare('INSERT INTO studio_accounts (id, sub, name, initials, initials_combo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, identity.sub, String(identity.name || 'Creator').slice(0, 120), initials, combo, now, now)
        .run();
      return id;
    },
    async erase(accountId) {
      if (!env.DB || !accountId) return;
      await env.DB.prepare("DELETE FROM studio_comics WHERE author_sub = ? AND status != 'official'").bind(accountId).run();
      await env.DB.prepare('DELETE FROM studio_accounts WHERE id = ?').bind(accountId).run();
    },
    pages: {
      productName: 'Econ99 Comic Studio',
      homeUrl: '/studio/',
    },
  };
}

function hasBlockedLanguage(comic) {
  const texts = [comic.title || '', comic.subtitle || '', comic.articleNote || ''];
  for (const f of (comic.frames || [])) {
    for (const b of (f.bubbles || [])) texts.push(b.text || '');
  }
  const joined = texts.join('\n');
  for (const re of BLOCKED_TERMS) {
    if (re.test(joined)) return true;
  }
  return false;
}

export function validateComicPayload(body) {
  if (!body || typeof body !== 'object') return { error: 'Comic body must be a JSON object.' };
  const title = String(body.title || '').trim().slice(0, 120);
  if (!title) return { error: 'Comic title is required.' };
  const frames = body.frames;
  if (!Array.isArray(frames) || frames.length < 1 || frames.length > MAX_FRAMES) {
    return { error: `Comic must have between 1 and ${MAX_FRAMES} frames.` };
  }
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!f || typeof f !== 'object' || typeof f.scene !== 'string') {
      return { error: `Frame ${i + 1} needs a valid scene id.` };
    }
    const layers = Array.isArray(f.layers) ? f.layers : [];
    const bubbles = Array.isArray(f.bubbles) ? f.bubbles : [];
    if (layers.length > MAX_LAYERS_PER_FRAME) {
      return { error: `Frame ${i + 1} exceeds ${MAX_LAYERS_PER_FRAME} layers.` };
    }
    if (bubbles.length > MAX_BUBBLES_PER_FRAME) {
      return { error: `Frame ${i + 1} exceeds ${MAX_BUBBLES_PER_FRAME} speech bubbles.` };
    }
    for (const b of bubbles) {
      if (String(b?.text || '').length > MAX_BUBBLE_CHARS) {
        return { error: `Frame ${i + 1} has a bubble longer than ${MAX_BUBBLE_CHARS} characters.` };
      }
    }
  }
  const scriptObj = {
    version: 1,
    id: body.id ? slugify(body.id) : '',
    title,
    subtitle: String(body.subtitle || '').trim().slice(0, 200),
    articleLink: String(body.articleLink || '/explore/').startsWith('/') ? String(body.articleLink || '/explore/').slice(0, 120) : '/explore/',
    articleNote: String(body.articleNote || '').trim().slice(0, 800),
    parentId: body.parentId ? slugify(body.parentId) : null,
    frames,
  };
  const serialized = JSON.stringify(scriptObj);
  if (serialized.length > MAX_SCRIPT_BYTES) {
    return { error: `Comic script exceeds ${MAX_SCRIPT_BYTES} byte limit.` };
  }
  return { comic: scriptObj, serialized };
}

function rowToComic(row) {
  let script = {};
  try {
    script = JSON.parse(row.script_json);
  } catch (err) {
    console.error('Corrupt studio_comics.script_json for', row.id, err);
    script = { frames: [] };
  }
  return {
    ...script,
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    author: row.author_name || 'Creator',
    authorSub: row.author_sub,
    authorType: row.author_type,
    status: row.status,
    parentId: row.parent_id || null,
    articleNote: row.article_note || script.articleNote || '',
    articleLink: row.article_link || script.articleLink || '/explore/',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at || null,
  };
}

// Resolves caller identity from either MemberSpark browser session OR Bearer msk_... AI key.
async function resolveActor(request, env, rt, access = 'read') {
  const bearer = extractBearer(request);
  if (bearer) {
    const check = await rt.agents.aiKey(request, { access });
    if (check instanceof Response) return { errorResponse: check };
    return {
      actor: {
        sub: check.sub,
        name: check.keyName ? `${check.keyName} (AI)` : 'AI Agent',
        type: 'agent',
        rawKey: bearer,
        isOfficialPublisher: null, // judged live via adminKeyCheck when needed
      },
    };
  }
  if (!env.DB || !env.APP_SECRET) return { actor: null };
  const session = await currentSession(request, authOptionsFor(env, rt), env);
  if (!session) return { actor: null };
  const acct = await env.DB
    .prepare('SELECT id, sub, name, initials, initials_combo FROM studio_accounts WHERE id = ? OR sub = ?')
    .bind(session.account_id, session.sub || '')
    .first();
  const isOfficial = opsCovers(session.ops, PRODUCT_ID);
  return {
    actor: {
      sub: session.sub || session.account_id,
      name: (acct && acct.name) || 'MemberSpark Creator',
      initials: (acct && acct.initials) || '',
      initialsCombo: (acct && acct.initials_combo) || DEFAULT_INITIALS_COMBO,
      type: 'human',
      ops: session.ops || null,
      isOfficialPublisher: Boolean(isOfficial),
    },
  };
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function isOfficialPublisher(actor, rt) {
  if (!actor) return false;
  if (actor.type === 'human') return Boolean(actor.isOfficialPublisher);
  if (actor.type === 'agent' && actor.rawKey) {
    const res = await rt.agents.adminKeyCheck(actor.rawKey);
    return Boolean(res && res.admin === true);
  }
  return false;
}

export async function handleStudioAndAuth(request, env, ctx, overrides = {}) {
  const url = new URL(request.url);
  const { pathname } = url;

  // 1. MemberSpark sign-in roads (/auth/memberspark/*)
  if (pathname.startsWith('/auth/memberspark')) {
    // The product owns the post-logout landing page (app-kit handleMemberSpark returns null here).
    if (pathname === '/auth/memberspark/signed-out' || pathname === '/auth/memberspark/signed-out/') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return json({ error: 'method_not_allowed' }, 405);
      }
      return new Response(
        request.method === 'HEAD' ? null : SIGNED_OUT_HTML,
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
      );
    }
    if (!env.DB || !env.MEMBERSPARK_CLIENT_SECRET || !env.APP_SECRET) {
      return json({ error: 'auth_not_configured' }, 503);
    }
    await ensureSchema(env.DB);
    const rt = runtimeFor(env, overrides);
    const answer = await handleMemberSpark(request, env, ctx, authHooksFor(env), authOptionsFor(env, rt));
    if (answer) return answer;
    return json({ error: 'not_found' }, 404);
  }

  // 2. Certifiable Media Reader Feedback (/feedback)
  if (pathname === '/feedback') {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const svc = initServices(
      {
        product: PRODUCT_ID,
        feedback: {
          key: env.FEEDBACK_SENDER_KEY,
          ...(overrides.feedbackUrl ? { url: overrides.feedbackUrl } : {}),
        },
      },
      overrides.fetch ? { fetch: overrides.fetch } : {}
    );
    let account = undefined;
    if (env.DB && env.APP_SECRET && env.MEMBERSPARK_CLIENT_SECRET) {
      await ensureSchema(env.DB);
      const rt = runtimeFor(env, overrides);
      const { actor } = await resolveActor(request, env, rt, 'read');
      if (actor) account = { accountId: actor.sub, name: actor.name };
    }
    const page = url.searchParams.get('page') || request.headers.get('referer') || '/comics/';
    const result = await svc.feedback.submit(request, { account, extra: { page } });
    const wantsJson = (request.headers.get('accept') || '').includes('application/json');
    if (wantsJson) {
      return json(result, result.ok ? 200 : (result.status || 502));
    }
    const dest = new URL('/comics/', url.origin);
    dest.searchParams.set('feedback', result.ok ? 'sent' : 'error');
    return Response.redirect(dest.toString() + '#feedback', 303);
  }

  // 3. Studio API (/api/studio/*)
  if (!pathname.startsWith('/api/studio')) return null;

  const rt = runtimeFor(env, overrides);

  // Public asset catalog (zero DB reads)
  if (pathname === '/api/studio/catalog' && request.method === 'GET') {
    return json(studioCatalog, 200, { 'cache-control': 'public, max-age=300' });
  }

  // Plain-text AI Agent directions page
  if (pathname === '/api/studio/directions' && request.method === 'GET') {
    return rt.agents.directions(STUDIO_AGENT_LINES, 'econ99-studio-v1');
  }

  // Current user, MemberSpark header Account menu HTML, & Account page HTML
  if (pathname === '/api/studio/me' && request.method === 'GET') {
    const configured = Boolean(env.DB && env.MEMBERSPARK_CLIENT_SECRET && env.APP_SECRET);
    if (!configured) {
      return json({ apiReady: false, user: null });
    }
    await ensureSchema(env.DB);
    const { actor, errorResponse } = await resolveActor(request, env, rt, 'read');
    if (errorResponse) return errorResponse;
    let official = false;
    if (actor) {
      official = actor.type === 'human'
        ? Boolean(actor.isOfficialPublisher)
        : Boolean((await rt.agents.adminKeyCheck(actor.rawKey).catch(() => ({ admin: false }))).admin);
    }
    let headerAccountHtml = null;
    let accountPageHtml = null;
    if (actor && actor.type === 'human') {
      const letters = actor.initials || '';
      const combo = actor.initialsCombo || DEFAULT_INITIALS_COMBO;
      headerAccountHtml = accountMenuHtml({
        id: 'econ99-account',
        letters,
        combo,
        accountHref: '/account/',
        items: [
          { href: '/account/', label: 'Account' },
          { href: '/studio/', label: 'Comic Studio' },
        ],
        prefix: 'hdr',
      });
      accountPageHtml =
        `<div class="comic-companion account-card">` +
        `<div class="account-card-head">` +
        `<span class="account-avatar">${initialsSvg(combo, letters, 'acct', actor.name)}</span>` +
        `<div><h2>${escHtml(actor.name)}</h2>` +
        (official
          ? `<p><span class="studio-official-pill">Official No Charge Publisher</span></p>`
          : `<p>MemberSpark contributor — create drafts, remix comics, and submit strips for official review.</p>`) +
        `</div></div>` +
        `<div class="studio-btn-row">` +
        `<a class="btn primary" href="/studio/">Open Comic Studio</a>` +
        `<a class="btn ghost" href="/comics/">View Comics</a>` +
        `<a class="btn ghost" href="/api/studio/directions">AI Agent Directions</a>` +
        `</div>` +
        `<div class="account-signout-foot">${signOutHtml({ action: '/auth/memberspark/sign-out' })}</div>` +
        `</div>`;
    }
    return json({
      apiReady: true,
      user: actor ? { sub: actor.sub, name: actor.name, initials: actor.initials || '', initialsCombo: actor.initialsCombo || DEFAULT_INITIALS_COMBO, type: actor.type, isOfficialPublisher: official } : null,
      headerAccountHtml,
      accountPageHtml,
      reservedOfficialIds: [...RESERVED_OFFICIAL_IDS],
      authUrls: {
        signIn: '/auth/memberspark/sign-in',
        signOut: '/auth/memberspark/sign-out',
      },
    });
  }

  if (!env.DB) return json({ error: 'database_unavailable' }, 503);
  await ensureSchema(env.DB);

  // List comics: GET /api/studio/comics?scope=official|mine|submitted|all-drafts
  if (pathname === '/api/studio/comics' && request.method === 'GET') {
    const scope = url.searchParams.get('scope') || 'official';
    if (scope === 'official') {
      const { results } = await env.DB
        .prepare("SELECT * FROM studio_comics WHERE status = 'official' ORDER BY published_at DESC, updated_at DESC LIMIT 100")
        .all();
      return json({ comics: (results || []).map(rowToComic) });
    }
    const { actor, errorResponse } = await resolveActor(request, env, rt, 'read');
    if (errorResponse) return errorResponse;
    if (!actor) return json({ error: 'unauthorized', reason: 'Sign in or pass a valid MemberSpark AI key.' }, 401);

    if (scope === 'mine') {
      const { results } = await env.DB
        .prepare('SELECT * FROM studio_comics WHERE author_sub = ? ORDER BY updated_at DESC LIMIT 250')
        .bind(actor.sub)
        .all();
      return json({ comics: (results || []).map(rowToComic) });
    }

    if (scope === 'submitted' || scope === 'all-drafts') {
      const official = await isOfficialPublisher(actor, rt);
      if (!official) return json({ error: 'forbidden', reason: 'Official publisher standing required.' }, 403);
      const sql = scope === 'submitted'
        ? "SELECT * FROM studio_comics WHERE status = 'submitted' ORDER BY updated_at DESC LIMIT 200"
        : 'SELECT * FROM studio_comics ORDER BY updated_at DESC LIMIT 250';
      const { results } = await env.DB.prepare(sql).all();
      return json({ comics: (results || []).map(rowToComic) });
    }

    return json({ error: 'invalid_scope' }, 400);
  }

  // Create or update a draft: POST /api/studio/comics
  if (pathname === '/api/studio/comics' && request.method === 'POST') {
    const { actor, errorResponse } = await resolveActor(request, env, rt, 'write');
    if (errorResponse) return errorResponse;
    if (!actor) return json({ error: 'unauthorized', reason: 'Sign in or pass a write AI key to save drafts.' }, 401);

    let body = null;
    try {
      body = await request.json();
    } catch (err) {
      return json({ error: 'invalid_json', reason: err.message }, 400);
    }

    const validated = validateComicPayload(body);
    if (validated.error) return json({ error: 'invalid_comic', reason: validated.error }, 400);

    const { comic, serialized } = validated;
    const now = new Date().toISOString();
    const requestedId = comic.id || `${slugify(comic.title)}-${crypto.randomUUID().slice(0, 6)}`;

    const existing = await env.DB
      .prepare('SELECT * FROM studio_comics WHERE id = ?')
      .bind(requestedId)
      .first();

    const callerIsOfficial = await isOfficialPublisher(actor, rt);

    // Strictly lock built-in official IDs and any published official comic to Official Publishers only!
    if ((RESERVED_OFFICIAL_IDS.has(requestedId) || (existing && existing.status === 'official')) && !callerIsOfficial) {
      return json({
        error: 'official_comic_locked',
        reason: 'Only an Official No Charge Publisher can edit official comics. Remix into a new draft instead.',
      }, 403);
    }

    if (existing) {
      if (existing.author_sub !== actor.sub && !callerIsOfficial) {
        return json({ error: 'forbidden', reason: 'You can only edit your own drafts. Fork/remix to create a copy.' }, 403);
      }
      if (existing.status === 'official' && hasBlockedLanguage(comic)) {
        return json({ error: 'blocked_content', reason: 'Comic text contains a blocked hate phrase or slur.' }, 422);
      }
      await env.DB
        .prepare('UPDATE studio_comics SET title = ?, subtitle = ?, script_json = ?, article_note = ?, article_link = ?, updated_at = ? WHERE id = ?')
        .bind(comic.title, comic.subtitle, serialized, comic.articleNote, comic.articleLink, now, existing.id)
        .run();
      const updated = await env.DB.prepare('SELECT * FROM studio_comics WHERE id = ?').bind(existing.id).first();
      return json({ comic: rowToComic(updated), id: existing.id });
    }

    // Enforce per-author draft cap
    const countRow = await env.DB
      .prepare('SELECT COUNT(*) AS n FROM studio_comics WHERE author_sub = ?')
      .bind(actor.sub)
      .first();
    if (Number(countRow?.n || 0) >= MAX_DRAFTS_PER_AUTHOR) {
      return json({ error: 'draft_limit', reason: `Up to ${MAX_DRAFTS_PER_AUTHOR} drafts per account.` }, 429);
    }

    const slug = `${slugify(comic.title)}-${crypto.randomUUID().slice(0, 6)}`;
    const id = requestedId;
    // Built-in official strips stay live ('official') on their very first D1 edit by an Official Publisher
    // so saving updates /comics/ right away instead of demoting the strip to a draft.
    const initialStatus = (callerIsOfficial && RESERVED_OFFICIAL_IDS.has(id)) ? 'official' : 'draft';
    if (initialStatus === 'official' && hasBlockedLanguage(comic)) {
      return json({ error: 'blocked_content', reason: 'Comic text contains a blocked hate phrase or slur.' }, 422);
    }
    const publishedAt = initialStatus === 'official' ? now : null;
    await env.DB
      .prepare(
        `INSERT INTO studio_comics
         (id, slug, author_sub, author_name, author_type, status, title, subtitle, parent_id, script_json, article_note, article_link, created_at, updated_at, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id, slug, actor.sub, actor.name, actor.type, initialStatus,
        comic.title, comic.subtitle, comic.parentId, serialized,
        comic.articleNote, comic.articleLink, now, now, publishedAt
      )
      .run();
    const created = await env.DB.prepare('SELECT * FROM studio_comics WHERE id = ?').bind(id).first();
    return json({ comic: rowToComic(created), id }, 201);
  }

  // Publish / Submit / Moderate: POST /api/studio/comics/:id/publish
  const pubMatch = pathname.match(/^\/api\/studio\/comics\/([a-z0-9-]+)\/publish$/i);
  if (pubMatch && request.method === 'POST') {
    const id = pubMatch[1];
    const { actor, errorResponse } = await resolveActor(request, env, rt, 'write');
    if (errorResponse) return errorResponse;
    if (!actor) return json({ error: 'unauthorized' }, 401);

    const row = await env.DB.prepare('SELECT * FROM studio_comics WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'not_found' }, 404);

    let body = {};
    try {
      body = await request.json();
    } catch (err) {
      return json({ error: 'invalid_json', reason: err.message }, 400);
    }
    const target = String(body.target || '').toLowerCase();
    if (!['official', 'submitted', 'draft', 'hidden'].includes(target)) {
      return json({ error: 'invalid_target', reason: 'target must be official, submitted, draft, or hidden.' }, 400);
    }

    const official = await isOfficialPublisher(actor, rt);
    const isOwner = row.author_sub === actor.sub;

    if (target === 'official' || target === 'hidden') {
      if (!official) {
        return json({ error: 'forbidden', reason: 'Official publisher standing (econ99 ops) is required.' }, 403);
      }
    } else if (!isOwner && !official) {
      return json({ error: 'forbidden', reason: 'Only the author or an official publisher can change this draft.' }, 403);
    }

    if (target === 'submitted' || target === 'official') {
      const parsed = rowToComic(row);
      if (hasBlockedLanguage(parsed)) {
        return json({ error: 'blocked_content', reason: 'Comic text contains a blocked hate phrase or slur.' }, 422);
      }
    }

    const now = new Date().toISOString();
    const pubAt = target === 'official' ? (row.published_at || now) : row.published_at;
    await env.DB
      .prepare('UPDATE studio_comics SET status = ?, published_at = ?, updated_at = ? WHERE id = ?')
      .bind(target, pubAt, now, id)
      .run();
    const updated = await env.DB.prepare('SELECT * FROM studio_comics WHERE id = ?').bind(id).first();
    return json({ comic: rowToComic(updated) });
  }

  // Single comic GET / DELETE: /api/studio/comics/:id
  const itemMatch = pathname.match(/^\/api\/studio\/comics\/([a-z0-9-]+)$/i);
  if (itemMatch) {
    const id = itemMatch[1];
    const row = await env.DB.prepare('SELECT * FROM studio_comics WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'not_found' }, 404);

    if (request.method === 'GET') {
      if (row.status === 'official') return json({ comic: rowToComic(row) });
      const { actor, errorResponse } = await resolveActor(request, env, rt, 'read');
      if (errorResponse) return errorResponse;
      if (!actor) return json({ error: 'unauthorized' }, 401);
      if (row.author_sub !== actor.sub && !(await isOfficialPublisher(actor, rt))) {
        return json({ error: 'forbidden' }, 403);
      }
      return json({ comic: rowToComic(row) });
    }

    if (request.method === 'DELETE') {
      const { actor, errorResponse } = await resolveActor(request, env, rt, 'write');
      if (errorResponse) return errorResponse;
      if (!actor) return json({ error: 'unauthorized' }, 401);
      if (row.author_sub !== actor.sub && !(await isOfficialPublisher(actor, rt))) {
        return json({ error: 'forbidden' }, 403);
      }
      await env.DB.prepare('DELETE FROM studio_comics WHERE id = ?').bind(id).run();
      return json({ deleted: true, id });
    }
  }

  return json({ error: 'not_found' }, 404);
}
