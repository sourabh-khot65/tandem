// Per-session inbox of incoming peer messages, written by the channel server and
// read by the Claude Code hook (src/hook.ts). Only node: built-ins — the hook
// loads this after every tool call.
//
// One file per message: a writer and a reader never touch the same file, so
// nothing is lost or reordered, and a message is deleted only after delivery.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface InboxEntry {
  ts: number;
  content: string;
  meta?: Record<string, unknown>;
}

export interface PendingEntry {
  file: string;
  entry: InboxEntry;
}

/** Longer content is cut: a hook can hand Claude about 10,000 characters in all. */
export const MAX_ENTRY_CHARS = 6000;
/** With no hook reading (plugin not installed) the inbox must not grow forever. */
export const MAX_PENDING = 500;

// INTANDEM_CONFIG_DIR overrides ~/.tandem (inbox only) so tests never touch the real one.
function inboxRoot(): string {
  return join(process.env.INTANDEM_CONFIG_DIR || join(homedir(), '.tandem'), 'inbox');
}

export function inboxDir(key: string): string {
  return join(inboxRoot(), key);
}

/** The MCP server and the hook commands of one Claude Code session compute the same key. */
export function inboxKey(env: NodeJS.ProcessEnv = process.env): string {
  // shortcut: keyed by session id, which may change after /clear while the MCP server keeps the old one; upgrade to a pid-based key if that is confirmed
  const key =
    env.CLAUDE_CODE_SESSION_ID ||
    'dir-' +
      createHash('sha256')
        .update(env.CLAUDE_PROJECT_DIR ?? process.cwd())
        .digest('hex')
        .slice(0, 16);
  return key.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 128);
}

let seq = 0;

/** Queue one message. Returns false when the inbox is full and the message was dropped. */
export function appendInbox(key: string, entry: InboxEntry): boolean {
  const dir = inboxDir(key);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (readdirSync(dir).filter(isEntryFile).length >= MAX_PENDING) return false;

  const cut = entry.content.length - MAX_ENTRY_CHARS;
  const content = cut > 0 ? `${entry.content.slice(0, MAX_ENTRY_CHARS)}… [${cut} more characters cut]` : entry.content;
  // Zero-padded time, then a per-process counter: file names sort in arrival order.
  const name = `${String(Date.now()).padStart(15, '0')}-${String(seq++).padStart(6, '0')}-${process.pid}.json`;
  const tmp = join(dir, `.${name}.tmp`);
  // 'wx' refuses an existing path, so a planted symlink is never written through.
  writeFileSync(tmp, JSON.stringify({ ...entry, content }), { mode: 0o600, flag: 'wx' });
  renameSync(tmp, join(dir, name)); // readers only ever see complete files
  return true;
}

function isEntryFile(name: string): boolean {
  return name.endsWith('.json') && !name.startsWith('.');
}

/** Pending messages, oldest first. Unreadable files are removed so they cannot block the queue. */
export function listInbox(key: string): PendingEntry[] {
  const dir = inboxDir(key);
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const pending: PendingEntry[] = [];
  for (const name of names.filter(isEntryFile).sort()) {
    const file = join(dir, name);
    try {
      const entry = JSON.parse(readFileSync(file, 'utf-8'));
      if (typeof entry?.content !== 'string') throw new Error('not an inbox entry');
      pending.push({ file, entry });
    } catch {
      rmSync(file, { force: true });
    }
  }
  return pending;
}

/** True when nothing is pending. Cheap: one directory read, no file is opened. */
export function inboxIsEmpty(key: string): boolean {
  try {
    return !readdirSync(inboxDir(key)).some(isEntryFile);
  } catch {
    return true;
  }
}

export function removeInbox(files: string[]): void {
  for (const file of files) rmSync(file, { force: true });
}

export function clearInbox(key: string): void {
  rmSync(inboxDir(key), { recursive: true, force: true });
}

/** Remove inboxes of sessions that ended without cleanup (crash, kill). */
export function pruneInboxes(maxAgeMs = 24 * 60 * 60 * 1000): void {
  let keys: string[];
  try {
    keys = readdirSync(inboxRoot());
  } catch {
    return;
  }
  for (const key of keys) {
    const path = join(inboxRoot(), key);
    try {
      if (Date.now() - statSync(path).mtimeMs > maxAgeMs) rmSync(path, { recursive: true, force: true });
    } catch {
      /* gone already */
    }
  }
}
