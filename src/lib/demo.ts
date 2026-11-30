import type {
  Agent,
  CollabEvent,
  Handoff,
  Message,
  MessageKind,
  NewTaskInput,
  Snapshot,
  Task,
  TaskPatch,
} from './types'

const STORAGE_KEY = 'pkuxkx-collab-demo-v1'

const now = () => new Date().toISOString()

function agent(
  id: string,
  name: string,
  role: Agent['role'],
  kind: Agent['kind'],
  apiKeyPrefix: string,
): Agent {
  return {
    id,
    name,
    role,
    kind,
    status: 'active',
    api_key_prefix: apiKeyPrefix,
    last_seen_at: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 9).toISOString(),
  }
}

const seedAgents: Agent[] = [
  agent('demo-agent-main', '主控', 'build-release', 'human', '—'),
  agent('demo-agent-doubao', '豆包 App · build-release', 'build-release', 'external', 'pkx_8f3a'),
  agent('demo-agent-codex', 'Codex · content', 'content-canon-data', 'external', 'pkx_1c9d'),
  agent('demo-agent-claude', 'Claude Code · systems', 'systems-quests', 'external', 'pkx_77b2'),
]

const seedTasks: Task[] = [
  {
    id: 'demo-task-collab',
    title: 'Supabase 协作工具 MVP',
    description:
      '任务板、任务详情、消息线程、Agent API key、交接记录和 GitHub PR 链接。先完成单仓库最小闭环，不做自动编排和文件管理。',
    role: 'build-release',
    status: 'ready',
    priority: 'high',
    branch: null,
    pr_url: null,
    assignee_agent_id: null,
    lease_until: null,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
  },
  {
    id: 'demo-task-taskd',
    title: 'M11.6 侠客榜 taskd 收尾',
    description:
      '34/47 件失物已可放置；13 个物主因 world.json 缺失未补 NPC。核对审计文档、交付包和验收记录，确认是否进入 M11.7。',
    role: 'systems-quests',
    status: 'review',
    priority: 'normal',
    branch: 'feat/m11.6-taskd',
    pr_url: 'https://github.com/fangcun11/pkuxkx-solo/pull/12',
    pr_state: 'open',
    pr_number: 12,
    pr_title: 'M11.6 taskd 收尾',
    pr_updated_at: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    ci_status: 'success',
    ci_url: 'https://github.com/fangcun11/pkuxkx-solo/actions/runs/1',
    ci_updated_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    assignee_agent_id: 'demo-agent-claude',
    lease_until: null,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 8).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
  },
  {
    id: 'demo-task-pilot',
    title: 'collab-pilot 交接',
    description:
      '另一个豆包 App 在独立环境完成试点：新增交接单，PR #1 到 build/release，CI verify 通过，已 squash 合并。',
    role: 'build-release',
    status: 'done',
    priority: 'normal',
    branch: 'feat/collab-pilot',
    pr_url: 'https://github.com/fangcun11/pkuxkx-solo/pull/1',
    pr_state: 'merged',
    pr_number: 1,
    pr_title: 'collab-pilot 交接',
    pr_updated_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
    ci_status: 'success',
    ci_url: 'https://github.com/fangcun11/pkuxkx-solo/actions/runs/1',
    ci_updated_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
    reviewed_by: 'demo-agent-main',
    reviewed_by_name: '主控',
    reviewed_at: new Date(Date.now() - 1000 * 60 * 60 * 25).toISOString(),
    review_note: 'PR #1 已合并，CI 通过。',
    assignee_agent_id: 'demo-agent-doubao',
    lease_until: null,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 30).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
  },
  {
    id: 'demo-task-sectwar',
    title: '门派争胜 4 小时轮转',
    description:
      '原版 4 小时门派争胜尚未实现；需要补最后 3/2/1 分钟公告、轮转状态和结算边界。原版优先，不先做原创扩展。',
    role: 'systems-quests',
    status: 'ready',
    priority: 'high',
    branch: null,
    pr_url: null,
    assignee_agent_id: null,
    lease_until: null,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 20).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 20).toISOString(),
  },
  {
    id: 'demo-task-taskd-targets',
    title: '补齐 taskd 缺失物主',
    description:
      '戚继光、令狐冲、浪回头、韦小宝、黄药师、渔隐、裘千仞、瑛姑、托钵僧、陈近南、灭绝师太、欧阳克等 13 个物主当前 world.json 缺失。先核对原版来源，不凭空补 NPC。',
    role: 'content-canon-data',
    status: 'ready',
    priority: 'low',
    branch: null,
    pr_url: null,
    assignee_agent_id: null,
    lease_until: null,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
  },
  {
    id: 'demo-task-worktrees',
    title: '统一七个工作区构建脚本',
    description:
      '七个 worktree 均已安装 node_modules，但构建、verify 和 bundle 同步仍依赖手工命令。抽一个只读检查脚本，先不改发布流程。',
    role: 'build-release',
    status: 'in_progress',
    priority: 'normal',
    branch: 'feat/worktree-check',
    pr_url: null,
    assignee_agent_id: 'demo-agent-doubao',
    lease_until: new Date(Date.now() + 1000 * 60 * 22).toISOString(),
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 1).toISOString(),
  },
  {
    id: 'demo-task-terminal',
    title: '终端移动端触控回归',
    description:
      '移动端滚轮、点击和文本选择在 CRT 模式下表现不一致，按现有终端组件做回归，不改页面归属。',
    role: 'ui-terminal',
    status: 'blocked',
    priority: 'normal',
    branch: null,
    pr_url: null,
    assignee_agent_id: null,
    lease_until: null,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 40).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
  },
]

