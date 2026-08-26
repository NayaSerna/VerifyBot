# 简易卡密生成与兑换工具

简介
- 一个开箱即用的卡密（兑换码）生成与兑换系统，使用 Node.js + Express + SQLite 实现。
- 支持通过网页生成卡密（管理端）与用户兑换（公开端）。
- 高度可配置：长度、前缀、是否一次性、到期时间、面值等都可定制。
- 两种启动方式：本地 Node.js 运行或 Docker 运行。

目录结构
- server.js          # 后端主程序
- package.json
- .env.example       # 配置示例
- Dockerfile
- docker-compose.yml
- /public
  - index.html       # 用户兑换页
  - admin.html       # 管理页（生成/查看）

先决条件
- 方法 A（推荐开发机/服务器）：安装 Node.js（>=14）与 npm。
- 方法 B（更简单，适合不会安装 Node 的用户）：安装 Docker 与 Docker Compose（可选）。

快速启动（方法 A：Node.js 本地运行）
1. 下载或复制本仓库到一个目录。
2. 在目录内创建 .env（可根据 .env.example 修改）：
   - ADMIN_PASS=你设置的管理密码（必填）
   - PORT=3000（可选）
   - SESSION_SECRET=随机字符串（可选，默认会用 ADMIN_PASS）
3. 安装依赖并启动：
   - npm install
   - npm start
4. 打开浏览器：
   - 用户兑换页: http://localhost:3000/
   - 管理页: http://localhost:3000/admin

快速启动（方法 B：Docker）
1. 安装 Docker（及 docker-compose 可选）。
2. 在目录有 Dockerfile 和 docker-compose.yml 的情况下，运行：
   - docker-compose up --build -d
3. 浏览同上（默认绑定 3000 端口）。

安全与访问控制
- 管理页用一个简单的密码登录（在 .env 中设置 ADMIN_PASS）。它通过 session 保护 API（适合内网或低风险场景）。
- 若部署到公开互联网上，务必：
  - 使用 HTTPS（反向代理如 nginx + certbot）。
  - 设置较强的 ADMIN_PASS，并考虑限制登录 IP 或添加二次认证。
  - 定期备份 `data.db` 文件（SQLite 数据库）。

自定义选项（在管理页面或请求时设置）
- count：一次生成多少张
- prefix：卡密前缀（例如 COUPON-）
- length：随机部分长度（不含前缀）
- charset：默认大写字母+数字（如需只数字或混合可改代码）
- value：卡密代表的面值或用途（字符串）
- expire_days：过期时间（单位天），0 表示永不过期
- one_time：是否一次性兑换（true/false）

导入/导出与维护
- 管理页面支持查看、导出（JSON/CSV）和清理过期/已用卡密（界面提供按钮）。
- 数据保存在项目目录下的 `data.db`（SQLite）。可直接备份或替换。

说明与后续扩展建议
- 如果你想把它部署在常见的云主机（如 阿里云/腾讯云/Heroku/Vercel 等）：
  - 若使用 Docker：直接部署容器或在云主机上运行 docker-compose。
  - 若使用 Node.js：确保安装 Node 环境并设置环境变量，然后 PM2 或 systemd 守护进程守护运行。
- 若需要更严格的权限或多用户管理，建议接入数据库用户表并用更完善的认证（OAuth / LDAP / 2FA）。
- 若要在无服务器环境运行（纯静态），需要迁移后端到云函数并改用远端 DB。

如果你同意，我接下来可以：
- 生成所有文件的源码（已包含在下面），你直接复制到对应文件即可；
- 或把这些文件打包为一个 Git 仓库/zip（如果你提供上传目标或想让我帮你推到 GitHub）。
