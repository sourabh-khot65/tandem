import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { TandemDB } from '../../src/hub/db.js';
import { listWorkspaces, readWorkspace, startViewer } from '../../src/hub/history.js';

const HOME_DATA = join(homedir(), '.tandem', 'data');
const HOUR = 3_600_000;

let dir: string; // a data dir of our own, so other test files' workspaces do not show up
let root: string;

/** Builds a workspace database with TandemDB, closes it, and moves it into `dir` with the given age. */
function seed(
  name: string | null,
  opts: { tasks?: number; done?: number; findings?: number; ageHours?: number; into?: string } = {},
): string {
  const id = `TNM-${randomBytes(4).toString('hex')}`;
  const db = new TandemDB(id);
  if (name !== null) db.rememberWorkspace(name);
  for (let i = 0; i < (opts.tasks ?? 0); i++) {
    db.createTask({
      id: `T-${i}`,
      title: `Task ${i}`,
      status: i < (opts.done ?? 0) ? 'done' : 'open',
      createdBy: 'alice',
      createdAt: 1000,
      updatedAt: 1000,
    });
  }
  for (let i = 0; i < (opts.findings ?? 0); i++) {
    db.createFinding({
      id: `F-${i}`,
      service: 'api',
      severity: 'high',
      summary: `Finding ${i}`,
      reportedBy: 'bob',
      timestamp: 1,
    });
  }
  db.logActivity('alice', 'joined');
  db.logActivity('bob', 'joined');
  db.logActivity('system', 'lock_expired');
  db.acquireLock('src/a.ts', 'alice', 60_000);
  db.logMessage({ type: 'chat', from: 'alice', content: 'ciphertext', timestamp: 1 });
  db.close();
  const path = join(opts.into ?? dir, `${id}.db`);
  renameSync(join(HOME_DATA, `${id}.db`), path);
  const when = new Date(Date.now() - (opts.ageHours ?? 0) * HOUR);
  utimesSync(path, when, when);
  return id;
}

function snapshot(): string[] {
  return readdirSync(dir)
    .sort()
    .map((f) => `${f}:${statSync(join(dir, f)).mtimeMs}:${statSync(join(dir, f)).size}`);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'intandem-history-'));
  dir = join(root, 'data');
  new TandemDB(`warmup-${randomBytes(4).toString('hex')}`).close(); // makes sure HOME_DATA exists
  rmSync(dir, { recursive: true, force: true });
  renameSync(mkdtempSync(join(root, 'd-')), dir);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  for (const f of readdirSync(HOME_DATA)) if (f.startsWith('warmup-')) rmSync(join(HOME_DATA, f), { force: true });
});

