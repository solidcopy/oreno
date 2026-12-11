import type { Ctx, MilkdownPlugin } from "@milkdown/kit/ctx";
import {
  hardbreakSchema,
  listItemSchema,
  paragraphSchema,
} from "@milkdown/kit/preset/commonmark";
import { baseKeymap } from "@milkdown/kit/prose/commands";
import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import { EditorState, Selection, TextSelection } from "@milkdown/kit/prose/state";
import type { Command, Transaction } from "@milkdown/kit/prose/state";
import { $useKeymap } from "@milkdown/kit/utils";

/**
 * Enter と Shift+Enter の動作を変えるプラグイン
 *
 * - Enter: 段落の中では改行（hardbreak ノード）を入れる
 *   改行が2つ連続になるときは、元の改行を消して、従来の Enter（段落の分割など）を行う
 *   ただし表のセルの中では、そのまま改行を連続させる
 *   見出しなどの段落でない場所と、箇条書きの中では、従来の動作のまま
 * - Shift+Enter: 常に改行を入れる
 *   Milkdown 標準では、改行の直後にもう一度押すと改行が段落に置き換わる
 */

/** カーソルが、Enter で改行する段落にあるかどうか */
function isBreakableParagraph(ctx: Ctx, $pos: ResolvedPos): boolean {
  if ($pos.parent.type !== paragraphSchema.type(ctx)) return false;
  // 祖先に箇条書きの項目があれば対象外
  // （番号付きリストやチェックリストの項目も同じ list_item ノード）
  for (let depth = $pos.depth - 1; depth > 0; depth--) {
    if ($pos.node(depth).type === listItemSchema.type(ctx)) return false;
  }
  return true;
}

/**
 * ノードが、画面上で改行として見える hardbreak かどうか
 * isInline が true のものは、ファイル中のただの改行で、画面上は空白になるため除く
 */
function isLineBreak(ctx: Ctx, node: Node | null): boolean {
  return node?.type === hardbreakSchema.type(ctx) && !node.attrs.isInline;
}

/** 選択範囲を改行に置き換える */
function insertBreak(ctx: Ctx, tr: Transaction): Transaction {
  return (
    tr
      // この目印があると、Milkdown がコードブロックへの改行の挿入を取り消す
      .setMeta("hardbreak", true)
      .replaceSelectionWith(hardbreakSchema.type(ctx).create())
      .scrollIntoView()
  );
}

/**
 * tr を適用したあとの状態に対して command を実行し、その変更を tr に追加する
 * 1つのトランザクションにまとめることで、1回の「元に戻す」で全体が戻る
 */
function appendCommand(tr: Transaction, command: Command) {
  const state = EditorState.create({ doc: tr.doc, selection: tr.selection });
  command(state, (next) => {
    for (const step of next.steps) tr.step(step);
    tr.setSelection(Selection.fromJSON(tr.doc, next.selection.toJSON()));
  });
}

/** Enter の処理。false を返すと、従来の Enter の処理に任せる */
const enter =
  (ctx: Ctx): Command =>
  (state, dispatch) => {
    if (!(state.selection instanceof TextSelection)) return false;

    // 範囲選択しているときは、先に選択範囲を消してから判定する
    const tr = state.tr.deleteSelection();
    const { $from } = tr.selection;
    if (!isBreakableParagraph(ctx, $from)) return false;

    // 表のセルは段落を複数持てないため、常に改行を入れる
    const parent = $from.node(-1).type.name;
    const inCell = parent === "table_cell" || parent === "table_header";

    const breakBefore = isLineBreak(ctx, $from.nodeBefore);
    const breakAfter = isLineBreak(ctx, $from.nodeAfter);
    if (inCell || (!breakBefore && !breakAfter)) {
      dispatch?.(insertBreak(ctx, tr));
      return true;
    }

    // 改行が2つ連続になるので、隣の改行を消してから、従来の Enter の処理を行う
    // 改行ノードの大きさは1
    if (breakBefore) tr.delete($from.pos - 1, $from.pos);
    else tr.delete($from.pos, $from.pos + 1);

    // 段落の分割（引用内の空の段落なら、引用から抜ける）
    appendCommand(tr, baseKeymap.Enter);
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/**
 * Enter と Shift+Enter のショートカット
 * priority を指定して、Milkdown 標準の処理（priority は 50）より先に実行する
 */
const lineBreakKeymap = $useKeymap("lineBreakKeymap", {
  BreakOnEnter: {
    shortcuts: "Enter",
    priority: 100,
    command: enter,
  },
  AlwaysInsertBreak: {
    shortcuts: "Shift-Enter",
    priority: 100,
    command: (ctx) => (state, dispatch) => {
      if (!(state.selection instanceof TextSelection)) return false;
      dispatch?.(insertBreak(ctx, state.tr));
      return true;
    },
  },
});

export const lineBreakPlugin: MilkdownPlugin[] = [lineBreakKeymap].flat();
