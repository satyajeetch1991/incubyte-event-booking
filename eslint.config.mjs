import tseslint from "typescript-eslint";

export default [
  {
    ignores: [
      ".local/**",
      "**/test-results/**",
      "**/dist/**",
      "**/coverage/**",
      "prompts/**",
      ".github/modernize/.runtime/**",
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
