import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import type { Handler } from "mdast-util-to-hast";

/**
 * rehypeSanitize の既定スキーマ（許可するタグ・属性の一覧）を複製し、
 * rehypeHighlight が付与する class 属性だけ追加で許可したもの
 *
 * rehypeHighlight はコードの構文要素ごとに <code class="hljs"> や
 * <span class="hljs-keyword"> のような class 属性を付けることで色分けを
 * 表現する
 * 既定のスキーマは class 属性を許可していないため、そのままだと
 * rehypeSanitize がこれらをすべて取り除いてしまい、色分けが効かない
 */
const sanitizeSchema = structuredClone(defaultSchema);
sanitizeSchema.attributes = sanitizeSchema.attributes ?? {};
sanitizeSchema.attributes.code = [
  ...(sanitizeSchema.attributes.code ?? []),
  "className",
];
// 下線の <u> を許可する（既定のスキーマには含まれていない）
// 上付きの <sup>、下付きの <sub> は既定で許可されている
sanitizeSchema.tagNames = [...(sanitizeSchema.tagNames ?? []), "u"];
sanitizeSchema.attributes.span = [
  ...(sanitizeSchema.attributes.span ?? []),
  "className",
];
// フロントマターの表示（下の frontmatterHandler）で付ける class 属性を許可する
sanitizeSchema.attributes.div = [
  ...(sanitizeSchema.attributes.div ?? []),
  "className",
];

/**
 * 先頭のフロントマター（構文木の yaml ノード）を HTML の構文木に変換する
 * 編集モードのフロントマターのブロックと同じ見た目にするため、
 * 見出し用の div と、YAML として色分けするコードブロックを並べる
 * 見た目は globals.css の .markdown-body .frontmatter で付ける
 */
const frontmatterHandler: Handler = (state, node) => {
  const result = {
    type: "element" as const,
    tagName: "div",
    properties: { className: ["frontmatter"] },
    children: [
      {
        type: "element" as const,
        tagName: "div",
        properties: { className: ["frontmatter-label"] },
        children: [{ type: "text" as const, value: "フロントマター" }],
      },
      {
        type: "element" as const,
        tagName: "pre",
        properties: {},
        children: [
          {
            type: "element" as const,
            tagName: "code",
            properties: { className: ["language-yaml"] },
            children: [
              { type: "text" as const, value: (node as { value: string }).value },
            ],
          },
        ],
      },
    ],
  };
  state.patch(node, result);
  return result;
};

/**
 * マークダウン文字列を HTML 文字列に変換する
 *
 * unified というライブラリのパイプラインを使っている
 * 処理は左から右へ流れる
 *   remarkParse   : マークダウンの文字列を構文木（AST）に変換する
 *   remarkGfm     : GitHub Flavored Markdown（表、取り消し線など）を解釈できるようにする
 *   remarkFrontmatter: 先頭の --- で囲んだ部分を、フロントマターとして解釈できるようにする
 *   remarkRehype  : マークダウンの構文木を HTML の構文木に変換する
 *   rehypeHighlight: コードブロックの中身を構文解析し、キーワードや文字列などの
 *                    トークンごとに class 属性（hljs-xxx）を付与する
 *   rehypeSanitize: HTML構文木から <script> など危険な要素・属性を取り除く
 *   rehypeStringify: HTML の構文木を実際の HTML 文字列に変換する
 *
 * rehypeSanitize を挟んでいるのは、この関数の戻り値をブラウザ側で
 * dangerouslySetInnerHTML を使ってそのまま描画するため
 * 文書ファイルは誰でも編集できる想定なので、悪意のあるスクリプトが
 * 埋め込まれても実行されないようにしている
 * マークダウン中の生のHTML（下線の <u> など）は、remarkRehype に
 * allowDangerousHtml を指定して HTML の構文木へ残し、rehypeRaw で
 * 要素として解釈させる
 * 危険な要素は、後段の rehypeSanitize が取り除く
 * rehypeHighlight を rehypeSanitize より前に置いているのは、
 * サニタイズ後の構文木には自由な HTML 要素を追加しにくいため
 * （サニタイズ前に済ませ、その結果だけを上のスキーマで許可する）
 */
export async function markdownToHtml(markdown: string): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkFrontmatter)
    .use(remarkRehype, {
      allowDangerousHtml: true,
      handlers: { yaml: frontmatterHandler },
    })
    .use(rehypeRaw)
    .use(rehypeHighlight)
    .use(rehypeSanitize, sanitizeSchema)
    .use(rehypeStringify)
    .process(markdown);

  return String(file);
}
