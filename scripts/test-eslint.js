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

const assert = require('node:assert/strict');
const path = require('node:path');
const {test} = require('node:test');
const {ESLint} = require('eslint');

const eslint = new ESLint({cwd: path.resolve(__dirname, '..')});
const filePath = 'src/Components/LintFixture.tsx';

test('accepts TypeScript and the automatic JSX runtime', async () => {
    const [result] = await eslint.lintText(`
        export function Greeting({name}: {name: string}) {
            return <span>{name}</span>;
        }
    `, {filePath});
    assert.deepEqual(result.messages, []);
});

const invalidFixtures = [
    ['@eslint-react/no-missing-key', 'export const items = [1, 2].map(item => <span>{item}</span>);'],
    ['@eslint-react/dom-no-unknown-property', 'export const element = <div class="example" />;'],
    ['@eslint-react/dom-no-unsafe-target-blank', 'export const element = <a href="https://example.com" target="_blank">Link</a>;'],
    ['@eslint-react/dom-no-dangerously-set-innerhtml-with-children', 'export const element = <div dangerouslySetInnerHTML={{__html: "text"}}>Child</div>;'],
    ['react-hooks/rules-of-hooks', `
        import {useEffect} from 'react';
        export function Example({enabled}: {enabled: boolean}) {
            if (enabled) useEffect(() => {}, []);
            return <span />;
        }
    `],
];

for (const [ruleId, code] of invalidFixtures) {
    test(`reports ${ruleId} as an error`, async () => {
        const [result] = await eslint.lintText(code, {filePath});
        assert.ok(result.messages.some(message => message.ruleId === ruleId && message.severity === 2),
            JSON.stringify(result.messages));
    });
}

test('retains the exhaustive-deps warning', async () => {
    const [result] = await eslint.lintText(`
        import {useEffect} from 'react';
        export function Example({name}: {name: string}) {
            useEffect(() => { console.log(name); }, []);
            return <span />;
        }
    `, {filePath});
    assert.ok(result.messages.some(message => message.ruleId === 'react-hooks/exhaustive-deps' && message.severity === 1),
        JSON.stringify(result.messages));
});

test('configures browser, Jest and Node files without type-aware parsing', async () => {
    const fixtures = [
        ['src/Components/CallScreen.tsx', 'module', 'window'],
        ['src/Api/TowerApi.test.ts', 'module', 'expect'],
        ['src/setupTests.ts', 'module', 'jest'],
        ['config/webpack.config.js', 'commonjs', 'require'],
        ['scripts/start.js', 'commonjs', 'process'],
        ['tests/integration/fixtures.ts', 'module', 'process'],
        ['playwright.config.ts', 'module', 'process'],
        ['eslint.config.mjs', 'module', 'process'],
    ];
    for (const [file, sourceType, global] of fixtures) {
        const config = await eslint.calculateConfigForFile(file);
        assert.ok(config, file);
        assert.equal(config.languageOptions.sourceType, sourceType, file);
        assert.ok(Object.hasOwn(config.languageOptions.globals, global), file);
        assert.ok(!config.languageOptions.parserOptions.project, file);
        assert.ok(!config.languageOptions.parserOptions.projectService, file);
    }
});

test('ignores generated output', async () => {
    for (const file of ['build/main.js', 'coverage/report.js', 'playwright-report/report.js', 'test-results/result.js']) {
        assert.equal(await eslint.isPathIgnored(file), true, file);
    }
});
