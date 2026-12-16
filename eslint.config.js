import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Where SQL may live: the database layer (connection, transactions,
 * migrations) and the repositories. Tests may also query the database
 * directly to prove its constraints hold.
 */
const REPOSITORY_LAYER = ["server/src/db/**", "server/src/**/*Repository.ts"];
const TESTS = ["**/test/**", "**/*.test.{ts,tsx}"];

// A string that starts like a SQL statement. Upper case only, so UI text such
// as "Select a state" does not match.
const SQL_START = String.raw`/^\s*(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|WITH\s+\w+\s+AS|CREATE|ALTER|DROP|TRUNCATE|BEGIN|COMMIT|ROLLBACK)\b/`;
const SQL_MESSAGE = "SQL belongs in the repository layer (server/src/db or a *Repository.ts file).";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // A leading underscore marks a value that is unused on purpose.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["server/**/*.ts", "shared/**/*.ts", "e2e/**/*.ts", "*.js", "*.cjs"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["client/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    files: ["client/**/*.tsx"],
    ...jsxA11y.flatConfigs.recommended,
  },
  {
    // Architecture: only the repository layer writes SQL. dependency-cruiser
    // checks the imports; this checks the strings it cannot see.
    files: ["**/*.{ts,tsx}"],
    ignores: [...REPOSITORY_LAYER, ...TESTS],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${SQL_START}]`, message: SQL_MESSAGE },
        { selector: `TemplateElement[value.raw=${SQL_START}]`, message: SQL_MESSAGE },
      ],
    },
  },
);
