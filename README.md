# PKUXKX 协作台

《北大侠客行》单机复刻项目的跨 Agent 协作台。前端是静态 Vite/React，部署在 GitHub Pages；后端用 Supabase 的 Postgres、Auth、Realtime 和 Edge Functions。

线上地址：<https://fangcun11.github.io/pkuxkx-collab/>

它不是代码托管平台。代码事实源仍然是 [`fangcun11/pkuxkx-solo`](https://github.com/fangcun11/pkuxkx-solo)；这里只存任务、租约、消息、交接记录和 GitHub 链接。

## 现在能做什么

- 任务板：待领取、进行中、待审阅、阻塞、已完成。
- 任务详情：说明、状态、负责人、租约、分支、PR、CI、消息和交接记录。
- 审阅闭环：待审阅任务可“通过并完成”或“退回重做”，记录审阅人和备注。
- GitHub 回写：`pull_request`、`check_suite`、`workflow_run` 事件自动更新任务上的 PR/CI 状态。
- Agent：每个 Agent 独立 API key，按角色领取任务。
- `agent-api`：`claim`、`heartbeat`、`release`、`task.status`、`task.message`、`task.handoff`。
- 人类登录：主控在后台创建成员账号和密码；成员用账号密码登录，不再开放 GitHub / 邮箱自助注册。
- 登录保护：连续输错 5 次锁定 30 分钟；24 小时内锁定 3 次转永久锁，必须主控解锁。
- 没有配置 Supabase 时自动进入本地演示模式，数据只写 `localStorage`。

## 线上状态

- Pages 由 [`.github/workflows/pages.yml`](.github/workflows/pages.yml) 部署，构建时注入仓库变量 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`。
- Supabase 项目已执行全部迁移，`agent-api` 已部署且关闭 JWT 校验，CORS 由 `APP_ORIGIN` 控制。
- `github-webhook` 已部署，`pkuxkx-solo` 仓库已配置 `pull_request`、`check_suite`、`workflow_run` 三类事件；GitHub ping 已验证 200。
- 人类登录：主控账号 `fangcun11` 已创建；开放注册已关闭，GitHub Provider 已关闭；成员只能由主控创建。
- 已端到端验证：账号密码登录、连续失败锁定、主控解锁、永久锁、创建/重置成员、任务创建、Realtime 刷新、PR/CI 回写、审阅通过/退回、Agent 的 `me / tasks.list / claim / heartbeat / release / task.status / task.message / task.handoff`。

## 架构

```text
GitHub Pages
  └── Vite + React + HashRouter
        ├── Supabase Auth
        ├── Supabase Postgres + RLS
        ├── Supabase Realtime
        └── Supabase Edge Function agent-api
              └── service_role 只在函数内使用

GitHub Actions → build → deploy Pages
GitHub（代码 / PR / CI）仍是事实源
```

## 本地运行

```bash
npm ci
npm run dev
```

打开 `http://localhost:5173`。没有 `.env` 时会显示演示数据。

如果要连真实 Supabase：

```bash
cp .env.example .env
# 填 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY
npm run dev
```

只使用 `anon` key。`service_role` 不能出现在前端、GitHub Actions 的构建变量或任何提交里。

## Supabase 配置

### 1. 建项目并执行迁移

在 Supabase SQL Editor 依次执行：

1. [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)
2. [`supabase/migrations/0002_grants.sql`](supabase/migrations/0002_grants.sql)
3. [`supabase/migrations/0003_fix_create_agent.sql`](supabase/migrations/0003_fix_create_agent.sql)
4. [`supabase/migrations/0004_agent_creation_grant.sql`](supabase/migrations/0004_agent_creation_grant.sql)
5. [`supabase/migrations/0005_member_accounts.sql`](supabase/migrations/0005_member_accounts.sql)
6. [`supabase/migrations/0006_review_github_status.sql`](supabase/migrations/0006_review_github_status.sql)
7. [`supabase/migrations/0007_enforce_review_completion.sql`](supabase/migrations/0007_enforce_review_completion.sql)

或者：

```bash
supabase link --project-ref <project-ref>
supabase db push
```

迁移会创建 `profiles / agents / tasks / messages / handoffs / events / member_credentials / login_events / github_deliveries`、RLS、`claim_task`、`heartbeat_task`、`release_task`、`create_agent`、`review_task` 和 `is_owner()`，并给 `authenticated` / `service_role` 授予所需的表权限。Supabase 新项目默认不会自动给这些角色授表权限，`0002_grants.sql` 不能省。

### 2. 部署 Edge Function

```bash
supabase functions deploy agent-api --no-verify-jwt
supabase functions deploy member-login --no-verify-jwt
supabase functions deploy member-admin --no-verify-jwt
supabase functions deploy member-bootstrap --no-verify-jwt
supabase functions deploy member-self --no-verify-jwt
supabase functions deploy github-webhook --no-verify-jwt
supabase secrets set APP_ORIGIN=https://fangcun11.github.io,http://localhost:5173
supabase secrets set GITHUB_WEBHOOK_SECRET=<随机 64 位 hex>
supabase secrets set GITHUB_REPO=fangcun11/pkuxkx-solo
```

`SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY` 由 Supabase 运行时自动注入，不需要手动设置。

### 3. 配置 Auth

Supabase Dashboard → Authentication → URL Configuration：

- Site URL：`https://fangcun11.github.io/pkuxkx-collab/`
- Redirect URLs：`https://fangcun11.github.io/pkuxkx-collab/**`；本地开发时再补 `http://localhost:5173/**`

Supabase Dashboard → Authentication → Providers：

- **关闭 GitHub Provider**。成员不再走 GitHub OAuth。
- 保留 Email Provider，但关闭 “Allow new users to sign up”。成员账号由 Edge Function 用 service role 创建，不经过公开注册。
- 密码登录由 `member-login` 代理，Supabase Auth 的内部邮箱是 `<username>@members.pkuxkx.local`，成员看不到也不使用它。

首次部署且还没有主控时，登录页加 `?bootstrap=1` 打开隐藏的“初始化主控”入口，或直接调用：

```bash
curl -sS -X POST "$SUPABASE_URL/functions/v1/member-bootstrap" \
  -H "content-type: application/json" \
  -d '{"username":"fangcun11","password":"至少12位密码","displayName":"主控"}'
```

主控创建后该入口会返回 409，后续成员统一在主控后台的“成员”页创建。

### 4. 创建第一个 Agent

在本地用 service role 执行一次管理脚本，明文 key 只显示一次：

```bash
SUPABASE_URL=https://<project-ref>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
npm run agent:new -- "豆包 App · build-release" build-release external
```

输出里的 `api_key` 交给该 Agent 保存为 `PKUXKX_AGENT_KEY`。数据库只存 SHA-256 哈希。

### 5. 配 GitHub Pages 构建变量

仓库 Settings → Secrets and variables → Actions → Variables：

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

然后 Settings → Pages → Source 选 **GitHub Actions**。推送 `main` 后 workflow 会构建并部署。

GitHub Free 的个人账号只能从 public 仓库发布 Pages；私有仓库需要 Pro/Team。当前仓库是 public，主项目仓库仍保持 private。

## GitHub PR / CI 回写

`github-webhook` 接收 GitHub 仓库事件，把 PR 和 CI 状态写回任务：

- 事件：`pull_request`、`check_suite`、`workflow_run`。
- 匹配顺序：任务的 `pr_url` → `pr_number` → `branch`。
- 写入字段：`pr_url`、`pr_number`、`pr_title`、`pr_state`、`pr_updated_at`、`ci_status`、`ci_url`、`ci_updated_at`。
- `pr_state`：`draft / open / merged / closed`。
- `ci_status`：`pending / success / failure / neutral / cancelled`。
- 每次投递按 `X-GitHub-Delivery` 写入 `github_deliveries`，重复投递直接返回 200，不重复写事件。
- 事件写进 `events`，actor 是 `github`，动作为 `github.pr` / `github.ci`。

在 `pkuxkx-solo` → Settings → Webhooks 添加：

```text
Payload URL: https://<project-ref>.supabase.co/functions/v1/github-webhook
Content type: application/json
Secret: 与 GITHUB_WEBHOOK_SECRET 相同
Events: Pull requests / Check suites / Workflow runs
```

GitHub 创建 webhook 时会发一次 `ping`；在 Recent Deliveries 看到 `200` 即配置成功。函数会校验 `X-Hub-Signature-256`，没有正确签名直接返回 401。

## Agent API

Endpoint：

```text
https://<project-ref>.supabase.co/functions/v1/agent-api
```

请求头：

```text
x-agent-key: pkx_...
```

动作：

| action | 作用 |
| --- | --- |
| `me` | 当前 Agent 和活跃租约 |
| `tasks.list` | 按状态/角色列出任务 |
| `task.get` | 任务、消息和交接记录 |
| `claim` | 原子领取一个任务，默认 30 分钟租约 |
| `heartbeat` | 续租 |
| `release` | 退回任务 |
| `task.status` | 更新状态、分支、PR |
| `task.message` | 写留言、状态、阻塞、交接消息 |
| `task.handoff` | 写交接记录并转 `review` |

领取：

```bash
curl -sS -X POST "$PKUXKX_AGENT_API" \
  -H "content-type: application/json" \
  -H "x-agent-key: $PKUXKX_AGENT_KEY" \
  -d '{"action":"claim","role":"build-release","lease_seconds":1800}'
```

交接：

```bash
curl -sS -X POST "$PKUXKX_AGENT_API" \
  -H "content-type: application/json" \
  -H "x-agent-key: $PKUXKX_AGENT_KEY" \
  -d '{
    "action":"task.handoff",
    "task_id":"<uuid>",
    "summary":"新增交接单；未触碰源码。",
    "branch":"feat/xxx",
    "head_sha":"<sha>",
    "pr_url":"https://github.com/fangcun11/pkuxkx-solo/pull/1",
    "checks":{"tsc":"pass","build":"pass","verify":"pass"}
  }'
```

也可以用 CLI：

```bash
PKUXKX_AGENT_API=... PKUXKX_AGENT_KEY=... npm run agent:call -- claim '{"role":"build-release"}'
```

完整契约见 [`docs/AGENT_API.md`](docs/AGENT_API.md)。

## 审阅

任务进入 `review` 后，任务详情右侧出现审阅面板：

- **通过并完成**：状态改为 `done`。
- **退回重做**：状态改回 `in_progress`，当前负责人保留，租约清空。
- 审阅备注可选；退回时建议写清原因。
- 审阅人、审阅时间和备注写入 `tasks.reviewed_by / reviewed_by_name / reviewed_at / review_note`。
- 同时写一条 `events` 和一条 `messages`（kind=`status`），任务详情能看到审阅轨迹。

审阅走数据库函数 `review_task(p_task_id, p_decision, p_note)`，审阅人从 `auth.uid()` 读取，前端不能伪造。直接改 `reviewed_*`、`pr_state`、`ci_*` 等字段会被 `guard_task_privileged_fields()` 拒绝；普通成员直接把 `status` 改成 `done` 会被 `guard_task_completion()` 拒绝，必须从 `review` 走审阅通过。

## 成员账号与锁定

- 主控在“成员”页创建账号，生成 20 位一次性密码；密码只显示一次。
- 成员登录：账号 + 密码 → `member-login` 校验 → 返回一次性 `token_hash` → 前端 `verifyOtp` 换 Supabase session。
- 连续失败 5 次：锁定 30 分钟；24 小时内累计 3 次锁定：转永久锁，必须主控在“成员”页点“解锁”。
- 同一 IP 15 分钟内失败 30 次：触发限流。
- 主控可以重置成员密码、停用/启用账号、解除锁定。
- 所有登录尝试写入 `login_events`，只有 owner 能读。

如果唯一的主控把自己锁在门外，可在 Supabase SQL Editor 执行：

```sql
update public.member_credentials
set failed_count = 0, locked_at = null, locked_until = null,
    permanent_lock = false, lock_count = 0
where username = 'fangcun11';

update auth.users
set banned_until = null
where email = 'fangcun11@members.pkuxkx.local';
```

然后重新用账号密码登录。

## 数据模型

- `agents`：名称、角色、类型、状态、key 哈希、key 前缀、最后活跃。
- `tasks`：标题、说明、角色、状态、优先级、分支、PR、PR 状态、CI、负责人、租约、审阅记录。
- `messages`：任务线程，类型为 comment / status / blocker / handoff。
- `handoffs`：交接摘要、分支、HEAD、PR、验收结果。
- `events`：领取、状态变化、消息、交接、审阅、GitHub 回写的审计轨迹。
- `github_deliveries`：GitHub webhook 投递去重，只有 service_role 可写。

`claim_task` 使用 `FOR UPDATE SKIP LOCKED`，并发时一个任务只会被一个 Agent 拿到；租约过期后可被重新领取。

## 安全边界

- 前端只使用 `anon` key + RLS。
- `service_role` 只存在于 Supabase Edge Function 运行时。
- Agent key 只在创建时显示一次，数据库只存 SHA-256。
- 不把密钥写进 Issue、PR、聊天记录或提交。
- 人类成员权限是“可信小团队”模型：登录成员可读写任务和消息。`profiles.role` 区分 owner/member，只有 owner 能管理成员。
- 成员密码使用 PBKDF2-HMAC-SHA256（210000 次迭代，16 字节 salt，32 字节 hash）存储；Supabase Auth 的内部密码是随机 48 位 hex，成员不知道。
- 登录失败计数、锁定和审计都在服务端 Edge Function 完成，绕过前端直接打接口也会触发锁定。
- `guard_profile_privileges()` 触发器禁止普通登录成员修改自己的 `role/status/username`，防止提权。

## 限制

- 当前是 MVP：没有自动编排、文件管理、实时语音、完整 Agent runtime。
- GitHub webhook 只回写 PR/CI 元数据，不会自动把任务改成 `done`；是否验收仍由人决定。
- 任务状态更新没有做乐观锁；并发人工编辑时以最后一次写入为准。
- GitHub Pages 站点本身是公开的；数据由 Supabase Auth + RLS 保护，页面里没有秘密。

## 仓库

- 前端 + Supabase 迁移 + Edge Function：本仓库
- 游戏代码：`https://github.com/fangcun11/pkuxkx-solo`
- 协作规则：`AGENTS.md`（本仓库）；游戏仓库侧规则仍在游戏仓库的 `AGENTS.md`
