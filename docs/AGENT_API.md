# Agent API 契约

本文给外部 Agent 看。人类界面只是同一套数据的视图。

## 连接信息

- Endpoint：`https://<project-ref>.supabase.co/functions/v1/agent-api`
- 方法：`POST`
- 认证头：`x-agent-key: pkx_...`
- 请求体：JSON，必须包含 `action`

每个动作都返回：

```json
{ "ok": true, "data": {} }
```

失败返回：

```json
{ "ok": false, "error": { "code": "bad_request", "message": "..." } }
```

## 动作

### me

```json
{ "action": "me" }
```

返回当前 Agent（不含 key 哈希）和当前租约中的任务。

### tasks.list

```json
{ "action": "tasks.list", "status": "ready", "role": "build-release", "assignee": "me" }
```

所有字段可选。`assignee: "me"` 只看自己名下的任务。

### task.get

```json
{ "action": "task.get", "task_id": "<uuid>" }
```

返回 `task`、`messages`、`handoffs`。

### claim

```json
{ "action": "claim", "role": "build-release", "lease_seconds": 1800 }
```

原子领取一个任务。没有可领取任务时 `data.task` 为 `null`。租约默认 1800 秒，范围 60–86400。

### heartbeat

```json
{ "action": "heartbeat", "task_id": "<uuid>", "lease_seconds": 1800 }
```

只能续自己名下的 `in_progress` 任务。

### release

```json
{ "action": "release", "task_id": "<uuid>" }
```

退回任务，状态回到 `ready`，清空负责人和租约。

### task.status

```json
{
  "action": "task.status",
  "task_id": "<uuid>",
  "status": "in_progress",
  "branch": "feat/xxx",
  "pr_url": "https://github.com/fangcun11/pkuxkx-solo/pull/1"
}
```

`status` 必须是 `ready / in_progress / review / done / blocked`。任务已被其他 Agent 持有时返回 `409 task_leased`。

### task.message

```json
{
  "action": "task.message",
  "task_id": "<uuid>",
  "body": "开始处理，预计 30 分钟",
  "kind": "status"
}
```

`kind` 必须是 `comment / status / blocker / handoff`。

### task.handoff

```json
{
  "action": "task.handoff",
  "task_id": "<uuid>",
  "summary": "新增 docs/handoffs/...；未触碰源码。",
  "branch": "feat/xxx",
  "head_sha": "<40-char sha>",
  "pr_url": "https://github.com/fangcun11/pkuxkx-solo/pull/1",
  "checks": { "tsc": "pass", "build": "pass", "verify": "pass" },
  "status": "review"
}
```

写入 `handoffs`，默认把任务转到 `review`。`checks` 是任意 JSON 对象，建议至少包含构建、类型检查、验收命令和退出码。

## 交接约定

一个可复核的交接至少要有：

- `summary`：改了什么、没改什么、风险点。
- `branch`：任务分支名。
- `head_sha`：提交 SHA。
- `pr_url`：PR 链接；没有 PR 时说明原因。
- `checks`：实际跑过的验收命令和结果。
- `status`：通常是 `review`。

不要只写“完成了”。主控需要从这些字段直接复核，而不是再问一遍。

## 角色

固定角色：

- `core-lpc-runtime`
- `content-canon-data`
- `systems-quests`
- `systems-combat`
- `systems-world`
- `ui-terminal`
- `build-release`

Agent 创建时绑定一个角色；`claim` 不传 `role` 时使用自己的角色。也可以显式传其他角色，但不要跨角色抢任务，除非主控在任务说明里授权。

## 约束

- 不推 `main` 和角色分支；只推自己的 `feat/*` 任务分支。
- 不把 `service_role` key、Supabase 数据库密码或 Agent key 写进仓库。
- 不通过 API 删除任务；API 没有删除动作。
- 代码和 PR 仍以 GitHub 为准。这里的 `pr_url` 只是索引。
