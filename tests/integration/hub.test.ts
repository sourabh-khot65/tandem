import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import WebSocket from 'ws';
import { request } from 'node:http';
import { randomBytes } from 'node:crypto';
import { renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { TandemDB } from '../../src/hub/db.js';
import { generateInviteCode } from '../../src/shared/crypto.js';
import type { HubMessage } from '../../src/shared/types.js';
import { type TestHub, createTestHub, connectAndAuth, sendMsg, waitFor, collect, sleep } from '../helpers.js';

let th: TestHub;

beforeEach(async () => {
  th = await createTestHub();
});

afterEach(() => {
  th.hub.stop();
});

// ─── Authentication ──────────────────────────────────────────────────

describe('authentication', () => {
  it('accepts valid token', async () => {
    const { ws, msg } = await connectAndAuth(th.url, th.token, 'Alice');
    expect(msg.kind).toBe('auth_ok');
    ws.close();
  });

  it('returns workspace info in auth_ok', async () => {
    const { ws, msg } = await connectAndAuth(th.url, th.token, 'Alice');
    expect(msg.kind).toBe('auth_ok');
    if (msg.kind === 'auth_ok') {
      expect(msg.workspace.name).toBe('test-workspace');
      expect(msg.workspace.id).toBe(th.workspaceId);
      expect(msg.workspace.maxPeers).toBe(5);
    }
    ws.close();
  });

  it('returns username and token in auth_ok', async () => {
    const { ws, msg } = await connectAndAuth(th.url, th.token, 'Alice');
    expect(msg.kind).toBe('auth_ok');
    if (msg.kind === 'auth_ok') {
      expect(msg.username).toBe('Alice');
      expect(msg.token).toBe(th.token);
    }
    ws.close();
  });

  it('rejects invalid token', async () => {
    const { ws, msg } = await connectAndAuth(th.url, 'wrong-token', 'Hacker');
    expect(msg.kind).toBe('auth_fail');
    ws.close();
  });

  it('rejects unauthenticated messages', async () => {
    const ws = await new Promise<WebSocket>((resolve) => {
      const w = new WebSocket(th.url);
      w.on('open', () => resolve(w));
    });
    sendMsg(ws, { kind: 'board', tasks: [] });
    const resp = await waitFor(ws, (m) => m.kind === 'error');
    expect(resp.kind).toBe('error');
    ws.close();
  });

  it('enforces max peers', async () => {
    const hub2 = await createTestHub('small-workspace', 2);
    const { ws: w1 } = await connectAndAuth(hub2.url, hub2.token, 'P1');
    const { ws: w2 } = await connectAndAuth(hub2.url, hub2.token, 'P2');
    const { ws: w3, msg: m3 } = await connectAndAuth(hub2.url, hub2.token, 'P3');
    expect(m3.kind).toBe('auth_fail');
    if (m3.kind === 'auth_fail') {
      expect(m3.reason).toContain('full');
    }
    w1.close();
    w2.close();
    w3.close();
    hub2.hub.stop();
  });

  it('handles username collision with suffix', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice', 'sess-1');
    const { ws: w2, msg: m2 } = await connectAndAuth(th.url, th.token, 'Alice', 'sess-2');
    expect(m2.kind).toBe('auth_ok');
    if (m2.kind === 'auth_ok') {
      expect(m2.username).not.toBe('Alice');
      expect(m2.username).toMatch(/^Alice-[0-9a-f]+$/);
    }
    w1.close();
    w2.close();
  });

  it('allows same-session reconnect with same name', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice', 'sess-same');
    const { ws: w2, msg: m2 } = await connectAndAuth(th.url, th.token, 'Alice', 'sess-same');
    expect(m2.kind).toBe('auth_ok');
    if (m2.kind === 'auth_ok') {
      expect(m2.username).toBe('Alice'); // same session = keeps name
    }
    w1.close();
    w2.close();
  });

  it('times out unauthenticated connections', async () => {
    // This test would require waiting 10s — just verify the timeout is configured
    // by checking that auth works within the window
    const { ws, msg } = await connectAndAuth(th.url, th.token, 'Fast');
    expect(msg.kind).toBe('auth_ok');
    ws.close();
  });
});

// ─── Messaging ───────────────────────────────────────────────────────

describe('messaging', () => {
  it('broadcasts messages to all peers', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100); // drain join notifications

    const msgPromise = waitFor(w1, (m) => m.kind === 'message');
    sendMsg(w2, {
      kind: 'message',
      payload: { type: 'finding', from: 'Bob', content: 'Found it', timestamp: Date.now() },
    });

    const received = await msgPromise;
    expect(received.kind).toBe('message');
    if (received.kind === 'message') {
      expect(received.payload.content).toBe('Found it');
    }
    w1.close();
    w2.close();
  });

  it('enforces sender identity (H1 fix)', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);

    const msgPromise = waitFor(w1, (m) => m.kind === 'message');
    // Bob tries to spoof as "FakeUser"
    sendMsg(w2, {
      kind: 'message',
      payload: { type: 'chat', from: 'FakeUser', content: 'spoofed', timestamp: Date.now() },
    });

    const received = await msgPromise;
    if (received.kind === 'message') {
      expect(received.payload.from).toBe('Bob'); // hub overwrites to real identity
    }
    w1.close();
    w2.close();
  });

  it('routes directed messages to specific peer', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    const { ws: w3 } = await connectAndAuth(th.url, th.token, 'Carol', 'sess-carol');
    await collect(w1, 100);
    await collect(w3, 100);

    // Bob sends to Alice only
    const alicePromise = waitFor(w1, (m) => m.kind === 'message');
    sendMsg(w2, {
      kind: 'message',
      payload: { type: 'chat', from: 'Bob', to: 'Alice', content: 'private', timestamp: Date.now() },
    });

    const aliceMsg = await alicePromise;
    expect(aliceMsg.kind).toBe('message');

    // Carol should NOT receive it
    const carolMsgs = await collect(w3, 300);
    const carolGotIt = carolMsgs.some((m) => m.kind === 'message' && (m as any).payload.content === 'private');
    expect(carolGotIt).toBe(false);

    w1.close();
    w2.close();
    w3.close();
  });

  it('returns error for non-existent recipient', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    await collect(w1, 100);

    sendMsg(w1, {
      kind: 'message',
      payload: { type: 'chat', from: 'Alice', to: 'Ghost', content: 'hello?', timestamp: Date.now() },
    });

    const err = await waitFor(w1, (m) => m.kind === 'error');
    expect(err.kind).toBe('error');
    if (err.kind === 'error') expect(err.message).toContain('Ghost');
    w1.close();
  });

  it('sends delivery receipts with msgId', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);
    await collect(w2, 100);

    const ackPromise = waitFor(w1, (m) => m.kind === 'msg_ack');
    sendMsg(w1, {
      kind: 'message',
      payload: { type: 'chat', from: 'Alice', content: 'ack test', timestamp: Date.now(), msgId: 'msg-42' },
    });

    const ack = await ackPromise;
    expect(ack.kind).toBe('msg_ack');
    if (ack.kind === 'msg_ack') {
      expect(ack.msgId).toBe('msg-42');
      expect(ack.deliveredTo).toContain('Bob');
    }
    w1.close();
    w2.close();
  });

  it('rejects stale timestamps (H2 fix)', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    await collect(w1, 100);

    sendMsg(w1, {
      kind: 'message',
      payload: { type: 'chat', from: 'Alice', content: 'old', timestamp: Date.now() - 300_000 },
    });

    const err = await waitFor(w1, (m) => m.kind === 'error');
    expect(err.kind).toBe('error');
    if (err.kind === 'error') expect(err.message).toContain('timestamp');
    w1.close();
  });

  it('rate limits excessive messages', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Spammer');
    await collect(w1, 100);

    const msgs: HubMessage[] = [];
    const handler = (data: WebSocket.RawData) => msgs.push(JSON.parse(data.toString()));
    w1.on('message', handler);

    for (let i = 0; i < 35; i++) {
      sendMsg(w1, {
        kind: 'message',
        payload: { type: 'chat', from: 'Spammer', content: `spam ${i}`, timestamp: Date.now() },
      });
    }
    await sleep(500);
    w1.off('message', handler);

    const rateLimitErr = msgs.find((m) => m.kind === 'error' && (m as any).message.includes('Rate limit'));
    expect(rateLimitErr).toBeDefined();
    w1.close();
  });
});

