// As regras de code smells, num lugar só: valem no gate e no `pnpm lint`.
export const smellRules = (recommended, cognitiveComplexity = 15) => ({
  ...recommended,
  'sonarjs/cognitive-complexity': ['error', cognitiveComplexity],
  'sonarjs/no-duplicate-string': ['error', { threshold: 5 }],
  // Os pontos de segurança são da lane do Semgrep; aqui contariam duas vezes.
  'sonarjs/pseudo-random': 'off',
  'sonarjs/no-hardcoded-ip': 'off',
  'sonarjs/no-hardcoded-passwords': 'off',
  'sonarjs/publicly-writable-directories': 'off',
  'sonarjs/no-os-command-from-path': 'off',
  'sonarjs/x-powered-by': 'off',
  'sonarjs/content-length': 'off',
  'sonarjs/todo-tag': 'off',
});
