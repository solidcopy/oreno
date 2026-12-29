import { readFile } from "node:fs/promises";
import { resolveDocPath } from "@/lib/docPath";
import { walkPages } from "@/lib/walkPages";

/**
 * 文書ルート以下のすべてのページを、キーワードで検索するモジュール
 * ファイル一覧（fileIndex）は使わず、呼ばれるたびにフォルダを辿って調べる
 */

// 1ページに表示する該当行の最大数
export const MAX_HITS_PER_PAGE = 5;

/**
 * 該当行1行分の情報
 * ranges は、行の中でキーワードに該当する範囲（[開始, 終了) の文字位置）で、昇順かつ重ならない
 */
export type SearchHit = {
  // ファイル全体での行番号（フロントマターを含む、1始まり）
  line: number;
  text: string;
  ranges: [number, number][];
};

/**
 * 該当ページ1件分の情報
 * hits が空なら、ページ名だけが該当している
 * omitted が true なら、hits に載せきれない該当行がある
 */
export type SearchResult = {
  // 例: "/docs/hello"
  pagePath: string;
  hits: SearchHit[];
  omitted: boolean;
};

// 検索キーワードの区切りになる空白（半角・全角）
const KEYWORD_SEPARATOR = /[\s\u3000]+/;

/**
 * 入力された文字列を、空白区切りでキーワードに分ける
 */
export function splitKeywords(query: string): string[] {
  return query.split(KEYWORD_SEPARATOR).filter((keyword) => keyword !== "");
}

// 文字列を、正規表現の中でそのままの文字として使えるようにする
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * keywords をすべて含む（ページ名または内容のどちらかに含む）ページを、見付けた順に返す
 * 大文字小文字は区別しない
 * signal が中断されたら、次のページに進む前に例外を投げて検索をやめる
 */
export async function searchPages(
  keywords: string[],
  signal: AbortSignal,
): Promise<SearchResult[]> {
  if (keywords.length === 0) return [];

  // キーワードごとの判定用。"g" を付けないので、test を何度呼んでも状態を持たない
  const each = keywords.map(
    (keyword) => new RegExp(escapeRegExp(keyword), "i"),
  );
  // 強調する範囲を求める用。長いキーワードを先に試し、重なるときは長い方を優先する
  const all = new RegExp(
    [...keywords]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join("|"),
    "gi",
  );

  const results: SearchResult[] = [];
  for await (const slug of walkPages([], signal)) {
    const filePath = resolveDocPath(slug);
    if (!filePath) continue;
    const name = slug.join("/");
    const source = await readFile(filePath, "utf-8");

    // どのキーワードも、ページ名か内容のどちらかに含まれていなければならない
    if (!each.every((regExp) => regExp.test(name) || regExp.test(source))) {
      continue;
    }

    const hits: SearchHit[] = [];
    let omitted = false;
    for (const [index, rawLine] of source.split("\n").entries()) {
      const text = rawLine.replace(/\r$/, "");
      const ranges = [...text.matchAll(all)].map(
        (match) =>
          [match.index, match.index + match[0].length] as [number, number],
      );
      if (ranges.length === 0) continue;
      if (hits.length === MAX_HITS_PER_PAGE) {
        omitted = true;
        break;
      }
      hits.push({ line: index + 1, text, ranges });
    }
    results.push({ pagePath: "/" + name, hits, omitted });
  }
  return results;
}
