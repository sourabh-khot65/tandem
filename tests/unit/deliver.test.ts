import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeliver } from '../../src/channel/server.js';
import { listInbox } from '../../src/shared/inbox.js';

const dir = mkdtempSync(join(tmpdir(), 'intandem-deliver-'));
process.env.INTANDEM_CONFIG_DIR = dir;

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('createDeliver', () => {
  const params = { content: 'hello', meta: { peer: 'ann', type: 'chat' } };

  it('writes to the inbox by default and sends no notification', () => {
    const notify = vi.fn();
    createDeliver(notify, { CLAUDE_CODE_SESSION_ID: 's1' })(params);
    expect(notify).not.toHaveBeenCalled();
    expect(listInbox('s1').map((p) => p.entry)).toEqual([{ ts: expect.any(Number), ...params }]);
  });

  it('sends the channel notification in channel mode and writes no inbox', () => {
    const notify = vi.fn();
    createDeliver(notify, { CLAUDE_CODE_SESSION_ID: 's2', INTANDEM_DELIVERY: 'channel' })(params);
    expect(notify).toHaveBeenCalledWith({ method: 'notifications/claude/channel', params });
    expect(listInbox('s2')).toEqual([]);
  });
});
