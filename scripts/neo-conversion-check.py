#!/usr/bin/env python3
"""Checks that a module's views/neo/PORTING.md maps every classic component of 6.8 and 26.

For each module (alphabetical, see docs/neo-conversion-audit.md) it lists the view files of
6.8 (views/extjs3, or the legacy www/modules/<name> client of 6.8) and of 26 (views/extjs3,
views/goui/script) and prints:

- the files whose name PORTING.md does not mention, and the 6.8 files that 26 no longer has
  (neo follows 26 unless PORTING.md decides else);
- the classes a file defines besides its own (`Ext.extend`, `Ext.define`, `class`) whose name
  PORTING.md does not mention: one file can hold several components;
- the PORTING.md rows whose neo cell says neither what replaced the component nor why there is
  none (a `.mjs` file, a class or file in backticks, or not needed / not ported / none / gap / core ...);
- the neo files PORTING.md names that do not exist.

    python3 scripts/neo-conversion-check.py                      # every core module with views/neo, short
    python3 scripts/neo-conversion-check.py addressbook ...      # these modules, with the lists
    python3 scripts/neo-conversion-check.py --pkg sf [module ...] # sf modules (amd the same)
    python3 scripts/neo-conversion-check.py --self-test

Env GO68 = 6.8 checkout (default ~/Projects/groupoffice68). Env NEO_SF / NEO_AMD = the neo branch
checkout of the package (default ~/Projects/groupoffice26-neo-sf, -amd); its 6.8 side is
$GO68/www/go/modules/<pkg>.
"""
import os
import re
import sys
from pathlib import Path

WWW = Path(__file__).resolve().parent.parent / 'www'
WWW68 = Path(os.environ.get('GO68', '~/Projects/groupoffice68')).expanduser() / 'www'
EXT = ('.js', '.ts')
SKIP = re.compile(r'(^|/)(node_modules|dist|vendor|language|neo|\.[^/]+)(/|$)|\.d\.ts$|\.min\.js$|\.umd\.js$')
VENDOR_MARK = ('LICENSE', 'LICENSE.md', 'LICENSE.txt')  # not package.json: a module's own code may carry one
CLASS = re.compile(r'^\s*(?:(?:var|let|const)\s+)?([\w$.]+)\s*=\s*Ext\.extend\s*\('
                   r'|^\s*Ext\.define\s*\(\s*[\'"]([\w$.]+)[\'"]'
                   r'|^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)', re.M)
COMMENT = re.compile(r'/\*.*?\*/|^\s*//.*$', re.S | re.M)
# a neo cell that says what replaced the component or why there is none
REASON = r'\b(no neo|not needed|not ported|not copied|none|gap|replaced|inline|core|dead|same)\b'
REFERENT = re.compile(r'\.mjs|`[^`]*[A-Za-z][^`]*`|' + REASON, re.I)
# a later column that gives the reason for a dash in the neo cell: it starts with the disposition
DISPOSITION = re.compile(r'^[*_\s]*(no neo|not needed|not ported|not copied|none|gap|replaced|dead)\b', re.I)


class Module:
    def __init__(self, name, root26, root68, legacy):
        self.name, self.root26, self.root68, self.legacy = name, root26, root68, legacy

    @property
    def neo(self):
        return self.root26 / 'views/neo'


def core_modules():
    found = {}
    for d in sorted(WWW.glob('go/modules/community/*/views/neo')) + sorted(WWW.glob('modules/*/views/neo')):
        mod = d.parent.parent
        rel = mod.relative_to(WWW)
        found.setdefault(mod.name, Module(mod.name, mod, WWW68 / rel, rel.parts[0] == 'modules'))
    return dict(sorted(found.items()))


def pkg_root(pkg):
    return Path(os.environ.get('NEO_' + pkg.upper(), f'~/Projects/groupoffice26-neo-{pkg}')).expanduser()


