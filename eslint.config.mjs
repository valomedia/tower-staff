/*
 * Copyright (c) 2026 valo.media GmbH
 * All rights reserved.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import react from '@eslint-react/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
    {
        ignores: ['build/**', 'coverage/**', 'playwright-report/**', 'test-results/**'],
    },
    {
        files: ['**/*.{js,mjs,jsx,ts,tsx}'],
        languageOptions: {
            parser: tsParser,
            parserOptions: {ecmaFeatures: {jsx: true}},
        },
        plugins: {
            '@eslint-react': react,
            'react-hooks': reactHooks,
        },
        settings: {'react-x': {version: 'detect'}},
        // Port the previous React checks without adding compiler or stylistic rules.
        // TypeScript checks undefined JSX names and duplicate JSX props;
        // ESLint 10 tracks JSX references without jsx-uses-react/vars.
        // The new plugin has no equivalent for no-unescaped-entities or no-string-refs.
        rules: {
            '@eslint-react/no-missing-component-display-name': 'error',
            '@eslint-react/no-missing-key': 'error',
            '@eslint-react/jsx-no-comment-textnodes': 'error',
            '@eslint-react/jsx-no-children-prop': 'error',
            '@eslint-react/dom-no-dangerously-set-innerhtml-with-children': 'error',
            '@eslint-react/no-component-will-mount': 'error',
            '@eslint-react/no-component-will-receive-props': 'error',
            '@eslint-react/no-component-will-update': 'error',
            '@eslint-react/no-direct-mutation-state': 'error',
            '@eslint-react/dom-no-find-dom-node': 'error',
            '@eslint-react/dom-no-hydrate': 'error',
            '@eslint-react/dom-no-render': 'error',
            '@eslint-react/dom-no-render-return-value': 'error',
            '@eslint-react/dom-no-unknown-property': 'error',
            '@eslint-react/dom-no-unsafe-target-blank': 'error',
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'warn',
        },
    },
    {
        files: ['src/**/*.{js,jsx,ts,tsx}'],
        languageOptions: {globals: globals.browser},
    },
    {
        files: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}', 'src/setupTests.ts', 'src/**/__tests__/**/*.{js,jsx,ts,tsx}'],
        languageOptions: {globals: globals.jest},
    },
    {
        files: ['config/**/*.js', 'scripts/**/*.js'],
        languageOptions: {sourceType: 'commonjs', globals: globals.node},
    },
    {
        files: ['eslint.config.mjs', 'playwright.config.ts', 'tests/integration/**/*.ts'],
        languageOptions: {globals: globals.node},
    },
];