describe('listWorkspaces', () => {
  it('lists workspaces with content newest first, with their counts', () => {
    const old = seed('older', { tasks: 1, ageHours: 5 });
    const mid = seed('middle', { tasks: 3, done: 2, findings: 1, ageHours: 2 });
    const fresh = seed('newest', { findings: 2, ageHours: 1 });

    const { workspaces, hidden } = listWorkspaces({ dataDir: dir });
    expect(workspaces.map((w) => w.id)).toEqual([fresh, mid, old]);
    expect(workspaces.map((w) => w.name)).toEqual(['newest', 'middle', 'older']);
    expect(workspaces[1].counts).toEqual({
      tasks: 3,
      tasksDone: 2,
      findings: 1,
      urgent: 1,
      specs: 0,
      members: 2,
    });
    expect(workspaces[1].people).toEqual(['alice', 'bob']);
    expect(workspaces[1].createdAt).toBeGreaterThan(0);
    expect(workspaces[0].lastActiveAt).toBeGreaterThan(workspaces[1].lastActiveAt);
    expect(hidden).toBe(0);
  });

  it('skips empty, corrupt and non-database files and counts them as hidden', () => {
    const good = seed('good', { tasks: 1 });
    seed('empty');
    writeFileSync(join(dir, 'TNM-corrupt.db'), 'this is not a sqlite file, '.repeat(200));
    writeFileSync(join(dir, 'TNM-zero.db'), '');
    writeFileSync(join(dir, 'notes.txt'), 'ignored');

    const { workspaces, hidden } = listWorkspaces({ dataDir: dir });
    expect(workspaces.map((w) => w.id)).toEqual([good]);
    expect(hidden).toBe(3);
  });

  it('leaves out the excluded (live) workspace', () => {
    const live = seed('live', { tasks: 1 });
    const ended = seed('ended', { tasks: 1, ageHours: 1 });
    expect(listWorkspaces({ dataDir: dir, excludeId: live }).workspaces.map((w) => w.id)).toEqual([ended]);
  });

  it('returns at most 30, the newest ones', () => {
    const first = seed('ws', { tasks: 1, ageHours: 100 });
    for (let i = 1; i <= 34; i++) {
      const path = join(dir, `TNM-copy-${i}.db`);
      copyFileSync(join(dir, `${first}.db`), path);
      const when = new Date(Date.now() - i * HOUR);
      utimesSync(path, when, when);
    }
    const { workspaces, hidden } = listWorkspaces({ dataDir: dir });
    expect(workspaces).toHaveLength(30);
    expect(workspaces[0].id).toBe('TNM-copy-1');
    expect(workspaces[29].id).toBe('TNM-copy-30');
    expect(hidden).toBe(5);
  });

  it('returns nothing for a missing data dir, without creating it', () => {
    const missing = join(root, 'nope');
    expect(listWorkspaces({ dataDir: missing })).toEqual({ workspaces: [], hidden: 0 });
    expect(readdirSync(root)).not.toContain('nope');
  });
});

describe('readWorkspace', () => {
  it('returns an ended record with no peers, locks or messages', () => {
    const id = seed('<img src=x onerror=alert(1)>', { tasks: 2, done: 1, findings: 1, ageHours: 3 });
    const rec = readWorkspace(id, { dataDir: dir });
    expect(rec).not.toBeNull();
    expect(rec!.kind).toBe('dashboard_sync');
    expect(rec!.ended).toBe(true);
    expect(rec!.endedAt).toBe(statSync(join(dir, `${id}.db`)).mtimeMs);
    expect(rec!.workspace).toMatchObject({ id, name: '<img src=x onerror=alert(1)>', peers: [] });
    expect(rec!.peers).toEqual([]);
    expect(rec!.locks).toEqual([]); // the database still holds a lock row
    expect(rec!.messages).toEqual([]); // and an (encrypted) message row
    expect(rec!.tasks).toHaveLength(2);
    expect(rec!.findings).toHaveLength(1);
    expect(rec!.activity.map((a) => a.actor)).toEqual(['alice', 'bob', 'system']);
    expect(JSON.stringify(rec)).not.toContain('ciphertext');
  });

  it('rejects ids that are not plain workspace ids, and unknown ones', () => {
    const outside = seed('outside', { tasks: 1, into: root }); // a real database one level above the data dir
    seed('inside', { tasks: 1 });
    for (const bad of [`../${outside}`, 'a/b', '', 'x'.repeat(65), `${outside}.db`, '..', 'a\\b', 'a b', 'TNM-\0']) {
      expect(readWorkspace(bad, { dataDir: dir })).toBeNull();
    }
    expect(readWorkspace(outside, { dataDir: dir })).toBeNull();
    expect(readWorkspace('TNM-none-such', { dataDir: dir })).toBeNull();
    expect(readWorkspace(null as unknown as string, { dataDir: dir })).toBeNull();
  });

  it('reads through the -wal file of a workspace that was not shut down cleanly', () => {
    const id = `TNM-${randomBytes(4).toString('hex')}`;
    const open = new TandemDB(id); // still open: its writes sit in the -wal file
    open.rememberWorkspace('unclean');
    open.createTask({ id: 'T-1', title: 'In the WAL', status: 'open', createdBy: 'a', createdAt: 1, updatedAt: 1 });
    try {
      expect(existsSync(join(HOME_DATA, `${id}.db-wal`))).toBe(true);
      const rec = readWorkspace(id, { dataDir: HOME_DATA });
      expect(rec!.workspace.name).toBe('unclean');
      expect(rec!.tasks.map((t) => t.title)).toEqual(['In the WAL']);
    } finally {
      open.close();
      for (const ext of ['', '-wal', '-shm']) rmSync(join(HOME_DATA, `${id}.db${ext}`), { force: true });
    }
  });

  it('returns null for a corrupt file', () => {
    writeFileSync(join(dir, 'TNM-corrupt.db'), 'this is not a sqlite file, '.repeat(200));
    expect(readWorkspace('TNM-corrupt', { dataDir: dir })).toBeNull();
  });

  it('falls back to the id as the name for a database without a meta table', () => {
    const id = seed(null, { tasks: 1 });
    const raw = new Database(join(dir, `${id}.db`));
    raw.exec('DROP TABLE meta; DROP TABLE specs; DROP TABLE spec_reviews; DROP TABLE ownership');
    raw.close();

    const rec = readWorkspace(id, { dataDir: dir });
    expect(rec!.workspace.name).toBe(id);
    expect(rec!.createdAt).toBeUndefined();
    expect(rec!.specs).toEqual([]);
    expect(rec!.claims).toEqual([]);
    const [listed] = listWorkspaces({ dataDir: dir }).workspaces;
    expect(listed.name).toBe(id);
    expect(listed.counts.tasks).toBe(1);
  });
});

