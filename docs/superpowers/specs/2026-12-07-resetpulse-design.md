# ResetPulse 跨平台 AI 套餐额度重置监控软件 — 设计规格书（Spec）

- **日期**：2026-12-07
- **仓库路径**：`d:\ai-reset-monitor`
- **范围**：核心软件 MVP（Vercel + Neon 后端 API、Windows / macOS Tauri v2 托盘客户端、共享模型包）。Web 推广落地页延后至 Phase 2（视觉原型已保留于 `design/landing-glisse/`）。

---

## 1. 产品目标与核心边界

### 1.1 解决的问题
高频使用多款 AI 编程/对话订阅（Antigravity、OpenAI Codex、Anthropic Claude、xAI Grok）的开发者面临两个痛点：
1. **官方突发性重置/发卡信息分散在 X 时间线**，容易错过或反复刷网页核实；
2. **多模型池 × 双时间窗口（5 小时滚动窗口 + 7 天周上限）难以一眼掌握**，容易在写代码时突然撞限额。

### 1.2 核心原则（YAGNI 收敛）
- **首页零信息流噪音**：首页只聚焦「已订阅平台 + 模型池切换 + 光学双轨同心刻度表盘 + 5h/周双窗口倒计时」。
- **首次按需订阅**：首次打开软件时引导用户勾选自己关注的平台，首页与通知仅服务已订阅项。
- **不放演示控件**：正式软件中**不包含**原型里的「切换壁纸」与「模拟烟花」按钮。桌面透底由 OS 原生半透明毛玻璃（macOS Vibrancy / Windows Acrylic）自然呈现；3D 烟花仅在检测到**真实官方全员重置到账**时单次自动绽放。
- **安全与隐私底线**：桌面端绝不直连 Neon 数据库；本机 IDE 日志仅在本地 Rust 层只读解析，**不读取其他 IDE 的加密登录凭据，不将本机日志或路径上传至任何远端服务器**。

---

## 2. 总体架构与 Monorepo 结构

```text
d:\ai-reset-monitor\
├── docs/superpowers/specs/
│   └── 2026-12-07-resetpulse-design.md     # 本规格文档
├── packages/
│   └── shared/                              # 前后端共享类型、平台元数据、双窗口与日历辅助函数
├── apps/
│   ├── web/                                 # Next.js 15（Vercel Serverless API + Neon Drizzle ORM）
│   │   └── src/
│   │       ├── db/                          # Neon schema & connection（无 DATABASE_URL 自动内存降级）
│   │       ├── lib/sync.ts                  # 上游 AIHOT JSON API 10 分钟 ETag 增量同步与归档
│   │       └── app/api/
│   │           ├── resets/route.ts          # GET 全平台重置事件、历史日历与健康状态（带 10m SWR）
│   │           ├── sync/route.ts            # POST 供外部 Cron/GitHub Actions 主动触发同步
│   │           └── state/route.ts           # GET/PUT 多设备同步已读事件 ID 与个人窗口校准值
│   └── desktop/                             # Tauri v2 + React 19 + Vite + TypeScript + Tailwind v4
│       ├── src/                             # 托盘 Popover UI（定稿 10-final-04a 视觉与动效）
│       └── src-tauri/                       # Rust 原生托盘、Win/Mac 定位、原生通知、L1 本地日志只读解析器
└── .github/workflows/
    ├── release-desktop.yml                  # 自动构建 Windows (.exe/.msi) 与 macOS (arm64/x64 .dmg)
    └── sync-resets.yml                      # 可选：每 10 分钟触发 Vercel POST /api/sync
```

### 2.1 数据流向
1. **官方重置公告流**：
   `AIHOT JSON API (/api/v1/*-resets & /recent, gzip + ETag)` → `Vercel /api/resets (10m SWR 懒刷新)` → `Neon Postgres (永久归档超过 30 天的完整推文)` → `Tauri 客户端每 10 分钟轮询` → 发现已订阅平台出现新 `confirmed` 官方全员重置时：触发系统原生通知 + 打开面板播放一次 3D 拖尾烟花 + 重置对应模型池圆环至 `100%`。
