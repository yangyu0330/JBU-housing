import Link from "next/link";
import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "집부대 · 중부대 주거비 비교",
  description:
    "중부대학교 고양창의캠퍼스에서 본가 통학, 수경재, 자취의 연간 비용과 등하교 시간을 비교해 보세요.",
};
export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        {children}
        <footer className="service-links">
          <Link href="/privacy" target="_blank" rel="noreferrer" prefetch={false}>
            정보 이용과 삭제<span className="sr-only"> (새 탭)</span>
          </Link>
          <a href="/third-party-notices.txt" target="_blank" rel="noreferrer">
            오픈소스 고지<span className="sr-only"> (새 탭)</span>
          </a>
        </footer>
      </body>
    </html>
  );
}
