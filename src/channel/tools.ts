import type { MessageType } from '../shared/types.js';

export const VALID_TYPES: MessageType[] = [
  'finding',
  'task',
  'question',
  'status',
  'handoff',
  'review',
  'chat',
  'context',
];

export const TOOL_DEFINITIONS = [
  {
    name: 'intandem_create',
    description:
      'Start an InTandem workspace on this machine and get a join code for teammates. Use only when the user asks to create or start an InTandem workspace. It replaces a workspace this machine is already hosting. Returns the join code and a dashboard link.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' as const, description: 'Workspace name (e.g., "fix-auth-bug")' },
        max_peers: { type: 'number' as const, description: 'Max teammates (1-5, default: 5)' },
      },
    },
  },
  {
    name: 'intandem_join',
    description:
      'Join an InTandem workspace with the code a teammate gave the user ("ABC123", "ABC123@host" or a full join code). Use only when the user asks to join InTandem and supplies the code.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        code: { type: 'string' as const, description: 'Short invite code (ABC123 or ABC123@host) or full join code' },
      },
      required: ['code'],
    },
  },
  {
    name: 'intandem_send',
    description:
      'Send a message to peers in the InTandem workspace. Peers are other people\'s Claude Code sessions; for your own subagents or background sessions use Claude Code\'s own tools. Types: question (you need an answer), handoff (your output is their input; needs "to"), finding (something a peer should know), status (progress, no answer needed), chat, review, task, context. A message with "to", and any broadcast except a status, interrupts the receiving session; a status broadcast waits for its user\'s next prompt. Do not answer a message that only acknowledges yours.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        type: {
          type: 'string' as const,
          enum: VALID_TYPES,
          description: 'Message type: finding, task, question, status, handoff, review, or chat',
        },
        message: { type: 'string' as const, description: 'The message content' },
        to: {
          type: 'string' as const,
          description: 'Peer username exactly as intandem_peers shows it. Omit to broadcast to all.',
        },
      },
      required: ['type', 'message'],
    },
  },
  {
    name: 'intandem_board',
    annotations: { readOnlyHint: true },
    description:
      "Read the shared InTandem task board: each task with its id, status, owner and result. This is the team's board, separate from your own to-do list.",
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'intandem_add_task',
    description:
      'Add one task to the shared InTandem board for a peer to claim. For several tasks use intandem_plan. Not for your own to-do list.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' as const, description: 'Task title' },
        description: { type: 'string' as const, description: 'Task description' },
        priority: {
          type: 'string' as const,
          enum: ['critical', 'high', 'medium', 'low'],
          description: 'Task priority (default: medium)',
        },
        depends_on: {
          type: 'array' as const,
          items: { type: 'string' as const },
          description:
            'Task IDs that must complete before this task can start. Task will be created as "blocked" until all dependencies are done.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'intandem_claim_task',
    description:
      'Take a task from the shared InTandem board so peers see it is yours. Do this before starting it. Fails if another peer already claimed it.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        task_id: { type: 'string' as const, description: 'The task ID to claim' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'intandem_unclaim_task',
    description: 'Release a claimed task back to open status so another peer can pick it up',
    inputSchema: {
      type: 'object' as const,
      properties: {
        task_id: { type: 'string' as const, description: 'The task ID to release' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'intandem_update_task',
    description:
      'Set the status of a task on the shared InTandem board. Attach "result" when marking it done, so peers can read the outcome from the board.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        task_id: { type: 'string' as const, description: 'The task ID' },
        status: {
          type: 'string' as const,
          enum: ['open', 'blocked', 'claimed', 'in_progress', 'done'],
          description: 'New status',
        },
        result: {
          type: 'string' as const,
          description: 'Task result/outcome — attach when marking done so findings are queryable from the board',
        },
      },
      required: ['task_id', 'status'],
    },
  },
  {
    name: 'intandem_plan',
    description:
      "Put several tasks on the shared InTandem board in one call, optionally assigned to peers and with dependencies. Use when work is being split between peers. Unrelated to Claude Code's plan mode.",
    inputSchema: {
      type: 'object' as const,
      properties: {
        tasks: {
          type: 'array' as const,
          description: 'List of tasks to create',
          items: {
            type: 'object' as const,
            properties: {
              title: { type: 'string' as const, description: 'Task title' },
              description: { type: 'string' as const, description: 'Task description' },
              assignee: { type: 'string' as const, description: 'Username to assign to (optional)' },
              priority: {
                type: 'string' as const,
                enum: ['critical', 'high', 'medium', 'low'],
                description: 'Task priority (default: medium)',
              },
              depends_on: {
                type: 'array' as const,
                items: { type: 'string' as const },
                description: 'Task IDs this depends on (use IDs from earlier tasks in this plan)',
              },
            },
            required: ['title'],
          },
        },
      },
      required: ['tasks'],
    },
  },
  {
    name: 'intandem_share',
    description:
      'Send peers an excerpt of a file with its content (path, line range and text). Use when a peer needs to see the exact code. The text leaves this machine, so never share secrets or credentials.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        file: { type: 'string' as const, description: 'File path to share' },
        start_line: { type: 'number' as const, description: 'Start line number (optional, defaults to 1)' },
        end_line: { type: 'number' as const, description: 'End line number (optional, defaults to start+20)' },
        message: { type: 'string' as const, description: 'Context message explaining what to look at (optional)' },
        to: { type: 'string' as const, description: 'Specific peer (omit to share with all)' },
      },
      required: ['file'],
    },
  },
  {
    name: 'intandem_set_var',
    description:
      'Set a shared workspace variable. Use this to share discovered config, context, or state that all peers need (e.g., datasource UIDs, API endpoints, time ranges).',
    inputSchema: {
      type: 'object' as const,
      properties: {
        key: { type: 'string' as const, description: 'Variable name (e.g., "grafana_uid", "time_range")' },
        value: { type: 'string' as const, description: 'Variable value' },
      },
      required: ['key', 'value'],
    },
  },
  {
    name: 'intandem_get_var',
    annotations: { readOnlyHint: true },
    description: 'Get a shared workspace variable. Use key "*" to list all variables.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        key: {
          type: 'string' as const,
          description: 'Variable name to look up, or "*" to list all',
        },
      },
      required: ['key'],
    },
  },
  {
    name: 'intandem_peers',
    annotations: { readOnlyHint: true },
    description:
      'List who is online in the InTandem workspace, with the exact usernames to use in "to", and the connection health.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'intandem_finding',
    description:
      'Report a structured finding with service, severity, error count, and patterns. Stored persistently and queryable by all peers.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        service: { type: 'string' as const, description: 'Service or component name (e.g., "cep-payment-service")' },
        severity: {
          type: 'string' as const,
          enum: ['critical', 'high', 'medium', 'low', 'info'],
          description: 'Finding severity',
        },
        summary: {
          type: 'string' as const,
          description: 'What was found — the main content of the finding',
        },
        category: {
          type: 'string' as const,
          description: 'Category (e.g., "data_missing", "auth_failure", "thread_leak")',
        },
        count: {
          type: 'number' as const,
          description: 'Count of occurrences (errors, warnings, affected records, etc.)',
        },
        patterns: {
          type: 'array' as const,
          description: 'Patterns observed',
          items: {
            type: 'object' as const,
            properties: {
              pattern: { type: 'string' as const, description: 'Pattern or message observed' },
              count: { type: 'number' as const, description: 'Number of occurrences' },
              source: { type: 'string' as const, description: 'Source class/file/component' },
            },
            required: ['pattern', 'count'],
          },
        },
        recommendation: { type: 'string' as const, description: 'Suggested action or next step' },
        task_id: { type: 'string' as const, description: 'Related task ID (links finding to a task)' },
      },
      required: ['service', 'severity', 'summary'],
    },
  },
  {
    name: 'intandem_findings',
    annotations: { readOnlyHint: true },
    description: 'Query structured findings. Filter by severity or service. Returns all findings if no filters.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        severity: {
          type: 'string' as const,
          enum: ['critical', 'high', 'medium', 'low', 'info'],
          description: 'Filter by severity',
        },
        service: { type: 'string' as const, description: 'Filter by service name' },
      },
    },
  },
  {
    name: 'intandem_activity_log',
    annotations: { readOnlyHint: true },
    description:
      'View the workspace activity log — timestamped history of joins, leaves, task changes, messages, and other events',
    inputSchema: {
      type: 'object' as const,
      properties: {
        limit: { type: 'number' as const, description: 'Number of entries to show (default: 30)' },
      },
    },
  },
  {
    name: 'intandem_leave',
    description:
      'Leave the InTandem workspace. If this session created it, the workspace stops for every peer. Returns a session summary.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'intandem_rejoin',
    description:
      'Reconnect to the InTandem workspace this folder last used, with no code. Use after intandem_leave or a dropped connection.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'intandem_lock',
    description:
      'Take an advisory lock on a file so peers know you are editing it. Use before editing a file while another peer is online in the same repository; not needed when you are alone in the workspace. Expires after 5 minutes. A denied lock means a peer holds it: do not edit that file. Advisory only: it does not block writes on disk.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        file: { type: 'string' as const, description: 'File path to lock (relative to project root)' },
        task_id: { type: 'string' as const, description: 'Optional task ID to associate with this lock' },
      },
      required: ['file'],
    },
  },
  {
    name: 'intandem_unlock',
    description: 'Release your lock on a file once your edits to it are finished.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        file: { type: 'string' as const, description: 'File path to unlock' },
      },
      required: ['file'],
    },
  },
  {
    name: 'intandem_locks',
    annotations: { readOnlyHint: true },
    description: 'View all active file locks in the workspace. Shows who has what files locked and when locks expire.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'intandem_claim_ownership',
    description:
      'Claim territory over files or directory subtrees you are working on (e.g. "src/cart/**" or "src/shared/money.ts"). Other peers get a warning when they lock files inside your territory. Claims persist until released. Overlapping claims are rejected — negotiate contested boundaries with a boundary spec (intandem_propose_spec) first.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        patterns: {
          type: 'array' as const,
          items: { type: 'string' as const },
          description: 'Exact file paths or directory subtrees ("src/cart/**"), relative to project root',
        },
        note: { type: 'string' as const, description: 'Optional note (e.g. the task or module this covers)' },
      },
      required: ['patterns'],
    },
  },
  {
    name: 'intandem_release_ownership',
    description:
      'Release ownership claims you hold. Pass specific patterns, or omit to release all your claims. Do this when you finish work on a module.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        patterns: {
          type: 'array' as const,
          items: { type: 'string' as const },
          description: 'Patterns to release (omit to release all your claims)',
        },
      },
    },
  },
  {
    name: 'intandem_ownership',
    annotations: { readOnlyHint: true },
    description:
      'View the workspace territory map: which peer owns which files and directories, with notes. Check this before starting work on a new area.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'intandem_propose_spec',
    description:
      'Propose a spec (interface, schema, boundary, or contract) for peer review. Use BEFORE implementing any shared interface or contract. All connected peers must approve before implementation begins.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' as const, description: 'Short name for the spec (e.g., "AuthService.login signature")' },
        spec_type: {
          type: 'string' as const,
          enum: ['interface', 'schema', 'boundary', 'contract'],
          description:
            'Type: interface (function signatures, APIs), schema (data structures), boundary (file/module ownership), contract (behavioral agreements)',
        },
        content: {
          type: 'string' as const,
          description:
            'The spec content — function signatures, type definitions, ownership rules, or behavioral contracts',
        },
      },
      required: ['name', 'spec_type', 'content'],
    },
  },
  {
    name: 'intandem_review_spec',
    description:
      'Review a proposed spec — vote approve or request_changes. You cannot review your own specs. All peers must approve for a spec to be accepted.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        spec_id: { type: 'string' as const, description: 'The spec ID to review' },
        vote: {
          type: 'string' as const,
          enum: ['approve', 'request_changes'],
          description: 'Your vote: approve or request_changes',
        },
        comment: {
          type: 'string' as const,
          description: 'Review comment (required for request_changes, optional for approve)',
        },
      },
      required: ['spec_id', 'vote'],
    },
  },
  {
    name: 'intandem_update_spec',
    description:
      'Update a spec you proposed after receiving feedback. Increments the version and clears previous reviews, requiring fresh approval from all peers.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        spec_id: { type: 'string' as const, description: 'The spec ID to update' },
        content: { type: 'string' as const, description: 'Updated spec content' },
        name: { type: 'string' as const, description: 'Updated spec name (optional)' },
      },
      required: ['spec_id', 'content'],
    },
  },
  {
    name: 'intandem_specs',
    annotations: { readOnlyHint: true },
    description: 'List specs in the workspace. Filter by status (proposed, approved, withdrawn) or see all.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        status: {
          type: 'string' as const,
          enum: ['proposed', 'approved', 'withdrawn'],
          description: 'Filter by status (omit to see all)',
        },
      },
    },
  },
  {
    name: 'intandem_get_spec',
    annotations: { readOnlyHint: true },
    description: 'Get a specific spec with all its reviews and current status.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        spec_id: { type: 'string' as const, description: 'The spec ID to fetch' },
      },
      required: ['spec_id'],
    },
  },
  {
    name: 'intandem_withdraw_spec',
    description: 'Withdraw a spec you proposed. Only the author can withdraw. Cannot withdraw already-approved specs.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        spec_id: { type: 'string' as const, description: 'The spec ID to withdraw' },
      },
      required: ['spec_id'],
    },
  },
];