2. **个人多模型池 × 双窗口额度流（L1 + L3 混合）**：
   - **L1（本机 Rust 只读日志解析）**：定时扫描用户本机 Codex CLI 与 Claude Code 会话 `.jsonl` 文件，解析最近 5h 窗口与 7d 周窗口的 token 消耗及服务端下发的 `rate_limits` 快照（若存在）。
   - **L3（手动/一键窗口校准 + Neon 多端同步）**：对 Antigravity、Grok 或未装本地 CLI 的平台，用户在客户端内可一键标记「本轮 5h 窗口开始」或微调剩余 % 与重置倒计时，状态通过 `PUT /api/state` 同步至 Neon，实现 Windows 与 macOS 跨设备一致。

---

## 3. 领域数据模型与 Neon 表结构

### 3.1 统一额度领域模型（`packages/shared`）
每个订阅平台统一建模为两层结构：
- `Platform`：`antigravity` | `codex` | `claude` | `grok-bot`
- `ModelPool[]`（模型池拆分）：
  - `antigravity`：`Gemini 模型`、`Claude & GPT 模型`
  - `claude`：`Sonnet 常规池`、`Opus 高算力`
  - `codex`：`共享计算池 (5h + 周)`
  - `grok-bot`：`周计算池 (Weekly)`（无 5h 子限额，界面优雅展示周池）
- 每个 `ModelPool` 包含双时间窗口：
  - `window5h`：`{ remainingPct: number, resetAt: string | null, label: string, enabled: boolean }`
  - `windowWeekly`：`{ remainingPct: number, resetAt: string | null, label: string }`
  - `source`：`"local_log" | "manual" | "official_reset"`（标明当前数据来源）

### 3.2 Neon Postgres 表结构（Drizzle ORM，`apps/web/src/db/schema.ts`）
保留 4 张核心表，免费套餐占用 < 5MB：
1. `provider_states`：记录各监控源 `last_full_etag`、`last_recent_etag`、`checked_at`、`history_from`、`total_count`、`monitor_json`、`last_synced_at`、`full_synced_at`。
2. `reset_events`：联合主键 `(provider, id)`，长期归档事件类型（`direct_reset` / `reset_credit`）、状态（`announced` / `confirmed`）、时间窗口（`schedule_json`）、适用范围与完整中英推文数组（`posts_json`），支撑历史重置日历与近 90 天统计。
3. `source_posts`：联合主键 `(provider, post_id)`，归档关联推文与 Quote 上下文。
4. `user_states`：主键 `profile_key`，持久化 `notified_keys`（已弹窗的事件 ID 防重）、`subscribed_providers`（订阅列表）、`pool_overrides`（个人窗口校准值）、`updated_at`。

### 3.3 无数据库本地开发降级
当 `DATABASE_URL` 未配置时，`apps/web` 自动降级为服务端内存缓存模式（仍可正常拉取上游实时重置数据与历史日历），确保 `pnpm dev:web` 与 `pnpm dev:desktop` 零配置开箱即跑。

---

## 4. 本地 IDE 配置文件读取规则（Rust 端只读解析）

### 4.1 三级路径解析优先级
对每个支持本地日志读取的适配器，Rust 后端严格按以下优先级定位目录：
1. **用户自定义路径**（用户在设置中手动选择的目录，持久化于本地配置文件 `settings.json`）；
2. **官方环境变量**（`CLAUDE_CONFIG_DIR` / `CODEX_HOME`）；
3. **操作系统标准固定路径**：
   - **Claude Code**：`~/.claude/projects`（Windows 与 macOS 均通过 `dirs::home_dir()` 解析）；
   - **Codex CLI**：`~/.codex/sessions`（Windows 与 macOS 均通过 `dirs::home_dir()` 解析）。

### 4.2 解析策略与容错
- **纯只读 + 增量扫描**：仅读取最近 7 天修改过的 `.jsonl` 文件，按行容错解析（单行损坏直接跳过），读取失败或目录不存在时返回 `detected: false`，**绝不报错阻塞界面**，自动回退到 L3 个人窗口模式。
- **解析输出**：
  - Codex CLI：优先提取最新事件中的服务端 `rate_limits`（5h primary / 7d secondary 剩余百分比与 `resets_at`）；若无则按最近 5h / 7d token 累计算法估算。
  - Claude Code：聚合最近 5h 滚动窗口与 7 天窗口内的 `usage`（input/output/cache token）及最早触发时间戳，推算 5h 窗口精确倒计时与剩余比例。
