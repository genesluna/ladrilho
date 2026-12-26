import sonarjs from 'eslint-plugin-sonarjs';
import tsParser from '@typescript-eslint/parser';

const cognitiveComplexity = Number(process.env.QG_SMELLS_COMPLEXITY) || 15;

const rules = {
  ...sonarjs.configs.recommended.rules,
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
};

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/*.d.ts',
      '**/*.test.ts',
      '**/*.test.tsx',
    ],
  },
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    plugins: { sonarjs },
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    rules,
  },
];
