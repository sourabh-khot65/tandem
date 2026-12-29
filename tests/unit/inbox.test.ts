import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_ENTRY_CHARS,
  MAX_PENDING,
  appendInbox,
  clearInbox,
  inboxIsEmpty,
  inboxKey,
  listInbox,
  pruneInboxes,
  removeInbox,
} from '../../src/shared/inbox.js';

let dir: string;
const contents = (key: string) => listInbox(key).map((p) => p.entry.content);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'intandem-inbox-'));
  process.env.INTANDEM_CONFIG_DIR = dir;
});

afterEach(() => {
  delete process.env.INTANDEM_CONFIG_DIR;
  rmSync(dir, { recursive: true, force: true });
});

describe('inboxKey', () => {
  it('uses the session id, made safe as a filename', () => {
    expect(inboxKey({ CLAUDE_CODE_SESSION_ID: 'abc-123' })).toBe('abc-123');
    expect(inboxKey({ CLAUDE_CODE_SESSION_ID: '../../etc/passwd' })).toBe('______etc_passwd');
  });

  it('falls back to a stable hash of the project dir', () => {
    const a = inboxKey({ CLAUDE_PROJECT_DIR: '/work/a' });
    expect(a).toMatch(/^dir-[0-9a-f]{16}$/);
    expect(inboxKey({ CLAUDE_PROJECT_DIR: '/work/a' })).toBe(a);
    expect(inboxKey({ CLAUDE_PROJECT_DIR: '/work/b' })).not.toBe(a);
  });
});

describe('inbox', () => {
  it('lists appended entries in arrival order, with private permissions', () => {
    for (let i = 0; i < 25; i++) appendInbox('k', { ts: i, content: `m${i}`, meta: { peer: 'ann' } });
    expect(contents('k')).toEqual(Array.from({ length: 25 }, (_, i) => `m${i}`));
    expect(statSync(join(dir, 'inbox', 'k')).mode & 0o777).toBe(0o700);
    expect(statSync(listInbox('k')[0].file).mode & 0o777).toBe(0o600);
  });

  it('listing does not consume: entries stay until removed', () => {
    appendInbox('k', { ts: 1, content: 'one' });
    appendInbox('k', { ts: 2, content: 'two' });
    const [first] = listInbox('k');
    expect(contents('k')).toEqual(['one', 'two']);

    removeInbox([first.file]);
    appendInbox('k', { ts: 3, content: 'three' }); // arrives while the reader is mid-delivery
    expect(contents('k')).toEqual(['two', 'three']);
  });

  it('is empty for a missing inbox and after everything is removed', () => {
    expect(inboxIsEmpty('nope')).toBe(true);
    expect(listInbox('nope')).toEqual([]);
    appendInbox('k', { ts: 1, content: 'x' });
    expect(inboxIsEmpty('k')).toBe(false);
    removeInbox(listInbox('k').map((p) => p.file));
    expect(inboxIsEmpty('k')).toBe(true);
  });

  it('drops a corrupt file and ignores half-written ones', () => {
    appendInbox('k', { ts: 1, content: 'ok' });
    const kdir = join(dir, 'inbox', 'k');
    writeFileSync(join(kdir, '000000000000001-000000-1.json'), '{not json');
    writeFileSync(join(kdir, '000000000000002-000000-1.json'), '"a string"');
    writeFileSync(join(kdir, '.999-in-flight.json.tmp'), '{"content":"partial"}');
    expect(contents('k')).toEqual(['ok']);
    expect(readdirSync(kdir).filter((n) => !n.startsWith('.'))).toHaveLength(1);
  });

  it('cuts oversized content and says how much was cut', () => {
    appendInbox('k', { ts: 1, content: 'x'.repeat(MAX_ENTRY_CHARS + 40) });
    const [c] = contents('k');
    expect(c.startsWith('x'.repeat(MAX_ENTRY_CHARS))).toBe(true);
    expect(c).toContain('[40 more characters cut]');
  });

  it('refuses new messages once the inbox is full', () => {
    for (let i = 0; i < MAX_PENDING; i++) expect(appendInbox('k', { ts: i, content: 'x' })).toBe(true);
    expect(appendInbox('k', { ts: 0, content: 'overflow' })).toBe(false);
    expect(listInbox('k')).toHaveLength(MAX_PENDING);
  });

  it('never writes through a symlink planted as the inbox directory entry', () => {
    const target = join(dir, 'victim.txt');
    writeFileSync(target, 'untouched');
    mkdirSync(join(dir, 'inbox', 'k'), { recursive: true });
    // The writer's counter is module state, so plant a symlink at every temp name it could use next.
    const realNow = Date.now;
    Date.now = () => 42;
    try {
      for (let s = 0; s < 2000; s++) {
        const name = `.${String(42).padStart(15, '0')}-${String(s).padStart(6, '0')}-${process.pid}.json.tmp`;
        symlinkSync(target, join(dir, 'inbox', 'k', name));
      }
      expect(() => appendInbox('k', { ts: 1, content: 'payload' })).toThrow();
    } finally {
      Date.now = realNow;
    }
    expect(statSync(target).size).toBe('untouched'.length);
  });

  it('clearInbox removes the inbox and tolerates a missing one', () => {
    appendInbox('k', { ts: 1, content: 'x' });
    clearInbox('k');
    clearInbox('k');
    expect(listInbox('k')).toEqual([]);
  });

  it('pruneInboxes removes only inboxes left by dead sessions', () => {
    appendInbox('old', { ts: 1, content: 'x' });
    appendInbox('fresh', { ts: 1, content: 'y' });
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    utimesSync(join(dir, 'inbox', 'old'), twoDaysAgo, twoDaysAgo);
    pruneInboxes();
    expect(readdirSync(join(dir, 'inbox'))).toEqual(['fresh']);
  });
});
