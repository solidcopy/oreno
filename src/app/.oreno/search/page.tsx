import { connection } from "next/server";
import { getRootDirName } from "@/lib/docPath";
import { loadProjectSettings } from "@/lib/projectSettings";
import { loadSidebarData } from "@/lib/userSettings";
import SearchPage from "./SearchPage";

// 検索そのものはここでは行わず、画面が開いてから ./query の Route Handler に頼む
// 検索キーワードは、ヘッダーの検索欄に入れ直すため、クエリ文字列 q から受け取って画面に渡す
export default async function SearchRoute(props: PageProps<"/.oreno/search">) {
  await connection();

  const { q } = await props.searchParams;
  const query = typeof q === "string" ? q : "";

  const { projectName } = await loadProjectSettings();
  const sidebar = await loadSidebarData();

  return (
    <SearchPage
      rootDirName={getRootDirName()}
      projectName={projectName}
      sidebar={sidebar}
      query={query}
    />
  );
}
