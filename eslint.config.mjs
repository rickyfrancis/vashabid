import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const onlyTheAdapter =
  "Only the Anthropic adapter (src/lib/ai/anthropic/adapter.ts) imports the Anthropic SDK. Ask for a purpose through @/lib/ai.";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    ignores: ["src/lib/ai/anthropic/adapter.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@anthropic-ai/*"], message: onlyTheAdapter }] }],
      // `import()` and `require()`, which the rule above does not see.
      "no-restricted-syntax": [
        "error",
        ...["Literal[value=/^@anthropic-ai/]", "TemplateElement[value.raw=/^@anthropic-ai/]"].flatMap((name) =>
          ["ImportExpression", "CallExpression[callee.name='require']"].map((call) => ({
            message: onlyTheAdapter,
            selector: `${call} ${name}`,
          })),
        ),
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
