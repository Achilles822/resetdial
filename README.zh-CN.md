<p align="center">
  <img src="./assets/readme/hero-zh.png" width="100%" alt="ResetDial — 面向 macOS 与 Windows 的液态玻璃 AI 额度与重置表盘，支持 Antigravity、Cursor、OpenAI Codex 与 Claude Code">
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://resetdial.emptyset.site"><strong>官方站点</strong></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://github.com/Achilles822/resetdial/releases/latest"><strong>下载最新版（macOS / Windows）</strong></a>
</p>

<p align="center">
  <a href="https://github.com/Achilles822/resetdial/releases/latest"><img src="https://img.shields.io/github/v/release/Achilles822/resetdial?display_name=tag&style=flat-square&color=0071e3" alt="最新发布版本"></a>
  <img src="https://img.shields.io/badge/macOS-Universal%20(.dmg)-111827?style=flat-square&logo=apple&logoColor=white" alt="macOS 通用版">
  <img src="https://img.shields.io/badge/Windows-x64%20(.exe%20%2F%20.msi)-0071e3?style=flat-square" alt="Windows 安装包">
  <img src="https://img.shields.io/badge/Tauri%20v2-Rust%20%2B%20React-f97316?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-30d158?style=flat-square" alt="MIT 开源许可"></a>
</p>

---

**ResetDial** 是一款常驻 macOS 菜单栏与 Windows 系统托盘的原生液态玻璃 AI 额度表盘（基于 Rust + Tauri v2，安装包仅约 3.3 MB）。一眼掌握 **5 小时滑动窗口**、**7 天周池**、**Cursor 个人/企业账单** 与 **官方突发全员重置公告**——所有 Cookie、会话路径与日志均仅留本机，绝不上传云端。

<p align="center">
  <img src="./assets/readme/showcase-zh.png" width="100%" alt="ResetDial 三面真实原生界面：光学双轨表盘、官方突发重置月历与 X 原帖、Cursor 企业席位账单与首页 Tab 拖拽排序">
</p>

## 支持的 AI 平台

| 平台 | 接入方式 | 精度 | 展示内容 |
| :--- | :--- | :--- | :--- |
| **Antigravity** | 内置自研官方轻量 Sidecar（`~/.gemini/config/plugins/resetdial-quota`），每 25 秒本地自动同步 | **实时精确** | Gemini 与 Claude/GPT 模型池 · 外环 5h 短期 + 内环 7 天周池 + 本地精准重置时钟 |
| **Cursor** | 本机直连 `cursor.com/api/usage-summary`（Cookie 仅存本地配置） | **实时精确** | 自动识别 **Pro / Ultra / Team / Enterprise** 席位余额、团队共享池 / 按量池与账单重置日 |
| **OpenAI Codex CLI** | 本机只读扫描 `~/.codex/sessions/**/rollout-*.jsonl` | **实时精确** | 优先读取主池 `codex` 的 5h 与 7d 真实剩余百分比及刷新时间 |
| **Claude Code** | 本机只读扫描 `~/.claude/projects/**/*.jsonl`（macOS 自动兼容 `~/.config/claude/projects`） | **本地估算** | 流式响应去重统计，按订阅档位（`Pro` / `Max 5x` / `Max 20x`）折算剩余额度 |

## 核心亮点

- **60 刻度光学双轨表盘**：外环 5 小时滑动窗口 + 内环 7 天周额度同屏对照，精准换算本地重置时刻，告别反复切网页查额度。
- **零第三方插件依赖**：一键安装 ResetDial 自研 Antigravity Sidecar 同步器，重启一次 IDE 即可每 25 秒静默更新。
- **官方突发全员重置雷达**：持续追踪官方 X 全员重置、补偿发卡与预告动态，到账瞬间推送 **macOS 通知中心 / Windows Toast** 并绽放 **3D 烟花**，内置月历直达官方原帖。
- **克制丝滑的原生托盘体验**：无边框液态玻璃浮岛、顶栏丝滑拖拽移动、隐藏滚动条、**首页 4 平台 Tab 拖拽自定义排序** 与 **中英双语切换**。

## 本机优先隐私架构

<p align="center">
  <img src="./assets/readme/architecture.svg" width="100%" alt="ResetDial 本机优先隐私架构图：Antigravity Sidecar、Cursor 本机直连和 Codex/Claude 日志解析全部留在本地设备，仅单向拉取公开官方重置雷达">
</p>

- **凭据绝不出本机**：Cursor 会话 Cookie、Antigravity 本地快照与 IDE 日志路径只在你的电脑上只读解析，绝不上传任何服务器。
- **公开重置雷达单向拉取**：桌面端仅向 `https://resetdial.emptyset.site/api/resets` 发起只读 GET 请求，拉取公开的官方全员重置公告。

## 快速开始

### 直接下载安装包

前往 [GitHub Releases](https://github.com/Achilles822/resetdial/releases/latest) 下载对应平台版本：

- **macOS（Apple Silicon & Intel 通用包）**：`ResetDial_<version>_universal.dmg`
- **Windows 10 / 11（x64）**：`ResetDial_<version>_x64-setup.exe` 或 `.msi`

### 从源码本地构建

前置环境：**Node.js 22+**、**pnpm 10+**、**Rust (stable)**。

```bash
# 1. 安装工作区依赖
pnpm install

# 2. 启动本地 Next.js 官网与重置雷达后端（默认端口 3100）
pnpm dev:web

# 3. 启动桌面端开发模式
pnpm dev:desktop

# 4. 打包当前平台正式安装包（版本号自动同步自 apps/desktop/package.json）
pnpm build:desktop
```

## 仓库目录结构

```text
resetdial/
├── packages/shared/   # 前后端共享模型池类型、平台元数据与重置时钟格式化工具
├── apps/desktop/      # Tauri v2 + React + Rust 跨平台桌面托盘客户端与自研 Sidecar
├── apps/web/          # Next.js 15 官方主页与 /api/resets 重置雷达后端（Vercel 部署）
└── assets/readme/     # 项目原生 README 配图与架构图
```

## 开源许可

MIT © [EmptySet Software](https://emptyset.site) · [Achilles822](https://github.com/Achilles822)
