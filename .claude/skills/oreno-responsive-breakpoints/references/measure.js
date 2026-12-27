// ヘッダーが1行に収まるのに必要な幅を、状態ごとに測る
// Claude in Chrome の javascript_tool に、このファイルの中身をそのまま貼って実行する
// 開発サーバー(http://localhost:3030)で開いたページ(例: /index)の上で実行すること
// (iframe で同じオリジンのページを開くため)
//
// 戻り値は JSON。各項目の意味は SKILL.md を参照

// 先頭の await は、javascript_tool が非同期の結果を待って返すために必要
await (async () => {
  // ---- 調整する値(SKILL.md の「前提の値」) ----
  const P = {
    nameMid: 140, // 中間幅で、プロジェクト名に最低限確保する幅(px)
    minBody: 400, // 中間幅で、サイドバーを開いたときに本文に最低限確保する幅(px)
    sidebarRatio: 0.3, // 中間幅のサイドバーの最大幅(画面幅に対する割合)
    pcFrameWidth: 1400, // PC用のレイアウトで測るときの iframe の幅(PC側の境界より十分広くする)
    midFrameWidth: 900, // 中間用のレイアウトで測るときの iframe の幅(中間の範囲の中にする)
  };
  const STATES = {
    docView: { url: "/index", mode: "view" },
    docEdit: { url: "/index", mode: "edit" },
    docNew: { url: "/zz-responsive-check-not-exists", mode: null },
    screenOrphaned: { url: "/.oreno/orphaned_pages_check", mode: null },
    screenLinkBroken: { url: "/.oreno/link_broken_check", mode: null },
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const find = (d, part, name) =>
    d.querySelector(`[class*="${part}-module"][class*="__${name}"]`);

  async function open(url, width) {
    const f = document.createElement("iframe");
    f.src = url;
    f.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:700px;border:0;visibility:hidden`;
    document.body.appendChild(f);
    await new Promise((r) => f.addEventListener("load", r, { once: true }));
    for (let i = 0; i < 100; i++) {
      if (f.contentDocument && find(f.contentDocument, "Header", "toolbar")) break;
      await sleep(100);
    }
    await sleep(800);
    return f;
  }

  // 文書ページのモードを、ラベルのボタンを押して目的のモードにする
  // ボタンのラベルは画面から隠れていても DOM にあるので、幅に関係なく探せる
  async function setMode(f, mode) {
    const d = f.contentDocument;
    const label = mode === "edit" ? "編集モードに切り替え" : "表示モードに切り替え";
    const button = [...d.querySelectorAll("button")].find((b) => b.textContent.includes(label));
    if (button) {
      button.click();
      await sleep(1500);
    }
  }

  // ヘッダーを「中身の幅」で並べたときの幅(=1行に収めるのに必要な幅)を測る
  // 空きを埋める要素(spacer)は幅0になり、縮む要素は縮まない大きさで数える
  function requiredWidth(f, nameCap) {
    const d = f.contentDocument;
    const toolbar = find(d, "Header", "toolbar");
    const name = find(d, "Header", "rootLink");
    const box = find(d, "PageJumpBox", "box");
    // プロジェクト名は、上限に届く長さにそろえる
    name.textContent = "あ".repeat(60);
    name.style.maxWidth = `${nameCap}px`;
    name.style.flex = "none";
    // 保存状態は、最も幅のある文言にする
    const status = d.querySelector('[class*="Header-module"][class*="__saveStatus"]');
    if (status && !status.className.includes("saveStatusNew")) status.textContent = "（保存失敗）";
    // ページ移動の入力欄は、最小の幅にする
    box.style.width = getComputedStyle(box).minWidth;
    box.style.flexShrink = "0";
    toolbar.style.width = "max-content";
    return toolbar.getBoundingClientRect().width;
  }

  const result = { params: P, pc: {}, mid: {} };
  let scrollbar = 0;

  for (const [layout, frameWidth] of [["pc", P.pcFrameWidth], ["mid", P.midFrameWidth]]) {
    for (const [state, s] of Object.entries(STATES)) {
      const f = await open(s.url, frameWidth);
      if (s.mode) await setMode(f, s.mode);
      const d = f.contentDocument;
      const name = find(d, "Header", "rootLink");
      // PC のプロジェクト名の上限は CSS の max-width から読む。中間は確保したい最小の幅
      const cap = layout === "pc" ? parseFloat(getComputedStyle(name).maxWidth) : P.nameMid;
      result[layout][state] = Math.ceil(requiredWidth(f, cap));
      // 測る環境によってスクロールバーの幅が違い(オーバーレイ表示なら0)、結果がぶれるので、
      // 通常のデスクトップのブラウザの幅(15px)以上として数える
      scrollbar = Math.max(f.contentWindow.innerWidth - d.documentElement.clientWidth, 15);
      if (layout === "mid" && state === "docView") {
        const pm = d.querySelector(".ProseMirror");
        if (pm) {
          const cs = getComputedStyle(pm);
          result.editorPadding = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        }
      }
      f.remove();
    }
  }

  // 縦スクロールバーの分は、メディアクエリの幅には含まれ、ヘッダーの幅には含まれない
  result.scrollbar = scrollbar;
  const max = (o) => Math.max(...Object.values(o));
  result.pcRequired = max(result.pc) + scrollbar;
  result.midHeaderRequired = max(result.mid) + scrollbar;
  // サイドバー(画面の sidebarRatio まで)を開いても、本文の幅が minBody 以上になる画面幅
  result.midBodyRequired = Math.ceil((P.minBody + (result.editorPadding ?? 80)) / (1 - P.sidebarRatio));
  const up10 = (n) => Math.ceil(n / 10) * 10;
  result.suggest = {
    // この幅「以上」でその段階のレイアウトを使う。CSS の max-width には、この値 - 1 を書く
    pcMin: up10(result.pcRequired),
    midMin: up10(Math.max(result.midHeaderRequired, result.midBodyRequired)),
  };
  return JSON.stringify(result, null, 1);
})();
