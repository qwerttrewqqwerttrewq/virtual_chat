# 虚拟人物对话 App

一个基于 Cloudflare Workers 和 Pages 构建的虚拟人物对话应用，集成通义千问大模型，支持多角色对话、流式输出、会话管理等功能。

## 特性

- **多角色系统** - 支持动态创建、编辑、删除虚拟角色，每个角色独立的性格设定
- **流式对话** - 实时流式输出，类似 ChatGPT 的打字机效果
- **会话管理** - 支持多轮对话上下文维护、历史记录保存、会话搜索
- **Token 统计** - 实时显示每次对话的 Token 使用量（prompt/completion/total）
- **Markdown 渲染** - 支持 Markdown 格式渲染，代码高亮显示和一键复制
- **D1 数据库** - 使用 Cloudflare D1 持久化存储角色、会话和消息
- **精美 UI** - 现代化界面设计，响应式布局，支持代码块语法高亮
- **高性能** - 基于 Cloudflare 边缘计算，全球低延迟
- **安全可靠** - 输入验证、错误处理、自动清理空会话

## 项目架构

```
cloudflare/
├── src/                        # 后端 Workers 代码
│   ├── index.ts               # 主入口和路由
│   ├── types.ts               # TypeScript 类型定义
│   ├── role-manager.ts        # 内存角色管理（降级方案）
│   ├── d1-character-manager.ts # D1 角色管理模块
│   ├── session-manager.ts     # 内存会话管理（降级方案）
│   ├── d1-session-manager.ts  # D1 会话管理模块
│   ├── qwen-client.ts         # 通义千问 API 客户端
│   ├── message-processor.ts   # 消息处理和上下文管理
│   └── logger.ts              # 日志和性能监控
│
├── frontend/                  # 前端 Pages 代码
│   ├── index.html            # 主页面（含样式）
│   ├── src/
│   │   └── main.js           # 前端逻辑（含Markdown渲染）
│   ├── public/
│   ├── package.json
│   └── vite.config.js
│
├── schema.sql                # D1 数据库表结构
├── wrangler.toml             # Workers 配置
├── package.json              # 项目依赖
└── tsconfig.json             # TypeScript 配置
```

## 快速开始

### 前置要求

- Node.js 18+
- npm 或 yarn
- Cloudflare 账号
- 通义千问 API Key

### 安装依赖

```bash
# 安装后端依赖
npm install

# 安装前端依赖
cd frontend
npm install
cd ..
```

### 配置环境变量

创建 `.dev.vars` 文件（用于本地开发）：

```bash
# 如果没有示例文件，直接创建 .dev.vars
touch .dev.vars
```

编辑 `.dev.vars`，填入你的通义千问 API Key：

```
QWEN_API_KEY=your-actual-api-key-here
```

### 初始化本地数据库

```bash
# 创建本地 D1 数据库
npx wrangler d1 create chat-db --local

# 执行数据库表结构
npx wrangler d1 execute chat-db --local --file=./schema.sql
```

### 本地开发

1. 启动后端 Workers：

```bash
npm run dev
```

后端将运行在 `http://localhost:8787`

2. 启动前端开发服务器（新开一个终端）：

```bash
npm run dev:frontend
```

前端将运行在 `http://localhost:3000`

3. 打开浏览器访问 `http://localhost:3000`

## 部署

### 部署后端 Workers

1. 登录 Cloudflare：

```bash
npx wrangler login
```

2. 创建生产环境 D1 数据库：

```bash
# 创建数据库
npx wrangler d1 create chat-db

# 记下返回的 database_id，更新到 wrangler.toml 中的 [[d1_databases]] 部分

# 执行表结构
npx wrangler d1 execute chat-db --remote --file=./schema.sql
```

3. 设置生产环境的 API Key：

```bash
npx wrangler secret put QWEN_API_KEY
```

输入你的通义千问 API Key

4. 部署 Workers：

```bash
npm run deploy
# 或
npx wrangler deploy
```

部署成功后，记下 Workers 的 URL（如 `https://your-worker.your-subdomain.workers.dev`）

### 部署前端 Pages

1. 构建前端：

```bash
cd frontend
npm run build
```

2. 部署到 Cloudflare Pages：

```bash
npx wrangler pages deploy dist --project-name=virtual-character-chat
```

3. 配置自定义域名（可选）：

- 为 Worker 绑定自定义域名（如 `api.yourdomain.com`）
- 为 Pages 绑定自定义域名（如 `app.yourdomain.com`）
- 前端使用相对路径 `/api`，配置 Cloudflare 路由规则转发到 Worker

## 使用说明

### 基本使用

1. **选择角色** - 从左侧角色列表中选择一个虚拟角色开始对话
2. **管理角色** - 点击"角色管理"按钮可以添加、编辑、删除角色
3. **开始对话** - 在输入框中输入消息，点击发送或按回车
4. **查看回复** - 角色会以流式输出的方式回复，支持 Markdown 格式和代码高亮
5. **复制代码** - 代码块右上角有复制按钮，点击即可复制代码
6. **查看历史** - 右侧显示历史会话列表，支持搜索和删除
7. **Token 统计** - 每次对话后会显示 Token 使用量（prompt/completion/total）
8. **新建会话** - 点击"新建对话"开始新的会话，空会话会自动清理

