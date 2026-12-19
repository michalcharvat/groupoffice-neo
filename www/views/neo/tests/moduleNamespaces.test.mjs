// Run from www/views/neo: ../../node_modules/.bin/mocha tests/moduleNamespaces.test.mjs
// The class name rule of neo modules (docs/neo-code-style.md): a module in go/modules/<package>/<module> names its
// classes GO.<package>.<module>.*, a legacy one in www/modules/<module> GO.legacy.<module>.*, and no className is
// defined twice. Also runs the rename script
// (buildScripts/renameModuleNamespaces.mjs) on a fixture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs     from 'node:fs';
import os     from 'node:os';
import path   from 'node:path';
import {fileURLToPath} from 'node:url';
import {definedClassNames, run, scan} from '../buildScripts/renameModuleNamespaces.mjs';

const repo  = fileURLToPath(new URL('../../../..', import.meta.url)),
      // amd/sf checkouts, as for the e2e specs
      roots = [repo, ...(process.env.NEO_E2E_MODULES || '').split(':').filter(Boolean)];

describe('neo module class names', function () {
    this.timeout(60000);

    const {definitions} = scan(roots);

    it('finds the community and legacy modules', function () {
        assert.ok(definitions.some(d => d.className === 'GO.community.notes.view.Main' && d.module?.mod === 'notes'));
        assert.ok(definitions.some(d => d.className === 'GO.legacy.email.view.Main' && d.module?.pkg === 'legacy'))
    });

    it('names every class of a packaged module GO.<package>.<module>.*', function () {
        const wrong = definitions.filter(d => d.module && !d.className.startsWith(`GO.${d.module.pkg}.${d.module.mod}.`))
            .map(d => `${d.className} in ${path.relative(repo, d.file)}`);

        assert.deepEqual(wrong, [], 'run buildScripts/renameModuleNamespaces.mjs')
    });

    it('defines no className twice (core and modules)', function () {
        const files = new Map();

        // test files define stand-ins of their own; a namespace ('GO.x.model.' + name) is no single class
        definitions.filter(d => !d.className.endsWith('.') && !d.file.includes(`${path.sep}tests${path.sep}`)).forEach(({className, file}) =>
            files.set(className, [...files.get(className) || [], path.relative(repo, file)]));

        assert.deepEqual([...files].filter(([, list]) => list.length > 1), [])
    });

    it('skips code samples and placeholders', function () {
        assert.deepEqual(definedClassNames([
            'class A { static config = {className: \'GO.a.A\'} }',
            'const sample = `class B { static config = {className: \'GO.b.B\'} }`;',
            '/**\n * static config = {className: \'GO.c.C\'}\n */',
            'class D { static config = {className: \'…\'} }',
            'class E { static config = {\n// comment\nclassName: \'GO.e.model.\' + name} }'
        ].join('\n')), ['GO.a.A', 'GO.e.model.'])
    })
});

