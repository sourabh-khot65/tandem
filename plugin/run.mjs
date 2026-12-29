#!/usr/bin/env node
// Starts InTandem's built code for the plugin's hooks and MCP server: `run.mjs hook|cli [args]`.
// An npm install has dist/ beside this folder. A GitHub install has only the source, so the
// matching npm release is installed once into the plugin's data folder and run from there.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const kind = process.argv[2];
const file = kind === 'hook' ? 'hook.js' : 'cli.js';

function versionIn(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
  } catch {
    return undefined;
  }
}

function distDir() {
  const local = join(root, 'dist');
  if (existsSync(join(local, file))) return local;

  const version = versionIn(root);
  const data = process.env.CLAUDE_PLUGIN_DATA || join(homedir(), '.tandem', 'plugin');
  const pkg = join(data, 'node_modules', 'intandem');
  if (versionIn(pkg) !== version) {
    // Hooks run on every prompt and tool call, so they never install; the server start does.
    if (kind === 'hook') return null;
    mkdirSync(data, { recursive: true });
    const done = spawnSync('npm', ['install', '--prefix', data, '--no-audit', '--no-fund', `intandem@${version}`], {
      stdio: ['ignore', 'ignore', 'inherit'], // stdout belongs to the MCP protocol
      shell: process.platform === 'win32',
    });
    if (done.status !== 0) {
      console.error(
        `InTandem: could not install intandem@${version} from npm. Run: npm install -g intandem && intandem install`,
      );
      process.exit(1);
    }
  }
  return join(pkg, 'dist');
}

const dir = distDir();
if (dir) {
  const target = join(dir, file);
  process.argv.splice(1, 2, target); // the built entry points read their own path and arguments
  await import(pathToFileURL(target).href);
}
