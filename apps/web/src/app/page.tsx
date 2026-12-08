import { APP_NAME, GITHUB_REPO_URL } from "@reset-monitor/shared";
import { CoverFlowShowcase } from "@/components/CoverFlowShowcase";

const RELEASES_URL = `${GITHUB_REPO_URL}/releases/latest`;
const EMPTYSET_URL = "https://emptyset.site";

export default function HomePage() {
  return (
    <div className="rd-page-shell">
      <div className="rd-orb rd-orb-top" />
      <div className="rd-orb rd-orb-stage" />

      {/* 顶部极简悬浮液态玻璃胶囊导航 */}
      <header className="rd-nav-shell">
        <nav className="rd-nav-pill" aria-label="主导航">
          <a className="rd-brand" href="#">
            <span className="rd-brand-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="2.2"
                />
                <path
                  d="M12 3.5A8.5 8.5 0 1 1 5.1 17"
                  stroke="#fff"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M12 6.8A5.2 5.2 0 1 1 7.6 14.8"
                  stroke="#93c5fd"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span>{APP_NAME}</span>
          </a>

          <div className="rd-nav-actions">
            <a
              className="rd-btn-ghost"
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55 0-.27-.01-1-.02-1.96-3.2.69-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.16 1.18a10.98 10.98 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
              </svg>
              GitHub
            </a>
            <a
              className="rd-btn-nav-primary"
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              免费下载
            </a>
          </div>
        </nav>
      </header>

      <main className="rd-hero">
        <h1 className="rd-hero-title">你的 AI 额度，该有一块精密表盘</h1>

        <p className="rd-hero-sub">
          常驻菜单栏与系统托盘的液态玻璃额度仪，本机读取，官方重置即刻提醒。
        </p>

        <div className="rd-hero-cta-row">
          <a
            className="rd-cta-primary"
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3v12" />
              <path d="m7 10 5 5 5-5" />
              <path d="M5 20h14" />
            </svg>
            下载 macOS 通用版
          </a>
          <a
            className="rd-cta-secondary"
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            下载 Windows 安装包
          </a>
        </div>

        <CoverFlowShowcase />

        <div className="rd-cf-footer-bar">
          <div className="rd-cf-meta-foot rd-mono">
            v0.1.0 · Rust + Tauri v2 · 凭据仅留本机 · MIT 开源免费
          </div>
        </div>
      </main>

      {/* 首屏下方：核心 Feature 简介区 */}
      <section className="rd-features-section" aria-label="ResetDial 核心功能简介">
        <div className="rd-sec-head">
          <div className="rd-sec-eyebrow rd-mono">DESIGNED FOR HEAVY AI DEVELOPERS</div>
          <h2 className="rd-sec-title">不止看剩余百分比，而是掌控每一次重置节奏</h2>
          <p className="rd-sec-sub">
            从本机实时同步到官方突发全员刷新提醒，所有核心能力都在原生托盘浮岛中完成。
          </p>
        </div>

        <div className="rd-feature-grid">
          <article className="rd-feature-card">
            <div className="rd-fc-head-row">
              <span className="rd-fc-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="8.5" strokeOpacity="0.35" />
                  <path d="M12 3.5A8.5 8.5 0 1 1 5.1 17" />
                  <path d="M12 7A5 5 0 1 1 7.8 14.6" stroke="#93c5fd" />
                </svg>
              </span>
              <span className="rd-fc-num rd-mono">01</span>
            </div>
            <h3 className="rd-fc-title">双轨光学表盘，窗口与周池同屏对照</h3>
            <p className="rd-fc-desc">
              外环精确追踪 5 小时短期滑动窗口，内环同步 7 天周池或 Cursor
              月度账单周期。不用切网页、不用算时差，瞄一眼就知道还能高强度编码多久以及下一次自动重置时刻。
            </p>
            <div className="rd-fc-points">
              <span>
                <i />
                60 刻度精密光学环
              </span>
              <span>
                <i />
                自动换算本地重置时钟
              </span>
              <span>
                <i />
                多模型池一键切换
              </span>
            </div>
          </article>

          <article className="rd-feature-card">
            <div className="rd-fc-head-row">
              <span className="rd-fc-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                </svg>
              </span>
              <span className="rd-fc-num rd-mono">02</span>
            </div>
            <h3 className="rd-fc-title">四大主力平台原生直连，零第三方插件</h3>
            <p className="rd-fc-desc">
              Antigravity 内置自研轻量 Sidecar，每 25 秒自动同步真实额度；Cursor
              本机直连账单接口，自动识别 Pro、Team 与 Enterprise 席位及团队共享池；Codex
              CLI 与 Claude Code 直接本机只读解析会话日志。
            </p>
            <div className="rd-fc-points">
              <span>
                <i />
                Antigravity 自研 Sidecar
              </span>
              <span>
                <i />
                Cursor 个人/企业席位
              </span>
              <span>
                <i />
                Codex &amp; Claude 本机只读
              </span>
            </div>
          </article>

          <article className="rd-feature-card">
            <div className="rd-fc-head-row">
              <span className="rd-fc-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="17" rx="3" />
                  <path d="M8 2v4M16 2v4M3 10h18" />
                  <circle cx="9" cy="15" r="1.2" fill="#30d158" stroke="none" />
                  <circle cx="15" cy="15" r="1.2" fill="#a78bfa" stroke="none" />
                </svg>
              </span>
              <span className="rd-fc-num rd-mono">03</span>
            </div>
            <h3 className="rd-fc-title">官方突发重置雷达，全员刷新即刻通知</h3>
            <p className="rd-fc-desc">
              持续追踪各平台官方 X 全员重置、补偿发卡与计划维护公告。一旦官方确认全员重置，即刻推送
              Windows Toast / macOS 通知中心并绽放 3D
              烟花，内置月历一键跳转官方原帖核验。
            </p>
            <div className="rd-fc-points">
              <span>
                <i />
                原生系统通知推送
              </span>
              <span>
                <i />
                月历原帖追溯
              </span>
              <span>
                <i />
                3D 烟花庆祝动效
              </span>
            </div>
          </article>

          <article className="rd-feature-card">
            <div className="rd-fc-head-row">
              <span className="rd-fc-icon">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="4" y="11" width="16" height="10" rx="2.5" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </span>
              <span className="rd-fc-num rd-mono">04</span>
            </div>
            <h3 className="rd-fc-title">本机优先零上传，轻量跨端自由排序</h3>
            <p className="rd-fc-desc">
              Cookie 凭据、本地目录路径与会话记录全部留在本机处理，绝不上传云端。基于 Rust +
              Tauri v2 构建，Windows 与 macOS 通用包仅约 3.3 MB，支持顶栏拖拽移动、中英双语与首页
              Tab 拖拽自定义排序。
            </p>
            <div className="rd-fc-points">
              <span>
                <i />
                凭据绝不出本机
              </span>
              <span>
                <i />
                Tab 自由拖拽排序
              </span>
              <span>
                <i />
                Rust + Tauri v2 开源
              </span>
            </div>
          </article>
        </div>

        <footer className="rd-site-footer">
          <div>
            {APP_NAME} · Crafted by{" "}
            <a
              className="rd-footer-brand-link"
              href={EMPTYSET_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              EmptySet Software
            </a>
          </div>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
            <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
              macOS Universal
            </a>
            <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
              Windows x64
            </a>
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
              GitHub 仓库 ↗
            </a>
          </div>
        </footer>
      </section>
    </div>
  );
}
