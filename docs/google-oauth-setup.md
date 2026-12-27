# Google Drive / Tasks / Calendar 同步配置指南（免费，约 5 分钟）

Slip 直接通过你自己的 Google Cloud OAuth Client ID 连接 Google API，**不经过任何第三方服务器**，完全免费且隐私可控。

> **关于账号数量**：在 Google Cloud 的「测试模式（Testing）」下完全免费，最多可添加 **100 个** Google 账号邮箱（自己多账号或给亲友用都足够）。

---

## 第一步：创建 Google Cloud 项目
1. 打开 [Google Cloud Console](https://console.cloud.google.com/) 并登录你的 Google 账号。
2. 点击顶部项目下拉框 -> **新建项目（New Project）**，名称填 `Slip`，点击创建。
3. 创建完成后，确保顶部已切换到 `Slip` 项目。

## 第二步：启用 3 个 API
在左侧菜单进入 **API 和服务 -> 库（APIs & Services -> Library）**，依次搜索并点击 **启用（Enable）**：
1. **Google Drive API**（必需，用于多端同步纸张数据）
2. **Google Tasks API**（可选，用于与 Google 待办事项双向同步）
3. **Google Calendar API**（可选，用于与 Google 日历日程双向同步）

## 第三步：配置 OAuth 同意屏幕
1. 进入 **API 和服务 -> OAuth 同意屏幕（OAuth consent screen）**（或新版 **Google Auth Platform**）。
2. 选择 **外部（External）**，点击创建。
3. 填写应用名称 `Slip`、用户支持邮箱和开发者联系邮箱（都填你自己的邮箱即可），一路保存继续。
4. 在 **测试用户（Test users）** 页面，点击 **ADD USERS**，把你要使用的 Google 邮箱加进去（最多可加 100 个）。

## 第四步：创建 OAuth Client ID
1. 进入 **API 和服务 -> 凭据（Credentials）** -> 点击顶部 **创建凭据（Create Credentials）** -> 选择 **OAuth 客户端 ID（OAuth client ID）**。
2. 应用类型选择 **Web 应用（Web application）**，名称填 `Slip Web & Desktop`。
3. 在 **已获授权的 JavaScript 来源（Authorized JavaScript origins）** 添加：
   - `http://127.0.0.1:47822`
   - `https://<你的GitHub用户名>.github.io`
4. 在 **已获授权的重定向 URI（Authorized redirect URIs）** 添加：
   - `http://127.0.0.1:47822/callback`（用于桌面端登录回调）
   - `https://<你的GitHub用户名>.github.io/slip/`（用于手机 PWA 登录回调）
5. 点击创建，复制生成的 **客户端 ID（形如 `xxxx.apps.googleusercontent.com`）**。

## 第五步：在 Slip 中登录
1. 打开 Slip（桌面端或手机 PWA）-> 点击右上角齿轮 **设置**。
2. 粘贴刚才复制的 **Client ID**。
3. 按需勾选 **Google Tasks 双向同步** 和 **Google Calendar 双向同步**。
4. 点击 **登录 / 刷新授权**，在浏览器中完成授权即可！

> **提示**：带日期时间的待办（如 `2026-12-28 15:00 项目评审`）会自动推送到 Google Calendar，同时未来 7 天的日历事件会自动拉取到「日程」分页。
