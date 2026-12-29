import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WorkspaceConfig } from '../../src/shared/types.js';

const config: WorkspaceConfig = {
  hubUrl: 'ws://127.0.0.1:1',
  workspaceId: 'TNM-test',
  token: 't',
  username: 'Alice',
  workspaceName: 'w',
};

let dir: string;
let home: string;
let other: string;
const origCwd = process.cwd();

// Each test gets its own config folder; the modules read it once, at import.
async function load() {
  vi.resetModules();
  return {
    ...(await import('../../src/shared/config.js')),
    ...(await import('../../src/shared/hub-lifecycle.js')),
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'intandem-scope-'));
  process.env.INTANDEM_CONFIG_DIR = join(dir, 'cfg');
  home = join(dir, 'project-a');
  other = join(dir, 'project-b');
  mkdirSync(home);
  mkdirSync(other);
  process.chdir(home);
});

afterEach(() => {
  process.chdir(origCwd);
  delete process.env.INTANDEM_CONFIG_DIR;
  rmSync(dir, { recursive: true, force: true });
});

describe('workspace config is scoped to the folder it was saved from', () => {
  // A second process is simulated by removing this process's own session file.
  async function savedBySomeoneElse() {
    const m = await load();
    m.saveWorkspaceConfig(config);
    rmSync(join(process.env.INTANDEM_CONFIG_DIR!, 'sessions'), { recursive: true });
    return m;
  }

  it('is found by another session in the same folder', async () => {
    const m = await savedBySomeoneElse();
    expect(m.loadWorkspaceConfig()?.workspaceId).toBe('TNM-test');
  });

  it('is not found by a session in a different folder', async () => {
    const m = await savedBySomeoneElse();
    process.chdir(other);
    expect(m.loadWorkspaceConfig()).toBeNull();
    expect(m.loadWorkspaceConfig({ anyFolder: true })?.workspaceId).toBe('TNM-test');
  });

  it('is not cleared by a session that ends in a different folder', async () => {
    const m = await savedBySomeoneElse();
    process.chdir(other);
    m.clearWorkspaceConfig();
    process.chdir(home);
    expect(m.loadWorkspaceConfig()?.workspaceId).toBe('TNM-test');
    m.clearWorkspaceConfig();
    expect(m.loadWorkspaceConfig()).toBeNull();
  });
});

describe('takeover lock', () => {
  it('lets only one session replace a dead hub at a time', async () => {
    const m = await load();
    expect(m.acquireTakeoverLock()).toBe(true);
    expect(m.acquireTakeoverLock()).toBe(false);
    m.releaseTakeoverLock();
    expect(m.acquireTakeoverLock()).toBe(true);
  });

  it('is taken over when its holder died without releasing it', async () => {
    const m = await load();
    expect(m.acquireTakeoverLock()).toBe(true);
    const old = new Date(Date.now() - 60_000);
    utimesSync(join(process.env.INTANDEM_CONFIG_DIR!, 'takeover.lock'), old, old);
    expect(m.acquireTakeoverLock()).toBe(true);
  });
});
