import sonarjs from 'eslint-plugin-sonarjs';
import tsParser from '@typescript-eslint/parser';
import { smellRules } from './rules.mjs';

const cognitiveComplexity = Number(process.env.QG_SMELLS_COMPLEXITY) || 15;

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
    rules: smellRules(sonarjs.configs.recommended.rules, cognitiveComplexity),
  },
];
