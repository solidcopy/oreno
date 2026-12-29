import type { Node } from "@milkdown/kit/prose/model";
import { Fragment, Slice } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorState } from "@milkdown/kit/prose/state";
import {
  CodeMirrorBlock,
  codeBlockConfig,
} from "@milkdown/kit/component/code-block";
import {
  codeBlockSchema,
  paragraphSchema,
} from "@milkdown/kit/preset/commonmark";
import {
  $node,
  $nodeSchema,
  $prose,
  $remark,
  $view,
} from "@milkdown/kit/utils";
import remarkFrontmatter from "remark-frontmatter";

/**
 * マークダウンの先頭にある YAML のフロントマター（--- で囲んだ部分）を
 * Milkdown で扱うためのプラグイン群
 *
 * フロントマターは、通常のコードブロック（code_block）とは別の
 * 「frontmatter」ノードとして持つ
 * 何もしないと、先頭の --- が水平線として、中身が段落として読み込まれ、
 * 保存時に *** や行末の \ へ書き換わってしまう
 *
 * 次の仕組みで構成している
 * - 読み込みと書き出し: remark-frontmatter が、先頭の --- で囲んだ部分を
 *   構文木の「yaml」ノードとして読み書きする。yaml ノードと frontmatter ノードを
 *   相互に変換する（--- は frontmatter ノードの中身に含めない）
 * - 位置の制限: doc の中身を「frontmatter? block+」にして、先頭にしか置けないようにする
 *   frontmatter を block グループに入れないので、他の位置には置けず、
 *   先頭より前に段落を置くこともできない（先頭より前にカーソルを置けなくなる）
 * - 表示: 通常のコードブロックと同じ CodeMirror の表示を使い、YAML として色分けする
 *   見た目の違いは globals.css で付ける
 * - 入力: 文書の先頭の段落で --- を入力して Enter を押すと挿入する
 */

/** フロントマターのノード */
const frontmatterSchema = $nodeSchema("frontmatter", () => ({
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  // 表示のコードブロック（CodeMirrorBlock）がこの属性を見て色分けする言語を決める
  attrs: { language: { default: "yaml", validate: "string" } },
  // 通常のコードブロックの <pre> より先に判定する
  parseDOM: [
    { tag: "pre[data-frontmatter]", preserveWhitespace: "full", priority: 60 },
  ],
  toDOM: () => ["pre", { "data-frontmatter": "" }, ["code", 0]],
  parseMarkdown: {
    match: ({ type }) => type === "yaml",
    runner: (state, node, type) => {
      state.openNode(type);
      if (node.value) state.addText(node.value as string);
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "frontmatter",
    runner: (state, node) => {
      state.addNode("yaml", undefined, node.content.firstChild?.text || "");
    },
  },
}));

/**
 * 文書全体のノード
 * 標準の doc とほぼ同じで、先頭にだけフロントマターを置けるようにしている
 * 同じ名前（doc）で登録すると、標準のものを置き換える
 */
const docSchemaWithFrontmatter = $node("doc", () => ({
  content: "frontmatter? block+",
  parseMarkdown: {
    match: ({ type }) => type === "root",
    runner: (state, node, type) => {
      state.injectRoot(node, type);
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "doc",
    runner: (state, node) => {
      state.openNode("root");
      state.next(node.content);
    },
  },
}));

/**
 * 先頭の --- で囲んだ部分を、remark-frontmatter が yaml ノードとして読み込む
 * $remark は、オプションを渡さないと空のオブジェクトを渡してしまい、
 * remark-frontmatter がエラーにするため、"yaml" を明示している
 */
const remarkFrontmatterPlugin = $remark(
  "remarkFrontmatter",
  () => remarkFrontmatter,
  "yaml",
);

/**
 * コードブロックの表示用に、言語名から色分けの定義を探す部品を作る
 * Milkdown 標準の部品（LanguageLoader）は公開されていないため、
 * 使われているメソッド（getAll と load）だけを同じ形で用意している
 * 標準の部品は別名（yml など）でしか探せず "yaml" が見つからないため、
 * 名前でも探している
 */
function createLanguageLoader(
  languages: ConstructorParameters<typeof CodeMirrorBlock>[4]["languages"],
) {
  return {
    getAll: () =>
      languages.map((language) => ({
        name: language.name,
        alias: language.alias,
      })),
    load: (languageName: string) => {
      const name = languageName.toLowerCase();
      const language = languages.find(
        (language) =>
          language.name.toLowerCase() === name || language.alias.includes(name),
      );
      if (!language) return Promise.resolve(undefined);
      return language.support
        ? Promise.resolve(language.support)
        : language.load();
    },
  } as unknown as ConstructorParameters<typeof CodeMirrorBlock>[3];
}

/**
 * フロントマターの表示
 * 通常のコードブロックと同じ表示で、見た目を変えるためのクラスだけを足している
 */
class FrontmatterBlock extends CodeMirrorBlock {
  constructor(...args: ConstructorParameters<typeof CodeMirrorBlock>) {
    super(...args);
    this.dom.classList.add("milkdown-frontmatter");
  }
}

const frontmatterView = $view(frontmatterSchema.node, (ctx) => {
  const config = ctx.get(codeBlockConfig.key);
  const loader = createLanguageLoader(config.languages);
  return (node, view, getPos) =>
    new FrontmatterBlock(node, view, getPos, loader, config);
});

/**
 * カーソルが、文書の先頭の段落にあるときに、その段落でカーソルより前にある文字列を返す
 * そうでないとき（先頭の段落でない、範囲選択している、など）は null を返す
 */
function textBeforeCursorInFirstParagraph(
  state: EditorState,
  paragraphType: Node["type"],
): string | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.depth !== 1 || $from.index(0) !== 0) return null;
  if ($from.parent.type !== paragraphType) return null;
  return $from.parent.textBetween(0, $from.parentOffset);
}

