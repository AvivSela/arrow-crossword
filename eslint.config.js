import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import prettier from 'eslint-config-prettier'

export default [
  { ignores: ['.claude', 'dist', 'node_modules', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, 'react-refresh': reactRefresh },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      // No raw HTML and no code from strings (src/lintRules.test.js keeps these on).
      'react/no-danger': 'error',
      'react/jsx-no-target-blank': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression:matches([property.name=/^(innerHTML|outerHTML|insertAdjacentHTML)$/], [property.value=/^(innerHTML|outerHTML|insertAdjacentHTML)$/])',
          message: 'Raw HTML is not allowed: render with React, or set textContent.',
        },
      ],
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
  // Size and complexity caps for src/. Set just above today's worst case (2027-01-01: complexity 35,
  // 625-line function and 684-line file, all in BoardEditor.jsx), so they only stop things getting worse.
  // After each of the Q12-Q16 splits, lower them to just above the new worst case in the same PR
  // (target: complexity 15, function 150, file 300).
  {
    files: ['src/**/*.{js,jsx}'],
    rules: {
      complexity: ['warn', 35],
      'max-lines-per-function': ['warn', { max: 630, skipBlankLines: true, skipComments: true }],
      'max-lines': ['warn', { max: 700, skipBlankLines: true, skipComments: true }],
    },
  },
  // Files finished by a split are held to the target caps (later entries win over the caps above).
  {
    files: [
      'src/components/Grid.jsx',
      'src/components/AnswerCell.jsx',
      'src/components/ClueCell.jsx',
      'src/components/gridText.js',
      'src/validateBoard.js',
      'src/SessionStatus.jsx',
      'src/CutOffLink.jsx',
      'src/components/CluebarDefinition.jsx',
      'src/cursorMoves.js',
      'src/wordEntry.js',
      'src/useLetterSharing.js',
      'src/useWrongKeyboardHint.js',
      'src/useSolverCursor.js',
      'src/useWordTyping.js',
      'src/useHiddenInput.js',
    ],
    rules: {
      complexity: ['warn', 15],
      'max-lines-per-function': ['warn', { max: 150, skipBlankLines: true, skipComments: true }],
      'max-lines': ['warn', { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    ...jsxA11y.flatConfigs.recommended,
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { ...jsxA11y.flatConfigs.recommended.languageOptions, globals: globals.browser },
  },
  {
    ...reactHooks.configs.flat.recommended,
    files: ['src/**/*.{js,jsx}'],
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // Reset-state-on-id-change effects are a known pattern here; refactor gradually.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    files: ['scripts/**', '*.mjs', '*.config.js', 'e2e/**'],
    languageOptions: { globals: globals.node },
  },
  // Last: turns off stylistic rules that would conflict with Prettier.
  prettier,
]