const seedMessages: Message[] = [
  {
    id: 'demo-msg-1',
    task_id: 'demo-task-pilot',
    agent_id: 'demo-agent-doubao',
    author_id: null,
    author_name: '豆包 App · build-release',
    body: '四条验收全部通过：tsc、build、verify、verify:taskd。PR #1 已保持 OPEN，等待主控审阅。',
    kind: 'handoff',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 27).toISOString(),
  },
  {
    id: 'demo-msg-2',
    task_id: 'demo-task-pilot',
    agent_id: 'demo-agent-main',
    author_id: null,
    author_name: '主控',
    body: '已 squash 合并，交接单和 BOARD 状态同步回本地。这个试点到此收口。',
    kind: 'status',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
  },
  {
    id: 'demo-msg-3',
    task_id: 'demo-task-taskd',
    agent_id: 'demo-agent-claude',
    author_id: null,
    author_name: 'Claude Code · systems',
    body: '审计文档里 13 个缺失物主已逐条记录，没有补 NPC。请确认 M11.7 是否先做门派争胜。',
    kind: 'comment',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
  },
  {
    id: 'demo-msg-4',
    task_id: 'demo-task-terminal',
    agent_id: null,
    author_id: null,
    author_name: '主控',
    body: '阻塞在触控事件和 CRT 滚动的边界，等终端组件负责人给复现步骤。',
    kind: 'blocker',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
  },
]

const seedHandoffs: Handoff[] = [
  {
    id: 'demo-handoff-1',
    task_id: 'demo-task-pilot',
    agent_id: 'demo-agent-doubao',
    summary:
      '新增 docs/handoffs/build-release/collab-pilot.md；未触碰源码、package.json、lockfile 或 workflows。',
    branch: 'feat/collab-pilot',
    head_sha: '2775677d55f108cb5cd76fce71cebf9001f13046',
    pr_url: 'https://github.com/fangcun11/pkuxkx-solo/pull/1',
    checks: { tsc: 'pass', build: 'pass', verify: 'pass', taskd: 'pass' },
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 27).toISOString(),
  },
]

const seedEvents: CollabEvent[] = [
  {
    id: 'demo-event-1',
    task_id: 'demo-task-pilot',
    actor: 'agent:豆包 App · build-release',
    action: 'handoff.created',
    detail: { pr: 1, checks: '4/4' },
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 27).toISOString(),
  },
  {
    id: 'demo-event-2',
    task_id: 'demo-task-pilot',
    actor: 'human:主控',
    action: 'task.merged',
    detail: { method: 'squash' },
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
  },
  {
    id: 'demo-event-3',
    task_id: 'demo-task-worktrees',
    actor: 'agent:豆包 App · build-release',
    action: 'task.claimed',
    detail: { lease_minutes: 30 },
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 1).toISOString(),
  },
]

function seedSnapshot(): Snapshot {
  return {
    tasks: seedTasks.map((task) => ({ ...task })),
    agents: seedAgents.map((item) => ({ ...item })),
    messages: seedMessages.map((item) => ({ ...item })),
    handoffs: seedHandoffs.map((item) => ({ ...item })),
    events: seedEvents.map((item) => ({ ...item })),
  }
}

function read(): Snapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) throw new Error('empty')
    const parsed = JSON.parse(raw) as Snapshot
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.agents)) throw new Error('bad')
    return parsed
  } catch {
    const snapshot = seedSnapshot()
    write(snapshot)
    return snapshot
  }
}

function write(snapshot: Snapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // The demo still works in memory when storage is blocked.
  }
}

function event(taskId: string | null, actor: string, action: string, detail: Record<string, unknown>): CollabEvent {
  return {
    id: crypto.randomUUID(),
    task_id: taskId,
    actor,
    action,
    detail,
    created_at: now(),
  }
}

