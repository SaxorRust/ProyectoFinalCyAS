import js from '@eslint/js';
import pluginSecurity from 'eslint-plugin-security';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const securityErrorRules = Object.fromEntries(
  Object.keys(pluginSecurity.configs.recommended.rules ?? {})
    .filter((rule) => rule !== 'security/detect-object-injection')
    .map((rule) => [rule, 'error'])
);

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  pluginSecurity.configs.recommended,
  {
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      ...securityErrorRules,
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      eqeqeq: ['error', 'always'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      // Las indexaciones dinámicas están protegidas por tipos TypeScript, listas blancas explícitas y Object.hasOwn.
      // El resto de reglas SAST de eslint-plugin-security (unsafe-regex, child_process, eval, timing, bidi, etc.) permanecen activas como error.
      'security/detect-object-injection': 'off',
    },
  }
);
