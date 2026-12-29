import Database from 'better-sqlite3';
import { join } from 'node:path';
import { mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import type {
  TaskItem,
  Finding,
  FindingSeverity,
  FileLock,
  OwnershipClaim,
  Spec,
  SpecReview,
  SpecStatus,
  SpecVote,
  SpecType,
} from '../shared/types.js';

const DATA_DIR = join(homedir(), '.tandem', 'data');
const MAX_READONLY_BYTES = 64 * 1024 * 1024;

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  assignee: string | null;
  depends_on: string | null;
  result: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
}

interface MessageRow {
  id: number;
  type: string;
  from_user: string;
  to_user: string | null;
  content: string;
  timestamp: number;
  encrypted: number | null;
}

interface SpecRow {
  id: string;
  name: string;
  spec_type: string;
  content: string;
  status: string;
  proposed_by: string;
  version: number;
  created_at: number;
  updated_at: number;
}

interface SpecReviewRow {
  id: number;
  spec_id: string;
  reviewer: string;
  vote: string;
  comment: string | null;
  version: number;
  timestamp: number;
}

function rowToSpec(row: SpecRow, reviews: SpecReviewRow[]): Spec {
  return {
    id: row.id,
    name: row.name,
    specType: row.spec_type as SpecType,
    content: row.content,
    status: row.status as SpecStatus,
    proposedBy: row.proposed_by,
    version: row.version,
    reviews: reviews
      .filter((r) => r.version === row.version)
      .map((r) => ({
        reviewer: r.reviewer,
        vote: r.vote as SpecVote,
        comment: r.comment ?? undefined,
        version: r.version,
        timestamp: r.timestamp,
      })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToTask(row: TaskRow): TaskItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    status: row.status as TaskItem['status'],
    priority: (row.priority as TaskItem['priority']) ?? undefined,
    assignee: row.assignee ?? undefined,
    dependsOn: row.depends_on ? JSON.parse(row.depends_on) : undefined,
    result: row.result ?? undefined,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class TandemDB {
  private db: Database.Database;

  /** With readOnlyPath the file is read as it is: no schema init, no pragma, and the database is never written. */
  constructor(workspaceId: string, readOnlyPath?: string) {
    if (readOnlyPath) {
      if (existsSync(`${readOnlyPath}-wal`)) {
        // The hub is running or did not shut down cleanly: recent writes are only in the -wal file, so read through it.
        this.db = new Database(readOnlyPath, { readonly: true, fileMustExist: true, timeout: 200 });
      } else {
        // Even a read-only open of a WAL-mode file creates -wal and -shm files beside it. To leave the folder
        // untouched, load the bytes and open that copy in memory; SQLite only accepts it marked as non-WAL
        // (header bytes 18 and 19).
        if (statSync(readOnlyPath).size > MAX_READONLY_BYTES) throw new Error('Database too large to read');
        const bytes = readFileSync(readOnlyPath);
        if (bytes.length > 19) bytes[18] = bytes[19] = 1;
        this.db = new Database(bytes);
      }
      return;
    }
    if (!existsSync(DATA_DIR)) {
      mkdirSync(DATA_DIR, { recursive: true });
    }
    const safeId = workspaceId.replace(/[^a-zA-Z0-9-]/g, '_');
    this.db = new Database(join(DATA_DIR, `${safeId}.db`));
    this.db.pragma('journal_mode = WAL');
    this.init();
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        priority TEXT DEFAULT 'medium',
        assignee TEXT,
        depends_on TEXT,
        result TEXT,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        from_user TEXT NOT NULL,
        to_user TEXT,
        content TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp INTEGER NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        detail TEXT
      );

      CREATE TABLE IF NOT EXISTS findings (
        id TEXT PRIMARY KEY,
        service TEXT NOT NULL,
        severity TEXT NOT NULL,
        summary TEXT NOT NULL,
        category TEXT,
        count INTEGER,
        patterns TEXT,
        recommendation TEXT,
        task_id TEXT,
        reported_by TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vars (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        set_by TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS file_locks (
        file_path TEXT PRIMARY KEY,
        locked_by TEXT NOT NULL,
        locked_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        task_id TEXT
      );

      CREATE TABLE IF NOT EXISTS ownership (
        pattern TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        note TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS specs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        spec_type TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'proposed',
        proposed_by TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS spec_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        spec_id TEXT NOT NULL,
        reviewer TEXT NOT NULL,
        vote TEXT NOT NULL,
        comment TEXT,
        version INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        UNIQUE(spec_id, reviewer, version)
      );

      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    // Files made before this column existed keep NULL, which is replayed as encrypted (fails closed).
    const cols = this.db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'encrypted')) this.db.exec('ALTER TABLE messages ADD COLUMN encrypted INTEGER');
  }

  // ── Workspace metadata (name, created_at), read by the master board ──

  /** Records the name and creation time once; an adopted workspace keeps what it already has. */
  rememberWorkspace(name: string): void {
    const put = this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING');
    put.run('created_at', String(Date.now()));
    if (!this.getMeta('name')) {
      this.db
        .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run('name', name);
    }
  }

  /** Null when the key is unset or the file predates the meta table. */
  getMeta(key: string): string | null {
    try {
      const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
      return row?.value ?? null;
    } catch {
      return null;
    }
  }

  doneTaskCount(): number {
    return (this.db.prepare("SELECT COUNT(*) as count FROM tasks WHERE status = 'done'").get() as { count: number })
      .count;
  }

  /** Names of the first few people in the activity log, for avatars on the master board. */
  memberNames(limit = 6): string[] {
    const rows = this.db
      .prepare("SELECT actor FROM activity_log WHERE actor != 'system' GROUP BY actor ORDER BY MIN(id) LIMIT ?")
      .all(limit) as Array<{ actor: string }>;
    return rows.map((r) => r.actor);
  }

  urgentFindingCount(): number {
    return (
      this.db.prepare("SELECT COUNT(*) as count FROM findings WHERE severity IN ('critical', 'high')").get() as {
        count: number;
      }
    ).count;
  }

  /** Distinct people in the activity log (which keeps the last 200 entries). */
  memberCount(): number {
    return (
      this.db.prepare("SELECT COUNT(DISTINCT actor) as count FROM activity_log WHERE actor != 'system'").get() as {
        count: number;
      }
    ).count;
  }

  createTask(task: TaskItem): void {
    this.db
      .prepare(
        `INSERT INTO tasks (id, title, description, status, priority, assignee, depends_on, result, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        task.id,
        task.title,
        task.description ?? null,
        task.status,
        task.priority ?? 'medium',
        task.assignee ?? null,
        task.dependsOn ? JSON.stringify(task.dependsOn) : null,
        task.result ?? null,
        task.createdBy,
        task.createdAt,
        task.updatedAt,
      );
  }

  updateTask(
    id: string,
    updates: Partial<
      Pick<TaskItem, 'status' | 'assignee' | 'title' | 'description' | 'priority' | 'dependsOn' | 'result'>
    >,
  ): TaskItem | null {
    const task = this.getTask(id);
    if (!task) return null;

    const sets: string[] = [];
    const values: unknown[] = [];
    const now = Date.now();

    if (updates.status !== undefined) {
      sets.push('status = ?');
      values.push(updates.status);
    }
    if (updates.assignee !== undefined) {
      sets.push('assignee = ?');
      values.push(updates.assignee || null); // empty string clears assignee
    }
    if (updates.title !== undefined) {
      sets.push('title = ?');
      values.push(updates.title);
    }
    if (updates.description !== undefined) {
      sets.push('description = ?');
      values.push(updates.description ?? null);
    }
    if (updates.priority !== undefined) {
      sets.push('priority = ?');
      values.push(updates.priority);
    }
    if (updates.dependsOn !== undefined) {
      sets.push('depends_on = ?');
      values.push(updates.dependsOn ? JSON.stringify(updates.dependsOn) : null);
    }
    if (updates.result !== undefined) {
      sets.push('result = ?');
      values.push(updates.result);
    }

    if (sets.length === 0) return task;

    sets.push('updated_at = ?');
    values.push(now);
    values.push(id);

    this.db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...values);
    return this.getTask(id);
  }

  getTask(id: string): TaskItem | null {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
    if (!row) return null;
    return rowToTask(row);
  }

  getAllTasks(): TaskItem[] {
    const rows = this.db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all() as TaskRow[];
    return rows.map(rowToTask);
  }

  taskCount(): number {
    return (this.db.prepare('SELECT COUNT(*) as count FROM tasks').get() as { count: number }).count;
  }

  findingCount(): number {
    return (this.db.prepare('SELECT COUNT(*) as count FROM findings').get() as { count: number }).count;
  }

  varCount(): number {
    return (this.db.prepare('SELECT COUNT(*) as count FROM vars').get() as { count: number }).count;
  }

  logMessage(msg: {
    type: string;
    from: string;
    to?: string;
    content: string;
    timestamp: number;
    encrypted?: boolean;
  }): void {
    this.db
      .prepare(
        `INSERT INTO messages (type, from_user, to_user, content, timestamp, encrypted)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(msg.type, msg.from, msg.to ?? null, msg.content, msg.timestamp, msg.encrypted ? 1 : 0);

    this.db
      .prepare(
        `DELETE FROM messages WHERE id NOT IN (
          SELECT id FROM messages ORDER BY id DESC LIMIT 100
        )`,
      )
      .run();
  }

  getRecentMessages(
    limit = 20,
  ): Array<{ type: string; from: string; to?: string; content: string; timestamp: number; encrypted: boolean }> {
    const rows = this.db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT ?').all(limit) as MessageRow[];
    return rows.reverse().map((row) => ({
      type: row.type,
      from: row.from_user,
      to: row.to_user ?? undefined,
      content: row.content,
      timestamp: row.timestamp,
      encrypted: row.encrypted !== 0,
    }));
  }

  logActivity(actor: string, action: string, detail?: string): void {
    this.db
      .prepare('INSERT INTO activity_log (timestamp, actor, action, detail) VALUES (?, ?, ?, ?)')
      .run(Date.now(), actor, action, detail ?? null);
    // Keep last 200 entries
    this.db
      .prepare('DELETE FROM activity_log WHERE id NOT IN (SELECT id FROM activity_log ORDER BY id DESC LIMIT 200)')
      .run();
  }

  getActivityLog(limit = 30): Array<{ timestamp: number; actor: string; action: string; detail?: string }> {
    const rows = this.db.prepare('SELECT * FROM activity_log ORDER BY id DESC LIMIT ?').all(limit) as Array<{
      timestamp: number;
      actor: string;
      action: string;
      detail: string | null;
    }>;
    return rows.reverse().map((r) => ({
      timestamp: r.timestamp,
      actor: r.actor,
      action: r.action,
      detail: r.detail ?? undefined,
    }));
  }

  setVar(key: string, value: string, setBy: string): void {
    this.db
      .prepare(
        `INSERT INTO vars (key, value, set_by, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, set_by = excluded.set_by, updated_at = excluded.updated_at`,
      )
      .run(key, value, setBy, Date.now());
  }

  getVar(key: string): { value: string; setBy: string; updatedAt: number } | null {
    const row = this.db.prepare('SELECT value, set_by, updated_at FROM vars WHERE key = ?').get(key) as
      | { value: string; set_by: string; updated_at: number }
      | undefined;
    if (!row) return null;
    return { value: row.value, setBy: row.set_by, updatedAt: row.updated_at };
  }

  getAllVars(): Array<{ key: string; value: string; setBy: string; updatedAt: number }> {
    const rows = this.db.prepare('SELECT key, value, set_by, updated_at FROM vars ORDER BY key').all() as Array<{
      key: string;
      value: string;
      set_by: string;
      updated_at: number;
    }>;
    return rows.map((r) => ({ key: r.key, value: r.value, setBy: r.set_by, updatedAt: r.updated_at }));
  }

  createFinding(finding: Finding): void {
    this.db
      .prepare(
        `INSERT INTO findings (id, service, severity, summary, category, count, patterns, recommendation, task_id, reported_by, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        finding.id,
        finding.service,
        finding.severity,
        finding.summary,
        finding.category ?? null,
        finding.count ?? null,
        finding.patterns ? JSON.stringify(finding.patterns) : null,
        finding.recommendation ?? null,
        finding.taskId ?? null,
        finding.reportedBy,
        finding.timestamp,
      );
  }

  getFindings(filters?: { severity?: FindingSeverity; service?: string }): Finding[] {
    let sql = 'SELECT * FROM findings';
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (filters?.severity) {
      conditions.push('severity = ?');
      values.push(filters.severity);
    }
    if (filters?.service) {
      conditions.push('service = ?');
      values.push(filters.service);
    }
    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }
    sql += ' ORDER BY timestamp DESC';

    const rows = this.db.prepare(sql).all(...values) as Array<{
      id: string;
      service: string;
      severity: string;
      summary: string;
      category: string | null;
      count: number | null;
      patterns: string | null;
      recommendation: string | null;
      task_id: string | null;
      reported_by: string;
      timestamp: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      service: r.service,
      severity: r.severity as FindingSeverity,
      summary: r.summary,
      category: r.category ?? undefined,
      count: r.count ?? undefined,
      patterns: r.patterns ? JSON.parse(r.patterns) : undefined,
      recommendation: r.recommendation ?? undefined,
      taskId: r.task_id ?? undefined,
      reportedBy: r.reported_by,
      timestamp: r.timestamp,
    }));
  }

  acquireLock(
    filePath: string,
    lockedBy: string,
    ttlMs: number,
    taskId?: string,
  ): { success: boolean; lock: FileLock } {
    const now = Date.now();
    this.db.prepare('DELETE FROM file_locks WHERE file_path = ? AND expires_at < ?').run(filePath, now);

    const existing = this.db.prepare('SELECT * FROM file_locks WHERE file_path = ?').get(filePath) as
      | { file_path: string; locked_by: string; locked_at: number; expires_at: number; task_id: string | null }
      | undefined;

    if (existing) {
      if (existing.locked_by === lockedBy) {
        const expiresAt = now + ttlMs;
        this.db
          .prepare('UPDATE file_locks SET expires_at = ?, task_id = ? WHERE file_path = ?')
          .run(expiresAt, taskId ?? existing.task_id, filePath);
        return {
          success: true,
          lock: {
            filePath,
            lockedBy,
            lockedAt: existing.locked_at,
            expiresAt,
            taskId: taskId ?? existing.task_id ?? undefined,
          },
        };
      }
      return {
        success: false,
        lock: {
          filePath: existing.file_path,
          lockedBy: existing.locked_by,
          lockedAt: existing.locked_at,
          expiresAt: existing.expires_at,
          taskId: existing.task_id ?? undefined,
        },
      };
    }

    const lockedAt = now;
    const expiresAt = now + ttlMs;
    this.db
      .prepare('INSERT INTO file_locks (file_path, locked_by, locked_at, expires_at, task_id) VALUES (?, ?, ?, ?, ?)')
      .run(filePath, lockedBy, lockedAt, expiresAt, taskId ?? null);
    return { success: true, lock: { filePath, lockedBy, lockedAt, expiresAt, taskId } };
  }

  releaseLock(filePath: string, lockedBy: string): boolean {
    const result = this.db
      .prepare('DELETE FROM file_locks WHERE file_path = ? AND locked_by = ?')
      .run(filePath, lockedBy);
    return result.changes > 0;
  }

  releaseAllLocks(lockedBy: string): FileLock[] {
    const rows = this.db.prepare('SELECT * FROM file_locks WHERE locked_by = ?').all(lockedBy) as Array<{
      file_path: string;
      locked_by: string;
      locked_at: number;
      expires_at: number;
      task_id: string | null;
    }>;
    if (rows.length > 0) {
      this.db.prepare('DELETE FROM file_locks WHERE locked_by = ?').run(lockedBy);
    }
    return rows.map((r) => ({
      filePath: r.file_path,
      lockedBy: r.locked_by,
      lockedAt: r.locked_at,
      expiresAt: r.expires_at,
      taskId: r.task_id ?? undefined,
    }));
  }

  getActiveLocks(): FileLock[] {
    const now = Date.now();
    this.db.prepare('DELETE FROM file_locks WHERE expires_at < ?').run(now);
    const rows = this.db.prepare('SELECT * FROM file_locks ORDER BY locked_at').all() as Array<{
      file_path: string;
      locked_by: string;
      locked_at: number;
      expires_at: number;
      task_id: string | null;
    }>;
    return rows.map((r) => ({
      filePath: r.file_path,
      lockedBy: r.locked_by,
      lockedAt: r.locked_at,
      expiresAt: r.expires_at,
      taskId: r.task_id ?? undefined,
    }));
  }

  pruneExpiredLocks(): FileLock[] {
    const now = Date.now();
    const rows = this.db.prepare('SELECT * FROM file_locks WHERE expires_at < ?').all(now) as Array<{
      file_path: string;
      locked_by: string;
      locked_at: number;
      expires_at: number;
      task_id: string | null;
    }>;
    if (rows.length > 0) {
      this.db.prepare('DELETE FROM file_locks WHERE expires_at < ?').run(now);
    }
    return rows.map((r) => ({
      filePath: r.file_path,
      lockedBy: r.locked_by,
      lockedAt: r.locked_at,
      expiresAt: r.expires_at,
      taskId: r.task_id ?? undefined,
    }));
  }

  // ── Ownership registry ─────────────────────────────────────────────

  claimOwnership(pattern: string, owner: string, note?: string): OwnershipClaim {
    const existing = this.db.prepare('SELECT * FROM ownership WHERE pattern = ?').get(pattern) as
      | { pattern: string; owner: string; note: string | null; created_at: number }
      | undefined;
    if (existing && existing.owner === owner) {
      // Re-claiming your own pattern upserts the note; createdAt is preserved.
      this.db.prepare('UPDATE ownership SET note = ? WHERE pattern = ?').run(note ?? existing.note, pattern);
      return { pattern, owner, note: note ?? existing.note ?? undefined, createdAt: existing.created_at };
    }
    const createdAt = Date.now();
    this.db
      .prepare('INSERT INTO ownership (pattern, owner, note, created_at) VALUES (?, ?, ?, ?)')
      .run(pattern, owner, note ?? null, createdAt);
    return { pattern, owner, note, createdAt };
  }

  releaseOwnership(patterns: string[] | null, owner: string): OwnershipClaim[] {
    const rows = (
      patterns === null
        ? this.db.prepare('SELECT * FROM ownership WHERE owner = ?').all(owner)
        : patterns.flatMap((p) =>
            this.db.prepare('SELECT * FROM ownership WHERE pattern = ? AND owner = ?').all(p, owner),
          )
    ) as Array<{ pattern: string; owner: string; note: string | null; created_at: number }>;
    for (const r of rows) {
      this.db.prepare('DELETE FROM ownership WHERE pattern = ?').run(r.pattern);
    }
    return rows.map((r) => ({
      pattern: r.pattern,
      owner: r.owner,
      note: r.note ?? undefined,
      createdAt: r.created_at,
    }));
  }

  getOwnership(): OwnershipClaim[] {
    const rows = this.db.prepare('SELECT * FROM ownership ORDER BY created_at').all() as Array<{
      pattern: string;
      owner: string;
      note: string | null;
      created_at: number;
    }>;
    return rows.map((r) => ({
      pattern: r.pattern,
      owner: r.owner,
      note: r.note ?? undefined,
      createdAt: r.created_at,
    }));
  }

  ownershipCountFor(owner: string): number {
    const row = this.db.prepare('SELECT COUNT(*) as n FROM ownership WHERE owner = ?').get(owner) as { n: number };
    return row.n;
  }

  // ── Specs ──────────────────────────────────────────────────────────

  createSpec(spec: Spec): void {
    this.db
      .prepare(
        `INSERT INTO specs (id, name, spec_type, content, status, proposed_by, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        spec.id,
        spec.name,
        spec.specType,
        spec.content,
        spec.status,
        spec.proposedBy,
        spec.version,
        spec.createdAt,
        spec.updatedAt,
      );
  }

  getSpec(id: string): Spec | null {
    const row = this.db.prepare('SELECT * FROM specs WHERE id = ?').get(id) as SpecRow | undefined;
    if (!row) return null;
    const reviews = this.db
      .prepare('SELECT * FROM spec_reviews WHERE spec_id = ? ORDER BY timestamp')
      .all(id) as SpecReviewRow[];
    return rowToSpec(row, reviews);
  }

  getSpecs(filters?: { status?: SpecStatus }): Spec[] {
    let sql = 'SELECT * FROM specs';
    const values: unknown[] = [];
    if (filters?.status) {
      sql += ' WHERE status = ?';
      values.push(filters.status);
    }
    sql += ' ORDER BY created_at DESC';
    const rows = this.db.prepare(sql).all(...values) as SpecRow[];
    return rows.map((row) => {
      const reviews = this.db
        .prepare('SELECT * FROM spec_reviews WHERE spec_id = ? ORDER BY timestamp')
        .all(row.id) as SpecReviewRow[];
      return rowToSpec(row, reviews);
    });
  }

  updateSpec(id: string, updates: { name?: string; content?: string }): Spec | null {
    const row = this.db.prepare('SELECT * FROM specs WHERE id = ?').get(id) as SpecRow | undefined;
    if (!row) return null;
    const newVersion = row.version + 1;
    const sets: string[] = ['version = ?', 'updated_at = ?'];
    const values: unknown[] = [newVersion, Date.now()];
    if (updates.content !== undefined) {
      sets.push('content = ?');
      values.push(updates.content);
    }
    if (updates.name !== undefined) {
      sets.push('name = ?');
      values.push(updates.name);
    }
    values.push(id);
    this.db.prepare(`UPDATE specs SET ${sets.join(', ')} WHERE id = ?`).run(...values);
    return this.getSpec(id);
  }

  addSpecReview(specId: string, review: { reviewer: string; vote: SpecVote; comment?: string; version: number }): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO spec_reviews (spec_id, reviewer, vote, comment, version, timestamp)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(specId, review.reviewer, review.vote, review.comment ?? null, review.version, Date.now());
  }

  updateSpecStatus(id: string, status: SpecStatus): void {
    this.db.prepare('UPDATE specs SET status = ?, updated_at = ? WHERE id = ?').run(status, Date.now(), id);
  }

  specCount(): number {
    return (this.db.prepare('SELECT COUNT(*) as count FROM specs').get() as { count: number }).count;
  }

  close(): void {
    this.db.close();
  }
}
