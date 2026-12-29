"use client";

/**
 * ファイル先頭の "use client" が、このファイルを Client Component にする宣言
 * ブラウザ上で動くコード（クリックへの反応や useState による画面の状態管理）は、
 * Client Component の中でしか書けない
 *
 * page.tsx（Server Component）がサーバー側でファイルを読み込み、
 * このコンポーネントに初期値（initialMarkdown / initialExists など）を
 * props として渡してくる
 * ここから先の「表示⇄編集の切り替え」「保存」「削除」は
 * すべてブラウザ側の状態としてこのコンポーネントが管理する
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import styles from "./DocumentPage.module.css";
import type { FolderEntries } from "@/lib/folder";
import type { Mode, SidebarData } from "@/lib/userSettings";
import { extractHeadings } from "@/lib/headings";
import { findScrollTarget, toKey } from "@/lib/scrollTarget";
import Sidebar from "./Sidebar/Sidebar";
import Header, { type SaveStatus } from "./Header";
import PageLocationButton from "./PageLocationButton";
import { useSidebarState } from "./useSidebarState";
import { EditIcon, TrashIcon, ViewIcon } from "./HeaderIcons";
import {
  saveDocument,
  deleteDocument,
  recordViewHistory,
  setStarred,
  setModeSetting,
  type ActionResult,
} from "../actions";
import StarIcon from "@/components/StarIcon";
import type { MarkdownEditorHandle } from "@/components/MarkdownEditor";

// Milkdown のエディタは、表示モード（読み取り専用）と編集モードの両方で使う
// エディタ本体はブラウザの document に依存しているため、
// サーバー上ではレンダリングできない（ssr: false）
// next/dynamic を使うと、このコンポーネントが実際に画面に必要になったタイミングで
// 初めて JavaScript を読み込む
const MarkdownEditor = dynamic(() => import("@/components/MarkdownEditor"), {
  ssr: false,
  loading: () => <p className={styles.editorLoading}>読み込み中…</p>,
});

// 編集が止まってから保存を始めるまでの待ち時間
// 1文字入力するたびに保存が走らないよう、連続した編集をまとめる
const AUTO_SAVE_DELAY_MS = 500;

// 保存失敗のメッセージを表示しておく時間
// ユーザー設定画面の保存通知と同じ秒数にしている
const NOTICE_DISPLAY_MS = 3000;

type Props = {
  slug: string[];
  rootDirName: string;
  projectName: string;
  initialMarkdown: string;
  initialExists: boolean;
  initialStarred: boolean;
  // 保存済みのモード
  initialMode: Mode;
  // サイドバーの表示・開閉の保存済みの設定
  sidebar: SidebarData;
  folderEntries: FolderEntries;
  // 検索結果から開いたときの、スクロール先の行番号（なければ先頭から表示する）
  scrollLine?: number;
};

// ヘッダーのボタンの中身
// 幅が狭いときはアイコンだけを見せ、ラベルは画面から隠す（DocumentPage.module.css）
function ButtonContent({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <>
      <span className={styles.buttonIcon}>{icon}</span>
      <span className={styles.buttonLabel}>{label}</span>
    </>
  );
}

export default function DocumentPage({
  slug,
  rootDirName,
  projectName,
  initialMarkdown,
  initialExists,
  initialStarred,
  initialMode,
  sidebar,
  folderEntries,
  scrollLine,
}: Props) {
  const router = useRouter();

  // useEffect は「画面が表示されたあとに実行したい処理」を登録するための
  // React のフック
  // ページを実際にブラウザで表示したときだけ閲覧履歴を記録するため、
  // サーバー側の描画中ではなくここで Server Action を呼んでいる
  // 存在しないページ（新規作成画面）は記録しない
  // slug は配列で描画のたびに参照が変わりうるため、依存には文字列にした値を使う
  const slugKey = slug.join("/");
  useEffect(() => {
    if (!initialExists) return;
    void recordViewHistory(slugKey.split("/"));
  }, [slugKey, initialExists]);

  // useState は「ブラウザ上でユーザーの操作によって変わる値」を保持するための
  // React のフック
  // 値が変わると、そのたびにこのコンポーネントが再実行され
  // 画面が更新される
  //
  // 保存済みのモード（initialMode）で開く
  // ファイルが存在しない場合（initialExists === false）は、README.md の
  // 「ページの新規作成」の仕様どおり、保存済みのモードに関わらず編集モードで開く
  const [mode, setMode] = useState<Mode>(initialExists ? initialMode : "edit");
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [exists, setExists] = useState(initialExists);
  // 削除中かどうか（削除中は削除ボタンの二重押しと、モードの切り替えを防ぐ）
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // MarkdownEditor（Client Component）が公開している getMarkdown() を
  // 呼び出すための ref
  // DOM 要素ではなく、コンポーネントが持つ関数への
  // 参照だという点が useRef(null) を <div> に渡す使い方との違い
  const editorRef = useRef<MarkdownEditorHandle>(null);

  // 削除でファイルの状態が変わったときに MarkdownEditor を作り直したいので、
  // key に使う値を用意する（モードを切り替えたときも作り直すため、key にはモードも使う）
  // key が変わると React はコンポーネントを一度破棄して新しく作り直すため、
  // Milkdown のエディタが新しい初期値で作り直される
  const [editorInstanceKey, setEditorInstanceKey] = useState(0);

  // スター付きかどうか
  // ボタンの見た目をすぐ切り替えるため、先に画面の状態を変えてから
  // Server Action で保存し、失敗したら元に戻す
  const [starred, setStarredState] = useState(initialStarred);

  async function handleToggleStar() {
    const next = !starred;
    setStarredState(next);
    const result = await setStarred(slug, next);
    if (!result.ok) {
      setStarredState(!next);
      setError(result.message);
    }
  }

  // サイドバーの表示の状態と、ボタンで切り替える関数
  // 幅が広いときは全ページ共通の設定として保存し、スマホでは保存しない開閉として扱う
  const sidebarState = useSidebarState(sidebar.settings.show, setError);

  // 「目次」に表示する見出し
  // 保存済みの内容（markdown）から取り出すため、編集中の変更は保存するまで反映されない
  // useMemo は、markdown が変わったときだけ計算し直すためのフック
  const headings = useMemo(() => extractHeadings(markdown), [markdown]);

  // 本文の領域（エディタはこの中にある）
  const mainRef = useRef<HTMLDivElement>(null);

  // 検索結果から開いたとき、該当行を含むブロックの位置までスクロールする
  // エディタは動的に読み込まれて描画が遅れるため、見付かるまで本文の変化を監視する
  // 見付からないまま一定時間が過ぎたら、スクロールせずにあきらめる
  // slugKey が変わるのは別のページに移ったときで、そのときはまた最初から探す
  useEffect(() => {
    const main = mainRef.current;
    if (!main || !scrollLine) return;
    const target = findScrollTarget(initialMarkdown, scrollLine);
    if (!target) return;

    // 描画された本文から、先頭が同じ文字列の要素を探す
    // 同じ文字列のブロックが複数あるときは、文書の上から数えて同じ順番のものを選ぶ
    function findElement(): Element | undefined {
      const blocks = Array.from(
        main!.querySelectorAll("p, h1, h2, h3, h4, h5, h6, pre, td, th"),
      );
      // 表のセルが段落を含む場合に、同じ文字列を二重に数えないよう、内側のブロックを持つ要素は除く
      const elements = blocks.filter(
        (element) =>
          !blocks.some(
            (other) => other !== element && element.contains(other),
          ) && toKey(element.textContent ?? "") === target!.key,
      );
      return elements[target!.occurrence];
    }

    function scrollToTarget(): boolean {
      const element = findElement();
      if (!element) return false;
      element.scrollIntoView({ block: "center" });
      return true;
    }

    // 描画の途中や直後にレイアウトが変わると、スクロール位置がずれたり戻されたりすることがある
    // そのため、見付けてからしばらくは、少し間をおいて同じ位置へ繰り返しスクロールする
    const timers: ReturnType<typeof setTimeout>[] = [];
    function finish() {
      for (const delay of [100, 400, 1000]) {
        timers.push(setTimeout(scrollToTarget, delay));
      }
    }

    const observer = new MutationObserver(() => {
      if (scrollToTarget()) {
        observer.disconnect();
        finish();
      }
    });
    if (scrollToTarget()) {
      finish();
    } else {
      observer.observe(main, { childList: true, subtree: true });
      timers.push(setTimeout(() => observer.disconnect(), 5000));
    }
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
    };
    // 開き直したときだけ実行する。編集中の内容（markdown）には反応させない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slugKey, scrollLine]);

  // 目次の項目がクリックされたとき、index 番目の見出しの位置までスクロールする
  // 目次と本文の見出しはどちらも文書の上からの順に並んでいるため、
  // 本文の中の見出し要素を順番で探せば対応する要素が見つかる
  function handleSelectHeading(index: number) {
    const elements = mainRef.current?.querySelectorAll(
      "h1, h2, h3, h4, h5, h6",
    );
    elements?.[index]?.scrollIntoView({ behavior: "smooth", block: "start" });
    // スマホでは、サイドバーが本文に重なっているので、見出しに移動したら閉じる
    sidebarState.closeDrawer();
  }

  // モードを切り替えて、ページを移動したりリロードしても変わらないよう保存する
  // 保存に失敗しても、画面のモードはそのままにしてエラーだけ表示する
  // 保存の状態表示（保存済みなど）は、モードを切り替えたら消す
  async function changeMode(next: Mode) {
    setMode(next);
    setSaveStatus("idle");
    const result = await setModeSetting(next);
    if (!result.ok) {
      setError(result.message);
    }
  }

  function handleEdit() {
    setError(null);
    void changeMode("edit");
  }

  // ---- 自動保存 ----
  //
  // 編集のたびに onChange（handleEditorChange）が呼ばれ、最後の編集から
  // AUTO_SAVE_DELAY_MS 経ったら保存する
  // 保存の途中で使う値は、変わっても画面を描き直す必要がないので
  // useState ではなく useRef に入れている（ref は書き換えても再レンダーされない）
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  // 画面上部に表示している通知のメッセージ（表示していないときは null）
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // エディタの最新の内容
  const latestMarkdownRef = useRef(initialMarkdown);
  // ファイルに保存済みの内容
  const savedMarkdownRef = useRef(initialMarkdown);
  // 保存待ちのタイマー
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 保存失敗のメッセージを消すタイマー
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ファイルが存在するかどうか
  // 保存中の関数から最新の値を見たいので ref にも持つ（exists と同じ値）
  const existsRef = useRef(initialExists);

  function clearSaveTimer() {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }

  // Server Action で文書を保存する
  // 通信の失敗などで Server Action 自体が呼べなかった場合も、失敗の結果として返す
  async function requestSave(target: string): Promise<ActionResult> {
    try {
      return await saveDocument(slug, target);
    } catch (e) {
      return { ok: false, message: String(e) };
    }
  }

  // 最新の内容をファイルに保存する
  // 保存を始めてから終わるまでの間にさらに編集されることがあるので、
  // 保存が終わった時点で最新の内容が保存した内容と同じときだけ「保存済み」にする
  async function saveNow() {
    clearSaveTimer();
    const target = latestMarkdownRef.current;
    if (target === savedMarkdownRef.current) {
      setSaveStatus("saved");
      return;
    }

    const result = await requestSave(target);

    if (!result.ok) {
      console.error(result.message);
      // 保存の途中でさらに編集されていたら、その編集の保存が改めて走るので失敗扱いにしない
      if (latestMarkdownRef.current === target) {
        setSaveStatus("failed");
      }
      showSaveFailedMessage();
      return;
    }

    savedMarkdownRef.current = target;
    setMarkdown(target);
    if (latestMarkdownRef.current === target) {
      setSaveStatus("saved");
    }
  }

  function showNotice(message: string) {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
    }
    setNoticeMessage(message);
    noticeTimerRef.current = setTimeout(() => {
      setNoticeMessage(null);
    }, NOTICE_DISPLAY_MS);
  }

  function showSaveFailedMessage() {
    showNotice("文書の保存に失敗しました。");
  }

  // エディタの内容が変わるたびに呼ばれる
  // 前回の保存待ちを取り消して待ち直すことで、連続した編集を1回の保存にまとめる
  // （保存に失敗したあとも自動では再試行せず、次にこれが呼ばれたとき保存を試みる）
  function handleEditorChange(newMarkdown: string) {
    latestMarkdownRef.current = newMarkdown;
    // 新規作成中（まだファイルがない）は自動保存せず、「保存」ボタンで保存する
    if (!existsRef.current) return;
    if (newMarkdown === savedMarkdownRef.current) {
      // 編集して元に戻した場合など、保存済みの内容と同じなら保存しない
      clearSaveTimer();
      setSaveStatus("saved");
      return;
    }
    setSaveStatus("saving");
    clearSaveTimer();
    saveTimerRef.current = setTimeout(() => {
      void saveNow();
    }, AUTO_SAVE_DELAY_MS);
  }

  // エディタが画面から消えるとき（別のページへ移動したときなど）、
  // 待っている保存を待たずに、その時点の内容を今すぐ保存する
  // onChange は編集から少し遅れて呼ばれるため、直前の編集は latestMarkdownRef に
  // 届いていないことがある
  // そのため、エディタが消える直前に取り出した内容を使う
  // 新規作成中（まだファイルがない）の内容と、ブラウザのタブを閉じる場合は対象外
  // 削除のあとにエディタが作り直されるときも、ファイルがない状態なので保存されない
  function handleEditorUnmount(unmountMarkdown: string) {
    if (!existsRef.current) return;
    latestMarkdownRef.current = unmountMarkdown;
    if (unmountMarkdown !== savedMarkdownRef.current) {
      clearSaveTimer();
      void saveDocument(slug, unmountMarkdown);
    }
  }

  // 新規作成中かどうか（保存の途中は「保存」「キャンセル」ボタンを押せなくする）
  const [creating, setCreating] = useState(false);

  // 新規作成の「保存」ボタン
  // ここで初めてファイルを作る
  // 保存したあとのモードは、ユーザー設定のモード（initialMode）に従う
  // 失敗したときは、新規作成の画面のまま失敗のメッセージを出す
  async function handleCreate() {
    // onChange は編集から少し遅れて呼ばれるため、エディタから直接内容を取り出す
    const content =
      editorRef.current?.getMarkdown() ?? latestMarkdownRef.current;
    setCreating(true);
    setError(null);

    const result = await requestSave(content);

    setCreating(false);
    if (!result.ok) {
      console.error(result.message);
      showSaveFailedMessage();
      return;
    }

    latestMarkdownRef.current = content;
    savedMarkdownRef.current = content;
    setMarkdown(content);
    existsRef.current = true;
    setExists(true);
    setMode(initialMode);
  }

  // 新規作成の「キャンセル」ボタン
  // 直前まで表示していたページに戻る
  // 履歴がない（URLを直接開いた）ときは、戻る先がないのでルートへ移動する
  function handleCancelNew() {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/index");
    }
  }

  // 保存待ちの編集があれば、待たずに今すぐ保存する
  // 保存できなかったときは false を返す
  // （表示モードへの切り替えや移動で、編集が失われるのを防ぐために使う）
  async function flushPendingEdit(): Promise<boolean> {
    if (latestMarkdownRef.current !== savedMarkdownRef.current) {
      await saveNow();
    }
    return latestMarkdownRef.current === savedMarkdownRef.current;
  }

  // 表示モードに切り替える
  // 保存待ちの編集があれば、待たずに今すぐ保存してから切り替える
  // 保存に失敗したときは、編集が失われないよう編集モードのままにする
  async function handleSwitchToView() {
    setError(null);
    // onChange は編集から少し遅れて呼ばれるため、エディタから直接内容を取り出す
    latestMarkdownRef.current =
      editorRef.current?.getMarkdown() ?? latestMarkdownRef.current;
    if (!(await flushPendingEdit())) return;
    void changeMode("view");
  }

  async function handleDelete() {
    if (!window.confirm("この文書を削除しますか？この操作は取り消せません。")) {
      return;
    }

    // 保存待ちの編集が削除のあとに保存されて、ファイルが復活しないようにする
    clearSaveTimer();
    latestMarkdownRef.current = "";
    savedMarkdownRef.current = "";
    setSaveStatus("idle");

    setDeleting(true);
    setError(null);

    const result = await deleteDocument(slug);

    setDeleting(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    // 削除後は「このURLに対応するファイルが存在しない」状態になるので、
    // README.md の仕様どおり空の編集モードに戻す
    setMarkdown("");
    setExists(false);
    existsRef.current = false;
    setEditorInstanceKey((key) => key + 1);
    setMode("edit");
    router.refresh();
  }

  return (
    <div className={styles.page}>
      <Header
        projectName={projectName}
        rootDirName={rootDirName}
        sidebarVisible={sidebarState.visibleOrDrawerOpen}
        onToggleSidebar={sidebarState.toggle}
        saveStatus={exists ? saveStatus : "new"}
        newPageActions={{
          onSave: () => void handleCreate(),
          onCancel: handleCancelNew,
          disabled: creating,
        }}
        starButton={
          mode === "view" && exists ? (
            <button
              type="button"
              className={styles.starButton}
              onClick={handleToggleStar}
              aria-pressed={starred}
              aria-label={starred ? "スターを外す" : "スターを付ける"}
              title={starred ? "スターを外す" : "スターを付ける"}
            >
              <StarIcon filled={starred} />
            </button>
          ) : null
        }
        actions={
          mode === "view" ? (
            <>
              <PageLocationButton slug={slug} purpose="create" />
              <button
                type="button"
                className={`${styles.modeButton} ${styles.headerButton}`}
                onClick={handleEdit}
              >
                <ButtonContent
                  icon={<EditIcon />}
                  label="編集モードに切り替え"
                />
              </button>
              <PageLocationButton slug={slug} purpose="move" />
              <button
                type="button"
                className={`${styles.buttonDanger} ${styles.headerButton}`}
                onClick={handleDelete}
                disabled={deleting}
              >
                <ButtonContent icon={<TrashIcon />} label="削除" />
              </button>
            </>
          ) : (
            <>
              {exists && <PageLocationButton slug={slug} purpose="create" />}
              {exists && (
                <button
                  type="button"
                  className={`${styles.modeButton} ${styles.headerButton}`}
                  onClick={handleSwitchToView}
                  disabled={deleting}
                >
                  <ButtonContent
                    icon={<ViewIcon />}
                    label="表示モードに切り替え"
                  />
                </button>
              )}
              {exists && (
                <PageLocationButton
                  slug={slug}
                  purpose="move"
                  beforeMove={flushPendingEdit}
                />
              )}
              {exists && (
                <button
                  type="button"
                  className={`${styles.buttonDanger} ${styles.headerButton}`}
                  onClick={handleDelete}
                  disabled={deleting}
                >
                  <ButtonContent icon={<TrashIcon />} label="削除" />
                </button>
              )}
            </>
          )
        }
      />

      <div className={styles.body}>
        <Sidebar
          {...sidebar}
          {...sidebarState.sidebarProps}
          pages={{ slug, folderEntries }}
          toc={{ headings, onSelectHeadingAction: handleSelectHeading }}
        />
        <div className={styles.main} ref={mainRef}>
          {noticeMessage && (
            <div className={styles.noticeAnchor}>
              <div className={styles.errorNotice}>{noticeMessage}</div>
            </div>
          )}
          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.editorArea}>
            <MarkdownEditor
              key={`${editorInstanceKey}-${mode}`}
              ref={editorRef}
              slug={slug}
              defaultValue={markdown}
              readOnly={mode === "view"}
              onChange={mode === "edit" ? handleEditorChange : undefined}
              onUnmount={handleEditorUnmount}
              onImageSaveFailed={() => showNotice("画像の保存に失敗しました。")}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