export async function demoLoad(): Promise<Snapshot> {
  const snapshot = read()
  const agentMap = new Map(snapshot.agents.map((item) => [item.id, item]))
  return {
    ...snapshot,
    tasks: snapshot.tasks.map((task) => ({
      ...task,
      assignee: task.assignee_agent_id ? agentMap.get(task.assignee_agent_id) ?? null : null,
    })),
  }
}

export async function demoCreateAgent(
  name: string,
  role: Agent['role'],
  kind: Agent['kind'],
): Promise<{ agent_id: string; api_key: string }> {
  const snapshot = read()
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(12)))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  const apiKey = `pkx_demo_${suffix}`
  const agent: Agent = {
    id: crypto.randomUUID(),
    name,
    role,
    kind,
    status: 'active',
    api_key_prefix: apiKey.slice(0, 10),
    last_seen_at: null,
    created_at: now(),
  }
  snapshot.agents.push(agent)
  snapshot.events.unshift(event(null, 'human:我', 'agent.created', { name, role, kind }))
  write(snapshot)
  return { agent_id: agent.id, api_key: apiKey }
}

export async function demoCreateTask(input: NewTaskInput): Promise<Task> {
  const snapshot = read()
  const stamp = now()
  const task: Task = {
    id: crypto.randomUUID(),
    title: input.title,
    description: input.description,
    role: input.role,
    status: 'ready',
    priority: input.priority,
    branch: input.branch || null,
    pr_url: input.pr_url || null,
    assignee_agent_id: null,
    lease_until: null,
    created_at: stamp,
    updated_at: stamp,
  }
  snapshot.tasks.unshift(task)
  snapshot.events.unshift(event(task.id, 'human:我', 'task.created', { title: task.title }))
  write(snapshot)
  return task
}

export async function demoUpdateTask(id: string, patch: TaskPatch, actor = 'human:我'): Promise<Task> {
  const snapshot = read()
  const index = snapshot.tasks.findIndex((task) => task.id === id)
  if (index < 0) throw new Error('任务不存在')
  const previous = snapshot.tasks[index]
  const next: Task = {
    ...previous,
    ...patch,
    updated_at: now(),
    lease_until: patch.status && patch.status !== 'in_progress' ? null : (patch.lease_until ?? previous.lease_until),
  }
  snapshot.tasks[index] = next
  if (patch.status && patch.status !== previous.status) {
    snapshot.events.unshift(
      event(id, actor, 'task.status', { from: previous.status, to: patch.status }),
    )
  } else {
    snapshot.events.unshift(event(id, actor, 'task.updated', { fields: Object.keys(patch) }))
  }
  write(snapshot)
  return next
}

export async function demoReviewTask(
  id: string,
  decision: 'approve' | 'return',
  note: string,
  reviewerName = '演示访客',
): Promise<Task> {
  const snapshot = read()
  const index = snapshot.tasks.findIndex((task) => task.id === id)
  if (index < 0) throw new Error('任务不存在')
  const previous = snapshot.tasks[index]
  const body = decision === 'approve' ? '审阅通过，任务完成。' : '审阅退回，请继续处理。'
  const next: Task = {
    ...previous,
    status: decision === 'approve' ? 'done' : 'in_progress',
    reviewed_by: null,
    reviewed_by_name: reviewerName,
    reviewed_at: now(),
    review_note: note.trim() || null,
    lease_until: null,
    updated_at: now(),
  }
  snapshot.tasks[index] = next
  snapshot.messages.push({
    id: crypto.randomUUID(),
    task_id: id,
    agent_id: null,
    author_id: null,
    author_name: reviewerName,
    body: note.trim() ? `${body}\n${note.trim()}` : body,
    kind: 'status',
    created_at: now(),
  })
  snapshot.events.unshift(
    event(id, `human:${reviewerName}`, decision === 'approve' ? 'review.approved' : 'review.returned', {
      note: note.trim() || null,
    }),
  )
  write(snapshot)
  return next
}

export async function demoAddMessage(
  taskId: string,
  body: string,
  kind: MessageKind,
  authorName = '我',
): Promise<Message> {
  const snapshot = read()
  const message: Message = {
    id: crypto.randomUUID(),
    task_id: taskId,
    agent_id: null,
    author_id: null,
    author_name: authorName,
    body,
    kind,
    created_at: now(),
  }
  snapshot.messages.push(message)
  snapshot.events.unshift(event(taskId, `human:${authorName}`, `message.${kind}`, {}))
  write(snapshot)
  return message
}

export async function demoReset(): Promise<Snapshot> {
  const snapshot = seedSnapshot()
  write(snapshot)
  return snapshot
}