- **设置页交互**：默认仅显示「本机 IDE 日志自动读取」总开关；点击展开「路径配置」子面板，展示各工具探测状态（`已检测到` / `未发现`）、当前生效路径、「选择目录」原生弹窗按钮及「恢复默认」按钮。

---

## 5. 桌面托盘客户端规格（Tauri v2 · Windows & macOS）

### 5.1 跨平台窗口与托盘行为
- **视口尺寸**：固定 `420 × 640` 逻辑像素，无原生标题栏（`decorations: false`）、透明圆角窗口（`transparent: true`）、置顶（`alwaysOnTop: true`）、不在任务栏显示（`skipTaskbar: true`）。
- **macOS 原生适配**：
  - 启动时设置 `ActivationPolicy::Accessory` 隐藏 Dock 图标，成为纯顶部菜单栏应用；
  - 托盘图标采用单色模板图标（Template Icon）适配系统深浅菜单栏；
  - 窗口启用原生毛玻璃效果（`window-vibrancy` / HUD 材质），点击菜单栏图标在图标正下方居中弹出。
- **Windows 原生适配**：
  - 常驻系统托盘通知区；点击图标在任务栏上方右下角安全区弹出；
  - 启用 Windows 11 Acrylic/Mica 透明底衬（不支持的系统自动回退深色半透明液态玻璃底）；
  - 托盘右键菜单提供「打开面板」「立即同步」「开机自启」「退出 ResetPulse」。
- **显隐规则**：窗口失焦（`Focused(false)`）自动隐藏（弹出原生文件夹选择器期间暂挂失焦隐藏，避免选目录时面板消失）；点击关闭不退出进程。

### 5.2 UI 视觉与交互定稿（源自 `10-final-04a.html`，去除演示按钮）
1. **首次启动引导页面（Onboarding，2 步轻量向导）**：
   - **触发条件**：本地 `settings.json` 不存在或 `onboardingCompleted !== true` 时自动全屏覆盖显示（不先闪现首页）；完成一次后持久化，后续启动直接进首页表盘；设置抽屉底部可留极轻入口「重新运行引导」方便测试或重配。
   - **Step 1 · 欢迎与订阅选择**：
     - 右上角提供极简 `中文 | EN` 切换胶囊（默认中文），让中英文用户第一步即可舒适阅读；
     - 顶部展示 `ResetPulse` 徽标与一行定位文案，下方 2×2 液态玻璃多选卡片列出 `Antigravity`、`Codex`、`Claude`、`Grok`（含一句话监控说明，至少勾选 1 项方可进入下一步）；
     - 底部步骤指示点（`1 / 2`）与「下一步」主按钮（`--spring-snap` 按下回弹，切步使用水平方向 `--spring-glide` 过渡）。
   - **Step 2 · 本机目录探测与提醒设置**：
     - 进入本步时自动调用 Rust 探测命令，实时列出本机 `Codex CLI`（`~/.codex/sessions`）与 `Claude Code`（`~/.claude/projects`）的探测状态（`已检测到` / `未发现`），每项右侧附「自定义目录」原生文件夹选择按钮；
     - 下方提供两个默认开启的原生开关：「官方突然重置弹系统通知」与「重置到账 3D 烟花庆祝」；
     - 底部提供「上一步」与「开始监控」按钮；点击「开始监控」后保存 `settings.json`（`onboardingCompleted: true`）并尝试异步同步至 Neon，同时引导层淡出缩放退场、首页双轨表盘平滑呈现。
2. **主视图（极简精密表盘）**：
   - **顶栏**：左 `● ResetPulse`，右仅 2 枚 1.75px 极简线框图标按钮：**日历图标**（带近期重置绿点或待生效预告琥珀点）+ **设置齿轮图标**。
   - **独立通栏平台胶囊**：居中单行展示已订阅平台（4+ 平台完整展示不溢出，超出平滑横向滚动）。
   - **模型池二级胶囊**：多模型池平台展示切换胶囊（如 `Gemini 模型` / `Claude & GPT 模型`）。
   - **3D 光学双轨同心表盘（唯一视觉主角）**：
     - 60 枚外圈精密刻度支持**鼠标 3D 高斯鱼眼波峰放大** + 表盘随指针 **±8° 3D 透视微倾**（离场以 `--spring-glide` 回正，`prefers-reduced-motion` 下关闭）；
     - 玻璃凹槽底轨 + 珍珠柔白光学渐变外环（`6.5px`，5h 短期剩余）+ 冰川青→淡紫渐变内环（`4.5px`，7d 周剩余）+ 发光端珠 + 中央径向玻璃表镜。
   - **底部双窗口对称玻璃卡**：左 `5h 窗口`（剩余 % + 精准倒计时），右 `周额度`（剩余 % + 精准倒计时）；点击卡片可快速弹出轻量校准面板（一键标记本轮开始或手调余量）。
