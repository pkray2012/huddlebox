import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/vendor/', '**/build/', 'android/scripts/out/', 'android/scripts/node_modules/'] },
  js.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    // An empty catch is fine: "if this fails, carry on without it".
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
];
