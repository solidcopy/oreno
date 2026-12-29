import { useCallback, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import docStyles from "./DocumentPage.module.css";
import styles from "./PageLocationButton.module.css";
import { checkDocumentExists, moveDocument } from "../actions";
import { useClosePopoverOnOutsideClick } from "./useClosePopoverOnOutsideClick";
import { MoveIcon, NewPageIcon } from "./HeaderIcons";
import { hasDotSegment } from "@/lib/dotPath";
import { encodeUrlPath } from "@/lib/encodeUrlPath";

const DOT_PATH_ERROR =
  '"." から始まる名前のフォルダやファイルにはページを作成できません。';

// 入力が止まってからこの時間が経つまでは、既存ファイルとの重複チェックを行わない
// キー入力のたびに毎回サーバーへ問い合わせると無駄なリクエストが増えるため、
// 入力の区切りで一度だけ確認する
const DUPLICATE_CHECK_DELAY_MS = 400;

type Props = {
  // 新しいページのパスの初期値（現在表示中のページがあるフォルダ）を
  // 決めるために、今表示しているページの slug を受け取る
  slug: string[];
  // "create" は新規作成、"move" は表示中のページの移動（リネーム）
  // 入力されたパスの扱いやエラーメッセージは、どちらも同じ
  purpose: "create" | "move";
  // 移動の直前に呼ぶ関数（保存待ちの編集を保存するために使う）
  // false を返すと移動を中止する
  beforeMove?: () => Promise<boolean>;
};

export default function PageLocationButton({
  slug,
  purpose,
  beforeMove,
}: Props) {
  const isMove = purpose === "move";
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // 重複チェックの結果が古い入力のものにならないようにするための通し番号
  const existsCheckToken = useRef(0);
  const existsCheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleOpen() {
    const folder = slug.slice(0, -1);
    setPath(folder.length > 0 ? folder.join("/") + "/" : "");
    setError(null);
    setOpen(true);
  }

  function handleClose() {
    if (existsCheckTimer.current) {
      clearTimeout(existsCheckTimer.current);
      existsCheckTimer.current = null;
    }
    setOpen(false);
    setError(null);
  }

  // 入力欄が画面に現れた瞬間（ポップアップを開いた瞬間）にフォーカスして
  // カーソルを末尾に置く（同じフォルダに作るならファイル名を続けて入力するだけで
  // 済むようにするため）
  // useEffect ではなく ref のコールバック関数にしているのは、この処理が
  // 「入力欄というDOM要素が生成されたタイミングで一度だけ行いたいこと」であり、
  // useState の値の変化を監視する必要が無いため
  // （useCallback で関数の中身を固定しないと、再描画のたびに新しい関数が
  // 渡されたと React に判断され、キー入力のたびにカーソルが末尾へ
  // 飛び直してしまう）
  const focusPathInput = useCallback((input: HTMLInputElement | null) => {
    if (!input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  useClosePopoverOnOutsideClick(open, wrapRef, handleClose);

  // 入力が落ち着いたタイミングで、同じパスのファイルがすでに無いか確認する
  // 「path が変わったら」ではなく「ユーザーが入力したら」が本来のきっかけなので、
  // useEffect ではなく onChange ハンドラの中でタイマーを仕込む形にしている
  function scheduleExistsCheck(value: string) {
    if (existsCheckTimer.current) {
      clearTimeout(existsCheckTimer.current);
    }

    const trimmed = value.trim();
    if (trimmed === "" || trimmed.endsWith("/")) {
      // ファイル名部分がまだ無いので確認しない
      return;
    }

    const token = ++existsCheckToken.current;
    existsCheckTimer.current = setTimeout(() => {
      const segments = trimmed
        .split("/")
        .filter((segment) => segment.length > 0);
      void checkDocumentExists(segments).then((exists) => {
        // 確認結果が返ってくるまでの間にさらに入力が進んでいたら、古い結果は無視する
        if (token !== existsCheckToken.current) return;
        setError(exists ? "ファイルはすでに存在します。" : null);
      });
    }, DUPLICATE_CHECK_DELAY_MS);
  }

  function handlePathChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setPath(value);
    setError(null);

    const segments = value
      .trim()
      .split("/")
      .filter((segment) => segment.length > 0);
    if (hasDotSegment(segments)) {
      setError(DOT_PATH_ERROR);
      return;
    }

    scheduleExistsCheck(value);
  }

  function handlePathKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 漢字変換の確定で押した Enter は、作成の操作として扱わない
    // isComposing は変換中なら true になる
    // Safari では確定の Enter の keydown 時点で isComposing が false になっているため、
    // 変換中のキーイベントに付く keyCode 229 でも判定する
    // keyCode は非推奨だが、この用途では今も使われている
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    if (event.key === "Enter") {
      event.preventDefault();
      void handleCreate();
    }
  }

  async function handleCreate() {
    const trimmed = path.trim();
    if (trimmed === "" || trimmed.endsWith("/")) {
      setError("ファイル名を入力してください。");
      return;
    }

    const segments = trimmed.split("/").filter((segment) => segment.length > 0);

    if (hasDotSegment(segments)) {
      setError(DOT_PATH_ERROR);
      return;
    }

    // 入力中の確認が間に合っていない場合に備えて、作成の直前にも確認する
    const exists = await checkDocumentExists(segments);
    if (exists) {
      setError("ファイルはすでに存在します。");
      return;
    }

    if (isMove) {
      if (beforeMove && !(await beforeMove())) {
        setError("移動前の保存に失敗しました。");
        return;
      }
      const result = await moveDocument(slug, segments);
      if (!result.ok) {
        setError(result.message);
        return;
      }
    }

    handleClose();
    router.push(encodeUrlPath("/" + segments.join("/")));
  }

  return (
    <div className={styles.pageLocationWrap} ref={wrapRef}>
      <button
        type="button"
        className={`${docStyles.button} ${docStyles.headerButton}`}
        onClick={open ? handleClose : handleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className={docStyles.buttonIcon}>
          {isMove ? <MoveIcon /> : <NewPageIcon />}
        </span>
        <span className={docStyles.buttonLabel}>
          {isMove ? "移動" : "新規作成"}
        </span>
      </button>

      {open && (
        <div
          className={styles.popover}
          role="dialog"
          aria-label={
            isMove ? "移動するページのパスを入力" : "新しいページのパスを入力"
          }
        >
          <label htmlFor="pagePath" className={styles.popoverLabel}>
            {isMove ? "移動するページのパス" : "新しいページのパス"}
          </label>
          <div className={styles.pathInputRow}>
            <input
              id="pagePath"
              ref={focusPathInput}
              type="text"
              className={
                error
                  ? `${styles.pathInput} ${styles.pathInputInvalid}`
                  : styles.pathInput
              }
              value={path}
              onChange={handlePathChange}
              onKeyDown={handlePathKeyDown}
              spellCheck={false}
              autoComplete="off"
            />
            <span className={styles.pathSuffix}>.md</span>
          </div>
          {error && <p className={styles.popoverError}>{error}</p>}
          <div className={styles.popoverActions}>
            <button
              type="button"
              className={docStyles.button}
              onClick={handleClose}
            >
              キャンセル
            </button>
            <button
              type="button"
              className={docStyles.buttonPrimary}
              onClick={handleCreate}
            >
              {isMove ? "移動" : "作成"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
