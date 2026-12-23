import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist", "docs/legacy"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ["apps/web/src/**"], languageOptions: { globals: globals.browser } },
  { files: ["apps/web/src/**/*.{ts,tsx}"], ...reactHooks.configs.flat.recommended },
  { files: ["apps/api/**", "*.config.*"], languageOptions: { globals: globals.node } },
  prettier,
);
