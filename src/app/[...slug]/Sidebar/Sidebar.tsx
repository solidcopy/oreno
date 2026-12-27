"use client";

/**
 * サイドバー
 * スター付きページ、履歴、フォルダ内のページ、目次の一覧を表示する
 * 文書以外の画面（プロジェクト設定など）では pages と toc を渡さず、
 * 「ページ」と「目次」をそれぞれタイトルごと省く
 *
 * 開閉の状態はブラウザ上で切り替わる値なので、useState を使うために
 * Client Component にしている
 * 各一覧の中身は、page.tsx（Server Component）がファイルから読み込んで
 * props として渡してくる
 */

import { useState, type CSSProperties, type PointerEvent } from "react";
import { setSidebarWidthSetting } from "@/app/actions";
import { clampSidebarWidth } from "@/lib/sidebarWidth";
import type { FolderEntries } from "@/lib/folder";
import type { Heading } from "@/lib/headings";
import type { SidebarSettings } from "@/lib/userSettings";
import HistorySection from "./HistorySection";
import PagesSection from "./PagesSection";
import StarredSection from "./StarredSection";
import TocSection from "./TocSection";
import styles from "./Sidebar.module.css";

// 「ページ」の一覧の表示に必要な情報
type PagesInfo = {
  // 表示中のページのslug（例: ["spec", "entities", "reservation"]）
  slug: string[];
  // 表示中のページがあるフォルダの中身
  folderEntries: FolderEntries;
};

// 「目次」の一覧の表示に必要な情報
type TocInfo = {
  // 表示中のページの見出し（文書の上からの順）
  headings: Heading[];
  // 目次の項目がクリックされたときに、何番目の見出しかを渡して呼ぶ
  // 名前を Action で終えているのは、Client Component の props の関数に対する警告（TS71007）を避けるため
  onSelectHeadingAction: (index: number) => void;
};

type Props = {
  // 各一覧を開いているかどうかの保存済みの値
  settings: SidebarSettings;
  // スター付きページのURLパス（例: "/spec/entities/reservation"）
  starredPages: string[];
  // 履歴のURLパス（新しい順。「もっと表示する」で見せる分まで）
  histories: string[];
  // 渡したときだけ「ページ」の一覧を表示する
  pages?: PagesInfo;
  // 渡したときだけ「目次」の一覧を表示する
  toc?: TocInfo;
  // 幅が広いときに、サイドバーを左に並べて表示するか（保存済みの設定）
  wideVisible: boolean;
  // スマホで、サイドバーを本文に重ねて開いているか（保存しない）
  // どちらで表示するかは、画面の幅に応じて Sidebar.module.css が決める
  drawerOpen: boolean;
  // スマホで、リンクや暗い背景を押したときに閉じるための関数
  // 名前を Action で終えているのは、Client Component の props の関数に対する警告（TS71007）を避けるため
  onCloseDrawerAction: () => void;
};

export default function Sidebar({
  settings,
  starredPages,
  histories,
  pages,
  toc,
  wideVisible,
  drawerOpen,
  onCloseDrawerAction,
}: Props) {
  // ドラッグ中の幅も含めた、画面に表示する幅
  const [width, setWidth] = useState(settings.width);
  const [dragging, setDragging] = useState(false);

  // 境界を押したとき、ポインタをキャプチャして、
  // 境界の外へ出てもドラッグが続くようにする
  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  }

  // ドラッグ中は、サイドバーの左端からポインタまでの距離を幅にする
  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const left = e.currentTarget.parentElement!.getBoundingClientRect().left;
    setWidth(clampSidebarWidth(e.clientX - left));
  }

  // 離したときに、最終的な幅を保存する（動かしている途中では保存しない）
  async function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setDragging(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
    const previous = settings.width;
    const result = await setSidebarWidthSetting(width);
    if (!result.ok) {
      // 保存できなかったら元の幅に戻す
      setWidth(previous);
    }
  }

  // どちらの表示でも見えないときは、何も描かない
  if (!wideVisible && !drawerOpen) return null;

  return (
    <>
      {/* スマホで、サイドバーの後ろの本文を暗くする。押すとサイドバーを閉じる */}
      <div
        className={styles.scrim}
        data-drawer={drawerOpen}
        onClick={onCloseDrawerAction}
      />
      <div
        className={styles.container}
        data-wide={wideVisible}
        data-drawer={drawerOpen}
        // 幅は CSS の変数で渡す（スマホでは CSS 側で別の幅にするため）
        style={{ "--sidebar-width": `${width}px` } as CSSProperties}
        // スマホでは、ページへのリンクを押したら閉じる
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) onCloseDrawerAction();
        }}
      >
        <aside className={styles.sidebar}>
          <StarredSection
            pages={starredPages}
            initialOpen={settings.showStarredPages}
          />
          <HistorySection
            histories={histories}
            initialOpen={settings.showHistories}
          />
          {pages && (
            <PagesSection
              slug={pages.slug}
              folderEntries={pages.folderEntries}
              initialOpen={settings.showPages}
            />
          )}
          {toc && (
            <TocSection
              headings={toc.headings}
              initialOpen={settings.showToc}
              onSelectHeadingAction={toc.onSelectHeadingAction}
            />
          )}
        </aside>
        <div
          className={dragging ? styles.resizerActive : styles.resizer}
          role="separator"
          aria-orientation="vertical"
          aria-label="サイドバーの幅"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />
      </div>
    </>
  );
}
