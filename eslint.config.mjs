import tseslint from "typescript-eslint";

export default [
  { ignores: ["**/dist/**", "**/coverage/**", "prompts/**"] },
  ...tseslint.configs.recommended,
];