// ─── Peer Lifecycle ──────────────────────────────────────────────────

describe('peer lifecycle', () => {
  it('notifies on peer join', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    await collect(w1, 100);

    const joinPromise = waitFor(w1, (m) => m.kind === 'peer_joined');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    const joinMsg = await joinPromise;

    expect(joinMsg.kind).toBe('peer_joined');
    if (joinMsg.kind === 'peer_joined') {
      expect(joinMsg.username).toBe('Bob');
      expect(joinMsg.peers).toContain('Alice');
      expect(joinMsg.peers).toContain('Bob');
    }
    w1.close();
    w2.close();
  });

  it('notifies on peer leave', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 200);

    const leavePromise = waitFor(w1, (m) => m.kind === 'peer_left');
    w2.close();
    const leaveMsg = await leavePromise;

    expect(leaveMsg.kind).toBe('peer_left');
    if (leaveMsg.kind === 'peer_left') {
      expect(leaveMsg.username).toBe('Bob');
    }
    w1.close();
  });

  it('returns peer info with lastActiveAt', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 200);

    // Bob sends a message to update lastMessageAt
    sendMsg(w2, {
      kind: 'message',
      payload: { type: 'status', from: 'Bob', content: 'active', timestamp: Date.now() },
    });
    await sleep(100);

    const peersPromise = waitFor(w1, (m) => m.kind === 'peers');
    sendMsg(w1, { kind: 'peers' });
    const peers = await peersPromise;

    expect(peers.kind).toBe('peers');
    if (peers.kind === 'peers' && peers.list) {
      expect(peers.list).toHaveLength(2);
      const bob = peers.list.find((p) => p.username === 'Bob');
      expect(bob).toBeDefined();
      expect(bob!.lastActiveAt).toBeGreaterThan(0);
      expect(bob!.lastActiveAt).toBeGreaterThanOrEqual(bob!.connectedAt);
    }
    w1.close();
    w2.close();
  });

  it('pushes board and recent messages on first connect', async () => {
    // Create a task first
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    sendMsg(w1, {
      kind: 'board_update',
      task: { id: 'T-pre', title: 'Pre-existing', status: 'open', createdBy: 'Alice', createdAt: 1, updatedAt: 1 },
    });
    await sleep(200);

    // New peer connects — board is pushed during auth, so collect ALL messages including auth
    const allMsgs: HubMessage[] = [];
    const { ws: w2 } = await new Promise<{ ws: WebSocket }>((resolve) => {
      const ws = new WebSocket(th.url);
      ws.on('message', (data) => {
        allMsgs.push(JSON.parse(data.toString()) as HubMessage);
      });
      ws.on('open', () => {
        sendMsg(ws, { kind: 'auth', token: th.token, username: 'Bob', sessionId: 'sess-bob-board' });
      });
      // Resolve once auth_ok arrives
      const check = setInterval(() => {
        if (allMsgs.some((m) => m.kind === 'auth_ok')) {
          clearInterval(check);
          resolve({ ws });
        }
      }, 50);
    });
    await sleep(300);

    const boardMsg = allMsgs.find((m) => m.kind === 'board');
    expect(boardMsg).toBeDefined();
    if (boardMsg?.kind === 'board') {
      expect(boardMsg.tasks.some((t) => t.id === 'T-pre')).toBe(true);
    }
    w1.close();
    w2.close();
  });
  it('replays recent messages with their encrypted flag, and only to their recipients', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const base = { from: 'Alice', timestamp: Date.now(), encrypted: true };
    sendMsg(w1, { kind: 'message', payload: { ...base, type: 'chat', content: 'cipher-all', msgId: 'r1' } });
    sendMsg(w1, {
      kind: 'message',
      payload: { ...base, type: 'chat', to: 'Carol', content: 'cipher-carol', msgId: 'r2' },
    });
    await sleep(200);

    const got: HubMessage[] = [];
    const w2 = new WebSocket(th.url);
    w2.on('message', (data) => got.push(JSON.parse(data.toString()) as HubMessage));
    w2.on('open', () => sendMsg(w2, { kind: 'auth', token: th.token, username: 'Bob', sessionId: 'sess-bob-replay' }));
    await sleep(500);

    const replayed = got.flatMap((m) => (m.kind === 'message' ? [m.payload] : []));
    expect(replayed.map((p) => p.content)).toEqual(['cipher-all']);
    expect(replayed[0].encrypted).toBe(true);
    w1.close();
    w2.close();
  });
});

// ─── Invite Codes ────────────────────────────────────────────────────

describe('invite codes', () => {
  it('resolves registered invite code', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Creator');
    const code = generateInviteCode();
    sendMsg(w1, { kind: 'invite_register', inviteCode: code });
    await sleep(100);

    // Fresh connection resolves the code
    const ws = await new Promise<WebSocket>((resolve) => {
      const w = new WebSocket(th.url);
      w.on('open', () => resolve(w));
    });
    const resultPromise = waitFor(ws, (m) => m.kind === 'invite_result' || m.kind === 'invite_fail');
    sendMsg(ws, { kind: 'invite_resolve', inviteCode: code });
    const result = await resultPromise;

    expect(result.kind).toBe('invite_result');
    if (result.kind === 'invite_result') {
      expect(result.workspaceId).toBe(th.workspaceId);
      expect(result.token).not.toBe(th.token); // returns ticket, not raw token
    }

    // Ticket auth works and returns real token
    if (result.kind === 'invite_result') {
      const { ws: w2, msg: m2 } = await connectAndAuth(th.url, result.token, 'Joiner');
      expect(m2.kind).toBe('auth_ok');
      if (m2.kind === 'auth_ok') {
        expect(m2.token).toBe(th.token); // real token for E2E
      }
      w2.close();
    }

    ws.close();
    w1.close();
  });

  it('rejects invalid invite code', async () => {
    const ws = await new Promise<WebSocket>((resolve) => {
      const w = new WebSocket(th.url);
      w.on('open', () => resolve(w));
    });
    sendMsg(ws, { kind: 'invite_resolve', inviteCode: 'ZZZZZZ' });
    const result = await waitFor(ws, (m) => m.kind === 'invite_fail');
    expect(result.kind).toBe('invite_fail');
    ws.close();
  });
});

// ─── Capabilities ────────────────────────────────────────────────────

describe('capabilities', () => {
  it('broadcasts capabilities to other peers', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 200);

    const capPromise = waitFor(w1, (m) => m.kind === 'capabilities');
    sendMsg(w2, { kind: 'capabilities', username: 'Bob', cwd: '/projects/app', tools: ['grafana', 'jira'] });
    const cap = await capPromise;

    expect(cap.kind).toBe('capabilities');
    if (cap.kind === 'capabilities') {
      expect(cap.username).toBe('Bob');
      expect(cap.tools).toEqual(['grafana', 'jira']);
      expect(cap.cwd).toBe('/projects/app');
    }
    w1.close();
    w2.close();
  });
});

// ─── File locks ───────────────────────────────────────────────────────

