export default {
  extends: ['@commitlint/config-conventional'],
  // O padrão deixaria passar o `Revert "..."` do GitHub, que o Release Please não lê.
  defaultIgnores: false,
  rules: {
    // O assunto pode começar com nome próprio.
    'subject-case': [0],
    'header-max-length': [1, 'always', 100],
  },
};
