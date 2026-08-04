# REFUDAN

REFUDAN 是一款面向校园场景的 Agent 平台，通过 Agent-to-Agent (A2A) 模式，打造校园版AI 经验分身网络，消除各种常见校园场景下的信息不对称，如升学（保研、申请）、就业、赛事组队等。核心痛点: 传统校园社交模式响应率低、信息重复率高，优秀学长姐被重复询问相同基础问题。解决方案: A2A 异步信息桥梁——通过 AI Agent 之间的先行预沟通，实现高效率经验交付。项目把“信息需求方（学弟）”与“信息提供方（学长）”拆成两类账号，先通过数字分身、路径匹配和 A2A 预沟通完成高质量过滤，再决定是否发起真人沟通。

当前仓库对应 `REFUDAN V1 内测工程`，重点覆盖以下主链路：

- 注册 / 登录：邮箱密码账号体系，角色固定为 `junior` 或 `senior`
- Agent 建档：导入 GitHub / 小红书链接，生成时间轴、技能图谱、Persona Pack
- 路径匹配：在 `Agent Plaza` 中按轨迹相似度、关键词、完成度、评分等推荐学长
- A2A 交互：学弟批量发起 Agent-to-Agent 预沟通
- 真人引荐：学长批准后才解锁联系方式
- 管理视图：学校统计页、审计中心、种子学长导入

## 当前技术栈

- 前端：`Next.js 15` + `React 19` + `TypeScript`
- UI：`shadcn/ui` 风格组件 + 手动 `light/dark` 主题
- 数据层：`MySQL 8` + `mysql2` + `drizzle-orm`
- 采集层：GitHub Python collector + 小红书 legacy pipeline 兼容桥接
- Persona：默认 `local provider`，可选 `remote provider`

## 当前页面结构

### 营销页 / 入口页

- `/`
- `/junior`
- `/senior`
- `/login`
- `/register?role=junior|senior`

### 工作台

- `/workspace`
- `/workspace/studio`
- `/workspace/studio/profile`
- `/workspace/studio/sources`
- `/workspace/studio/builds`
- `/workspace/studio/insights`
- `/workspace/studio/persona`
- `/workspace/studio/privacy`
- `/workspace/studio/versions`
- `/workspace/plaza`
- `/workspace/plaza/[seniorId]`
- `/workspace/plaza/launch`
- `/workspace/a2a`
- `/workspace/a2a/[sessionId]`
- `/workspace/inbox`
- `/workspace/inbox/approved`
- `/workspace/inbox/archive`
- `/workspace/admin/school-metrics`
- `/workspace/admin/audit-center`

旧路径仍保留永久跳转：

- `/agent-studio -> /workspace/studio`
- `/agent-plaza -> /workspace/plaza`
- `/a2a -> /workspace/a2a`
- `/senior-inbox -> /workspace/inbox`

## 账号与角色规则

- 注册字段固定为：`email`、`password`、`displayName`、`role`
- 一个账号只能对应一种角色
- 注册后不能在前端切换学长 / 学弟身份
- 未登录访问 `/workspace/*` 会跳转到 `/login`
- 学弟只能访问自己的工作台、Studio、Plaza、A2A
- 学长只能访问自己的工作台、Studio、Inbox、A2A、Admin

## MySQL 说明

项目主流程已经切到 MySQL，不再以旧的 file/postgres 方案作为默认运行路径。

当前会自动处理两件事：

- 如果 `DATABASE_URL` 指向的数据库不存在，应用会自动创建 `refudan`
- 首次访问业务接口时会自动建表

核心表包括：

- `refudan_users`
- `refudan_auth_sessions`
- `refudan_profiles`
- `refudan_build_jobs`
- `refudan_sessions`
- `refudan_handoff_requests`
- `refudan_ratings`
- `refudan_profile_versions`
- `refudan_audit_logs`

## 本地启动

### 1. 安装依赖

```powershell
cd D:\GitHub项目\REFUDAN
npm install
```

### 2. 配置环境变量

当前项目默认读取 `apps/web/.env`。

示例：