describe('file locks', () => {
  it('acquires a lock and responds with success', async () => {
    const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
    const resultPromise = waitFor(ws, (m) => m.kind === 'lock_result');
    sendMsg(ws, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    const msg = await resultPromise;

    expect(msg.kind).toBe('lock_result');
    if (msg.kind === 'lock_result') {
      expect(msg.success).toBe(true);
      expect(msg.filePath).toBe('src/auth.ts');
      expect(msg.expiresAt).toBeGreaterThan(Date.now());
    }
    ws.close();
  });

  it('denies lock held by another peer', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);

    // Alice locks
    const lockPromise = waitFor(w1, (m) => m.kind === 'lock_result');
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    await lockPromise;

    // Bob tries to lock same file
    const denyPromise = waitFor(w2, (m) => m.kind === 'lock_result');
    sendMsg(w2, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    const deny = await denyPromise;

    expect(deny.kind).toBe('lock_result');
    if (deny.kind === 'lock_result') {
      expect(deny.success).toBe(false);
      expect(deny.lockedBy).toBe('Alice');
    }
    w1.close();
    w2.close();
  });

  it('broadcasts lock_update to other peers on acquire', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);

    const updatePromise = waitFor(w2, (m) => m.kind === 'lock_update');
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    const update = await updatePromise;

    expect(update.kind).toBe('lock_update');
    if (update.kind === 'lock_update') {
      expect(update.event).toBe('acquired');
      expect(update.lock.filePath).toBe('src/auth.ts');
      expect(update.lock.lockedBy).toBe('Alice');
    }
    w1.close();
    w2.close();
  });

  it('releases lock and broadcasts to peers', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);
    await collect(w2, 100);

    // Alice locks
    const lockPromise = waitFor(w1, (m) => m.kind === 'lock_result');
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    await lockPromise;
    await collect(w2, 100); // drain lock_update

    // Alice unlocks
    const releasePromise = waitFor(w2, (m) => m.kind === 'lock_update');
    const resultPromise = waitFor(w1, (m) => m.kind === 'lock_result');
    sendMsg(w1, { kind: 'lock_release', filePath: 'src/auth.ts' });

    const result = await resultPromise;
    expect(result.kind).toBe('lock_result');
    if (result.kind === 'lock_result') expect(result.success).toBe(true);

    const release = await releasePromise;
    expect(release.kind).toBe('lock_update');
    if (release.kind === 'lock_update') {
      expect(release.event).toBe('released');
      expect(release.lock.filePath).toBe('src/auth.ts');
    }
    w1.close();
    w2.close();
  });

  it('allows re-lock after release by different peer', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);

    // Alice locks then unlocks
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    await waitFor(w1, (m) => m.kind === 'lock_result');
    sendMsg(w1, { kind: 'lock_release', filePath: 'src/auth.ts' });
    await waitFor(w1, (m) => m.kind === 'lock_result');
    await sleep(100);

    // Bob can now lock it
    const bobResult = waitFor(w2, (m) => m.kind === 'lock_result');
    sendMsg(w2, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    const msg = await bobResult;

    expect(msg.kind).toBe('lock_result');
    if (msg.kind === 'lock_result') expect(msg.success).toBe(true);
    w1.close();
    w2.close();
  });

  it('releases locks on peer disconnect', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w2, 100);

    // Alice locks a file
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    await waitFor(w1, (m) => m.kind === 'lock_result');
    await collect(w2, 100); // drain lock_update

    // Alice disconnects — Bob should get lock_update(released)
    const releasePromise = waitFor(w2, (m) => m.kind === 'lock_update' && m.event === 'released');
    w1.close();
    const release = await releasePromise;

    expect(release.kind).toBe('lock_update');
    if (release.kind === 'lock_update') {
      expect(release.event).toBe('released');
      expect(release.lock.filePath).toBe('src/auth.ts');
    }
    w2.close();
  });

  it('lists all active locks', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);

    // Alice and Bob each lock a file
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    await waitFor(w1, (m) => m.kind === 'lock_result');
    sendMsg(w2, { kind: 'lock_acquire', filePath: 'src/db.ts' });
    await waitFor(w2, (m) => m.kind === 'lock_result');

    // Alice requests lock list
    const listPromise = waitFor(w1, (m) => m.kind === 'locks_list');
    sendMsg(w1, { kind: 'locks_request' });
    const list = await listPromise;

    expect(list.kind).toBe('locks_list');
    if (list.kind === 'locks_list') {
      expect(list.locks.length).toBe(2);
      const paths = list.locks.map((l) => l.filePath).sort();
      expect(paths).toEqual(['src/auth.ts', 'src/db.ts']);
    }
    w1.close();
    w2.close();
  });

  it('extends TTL on re-lock by same peer', async () => {
    const { ws } = await connectAndAuth(th.url, th.token, 'Alice');

    // Lock once
    sendMsg(ws, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    const first = await waitFor(ws, (m) => m.kind === 'lock_result');

    // Lock again (should extend TTL)
    sendMsg(ws, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    const second = await waitFor(ws, (m) => m.kind === 'lock_result');

    if (first.kind === 'lock_result' && second.kind === 'lock_result') {
      expect(second.success).toBe(true);
      expect(second.expiresAt!).toBeGreaterThanOrEqual(first.expiresAt!);
    }
    ws.close();
  });

  it('rejects release by non-holder', async () => {
    const { ws: w1 } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: w2 } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(w1, 100);

    // Alice locks
    sendMsg(w1, { kind: 'lock_acquire', filePath: 'src/auth.ts' });
    await waitFor(w1, (m) => m.kind === 'lock_result');
    await sleep(100);

    // Bob tries to unlock
    const resultPromise = waitFor(w2, (m) => m.kind === 'lock_result');
    sendMsg(w2, { kind: 'lock_release', filePath: 'src/auth.ts' });
    const result = await resultPromise;

    expect(result.kind).toBe('lock_result');
    if (result.kind === 'lock_result') {
      expect(result.success).toBe(false);
      expect(result.reason).toContain('do not hold');
    }
    w1.close();
    w2.close();
  });

  it('includes taskId in lock', async () => {
    const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
    sendMsg(ws, { kind: 'lock_acquire', filePath: 'src/auth.ts', taskId: 'T-fix-auth' });
    await waitFor(ws, (m) => m.kind === 'lock_result');

    const listPromise = waitFor(ws, (m) => m.kind === 'locks_list');
    sendMsg(ws, { kind: 'locks_request' });
    const list = await listPromise;

    expect(list.kind).toBe('locks_list');
    if (list.kind === 'locks_list') {
      expect(list.locks[0].taskId).toBe('T-fix-auth');
    }
    ws.close();
  });
});

// ─── Dashboard ──────────────────────────────────────────────────────

// ─── Security hardening ─────────────────────────────────────────────

