import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ECHO = 'console.log(JSON.stringify(process.argv.slice(2)));';

/** A copy of the plugin as a GitHub install has it: the launcher and package.json, no dist/. */
function checkout(): string {
  const root = mkdtempSync(join(tmpdir(), 'intandem-run-'));
  mkdirSync(join(root, 'plugin'));
  cpSync('plugin/run.mjs', join(root, 'plugin', 'run.mjs'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  return root;
}

function run(root: string, data: string, args: string[]) {
  return spawnSync(process.execPath, [join(root, 'plugin', 'run.mjs'), ...args], {
    encoding: 'utf-8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: data, PATH: '' }, // an empty PATH proves npm is never run
  });
}

describe('plugin launcher', () => {
  it('runs the built code beside it and hands over the arguments', () => {
    const root = checkout();
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'dist', 'hook.js'), ECHO);
    const r = run(root, join(root, 'data'), ['hook', 'prompt']);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('["prompt"]');
  });

  it('runs the release already installed in the data folder when there is no dist', () => {
    const root = checkout();
    const pkg = join(root, 'data', 'node_modules', 'intandem');
    mkdirSync(join(pkg, 'dist'), { recursive: true });
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ version: '9.9.9', type: 'module' }));
    writeFileSync(join(pkg, 'dist', 'cli.js'), ECHO);
    const r = run(root, join(root, 'data'), ['cli', 'channel']);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('["channel"]');
  });

  it('a hook stays silent and installs nothing when no release is installed yet', () => {
    const root = checkout();
    const r = run(root, join(root, 'data'), ['hook']);
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toBe('');
  });

  it('the server start reports a failed install and how to fix it', () => {
    const root = checkout();
    const r = run(root, join(root, 'data'), ['cli', 'channel']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('npm install -g intandem && intandem install');
  });
});