```env
REFUDAN_USE_PYTHON_COLLECTOR=true
REFUDAN_USE_LEGACY_PIPELINE=true
REFUDAN_PYTHON_BIN=python
REFUDAN_GITHUB_TOKEN=
REFUDAN_LEGACY_XHS_PIPELINE_DIR=D:\GitHub项目2\REFUDAN\re_fdu-main\re_fdu-main\services\profile-extraction
DATABASE_URL=mysql://root:your_mysql_password@127.0.0.1:3306/refudan
REFUDAN_PERSONA_PROVIDER=local
REFUDAN_PERSONA_API_URL=
REFUDAN_PERSONA_API_KEY=
REFUDAN_PERSONA_MODEL=
SCHOOLMATE_BROWSER_USE_CDP=true
SCHOOLMATE_CDP_ENDPOINT=http://127.0.0.1:9222
```

如果你正在使用本地 MySQL 8，确保：

- MySQL 服务已启动
- `root` 账号可用
- `DATABASE_URL` 密码正确

### 3. 启动开发环境

```powershell
npm run dev
```

默认访问：

[http://localhost:3000](http://localhost:3000)

### 4. 常用命令

```powershell
npm run dev
npm run lint
npm run build
npm run collector
```

## 数据导入与测试账号

项目保留了从旧 `.refudan-dev/store.json` 导入 MySQL 的能力。

可通过后台接口或管理页面执行：

- 初始化 schema
- 从 file store 导入到 MySQL
- 重置 MySQL 业务数据

接口：

- `POST /api/admin/persistence`

支持动作：

- `{"action":"schema"}`
- `{"action":"import"}`
- `{"action":"reset"}`

### 导入后的默认测试密码

无论是：

- 从 `.refudan-dev/store.json` 导入旧数据
- 使用种子学长导入功能批量导入学长

导入后的账号都会统一写入默认测试密码：

```text
Refudan123!
```

这主要用于本地开发和内测联调。

## Persona 是否需要调用 API

默认不需要。

项目当前默认使用：

```env
REFUDAN_PERSONA_PROVIDER=local
```

这意味着 Persona Pack 会通过本地规则和结构化蒸馏生成，不依赖外部大模型接口。

如果后续要切到远程模式，可以配置：

```env
REFUDAN_PERSONA_PROVIDER=remote
REFUDAN_PERSONA_API_URL=https://api.openai.com/v1/responses
REFUDAN_PERSONA_API_KEY=sk-...
REFUDAN_PERSONA_MODEL=gpt-4.1-mini
```

API Key 必须写在环境变量或部署密钥里，不要写进前端代码或仓库文件。

## 关键接口

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/session`
- `POST /api/agent-sources`
- `POST /api/agent-build-jobs`
- `GET /api/agent-build-jobs/:id`
- `PATCH /api/agent-profile`
- `POST /api/match/query`
- `POST /api/a2a/sessions`
- `POST /api/a2a/sessions/:id/advance`
- `POST /api/a2a/sessions/:id/briefing`
- `POST /api/handoff-requests`
- `POST /api/handoff-requests/:id/respond`
- `POST /api/ratings`
- `GET /api/admin/school-metrics`
- `GET /api/admin/audit-center`
- `POST /api/admin/seed-seniors`
- `POST /api/admin/persistence`

## 当前实现状态

目前已经完成并可运行的部分：

- 真实账号体系与角色隔离
- MySQL 主流程
- 官网 / 入口页 / 登录注册页
- 工作台主导航与 Studio 拆页
- Plaza / A2A / Inbox / Admin 基础页面
- GitHub / 小红书来源接入骨架
- A2A、handoff、rating、audit 基础闭环

## 当前仍在持续完善

- 继续把少量旧长页逻辑收口到新的 `/workspace/*` 短页
- 持续提升部分页面的中文一致性与商业化表达
- 继续增强小红书 collector 的恢复链路
- 进一步强化工作台分页体验和详情页密度控制

## 开发建议

提交前建议至少执行：

```powershell
npm run lint
npm run build
```

如果要验证 Python collector：

```powershell
python services/profile-collector/app/main.py --help
```

如果要优先保证 GitHub 建档稳定：

- 建议配置 `REFUDAN_GITHUB_TOKEN`

## 项目定位

REFUDAN 的核心不是单纯做一个聊天界面，而是构建一条完整的校园知识流转链路：

- 用户提交公开资料
- 平台构造数字分身
- 系统做路径匹配
- Agent 先进行高质量预沟通
- 最后再决定是否进入真人连接
