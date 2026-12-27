# Slip (v0.1.0)

**Slip** 是一款极简现代风格的桌面纸张便签与待办面板，支持多端同步（Windows / Mac / 手机 PWA）以及 AI Agent 原生调用（CLI + MCP）。

## 核心特性
- **单张主纸张 + 分页分类**：Markdown 自由文本与复选框待办混排，支持极简现代（默认）、暖白纸张、暗夜磨砂三套主题切换。
- **桌面贴纸体验**：开机自动启动、自由缩放大小、默认贴在桌面底层（支持一键置顶）、**卷起纸张式折叠**、最小化至系统托盘。
- **Google 全家桶同步**：
  - **Google Drive**：多端双向合并同步（分页级 LWW 合并，不互相覆盖）。
  - **Google Tasks**：待办复选框按分页双向同步。
  - **Google Calendar**：带日期时间的待办双向同步（推送带时间待办 + 拉取未来 7 天日程到「日程」分页）。
- **手机端 PWA**：与桌面端共用同一套 React 前端，支持一键部署到 GitHub Pages 并添加到手机主屏幕。
- **Agent 友好（CLI + MCP + Skill）**：
  - 支持批量写入（`slip batch` / `slip_batch_write`），一次落盘 10+ 条任务并热刷新/展开高亮桌面纸张；
  - 附带 `SKILL.md`，让你的 Agent 轻松把语音口述或长对话拆解整理进 Slip。

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 构建全部包（core / web / desktop / cli / mcp）
npm run build

# 3. 启动桌面端
npm run dev:desktop

# 4. 体验 CLI
node apps/cli/dist/index.js tabs
node apps/cli/dist/index.js --help
```

## 接入 MCP Server
在你的 AI 客户端（Antigravity / Claude Desktop / Cursor 等）MCP 配置中添加：

```json
{
  "mcpServers": {
    "slip": {
      "command": "node",
      "args": ["<你的路径>/slip/apps/mcp/dist/index.js"]
    }
  }
}
```

## Google 同步配置
请参考 [docs/google-oauth-setup.md](./docs/google-oauth-setup.md)。
