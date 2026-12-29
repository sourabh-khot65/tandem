// Registers this package's folder with Claude Code as a plugin, so a plain `claude` loads
// InTandem's tools and message hooks with no flags and no per-project .mcp.json.
import { execFileSync } from 'node:child_process';
import { dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ID = 'intandem@intandem';
export type PluginResult = 'present' | 'installed' | 'unavailable';
type Run = (args: string[]) => string;

const runClaude: Run = (args) =>
  execFileSync('claude', args, {
    encoding: 'utf-8',
    timeout: 60_000,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32', // claude is a .cmd shim on Windows
  });

/** dist/shared/plugin-install.js -> the package root, which holds .claude-plugin/ */
export function packageRoot(): string {
  return dirname(dirname(dirname(fileURLToPath(import.meta.url))));
}

export function ensurePlugin(root: string = packageRoot(), run: Run = runClaude): PluginResult {
  // npx runs from a cache folder npm may delete at any time, so it cannot back an installed plugin.
  if (root.split(sep).includes('_npx')) return 'unavailable';
  try {
    const plugins = JSON.parse(run(['plugin', 'list', '--json'])) as { id?: string }[];
    if (plugins.some((p) => p.id === PLUGIN_ID)) return 'present';
    run(['plugin', 'marketplace', 'add', root]);
    run(['plugin', 'install', PLUGIN_ID]);
    return 'installed';
  } catch {
    // Claude Code is missing, too old for plugins, or refused the install.
    return 'unavailable';
  }
}
