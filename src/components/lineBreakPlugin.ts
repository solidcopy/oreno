import type { Ctx, MilkdownPlugin } from "@milkdown/kit/ctx";
import {
  hardbreakSchema,
  paragraphSchema,
} from "@milkdown/kit/preset/commonmark";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { Command, Transaction } from "@milkdown/kit/prose/state";
import { $useKeymap } from "@milkdown/kit/utils";

/**
 * Enter と Shift+Enter の動作を変えるプラグイン
 *
 * - Enter: 表のセルの中では改行（hardbreak ノード）を入れる
 *   それ以外の場所では、従来の動作（段落の分割など）のまま
 * - Shift+Enter: 常に改行を入れる
 *   Milkdown 標準では、改行の直後にもう一度押すと改行が段落に置き換わる
 */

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

/** Enter の処理。false を返すと、従来の Enter の処理に任せる */
const enter =
  (ctx: Ctx): Command =>
  (state, dispatch) => {
    if (!(state.selection instanceof TextSelection)) return false;

    // 範囲選択しているときは、先に選択範囲を消してから判定する
    const tr = state.tr.deleteSelection();
    const { $from } = tr.selection;
    if ($from.parent.type !== paragraphSchema.type(ctx)) return false;

    // 表のセルは段落を複数持てないため、段落を分割せず改行を入れる
    const parent = $from.node(-1).type.name;
    if (parent !== "table_cell" && parent !== "table_header") return false;

    dispatch?.(insertBreak(ctx, tr));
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
