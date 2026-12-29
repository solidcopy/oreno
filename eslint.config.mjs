import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  // 型情報を使うルールは、tsconfig.jsonの対象であるTypeScriptのファイルだけに適用する
  // nextTsによる重大度の調整を上書きしないように、nextTsより前に置く
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // onClick={async () => ...} のように、JSXの属性へasync関数を渡す書き方は許可する
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      // Server Actionはawaitがなくてもasyncにする必要があるため無効にする
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  ...nextTs,
  {
    rules: {
      eqeqeq: "error",
    },
  },
  // Prettierによる整形と衝突するルールを無効にする
  // ほかの設定を上書きできるように、ルールの設定の最後に置く
  eslintConfigPrettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