def pkg_modules(pkg):
    root = pkg_root(pkg)
    if not root.is_dir():
        sys.exit(f'no {pkg} neo checkout at {root} (set NEO_{pkg.upper()})')
    if not (WWW68 / 'go/modules' / pkg).is_dir():
        sys.exit(f'no 6.8 {pkg} modules at {WWW68 / "go/modules" / pkg} (set GO68)')
    mods = {d.parent.parent.name: Module(d.parent.parent.name, d.parent.parent, WWW68 / 'go/modules' / pkg / d.parent.parent.name, False)
            for d in sorted(root.glob('*/views/neo'))}
    if not mods:
        sys.exit(f'no module with views/neo in {root}')
    return mods


def view_files(root, rels):
    """Paths (relative to each view root) of the classic client below root, each with its files (extjs3 and goui
    may both have one)."""
    out = {}
    for rel in rels:
        base = root / rel
        if not base.is_dir():
            continue
        # a folder with a licence or package file is a bundled library, not a component of the module
        vendor = [m.parent for n in VENDOR_MARK for m in base.rglob(n) if m.parent != base]
        for f in base.rglob('*'):
            r = f.relative_to(base).as_posix()
            if f.suffix in EXT and f.is_file() and not SKIP.search(r) and not any(v in f.parents for v in vendor):
                out.setdefault(r, []).append(f)
    return out


def sources(www, mod, root):
    """Classic view files of a module in one checkout: its views/extjs3 and views/goui/script, plus for a core module
    the legacy client in www/modules/<name> (a legacy module, or a community module whose older client lived there)."""
    files = {} if mod.legacy else view_files(root, ['views/extjs3', 'views/goui/script'])
    if www:
        for r, fs in view_files(www / 'modules' / mod.name, ['.']).items():
            files.setdefault(r, []).extend(fs)
    return files


def is_mapped(f, files, tokens):
    """PORTING.md names the file by its path, by a tail of it (`ContactDialog.js`) that no other file shares, or names
    a folder it lies in (`lib/leaflet/`, for a bundled library)."""
    if any(f.startswith(t) for t in tokens if t.endswith('/')):
        return True
    parts = f.split('/')
    for i in range(len(parts)):
        tail = '/'.join(parts[i:])
        if tail in tokens and (i == 0 or sum(1 for g in files if g == tail or g.endswith('/' + tail)) == 1):
            return True
    return False


def classes(text):
    """Short names of the classes a classic file defines (not in comments)."""
    names = {next(g for g in m.groups() if g).split('.')[-1] for m in CLASS.finditer(COMMENT.sub('', text))}
    return {n for n in names if n[:1].isupper()}  # `var cls = Ext.extend(...)` is a local, not a component


def file_classes(files):
    return {r: set().union(*(classes(f.read_text(errors='replace')) for f in fs)) for r, fs in files.items()}


def extra_classes(cls, porting, skip=None):
    """`file#Class` for each class a file defines besides the one named like the file, if PORTING.md does not name it.
    skip: classes per file to leave out (the 26 ones when listing what only 6.8 has)."""
    out = []
    for r, names in sorted(cls.items()):
        stem = Path(r).name.split('.')[0]
        for c in sorted(names - {stem} - (skip or {}).get(r, set())):
            if not re.search(r'\b' + re.escape(c) + r'\b', porting):
                out.append(f'{r}#{c}')
    return out


def map_rows(porting):
    """(cells, index of the neo column) for each row of a component map table in PORTING.md (a table with a 6.8 or
    26 column and a neo column; behaviour tables are left out). Missing trailing cells are empty."""
    hdr = None
    for line in porting.splitlines():
        line = line.strip()
        if not line.startswith('|'):
            hdr = None
            continue
        cells = [c.strip() for c in re.split(r'(?<!\\)\|', line[1:-1] if line.endswith('|') else line[1:])]
        if hdr is None:
            hdr = [c.lower() for c in cells]
            i = next((k for k, h in enumerate(hdr) if h.startswith('neo')), None)
            if not any(h.startswith(('6.8', '26')) for h in hdr):
                i = None
            continue
        if i is None or set(line) <= set('|-: '):
            continue
        yield cells + [''] * (len(hdr) - len(cells)), i


