import { describe, it, expect } from 'vitest';
import { ensurePlugin, PLUGIN_ID } from '../../src/shared/plugin-install.js';

function fakeClaude(listOutput: string) {
  const calls: string[][] = [];
  const run = (args: string[]) => {
    calls.push(args);
    return args[1] === 'list' ? listOutput : '';
  };
  return { calls, run };
}

describe('ensurePlugin', () => {
  it('does nothing when the plugin is already installed', () => {
    const { calls, run } = fakeClaude(JSON.stringify([{ id: PLUGIN_ID }]));
    expect(ensurePlugin('/opt/intandem', run)).toBe('present');
    expect(calls).toHaveLength(1);
  });

  it('adds the package folder as a marketplace and installs from it', () => {
    const { calls, run } = fakeClaude(JSON.stringify([{ id: 'other@x' }]));
    expect(ensurePlugin('/opt/intandem', run)).toBe('installed');
    expect(calls.slice(1)).toEqual([
      ['plugin', 'marketplace', 'add', '/opt/intandem'],
      ['plugin', 'install', PLUGIN_ID],
    ]);
  });

  it('refuses to install from an npx cache folder', () => {
    const { calls, run } = fakeClaude('[]');
    expect(ensurePlugin('/home/u/.npm/_npx/abc/node_modules/intandem', run)).toBe('unavailable');
    expect(calls).toHaveLength(0);
  });

  it('reports unavailable when Claude Code cannot be run', () => {
    const run = () => {
      throw new Error('ENOENT');
    };
    expect(ensurePlugin('/opt/intandem', run)).toBe('unavailable');
  });
});
