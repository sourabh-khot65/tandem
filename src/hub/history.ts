/**
 * Workspace history: lists the workspace databases on this machine and reads an ended one as a read-only record.
 * Shared by the hub (master board next to the live dashboard) and by the standalone viewer the CLI starts when
 * no hub runs. Nothing here writes: files are opened read-only and never created.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { lstatSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { TandemDB } from './db.js';
import { getDashboardHtml } from './dashboard.js';
import { getHomeHtml } from './home.js';
import { findRunningHub } from '../shared/hub-lifecycle.js';
import type { HubMessage } from '../shared/types.js';

const DATA_DIR = join(homedir(), '.tandem', 'data');
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const MAX_OPEN = 200;
const MAX_LISTED = 30;

export const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

export interface WorkspaceSummary {
  id: string;
  /** The stored name, or the id for a database older than the meta table. */
  name: string;
  /** Ended workspaces: the file's modification time. */
  lastActiveAt: number;
  createdAt?: number;
  /** members: distinct people in the activity log. */
  counts: { tasks: number; tasksDone: number; findings: number; urgent: number; specs: number; members: number };
  /** The first few member names, for avatars. */
  people: string[];
  live?: boolean;
  /** Live only: where its dashboard is, and how many members are connected when the hub itself answers. */
  url?: string;
  online?: number;
}

export type WorkspaceRecord = Extract<HubMessage, { kind: 'dashboard_sync' }> & {
  ended: true;
  endedAt: number;
  createdAt?: number;
};

export interface HistoryOptions {
  dataDir?: string;
  /** Id of the running workspace, left out of the list of ended ones. */
  excludeId?: string;
}

export function isWorkspaceId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

/** Modification time of a regular file, or null. lstat: a symlink in the data dir is never followed out of it. */
function fileMtime(path: string): number | null {
  try {
    const st = lstatSync(path);
    return st.isFile() ? st.mtimeMs : null;
  } catch {
    return null;
  }
}

// An ended workspace's file no longer changes, so its summary is kept until the file's mtime does.
const summaries = new Map<string, { mtime: number; summary: WorkspaceSummary | null }>();

/** Null when the file cannot be read as a workspace database (corrupt, locked, not SQLite). */
function summarize(id: string, path: string, mtime: number): WorkspaceSummary | null {
  const known = summaries.get(path);
  if (known && known.mtime === mtime) return known.summary;
  const summary = readSummary(id, path, mtime);
  summaries.set(path, { mtime, summary });
  return summary;
}

