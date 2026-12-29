"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
// この画面に固有のスタイルは無く、共通のCSSだけで足りるため、専用のCSSファイルは作っていない
import frame from "@/components/PageFrame.module.css";
import result from "@/components/CheckResult.module.css";
import Header from "@/app/[...slug]/Header";
import Sidebar from "@/app/[...slug]/Sidebar/Sidebar";
import { useSidebarState } from "@/app/[...slug]/useSidebarState";
import type { SidebarData } from "@/lib/userSettings";
import { encodeUrlPath } from "@/lib/encodeUrlPath";
import type {
  OrphanedCheckResult,
  OrphanedPage,
} from "@/lib/orphanedPagesCheck";

type Props = {
  rootDirName: string;
  projectName: string;
  sidebar: SidebarData;
};

// チェックの状態
// checking: チェック中、done: 完了（結果は orphanedPages）、failed: チェックに失敗した
type CheckState =
  | { status: "checking" }
  | ({ status: "done" } & OrphanedCheckResult)
  | { status: "failed" };

export default function OrphanedPagesCheckPage({
  rootDirName,
  projectName,
  sidebar,
}: Props) {
  // サイドバーのオンオフを保存できなかったときのエラーメッセージ
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckState>({ status: "checking" });

  const sidebarState = useSidebarState(sidebar.settings.show, setError);

  // 画面を開いたときにチェックを始める
  // 画面を離れる（アンマウントされる）ときの後始末で abort() を呼ぶと、
  // ブラウザがリクエストを中断し、サーバー側の調査も止まる
  useEffect(() => {
    const controller = new AbortController();

    async function runCheck() {
      try {
        const response = await fetch("/.oreno/orphaned_pages_check/check", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const result = (await response.json()) as OrphanedCheckResult;
        setCheck({ status: "done", ...result });
      } catch {
        // 中断した場合は、画面がもう無いので何もしない
        if (controller.signal.aborted) return;
        setCheck({ status: "failed" });
      }
    }
    void runCheck();

    return () => controller.abort();
  }, []);

  return (
    <div className={frame.page}>
      <Header
        projectName={projectName}
        rootDirName={rootDirName}
        sidebarVisible={sidebarState.visibleOrDrawerOpen}
        onToggleSidebar={sidebarState.toggle}
        pageTitle="孤立ページチェック"
      />

      <div className={frame.body}>
        <Sidebar {...sidebar} {...sidebarState.sidebarProps} />
        <div className={frame.main}>
          {error && <p className={frame.error}>{error}</p>}
          <div className={result.content}>
            <h1 className={result.title}>孤立ページチェック</h1>

            {check.status === "checking" && (
              <div className={result.status} role="status" aria-live="polite">
                {/* 動画のバッファリング中のように、3つの点が順に跳ねる */}
                <div className={result.dots} aria-hidden="true">
                  <span className={result.dot} />
                  <span className={result.dot} />
                  <span className={result.dot} />
                </div>
                <div className={result.statusText}>
                  <span className={result.statusTitle}>
                    孤立ページチェック中です…
                  </span>
                  <span className={result.statusSub}>
                    /indexからリンクで辿り着けないページがないか調べています。完了すると結果が表示されます。
                  </span>
                </div>
              </div>
            )}

            {check.status === "failed" && (
              <p className={frame.error}>チェックに失敗しました。</p>
            )}

            {check.status === "done" &&
              check.orphanedPages.length === 0 &&
              check.orphanedImages.length === 0 && (
                <div className={result.status} role="status">
                  <svg
                    className={result.okIcon}
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M8 12.5l3 3 5-6" />
                  </svg>
                  <span className={result.statusTitle}>
                    孤立ページは見付かりませんでした
                  </span>
                </div>
              )}

            {check.status === "done" &&
              (check.orphanedPages.length > 0 ||
                check.orphanedImages.length > 0) && (
                <>
                  <p className={result.summary}>
                    チェック完了: {check.orphanedPages.length}件の孤立ページと
                    {check.orphanedImages.length}
                    件の未参照の画像が見付かりました
                  </p>
                  {/* ページと画像を混ぜて、パスの昇順に並べる */}
                  {[
                    ...check.orphanedPages.map((orphanedPage) => ({
                      path: orphanedPage.pagePath,
                      card: (
                        <OrphanedPageCard
                          key={orphanedPage.pagePath}
                          orphanedPage={orphanedPage}
                        />
                      ),
                    })),
                    ...check.orphanedImages.map((imagePath) => ({
                      path: imagePath,
                      card: (
                        <OrphanedImageCard
                          key={imagePath}
                          imagePath={imagePath}
                        />
                      ),
                    })),
                  ]
                    .sort((a, b) =>
                      a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
                    )
                    .map((item) => item.card)}
                </>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 孤立ページ1件分のカード
// ページへのリンクと、ページの最初の数行を、行番号付きで見せる
function OrphanedPageCard({ orphanedPage }: { orphanedPage: OrphanedPage }) {
  const { pagePath, lines } = orphanedPage;

  return (
    <div className={result.card}>
      <Link href={encodeUrlPath(pagePath)} className={result.pageLink}>
        {pagePath}
      </Link>
      {/* 空のページは行が無いので、行番号の欄ごと出さない */}
      {lines.length > 0 && (
        <div className={result.excerpt}>
          {lines.map((line, index) => (
            <div key={index} className={result.row}>
              <span className={result.lineNumber}>{index + 1}</span>
              <span className={result.lineText}>{line}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// どこからも参照されていない画像1件分のカード
// 画像ファイルへのリンクと、縮小した画像を見せる
// 画像のURLは、文書ルート以下のファイルをそのまま返す仕組みに任せている
function OrphanedImageCard({ imagePath }: { imagePath: string }) {
  const url = encodeUrlPath(imagePath);

  return (
    <div className={result.card}>
      {/* 画像ファイルは、通常のページ移動の対象ではないので、next/link ではなく a を使う */}
      <a href={url} className={result.pageLink}>
        {imagePath}
      </a>
      <div className={result.imagePreview}>
        {/* 大きな画像はCSSで縮小するので、next/image による最適化は使わない */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={imagePath} className={result.image} />
      </div>
    </div>
  );
}