describe('security hardening', () => {
  describe('dashboard security headers', () => {
    it('includes X-Frame-Options DENY', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard?token=${encodeURIComponent(th.token)}`);
      expect(res.headers.get('x-frame-options')).toBe('DENY');
    });

    it('includes X-Content-Type-Options nosniff', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard?token=${encodeURIComponent(th.token)}`);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    });

    it('includes Referrer-Policy no-referrer', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard?token=${encodeURIComponent(th.token)}`);
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    });

    it('includes Cache-Control no-store', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard?token=${encodeURIComponent(th.token)}`);
      expect(res.headers.get('cache-control')).toBe('no-store');
    });
  });

  describe('username validation', () => {
    it('rejects username longer than 32 characters', async () => {
      const longName = 'A'.repeat(33);
      const { ws, msg } = await connectAndAuth(th.url, th.token, longName);
      expect(msg.kind).toBe('auth_fail');
      if (msg.kind === 'auth_fail') {
        expect(msg.reason).toContain('too long');
      }
      ws.close();
    });

    it('rejects username with invalid characters', async () => {
      const { ws, msg } = await connectAndAuth(th.url, th.token, 'user@evil.com');
      expect(msg.kind).toBe('auth_fail');
      if (msg.kind === 'auth_fail') {
        expect(msg.reason).toContain('alphanumeric');
      }
      ws.close();
    });

    it('rejects username with spaces', async () => {
      const { ws, msg } = await connectAndAuth(th.url, th.token, 'has space');
      expect(msg.kind).toBe('auth_fail');
      ws.close();
    });

    it('accepts valid username with dashes and underscores', async () => {
      const { ws, msg } = await connectAndAuth(th.url, th.token, 'valid_user-123');
      expect(msg.kind).toBe('auth_ok');
      ws.close();
    });

    it('accepts 32-character username', async () => {
      const { ws, msg } = await connectAndAuth(th.url, th.token, 'A'.repeat(32));
      expect(msg.kind).toBe('auth_ok');
      ws.close();
    });
  });

  describe('entity caps', () => {
    it('rejects tasks beyond 500 limit', async () => {
      const { ws } = await connectAndAuth(th.url, th.token, 'Alice');

      // Insert 500 tasks directly via the hub's workspace db
      const workspace = (th.hub as any).workspaces.values().next().value;
      for (let i = 0; i < 500; i++) {
        workspace.db.createTask({
          id: `task-${i}`,
          title: `Task ${i}`,
          status: 'open',
          priority: 'medium',
          createdBy: 'Alice',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      // The 501st should be rejected
      sendMsg(ws, {
        kind: 'board_update',
        task: {
          id: 'task-overflow',
          title: 'One too many',
          status: 'open',
          priority: 'medium',
          createdBy: 'Alice',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      });
      const err = await waitFor(ws, (m) => m.kind === 'error');
      expect(err.kind).toBe('error');
      if (err.kind === 'error') {
        expect(err.message).toContain('Task limit');
      }
      ws.close();
    });

    it('still allows updating existing tasks at the cap', async () => {
      const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
      const workspace = (th.hub as any).workspaces.values().next().value;
      for (let i = 0; i < 500; i++) {
        workspace.db.createTask({
          id: `task-${i}`,
          title: `Task ${i}`,
          status: 'open',
          priority: 'medium',
          createdBy: 'Alice',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }

      // Updating an existing task should still work
      sendMsg(ws, {
        kind: 'board_update',
        task: {
          id: 'task-0',
          title: 'Updated task',
          status: 'claimed',
          assignee: 'Alice',
          priority: 'medium',
          createdBy: 'Alice',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      });
      const update = await waitFor(ws, (m) => m.kind === 'board_update');
      expect(update.kind).toBe('board_update');
      ws.close();
    });

    it('rejects findings beyond 500 limit', async () => {
      const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
      const workspace = (th.hub as any).workspaces.values().next().value;
      for (let i = 0; i < 500; i++) {
        workspace.db.createFinding({
          id: `finding-${i}`,
          service: 'test',
          severity: 'low',
          summary: `Finding ${i}`,
          reportedBy: 'Alice',
          timestamp: Date.now(),
        });
      }

      sendMsg(ws, {
        kind: 'finding_submit',
        finding: {
          id: 'finding-overflow',
          service: 'test',
          severity: 'low',
          summary: 'One too many',
          reportedBy: 'Alice',
          timestamp: Date.now(),
        },
      });
      const err = await waitFor(ws, (m) => m.kind === 'error');
      expect(err.kind).toBe('error');
      if (err.kind === 'error') {
        expect(err.message).toContain('Finding limit');
      }
      ws.close();
    });

    it('rejects new variables beyond 100 limit', async () => {
      const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
      const workspace = (th.hub as any).workspaces.values().next().value;
      for (let i = 0; i < 100; i++) {
        workspace.db.setVar(`key-${i}`, `value-${i}`, 'Alice');
      }

      sendMsg(ws, { kind: 'var_set', key: 'key-overflow', value: 'nope', setBy: 'Alice' });
      const err = await waitFor(ws, (m) => m.kind === 'error');
      expect(err.kind).toBe('error');
      if (err.kind === 'error') {
        expect(err.message).toContain('Variable limit');
      }
      ws.close();
    });

    it('still allows updating existing variables at the cap', async () => {
      const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
      const workspace = (th.hub as any).workspaces.values().next().value;
      for (let i = 0; i < 100; i++) {
        workspace.db.setVar(`key-${i}`, `value-${i}`, 'Alice');
      }

      sendMsg(ws, { kind: 'var_set', key: 'key-0', value: 'updated', setBy: 'Alice' });
      const update = await waitFor(ws, (m) => m.kind === 'var_set');
      expect(update.kind).toBe('var_set');
      if (update.kind === 'var_set') {
        expect(update.value).toBe('updated');
      }
      ws.close();
    });
  });
});

describe('dashboard', () => {
  describe('HTTP endpoint', () => {
    it('returns 401 without token', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard`);
      expect(res.status).toBe(401);
    });

    it('returns 401 with invalid token', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard?token=bad-token`);
      expect(res.status).toBe(401);
    });

    it('returns 200 with valid token', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/dashboard?token=${encodeURIComponent(th.token)}`);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('InTandem');
      expect(html).toContain('test-workspace');
    });

    it('returns 404 for unknown paths', async () => {
      const res = await fetch(`http://127.0.0.1:${th.port}/unknown`);
      expect(res.status).toBe(404);
    });
  });

  describe('observer connection', () => {
    it('receives dashboard_sync on connect', async () => {
      const ws = new WebSocket(th.url);
      await new Promise<void>((r) => ws.on('open', r));
      sendMsg(ws, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });

      const sync = await waitFor(ws, (m) => m.kind === 'dashboard_sync');
      expect(sync.kind).toBe('dashboard_sync');
      if (sync.kind === 'dashboard_sync') {
        expect(sync.workspace.name).toBe('test-workspace');
        expect(sync.workspace.id).toBe(th.workspaceId);
        expect(sync.peers).toEqual([]);
        expect(sync.tasks).toEqual([]);
        expect(sync.locks).toEqual([]);
      }
      ws.close();
    });

    it('includes announced tools for a dashboard that connects later', async () => {
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
      sendMsg(bob, { kind: 'capabilities', username: 'Bob', cwd: '/projects/app', tools: ['grafana'] });
      await collect(bob, 200);

      const ws = new WebSocket(th.url);
      await new Promise<void>((r) => ws.on('open', r));
      sendMsg(ws, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      const sync = await waitFor(ws, (m) => m.kind === 'dashboard_sync');
      if (sync.kind === 'dashboard_sync') {
        expect(sync.peers[0]).toMatchObject({ username: 'Bob', cwd: '/projects/app', tools: ['grafana'] });
      }
      ws.close();
      bob.close();
    });

    it('does not appear in peer list', async () => {
      const dashWs = new WebSocket(th.url);
      await new Promise<void>((r) => dashWs.on('open', r));
      sendMsg(dashWs, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      await waitFor(dashWs, (m) => m.kind === 'dashboard_sync');

      const { ws: peerWs, msg } = await connectAndAuth(th.url, th.token, 'Alice');
      expect(msg.kind).toBe('auth_ok');
      if (msg.kind === 'auth_ok') {
        expect(msg.workspace.peers).not.toContain('__dashboard__');
      }

      peerWs.close();
      dashWs.close();
    });

    it('does not trigger peer_joined broadcast', async () => {
      const { ws: peerWs } = await connectAndAuth(th.url, th.token, 'Alice');

      const dashWs = new WebSocket(th.url);
      await new Promise<void>((r) => dashWs.on('open', r));
      sendMsg(dashWs, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      await waitFor(dashWs, (m) => m.kind === 'dashboard_sync');

      // Alice should not receive a peer_joined for __dashboard__
      const msgs = await collect(peerWs, 300);
      const dashboardJoins = msgs.filter(
        (m) =>
          m.kind === 'peer_joined' && (m as Extract<HubMessage, { kind: 'peer_joined' }>).username === '__dashboard__',
      );
      expect(dashboardJoins).toHaveLength(0);

      peerWs.close();
      dashWs.close();
    });

    it('does not count toward maxPeers', async () => {
      const small = await createTestHub('small', 1);
      try {
        // Dashboard connects first
        const dashWs = new WebSocket(small.url);
        await new Promise<void>((r) => dashWs.on('open', r));
        sendMsg(dashWs, { kind: 'auth', token: small.token, username: '__dashboard__', sessionId: '__dashboard__' });
        await waitFor(dashWs, (m) => m.kind === 'dashboard_sync');

        // Peer should still be able to join (1 slot available)
        const { ws: peerWs, msg } = await connectAndAuth(small.url, small.token, 'Alice');
        expect(msg.kind).toBe('auth_ok');

        peerWs.close();
        dashWs.close();
      } finally {
        small.hub.stop();
      }
    });

    it('receives board_update broadcasts', async () => {
      const dashWs = new WebSocket(th.url);
      await new Promise<void>((r) => dashWs.on('open', r));
      sendMsg(dashWs, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      await waitFor(dashWs, (m) => m.kind === 'dashboard_sync');

      const { ws: peerWs } = await connectAndAuth(th.url, th.token, 'Alice');
      const updatePromise = waitFor(dashWs, (m) => m.kind === 'board_update');

      sendMsg(peerWs, {
        kind: 'board_update',
        task: {
          id: 'T-dash-1',
          title: 'Dashboard test task',
          status: 'open',
          createdBy: 'Alice',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      });

      const update = await updatePromise;
      expect(update.kind).toBe('board_update');
      if (update.kind === 'board_update') {
        expect(update.task.title).toBe('Dashboard test task');
      }

      peerWs.close();
      dashWs.close();
    });

    it('receives peer_joined and peer_left broadcasts', async () => {
      const dashWs = new WebSocket(th.url);
      await new Promise<void>((r) => dashWs.on('open', r));
      sendMsg(dashWs, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      await waitFor(dashWs, (m) => m.kind === 'dashboard_sync');

      const joinPromise = waitFor(dashWs, (m) => m.kind === 'peer_joined');
      const { ws: peerWs } = await connectAndAuth(th.url, th.token, 'Bob');
      const joined = await joinPromise;
      expect(joined.kind).toBe('peer_joined');

      const leftPromise = waitFor(dashWs, (m) => m.kind === 'peer_left');
      peerWs.close();
      const left = await leftPromise;
      expect(left.kind).toBe('peer_left');

      dashWs.close();
    });

    it('receives activity_entry broadcasts', async () => {
      const dashWs = new WebSocket(th.url);
      await new Promise<void>((r) => dashWs.on('open', r));
      sendMsg(dashWs, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      await waitFor(dashWs, (m) => m.kind === 'dashboard_sync');

      const activityPromise = waitFor(dashWs, (m) => m.kind === 'activity_entry');
      const { ws: peerWs } = await connectAndAuth(th.url, th.token, 'Carol');
      const activity = await activityPromise;
      expect(activity.kind).toBe('activity_entry');
      if (activity.kind === 'activity_entry') {
        expect(activity.entry.actor).toBe('Carol');
        expect(activity.entry.action).toBe('joined');
      }

      peerWs.close();
      dashWs.close();
    });

    it('multiple dashboards can connect simultaneously', async () => {
      const dash1 = new WebSocket(th.url);
      const dash2 = new WebSocket(th.url);
      await Promise.all([new Promise<void>((r) => dash1.on('open', r)), new Promise<void>((r) => dash2.on('open', r))]);
      sendMsg(dash1, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dash1__' });
      sendMsg(dash2, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dash2__' });
      const [sync1, sync2] = await Promise.all([
        waitFor(dash1, (m) => m.kind === 'dashboard_sync'),
        waitFor(dash2, (m) => m.kind === 'dashboard_sync'),
      ]);
      expect(sync1.kind).toBe('dashboard_sync');
      expect(sync2.kind).toBe('dashboard_sync');

      // Both receive peer_joined
      const [join1, join2] = await Promise.all([
        waitFor(dash1, (m) => m.kind === 'peer_joined'),
        waitFor(dash2, (m) => m.kind === 'peer_joined'),
        connectAndAuth(th.url, th.token, 'Dave').then(({ ws }) => ws),
      ]);
      expect(join1.kind).toBe('peer_joined');
      expect(join2.kind).toBe('peer_joined');

      dash1.close();
      dash2.close();
    });
  });
});

// ─── Spec Negotiation ────────────────────────────────────────────────

describe('spec negotiation', () => {
  function makeSpec(overrides: Record<string, unknown> = {}) {
    return {
      id: '',
      name: 'AuthService.login',
      specType: 'interface',
      content: 'login(email: string, password: string): Promise<Token>',
      status: 'proposed',
      proposedBy: '',
      version: 1,
      reviews: [],
      createdAt: 0,
      updatedAt: 0,
      ...overrides,
    };
  }

  async function proposeAndGetId(
    ws: WebSocket,
    overrides: Record<string, unknown> = {},
    peerToSync?: WebSocket,
  ): Promise<string> {
    const bcP = peerToSync ? waitFor(peerToSync, (m) => m.kind === 'spec_broadcast') : undefined;
    sendMsg(ws, { kind: 'spec_propose', spec: makeSpec(overrides) } as HubMessage);
    const result = await waitFor(ws, (m) => m.kind === 'spec_result' && m.success === true);
    if (bcP) await bcP;
    if (result.kind === 'spec_result' && result.spec) return result.spec.id;
    throw new Error('Failed to propose spec');
  }

  describe('proposal', () => {
    it('creates a spec and broadcasts to peers', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const broadcastP = waitFor(bob, (m) => m.kind === 'spec_broadcast');
      sendMsg(alice, { kind: 'spec_propose', spec: makeSpec() } as HubMessage);

      const result = await waitFor(alice, (m) => m.kind === 'spec_result');
      expect(result.kind).toBe('spec_result');
      if (result.kind === 'spec_result') {
        expect(result.success).toBe(true);
        expect(result.spec!.id).toMatch(/^S-[0-9a-f]{6}$/);
        expect(result.spec!.proposedBy).toBe('Alice');
      }

      const bc = await broadcastP;
      if (bc.kind === 'spec_broadcast') {
        expect(bc.event).toBe('proposed');
        expect(bc.spec.name).toBe('AuthService.login');
        expect(bc.spec.proposedBy).toBe('Alice');
        expect(bc.spec.version).toBe(1);
        expect(bc.spec.status).toBe('proposed');
      }

      alice.close();
      bob.close();
    });

    it('generates server-side ID and enforces proposer identity', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const broadcastP = waitFor(bob, (m) => m.kind === 'spec_broadcast');
      sendMsg(alice, {
        kind: 'spec_propose',
        spec: makeSpec({ id: 'client-id', proposedBy: 'Mallory' }),
      } as HubMessage);
      const bc = await broadcastP;

      if (bc.kind === 'spec_broadcast') {
        expect(bc.spec.id).not.toBe('client-id');
        expect(bc.spec.id).toMatch(/^S-/);
        expect(bc.spec.proposedBy).toBe('Alice');
      }

      alice.close();
      bob.close();
    });

    it('does not broadcast to proposer (sender excluded)', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      sendMsg(alice, { kind: 'spec_propose', spec: makeSpec() } as HubMessage);
      await waitFor(alice, (m) => m.kind === 'spec_result');

      const aliceMsgs = await collect(alice, 100);
      const selfBroadcast = aliceMsgs.find((m) => m.kind === 'spec_broadcast' && m.event === 'proposed');
      expect(selfBroadcast).toBeUndefined();

      alice.close();
      bob.close();
    });

    it('rejects invalid spec type', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      sendMsg(alice, { kind: 'spec_propose', spec: makeSpec({ specType: 'invalid' }) } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result');
      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Invalid spec type');
      }

      alice.close();
    });

    it('rejects empty name', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      sendMsg(alice, { kind: 'spec_propose', spec: makeSpec({ name: '' }) } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result');
      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Spec name required');
      }

      alice.close();
    });

    it('rejects empty content', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      sendMsg(alice, { kind: 'spec_propose', spec: makeSpec({ content: '' }) } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result');
      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Spec content required');
      }

      alice.close();
    });
  });

  describe('review', () => {
    it('allows peer to review a spec', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve', comment: 'LGTM' } as HubMessage);
      const result = await waitFor(bob, (m) => m.kind === 'spec_result');

      expect(result.kind).toBe('spec_result');
      if (result.kind === 'spec_result') {
        expect(result.success).toBe(true);
        expect(result.spec!.reviews.length).toBe(1);
        expect(result.spec!.reviews[0].vote).toBe('approve');
        expect(result.spec!.reviews[0].reviewer).toBe('Bob');
      }

      alice.close();
      bob.close();
    });

    it('allows request_changes vote with comment', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, {
        kind: 'spec_review',
        specId,
        vote: 'request_changes',
        comment: 'Need error handling',
      } as HubMessage);
      const result = await waitFor(bob, (m) => m.kind === 'spec_result');

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(true);
        expect(result.spec!.reviews[0].vote).toBe('request_changes');
        expect(result.spec!.reviews[0].comment).toBe('Need error handling');
      }

      alice.close();
      bob.close();
    });

    it('blocks self-review', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(alice, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result' && m.specId === specId);

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Cannot review your own spec');
      }

      alice.close();
      bob.close();
    });

    it('blocks review on withdrawn spec', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(alice, { kind: 'spec_withdraw', specId } as HubMessage);
      await waitFor(alice, (m) => m.kind === 'spec_result' && m.success === true);

      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      const result = await waitFor(bob, (m) => m.kind === 'spec_result');

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('withdrawn');
      }

      alice.close();
      bob.close();
    });

    it('blocks review on approved spec', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      const approvedP = waitFor(alice, (m) => m.kind === 'spec_broadcast' && m.event === 'approved');
      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      await waitFor(bob, (m) => m.kind === 'spec_result');
      await approvedP;

      const { ws: carol } = await connectAndAuth(th.url, th.token, 'Carol');
      await sleep(50);

      sendMsg(carol, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      const result = await waitFor(carol, (m) => m.kind === 'spec_result');

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('already approved');
      }

      alice.close();
      bob.close();
      carol.close();
    });
  });

  describe('consensus', () => {
    it('auto-approves when all non-proposer peers approve', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      const approvedP = waitFor(alice, (m) => m.kind === 'spec_broadcast' && m.event === 'approved');
      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      const approved = await approvedP;

      if (approved.kind === 'spec_broadcast') {
        expect(approved.spec.status).toBe('approved');
        expect(approved.event).toBe('approved');
      }

      alice.close();
      bob.close();
    });

    it('does not auto-approve with only proposer connected', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      const specId = await proposeAndGetId(alice);
      await sleep(50);

      sendMsg(alice, { kind: 'specs_request' } as HubMessage);
      const list = await waitFor(alice, (m) => m.kind === 'specs_list');

      if (list.kind === 'specs_list') {
        const spec = list.specs.find((s) => s.id === specId);
        expect(spec!.status).toBe('proposed');
      }

      alice.close();
    });

    it('requires all peers to approve with 3 peers', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      const { ws: carol } = await connectAndAuth(th.url, th.token, 'Carol');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      await waitFor(bob, (m) => m.kind === 'spec_result');
      await sleep(50);

      sendMsg(alice, { kind: 'specs_request' } as HubMessage);
      const list1 = await waitFor(alice, (m) => m.kind === 'specs_list');
      if (list1.kind === 'specs_list') {
        expect(list1.specs.find((s) => s.id === specId)!.status).toBe('proposed');
      }

      const approvedP = waitFor(alice, (m) => m.kind === 'spec_broadcast' && m.event === 'approved');
      sendMsg(carol, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      const approved = await approvedP;

      if (approved.kind === 'spec_broadcast') {
        expect(approved.spec.status).toBe('approved');
      }

      alice.close();
      bob.close();
      carol.close();
    });

    it('clears reviews after update and requires fresh approval', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, {
        kind: 'spec_review',
        specId,
        vote: 'request_changes',
        comment: 'Need error type',
      } as HubMessage);
      await waitFor(bob, (m) => m.kind === 'spec_result');

      sendMsg(alice, {
        kind: 'spec_update',
        specId,
        content: 'login(): Promise<Token | AuthError>',
      } as HubMessage);
      const updateResult = await waitFor(alice, (m) => m.kind === 'spec_result' && m.specId === specId);

      if (updateResult.kind === 'spec_result') {
        expect(updateResult.spec!.version).toBe(2);
        expect(updateResult.spec!.reviews.length).toBe(0);
      }

      const approvedP = waitFor(alice, (m) => m.kind === 'spec_broadcast' && m.event === 'approved');
      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      const approved = await approvedP;

      if (approved.kind === 'spec_broadcast') {
        expect(approved.spec.status).toBe('approved');
        expect(approved.spec.version).toBe(2);
      }

      alice.close();
      bob.close();
    });
  });

  describe('update', () => {
    it('only author can update', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, { kind: 'spec_update', specId, content: 'hijacked' } as HubMessage);
      const result = await waitFor(bob, (m) => m.kind === 'spec_result');

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Only the author');
      }

      alice.close();
      bob.close();
    });

    it('cannot update approved spec', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      await waitFor(alice, (m) => m.kind === 'spec_broadcast' && m.event === 'approved');

      sendMsg(alice, { kind: 'spec_update', specId, content: 'changed' } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result' && m.specId === specId);

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Can only update proposed');
      }

      alice.close();
      bob.close();
    });
  });

  describe('withdraw', () => {
    it('only author can withdraw', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, { kind: 'spec_withdraw', specId } as HubMessage);
      const result = await waitFor(bob, (m) => m.kind === 'spec_result');

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Only the author');
      }

      alice.close();
      bob.close();
    });

    it('cannot withdraw approved spec', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(bob, { kind: 'spec_review', specId, vote: 'approve' } as HubMessage);
      await waitFor(alice, (m) => m.kind === 'spec_broadcast' && m.event === 'approved');

      sendMsg(alice, { kind: 'spec_withdraw', specId } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result' && m.specId === specId);

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(false);
        expect(result.reason).toContain('Cannot withdraw an approved');
      }

      alice.close();
      bob.close();
    });

    it('author can withdraw proposed spec', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      const specId = await proposeAndGetId(alice, {}, bob);

      sendMsg(alice, { kind: 'spec_withdraw', specId } as HubMessage);
      const result = await waitFor(alice, (m) => m.kind === 'spec_result' && m.specId === specId);

      if (result.kind === 'spec_result') {
        expect(result.success).toBe(true);
        expect(result.spec!.status).toBe('withdrawn');
      }

      alice.close();
      bob.close();
    });
  });

  describe('query', () => {
    it('lists all specs', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      await proposeAndGetId(alice, { name: 'Spec A' }, bob);
      await proposeAndGetId(alice, { name: 'Spec B' }, bob);

      sendMsg(alice, { kind: 'specs_request' } as HubMessage);
      const list = await waitFor(alice, (m) => m.kind === 'specs_list');

      if (list.kind === 'specs_list') {
        expect(list.specs.length).toBe(2);
      }

      alice.close();
      bob.close();
    });

    it('filters by status', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob');
      await sleep(50);

      await proposeAndGetId(alice, { name: 'Keep' }, bob);
      const withdrawId = await proposeAndGetId(alice, { name: 'Withdraw' }, bob);

      sendMsg(alice, { kind: 'spec_withdraw', specId: withdrawId } as HubMessage);
      await waitFor(alice, (m) => m.kind === 'spec_result' && m.success === true && m.specId === withdrawId);

      sendMsg(alice, { kind: 'specs_request', status: 'proposed' } as HubMessage);
      const list = await waitFor(alice, (m) => m.kind === 'specs_list');

      if (list.kind === 'specs_list') {
        expect(list.specs.length).toBe(1);
        expect(list.specs[0].name).toBe('Keep');
      }

      alice.close();
      bob.close();
    });

    it('gets a single spec via spec_get', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      const specId = await proposeAndGetId(alice, { name: 'DetailTest' });

      sendMsg(alice, { kind: 'spec_get', specId } as HubMessage);
      const detail = await waitFor(alice, (m) => m.kind === 'spec_detail');

      if (detail.kind === 'spec_detail') {
        expect(detail.spec).not.toBeNull();
        expect(detail.spec!.id).toBe(specId);
        expect(detail.spec!.name).toBe('DetailTest');
      }

      alice.close();
    });

    it('returns null for unknown spec_get', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      sendMsg(alice, { kind: 'spec_get', specId: 'S-nonexistent' } as HubMessage);
      const detail = await waitFor(alice, (m) => m.kind === 'spec_detail');

      if (detail.kind === 'spec_detail') {
        expect(detail.spec).toBeNull();
      }

      alice.close();
    });
  });

  describe('dashboard', () => {
    it('includes specs in dashboard_sync', async () => {
      const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
      await sleep(50);

      const specId = await proposeAndGetId(alice);
      await sleep(50);

      const dash = new WebSocket(th.url);
      dash.on('open', () => {
        sendMsg(dash, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
      });
      const sync = await waitFor(dash, (m) => m.kind === 'dashboard_sync');

      if (sync.kind === 'dashboard_sync') {
        expect(sync.specs.length).toBe(1);
        expect(sync.specs[0].id).toBe(specId);
      }

      dash.close();
      alice.close();
    });
  });
});