describe('read-only guarantee', () => {
  it('listing and reading never create or modify a file', () => {
    const id = seed('ws', { tasks: 2, findings: 1, ageHours: 2 });
    seed('empty', { ageHours: 3 });
    writeFileSync(join(dir, 'TNM-corrupt.db'), 'garbage '.repeat(500));
    const past = new Date(Date.now() - 4 * HOUR);
    utimesSync(join(dir, 'TNM-corrupt.db'), past, past);
    const before = snapshot();

    listWorkspaces({ dataDir: dir });
    readWorkspace(id, { dataDir: dir });
    readWorkspace('TNM-corrupt', { dataDir: dir });
    readWorkspace('TNM-missing', { dataDir: dir });

    expect(snapshot()).toEqual(before);
    expect(before).toHaveLength(3); // no -wal, -shm or journal files either
  });
});

describe('TandemDB metadata', () => {
  it('keeps the first name and creation time when a workspace is adopted again', () => {
    const id = `TNM-${randomBytes(4).toString('hex')}`;
    const a = new TandemDB(id);
    a.rememberWorkspace('first');
    const created = a.getMeta('created_at');
    a.close();
    const b = new TandemDB(id);
    b.rememberWorkspace('second');
    expect(b.getMeta('name')).toBe('first');
    expect(b.getMeta('created_at')).toBe(created);
    b.close();
    for (const ext of ['', '-wal', '-shm']) rmSync(join(HOME_DATA, `${id}.db${ext}`), { force: true });
  });
});

describe('standalone viewer', () => {
  it('serves the master board and the list on loopback, only with its own token', async () => {
    const id = seed('past', { tasks: 1 });
    const viewer = await startViewer(dir);
    try {
      const u = new URL(viewer.url);
      expect(u.hostname).toBe('127.0.0.1');
      const token = u.searchParams.get('token')!;
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);

      const home = await fetch(viewer.url);
      expect(home.status).toBe(200);
      expect(home.headers.get('cache-control')).toBe('no-store');
      expect(await home.text()).toContain('InTandem');

      expect((await fetch(`${u.origin}/api/workspaces`)).status).toBe(401);
      expect((await fetch(`${u.origin}/api/workspaces?token=nope`)).status).toBe(401);
      const list = (await (await fetch(`${u.origin}/api/workspaces?token=${token}`)).json()) as {
        workspaces: Array<{ id: string }>;
      };
      expect(list.workspaces.map((w) => w.id)).toContain(id);

      const page = await fetch(`${u.origin}/dashboard?token=${token}&ws=${id}`);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain('past');
      expect((await fetch(`${u.origin}/dashboard?token=${token}`)).status).toBe(404); // no live dashboard here
      expect((await fetch(`${u.origin}/api/workspaces?token=${token}`, { method: 'POST' })).status).toBe(405);
    } finally {
      viewer.close();
    }
  });
});
