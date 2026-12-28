import { searchPages, splitKeywords } from "@/lib/fullTextSearch";

// 文書ルートフォルダの内容は実行時に変わるため、ビルド時に固定されないようにする
export const dynamic = "force-dynamic";

// 全文検索を実行して、結果をJSONで返す Route Handler
// 検索キーワードはクエリ文字列 q で受け取る
// Server Action ではなくこちらを使うのは、画面を離れたときにブラウザが
// リクエストを中断すると request.signal が通知され、検索を途中でやめられるため
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  try {
    const results = await searchPages(splitKeywords(q), request.signal);
    return Response.json({ results });
  } catch (error) {
    // 中断されたときは、返す相手がいないので中身のない応答にする
    if (request.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    throw error;
  }
}
