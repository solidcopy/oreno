import { useState } from "react";
import { setShowSidebarSetting } from "../actions";
import { useSavedToggle } from "./useSavedToggle";

// スマホの幅の判定。サイドバーを本文に重ねて表示する幅（719px以下）
// CSSのメディアクエリ（Sidebar.module.css など）と同じ値にする
const PHONE_QUERY = "(max-width: 719px)";

/**
 * サイドバーの表示の状態をまとめて持つフック
 *
 * 幅が広いときの表示は、全ページ共通の設定（sidebar-settings の show）として保存する
 * スマホでは、サイドバーを本文に重ねて表示するので、開閉は設定とは別に持ち、保存しない
 * 開くのはボタンを押したときだけで、ページを開き直すと必ず閉じている
 *
 * どちらの表示にするかは CSS（メディアクエリ）が決める
 * このフックが幅を調べるのは、ボタンを押した瞬間にどちらの状態を切り替えるかを選ぶときだけ
 *
 * onError には、設定の保存に失敗したときのメッセージを渡す
 */
export function useSidebarState(
  initialShow: boolean,
  onError?: (message: string) => void,
) {
  const [visible, toggleVisible] = useSavedToggle(
    initialShow,
    setShowSidebarSetting,
    onError,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  function toggle() {
    if (window.matchMedia(PHONE_QUERY).matches) {
      setDrawerOpen((open) => !open);
    } else {
      void toggleVisible();
    }
  }

  function closeDrawer() {
    setDrawerOpen(false);
  }

  return {
    // ヘッダーのボタンの状態（aria-expanded）に使う値
    // 幅を変えたあとなどに、実際の表示とずれることがある
    visibleOrDrawerOpen: visible || drawerOpen,
    toggle,
    closeDrawer,
    // <Sidebar> にそのまま渡すprops
    sidebarProps: {
      wideVisible: visible,
      drawerOpen,
      onCloseDrawerAction: closeDrawer,
    },
  };
}