### API 接口

后端提供以下 REST API：

#### 角色管理
- `GET /api/roles` - 获取所有角色列表
- `POST /api/roles` - 创建新角色
  ```json
  {
    "name": "角色名称",
    "description": "角色描述",
    "avatar": "Avatar",
    "systemPrompt": "你是一个..."
  }
  ```
- `PUT /api/roles/:id` - 更新角色信息
- `DELETE /api/roles/:id` - 删除角色

#### 会话管理
- `POST /api/session/create` - 创建新会话
  ```json
  {
    "characterId": "character-id"
  }
  ```
- `GET /api/session/history` - 获取历史会话列表
- `GET /api/session/search?q=keyword` - 搜索会话（按消息内容）
- `GET /api/session/:id` - 获取会话详情（含所有消息）
- `DELETE /api/session/:id` - 删除指定会话
- `POST /api/session/clear` - 清空当前会话消息（保留会话）
  ```json
  {
    "sessionId": "session-id"
  }
  ```

#### 对话接口
- `POST /api/chat` - 发送消息（支持 SSE 流式输出）
  ```json
  {
    "sessionId": "session-id",
    "message": "用户消息"
  }
  ```
  响应格式（SSE 流）：
  ```
  data: {"type":"metadata","data":{"contextTurns":5,"truncated":false}}
  data: {"type":"chunk","data":{"text":"回复内容"}}
  data: {"type":"done","data":{"responseTime":1234,"usage":{"prompt_tokens":100,"completion_tokens":50,"total_tokens":150}}}
  ```

#### 系统接口
- `GET /api/health` - 健康检查
- `OPTIONS /api/*` - CORS 预检请求

### 自定义角色

可以通过前端界面的"角色管理"功能添加角色，也可以直接在数据库中操作：

1. **通过界面添加**（推荐）：
   - 点击左侧"角色管理"按钮
   - 填写角色名称、描述、头像（Emoji）和系统提示词
   - 保存后即可使用

2. **通过 API 添加**：
```bash
curl -X POST https://your-worker.workers.dev/api/roles \
  -H "Content-Type: application/json" \
  -d '{
    "name": "编程助手",
    "description": "专业的编程指导专家",
    "avatar": "Avatar",
    "systemPrompt": "你是一个专业的编程助手，擅长各种编程语言..."
  }'
```

3. **直接操作数据库**：
```bash
# 在生产环境插入角色
npx wrangler d1 execute chat-db --remote \
  --command="INSERT INTO characters (id, name, description, avatar, system_prompt, created_at, updated_at) VALUES ('custom-id', '角色名', '描述', 'Avatar', '系统提示词', datetime('now'), datetime('now'));"
```

## 配置说明

在 `src/types.ts` 中的 `CONFIG` 对象可以调整以下参数：

- `MAX_CONTEXT_TURNS` - 最大上下文轮数（默认 10）
- `MAX_TOKENS` - 最大 token 数量（默认 2000）
- `TEMPERATURE` - 温度参数（默认 0.8）
- `REQUEST_TIMEOUT` - 请求超时时间（默认 30 秒）
- `MAX_RETRIES` - 最大重试次数（默认 3）

## 高级功能

### 数据库架构

项目使用 Cloudflare D1（SQLite）存储数据，包含三张表：

1. **characters（角色表）**
   - id: TEXT PRIMARY KEY
   - name: TEXT NOT NULL（角色名称）
   - description: TEXT NOT NULL（角色描述）
   - avatar: TEXT NOT NULL（头像 Emoji）
   - system_prompt: TEXT NOT NULL（系统提示词）
   - created_at: INTEGER（创建时间戳）
   - updated_at: INTEGER（更新时间戳）

2. **sessions（会话表）**
   - id: TEXT PRIMARY KEY
   - character_id: TEXT（关联角色 ID，外键）
   - created_at: INTEGER（创建时间戳）
   - updated_at: INTEGER（更新时间戳）

3. **messages（消息表）**
   - id: INTEGER PRIMARY KEY AUTOINCREMENT
   - session_id: TEXT（关联会话 ID，外键，级联删除）
   - role: TEXT（user/assistant/system）
   - content: TEXT（消息内容）
   - created_at: INTEGER（创建时间戳）

**索引优化：**
- idx_sessions_updated_at: 加速会话列表查询
- idx_messages_session_id: 加速消息查询
- idx_messages_created_at: 加速时间排序

### 消息搜索

支持全局搜索历史对话内容：

```bash
# 搜索包含关键字的会话
GET /api/session/search?q=关键字
```

搜索功能特点：
- 使用 SQL LIKE 模糊匹配
- 搜索消息内容（user 和 assistant）
- 按会话更新时间倒序返回
- 防抖处理（前端延迟 500ms）

