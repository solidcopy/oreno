import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { editorViewOptionsCtx } from "@milkdown/kit/core";
import type { Fragment, Node, Slice } from "@milkdown/kit/prose/model";
import { Plugin } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

/**
 * コピーをプレーンテキストにするプラグイン
 *
 * 見出しや強調などの記法は付けず、文字だけをクリップボードに入れる
 * Milkdown 標準のクリップボードのプラグインは、コピー時に Markdown を
 * text/plain に入れる
 * ProseMirror は、プラグインの props より先にエディタ本体の props を使うため、
 * editorViewOptionsCtx に clipboardTextSerializer を指定して標準の処理を上書きする
 */

/** インラインの要素を文字列にする。改行はバックスラッシュを付けず \n にする */
function inlineToText(node: Node): string {
  if (node.isText) return node.text ?? "";
  if (node.type.name === "hardbreak") return "\n";
  // 画像などの文字を持たない要素は、何も出さない
  let text = "";
  node.forEach((child) => {
    text += inlineToText(child);
  });
  return text;
}

/** 2行目以降の行頭に空白を足す（リストの入れ子の字下げ） */
function indentFollowingLines(text: string, indent: string): string {
  return text
    .split("\n")
    .map((line, i) => (i === 0 || line === "" ? line : indent + line))
    .join("\n");
}

/** 子のブロックを文字列にして、空でないものを separator で連結する */
function childrenToText(parent: Node | Fragment, separator: string): string {
  const texts: string[] = [];
  parent.forEach((child) => {
    const text = blockToText(child);
    if (text !== "") texts.push(text);
  });
  return texts.join(separator);
}

/** ブロックの要素を文字列にする */
function blockToText(node: Node): string {
  switch (node.type.name) {
    case "list_item": {
      // label は表示されている項目の記号（連番なら "1."、連番なしなら "•"）
      const marker =
        node.attrs.listType === "ordered" ? `${node.attrs.label} ` : "- ";
      const body = childrenToText(node, "\n");
      return marker + indentFollowingLines(body, " ".repeat(marker.length));
    }
    case "bullet_list":
    case "ordered_list":
    case "table":
      // リストの項目の間は空行を入れず、1つ改行する
      // 表の行も同様に1つ改行する
      return childrenToText(node, "\n");
    case "table_header_row":
    case "table_row":
      // ヘッダー行（1行目）と通常の行は、ノードの名前が違う
      // セルは空白1つで区切る
      return childrenToText(node, " ");
    case "table_header":
    case "table_cell":
      // セル内の改行はそのまま残す
      return childrenToText(node, "\n");
    case "hr":
      return "---";
    case "blockquote":
      // 中のブロックの間の空行も含めて、すべての行の行頭に "> " を付ける
      // 入れ子の引用は "> > " になる
      return childrenToText(node, "\n\n")
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    default:
      if (node.isTextblock) return inlineToText(node);
      if (node.isLeaf) return "";
      // 引用などの入れ物は、中のブロックを空行で区切る
      return childrenToText(node, "\n\n");
  }
}

export const plainTextCopyPlugin: MilkdownPlugin = $prose((ctx) => {
  ctx.update(editorViewOptionsCtx, (prev) => ({
    ...prev,
    // ブロックの間は空行を入れる
    clipboardTextSerializer: (slice: Slice) =>
      childrenToText(slice.content, "\n\n"),
  }));

  // ProseMirror のプラグインとしてやることはないため、空のプラグインを返す
  // $prose はプラグインを返す必要があり、ctx を使える場面として使っている
  return new Plugin({});
});