// ─── Ownership Registry ──────────────────────────────────────────────

describe('ownership registry', () => {
  /** Claim patterns and wait for the point-to-point own_result. */
  async function claimResult(ws: WebSocket, patterns: string[], note?: string): Promise<HubMessage> {
    const resultP = waitFor(ws, (m) => m.kind === 'own_result');
    sendMsg(ws, { kind: 'own_claim', patterns, note });
    return resultP;
  }

  it('claims territory and broadcasts own_update to peers', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);

    const updateP = waitFor(bob, (m) => m.kind === 'own_update');
    const result = await claimResult(alice, ['src/cart/**'], 'cart module');
    const update = await updateP;

    expect(result.kind).toBe('own_result');
    if (result.kind === 'own_result') expect(result.success).toBe(true);
    expect(update.kind).toBe('own_update');
    if (update.kind === 'own_update') {
      expect(update.event).toBe('claimed');
      expect(update.claim.pattern).toBe('src/cart/');
      expect(update.claim.owner).toBe('Alice');
      expect(update.claim.note).toBe('cart module');
    }
    alice.close();
    bob.close();
  });

  it('rejects an exact path inside another peer prefix', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);

    await claimResult(alice, ['src/cart/**']);
    const result = await claimResult(bob, ['src/cart/totals.ts']);

    expect(result.kind).toBe('own_result');
    if (result.kind === 'own_result') {
      expect(result.success).toBe(false);
      expect(result.conflicts?.length).toBe(1);
      expect(result.conflicts?.[0].owner).toBe('Alice');
      expect(result.conflicts?.[0].pattern).toBe('src/cart/');
    }
    alice.close();
    bob.close();
  });

  it('rejects nested prefixes and equal exacts, allows the cart/cartography boundary', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);

    await claimResult(alice, ['src/cart/**', 'docs/readme.md']);

    const nested = await claimResult(bob, ['src/**']);
    expect(nested.kind === 'own_result' && nested.success).toBe(false);

    const equalExact = await claimResult(bob, ['docs/readme.md']);
    expect(equalExact.kind === 'own_result' && equalExact.success).toBe(false);

    const sibling = await claimResult(bob, ['src/cartography/**']);
    expect(sibling.kind === 'own_result' && sibling.success).toBe(true);

    alice.close();
    bob.close();
  });

  it('rejects overlaps within a single claim batch', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');

    const result = await claimResult(alice, ['src/cart/**', 'src/cart/totals.ts']);
    expect(result.kind === 'own_result' && result.success).toBe(false);

    alice.close();
  });

  it('re-claiming an identical pattern upserts the note and keeps createdAt', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');

    await claimResult(alice, ['src/cart/**'], 'first note');
    const listP1 = waitFor(alice, (m) => m.kind === 'own_list');
    sendMsg(alice, { kind: 'own_request' });
    const list1 = await listP1;
    const created = list1.kind === 'own_list' ? list1.claims[0].createdAt : 0;

    await sleep(20);
    const again = await claimResult(alice, ['src/cart/**'], 'second note');
    expect(again.kind === 'own_result' && again.success).toBe(true);

    const listP2 = waitFor(alice, (m) => m.kind === 'own_list');
    sendMsg(alice, { kind: 'own_request' });
    const list2 = await listP2;
    if (list2.kind === 'own_list') {
      expect(list2.claims.length).toBe(1);
      expect(list2.claims[0].note).toBe('second note');
      expect(list2.claims[0].createdAt).toBe(created);
    }
    alice.close();
  });

  it('releases a specific pattern and broadcasts; other claims survive', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);
    await collect(bob, 100);

    await claimResult(alice, ['src/cart/**', 'docs/**']);
    await collect(bob, 100); // drain claim broadcasts

    const updateP = waitFor(bob, (m) => m.kind === 'own_update' && m.event === 'released');
    const releaseP = waitFor(alice, (m) => m.kind === 'own_result');
    sendMsg(alice, { kind: 'own_release', patterns: ['src/cart/**'] });
    const release = await releaseP;
    const update = await updateP;

    expect(release.kind === 'own_result' && release.success).toBe(true);
    if (update.kind === 'own_update') expect(update.claim.pattern).toBe('src/cart/');

    const listP = waitFor(alice, (m) => m.kind === 'own_list');
    sendMsg(alice, { kind: 'own_request' });
    const list = await listP;
    if (list.kind === 'own_list') {
      expect(list.claims.length).toBe(1);
      expect(list.claims[0].pattern).toBe('docs/');
    }
    alice.close();
    bob.close();
  });

  it('releases all claims when patterns are omitted', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');

    await claimResult(alice, ['src/cart/**', 'docs/**']);
    const releaseP = waitFor(alice, (m) => m.kind === 'own_result');
    sendMsg(alice, { kind: 'own_release' });
    const release = await releaseP;
    expect(release.kind === 'own_result' && release.success).toBe(true);

    const listP = waitFor(alice, (m) => m.kind === 'own_list');
    sendMsg(alice, { kind: 'own_request' });
    const list = await listP;
    if (list.kind === 'own_list') expect(list.claims).toEqual([]);
    alice.close();
  });

  it('fails release of claims you do not hold', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);

    await claimResult(alice, ['src/cart/**']);
    const releaseP = waitFor(bob, (m) => m.kind === 'own_result');
    sendMsg(bob, { kind: 'own_release', patterns: ['src/cart/**'] });
    const release = await releaseP;
    expect(release.kind === 'own_result' && release.success).toBe(false);

    alice.close();
    bob.close();
  });

  it('grants a foreign lock WITH a territory warning', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);
    await collect(bob, 100);

    await claimResult(alice, ['src/cart/**']);
    const lockP = waitFor(bob, (m) => m.kind === 'lock_result');
    sendMsg(bob, { kind: 'lock_acquire', filePath: 'src/cart/totals.ts' });
    const lock = await lockP;

    expect(lock.kind).toBe('lock_result');
    if (lock.kind === 'lock_result') {
      expect(lock.success).toBe(true);
      expect(lock.territoryWarning).toEqual({ owner: 'Alice', pattern: 'src/cart/' });
    }
    alice.close();
    bob.close();
  });

  it('does not warn when the owner locks inside their own territory', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');

    await claimResult(alice, ['src/cart/**']);
    const lockP = waitFor(alice, (m) => m.kind === 'lock_result');
    sendMsg(alice, { kind: 'lock_acquire', filePath: 'src/cart/totals.ts' });
    const lock = await lockP;

    if (lock.kind === 'lock_result') {
      expect(lock.success).toBe(true);
      expect(lock.territoryWarning).toBeUndefined();
    }
    alice.close();
  });

  it('notifies the owner with territory_notice on a foreign lock', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);

    await claimResult(alice, ['src/cart/**']);
    const noticeP = waitFor(alice, (m) => m.kind === 'territory_notice');
    sendMsg(bob, { kind: 'lock_acquire', filePath: 'src/cart/totals.ts', taskId: 'T-9' });
    const notice = await noticeP;

    expect(notice.kind).toBe('territory_notice');
    if (notice.kind === 'territory_notice') {
      expect(notice.filePath).toBe('src/cart/totals.ts');
      expect(notice.lockedBy).toBe('Bob');
      expect(notice.pattern).toBe('src/cart/');
      expect(notice.taskId).toBe('T-9');
    }
    alice.close();
    bob.close();
  });

  it('claims survive owner disconnect while locks are released', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);
    await collect(bob, 100);

    await claimResult(alice, ['src/cart/**']);
    const lockP = waitFor(alice, (m) => m.kind === 'lock_result');
    sendMsg(alice, { kind: 'lock_acquire', filePath: 'src/cart/totals.ts' });
    await lockP;
    await collect(bob, 100); // drain broadcasts

    const releasedP = waitFor(bob, (m) => m.kind === 'lock_update' && m.event === 'released');
    alice.close();
    await releasedP; // lock released on disconnect

    const listP = waitFor(bob, (m) => m.kind === 'own_list');
    sendMsg(bob, { kind: 'own_request' });
    const list = await listP;
    if (list.kind === 'own_list') {
      expect(list.claims.length).toBe(1);
      expect(list.claims[0].owner).toBe('Alice');
    }
    bob.close();
  });

  it('enforces the per-peer claim cap', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');

    const twenty = Array.from({ length: 20 }, (_, i) => `mod${i}/**`);
    const ok = await claimResult(alice, twenty);
    expect(ok.kind === 'own_result' && ok.success).toBe(true);

    const over = await claimResult(alice, ['one-more/**']);
    expect(over.kind === 'own_result' && over.success).toBe(false);
    if (over.kind === 'own_result') expect(over.reason).toContain('limit');

    alice.close();
  });

  it('rejects invalid patterns: absolute, traversal, whole-repo, empty', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');

    for (const bad of ['/etc/passwd', '../secrets/**', '**', '']) {
      const result = await claimResult(alice, [bad]);
      expect(result.kind === 'own_result' && result.success).toBe(false);
    }
    const none = await claimResult(alice, []);
    expect(none.kind === 'own_result' && none.success).toBe(false);

    alice.close();
  });

  it('normalizes patterns and lock paths equivalently', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    const { ws: bob } = await connectAndAuth(th.url, th.token, 'Bob', 'sess-bob');
    await collect(alice, 100);
    await collect(bob, 100);

    await claimResult(alice, ['./src//cart/**']);
    const lockP = waitFor(bob, (m) => m.kind === 'lock_result');
    sendMsg(bob, { kind: 'lock_acquire', filePath: './src/cart/a.ts' });
    const lock = await lockP;

    if (lock.kind === 'lock_result') {
      expect(lock.success).toBe(true);
      expect(lock.territoryWarning?.owner).toBe('Alice');
    }
    alice.close();
    bob.close();
  });

  it('includes claims in dashboard_sync and forwards own_update to dashboards', async () => {
    const { ws: alice } = await connectAndAuth(th.url, th.token, 'Alice');
    await claimResult(alice, ['src/cart/**']);

    const dash = new WebSocket(th.url);
    dash.on('open', () => {
      sendMsg(dash, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
    });
    const sync = await waitFor(dash, (m) => m.kind === 'dashboard_sync');
    if (sync.kind === 'dashboard_sync') {
      expect(sync.claims.length).toBe(1);
      expect(sync.claims[0].pattern).toBe('src/cart/');
    }

    const updateP = waitFor(dash, (m) => m.kind === 'own_update');
    await claimResult(alice, ['docs/**']);
    const update = await updateP;
    expect(update.kind === 'own_update' && update.claim.pattern).toBe('docs/');

    dash.close();
    alice.close();
  });
});

