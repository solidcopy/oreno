import { unified } from "unified";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";

/**
 * 検索結果から開いたページで、該当行の位置までスクロールするための、
 * Markdownの行と描画後の要素を結び付けるモジュール
 *
 * 描画後の本文（Milkdown）からは、元のMarkdownの行は分からない
 * そこで、行を含むブロック（段落・見出しなど）の文字列を構文木から求め、
 * 描画された要素のうち、同じ文字列で始まるものを探す
 */

// remark が作る構文木（mdast）のうち、ここで使う部分だけの型
type MdNode = {
  type: string;
  value?: string;
  alt?: string;
  children?: MdNode[];
  position?: { start: { line: number }; end: { line: number } };
};

// 文字列の照合に使う長さ
// 描画後の文字列とは、記法の違い（エスケープなど）で末尾が食い違いやすいので、先頭だけを比べる
const KEY_LENGTH = 30;

// 空白の違いを無視して比べるため、連続する空白を1つにそろえて先頭を切り出す
export function toKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, KEY_LENGTH);
}

// ブロックの中の表示用の文字列を集める（記号は取り除く）
function collectText(node: MdNode): string {
  if (node.type === "text" || node.type === "inlineCode") {
    return node.value ?? "";
  }
  if (node.type === "image") return node.alt ?? "";
  if (node.type === "break") return " ";
  return (node.children ?? []).map(collectText).join("");
}

// 文字を直接持つブロックの種類
const TEXT_BLOCKS = new Set(["paragraph", "heading", "tableCell"]);

type Block = { startLine: number; endLine: number; key: string };

// 構文木をたどり、文字を持つブロックを文書の上から順に集める
function collectBlocks(node: MdNode, blocks: Block[]): void {
  if ((TEXT_BLOCKS.has(node.type) || node.type === "code") && node.position) {
    blocks.push({
      startLine: node.position.start.line,
      endLine: node.position.end.line,
      key: toKey(node.type === "code" ? (node.value ?? "") : collectText(node)),
    });
    return;
  }
  for (const child of node.children ?? []) collectBlocks(child, blocks);
}

/**
 * line 行目（1始まり）を含むブロックの照合用の文字列と、
 * 同じ文字列のブロックが文書の中でそれより前に何個あるか（occurrence）を返す
 * 該当するブロックがない（フロントマターや空行など）ときは null
 */
export function findScrollTarget(
  markdown: string,
  line: number,
): { key: string; occurrence: number } | null {
  const tree = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkFrontmatter)
    .parse(markdown) as MdNode;
  const blocks: Block[] = [];
  collectBlocks(tree, blocks);

  const index = blocks.findIndex(
    (block) => block.startLine <= line && line <= block.endLine,
  );
  if (index < 0 || blocks[index].key === "") return null;

  const { key } = blocks[index];
  const occurrence = blocks
    .slice(0, index)
    .filter((block) => block.key === key).length;
  return { key, occurrence };
}
