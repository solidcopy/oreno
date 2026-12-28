import Link from "next/link";
import type { ReactNode } from "react";
import AppMenu from "./AppMenu";
import styles from "./Header.module.css";
import SearchBox from "./SearchBox";
import SidebarToggleButton from "./SidebarToggleButton";

// 文書の保存の状態
// idle: ページを開いてからまだ編集していない、saved: 編集内容が保存済み（次の編集まで表示し続ける）、saving: 未保存の編集がある（保存待ちまたは保存中）、
// failed: 直近の保存に失敗した、new: 新規作成中でまだファイルがない（自動保存はしない）
export type SaveStatus = "idle" | "saved" | "saving" | "failed" | "new";

/**
 * 全画面共通のヘッダー
 * 左から、サイドバーのオンオフボタン、ルートへのリンク（プロジェクト名）、画面の名前（pageTitle。省略可）、
 * 保存の状態（saveStatus）、検索欄（中央）、画面ごとのボタン（actions）、
 * スターボタン（starButton）、アプリメニューの順に並べる
 *
 * 画面幅が狭いときの並べ替えは、Header.module.css のメディアクエリで行う
 * 幅が広いときは row1 と row2 を意識せず1行に並べる（上の順になる）
 * スマホでは2段にして、1段目（row1）にサイドバーのボタンからアプリメニューまで、
 * 2段目（row2）にページ移動の入力欄と画面ごとのボタンを並べる
 *
 * 状態は持たず、サイドバーの状態と切り替える関数は親から受け取る
 */
export default function Header({
  projectName,
  rootDirName,
  sidebarVisible,
  onToggleSidebar,
  pageTitle,
  saveStatus,
  newPageActions,
  actions,
  starButton,
  searchQuery,
}: {
  // プロジェクト設定のプロジェクト名（未設定なら空文字）
  projectName: string;
  rootDirName: string;
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
  // ルートへのリンクの右に表示する画面の名前
  // 文書の画面は、パスがブラウザのURL欄で分かるので省略する
  pageTitle?: string;
  // 文書の保存の状態（pageTitle の右、pageTitle がなければルートへのリンクの右に表示する）
  // 保存の状態がない画面では省略する
  saveStatus?: SaveStatus;
  // saveStatus が "new" のとき、（新規）の右に出す「保存」「キャンセル」ボタンの操作
  // disabled が true の間は、どちらのボタンも押せない
  newPageActions?: {
    onSave: () => void;
    onCancel: () => void;
    disabled: boolean;
  };
  // 右端のアプリメニューの手前に並べるボタン
  actions?: ReactNode;
  // アプリメニューの左に置くスターボタン
  // 幅が広いときは文書の右上に固定し、スマホではヘッダーの1段目に並べる（位置は呼び出し側のCSSで決める）
  starButton?: ReactNode;
  // 検索欄に最初から入れておく検索キーワード（検索結果画面で使う。省略すると空）
  searchQuery?: string;
}) {
  // プロジェクト名が設定されていればそちらを、未設定ならルートフォルダ名を表示する
  // 長いときの省略は CSS（text-overflow）で行う
  const rootLinkText = projectName || rootDirName;

  return (
    <div className={styles.toolbar}>
      <div className={styles.row1}>
        <SidebarToggleButton
          visible={sidebarVisible}
          onToggle={onToggleSidebar}
        />
        <Link href="/index" className={styles.rootLink}>
          {rootLinkText}
        </Link>
        {pageTitle && <span className={styles.pageTitle}>{pageTitle}</span>}
        {saveStatus === "saving" && (
          <span className={styles.saveStatusSaving}>（保存中...）</span>
        )}
        {saveStatus === "saved" && (
          <span className={styles.saveStatusSaving}>（保存済み）</span>
        )}
        {saveStatus === "new" && (
          <span className={styles.saveStatusNew}>（新規）</span>
        )}
        {saveStatus === "failed" && (
          <span className={styles.saveStatusFailed}>（保存失敗）</span>
        )}
        <div className={styles.spacer} />
        <div className={styles.trailing}>
          {starButton}
          <AppMenu />
        </div>
      </div>
      <div className={styles.row2}>
        {saveStatus === "new" && newPageActions && (
          <div className={styles.newPageActions}>
            <button
              type="button"
              className={styles.buttonPrimary}
              onClick={newPageActions.onSave}
              disabled={newPageActions.disabled}
            >
              保存
            </button>
            <button
              type="button"
              className={styles.button}
              onClick={newPageActions.onCancel}
              disabled={newPageActions.disabled}
            >
              キャンセル
            </button>
          </div>
        )}
        <SearchBox key={searchQuery} initialInput={searchQuery} />
        <div className={styles.spacerAfterJump} />
        <div className={styles.actions}>{actions}</div>
      </div>
    </div>
  );
}
