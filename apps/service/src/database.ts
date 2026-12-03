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
    close: () => database.close(),
  }
}