function readSummary(id: string, path: string, mtime: number): WorkspaceSummary | null {
  let db: TandemDB | null = null;
  try {
    db = new TandemDB(id, path);
    const d = db;
    // Older files lack the newer tables: a count that fails is zero.
    const n = (count: () => number): number => {
      try {
        return count();
      } catch {
        return 0;
      }
    };
    const or = (read: () => string[]): string[] => {
      try {
        return read();
      } catch {
        return [];
      }
    };
    const tasks = d.taskCount(); // every workspace database has this table, so a failure here means "not one"
    return {
      id,
      name: d.getMeta('name') || id,
      lastActiveAt: mtime,
      createdAt: Number(d.getMeta('created_at')) || undefined,
      counts: {
        tasks,
        tasksDone: n(() => d.doneTaskCount()),
        findings: n(() => d.findingCount()),
        urgent: n(() => d.urgentFindingCount()),
        specs: n(() => d.specCount()),
        members: n(() => d.memberCount()),
      },
      people: or(() => d.memberNames()),
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/**
 * Ended workspaces with content, newest first. `hidden` counts the files left out: empty, unreadable or older.
 * shortcut: lists and stats every .db file on each call; keep an index if the data dir grows past tens of
 * thousands of files.
 */
export function listWorkspaces(opts: HistoryOptions = {}): { workspaces: WorkspaceSummary[]; hidden: number } {
  const dir = opts.dataDir ?? DATA_DIR;
  const files: Array<{ id: string; path: string; mtime: number }> = [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return { workspaces: [], hidden: 0 };
  }
  for (const name of names) {
    if (!name.endsWith('.db')) continue;
    const id = name.slice(0, -3);
    if (!ID_RE.test(id) || id === opts.excludeId) continue;
    const path = join(dir, name);
    const mtime = fileMtime(path);
    if (mtime !== null) files.push({ id, path, mtime });
  }
  files.sort((a, b) => b.mtime - a.mtime);

  const workspaces: WorkspaceSummary[] = [];
  for (const f of files.slice(0, MAX_OPEN)) {
    if (workspaces.length >= MAX_LISTED) break;
    const s = summarize(f.id, f.path, f.mtime);
    if (s && s.counts.tasks + s.counts.findings + s.counts.specs > 0) workspaces.push(s);
  }
  return { workspaces, hidden: files.length - workspaces.length };
}

/**
 * An ended workspace in the shape of a dashboard_sync message, so the dashboard renders it unchanged.
 * Message bodies are stored as ciphertext and the key is never stored, so messages are left out.
 */
export function readWorkspace(id: string, opts: HistoryOptions = {}): WorkspaceRecord | null {
  if (!isWorkspaceId(id)) return null;
  const path = join(opts.dataDir ?? DATA_DIR, `${id}.db`);
  const endedAt = fileMtime(path);
  if (endedAt === null) return null;
  let db: TandemDB | null = null;
  try {
    db = new TandemDB(id, path);
    const d = db;
    const or = <T>(read: () => T[]): T[] => {
      try {
        return read();
      } catch {
        return [];
      }
    };
    return {
      kind: 'dashboard_sync',
      workspace: { name: d.getMeta('name') || id, id, peers: [], maxPeers: 0 },
      peers: [],
      tasks: d.getAllTasks(),
      locks: [],
      claims: or(() => d.getOwnership()),
      findings: or(() => d.getFindings()),
      specs: or(() => d.getSpecs()),
      vars: or(() => d.getAllVars()),
      activity: or(() => d.getActivityLog(200)),
      messages: [],
      ended: true,
      endedAt,
      createdAt: Number(d.getMeta('created_at')) || undefined,
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export interface HistoryContext {
  /** The owner's history token. Never the workspace token: every peer holds that one. */
  token: string;
  /** The running workspace, if any. */
  live?: () => WorkspaceSummary | null;
  dataDir?: string;
}

function tokenMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function reply(res: ServerResponse, status: number, type: string, body: string, extra?: Record<string, string>): void {
  res.writeHead(status, { 'Content-Type': type, ...SECURITY_HEADERS, ...extra });
  res.end(body);
}

/**
 * Serves the master board routes. Returns false when the request is not one of them (the caller handles it).
 * Routes: / and /home, /api/workspaces, /api/workspace?id=, /dashboard?ws= — all GET, all need the history token.
 */
export function handleHistoryRequest(req: IncomingMessage, res: ServerResponse, ctx: HistoryContext): boolean {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;
  const recordId = url.searchParams.get('ws');
  const isHome = path === '/' || path === '/home';
  const isRecordPage = path === '/dashboard' && recordId !== null;
  if (!isHome && !isRecordPage && path !== '/api/workspaces' && path !== '/api/workspace') return false;

  const text = (status: number, msg: string) => reply(res, status, 'text/plain', msg);
  const json = (status: number, body: unknown) => reply(res, status, 'application/json', JSON.stringify(body));

  if (req.method !== 'GET') {
    text(405, 'Method not allowed');
    return true;
  }
  // History is for the owner's own browser: refuse it through the public tunnel (and DNS rebinding), where the
  // Host header is not this machine.
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
    text(403, 'History is only served on this machine');
    return true;
  }
  if (!tokenMatches(url.searchParams.get('token'), ctx.token)) {
    text(401, 'Invalid token');
    return true;
  }

  const live = ctx.live?.() ?? null;
  const opts: HistoryOptions = { dataDir: ctx.dataDir, excludeId: live?.id };

  if (isHome) {
    reply(res, 200, 'text/html; charset=utf-8', getHomeHtml());
    return true;
  }
  if (path === '/api/workspaces') {
    const { workspaces, hidden } = listWorkspaces(opts);
    json(200, { workspaces: live ? [live, ...workspaces] : workspaces, hidden });
    return true;
  }

  // One workspace: /api/workspace?id= (data) or /dashboard?ws= (page)
  const id = isRecordPage ? recordId : url.searchParams.get('id');
  if (!isWorkspaceId(id)) {
    if (isRecordPage) text(400, 'Invalid workspace id');
    else json(400, { error: 'Invalid workspace id' });
    return true;
  }
  if (live && live.id === id && live.url) {
    // The running workspace is shown live, not as a stale snapshot.
    if (isRecordPage) reply(res, 302, 'text/plain', 'Workspace is live', { Location: live.url });
    else json(200, { live: true, url: live.url });
    return true;
  }
  const record = readWorkspace(id, opts);
  if (!record) {
    if (isRecordPage) text(404, 'Workspace not found');
    else json(404, { error: 'Workspace not found' });
    return true;
  }
  if (isRecordPage) reply(res, 200, 'text/html; charset=utf-8', getDashboardHtml(record.workspace.name));
  else json(200, record);
  return true;
}

/**
 * Standalone read-only viewer for when no hub runs: loopback only, random port, its own random token.
 * If a hub starts later, its workspace is listed as live and links to the hub's own master board.
 */
export function startViewer(dataDir?: string): Promise<{ url: string; close: () => void }> {
  const token = randomBytes(32).toString('base64url');
  const live = (): WorkspaceSummary | null => {
    const hub = findRunningHub();
    const url = hub?.homeUrl ?? hub?.dashboardUrl;
    if (!hub || !url) return null;
    const path = join(dataDir ?? DATA_DIR, `${hub.workspaceId}.db`);
    const s = isWorkspaceId(hub.workspaceId) ? readSummary(hub.workspaceId, path, Date.now()) : null;
    return {
      id: hub.workspaceId,
      lastActiveAt: Date.now(),
      counts: s?.counts ?? { tasks: 0, tasksDone: 0, findings: 0, urgent: 0, specs: 0, members: 0 },
      people: s?.people ?? [],
      name: hub.workspaceName,
      live: true,
      url,
    };
  };
  const server = createServer((req, res) => {
    if (handleHistoryRequest(req, res, { token, live, dataDir })) return;
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}/home?token=${token}`, close: () => server.close() });
    });
  });
}
