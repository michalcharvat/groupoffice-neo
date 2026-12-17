// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import path   from 'node:path';
import {analyse, covered, urlToFile} from '../buildScripts/coverage.mjs';

describe('coverage report (buildScripts/coverage.mjs)', () => {
    it('maps the V8 block ranges to code lines and functions; comments and blank lines are no code', () => {
        const source = [
                  '// a comment',
                  'export function ran(a) {',
                  '    if (a) {',
                  '        return 1',
                  '    }',
                  '',
                  '    return 2',
                  '}',
                  'export const never = () => {',
                  '    return 3',
                  '}'
              ].join('\n'),
              info   = analyse(source),
              at     = text => source.indexOf(text),
              // the module ran, ran() once with a falsy a (its if block not), never() not at all
              result = covered(info, [
                  {functionName: '', ranges: [{startOffset: 0, endOffset: source.length, count: 1}]},
                  {functionName: 'ran', ranges: [{startOffset: at('function ran'), endOffset: at('export const'), count: 1},
                      {startOffset: at('{\n        return 1'), endOffset: at('\n\n'), count: 0}]},
                  {functionName: 'never', ranges: [{startOffset: at('() =>'), endOffset: source.length, count: 0}]}
              ]);

        assert.deepEqual([...info.lines.keys()], [2, 3, 4, 5, 7, 8, 9, 10, 11]);
        // the declaration of never() ran, its body not
        assert.deepEqual([...result.lines].sort((a, b) => a - b), [2, 3, 7, 8, 9]);
        assert.deepEqual(info.fns.map(f => f.name), ['ran', 'never']);
        assert.deepEqual([...result.fns], [0])
    });

    it('counts a factory arrow that ran apart from the arrow it returns (same body offset)', () => {
        // V8's ranges of `const f = x => () => x; f(1)`: f called once, the returned arrow never
        const source = 'const f = x => () => x;\nf(1);',
              info   = analyse(source),
              result = covered(info, [
                  {functionName: '', ranges: [{startOffset: 0, endOffset: source.length, count: 1}]},
                  {functionName: 'f', ranges: [{startOffset: source.indexOf('x =>'), endOffset: source.indexOf(';'), count: 1}]},
                  {functionName: '', ranges: [{startOffset: source.indexOf('() =>'), endOffset: source.indexOf(';'), count: 0}]}
              ]);

        assert.deepEqual(info.fns.map(f => f.name), ['f', '(anonymous)']);
        assert.deepEqual([...result.fns], [0])
    });

    it('finds the source file of a unit (file://) and an e2e (http://) script URL', () => {
        const www = path.resolve(import.meta.dirname, '../../..');

        assert.equal(urlToFile('http://localhost:8030/views/neo/src/Format.mjs?v=1'), path.join(www, 'views/neo/src/Format.mjs'));
        assert.equal(urlToFile('http://localhost:8030/go/modules/community/notes/views/neo/Index.mjs'),
            path.join(www, 'go/modules/community/notes/views/neo/Index.mjs'));
        assert.match(urlToFile('http://localhost:8030/go/modules/sf/chat/views/neo/Index.mjs'), /\/chat\/views\/neo\/Index\.mjs$/);
        assert.equal(urlToFile('file:///elsewhere/www/views/neo/src/Format.mjs'), path.join(www, 'views/neo/src/Format.mjs'));
        // a unit test that imports an sf module from its own checkout (no www/ in the path)
        const sf = urlToFile('http://localhost:8030/go/modules/sf/chat/views/neo/Index.mjs');

        assert.equal(urlToFile('file://' + sf), sf);
        assert.equal(urlToFile('node:internal/x'), null)
    })
});
