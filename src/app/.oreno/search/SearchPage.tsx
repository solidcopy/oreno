"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./SearchPage.module.css";
import frame from "@/components/PageFrame.module.css";
import result from "@/components/CheckResult.module.css";
import Header from "@/app/[...slug]/Header";
import Sidebar from "@/app/[...slug]/Sidebar/Sidebar";
import { useSidebarState } from "@/app/[...slug]/useSidebarState";
import type { SidebarData } from "@/lib/userSettings";
import { encodeUrlPath } from "@/lib/encodeUrlPath";
import type { SearchHit, SearchResult } from "@/lib/fullTextSearch";

type Props = {
  rootDirName: string;
  projectName: string;
  sidebar: SidebarData;
  // 検索キーワード（空白区切りの入力のまま）
  query: string;
};

// 検索の状態
// searching: 検索中、done: 完了（結果は results）、failed: 検索に失敗した
type SearchState =
  | { status: "searching" }
  | { status: "done"; results: SearchResult[] }
  | { status: "failed" };

// 終わった検索の結果。どのキーワードの結果かを一緒に持つ
type Finished = { query: string } & Exclude<
  SearchState,
  { status: "searching" }
>;

export default function SearchPage({
  rootDirName,
  projectName,
  sidebar,
  query,
}: Props) {
  // サイドバーのオンオフを保存できなかったときのエラーメッセージ
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  // 今のキーワードの結果がまだ届いていなければ、検索中として扱う
  // （キーワードが変わった直後に、前のキーワードの結果が見えないようにする）
  const search: SearchState =
    finished && finished.query === query ? finished : { status: "searching" };

  const sidebarState = useSidebarState(sidebar.settings.show, setError);

  // 画面を開いたとき、またはキーワードが変わったときに検索を始める
  // 後始末で abort() を呼ぶと、ブラウザがリクエストを中断し、サーバー側の検索も止まる
  useEffect(() => {
    const controller = new AbortController();

    async function runSearch() {
      try {
        const response = await fetch(
          `/.oreno/search/query?q=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error(String(response.status));
        const { results } = (await response.json()) as {
          results: SearchResult[];
        };
        setFinished({ query, status: "done", results });
      } catch {
        // 中断した場合は、画面がもう無いので何もしない
        if (controller.signal.aborted) return;
        setFinished({ query, status: "failed" });
      }
    }
    void runSearch();

    return () => controller.abort();
  }, [query]);

  return (
    <div className={frame.page}>
      <Header
        projectName={projectName}
        rootDirName={rootDirName}
        sidebarVisible={sidebarState.visibleOrDrawerOpen}
        onToggleSidebar={sidebarState.toggle}
        pageTitle="検索結果"
        searchQuery={query}
      />

      <div className={frame.body}>
        <Sidebar {...sidebar} {...sidebarState.sidebarProps} />
        <div className={frame.main}>
          {error && <p className={frame.error}>{error}</p>}
          <div className={result.content}>
            <h1 className={result.title}>検索結果</h1>

            {search.status === "searching" && (
              <div className={result.status} role="status" aria-live="polite">
                {/* 動画のバッファリング中のように、3つの点が順に跳ねる */}
                <div className={result.dots} aria-hidden="true">
                  <span className={result.dot} />
                  <span className={result.dot} />
                  <span className={result.dot} />
                </div>
                <div className={result.statusText}>
                  <span className={result.statusTitle}>検索中です…</span>
                  <span className={result.statusSub}>
                    すべてのページを調べています。完了すると結果が表示されます。
                  </span>
                </div>
              </div>
            )}

            {search.status === "failed" && (
              <p className={frame.error}>検索に失敗しました。</p>
            )}

            {search.status === "done" && search.results.length === 0 && (
              <div className={result.status} role="status">
                <span className={result.statusTitle}>
                  該当するページは見付かりませんでした
                </span>
              </div>
            )}

            {search.status === "done" && search.results.length > 0 && (
              <>
                <p className={result.summary}>
                  「{query}」: {search.results.length}件のページが見付かりました
                </p>
                {search.results.map((pageResult) => (
                  <SearchResultCard
                    key={pageResult.pagePath}
                    pageResult={pageResult}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 該当ページ1件分のカード
// ページ名だけが該当しているときは、ページへのリンクだけを出す
function SearchResultCard({ pageResult }: { pageResult: SearchResult }) {
  const { pagePath, hits, omitted } = pageResult;
  const pageUrl = encodeUrlPath(pagePath);

  // 行番号が連続している該当行を1つのグループにまとめる
  // グループごとに別のグレーの領域にして、間に隙間を空けることで、行が連続していないことを表す
  const groups: SearchHit[][] = [];
  for (const hit of hits) {
    const current = groups[groups.length - 1];
    if (current && current[current.length - 1].line + 1 === hit.line) {
      current.push(hit);
    } else {
      groups.push([hit]);
    }
  }

  return (
    <div className={result.card}>
      <Link href={pageUrl} className={result.pageLink}>
        {pagePath}
      </Link>
      {groups.length > 0 && (
        <div className={styles.groups}>
          {groups.map((group) => (
            <div key={group[0].line} className={result.excerpt}>
              {group.map((hit) => (
                // 行全体をリンクにして、遷移先でその行の位置までスクロールさせる（line パラメータ）
                // 見た目はリンクに見えないようにしている
                <Link
                  key={hit.line}
                  href={`${pageUrl}?line=${hit.line}`}
                  className={styles.hitLink}
                >
                  <HitRow hit={hit} />
                </Link>
              ))}
            </div>
          ))}
          {/* 該当行ではないので、グレーの領域の外に出す */}
          {omitted && <p className={styles.omitted}>（以下省略）</p>}
        </div>
      )}
    </div>
  );
}

// 該当行の表示。行番号の欄と、キーワードを強調した本文
function HitRow({ hit }: { hit: SearchHit }) {
  const parts = [];
  let position = 0;
  for (const [start, end] of hit.ranges) {
    if (start > position) parts.push(hit.text.slice(position, start));
    parts.push(
      <mark key={start} className={styles.mark}>
        {hit.text.slice(start, end)}
      </mark>,
    );
    position = end;
  }
  parts.push(hit.text.slice(position));

  return (
    <div className={result.row} style={{ flex: 1 }}>
      <span className={result.lineNumber}>{hit.line}</span>
      <span className={result.lineText}>{parts}</span>
    </div>
  );
}
