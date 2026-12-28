import sonarjs from 'eslint-plugin-sonarjs';
import { defineConfig } from 'oxlint';
import { smellRules } from './.github/quality-gate/sonar-lint/rules.mjs';

export default defineConfig({
  plugins: ['eslint', 'typescript', 'react', 'oxc'],
  jsPlugins: ['eslint-plugin-sonarjs'],
  options: { typeAware: true, reportUnusedDisableDirectives: 'error' },
  categories: { correctness: 'error' },
  rules: {
    'react/rules-of-hooks': 'error',
    'react/exhaustive-deps': 'error',
    'typescript/no-floating-promises': 'error',
    'typescript/no-misused-promises': 'error',
    'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    // São do React Compiler, que não usamos: a cena muda câmera, luz e malha a cada quadro, fora do React.
    'react/immutability': 'off',
    'react/refs': 'off',
    'react/globals': 'off',
    'react/purity': 'off',
    'react/set-state-in-effect': 'off',
    'react/use-memo': 'off',
    // As letras da grade não têm acento nem emoji, e nos textos cortar por código basta.
    'typescript/no-misused-spread': 'off',
    // Só acusa a limpeza dos textos que chegam do cliente, que é de propósito.
    'no-control-regex': 'off',
  },
  overrides: [
    {
      files: ['**/*.{ts,tsx,mts,cts}'],
      excludeFiles: ['**/*.test.ts', '**/*.test.tsx'],
      rules: smellRules(sonarjs.configs!.recommended.rules),
    },
    // Sem tipos escritos, ele não sabe o que é texto.
    { files: ['**/*.mjs'], rules: { 'typescript/restrict-template-expressions': 'off' } },
  ],
});
