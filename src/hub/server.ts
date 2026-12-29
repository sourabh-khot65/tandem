import { WebSocketServer, WebSocket } from 'ws';
import { createServer, type Server as HttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { TandemDB } from './db.js';
import { getDashboardHtml } from './dashboard.js';
import { handleHistoryRequest, SECURITY_HEADERS, type WorkspaceSummary } from './history.js';
import { generateWorkspaceId, generateToken, createJoinCode } from '../shared/crypto.js';
import { normalizePath, canonicalizePattern, findConflicts, findOwner } from '../shared/paths.js';
import type {
  HubMessage,
  PeerInfo,
  PeerMessage,
  TaskItem,
  MessageType,
  FileLock,
  OwnershipClaim,
  Spec,
  SpecStatus,
  SpecVote,
  SpecType,
} from '../shared/types.js';

const VALID_MESSAGE_TYPES: MessageType[] = [
  'finding',
  'task',
  'question',
  'status',
  'handoff',
  'review',
  'chat',
  'context',
];
const VALID_TASK_STATUSES: TaskItem['status'][] = ['open', 'blocked', 'claimed', 'in_progress', 'done'];

interface ConnectedPeer {
  ws: WebSocket;
  username: string;
  sessionId: string;
  connectedAt: number;
  lastMessageAt: number;
  messageCount: number; // rolling window for rate limiting
  alive: boolean; // ping/pong liveness tracking
  cwd?: string; // last announced capabilities, kept so a dashboard opened later can show them
  tools?: string[];
}

interface Workspace {
  id: string;
  name: string;
  token: string;
  maxPeers: number;
  inviteCode?: string; // short human-readable code
  peers: Map<string, ConnectedPeer>;
  dashboards: Set<WebSocket>;
  knownSessions: Set<string>;
  db: TandemDB;
}

export interface HubOptions {
  port: number;
  host?: string;
}

// One-time auth tickets for invite code resolution (C1 fix)
interface AuthTicket {
  token: string;
  workspaceId: string;
  createdAt: number;
}

const TICKET_TTL_MS = 30_000;
const MAX_INVITE_ATTEMPTS_PER_MIN = 5;
const MAX_WS_PAYLOAD = 64 * 1024;
const DEFAULT_LOCK_TTL_MS = 5 * 60 * 1000;
const LOCK_CLEANUP_INTERVAL_MS = 60 * 1000;
const MAX_FILE_PATH_LENGTH = 500;
const VALID_SPEC_TYPES: SpecType[] = ['interface', 'schema', 'boundary', 'contract'];
const VALID_SPEC_VOTES: SpecVote[] = ['approve', 'request_changes'];
const MAX_SPEC_NAME_LENGTH = 200;
const MAX_SPEC_CONTENT_LENGTH = 10_000;
const MAX_SPEC_COMMENT_LENGTH = 2000;
const MAX_SPECS_PER_WORKSPACE = 100;
const MAX_CLAIMS_PER_PEER = 20;

export class TandemHub {
  private httpServer: HttpServer | null = null;
  private wss: WebSocketServer | null = null;
  private workspaces = new Map<string, Workspace>();
  private inviteCodes = new Map<string, Workspace>();
  private authTickets = new Map<string, AuthTicket>(); // ticket → auth info
  private inviteAttempts = new Map<string, { count: number; resetAt: number }>(); // IP → attempts
  private rateLimitWindow = 60_000; // 1 minute
  private maxMessagesPerWindow = 30;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private rateLimitInterval: ReturnType<typeof setInterval> | null = null;
  private lockCleanupInterval: ReturnType<typeof setInterval> | null = null;
  /**
   * Unlocks the master board and past workspaces. Every peer holds the workspace token, so that one must not:
   * this one is new on each start, goes only into hub.json, and is never sent over a WebSocket.
   */
  readonly historyToken = randomBytes(32).toString('base64url');

  createWorkspace(name: string, maxPeers = 5): { workspaceId: string; token: string } {
    const workspaceId = generateWorkspaceId();
    const token = generateToken();

    const workspace: Workspace = {
      id: workspaceId,
      name,
      token,
      maxPeers: Math.min(maxPeers, 5),
      peers: new Map(),
      dashboards: new Set(),
      knownSessions: new Set(),
      db: new TandemDB(workspaceId),
    };

    workspace.db.rememberWorkspace(name);
    this.workspaces.set(workspaceId, workspace);
    return { workspaceId, token };
  }

  registerInviteCode(workspaceId: string, inviteCode: string): void {
    const workspace = this.workspaces.get(workspaceId);
    if (workspace) {
      workspace.inviteCode = inviteCode;
      this.inviteCodes.set(inviteCode, workspace);
    }
  }

  get totalPeerCount(): number {
    let count = 0;
    for (const workspace of this.workspaces.values()) {
      count += workspace.peers.size;
    }
    return count;
  }

  /** Adopt an existing workspace (reuses the SQLite DB). Used for hub ownership transfer. */
  adoptWorkspace(workspaceId: string, name: string, token: string, maxPeers = 5): void {
    const workspace: Workspace = {
      id: workspaceId,
      name,
      token,
      maxPeers: Math.min(maxPeers, 5),
      peers: new Map(),
      dashboards: new Set(),
      knownSessions: new Set(),
      db: new TandemDB(workspaceId), // reuses existing DB file
    };
    workspace.db.rememberWorkspace(name);
    this.workspaces.set(workspaceId, workspace);
  }

  start(options: HubOptions): Promise<{ port: number; joinCodes: Map<string, string> }> {
    return new Promise((resolve) => {
      this.httpServer = createServer((req, res) => this.handleHttpRequest(req, res));
      this.wss = new WebSocketServer({
        server: this.httpServer,
        maxPayload: MAX_WS_PAYLOAD,
      });

      this.httpServer.listen(options.port, options.host ?? '127.0.0.1');

      this.httpServer.on('listening', () => {
        const addr = this.httpServer!.address();
        const actualPort = typeof addr === 'object' && addr !== null ? addr.port : options.port;
        const hubUrl = `ws://${options.host ?? '127.0.0.1'}:${actualPort}`;

        // Generate join codes now that we know the URL
        const joinCodes = new Map<string, string>();
        for (const [id, ws] of this.workspaces) {
          const code = createJoinCode(hubUrl, id, ws.token);
          joinCodes.set(id, code);
        }

        resolve({ port: actualPort, joinCodes });
      });

      this.wss.on('connection', (ws) => this.handleConnection(ws));

      // Rate limit reset timer
      this.rateLimitInterval = setInterval(() => this.resetRateLimits(), this.rateLimitWindow);

      // Ping all peers every 30s to detect dead connections
      this.pingInterval = setInterval(() => this.pingAllPeers(), 30_000);
      this.lockCleanupInterval = setInterval(() => this.cleanupExpiredLocks(), LOCK_CLEANUP_INTERVAL_MS);
    });
  }

  private handleHttpRequest(req: IncomingMessage, res: ServerResponse): void {
    if (handleHistoryRequest(req, res, { token: this.historyToken, live: () => this.liveSummary() })) return;
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'GET' && url.pathname === '/dashboard') {
      const token = url.searchParams.get('token');
      if (!token) {
        res.writeHead(401, { 'Content-Type': 'text/plain' });
        res.end('Missing token');
        return;
      }

      let targetWorkspace: Workspace | null = null;
      for (const w of this.workspaces.values()) {
        if (w.token === token) {
          targetWorkspace = w;
          break;
        }
      }

      if (!targetWorkspace) {
        res.writeHead(401, { 'Content-Type': 'text/plain' });
        res.end('Invalid token');
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS });
      res.end(getDashboardHtml(targetWorkspace.name));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }

  /** The running workspace as the master board lists it (one hub runs one workspace). */
  private liveSummary(): WorkspaceSummary | null {
    const w: Workspace | undefined = this.workspaces.values().next().value;
    if (!w) return null;
    try {
      return {
        id: w.id,
        name: w.name,
        live: true,
        url: `/dashboard?token=${encodeURIComponent(w.token)}`,
        online: w.peers.size,
        lastActiveAt: Date.now(),
        createdAt: Number(w.db.getMeta('created_at')) || undefined,
        counts: {
          tasks: w.db.taskCount(),
          tasksDone: w.db.doneTaskCount(),
          findings: w.db.findingCount(),
          urgent: w.db.urgentFindingCount(),
          specs: w.db.specCount(),
          members: w.db.memberCount(),
        },
        people: Array.from(w.peers.keys()),
      };
    } catch {
      return null; // DB may be closed during shutdown
    }
  }

  private handleConnection(ws: WebSocket): void {
    let authenticated = false;
    let workspace: Workspace | null = null;
    let peerUsername: string | null = null;

    // Auth timeout: must authenticate within 10 seconds
    const authTimeout = setTimeout(() => {
      if (!authenticated) {
        this.send(ws, { kind: 'auth_fail', reason: 'Authentication timeout' });
        ws.close();
      }
    }, 10_000);

    ws.on('message', (data) => {
      let msg: HubMessage;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        this.send(ws, { kind: 'error', message: 'Invalid JSON' });
        return;
      }

      // Allow invite resolution without authentication — returns a one-time ticket, NOT the token (C1 fix)
      if (msg.kind === 'invite_resolve') {
        // Rate limit per remote address
        const remoteAddr =
          (ws as unknown as { _socket?: { remoteAddress?: string } })._socket?.remoteAddress ?? 'unknown';
        const now = Date.now();
        const attempts = this.inviteAttempts.get(remoteAddr);
        if (attempts) {
          if (now > attempts.resetAt) {
            attempts.count = 0;
            attempts.resetAt = now + 60_000;
          }
          if (attempts.count >= MAX_INVITE_ATTEMPTS_PER_MIN) {
            this.send(ws, { kind: 'invite_fail', reason: 'Too many attempts. Try again later.' });
            return;
          }
          attempts.count++;
        } else {
          this.inviteAttempts.set(remoteAddr, { count: 1, resetAt: now + 60_000 });
        }

        const target = this.inviteCodes.get(msg.inviteCode);
        if (target) {
          // Generate a one-time ticket instead of returning raw token
          const ticket = randomBytes(16).toString('base64url');
          this.authTickets.set(ticket, { token: target.token, workspaceId: target.id, createdAt: now });
          // Clean expired tickets
          for (const [t, info] of this.authTickets) {
            if (now - info.createdAt > TICKET_TTL_MS) this.authTickets.delete(t);
          }
          this.send(ws, { kind: 'invite_result', hubUrl: '', workspaceId: target.id, token: ticket });
        } else {
          this.send(ws, { kind: 'invite_fail', reason: 'Invalid invite code' });
        }
        return;
      }

      if (!authenticated) {
        if (msg.kind !== 'auth') {
          this.send(ws, { kind: 'error', message: 'Must authenticate first' });
          return;
        }
        this.handleAuth(ws, msg, (w, u) => {
          clearTimeout(authTimeout);
          authenticated = true;
          workspace = w;
          peerUsername = u;
        });
        return;
      }

      // Authenticated messages
      if (!workspace || !peerUsername) return;

      switch (msg.kind) {
        case 'message':
          this.handleMessage(workspace, peerUsername, msg.payload);
          break;
        case 'board':
          this.sendBoard(ws, workspace);
          break;
        case 'board_update':
          this.handleBoardUpdate(ws, workspace, peerUsername, msg.task);
          break;
        case 'peers':
          this.sendPeers(ws, workspace);
          break;
        case 'invite_register':
          workspace.inviteCode = msg.inviteCode;
          this.inviteCodes.set(msg.inviteCode, workspace);
          break;
        case 'capabilities': {
          // Store and broadcast peer capabilities
          const self = workspace.peers.get(peerUsername);
          if (self) {
            self.cwd = msg.cwd;
            self.tools = msg.tools;
          }
          this.broadcastToWorkspace(
            workspace,
            {
              kind: 'capabilities',
              username: peerUsername,
              cwd: msg.cwd,
              tools: msg.tools,
            },
            peerUsername,
          );
          break;
        }
        case 'activity_log_request':
          this.send(ws, { kind: 'activity_log', entries: workspace.db.getActivityLog(msg.limit ?? 30) });
          break;
        case 'finding_submit':
          this.handleFindingSubmit(ws, workspace, peerUsername, msg.finding);
          break;
        case 'findings_request':
          this.handleFindingsRequest(ws, workspace, msg.severity, msg.service);
          break;
        case 'var_set':
          this.handleVarSet(ws, workspace, peerUsername, msg.key, msg.value);
          break;
        case 'var_get':
          this.handleVarGet(ws, workspace, msg.key);
          break;
        case 'lock_acquire':
          this.handleLockAcquire(ws, workspace, peerUsername, msg.filePath, msg.taskId);
          break;
        case 'lock_release':
          this.handleLockRelease(ws, workspace, peerUsername, msg.filePath);
          break;
        case 'locks_request':
          this.handleLocksRequest(ws, workspace);
          break;
        case 'spec_propose':
          this.handleSpecPropose(ws, workspace, peerUsername, msg.spec);
          break;
        case 'spec_review':
          this.handleSpecReview(ws, workspace, peerUsername, msg.specId, msg.vote, msg.comment);
          break;
        case 'spec_update':
          this.handleSpecUpdate(ws, workspace, peerUsername, msg.specId, msg.content, msg.name);
          break;
        case 'spec_withdraw':
          this.handleSpecWithdraw(ws, workspace, peerUsername, msg.specId);
          break;
        case 'specs_request':
          this.handleSpecsRequest(ws, workspace, msg.status);
          break;
        case 'spec_get':
          this.handleSpecGet(ws, workspace, msg.specId);
          break;
        case 'own_claim':
          this.handleOwnClaim(ws, workspace, peerUsername, msg.patterns, msg.note);
          break;
        case 'own_release':
          this.handleOwnRelease(ws, workspace, peerUsername, msg.patterns);
          break;
        case 'own_request':
          this.handleOwnRequest(ws, workspace);
          break;
        // invite_resolve handled pre-auth above
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (workspace && peerUsername) {
        // Only remove if this ws is still the registered one (not replaced by a reconnect)
        const currentPeer = workspace.peers.get(peerUsername);
        if (currentPeer && currentPeer.ws === ws) {
          workspace.peers.delete(peerUsername);
          this.broadcastActivity(workspace, peerUsername, 'left');
          try {
            const releasedLocks = workspace.db.releaseAllLocks(peerUsername);
            for (const lock of releasedLocks) {
              this.broadcastToWorkspace(workspace, { kind: 'lock_update', lock, event: 'released' });
            }
          } catch {
            // DB may already be closed during shutdown
          }
          this.broadcastToWorkspace(workspace, {
            kind: 'peer_left',
            username: peerUsername,
            peers: Array.from(workspace.peers.keys()),
          });
        }
      }
    });

    ws.on('error', () => {
      // Handled by close event
    });
  }

  private handleAuth(
    ws: WebSocket,
    msg: Extract<HubMessage, { kind: 'auth' }>,
    onSuccess: (workspace: Workspace, username: string) => void,
  ): void {
    // Resolve auth ticket to real token if applicable (C1 fix)
    let authToken = msg.token;
    const ticket = this.authTickets.get(msg.token);
    if (ticket) {
      const now = Date.now();
      this.authTickets.delete(msg.token); // one-time use
      if (now - ticket.createdAt > TICKET_TTL_MS) {
        this.send(ws, { kind: 'auth_fail', reason: 'Ticket expired. Request a new invite code.' });
        ws.close();
        return;
      }
      authToken = ticket.token;
    }

    // Find workspace by token
    let targetWorkspace: Workspace | null = null;
    for (const w of this.workspaces.values()) {
      if (w.token === authToken) {
        targetWorkspace = w;
        break;
      }
    }

    if (!targetWorkspace) {
      this.send(ws, { kind: 'auth_fail', reason: 'Invalid token' });
      ws.close();
      return;
    }

    // Validate username: max 32 chars, alphanumeric + dashes/underscores (except __dashboard__)
    if (msg.username !== '__dashboard__') {
      if (msg.username.length > 32) {
        this.send(ws, { kind: 'auth_fail', reason: 'Username too long (max 32 characters)' });
        ws.close();
        return;
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(msg.username)) {
        this.send(ws, { kind: 'auth_fail', reason: 'Username must be alphanumeric, dashes, or underscores' });
        ws.close();
        return;
      }
    }

    // Dashboard observer — read-only, no peer slot
    if (msg.username === '__dashboard__') {
      targetWorkspace.dashboards.add(ws);
      ws.on('close', () => {
        targetWorkspace.dashboards.delete(ws);
      });
      this.sendDashboardSync(ws, targetWorkspace);
      onSuccess(targetWorkspace, '__dashboard__');
      return;
    }

    // Prune dead peers before checking capacity
    for (const [u, p] of targetWorkspace.peers) {
      if (p.ws.readyState === WebSocket.CLOSED || p.ws.readyState === WebSocket.CLOSING) {
        targetWorkspace.peers.delete(u);
        process.stderr.write(`[hub] Pruned dead peer "${u}" during auth\n`);
      }
    }

    // Check capacity
    if (targetWorkspace.peers.size >= targetWorkspace.maxPeers) {
      this.send(ws, { kind: 'auth_fail', reason: `Workspace full (${targetWorkspace.maxPeers} peers max)` });
      ws.close();
      return;
    }

    // Check username collision
    let username = msg.username;
    const existingPeer = targetWorkspace.peers.get(username);
    if (existingPeer) {
      if (existingPeer.sessionId === msg.sessionId) {
        // Same session reconnecting — kick stale connection, reuse name
        process.stderr.write(`[hub] Replacing stale connection for "${username}" (same session)\n`);
        existingPeer.ws.close();
        targetWorkspace.peers.delete(username);
      } else {
        // Different session with same username — append suffix to avoid kick loop
        username = `${username}-${randomBytes(2).toString('hex')}`;
        process.stderr.write(`[hub] Username collision, renamed to "${username}"\n`);
      }
    }

    const peer: ConnectedPeer = {
      ws,
      username,
      sessionId: msg.sessionId,
      connectedAt: Date.now(),
      lastMessageAt: 0,
      messageCount: 0,
      alive: true,
    };

    ws.on('pong', () => {
      const p = targetWorkspace.peers.get(username);
      if (p && p.ws === ws) p.alive = true;
    });

    targetWorkspace.peers.set(username, peer);
    this.broadcastActivity(targetWorkspace, username, 'joined', `Session ${msg.sessionId.slice(0, 8)}`);

    this.send(ws, {
      kind: 'auth_ok',
      username, // actual username after collision rename
      token: targetWorkspace.token, // real token for E2E encryption
      workspace: {
        name: targetWorkspace.name,
        id: targetWorkspace.id,
        peers: Array.from(targetWorkspace.peers.keys()),
        maxPeers: targetWorkspace.maxPeers,
        inviteCode: targetWorkspace.inviteCode,
      },
    });

    // Notify others
    this.broadcastToWorkspace(
      targetWorkspace,
      {
        kind: 'peer_joined',
        username,
        peers: Array.from(targetWorkspace.peers.keys()),
      },
      username,
    );

    // Auto-push board and recent messages only on first connect (not reconnect)
    const isFirstConnect = !targetWorkspace.knownSessions.has(msg.sessionId);
    targetWorkspace.knownSessions.add(msg.sessionId);

    const tasks = targetWorkspace.db.getAllTasks();
    if (tasks.length > 0) {
      this.send(ws, { kind: 'board', tasks });
    }
    if (isFirstConnect) {
      const recentMessages = targetWorkspace.db.getRecentMessages(10);
      for (const recentMsg of recentMessages) {
        if (!VALID_MESSAGE_TYPES.includes(recentMsg.type as MessageType)) continue;
        // A message sent to one peer is not replayed to anyone else.
        if (recentMsg.to && recentMsg.to !== username && recentMsg.from !== username) continue;
        this.send(ws, {
          kind: 'message',
          payload: {
            type: recentMsg.type as PeerMessage['type'],
            from: recentMsg.from,
            to: recentMsg.to,
            content: recentMsg.content,
            timestamp: recentMsg.timestamp,
            // Without this the joiner's client shows the stored ciphertext as the message text.
            encrypted: recentMsg.encrypted,
          },
        });
      }
    }

    onSuccess(targetWorkspace, username);
  }

  private handleMessage(workspace: Workspace, from: string, payload: PeerMessage): void {
    const peer = workspace.peers.get(from);
    if (!peer) return;

    // H1 fix: enforce sender identity — hub overwrites from field with authenticated username
    payload.from = from;

    // Rate limiting
    peer.messageCount++;
    if (peer.messageCount > this.maxMessagesPerWindow) {
      this.send(peer.ws, { kind: 'error', message: 'Rate limit exceeded. Slow down.' });
      return;
    }
    peer.lastMessageAt = Date.now();

    // H2 fix: reject messages with stale timestamps (replay protection)
    const now = Date.now();
    if (Math.abs(now - payload.timestamp) > 120_000) {
      this.send(peer.ws, { kind: 'error', message: 'Message timestamp too old or in the future. Rejected.' });
      return;
    }

    // Log activity and message to DB (may fail during shutdown)
    this.broadcastActivity(
      workspace,
      from,
      'message',
      `${payload.type}${payload.to ? ` → ${payload.to}` : ' (broadcast)'}`,
    );
    try {
      workspace.db.logMessage({
        type: payload.type,
        from: payload.from,
        to: payload.to,
        content: payload.content,
        timestamp: payload.timestamp,
        encrypted: payload.encrypted,
      });
    } catch {
      // DB closed during shutdown
    }

    // Route: specific peer or broadcast
    const deliveredTo: string[] = [];
    if (payload.to) {
      const target = workspace.peers.get(payload.to);
      if (target) {
        this.send(target.ws, { kind: 'message', payload });
        deliveredTo.push(payload.to);
      } else {
        this.send(peer.ws, { kind: 'error', message: `Peer "${payload.to}" not found` });
      }
    } else {
      // Broadcast to all except sender
      for (const [username, p] of workspace.peers) {
        if (username !== from && p.ws.readyState === WebSocket.OPEN) {
          this.send(p.ws, { kind: 'message', payload });
          deliveredTo.push(username);
        }
      }
    }

    // Send delivery receipt back to sender
    if (payload.msgId && deliveredTo.length > 0) {
      this.send(peer.ws, { kind: 'msg_ack', msgId: payload.msgId, deliveredTo });
    }
  }

  private handleBoardUpdate(ws: WebSocket, workspace: Workspace, from: string, task: TaskItem): void {
    try {
      this._handleBoardUpdate(ws, workspace, from, task);
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return; // DB closed during shutdown
      throw err;
    }
  }

  private _handleBoardUpdate(ws: WebSocket, workspace: Workspace, from: string, task: TaskItem): void {
    if (!VALID_TASK_STATUSES.includes(task.status)) {
      this.send(ws, { kind: 'error', message: `Invalid task status: ${task.status}` });
      return;
    }

    // H5 fix: validate field lengths to prevent DoS
    if (task.title && task.title.length > 500) {
      this.send(ws, { kind: 'error', message: 'Task title too long (max 500 chars)' });
      return;
    }
    if (task.description && task.description.length > 2000) {
      this.send(ws, { kind: 'error', message: 'Task description too long (max 2000 chars)' });
      return;
    }

    const existing = workspace.db.getTask(task.id);
    if (!existing && workspace.db.taskCount() >= 500) {
      this.send(ws, { kind: 'error', message: 'Task limit reached (max 500 per workspace)' });
      return;
    }
    if (existing) {
      // Authorization: who can modify this task?
      const isCreator = existing.createdBy === from;
      const isAssignee = existing.assignee === from;
      const isClaimingOpen = task.status === 'claimed' && (!existing.assignee || existing.status === 'open');

      // Protect tasks actively owned by another peer:
      // If someone else has claimed or is working on it, only they can change it
      // (creator can still edit title/description but not change status/assignee)
      const ownedByOther =
        existing.assignee &&
        existing.assignee !== from &&
        (existing.status === 'claimed' || existing.status === 'in_progress');

      if (ownedByOther && !isAssignee) {
        // Allow creator to edit title/description only, not status/assignee
        if (isCreator && task.status === existing.status && !task.assignee) {
          // Creator editing metadata only — allow below
        } else {
          this.send(ws, {
            kind: 'board_reject',
            taskId: task.id,
            reason: `Task "${existing.title}" is ${existing.status} by ${existing.assignee}. Only they can update it.`,
          });
          return;
        }
      }

      if (!isCreator && !isAssignee && !isClaimingOpen) {
        this.send(ws, {
          kind: 'board_reject',
          taskId: task.id,
          reason: `Only the creator or assignee can modify task "${existing.title}"`,
        });
        return;
      }

      // Reject claim if task is already taken by someone else
      if (
        task.status === 'claimed' &&
        task.assignee &&
        existing.assignee &&
        existing.assignee !== from &&
        (existing.status === 'claimed' || existing.status === 'in_progress')
      ) {
        this.send(ws, {
          kind: 'board_reject',
          taskId: task.id,
          reason: `Task "${existing.title}" is already ${existing.status} by ${existing.assignee}`,
        });
        return;
      }

      // Only update fields that have meaningful values (non-empty strings)
      const updates: Partial<
        Pick<TaskItem, 'status' | 'assignee' | 'title' | 'description' | 'priority' | 'dependsOn' | 'result'>
      > = {
        status: task.status,
      };
      if (task.assignee !== undefined) updates.assignee = task.assignee || '';
      if (task.title) updates.title = task.title;
      if (task.description !== undefined) updates.description = task.description;
      if (task.priority) updates.priority = task.priority;
      if (task.dependsOn) updates.dependsOn = task.dependsOn;
      if (task.result !== undefined) updates.result = task.result;
      const updated = workspace.db.updateTask(task.id, updates);
      if (updated) {
        this.broadcastActivity(
          workspace,
          from,
          'task_update',
          `[${task.id}] → ${task.status}${task.assignee ? ` (${task.assignee})` : ''}`,
        );
        this.broadcastToWorkspace(workspace, { kind: 'board_update', task: updated, triggeredBy: from });

        // When a task completes, unblock dependent tasks
        if (updated.status === 'done') {
          this.resolveBlockedTasks(workspace, updated.id, from);
        }
      }
    } else {
      // H5 fix: enforce createdBy on new tasks
      task.createdBy = from;
      // Auto-set blocked status if task has unfinished dependencies
      if (task.dependsOn && task.dependsOn.length > 0) {
        const allDone = task.dependsOn.every((depId) => {
          const dep = workspace.db.getTask(depId);
          return dep && dep.status === 'done';
        });
        if (!allDone) task.status = 'blocked';
      }
      workspace.db.createTask(task);
      this.broadcastActivity(
        workspace,
        from,
        'task_create',
        `[${task.id}] ${task.title}${task.priority ? ` (${task.priority})` : ''}`,
      );
      this.broadcastToWorkspace(workspace, { kind: 'board_update', task, triggeredBy: from });
    }
  }

  /** When a task completes, check if any blocked tasks can be unblocked */
  private resolveBlockedTasks(workspace: Workspace, completedTaskId: string, triggeredBy: string): void {
    const allTasks = workspace.db.getAllTasks();
    for (const t of allTasks) {
      if (t.status !== 'blocked' || !t.dependsOn) continue;
      if (!t.dependsOn.includes(completedTaskId)) continue;

      // Check if ALL dependencies are now done
      const allDone = t.dependsOn.every((depId) => {
        const dep = workspace.db.getTask(depId);
        return dep && dep.status === 'done';
      });

      if (allDone) {
        const updated = workspace.db.updateTask(t.id, { status: 'open' });
        if (updated) {
          this.broadcastActivity(workspace, 'system', 'task_unblocked', `[${t.id}] ${t.title} — all dependencies met`);
          this.broadcastToWorkspace(workspace, { kind: 'board_update', task: updated, triggeredBy });
        }
      }
    }
  }

  private handleVarSet(ws: WebSocket, workspace: Workspace, from: string, key: string, value: string): void {
    try {
      this._handleVarSet(ws, workspace, from, key, value);
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private _handleVarSet(ws: WebSocket, workspace: Workspace, from: string, key: string, value: string): void {
    if (key.length > 100) {
      this.send(ws, { kind: 'error', message: 'Variable key too long (max 100 chars)' });
      return;
    }
    if (value.length > 5000) {
      this.send(ws, { kind: 'error', message: 'Variable value too long (max 5000 chars)' });
      return;
    }
    const isNew = !workspace.db.getVar(key);
    if (isNew && workspace.db.varCount() >= 100) {
      this.send(ws, { kind: 'error', message: 'Variable limit reached (max 100 per workspace)' });
      return;
    }
    workspace.db.setVar(key, value, from);
    this.broadcastToWorkspace(workspace, { kind: 'var_set', key, value, setBy: from });
  }

  private handleVarGet(ws: WebSocket, workspace: Workspace, key: string): void {
    if (key === '*') {
      // Return all vars
      const vars = workspace.db.getAllVars();
      this.send(ws, { kind: 'vars_list', vars });
    } else {
      const result = workspace.db.getVar(key);
      this.send(ws, {
        kind: 'var_result',
        key,
        value: result?.value ?? null,
        setBy: result?.setBy,
      });
    }
  }

  private handleFindingSubmit(
    ws: WebSocket,
    workspace: Workspace,
    from: string,
    finding: import('../shared/types.js').Finding,
  ): void {
    try {
      if (workspace.db.findingCount() >= 500) {
        this.send(ws, { kind: 'error', message: 'Finding limit reached (max 500 per workspace)' });
        return;
      }
      finding.reportedBy = from; // enforce identity
      workspace.db.createFinding(finding);
      this.broadcastActivity(
        workspace,
        from,
        'finding',
        `[${finding.severity.toUpperCase()}] ${finding.service}: ${finding.category ?? finding.patterns?.[0]?.pattern ?? 'reported'}`,
      );
      this.broadcastToWorkspace(workspace, { kind: 'finding_broadcast', finding });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleFindingsRequest(
    ws: WebSocket,
    workspace: Workspace,
    severity?: import('../shared/types.js').FindingSeverity,
    service?: string,
  ): void {
    try {
      const findings = workspace.db.getFindings({ severity, service });
      this.send(ws, { kind: 'findings_list', findings });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleLockAcquire(
    ws: WebSocket,
    workspace: Workspace,
    from: string,
    filePath: string,
    taskId?: string,
  ): void {
    try {
      if (filePath.length > MAX_FILE_PATH_LENGTH) {
        this.send(ws, { kind: 'lock_result', filePath, success: false, reason: 'File path too long (max 500 chars)' });
        return;
      }
      const result = workspace.db.acquireLock(filePath, from, DEFAULT_LOCK_TTL_MS, taskId);
      if (result.success) {
        this.broadcastActivity(workspace, from, 'lock_acquired', filePath);
        // Territory check: warn (but grant) when the path is inside another
        // peer's claimed territory, and notify the owner if they're online.
        // Ownership matching uses a normalized copy; lock storage stays byte-exact.
        let territoryWarning: { owner: string; pattern: string } | undefined;
        const normalized = normalizePath(filePath);
        if (normalized) {
          const claim = findOwner(normalized, workspace.db.getOwnership());
          if (claim && claim.owner !== from) {
            territoryWarning = { owner: claim.owner, pattern: claim.pattern };
            this.broadcastActivity(workspace, from, 'lock_in_territory', `${filePath} (territory of ${claim.owner})`);
            const owner = workspace.peers.get(claim.owner);
            if (owner) {
              this.send(owner.ws, {
                kind: 'territory_notice',
                filePath,
                lockedBy: from,
                pattern: claim.pattern,
                taskId,
              });
            }
          }
        }
        this.send(ws, {
          kind: 'lock_result',
          filePath,
          success: true,
          expiresAt: result.lock.expiresAt,
          territoryWarning,
        });
        this.broadcastToWorkspace(workspace, { kind: 'lock_update', lock: result.lock, event: 'acquired' }, from);
      } else {
        this.send(ws, {
          kind: 'lock_result',
          filePath,
          success: false,
          lockedBy: result.lock.lockedBy,
          expiresAt: result.lock.expiresAt,
        });
      }
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleLockRelease(ws: WebSocket, workspace: Workspace, from: string, filePath: string): void {
    try {
      const released = workspace.db.releaseLock(filePath, from);
      if (released) {
        this.broadcastActivity(workspace, from, 'lock_released', filePath);
        this.send(ws, { kind: 'lock_result', filePath, success: true });
        const lock: FileLock = { filePath, lockedBy: from, lockedAt: 0, expiresAt: 0 };
        this.broadcastToWorkspace(workspace, { kind: 'lock_update', lock, event: 'released' }, from);
      } else {
        this.send(ws, {
          kind: 'lock_result',
          filePath,
          success: false,
          reason: 'You do not hold a lock on this file',
        });
      }
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleLocksRequest(ws: WebSocket, workspace: Workspace): void {
    try {
      const locks = workspace.db.getActiveLocks();
      this.send(ws, { kind: 'locks_list', locks });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  // ── Ownership registry ─────────────────────────────────────────────

  private handleOwnClaim(ws: WebSocket, workspace: Workspace, from: string, patterns: string[], note?: string): void {
    try {
      if (!Array.isArray(patterns) || patterns.length === 0) {
        this.send(ws, { kind: 'own_result', success: false, reason: 'Provide at least one pattern to claim' });
        return;
      }
      const canonical: string[] = [];
      for (const raw of patterns) {
        if (typeof raw !== 'string' || raw.length > MAX_FILE_PATH_LENGTH) {
          this.send(ws, {
            kind: 'own_result',
            success: false,
            reason: `Invalid pattern (max ${MAX_FILE_PATH_LENGTH} chars)`,
          });
          return;
        }
        const c = canonicalizePattern(raw);
        if (c === null) {
          this.send(ws, {
            kind: 'own_result',
            success: false,
            reason: `Invalid pattern "${raw}": must be a relative path or subtree (no absolute paths, "..", or whole-repo claims)`,
          });
          return;
        }
        canonical.push(c);
      }
      const existing = workspace.db.getOwnership();
      const mine = existing.filter((c) => c.owner === from);
      const newPatterns = canonical.filter((c) => !mine.some((m) => m.pattern === c));
      if (mine.length + newPatterns.length > MAX_CLAIMS_PER_PEER) {
        this.send(ws, {
          kind: 'own_result',
          success: false,
          reason: `Claim limit reached (max ${MAX_CLAIMS_PER_PEER} per peer)`,
        });
        return;
      }
      // Reject overlaps with any existing claim (including your own, except an
      // identical re-claim which upserts) and within the submitted batch —
      // this keeps "every path matches at most one claim" true.
      const conflicts: OwnershipClaim[] = [];
      for (let i = 0; i < canonical.length; i++) {
        const others = existing.filter((c) => !(c.owner === from && c.pattern === canonical[i]));
        conflicts.push(...findConflicts(canonical[i], others));
        for (let j = i + 1; j < canonical.length; j++) {
          if (canonical[i] === canonical[j]) continue;
          conflicts.push(...findConflicts(canonical[i], [{ pattern: canonical[j], owner: from, createdAt: 0 }]));
        }
      }
      if (conflicts.length > 0) {
        this.send(ws, { kind: 'own_result', success: false, reason: 'Pattern overlaps an existing claim', conflicts });
        return;
      }
      for (const pattern of canonical) {
        const claim = workspace.db.claimOwnership(pattern, from, note);
        this.broadcastActivity(workspace, from, 'ownership_claimed', pattern);
        this.broadcastToWorkspace(workspace, { kind: 'own_update', claim, event: 'claimed' }, from);
      }
      this.send(ws, { kind: 'own_result', success: true });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleOwnRelease(ws: WebSocket, workspace: Workspace, from: string, patterns?: string[]): void {
    try {
      const canonical =
        patterns === undefined
          ? null
          : patterns.map((p) => canonicalizePattern(p)).filter((p): p is string => p !== null);
      const released = workspace.db.releaseOwnership(canonical, from);
      if (released.length === 0) {
        this.send(ws, { kind: 'own_result', success: false, reason: 'No matching claims held by you' });
        return;
      }
      for (const claim of released) {
        this.broadcastActivity(workspace, from, 'ownership_released', claim.pattern);
        this.broadcastToWorkspace(workspace, { kind: 'own_update', claim, event: 'released' }, from);
      }
      this.send(ws, { kind: 'own_result', success: true });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleOwnRequest(ws: WebSocket, workspace: Workspace): void {
    try {
      this.send(ws, { kind: 'own_list', claims: workspace.db.getOwnership() });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  // ── Spec negotiation ───────────────────────────────────────────────

  private handleSpecPropose(ws: WebSocket, workspace: Workspace, from: string, spec: Spec): void {
    try {
      if (!spec.name || spec.name.length > MAX_SPEC_NAME_LENGTH) {
        this.send(ws, {
          kind: 'spec_result',
          specId: '',
          success: false,
          reason: `Spec name required (max ${MAX_SPEC_NAME_LENGTH} chars)`,
        });
        return;
      }
      if (!spec.content || spec.content.length > MAX_SPEC_CONTENT_LENGTH) {
        this.send(ws, {
          kind: 'spec_result',
          specId: '',
          success: false,
          reason: `Spec content required (max ${MAX_SPEC_CONTENT_LENGTH} chars)`,
        });
        return;
      }
      if (!VALID_SPEC_TYPES.includes(spec.specType)) {
        this.send(ws, {
          kind: 'spec_result',
          specId: '',
          success: false,
          reason: `Invalid spec type. Use: ${VALID_SPEC_TYPES.join(', ')}`,
        });
        return;
      }
      if (workspace.db.specCount() >= MAX_SPECS_PER_WORKSPACE) {
        this.send(ws, {
          kind: 'spec_result',
          specId: '',
          success: false,
          reason: `Spec limit reached (max ${MAX_SPECS_PER_WORKSPACE} per workspace)`,
        });
        return;
      }
      spec.id = `S-${randomBytes(3).toString('hex')}`;
      spec.proposedBy = from;
      spec.status = 'proposed';
      spec.version = 1;
      spec.reviews = [];
      spec.createdAt = Date.now();
      spec.updatedAt = Date.now();
      workspace.db.createSpec(spec);
      this.broadcastActivity(workspace, from, 'spec_proposed', `[${spec.id}] ${spec.name} (${spec.specType})`);
      this.send(ws, { kind: 'spec_result', specId: spec.id, success: true, spec });
      this.broadcastToWorkspace(workspace, { kind: 'spec_broadcast', spec, event: 'proposed' }, from);
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleSpecReview(
    ws: WebSocket,
    workspace: Workspace,
    from: string,
    specId: string,
    vote: SpecVote,
    comment?: string,
  ): void {
    try {
      if (!VALID_SPEC_VOTES.includes(vote)) {
        this.send(ws, {
          kind: 'spec_result',
          specId,
          success: false,
          reason: `Invalid vote. Use: ${VALID_SPEC_VOTES.join(', ')}`,
        });
        return;
      }
      if (comment && comment.length > MAX_SPEC_COMMENT_LENGTH) {
        this.send(ws, {
          kind: 'spec_result',
          specId,
          success: false,
          reason: `Comment too long (max ${MAX_SPEC_COMMENT_LENGTH} chars)`,
        });
        return;
      }
      const spec = workspace.db.getSpec(specId);
      if (!spec) {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Spec not found' });
        return;
      }
      if (spec.status === 'withdrawn') {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Spec has been withdrawn' });
        return;
      }
      if (spec.status === 'approved') {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Spec is already approved' });
        return;
      }
      if (spec.proposedBy === from) {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Cannot review your own spec' });
        return;
      }
      workspace.db.addSpecReview(specId, { reviewer: from, vote, comment, version: spec.version });
      const updated = workspace.db.getSpec(specId)!;
      this.broadcastActivity(
        workspace,
        from,
        'spec_reviewed',
        `[${specId}] ${vote}${comment ? ': ' + comment.slice(0, 60) : ''}`,
      );
      this.send(ws, { kind: 'spec_result', specId, success: true, spec: updated });
      this.broadcastToWorkspace(
        workspace,
        {
          kind: 'spec_broadcast',
          spec: updated,
          event: 'reviewed',
          reviewedBy: from,
        },
        from,
      );
      this.checkSpecConsensus(workspace, updated);
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private checkSpecConsensus(workspace: Workspace, spec: Spec): void {
    if (spec.status !== 'proposed') return;
    const nonProposerPeers = Array.from(workspace.peers.keys()).filter((p) => p !== spec.proposedBy);
    if (nonProposerPeers.length === 0) return;
    const approvals = new Set(spec.reviews.filter((r) => r.vote === 'approve').map((r) => r.reviewer));
    const allApproved = nonProposerPeers.every((p) => approvals.has(p));
    if (allApproved) {
      workspace.db.updateSpecStatus(spec.id, 'approved');
      const approved = workspace.db.getSpec(spec.id)!;
      this.broadcastActivity(workspace, 'system', 'spec_approved', `[${spec.id}] ${spec.name} — consensus reached`);
      this.broadcastToWorkspace(workspace, { kind: 'spec_broadcast', spec: approved, event: 'approved' });
    }
  }

  private handleSpecUpdate(
    ws: WebSocket,
    workspace: Workspace,
    from: string,
    specId: string,
    content: string,
    name?: string,
  ): void {
    try {
      if (!content || content.length > MAX_SPEC_CONTENT_LENGTH) {
        this.send(ws, {
          kind: 'spec_result',
          specId,
          success: false,
          reason: `Content required (max ${MAX_SPEC_CONTENT_LENGTH} chars)`,
        });
        return;
      }
      if (name && name.length > MAX_SPEC_NAME_LENGTH) {
        this.send(ws, {
          kind: 'spec_result',
          specId,
          success: false,
          reason: `Name too long (max ${MAX_SPEC_NAME_LENGTH} chars)`,
        });
        return;
      }
      const spec = workspace.db.getSpec(specId);
      if (!spec) {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Spec not found' });
        return;
      }
      if (spec.proposedBy !== from) {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Only the author can update a spec' });
        return;
      }
      if (spec.status !== 'proposed') {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Can only update proposed specs' });
        return;
      }
      const updated = workspace.db.updateSpec(specId, { content, ...(name ? { name } : {}) });
      if (!updated) return;
      this.broadcastActivity(workspace, from, 'spec_updated', `[${specId}] v${updated.version}`);
      this.send(ws, { kind: 'spec_result', specId, success: true, spec: updated });
      this.broadcastToWorkspace(workspace, { kind: 'spec_broadcast', spec: updated, event: 'updated' }, from);
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleSpecWithdraw(ws: WebSocket, workspace: Workspace, from: string, specId: string): void {
    try {
      const spec = workspace.db.getSpec(specId);
      if (!spec) {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Spec not found' });
        return;
      }
      if (spec.proposedBy !== from) {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Only the author can withdraw a spec' });
        return;
      }
      if (spec.status === 'approved') {
        this.send(ws, { kind: 'spec_result', specId, success: false, reason: 'Cannot withdraw an approved spec' });
        return;
      }
      if (spec.status === 'withdrawn') {
        this.send(ws, { kind: 'spec_result', specId, success: true, spec });
        return;
      }
      workspace.db.updateSpecStatus(specId, 'withdrawn');
      const withdrawn = workspace.db.getSpec(specId)!;
      this.broadcastActivity(workspace, from, 'spec_withdrawn', `[${specId}] ${spec.name}`);
      this.send(ws, { kind: 'spec_result', specId, success: true, spec: withdrawn });
      this.broadcastToWorkspace(workspace, { kind: 'spec_broadcast', spec: withdrawn, event: 'withdrawn' }, from);
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleSpecsRequest(ws: WebSocket, workspace: Workspace, status?: SpecStatus): void {
    try {
      const specs = workspace.db.getSpecs(status ? { status } : undefined);
      this.send(ws, { kind: 'specs_list', specs });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private handleSpecGet(ws: WebSocket, workspace: Workspace, specId: string): void {
    try {
      const spec = workspace.db.getSpec(specId) ?? null;
      this.send(ws, { kind: 'spec_detail', spec });
    } catch (err: unknown) {
      if (err instanceof TypeError && String(err).includes('not open')) return;
      throw err;
    }
  }

  private cleanupExpiredLocks(): void {
    for (const workspace of this.workspaces.values()) {
      try {
        const expired = workspace.db.pruneExpiredLocks();
        for (const lock of expired) {
          this.broadcastActivity(
            workspace,
            'system',
            'lock_expired',
            `${lock.filePath} (was held by ${lock.lockedBy})`,
          );
          this.broadcastToWorkspace(workspace, { kind: 'lock_update', lock, event: 'expired' });
        }
      } catch {
        // DB may be closed
      }
    }
  }

  private sendDashboardSync(ws: WebSocket, workspace: Workspace): void {
    const peers: PeerInfo[] = [];
    for (const [username, peer] of workspace.peers) {
      peers.push({
        username,
        connectedAt: peer.connectedAt,
        lastActiveAt: peer.lastMessageAt || peer.connectedAt,
        cwd: peer.cwd,
        tools: peer.tools,
      });
    }

    try {
      this.send(ws, {
        kind: 'dashboard_sync',
        workspace: {
          name: workspace.name,
          id: workspace.id,
          peers: Array.from(workspace.peers.keys()),
          maxPeers: workspace.maxPeers,
          inviteCode: workspace.inviteCode,
        },
        peers,
        tasks: workspace.db.getAllTasks(),
        locks: workspace.db.getActiveLocks(),
        claims: workspace.db.getOwnership(),
        findings: workspace.db.getFindings(),
        specs: workspace.db.getSpecs(),
        vars: workspace.db.getAllVars(),
        activity: workspace.db.getActivityLog(50),
        messages: workspace.db.getRecentMessages(20),
      });
    } catch {
      // DB may be closed
    }
  }

  private broadcastActivity(workspace: Workspace, actor: string, action: string, detail?: string): void {
    try {
      workspace.db.logActivity(actor, action, detail);
    } catch {
      // DB may be closed during shutdown
    }
    this.broadcastToWorkspace(workspace, {
      kind: 'activity_entry',
      entry: { timestamp: Date.now(), actor, action, detail },
    });
  }

  private sendBoard(ws: WebSocket, workspace: Workspace): void {
    this.send(ws, { kind: 'board', tasks: workspace.db.getAllTasks() });
  }

  private sendPeers(ws: WebSocket, workspace: Workspace): void {
    const list: PeerInfo[] = [];
    for (const [username, peer] of workspace.peers) {
      list.push({
        username,
        connectedAt: peer.connectedAt,
        lastActiveAt: peer.lastMessageAt || peer.connectedAt,
      });
    }
    this.send(ws, { kind: 'peers', list });
  }

  private broadcastToWorkspace(workspace: Workspace, msg: HubMessage, excludeUsername?: string): void {
    const dead: string[] = [];
    for (const [username, peer] of workspace.peers) {
      if (peer.ws.readyState === WebSocket.CLOSED || peer.ws.readyState === WebSocket.CLOSING) {
        dead.push(username);
        continue;
      }
      if (username !== excludeUsername && peer.ws.readyState === WebSocket.OPEN) {
        this.send(peer.ws, msg);
      }
    }
    // Prune dead peers
    for (const u of dead) {
      workspace.peers.delete(u);
      process.stderr.write(`[hub] Pruned dead peer "${u}"\n`);
    }
    // Forward to all dashboard observers
    const deadDashboards: WebSocket[] = [];
    for (const dws of workspace.dashboards) {
      if (dws.readyState === WebSocket.OPEN) {
        this.send(dws, msg);
      } else {
        deadDashboards.push(dws);
      }
    }
    for (const dws of deadDashboards) {
      workspace.dashboards.delete(dws);
    }
  }

  private send(ws: WebSocket, msg: HubMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private resetRateLimits(): void {
    for (const workspace of this.workspaces.values()) {
      for (const peer of workspace.peers.values()) {
        peer.messageCount = 0;
      }
    }
  }

  private pingAllPeers(): void {
    for (const workspace of this.workspaces.values()) {
      const dead: string[] = [];
      for (const [username, peer] of workspace.peers) {
        if (!peer.alive) {
          process.stderr.write(`[hub] Peer "${username}" failed ping, terminating\n`);
          peer.ws.terminate();
          dead.push(username);
          continue;
        }
        peer.alive = false;
        if (peer.ws.readyState === WebSocket.OPEN) {
          peer.ws.ping();
        }
      }
      for (const username of dead) {
        workspace.peers.delete(username);
        try {
          const releasedLocks = workspace.db.releaseAllLocks(username);
          for (const lock of releasedLocks) {
            this.broadcastToWorkspace(workspace, { kind: 'lock_update', lock, event: 'released' });
          }
        } catch {
          // DB may be closed
        }
        this.broadcastToWorkspace(workspace, {
          kind: 'peer_left',
          username,
          peers: Array.from(workspace.peers.keys()),
        });
      }
    }
  }

  stop(): void {
    if (this.pingInterval) clearInterval(this.pingInterval);
    if (this.rateLimitInterval) clearInterval(this.rateLimitInterval);
    if (this.lockCleanupInterval) clearInterval(this.lockCleanupInterval);
    for (const workspace of this.workspaces.values()) {
      workspace.db.close();
      for (const peer of workspace.peers.values()) {
        peer.ws.close();
      }
      for (const dws of workspace.dashboards) {
        dws.close();
      }
      workspace.dashboards.clear();
    }
    this.wss?.close();
    this.httpServer?.close();
  }
}