3. **底部月历抽屉（右上角线框日历图标唤出）**：
   - 从底部以 `--spring-glide` 滑出 Liquid Glass 月历，支持按月翻页（读取 Neon 全量历史，跨度覆盖建库至今）；
   - 每日圆点区分颜色：翡翠绿 = 全员重置（`direct_reset`）、淡紫 = 发重置卡（`reset_credit`）、琥珀 = 待生效预告（`announced`）；
   - 点击任意高亮日期展示当天中英双语原帖摘要，点击「在 X 打开原帖」调用系统默认浏览器打开。
4. **设置抽屉（右上角线框齿轮图标唤出）**：
   - **界面语言**：`中文` | `English` 分段胶囊（默认 `中文`，全界面实时切换）；
   - **订阅平台管理**：2×2 勾选网格，实时更新首页平台栏与通知过滤；
   - **提醒与动效**：
     - 「官方突然重置弹系统通知」开关（默认开启）；
     - 「重置到账 3D 烟花庆祝」开关（默认开启）；
   - **本机 IDE 日志读取**：总开关 + 可展开的自定义路径配置（自动探测状态 + 选目录 + 恢复默认）；
   - **云端同步配置**：后端 API URL（默认指向用户部署的 Vercel 地址，本地开发默认 `http://localhost:3100`）+ `profileKey`（多台设备填同一标识即自动通过 Neon 同步）。

### 5.3 官方突然重置的庆祝动效与通知契约
- **触发条件**：轮询 `/api/resets` 返回某已订阅平台出现新的 `confirmed` 官方全员重置或发卡事件（事件 ID 不在本地 `notifiedEventIds` 中，且不是软件首次冷启动历史同步）。
- **动作链路**：
  1. 若通知开关开启：通过 `tauri-plugin-notification` 发送系统原生通知（标题含平台名与事件标题，点击通知唤起托盘面板并切到该平台）；
  2. 记录该事件 ID 至 `notifiedEventIds` 并标记该平台为「待庆祝」；
  3. 面板处于打开状态或用户点击通知打开面板时：若烟花开关开启且未开启系统减少动态效果，播放**单次 3D 斐波那契球面 6 帧拖尾流光烟花**（3 朵错峰绽放，~2.6s 清场）+ 双轨圆环 `--spring-pop` 弹满 `100%` + 顶部轻滑出可关闭庆祝 Toast，播完清除待庆祝标记，绝不重复播放。

---

## 6. 错误处理与测试验证策略

### 6.1 错误处理与韧性
- **网络离线 / Vercel 不可达**：客户端保留上一次本地缓存的重置快照与月历，顶栏状态点变为柔和琥珀色并显示上次同步时间，不白屏、不弹窗骚扰。
- **上游 429 / 5xx**：服务端遵守 10 分钟同步冷却与 ETag `304`，上游异常时直接返回 Neon 已归档快照并记录服务端日志。
- **本地日志损坏或无权限**：单个 `.jsonl` 解析失败按行跳过，目录无权限时标记为 `未授权/未检测到`，不影响托盘主功能。

### 6.2 验证清单
- **TypeScript 静态检查**：`pnpm typecheck` 在 `packages/shared`、`apps/web`、`apps/desktop` 全部 0 报错。
- **Rust 编译检查**：`cargo check` 在 `apps/desktop/src-tauri` 0 报错（覆盖本地日志解析器、托盘事件、路径解析单元测试）。
- **后端 API 实测**：启动 `apps/web` 本地服务，实测 `GET /api/resets`、`GET/PUT /api/state` 返回真实数据且 CORS 正常。
- **桌面端运行与视觉实测**：启动 Tauri 桌面端与前端 Vite 服务，验证托盘图标创建、首次订阅引导、4 平台切换不溢出、3D 刻度交互、月历抽屉、设置内中英切换与自定义路径选择器全部正常工作。
