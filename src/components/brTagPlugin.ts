import {
  InitReady,
  remarkPluginsCtx,
  remarkStringifyOptionsCtx,
} from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { paragraphSchema } from "@milkdown/kit/preset/commonmark";
import { defaultHandlers } from "mdast-util-to-markdown";
import type { Handle } from "mdast-util-to-markdown";
import type { Break } from "mdast";
import type { RemarkPlugin } from "@milkdown/kit/transformer";

/**
 * 改行を HTML の <br> として保存し、Milkdown で扱えるようにするプラグイン群
 *
 * マークダウンの表はセル内に改行を書けないため、<br> として保存する
 * エディタ上では、Enter や Shift+Enter で入れる改行（hardbreak ノード）がこれに当たる
 * 何もしないと、読み込み時に <br> が文字のまま見えてしまい、
 * 書き出し時には改行が空白に置き換わって失われる
 *
 * 表の外でも、段落の末尾にある改行は <br> として保存する
 * マークダウンでは段落末尾の改行を表せず、何もしないと保存時に消えてしまう
 */

// mdast のノードのうち、このファイルで扱う部分だけの型
type MdNode = { type: string; value?: string; children?: MdNode[] };

/** <br> <br/> <br /> のいずれか（大文字小文字は問わない）にだけ当てはまる正規表現 */
const BR_TAG = /^<br\s*\/?>$/i;

/**
 * 構文木をたどり、次の <br> の html ノードを break ノードに変える
 * - 表のセルの中にあるもの
 * - 段落の末尾にあるもの（<br> だけの段落は、空行を保つ記法なので対象外）
 */
function replaceBrTags(node: MdNode, inCell: boolean) {
  if (!node.children) return;
  const nextInCell = inCell || node.type === "tableCell";
  const lastIndex = node.children.length - 1;
  node.children = node.children.map((child, index) => {
    const isTrailingInParagraph =
      node.type === "paragraph" && index === lastIndex && lastIndex > 0;
    if (
      (nextInCell || isTrailingInParagraph) &&
      child.type === "html" &&
      BR_TAG.test(child.value?.trim() ?? "")
    ) {
      return { type: "break" };
    }
    replaceBrTags(child, nextInCell);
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
const remarkBrTag: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(InitReady);
  const remarkPlugin: RemarkPlugin = {
    plugin: () => (tree) => {
      replaceBrTags(tree, false);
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
 * 表のセルの中と段落の末尾では <br> を出力し、それ以外は標準の処理に任せる
 */
const stringifyBreak: Handle = (node: Break, parent, state, info) => {
  if (state.stack.includes("tableCell")) return "<br>";
  if (parent?.type === "paragraph" && parent.children.at(-1) === node) {
    return "<br>";
  }
  return defaultHandlers.break(node, parent, state, info);
};

/**
 * 段落末尾の改行を書き出し対象に残す設定
 *
 * Milkdown 標準の段落の書き出しは、末尾の改行を捨ててしまう
 * 末尾に改行がある段落（改行だけの段落を除く）では、改行を含めてそのまま書き出す
 */
const keepTrailingBreak: MilkdownPlugin = (ctx) => {
  // スキーマは後続の処理で作られるため、それより前に実行される登録時に差し替える
  ctx.update(paragraphSchema.key, (prev) => (schemaCtx) => {
    const base = prev(schemaCtx);
    return {
      ...base,
      toMarkdown: {
        ...base.toMarkdown,
        runner: (state, node) => {
          const last = node.lastChild;
          const hasTrailingBreak =
            node.childCount > 1 &&
            last?.type.name === "hardbreak" &&
            !last.attrs.isInline;
          if (!hasTrailingBreak) {
            base.toMarkdown.runner(state, node);
            return;
          }
          state.openNode("paragraph");
          state.next(node.content);
          state.closeNode();
        },
      },
    };
  });
  return () => {};
};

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

export const brTagPlugin: MilkdownPlugin[] = [
  remarkBrTag,
  breakStringifyHandler,
  keepTrailingBreak,
];
