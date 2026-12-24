-- Open Source Comics Studio tables for Econ99 (quiet-day writes: 0).
CREATE TABLE IF NOT EXISTS studio_accounts (
  id TEXT PRIMARY KEY,
  sub TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_comics (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  author_sub TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  author_type TEXT NOT NULL DEFAULT 'human',
  status TEXT NOT NULL DEFAULT 'draft',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  parent_id TEXT,
  script_json TEXT NOT NULL,
  article_note TEXT NOT NULL DEFAULT '',
  article_link TEXT NOT NULL DEFAULT '/explore/',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_studio_comics_author
  ON studio_comics (author_sub, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_studio_comics_status
  ON studio_comics (status, published_at DESC, updated_at DESC);