describe('renameModuleNamespaces.mjs', function () {
    let dir;

    const write = (file, text) => {
              fs.mkdirSync(path.dirname(path.join(dir, file)), {recursive: true});
              fs.writeFileSync(path.join(dir, file), text)
          },
          read  = file => fs.readFileSync(path.join(dir, file), 'utf8'),
          quiet = {log: () => {}},
          module = (pkg, mod) => `<?php\nnamespace go\\modules\\${pkg}\\${mod};\n`,
          scss  = 'go/views/neo/resources/scss/src/apps/go';

    beforeEach(function () {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-ns-'));

        // core, two packages that both define GO.projx.view.Main (fake names: the script runs on this file too), a module whose namespace is not its folder
        write('go/views/neo/src/Window.mjs', "class W { static config = {className: 'GO.Window'} }\n// opens GO.projx.view.Main\n");
        write('go/modules/pkgx/projx/Module.php', module('pkgx', 'projx'));
        write('go/modules/pkgx/projx/views/neo/view/Main.mjs',
            "class M { static config = {className: 'GO.projx.view.Main'} }\nNeo.create({className: 'GO.oldtasksx.view.Main'});\n");
        write('go/modules/pkgy/projx/Module.php', module('pkgy', 'projx'));
        write('go/modules/pkgy/projx/views/neo/view/Main.mjs', "class M { static config = {className: 'GO.projx.view.Main'} }\n");
        write('go/modules/pkgx/tasksx/Module.php', module('pkgx', 'tasksx'));
        write('go/modules/pkgx/tasksx/views/neo/view/Main.mjs', "class M { static config = {className: 'GO.oldtasksx.view.Main'} }\n");
        write('go/modules/pkgx/tasksx/views/neo/model/models.mjs', "class R { static config = {className: 'GO.oldtasksx.model.' + name} }\n");
        // a legacy module (www/modules, no go\modules namespace): package legacy
        write('modules/email/EmailModule.php', '<?php\nnamespace GO\\Email;\n');
        write('modules/email/views/neo/Composer.mjs', "class C { static config = {className: 'GO.email.Composer'} }\n");
        write('docs/notes.md', 'GO.oldtasksx.view.Main, GO.oldtasksx.view.MainPanel, GO.oldtasksx.model.Task, apps/go/oldtasksx/view/Main.scss\n');
        write('CHANGELOG-neo.md', '- GO.oldtasksx.view.Main\n');
        write(`${scss}/oldtasksx/view/Main.scss`, '@use "../../../../../go/go";\n@use "part";\n// GO.oldtasksx.view.Main\n');
        write(`${scss}/oldtasksx/view/_part.scss`, '');
        write('go/views/neo/resources/scss/go/_go.scss', '');
    });

    afterEach(function () {
        fs.rmSync(dir, {recursive: true, force: true})
    });

    it('renames module classes and their references', function () {
        const {errors} = run([dir], quiet);

        assert.deepEqual(errors, []);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/view/Main.mjs'), /'GO\.pkgx\.tasksx\.view\.Main'/);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/model/models.mjs'), /'GO\.pkgx\.tasksx\.model\.' \+ name/);
        assert.match(read('go/modules/pkgx/projx/views/neo/view/Main.mjs'), /'GO\.pkgx\.projx\.view\.Main'.*\n.*'GO\.pkgx\.tasksx\.view\.Main'/);
        assert.match(read('go/modules/pkgy/projx/views/neo/view/Main.mjs'), /'GO\.pkgy\.projx\.view\.Main'/);
        assert.match(read('modules/email/views/neo/Composer.mjs'), /'GO\.legacy\.email\.Composer'/);
        assert.match(read('go/views/neo/src/Window.mjs'), /'GO\.Window'/);
        // exact names: MainPanel is another class; the namespace key renames the dynamic model names
        assert.equal(read('docs/notes.md'),
            'GO.pkgx.tasksx.view.Main, GO.oldtasksx.view.MainPanel, GO.pkgx.tasksx.model.Task, apps/go/pkgx/tasksx/view/Main.scss\n');
        assert.equal(read('CHANGELOG-neo.md'), '- GO.oldtasksx.view.Main\n')
    });

    it('rewrites a source file named Changelog*.mjs: only CHANGELOG*.md files keep their history', function () {
        write('go/modules/pkgx/tasksx/views/neo/view/ChangelogPanel.mjs', "Neo.create({className: 'GO.oldtasksx.view.Main'});\n");
        run([dir], quiet);

        assert.equal(read('go/modules/pkgx/tasksx/views/neo/view/ChangelogPanel.mjs'), "Neo.create({className: 'GO.pkgx.tasksx.view.Main'});\n");
        assert.equal(read('CHANGELOG-neo.md'), '- GO.oldtasksx.view.Main\n')
    });

    it('leaves a name two modules define alone outside those modules', function () {
        run([dir], quiet);

        assert.match(read('go/views/neo/src/Window.mjs'), /opens GO\.projx\.view\.Main/)
    });

    it('moves the theme sheet and its partials and fixes the @use paths', function () {
        run([dir], quiet);

        assert.equal(fs.existsSync(path.join(dir, `${scss}/oldtasksx`)), false);
        assert.equal(read(`${scss}/pkgx/tasksx/view/Main.scss`), '@use "../../../../../../go/go";\n@use "part";\n// GO.pkgx.tasksx.view.Main\n');
        assert.ok(fs.existsSync(path.join(dir, `${scss}/pkgx/tasksx/view/_part.scss`)))
    });

    it('changes nothing on a second run, and renames stale references to renamed classes', function () {
        run([dir], quiet);
        write('docs/later.md', 'GO.tasksx.view.Main\n');

        const {files, moves} = run([dir], quiet);

        assert.deepEqual(files.map(file => path.relative(dir, file)), [path.join('docs', 'later.md')]);
        assert.equal(moves.size, 0);
        assert.equal(read('docs/later.md'), 'GO.pkgx.tasksx.view.Main\n')
    });

    it('in a git checkout changes only tracked files, not ignored or untracked ones', function () {
        const git = (...args) => execFileSync('git', ['-C', dir, ...args], {stdio: 'ignore'});

        write('.gitignore', 'test-results/\n');
        write('test-results/trace.md', 'GO.oldtasksx.view.Main\n');
        write('docs/.hidden.md', 'GO.oldtasksx.view.Main\n'); // a tracked dot file (only dot folders are skipped)
        git('init', '-q');
        git('add', '-A');
        write('docs/draft.md', 'GO.oldtasksx.view.Main\n'); // untracked
        run([dir], quiet);

        assert.equal(read('test-results/trace.md'), 'GO.oldtasksx.view.Main\n');
        assert.equal(read('docs/draft.md'), 'GO.oldtasksx.view.Main\n');
        assert.match(read('docs/notes.md'), /^GO\.pkgx\.tasksx\.view\.Main,/);
        assert.equal(read('docs/.hidden.md'), 'GO.pkgx.tasksx.view.Main\n')
    });

    it('changes nothing in a dry run', function () {
        const {files} = run([dir], {...quiet, dryRun: true});

        assert.ok(files.length > 0);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/view/Main.mjs'), /'GO\.oldtasksx\.view\.Main'/);
        assert.ok(fs.existsSync(path.join(dir, `${scss}/oldtasksx/view/Main.scss`)))
    });

    it('renames a computed lookup in the module whose classes all agree', function () {
        write('go/modules/pkgx/tasksx/views/neo/e2e/tasks.spec.mjs', "find('GO.oldtasksx.view.' + dialog); find(`GO.oldtasksx.view.${dialog}`);\n");
        run([dir], quiet);

        assert.equal(read('go/modules/pkgx/tasksx/views/neo/e2e/tasks.spec.mjs'),
            "find('GO.pkgx.tasksx.view.' + dialog); find(`GO.pkgx.tasksx.view.${dialog}`);\n")
    });

    it('renames a name core defines too only inside the module', function () {
        write('go/views/neo/src/Shared.mjs', "class S { static config = {className: 'GO.shared.Thing'} }\n");
        write('go/modules/pkgx/tasksx/views/neo/Thing.mjs', "class T { static config = {className: 'GO.shared.Thing'} }\n");
        run([dir], quiet);

        assert.match(read('go/views/neo/src/Shared.mjs'), /'GO\.shared\.Thing'/);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/Thing.mjs'), /'GO\.pkgx\.tasksx\.Thing'/)
    });

    it('rewrites stale references inside a module also when another module still has the old name', function () {
        // pkgx/projx renamed earlier, pkgy/projx not yet
        write('go/modules/pkgx/projx/views/neo/view/Main.mjs', "class M { static config = {className: 'GO.pkgx.projx.view.Main'} }\n");
        write('go/modules/pkgx/projx/views/neo/Later.mjs', "Neo.create({className: 'GO.projx.view.Main'});\n");
        run([dir], quiet);

        assert.match(read('go/modules/pkgx/projx/views/neo/Later.mjs'), /'GO\.pkgx\.projx\.view\.Main'/);
        assert.match(read('go/modules/pkgy/projx/views/neo/view/Main.mjs'), /'GO\.pkgy\.projx\.view\.Main'/);
        assert.match(read('go/views/neo/src/Window.mjs'), /opens GO\.projx\.view\.Main/)
    });

    it('keeps a core class below a module namespace key', function () {
        write('go/views/neo/src/Fixed.mjs', "class F { static config = {className: 'GO.oldtasksx.model.Fixed'} }\n");
        run([dir], quiet);

        assert.match(read('go/views/neo/src/Fixed.mjs'), /'GO\.oldtasksx\.model\.Fixed'/);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/model/models.mjs'), /'GO\.pkgx\.tasksx\.model\.' \+ name/)
    });

    it('refuses two sheets moving to one path', function () {
        write('go/modules/pkgx/tasksx/views/neo/view/Second.mjs', "class S { static config = {className: 'GO.othertasksx.view.Second'} }\n");
        write(`${scss}/othertasksx/view/Second.scss`, '');
        write(`${scss}/othertasksx/view/_part.scss`, '');

        assert.match(run([dir], quiet).errors.join(), /would both move to/);
        assert.ok(fs.existsSync(path.join(dir, `${scss}/oldtasksx/view/_part.scss`)))
    });

    it('fixes a sheet that stays and imports a moved partial', function () {
        // visited after the partial moved; an explicit extension, as Sass allows
        write(`${scss}/zz/Other.scss`, '@use "../oldtasksx/view/part.scss";\n');
        run([dir], quiet);

        assert.equal(read(`${scss}/zz/Other.scss`), '@use "../pkgx/tasksx/view/part";\n')
    });

    it('refuses to move a sheet onto an existing one and changes nothing', function () {
        write(`${scss}/pkgx/tasksx/view/Main.scss`, '// edited\n');

        assert.match(run([dir], quiet).errors.join(), /exists/);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/view/Main.mjs'), /'GO\.oldtasksx\.view\.Main'/);
        assert.equal(read(`${scss}/pkgx/tasksx/view/Main.scss`), '// edited\n')
    });

    it('refuses a rename onto a name that is already defined', function () {
        write('go/modules/pkgx/tasksx/views/neo/view/Other.mjs', "class O { static config = {className: 'GO.pkgx.tasksx.view.Main'} }\n");

        assert.match(run([dir], quiet).errors.join(), /GO\.pkgx\.tasksx\.view\.Main is already defined/);
        assert.match(read('go/modules/pkgx/tasksx/views/neo/view/Main.mjs'), /'GO\.oldtasksx\.view\.Main'/)
    })
});
