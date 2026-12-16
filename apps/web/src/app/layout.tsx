import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ResetDial — AI 额度与重置表盘（Windows / macOS）",
  description:
    "常驻 Windows 任务栏与 macOS 菜单栏的 Liquid Glass 风格 AI 额度与重置监控表盘，实时追踪 Antigravity、OpenAI Codex、Claude 与 Cursor 剩余额度及官方全员重置公告。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