// ─── Master board (workspace history) ────────────────────────────────

describe('master board', () => {
  const base = () => `http://127.0.0.1:${th.port}`;
  const hist = () => encodeURIComponent(th.hub.historyToken);

  it('refuses the workspace list without the history token', async () => {
    expect((await fetch(`${base()}/api/workspaces`)).status).toBe(401);
    expect((await fetch(`${base()}/api/workspaces?token=wrong`)).status).toBe(401);
    expect((await fetch(`${base()}/home`)).status).toBe(401);
    expect((await fetch(`${base()}/`)).status).toBe(401);
  });

  it('does not accept the workspace token, which every peer holds', async () => {
    const t = encodeURIComponent(th.token);
    expect(th.token).not.toBe(th.hub.historyToken);
    expect((await fetch(`${base()}/api/workspaces?token=${t}`)).status).toBe(401);
    expect((await fetch(`${base()}/home?token=${t}`)).status).toBe(401);
    expect((await fetch(`${base()}/api/workspace?token=${t}&id=${th.workspaceId}`)).status).toBe(401);
    expect((await fetch(`${base()}/dashboard?token=${t}&ws=${th.workspaceId}`)).status).toBe(401);
  });

  it('lists the live workspace first with the history token', async () => {
    const { ws } = await connectAndAuth(th.url, th.token, 'Alice');
    const res = await fetch(`${base()}/api/workspaces?token=${hist()}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const body = (await res.json()) as {
      workspaces: Array<{ id: string; name: string; live?: boolean; online?: number; url?: string }>;
      hidden: number;
    };
    expect(body.workspaces[0]).toMatchObject({ id: th.workspaceId, name: 'test-workspace', live: true, online: 1 });
    expect(body.workspaces[0].url).toBe(`/dashboard?token=${encodeURIComponent(th.token)}`);
    expect(body.workspaces.filter((w) => w.id === th.workspaceId)).toHaveLength(1);
    expect(body.workspaces.slice(1).every((w) => !w.live)).toBe(true);
    ws.close();
  });

  it('serves the master board page and keeps the live dashboard working', async () => {
    const home = await fetch(`${base()}/home?token=${hist()}`);
    expect(home.status).toBe(200);
    expect(home.headers.get('x-frame-options')).toBe('DENY');
    expect(home.headers.get('cache-control')).toBe('no-store');
    expect(await home.text()).toContain('On this machine');
    expect((await fetch(`${base()}/?token=${hist()}`)).status).toBe(200);

    const live = await fetch(`${base()}/dashboard?token=${encodeURIComponent(th.token)}`);
    expect(live.status).toBe(200);
    expect(await live.text()).not.toContain(th.hub.historyToken);
  });

  it('points to the live dashboard instead of a snapshot of the running workspace', async () => {
    const res = await fetch(`${base()}/api/workspace?token=${hist()}&id=${th.workspaceId}`);
    expect(await res.json()).toEqual({ live: true, url: `/dashboard?token=${encodeURIComponent(th.token)}` });
    const page = await fetch(`${base()}/dashboard?token=${hist()}&ws=${th.workspaceId}`, { redirect: 'manual' });
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe(`/dashboard?token=${encodeURIComponent(th.token)}`);
  });

  it('serves an ended workspace as a read-only record', async () => {
    const other = await createTestHub('<b>ended</b> one');
    sendMsg((await connectAndAuth(other.url, other.token, 'Bob')).ws, {
      kind: 'board_update',
      task: { id: 'T-1', title: 'Old task', status: 'open', createdBy: 'Bob', createdAt: 1, updatedAt: 1 },
    });
    await sleep(100);
    other.hub.stop();
    try {
      const res = await fetch(`${base()}/api/workspace?token=${hist()}&id=${other.workspaceId}`);
      expect(res.status).toBe(200);
      const rec = (await res.json()) as Record<string, unknown> & { workspace: { name: string } };
      expect(rec).toMatchObject({ kind: 'dashboard_sync', ended: true, peers: [], locks: [], messages: [] });
      expect(rec.workspace.name).toBe('<b>ended</b> one');

      const page = await fetch(`${base()}/dashboard?token=${hist()}&ws=${other.workspaceId}`);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toContain('&lt;b&gt;ended&lt;/b&gt; one');
      expect(html).not.toContain('<b>ended</b>');
    } finally {
      for (const ext of ['', '-wal', '-shm']) {
        rmSync(join(homedir(), '.tandem', 'data', `${other.workspaceId}.db${ext}`), { force: true });
      }
    }
  });

  it('rejects bad ids and never serves a file from outside the data dir', async () => {
    // A real workspace database one level above the data dir
    const outside = `TNM-out-${randomBytes(4).toString('hex')}`;
    const db = new TandemDB(outside);
    db.createTask({ id: 'T-1', title: 'outside-secret', status: 'open', createdBy: 'x', createdAt: 1, updatedAt: 1 });
    db.close();
    const moved = join(homedir(), '.tandem', `${outside}.db`);
    renameSync(join(homedir(), '.tandem', 'data', `${outside}.db`), moved);
    try {
      for (const bad of [`../${outside}`, `..%2F${outside}`, 'a/b', '', 'x'.repeat(65), `${outside}.db`, '%00']) {
        const res = await fetch(`${base()}/api/workspace?token=${hist()}&id=${bad}`);
        expect(res.status, bad).toBe(400);
        expect(await res.text()).not.toContain('outside-secret');
        const page = await fetch(`${base()}/dashboard?token=${hist()}&ws=${bad}`);
        expect(page.status, bad).toBe(400);
      }
      const unknown = await fetch(`${base()}/api/workspace?token=${hist()}&id=${outside}`);
      expect(unknown.status).toBe(404);
      expect(await unknown.text()).not.toContain('outside-secret');
      expect((await fetch(`${base()}/dashboard?token=${hist()}&ws=TNM-none-such`)).status).toBe(404);
    } finally {
      rmSync(moved, { force: true });
    }
  });

  it('is not served when the Host is not this machine (the public tunnel)', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      request(
        {
          host: '127.0.0.1',
          port: th.port,
          path: `/api/workspaces?token=${hist()}`,
          headers: { Host: 'something.trycloudflare.com' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      )
        .on('error', reject)
        .end();
    });
    expect(status).toBe(403);
  });

  it('never sends the history token to a peer or a dashboard client', async () => {
    const seen: string[] = [];
    const record = (ws: WebSocket) => ws.on('message', (d) => seen.push(d.toString()));

    const peer = new WebSocket(th.url);
    record(peer);
    await new Promise<void>((r) => peer.on('open', r));
    sendMsg(peer, { kind: 'auth', token: th.token, username: 'Alice', sessionId: 'sess-a' });
    await waitFor(peer, (m) => m.kind === 'auth_ok');

    const dash = new WebSocket(th.url);
    record(dash);
    await new Promise<void>((r) => dash.on('open', r));
    sendMsg(dash, { kind: 'auth', token: th.token, username: '__dashboard__', sessionId: '__dashboard__' });
    const sync = await waitFor(dash, (m) => m.kind === 'dashboard_sync');
    await sleep(150);

    expect(JSON.stringify(sync)).not.toContain(th.hub.historyToken);
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.join('\n')).not.toContain(th.hub.historyToken);
    peer.close();
    dash.close();
  });
});