### 监控和日志

项目内置日志系统，所有请求都会记录：

- 请求时间和响应时间
- 角色 ID 和会话 ID
- 上下文轮数和截断状态
- 错误和异常信息

在 Cloudflare Dashboard 的 Workers 页面可以查看实时日志。

## 技术栈

**后端：**
- Cloudflare Workers - 边缘计算平台
- Cloudflare D1 - 分布式 SQLite 数据库
- TypeScript - 类型安全的 JavaScript
- 通义千问 API - 阿里云大语言模型（兼容 OpenAI SDK）

**前端：**
- Vite - 现代化构建工具
- Vanilla JavaScript - 原生 JS，轻量级
- Marked - Markdown 解析器
- Highlight.js - 代码语法高亮
- Server-Sent Events (SSE) - 流式数据传输

**存储和部署：**
- Cloudflare D1 Database - 持久化存储
- Cloudflare Pages - 静态网站托管
- Wrangler CLI - Cloudflare 开发工具

## 开发指南

### 项目结构说明

**核心模块：**
- `d1-character-manager.ts` - D1 角色 CRUD 操作
- `d1-session-manager.ts` - D1 会话和消息管理
- `qwen-client.ts` - Qwen API 客户端（流式+Token统计）
- `message-processor.ts` - 上下文处理和截断策略
- `logger.ts` - 日志记录和性能监控

**降级方案：**
- `role-manager.ts` - 内存角色管理（无 D1 时使用）
- `session-manager.ts` - 内存会话管理（无 D1 时使用）

### 添加新 API 路由

在 `src/index.ts` 的 `handleRequest` 函数中添加新路由：

```typescript
if (path === '/api/your-route' && method === 'POST') {
  return handleYourRoute(request, env);
}
```

### 修改前端样式

所有样式都在 `frontend/index.html` 的 `<style>` 标签中，包括：
- 基础布局样式
- Markdown 渲染样式
- 代码高亮主题（Atom One Dark）
- 复制按钮样式
- 响应式设计

### 前端依赖

```json
{
  "dependencies": {
    "marked": "^11.0.0",        // Markdown 解析
    "highlight.js": "^11.9.0"    // 代码高亮
  }
}
```

### 调试技巧

1. **查看 Workers 实时日志：**
```bash
npx wrangler tail
```

2. **查看 D1 数据库内容：**
```bash
# 本地数据库
npx wrangler d1 execute chat-db --local --command="SELECT * FROM characters;"

# 生产数据库
npx wrangler d1 execute chat-db --remote --command="SELECT * FROM sessions ORDER BY updated_at DESC LIMIT 10;"
```

3. **使用浏览器开发者工具：**
   - Network 标签查看 API 请求
   - Console 查看前端日志
   - Application 标签查看存储状态

4. **测试 SSE 流式输出：**
```bash
curl -N -X POST https://your-worker.workers.dev/api/chat \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"session-id","message":"Hello"}'
```

## 故障排除

**问题：Workers 部署失败**
- 检查 `wrangler.toml` 配置是否正确
- 确认已登录 Cloudflare 账号：`npx wrangler whoami`
- 检查 D1 数据库绑定是否正确
- 查看错误信息，可能是依赖或配置问题

**问题：D1 数据库连接失败**
- 确认 `wrangler.toml` 中的 `database_id` 正确
- 检查是否已执行 `schema.sql` 创建表结构
- 本地开发需要使用 `--local` 参数
- 生产环境需要使用 `--remote` 参数

**问题：前端无法连接后端**
- 检查 CORS 配置（已默认配置 `*`）
- 确认 Workers URL 正确
- 检查浏览器控制台的网络请求和错误信息
- 验证前端 `API_BASE` 路径配置

**问题：通义千问 API 调用失败**
- 确认 API Key 是否正确设置：`npx wrangler secret list`
- 检查账户余额和 API 配额
- 查看 Workers 日志中的 API 返回错误信息
- 验证 API 端点 URL 是否正确

**问题：流式输出中断**
- 检查网络连接稳定性
- 查看 Workers 日志中的超时信息
- 增大 `REQUEST_TIMEOUT` 配置（默认 30 秒）
- 检查前端 SSE 事件监听是否正确

**问题：Token 统计不显示**
- 确认 Qwen API 返回了 `usage` 字段
- 查看浏览器控制台是否有 JavaScript 错误
- 检查前端是否正确接收到 `done` 事件
- 验证 `updateTokenUsage` 函数是否被调用

**问题：代码高亮不工作**
- 确认已安装 `marked` 和 `highlight.js` 依赖
- 检查 CDN 链接是否可访问（highlight.js CSS）
- 验证前端构建是否包含这些库
- 查看浏览器控制台是否有加载错误

**问题：历史搜索功能异常**
- 检查 D1 数据库中的 messages 表是否有数据
- 验证 SQL 查询语法是否正确
- 查看 Workers 日志中的数据库错误
- 确认搜索关键字是否正确编码

## 许可证

MIT License