def bare_rows(porting):
    """Map rows whose neo cell names no replacement and no reason (a later column may give it: `gap: ...`)."""
    return [cells[0][:60] + ' -> ' + (cells[i][:60] or '(empty)') for cells, i in map_rows(porting)
            if not REFERENT.search(cells[i]) and not any(DISPOSITION.search(c) for c in cells[i + 1:])]


def folder_tokens(porting):
    """Folders a map row names in a classic column (`lib/leaflet/`): every file below them is mapped."""
    return {t for cells, i in map_rows(porting) for c in cells[:i] for t in re.findall(r'`([\w.-]+(?:/[\w.-]+)*/)`', c)}


SKIP_NEO = re.compile(r'(^|/)(node_modules|\.[^/]+)/')  # matched below the searched folder: a worktree lives under .claude/


def all_neo_files(extra):
    return [f for d in (WWW / 'views/neo/src', WWW / 'go/modules/community', WWW / 'modules', *extra)
            for f in d.rglob('*.mjs') if not SKIP_NEO.search(f.relative_to(d).as_posix())]


def neo_paths(mod, porting, everywhere, bases):
    """`*.mjs` paths in PORTING.md: (absent, elsewhere). Absent: no such file at all. Elsewhere: not in the module,
    the core client or a modules folder by that path, only as the tail of another file's path (prose naming another
    module's file by its bare name, or a file of this module that is missing while another module has one)."""
    own = [r for r in (f.relative_to(mod.root26).as_posix() for f in mod.root26.rglob('*.mjs')) if not SKIP_NEO.search(r)]
    absent, elsewhere = [], []
    for p in sorted(set(re.findall(r'([\w./-]+\.mjs)', porting))):
        p = p.lstrip('./')
        if any(f == p or f.endswith('/' + p) for f in own) or any(
                (b / p).is_file() and not SKIP_NEO.search(p) for b in (mod.root26, *bases)):
            continue
        found = [f for f in everywhere if f.as_posix().endswith('/' + p)]
        if found:
            elsewhere.append(f'{p} -> {found[0].relative_to(WWW) if WWW in found[0].parents else found[0]}' + (f' (+{len(found) - 1})' if len(found) > 1 else ''))
        else:
            absent.append(p)
    return absent, elsewhere


def check(mod, verbose, everywhere, bases, core):
    path = mod.neo / 'PORTING.md'
    porting = path.read_text(errors='replace') if path.exists() else ''
    tokens = set(re.findall(r'[\w./-]+\.(?:js|ts)\b', porting)) | folder_tokens(porting)
    f26 = sources(WWW if core else None, mod, mod.root26)
    f68 = sources(WWW68 if core else None, mod, mod.root68)

    missing26 = sorted(f for f in f26 if not is_mapped(f, f26, tokens))
    only68 = {k: v for k, v in f68.items() if k not in f26}
    missing68 = sorted(f for f in only68 if not is_mapped(f, f68, tokens))
    c26 = file_classes(f26)
    cls = extra_classes(c26, porting) + [c + ' (6.8)' for c in extra_classes(file_classes(f68), porting, c26)]
    bare = bare_rows(porting)
    absent, elsewhere = neo_paths(mod, porting, everywhere, bases)

    print(f'{mod.name:18} 6.8:{len(f68):3}  26:{len(f26):3}  unmapped 26:{len(missing26):3}  unmapped 6.8-only:{len(missing68):3}'
          f'  classes:{len(cls):3}  bare rows:{len(bare):3}  neo absent:{len(absent):3}'
          + (f'  elsewhere:{len(elsewhere)}' if elsewhere else '') + ('' if porting else '  NO PORTING.md'))
    if verbose:
        for f in missing26:
            print(f'    26  {f}')
        for f in missing68:
            print(f'    6.8 {f}')
        for c in cls:
            print(f'    cls {c}')
        for r in bare:
            print(f'    row {r}')
        for f in absent:
            print(f'    neo {f} (named in PORTING.md, not found)')
        for f in elsewhere:
            print(f'    neo {f} (check: named without its module path)')
    return len(missing26) + len(missing68) + len(cls) + len(bare) + len(absent)


