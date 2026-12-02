import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/**", "data/**", "management/**"] },
  js.configs.recommended,
  {
    // Server, crawl, scripts and tests: Node, nothing from the DOM.
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.node,
    },
  },
  {
    // The page's own scripts, served as they are (no bundler): the DOM only.
    files: ["public/**/*.js"],
    languageOptions: { globals: globals.browser },
  },
  {
    // Pure code shared by the server and the page: neither the DOM nor Node's
    // own modules, so it runs in both and in the tests alike.
    files: ["src/shared/**/*.js"],
    languageOptions: { globals: {} },
  },
];
