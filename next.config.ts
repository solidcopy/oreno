import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compiler: {
    // Crepe が内部で使う Vue の esm-bundler 版は、ビルド時のフラグ定義を求める
    // 定義しないと開発時のコンソールに警告が出るため、デフォルトに近い値を明示する
    define: {
      __VUE_OPTIONS_API__: true,
      __VUE_PROD_DEVTOOLS__: false,
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
    },
  },
  experimental: {
    serverActions: {
      // 大きな文書でも保存できるよう、Server Actionのボディ上限をデフォルト(1MB)から広げる
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;
