import {
  InitReady,
  remarkPluginsCtx,
  remarkStringifyOptionsCtx,
} from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { defaultHandlers } from "mdast-util-to-markdown";
import type { Handle } from "mdast-util-to-markdown";
import type { RemarkPlugin } from "@milkdown/kit/transformer";

/**
 * 表のセル内の改行を Milkdown で扱えるようにするプラグイン群
 *
 * マークダウンの表はセル内に改行を書けないため、HTML の <br> として保存する
 * エディタ上では、Enter や Shift+Enter で入れる改行（hardbreak ノード）がこれに当たる
 * 何もしないと、読み込み時に <br> が文字のまま見えてしまい、
 * 書き出し時には改行が空白に置き換わって失われる
 */

// mdast のノードのうち、このファイルで扱う部分だけの型
type MdNode = { type: string; value?: string; children?: MdNode[] };

/** <br> <br/> <br /> のいずれか（大文字小文字は問わない）にだけ当てはまる正規表現 */
const BR_TAG = /^<br\s*\/?>$/i;

/** 構文木をたどり、表のセルの中にある <br> の html ノードを break ノードに変える */
function replaceBrInCells(node: MdNode, inCell: boolean) {
  if (!node.children) return;
  const nextInCell = inCell || node.type === "tableCell";
  node.children = node.children.map((child) => {
    if (nextInCell && child.type === "html" && BR_TAG.test(child.value?.trim() ?? "")) {
      return { type: "break" };
    }
    replaceBrInCells(child, nextInCell);
    return child;
  });
}

/**
 * 読み込み時に、セル内の <br> を改行（break ノード）へ変換する remark プラグイン
 *
 * Milkdown 標準の remark-preserve-empty-line が、空行を保つ目的で
 * すべての <br> の html ノードを取り除いてしまう
 * 取り除かれる前に変換するため、remark プラグインの並びの先頭に差し込んでいる
 * （$remark は末尾に追加するので使えない）
 */
const remarkTableBreak: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(InitReady);
  const remarkPlugin: RemarkPlugin = {
    plugin: () => (tree) => {
      replaceBrInCells(tree as MdNode, false);
    },
    options: {},
  };
  ctx.update(remarkPluginsCtx, (plugins) => [remarkPlugin, ...plugins]);
  return () => {
    ctx.update(remarkPluginsCtx, (plugins) =>
      plugins.filter((p) => p !== remarkPlugin),
    );
  };
};

/**
 * 改行の書き出し処理
 * 表のセルの中では <br> を出力し、それ以外は標準の処理に任せる
 */
const stringifyBreak: Handle = (node, parent, state, info) =>
  state.stack.includes("tableCell")
    ? "<br>"
    : defaultHandlers.break(node, parent, state, info);

/** 書き出し時に stringifyBreak を使うようにする設定 */
const breakStringifyHandler: MilkdownPlugin = (ctx) => () => {
  ctx.update(remarkStringifyOptionsCtx, (options) => ({
    ...options,
    handlers: {
      ...options.handlers,
      break: stringifyBreak,
    },
  }));
};

export const tableBreakPlugin: MilkdownPlugin[] = [
  remarkTableBreak,
  breakStringifyHandler,
];