/**
 * フロントマターの入力と貼り付けを扱うプラグイン
 *
 * 入力: 文書の先頭の段落で --- を入力して Enter を押すと、フロントマターを挿入する
 * 標準では --- を入力した時点で水平線に変わってしまうため、先頭の段落では
 * 3文字目の入力を、水平線に変えずそのまま文字として入れている
 * カーソルより後ろに文字があるときは、それは先頭の段落として残る
 *
 * 貼り付け: フロントマターをコピーして貼り付けたとき、文書の先頭以外へは
 * 通常のコードブロックとして貼り付ける
 */
const frontmatterInputPlugin = $prose((ctx) => {
  const paragraphType = paragraphSchema.type(ctx);
  const frontmatterType = frontmatterSchema.type(ctx);
  const codeBlockType = codeBlockSchema.type(ctx);

  return new Plugin({
    key: new PluginKey("frontmatterInput"),
    props: {
      handleTextInput(view, from, to, text) {
        if (text !== "-" || from !== to) return false;
        if (
          textBeforeCursorInFirstParagraph(view.state, paragraphType) !== "--"
        ) {
          return false;
        }
        view.dispatch(view.state.tr.insertText(text, from, to));
        return true;
      },

      handleKeyDown(view, event) {
        if (event.key !== "Enter" || view.composing || event.isComposing) {
          return false;
        }
        if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
          return false;
        }
        const { state } = view;
        if (textBeforeCursorInFirstParagraph(state, paragraphType) !== "---") {
          return false;
        }

        // 段落の先頭の --- を消して、その段落の前に空のフロントマターを挿入する
        // カーソルより後ろの文字は段落に残る
        const { $from } = state.selection;
        const tr = state.tr.delete($from.start(), $from.pos);
        tr.insert(0, frontmatterType.create());
        // フロントマターの中（先頭）にカーソルを置く
        tr.setSelection(TextSelection.create(tr.doc, 1));
        view.dispatch(tr.scrollIntoView());
        return true;
      },

      transformPasted(slice, view) {
        // 文書の先頭にフロントマターがなく、貼り付け先が先頭の段落の先頭なら、
        // そのままフロントマターとして貼り付ける
        const { $from } = view.state.selection;
        const atStart =
          view.state.doc.firstChild?.type !== frontmatterType &&
          $from.depth === 1 &&
          $from.index(0) === 0 &&
          $from.parentOffset === 0;
        if (atStart) return slice;

        let changed = false;
        const nodes: Node[] = [];
        slice.content.forEach((node) => {
          if (node.type === frontmatterType) {
            changed = true;
            nodes.push(
              codeBlockType.create({ language: "yaml" }, node.content),
            );
          } else {
            nodes.push(node);
          }
        });
        return changed
          ? new Slice(Fragment.fromArray(nodes), slice.openStart, slice.openEnd)
          : slice;
      },
    },
  });
});

export const frontmatterPlugin = [
  remarkFrontmatterPlugin,
  docSchemaWithFrontmatter,
  frontmatterSchema,
  frontmatterView,
  frontmatterInputPlugin,
].flat();
