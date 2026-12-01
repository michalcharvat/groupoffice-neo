// Moves GO's built sheets into neo's `neo.rules` cascade layer. Runs in `npm run build-themes`, after neo's
// theme build.
//
// neo.mjs 14.1 layers every built sheet by its folder: a theme's Global.css in `neo.roles`, its widget sheets in
// `neo.theme`, neo's structural rules (css/src) in `neo.rules` and an app's sheets (css/src/apps) in
// `neo.apps.rules`. GO's sheets were written against 14.0, where nothing was layered and a rule won by selector
// weight, then by order: theme-go restyles neo widgets with rules (`.neo-theme-go .neo-button {...}`) that must
// beat neo's, and a GO class sheet must still lose to a heavier theme-go rule and to a heavier neo rule. In
// `neo.rules`, beside neo's own rules (and the modules' sheets, Neo.php), they compete as before; neo's theme values
// stay in the layers below. The build writes the layer itself and has no option for it, so the generated block
// is renamed here.
import fs   from 'node:fs';
import path from 'node:path';

const root  = path.resolve(import.meta.dirname, '..'),
      css   = path.join(root, 'dist/development/css'),
      dirs  = {'theme-go': /^@layer neo\.(roles|theme) \{/m, 'src/apps/go': /^@layer neo\.apps\.rules \{/m};

let count = 0;

for (const [dir, block] of Object.entries(dirs)) {
    for (const file of fs.readdirSync(path.join(css, dir), {recursive: true})) {
        if (!file.endsWith('.css')) continue;

        const full = path.join(css, dir, file),
              text = fs.readFileSync(full, 'utf8');

        if (!block.test(text)) {
            throw new Error(`${dir}/${file}: not in the layer neo's theme build wrote before, did the build change?`)
        }

        fs.writeFileSync(full, text.replace(block, '@layer neo.rules {'));
        count++
    }
}

console.log(`theme-go, src/apps/go: ${count} sheets moved to layer neo.rules`);
