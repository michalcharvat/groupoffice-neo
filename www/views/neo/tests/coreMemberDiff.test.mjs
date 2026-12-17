// Run from www/views/neo: ../../node_modules/.bin/mocha tests/coreMemberDiff.test.mjs
// The member diff extractor (buildScripts/coreMemberDiff.mjs): its ast-grep rules against the fixtures in
// tools/member-diff/fixtures (expected.json) and the diff step, through its --selftest.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../buildScripts/coreMemberDiff.mjs', import.meta.url));

describe('coreMemberDiff (ast-grep rules)', function () {
    this.timeout(60000);

    it('extracts the fixtures as in expected.json', function () {
        if (spawnSync(process.env.AST_GREP || 'ast-grep', ['--version']).error) {
            this.skip(); // ast-grep is not installed
        }

        const res = spawnSync(process.execPath, [script, '--selftest'], {encoding: 'utf8'});

        assert.equal(res.status, 0, res.stderr);
        assert.match(res.stdout, /selftest passed/)
    })
});
