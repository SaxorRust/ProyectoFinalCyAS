import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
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
    plugins: {
      'react-hooks': reactHooks,
    },
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      ...securityErrorRules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      eqeqeq: ['error', 'always'],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      // Las indexaciones dinámicas están protegidas por tipos TypeScript y listas fijas.
      // El resto de reglas SAST de eslint-plugin-security permanecen activas como error.
      'security/detect-object-injection': 'off',
    },
  }
);
