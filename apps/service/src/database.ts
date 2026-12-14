import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDatabase(storageRoot: string) {
  mkdirSync(storageRoot, { recursive: true, mode: 0o700 })
  const filename = path.join(storageRoot, 'northframe.db')
  const database = new DatabaseSync(filename)
  try { chmodSync(filename, 0o600) } catch { /* Filesystem ACLs apply on Windows. */ }

  database.exec('PRAGMA foreign_keys = ON')
  database.exec('PRAGMA journal_mode = WAL')
  database.exec('PRAGMA synchronous = NORMAL')
  database.exec('PRAGMA busy_timeout = 5000')
  database.exec(`
    CREATE TABLE IF NOT EXISTS article_views (
      slug TEXT PRIMARY KEY,
      views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
      updated_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY,
      token_hash TEXT UNIQUE NOT NULL,
      csrf_hash TEXT NOT NULL,
      username TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      idle_expires_at TEXT NOT NULL,
      absolute_expires_at TEXT NOT NULL,
      revoked_at TEXT
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_admin_sessions_username
      ON admin_sessions(username);
    CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry
      ON admin_sessions(idle_expires_at, absolute_expires_at);

    CREATE TABLE IF NOT EXISTS admin_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS admin_account (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      username TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS article_grants (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      password_digest TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_article_grants_slug
      ON article_grants(slug);
    CREATE INDEX IF NOT EXISTS idx_article_grants_expiry
      ON article_grants(expires_at);
  `)

  const recordStatement = database.prepare(`
    INSERT INTO article_views (slug, views, updated_at)
    VALUES (?, 1, ?)
    ON CONFLICT(slug) DO UPDATE SET
      views = views + 1,
      updated_at = excluded.updated_at
    RETURNING views
  `)
  const getStatement = database.prepare('SELECT views FROM article_views WHERE slug = ?')
  const listViewsStatement = database.prepare(
    'SELECT slug, views, updated_at FROM article_views ORDER BY views DESC, slug ASC LIMIT ?',
  )
  const createSessionStatement = database.prepare(`
    INSERT INTO admin_sessions (
      token_hash, csrf_hash, username, created_at, last_seen_at,
      idle_expires_at, absolute_expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
  const findSessionStatement = database.prepare(`
    SELECT id, username, csrf_hash, created_at, last_seen_at
    FROM admin_sessions
    WHERE token_hash = ? AND revoked_at IS NULL
      AND idle_expires_at > ? AND absolute_expires_at > ?
  `)
  const touchSessionStatement = database.prepare(`
    UPDATE admin_sessions SET last_seen_at = ?, idle_expires_at = ? WHERE id = ?
  `)
  const revokeSessionStatement = database.prepare(`
    UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL
  `)
  const deleteExpiredStatement = database.prepare(`
    DELETE FROM admin_sessions WHERE idle_expires_at <= ? OR absolute_expires_at <= ? OR revoked_at IS NOT NULL
  `)
  const pruneSessionsStatement = database.prepare(`
    DELETE FROM admin_sessions WHERE username = ? AND id NOT IN (
      SELECT id FROM admin_sessions WHERE username = ?
      ORDER BY created_at DESC, id DESC LIMIT 5
    )
  `)
  const revokeAllSessionsStatement = database.prepare(`
    UPDATE admin_sessions SET revoked_at = ? WHERE revoked_at IS NULL
  `)
  const getMetadataStatement = database.prepare('SELECT value FROM admin_metadata WHERE key = ?')
  const createGrantStatement = database.prepare(`
    INSERT INTO article_grants (slug, token_hash, password_digest, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `)
  const findGrantStatement = database.prepare(`
    SELECT id, slug, password_digest, expires_at FROM article_grants
    WHERE token_hash = ? AND expires_at > ?
  `)
  const revokeGrantsStatement = database.prepare('DELETE FROM article_grants WHERE slug = ?')
  const pruneGrantsStatement = database.prepare(`
    DELETE FROM article_grants WHERE slug = ? AND id NOT IN (
      SELECT id FROM article_grants WHERE slug = ? ORDER BY id DESC LIMIT 50
    )
  `)
  const deleteExpiredGrantsStatement = database.prepare('DELETE FROM article_grants WHERE expires_at <= ?')
  const setMetadataStatement = database.prepare(`
    INSERT INTO admin_metadata (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `)
  const getAdminAccountStatement = database.prepare(
    'SELECT username, password_hash, updated_at FROM admin_account WHERE id = 1',
  )
  const setAdminAccountStatement = database.prepare(`
    INSERT INTO admin_account (id, username, password_hash, updated_at)
    VALUES (1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      username = excluded.username,
      password_hash = excluded.password_hash,
      updated_at = excluded.updated_at
  `)
  const clearAdminAccountStatement = database.prepare('DELETE FROM admin_account WHERE id = 1')

  function recordView(slug: string) {
    database.exec('BEGIN IMMEDIATE')
    try {
      const row = recordStatement.get(slug, new Date().toISOString()) as { views: number }
      database.exec('COMMIT')
      return row.views
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
  }

  return {
    recordView,
    getViews: (slug: string) => {
      const row = getStatement.get(slug) as { views: number } | undefined
      return row?.views ?? 0
    },
    listViews: (limit = 1000) =>
      listViewsStatement.all(limit) as Array<{ slug: string; views: number; updated_at: string }>,
    createSession: (input: {
      tokenHash: string
      csrfHash: string
      username: string
      createdAt: string
      idleExpiresAt: string
      absoluteExpiresAt: string
    }) => {
      const result = createSessionStatement.run(
        input.tokenHash,
        input.csrfHash,
        input.username,
        input.createdAt,
        input.createdAt,
        input.idleExpiresAt,
        input.absoluteExpiresAt,
      )
      return Number(result.lastInsertRowid)
    },
    findSession: (tokenHash: string, now: string) =>
      findSessionStatement.get(tokenHash, now, now) as {
        id: number
        username: string
        csrf_hash: string
        created_at: string
        last_seen_at: string
      } | undefined,
    touchSession: (id: number, lastSeenAt: string, idleExpiresAt: string) => {
      touchSessionStatement.run(lastSeenAt, idleExpiresAt, id)
    },
    revokeSession: (tokenHash: string, revokedAt: string) => {
      revokeSessionStatement.run(revokedAt, tokenHash)
    },
    deleteExpiredSessions: (now: string) => {
      deleteExpiredStatement.run(now, now)
    },
    pruneSessions: (username: string) => {
      pruneSessionsStatement.run(username, username)
    },
    revokeAllSessions: (revokedAt: string) => {
      revokeAllSessionsStatement.run(revokedAt)
    },
    getMetadata: (key: string) => {
      const row = getMetadataStatement.get(key) as { value: string } | undefined
      return row?.value
    },
    setMetadata: (key: string, value: string) => {
      setMetadataStatement.run(key, value)
    },
    getAdminAccount: () => getAdminAccountStatement.get() as {
      username: string
      password_hash: string
      updated_at: string
    } | undefined,
    setAdminAccount: (input: { username: string; passwordHash: string; updatedAt: string }) => {
      setAdminAccountStatement.run(input.username, input.passwordHash, input.updatedAt)
    },
    clearAdminAccount: () => {
      clearAdminAccountStatement.run()
    },
    createGrant: (input: { slug: string; tokenHash: string; passwordDigest: string; createdAt: string; expiresAt: string }) => {
      createGrantStatement.run(input.slug, input.tokenHash, input.passwordDigest, input.createdAt, input.expiresAt)
    },
    findGrant: (tokenHash: string, now: string) =>
      findGrantStatement.get(tokenHash, now) as { id: number; slug: string; password_digest: string; expires_at: string } | undefined,
    revokeGrants: (slug: string) => {
      revokeGrantsStatement.run(slug)
    },
    pruneGrants: (slug: string) => {
      pruneGrantsStatement.run(slug, slug)
    },
    deleteExpiredGrants: (now: string) => {
      deleteExpiredGrantsStatement.run(now)
    },
    close: () => database.close(),
  }
}
