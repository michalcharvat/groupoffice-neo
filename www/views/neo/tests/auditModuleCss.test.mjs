// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import fs     from 'node:fs';
import {allowlistFile, audit, checkSheet, coreRoots, cssRules} from '../buildScripts/auditModuleCss.mjs';

describe('auditModuleCss', () => {
    it('keys the rules of a sheet: selectors, rules inside @media / @container, @keyframes', () => {
        const css = `@import url(x.css);
            /* a { b } */
            .a  >  .b,.c { color: red; }
            @media (max-width: 576px) { .d { x: y } @supports (display: grid) { .e { x: y } } }
            @container (max-width:800px) { .f .g { x: y } }
            @keyframes spin { from { x: y } to { x: z } }`;

        assert.deepEqual(cssRules(css), [
            '@import url(x.css)',
            '.a > .b, .c',
            '@media (max-width: 576px) | .d',
            '@media (max-width: 576px) | @supports (display: grid) | .e',
            '@container (max-width:800px) | .f .g',
            '@keyframes spin'
        ])
    });

    it('braces in strings do not hide rules; nested rules are keys of their own', () => {
        assert.deepEqual(cssRules('.kept { content: "{"; } .extra { color: red }'), ['.kept', '.extra']);
        assert.deepEqual(cssRules(".a { color: red; & .b { x: y } @media (width < 5px) { .c { x: y } } }"),
            ['.a', '.a | & .b', '.a | @media (width < 5px) | .c'])
    });

    it('allows only kept rules; a pending sheet up to its max; a whole-sheet keep; reports stale keeps', () => {
        const rules     = ['.a', '.b', '.c'],
              allowlist = {
                  keep   : {'x/m/views/neo/style.css': {'.a': 'reason', '.gone': 'reason'}, 'x/w/views/neo/style.css': {'*': 'reason'}},
                  pending: {'x/p/views/neo/style.css': {max: 2, reason: 'sweep card'}}
              };

        const kept = checkSheet('x/m/views/neo/style.css', rules, allowlist);
        assert.deepEqual(kept.unlisted, ['.b', '.c']);
        assert.deepEqual(kept.stale, ['.gone']);
        assert.equal(kept.ok, false);
        // a stale keep fails on its own
        assert.equal(checkSheet('x/m/views/neo/style.css', ['.a'], allowlist).ok, false);

        assert.equal(checkSheet('x/w/views/neo/style.css', rules, allowlist).ok, true);
        assert.equal(checkSheet('x/p/views/neo/style.css', rules, allowlist).ok, false);
        assert.equal(checkSheet('x/p/views/neo/style.css', rules.slice(1), allowlist).ok, true)
    });

    it('an allowlist entry of an audited package whose sheet is gone fails', () => {
        const allowlist = {keep: {'legacy/gone/views/neo/style.css': {'*': 'whole sheet reason'}}},
              missing   = audit(coreRoots(), allowlist).filter(r => r.missing);

        assert.deepEqual(missing.map(r => [r.key, r.ok]), [['legacy/gone/views/neo/style.css', false]])
    });

    it('every module sheet of this repository is allowed, without stale keeps', () => {
        const failed = audit(coreRoots()).filter(r => !r.ok || r.stale.length);

        assert.deepEqual(failed.map(r => ({key: r.key, unlisted: r.unlisted, stale: r.stale})), [])
    });

    it('the allowlist gives every keep and pending sheet a reason', () => {
        const {keep = {}, pending = {}} = JSON.parse(fs.readFileSync(allowlistFile, 'utf8'));

        for (const [key, rules] of Object.entries(keep)) {
            for (const [rule, reason] of Object.entries(rules)) {
                assert.ok(typeof reason === 'string' && reason.trim().length > 10, `${key} ${rule}: reason`)
            }
        }

        for (const [key, {max, reason}] of Object.entries(pending)) {
            assert.ok(Number.isInteger(max) && max > 0, `${key}: max`);
            assert.ok(typeof reason === 'string' && reason.trim().length > 10, `${key}: reason`)
        }
    })
});