def self_test():
    files = {'Main.ts', 'ContactDialog.js', 'customfield/ContactDialog.js'}
    assert not is_mapped('Main.ts', files, {'CalendarMain.mjs'})
    assert is_mapped('ContactDialog.js', files, {'ContactDialog.js'})
    assert not is_mapped('customfield/ContactDialog.js', files, {'ContactDialog.js'})
    assert is_mapped('customfield/ContactDialog.js', files, {'customfield/ContactDialog.js'})
    assert is_mapped('a/Unique.js', {'a/Unique.js'}, {'Unique.js'})
    assert is_mapped('lib/leaflet/leaflet.js', {'lib/leaflet/leaflet.js'}, {'lib/leaflet/'})
    js = "go.x.Grid = Ext.extend(go.grid.GridPanel, {\n  var y = 1;\nGO.x.Helper = Ext.extend(Ext.Panel, {});\nExt.define('go.x.Def', {});"
    assert classes(js) == {'Grid', 'Helper', 'Def'}
    assert classes('export class Main extends Component {}\nclass Row {}\nexport default abstract class Base {}') == {'Main', 'Row', 'Base'}
    assert classes('var cls = Ext.extend(X, {});') == set()
    assert classes('const Helper = Ext.extend(X, {});\n// Ext.define("go.Example", {});\n/* class Old {} */') == {'Helper'}
    assert extra_classes({'P.js': {'P', 'Old', 'Kept'}}, 'Kept', {'P.js': {'P'}}) == ['P.js#Old']
    assert folder_tokens('No `view/` here.\n\n| 26 | neo |\n|---|---|\n| `lib/x/` | not needed: vendor |') == {'lib/x/'}
    assert bare_rows('| 6.8 | neo (`views/neo`) | used by |\n|---|---|---|\n| `A.js` | `view/A.mjs` | |\n| `B.js` | — | |\n'
                     '| `C.js` | not needed: dead | |\n| `D.js` | — | gap: no neo UI |\n| `E.js` |||\n'
                     '| `F.js` | `—` | |\n| `G.js` | — | used by core toolbar |\n| `H.js (a \\| `y`)` | — | |') \
        == ['`B.js` -> —', '`E.js` -> (empty)', '`F.js` -> `—`', '`G.js` -> —', '`H.js (a \\| `y`)` -> —']


def main(args):
    self_test()
    if args[:1] == ['--self-test']:
        print('self-test ok')
        return 0
    pkg = None
    if args[:1] == ['--pkg']:
        if len(args) < 2 or args[1] not in ('sf', 'amd'):
            sys.exit('usage: neo-conversion-check.py [--pkg sf|amd] [module ...]')
        pkg, args = args[1], args[2:]
    if not (WWW68 / 'go/modules').is_dir():
        sys.exit(f'no 6.8 checkout at {WWW68.parent} (set GO68)')
    mods = pkg_modules(pkg) if pkg else core_modules()
    # other modules' files may live in either package (amd maps name sf/leaflet files)
    everywhere = all_neo_files([r for r in map(pkg_root, ('sf', 'amd')) if r.is_dir()])
    extra = [pkg_root(pkg)] if pkg else []
    bases = (*extra, WWW / 'views/neo', WWW / 'views/neo/src', WWW, WWW.parent, WWW / 'go/modules/community', WWW / 'modules')
    names = args or list(mods)
    bad = 0
    for n in names:
        if n not in mods:
            print(f'{n}: no views/neo', file=sys.stderr)
            bad += 1
            continue
        bad += check(mods[n], bool(args), everywhere, bases, not pkg) > 0
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
