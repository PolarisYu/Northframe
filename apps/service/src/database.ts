import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function openDatabase(storageRoot: string) {
  mkdirSync(storageRoot, { recursive: true, mode: 0o700 })
  const filename = path.join(storageRoot, 'northframe.db')
  const database = new DatabaseSync(filename)
  try { chmodSync(storageRoot, 0o700) } catch { /* Filesystem ACLs apply on Windows. */ }
  const restrictModes = () => {
    try {
      for (const file of [filename, `${filename}-wal`, `${filename}-shm`]) {
        try { chmodSync(file, 0o600) } catch { /* WAL/SHM may not exist yet. */ }
      }
    } catch { /* Filesystem ACLs apply on Windows. */ }
  }
  restrictModes()

  database.exec('PRAGMA foreign_keys = ON')
  database.exec('PRAGMA journal_mode = WAL')
  database.exec('PRAGMA synchronous = NORMAL')
  database.exec('PRAGMA busy_timeout = 5000')
  restrictModes()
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
      auth_method TEXT NOT NULL DEFAULT 'password',
      user_agent TEXT NOT NULL DEFAULT '',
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

    CREATE TABLE IF NOT EXISTS admin_totp (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      secret TEXT NOT NULL,
      pending_secret TEXT,
      confirmed_at TEXT,
      last_used_step INTEGER,
      updated_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS admin_recovery_codes (
      id INTEGER PRIMARY KEY,
      code_hash TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      used_at TEXT
    ) STRICT;

    CREATE TABLE IF NOT EXISTS admin_passkeys (
      id INTEGER PRIMARY KEY,
      credential_id TEXT UNIQUE NOT NULL,
      public_key TEXT NOT NULL,
      algorithm INTEGER NOT NULL,
      sign_count INTEGER NOT NULL DEFAULT 0,
      transports TEXT NOT NULL DEFAULT '',
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    ) STRICT;

    CREATE TABLE IF NOT EXISTS auth_challenges (
      id INTEGER PRIMARY KEY,
      token_hash TEXT UNIQUE NOT NULL,
      kind TEXT NOT NULL,
      username TEXT NOT NULL,
      payload TEXT NOT NULL DEFAULT '{}',
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry
      ON auth_challenges(expires_at);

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

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY,
      page TEXT NOT NULL,
      parent_id INTEGER REFERENCES comments(id) ON DELETE SET NULL,
      author TEXT NOT NULL,
      website TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_comments_page_status
      ON comments(page, status, created_at);
    CREATE INDEX IF NOT EXISTS idx_comments_status_created
      ON comments(status, created_at);

    CREATE TABLE IF NOT EXISTS comment_blocklist (
      term TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_audit_log_created
      ON audit_log(created_at, id);

    CREATE TABLE IF NOT EXISTS mcp_tokens (
      id INTEGER PRIMARY KEY,
      token_id TEXT UNIQUE NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      scopes TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_used_at TEXT,
      revoked_at TEXT
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_mcp_tokens_expiry
      ON mcp_tokens(expires_at);

    CREATE TABLE IF NOT EXISTS mcp_approvals (
      id INTEGER PRIMARY KEY,
      token_id TEXT NOT NULL REFERENCES mcp_tokens(token_id),
      action TEXT NOT NULL CHECK (action IN ('publish:run', 'release:rollback')),
      target TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'executed', 'failed')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT,
      executed_at TEXT
    ) STRICT;

    CREATE INDEX IF NOT EXISTS idx_mcp_approvals_status
      ON mcp_approvals(status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_mcp_approvals_token
      ON mcp_approvals(token_id, created_at);
  `)

  // Existing installations created before MFA/session metadata were added need
  // additive columns; SQLite cannot add them in the CREATE IF NOT EXISTS above.
  const sessionColumns = database.prepare('PRAGMA table_info(admin_sessions)').all() as Array<{ name: string }>
  if (!sessionColumns.some((column) => column.name === 'auth_method')) {
    database.exec("ALTER TABLE admin_sessions ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'password'")
  }
  if (!sessionColumns.some((column) => column.name === 'user_agent')) {
    database.exec("ALTER TABLE admin_sessions ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''")
  }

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
      token_hash, csrf_hash, username, auth_method, user_agent, created_at, last_seen_at,
      idle_expires_at, absolute_expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const findSessionStatement = database.prepare(`
    SELECT id, username, auth_method, user_agent, csrf_hash, created_at, last_seen_at,
      idle_expires_at, absolute_expires_at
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
  const revokeSessionByIdStatement = database.prepare(`
    UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND username = ? AND revoked_at IS NULL
  `)
  const revokeOtherSessionsStatement = database.prepare(`
    UPDATE admin_sessions SET revoked_at = ? WHERE username = ? AND token_hash <> ? AND revoked_at IS NULL
  `)
  const listSessionsStatement = database.prepare(`
    SELECT id, username, auth_method, user_agent, created_at, last_seen_at, idle_expires_at, absolute_expires_at
    FROM admin_sessions
    WHERE username = ? AND revoked_at IS NULL AND idle_expires_at > ? AND absolute_expires_at > ?
    ORDER BY last_seen_at DESC, id DESC
    LIMIT 50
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
  const getTotpStatement = database.prepare(
    'SELECT secret, pending_secret, confirmed_at, last_used_step, updated_at FROM admin_totp WHERE id = 1',
  )
  const setTotpPendingStatement = database.prepare(`
    INSERT INTO admin_totp (id, secret, pending_secret, confirmed_at, last_used_step, updated_at)
    VALUES (1, '', ?, NULL, NULL, ?)
    ON CONFLICT(id) DO UPDATE SET pending_secret = excluded.pending_secret, updated_at = excluded.updated_at
    WHERE admin_totp.confirmed_at IS NULL
  `)
  const confirmTotpStatement = database.prepare(`
    UPDATE admin_totp
    SET secret = pending_secret, pending_secret = NULL, confirmed_at = ?, last_used_step = ?, updated_at = ?
    WHERE id = 1 AND pending_secret IS NOT NULL AND confirmed_at IS NULL
  `)
  const recordTotpStepStatement = database.prepare(`
    UPDATE admin_totp SET last_used_step = ?, updated_at = ? WHERE id = 1 AND confirmed_at IS NOT NULL
  `)
  const deleteTotpStatement = database.prepare('DELETE FROM admin_totp WHERE id = 1')
  const deleteRecoveryCodesStatement = database.prepare('DELETE FROM admin_recovery_codes')
  const insertRecoveryCodeStatement = database.prepare(`
    INSERT INTO admin_recovery_codes (code_hash, created_at) VALUES (?, ?)
  `)
  const countRecoveryCodesStatement = database.prepare(
    'SELECT COUNT(*) AS count FROM admin_recovery_codes WHERE used_at IS NULL',
  )
  const countAllRecoveryCodesStatement = database.prepare('SELECT COUNT(*) AS count FROM admin_recovery_codes')
  const consumeRecoveryCodeStatement = database.prepare(`
    UPDATE admin_recovery_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL
  `)
  const insertPasskeyStatement = database.prepare(`
    INSERT INTO admin_passkeys (
      credential_id, public_key, algorithm, sign_count, transports, label, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `)
  const listPasskeysStatement = database.prepare(`
    SELECT id, credential_id, public_key, algorithm, sign_count, transports, label, created_at, last_used_at
    FROM admin_passkeys ORDER BY created_at ASC, id ASC
  `)
  const getPasskeyByCredentialStatement = database.prepare(`
    SELECT id, credential_id, public_key, algorithm, sign_count, transports, label, created_at, last_used_at
    FROM admin_passkeys WHERE credential_id = ?
  `)
  const touchPasskeyStatement = database.prepare(`
    UPDATE admin_passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?
  `)
  const deletePasskeyStatement = database.prepare('DELETE FROM admin_passkeys WHERE id = ?')
  const insertChallengeStatement = database.prepare(`
    INSERT INTO auth_challenges (token_hash, kind, username, payload, attempts, created_at, expires_at)
    VALUES (?, ?, ?, ?, 0, ?, ?)
  `)
  const findChallengeStatement = database.prepare(`
    SELECT id, token_hash, kind, username, payload, attempts, created_at, expires_at
    FROM auth_challenges
    WHERE token_hash = ? AND kind = ? AND expires_at > ?
  `)
  const incrementChallengeAttemptsStatement = database.prepare(`
    UPDATE auth_challenges SET attempts = attempts + 1 WHERE token_hash = ? RETURNING attempts
  `)
  const deleteChallengeStatement = database.prepare('DELETE FROM auth_challenges WHERE token_hash = ?')
  const deleteExpiredChallengesStatement = database.prepare('DELETE FROM auth_challenges WHERE expires_at <= ?')
  const clearAllChallengesStatement = database.prepare('DELETE FROM auth_challenges')
  const clearAuthFactorTables = () => {
    deleteTotpStatement.run()
    deleteRecoveryCodesStatement.run()
    database.prepare('DELETE FROM admin_passkeys').run()
    clearAllChallengesStatement.run()
  }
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
  const deleteMetadataStatement = database.prepare('DELETE FROM admin_metadata WHERE key = ?')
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
  const insertCommentStatement = database.prepare(`
    INSERT INTO comments (page, parent_id, author, website, body, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `)
  const listApprovedCommentsStatement = database.prepare(`
    SELECT id, page, parent_id, author, website, body, created_at
    FROM comments
    WHERE page = ? AND status = 'approved'
    ORDER BY created_at ASC, id ASC
    LIMIT 500
  `)
  const getCommentStatement = database.prepare(`
    SELECT id, page, parent_id, author, website, body, status, created_at, reviewed_at
    FROM comments WHERE id = ?
  `)
  const listCommentsStatement = database.prepare(`
    SELECT id, page, parent_id, author, website, body, status, created_at, reviewed_at
    FROM comments
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `)
  const listCommentsByStatusStatement = database.prepare(`
    SELECT id, page, parent_id, author, website, body, status, created_at, reviewed_at
    FROM comments
    WHERE status = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `)
  const listCommentsByPageStatement = database.prepare(`
    SELECT id, page, parent_id, author, website, body, status, created_at, reviewed_at
    FROM comments
    WHERE page = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `)
  const listCommentsByStatusAndPageStatement = database.prepare(`
    SELECT id, page, parent_id, author, website, body, status, created_at, reviewed_at
    FROM comments
    WHERE status = ? AND page = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `)
  const countCommentsStatement = database.prepare('SELECT COUNT(*) AS count FROM comments')
  const countCommentsByStatusStatement = database.prepare('SELECT COUNT(*) AS count FROM comments WHERE status = ?')
  const countCommentsByPageStatement = database.prepare('SELECT COUNT(*) AS count FROM comments WHERE page = ?')
  const countCommentsByStatusAndPageStatement = database.prepare(
    'SELECT COUNT(*) AS count FROM comments WHERE status = ? AND page = ?',
  )
  const commentCountsStatement = database.prepare(
    'SELECT status, COUNT(*) AS count FROM comments GROUP BY status',
  )
  const updateCommentStatusStatement = database.prepare(
    'UPDATE comments SET status = ?, reviewed_at = ? WHERE id = ?',
  )
  const deleteCommentStatement = database.prepare('DELETE FROM comments WHERE id = ?')
  const listBlocklistStatement = database.prepare(
    'SELECT term FROM comment_blocklist ORDER BY term ASC',
  )
  const insertBlocklistStatement = database.prepare(
    'INSERT INTO comment_blocklist (term, created_at) VALUES (?, ?) ON CONFLICT(term) DO NOTHING',
  )
  const clearBlocklistStatement = database.prepare('DELETE FROM comment_blocklist')
  const insertAuditStatement = database.prepare(`
    INSERT INTO audit_log (actor, action, target, created_at)
    VALUES (?, ?, ?, ?)
  `)
  const pruneAuditStatement = database.prepare(`
    DELETE FROM audit_log WHERE id NOT IN (
      SELECT id FROM audit_log ORDER BY id DESC LIMIT 5000
    )
  `)
  const listAuditStatement = database.prepare(`
    SELECT id, actor, action, target, created_at
    FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?
  `)
  const listAuditByActionStatement = database.prepare(`
    SELECT id, actor, action, target, created_at
    FROM audit_log WHERE action = ? ORDER BY id DESC LIMIT ? OFFSET ?
  `)
  const countAuditStatement = database.prepare('SELECT COUNT(*) AS count FROM audit_log')
  const countAuditByActionStatement = database.prepare(
    'SELECT COUNT(*) AS count FROM audit_log WHERE action = ?',
  )
  const insertMcpTokenStatement = database.prepare(`
    INSERT INTO mcp_tokens (
      token_id, token_hash, label, scopes, created_by, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `)
  const listMcpTokensStatement = database.prepare(`
    SELECT id, token_id, label, scopes, created_by, created_at, expires_at, last_used_at, revoked_at
    FROM mcp_tokens
    ORDER BY created_at DESC, id DESC
    LIMIT 200
  `)
  const findMcpTokenStatement = database.prepare(`
    SELECT id, token_id, token_hash, label, scopes, created_by, created_at, expires_at, last_used_at, revoked_at
    FROM mcp_tokens
    WHERE token_id = ?
  `)
  const revokeMcpTokenStatement = database.prepare(`
    UPDATE mcp_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL
  `)
  const touchMcpTokenStatement = database.prepare(`
    UPDATE mcp_tokens SET last_used_at = ? WHERE id = ? AND revoked_at IS NULL
  `)
  const insertMcpApprovalStatement = database.prepare(`
    INSERT INTO mcp_approvals (token_id, action, target, status, created_at, expires_at)
    VALUES (?, ?, ?, 'pending', ?, ?)
    RETURNING id
  `)
  const listMcpApprovalsStatement = database.prepare(`
    SELECT a.id, a.token_id, t.label AS token_label, a.action, a.target, a.status,
      a.created_at, a.expires_at, a.decided_at, a.decided_by, a.executed_at
    FROM mcp_approvals a
    LEFT JOIN mcp_tokens t ON t.token_id = a.token_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 200
  `)
  const getMcpApprovalStatement = database.prepare(`
    SELECT a.id, a.token_id, t.label AS token_label, a.action, a.target, a.status,
      a.created_at, a.expires_at, a.decided_at, a.decided_by, a.executed_at
    FROM mcp_approvals a
    LEFT JOIN mcp_tokens t ON t.token_id = a.token_id
    WHERE a.id = ?
  `)
  const countPendingMcpApprovalsStatement = database.prepare(`
    SELECT COUNT(*) AS count FROM mcp_approvals
    WHERE token_id = ? AND status = 'pending' AND expires_at > ?
  `)
  const claimMcpApprovalStatement = database.prepare(`
    UPDATE mcp_approvals
    SET status = 'approved', decided_at = ?, decided_by = ?
    WHERE id = ? AND status = 'pending' AND expires_at > ?
      AND EXISTS (
        SELECT 1 FROM mcp_tokens t
        WHERE t.token_id = mcp_approvals.token_id
          AND t.revoked_at IS NULL
          AND t.expires_at > ?
      )
  `)
  const finishMcpApprovalStatement = database.prepare(`
    UPDATE mcp_approvals SET status = ?, executed_at = ?
    WHERE id = ? AND status = 'approved'
  `)
  const rejectMcpApprovalStatement = database.prepare(`
    UPDATE mcp_approvals
    SET status = 'rejected', decided_at = ?, decided_by = ?
    WHERE id = ? AND status = 'pending'
  `)
  const cancelPendingMcpApprovalsStatement = database.prepare(`
    UPDATE mcp_approvals
    SET status = CASE WHEN expires_at <= ? THEN 'expired' ELSE 'rejected' END,
        decided_at = ?, decided_by = 'token-revoked'
    WHERE token_id = (SELECT token_id FROM mcp_tokens WHERE id = ?)
      AND status = 'pending'
  `)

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
      authMethod: string
      userAgent: string
      createdAt: string
      idleExpiresAt: string
      absoluteExpiresAt: string
    }) => {
      const result = createSessionStatement.run(
        input.tokenHash,
        input.csrfHash,
        input.username,
        input.authMethod.slice(0, 32),
        input.userAgent.slice(0, 200),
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
        auth_method: string
        user_agent: string
        csrf_hash: string
        created_at: string
        last_seen_at: string
        idle_expires_at: string
        absolute_expires_at: string
      } | undefined,
    touchSession: (id: number, lastSeenAt: string, idleExpiresAt: string) => {
      touchSessionStatement.run(lastSeenAt, idleExpiresAt, id)
    },
    revokeSession: (tokenHash: string, revokedAt: string) => {
      revokeSessionStatement.run(revokedAt, tokenHash)
    },
    revokeSessionById: (id: number, username: string, revokedAt: string) =>
      Number(revokeSessionByIdStatement.run(revokedAt, id, username).changes),
    revokeOtherSessions: (username: string, keepTokenHash: string, revokedAt: string) =>
      Number(revokeOtherSessionsStatement.run(revokedAt, username, keepTokenHash).changes),
    listSessions: (username: string, now: string) =>
      listSessionsStatement.all(username, now, now) as Array<{
        id: number
        username: string
        auth_method: string
        user_agent: string
        created_at: string
        last_seen_at: string
        idle_expires_at: string
        absolute_expires_at: string
      }>,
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
    deleteMetadata: (key: string) => {
      deleteMetadataStatement.run(key)
    },
    getTotp: () => getTotpStatement.get() as {
      secret: string
      pending_secret: string | null
      confirmed_at: string | null
      last_used_step: number | null
      updated_at: string
    } | undefined,
    setTotpPending: (secret: string, updatedAt: string) =>
      Number(setTotpPendingStatement.run(secret, updatedAt).changes),
    confirmTotp: (confirmedAt: string, step: number, updatedAt: string) =>
      Number(confirmTotpStatement.run(confirmedAt, step, updatedAt).changes),
    recordTotpStep: (step: number, updatedAt: string) => {
      recordTotpStepStatement.run(step, updatedAt)
    },
    deleteTotp: () => {
      deleteTotpStatement.run()
    },
    replaceRecoveryCodes: (hashes: string[], createdAt: string) => {
      database.exec('BEGIN IMMEDIATE')
      try {
        deleteRecoveryCodesStatement.run()
        for (const hash of hashes) insertRecoveryCodeStatement.run(hash, createdAt)
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
    countRecoveryCodes: () =>
      (countRecoveryCodesStatement.get() as { count: number }).count,
    countAllRecoveryCodes: () =>
      (countAllRecoveryCodesStatement.get() as { count: number }).count,
    consumeRecoveryCode: (codeHash: string, usedAt: string) =>
      Number(consumeRecoveryCodeStatement.run(usedAt, codeHash).changes),
    addPasskey: (input: {
      credentialId: string
      publicKey: string
      algorithm: number
      signCount: number
      transports: string
      label: string
      createdAt: string
    }) => {
      const row = insertPasskeyStatement.get(
        input.credentialId.slice(0, 1024),
        input.publicKey.slice(0, 4096),
        input.algorithm,
        input.signCount,
        input.transports.slice(0, 128),
        input.label.slice(0, 80),
        input.createdAt,
      ) as { id: number } | undefined
      return row?.id ?? 0
    },
    listPasskeys: () => listPasskeysStatement.all() as Array<{
      id: number
      credential_id: string
      public_key: string
      algorithm: number
      sign_count: number
      transports: string
      label: string
      created_at: string
      last_used_at: string | null
    }>,
    getPasskeyByCredential: (credentialId: string) =>
      getPasskeyByCredentialStatement.get(credentialId) as {
        id: number
        credential_id: string
        public_key: string
        algorithm: number
        sign_count: number
        transports: string
        label: string
        created_at: string
        last_used_at: string | null
      } | undefined,
    touchPasskey: (id: number, signCount: number, lastUsedAt: string) => {
      touchPasskeyStatement.run(signCount, lastUsedAt, id)
    },
    deletePasskey: (id: number) => Number(deletePasskeyStatement.run(id).changes),
    createChallenge: (input: {
      tokenHash: string
      kind: string
      username: string
      payload: string
      createdAt: string
      expiresAt: string
    }) => {
      insertChallengeStatement.run(
        input.tokenHash,
        input.kind.slice(0, 40),
        input.username.slice(0, 64),
        input.payload,
        input.createdAt,
        input.expiresAt,
      )
    },
    findChallenge: (tokenHash: string, kind: string, now: string) =>
      findChallengeStatement.get(tokenHash, kind, now) as {
        id: number
        token_hash: string
        kind: string
        username: string
        payload: string
        attempts: number
        created_at: string
        expires_at: string
      } | undefined,
    incrementChallengeAttempts: (tokenHash: string) => {
      const row = incrementChallengeAttemptsStatement.get(tokenHash) as { attempts: number } | undefined
      return row?.attempts ?? 0
    },
    deleteChallenge: (tokenHash: string) => {
      deleteChallengeStatement.run(tokenHash)
    },
    pruneChallenges: (now: string) => {
      deleteExpiredChallengesStatement.run(now)
    },
    clearChallenges: () => {
      clearAllChallengesStatement.run()
    },
    clearAuthFactors: () => {
      clearAuthFactorTables()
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
    createComment: (input: {
      page: string
      parentId: number | null
      author: string
      website: string
      body: string
      status: 'pending' | 'approved' | 'rejected'
      createdAt: string
    }) => {
      const row = insertCommentStatement.get(
        input.page,
        input.parentId,
        input.author,
        input.website,
        input.body,
        input.status,
        input.createdAt,
      ) as { id: number }
      return row.id
    },
    listApprovedComments: (page: string) =>
      listApprovedCommentsStatement.all(page) as Array<{
        id: number
        page: string
        parent_id: number | null
        author: string
        website: string
        body: string
        created_at: string
      }>,
    getComment: (id: number) =>
      getCommentStatement.get(id) as {
        id: number
        page: string
        parent_id: number | null
        author: string
        website: string
        body: string
        status: string
        created_at: string
        reviewed_at: string | null
      } | undefined,
    listComments: (options: { status?: string | undefined; page?: string | undefined; limit?: number; offset?: number }) => {
      const limit = options.limit ?? 100
      const offset = options.offset ?? 0
      if (options.status && options.page) {
        return listCommentsByStatusAndPageStatement.all(options.status, options.page, limit, offset)
      }
      if (options.status) return listCommentsByStatusStatement.all(options.status, limit, offset)
      if (options.page) return listCommentsByPageStatement.all(options.page, limit, offset)
      return listCommentsStatement.all(limit, offset)
    },
    countComments: (options: { status?: string | undefined; page?: string | undefined }) => {
      if (options.status && options.page) {
        return (countCommentsByStatusAndPageStatement.get(options.status, options.page) as { count: number }).count
      }
      if (options.status) {
        return (countCommentsByStatusStatement.get(options.status) as { count: number }).count
      }
      if (options.page) return (countCommentsByPageStatement.get(options.page) as { count: number }).count
      return (countCommentsStatement.get() as { count: number }).count
    },
    commentCounts: () => {
      const counts = { pending: 0, approved: 0, rejected: 0, total: 0 }
      for (const row of commentCountsStatement.all() as Array<{ status: keyof typeof counts; count: number }>) {
        if (row.status in counts) counts[row.status] = row.count
        counts.total += row.count
      }
      return counts
    },
    updateCommentStatus: (ids: number[], status: 'pending' | 'approved' | 'rejected', reviewedAt: string) => {
      database.exec('BEGIN IMMEDIATE')
      try {
        let updated = 0
        for (const id of ids) updated += Number(updateCommentStatusStatement.run(status, reviewedAt, id).changes)
        database.exec('COMMIT')
        return updated
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
    deleteComments: (ids: number[]) => {
      database.exec('BEGIN IMMEDIATE')
      try {
        let deleted = 0
        for (const id of ids) deleted += Number(deleteCommentStatement.run(id).changes)
        database.exec('COMMIT')
        return deleted
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
    listCommentBlocklist: () =>
      (listBlocklistStatement.all() as Array<{ term: string }>).map((row) => row.term),
    replaceCommentBlocklist: (terms: string[], createdAt: string) => {
      database.exec('BEGIN IMMEDIATE')
      try {
        clearBlocklistStatement.run()
        for (const term of terms) insertBlocklistStatement.run(term, createdAt)
        database.exec('COMMIT')
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
    recordAudit: (input: { actor: string; action: string; target: string; createdAt?: string }) => {
      insertAuditStatement.run(
        input.actor.slice(0, 80),
        input.action.slice(0, 80),
        input.target.slice(0, 500),
        input.createdAt ?? new Date().toISOString(),
      )
      pruneAuditStatement.run()
    },
    listAudit: (options: { action?: string | undefined; limit?: number; offset?: number } = {}) => {
      const limit = options.limit ?? 100
      const offset = options.offset ?? 0
      return options.action
        ? listAuditByActionStatement.all(options.action, limit, offset)
        : listAuditStatement.all(limit, offset)
    },
    countAudit: (options: { action?: string | undefined } = {}) => {
      const row = options.action
        ? countAuditByActionStatement.get(options.action)
        : countAuditStatement.get()
      return (row as { count: number }).count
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
    createMcpToken: (input: {
      tokenId: string
      tokenHash: string
      label: string
      scopes: string
      createdBy: string
      createdAt: string
      expiresAt: string
    }) => {
      const row = insertMcpTokenStatement.get(
        input.tokenId,
        input.tokenHash,
        input.label,
        input.scopes,
        input.createdBy,
        input.createdAt,
        input.expiresAt,
      ) as { id: number }
      return row.id
    },
    listMcpTokens: () => listMcpTokensStatement.all() as Array<{
      id: number
      token_id: string
      label: string
      scopes: string
      created_by: string
      created_at: string
      expires_at: string
      last_used_at: string | null
      revoked_at: string | null
    }>,
    findMcpToken: (tokenId: string) => findMcpTokenStatement.get(tokenId) as {
      id: number
      token_id: string
      token_hash: string
      label: string
      scopes: string
      created_by: string
      created_at: string
      expires_at: string
      last_used_at: string | null
      revoked_at: string | null
    } | undefined,
    revokeMcpToken: (id: number, revokedAt: string) =>
      Number(revokeMcpTokenStatement.run(revokedAt, id).changes),
    touchMcpToken: (id: number, lastUsedAt: string) => {
      touchMcpTokenStatement.run(lastUsedAt, id)
    },
    createMcpApproval: (input: {
      tokenId: string
      action: 'publish:run' | 'release:rollback'
      target: string
      createdAt: string
      expiresAt: string
    }) => {
      const row = insertMcpApprovalStatement.get(
        input.tokenId,
        input.action,
        input.target,
        input.createdAt,
        input.expiresAt,
      ) as { id: number }
      return row.id
    },
    listMcpApprovals: () => listMcpApprovalsStatement.all() as Array<{
      id: number
      token_id: string
      token_label: string | null
      action: 'publish:run' | 'release:rollback'
      target: string
      status: 'pending' | 'approved' | 'rejected' | 'expired' | 'executed' | 'failed'
      created_at: string
      expires_at: string
      decided_at: string | null
      decided_by: string | null
      executed_at: string | null
    }>,
    getMcpApproval: (id: number) => getMcpApprovalStatement.get(id) as {
      id: number
      token_id: string
      token_label: string | null
      action: 'publish:run' | 'release:rollback'
      target: string
      status: 'pending' | 'approved' | 'rejected' | 'expired' | 'executed' | 'failed'
      created_at: string
      expires_at: string
      decided_at: string | null
      decided_by: string | null
      executed_at: string | null
    } | undefined,
    countPendingMcpApprovals: (tokenId: string, now: string) =>
      (countPendingMcpApprovalsStatement.get(tokenId, now) as { count: number }).count,
    claimMcpApproval: (id: number, decidedAt: string, decidedBy: string, now: string) =>
      Number(claimMcpApprovalStatement.run(decidedAt, decidedBy, id, now, now).changes),
    finishMcpApproval: (id: number, status: 'executed' | 'failed', executedAt: string) =>
      Number(finishMcpApprovalStatement.run(status, executedAt, id).changes),
    rejectMcpApproval: (id: number, decidedAt: string, decidedBy: string) =>
      Number(rejectMcpApprovalStatement.run(decidedAt, decidedBy, id).changes),
    cancelPendingMcpApprovals: (tokenDbId: number, now: string) =>
      Number(cancelPendingMcpApprovalsStatement.run(now, now, tokenDbId).changes),
    backupTo: (filePath: string) => {
      database.prepare('VACUUM INTO ?').run(filePath)
    },
    close: () => database.close(),
  }
}
