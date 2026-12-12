#!/usr/bin/env python3
"""Checks that a module's views/neo/PORTING.md maps every classic view file of 6.8 and 26.

For each module (alphabetical, see docs/neo-conversion-audit.md) it lists the view files of
6.8 (views/extjs3, or the legacy www/modules/<name> client of 6.8) and of 26 (views/extjs3,
views/goui/script) and prints the ones whose file name PORTING.md does not mention, plus the
6.8 files that 26 no longer has (neo follows 26 unless PORTING.md decides else), and the neo files
PORTING.md names that do not exist.

    python3 scripts/neo-conversion-check.py                 # every core module with views/neo, short
    python3 scripts/neo-conversion-check.py addressbook ... # these modules, with the file lists

Env GO68 = 6.8 checkout (default ~/Projects/groupoffice68).
"""
import os
import re
import sys
from pathlib import Path

WWW = Path(__file__).resolve().parent.parent / 'www'
WWW68 = Path(os.environ.get('GO68', '~/Projects/groupoffice68')).expanduser() / 'www'
EXT = ('.js', '.ts')
SKIP = re.compile(r'(^|/)(node_modules|dist|vendor|language|neo)(/|$)|\.d\.ts$|\.min\.js$')


def module_dirs():
    found = {}
    for d in sorted(WWW.glob('go/modules/community/*/views/neo')) + sorted(WWW.glob('modules/*/views/neo')):
        mod = d.parent.parent
        found.setdefault(mod.name, mod.relative_to(WWW))
    return dict(sorted(found.items()))


def view_files(root, rels):
    """Paths (relative to each view root) of the classic client below root."""
    out = set()
    for rel in rels:
        base = root / rel
        if not base.is_dir():
            continue
        for f in base.rglob('*'):
            r = f.relative_to(base).as_posix()
            if f.suffix in EXT and f.is_file() and not SKIP.search(r):
                out.add(r)
    return out


def sources(www, rel, name):
    """Classic view files of a module in one checkout: its views/extjs3 and views/goui/script, plus the legacy
    client in www/modules/<name> (a legacy module, or a community module whose older client lived there)."""
    files = set()
    if rel.parts[0] != 'modules':
        files |= view_files(www / rel, ['views/extjs3', 'views/goui/script'])
    files |= view_files(www / 'modules' / name, ['.'])
    return files


def is_mapped(f, files, tokens):
    """PORTING.md names the file by its path or by a tail of it (`ContactDialog.js`) that no other file shares."""
    parts = f.split('/')
    for i in range(len(parts)):
        tail = '/'.join(parts[i:])
        if tail in tokens and (i == 0 or sum(1 for g in files if g == tail or g.endswith('/' + tail)) == 1):
            return True
    return False


def all_neo_files():
    return [f.as_posix() for d in (WWW / 'views/neo/src', WWW / 'go/modules/community', WWW / 'modules')
            for f in d.rglob('*.mjs') if 'node_modules' not in f.parts]


def neo_paths(rel, porting, everywhere):
    """`*.mjs` paths in PORTING.md: (absent, elsewhere). Absent: no such file at all. Elsewhere: not in the module,
    the core client or a modules folder by that path, only as the tail of another file's path (prose naming another
    module's file by its bare name, or a file of this module that is missing while another module has one)."""
    neo = WWW / rel / 'views/neo'
    own = [f.relative_to(neo).as_posix() for f in neo.rglob('*.mjs')]
    absent, elsewhere = [], []
    for p in sorted(set(re.findall(r'([\w./-]+\.mjs)', porting))):
        p = p.lstrip('./')
        # relative to views/neo or one of its folders, the module, the core client or the modules folders
        if any(f == p or f.endswith('/' + p) for f in own) or any((b / p).exists() for b in (
                WWW / rel, WWW / 'views/neo', WWW / 'views/neo/src', WWW, WWW / 'go/modules/community', WWW / 'modules')):
            continue
        found = [f for f in everywhere if f.endswith('/' + p)]
        if found:
            elsewhere.append(f'{p} -> {Path(found[0]).relative_to(WWW)}' + (f' (+{len(found) - 1})' if len(found) > 1 else ''))
        else:
            absent.append(p)
    return absent, elsewhere


def check(name, rel, verbose, everywhere):
    path = WWW / rel / 'views/neo/PORTING.md'
    porting = path.read_text(errors='replace') if path.exists() else ''
    tokens = set(re.findall(r'[\w./-]+\.(?:js|ts)\b', porting))
    f26 = sources(WWW, rel, name)
    f68 = sources(WWW68, rel, name)

    missing26 = sorted(f for f in f26 if not is_mapped(f, f26, tokens))
    missing68 = sorted(f for f in f68 - f26 if not is_mapped(f, f68, tokens))
    absent, elsewhere = neo_paths(rel, porting, everywhere)

    print(f'{name:18} 6.8:{len(f68):3}  26:{len(f26):3}  unmapped 26:{len(missing26):3}  unmapped 6.8-only:{len(missing68):3}'
          f'  neo absent:{len(absent):3}' + (f'  elsewhere:{len(elsewhere)}' if elsewhere else '')
          + ('' if porting else '  NO PORTING.md'))
    if verbose:
        for f in missing26:
            print(f'    26  {f}')
        for f in missing68:
            print(f'    6.8 {f}')
        for f in absent:
            print(f'    neo {f} (named in PORTING.md, not found)')
        for f in elsewhere:
            print(f'    neo {f} (check: named without its module path)')
    return len(missing26) + len(missing68) + len(absent)


def self_test():
    files = {'Main.ts', 'ContactDialog.js', 'customfield/ContactDialog.js'}
    assert not is_mapped('Main.ts', files, {'CalendarMain.mjs'})
    assert is_mapped('ContactDialog.js', files, {'ContactDialog.js'})
    assert not is_mapped('customfield/ContactDialog.js', files, {'ContactDialog.js'})
    assert is_mapped('customfield/ContactDialog.js', files, {'customfield/ContactDialog.js'})
    assert is_mapped('a/Unique.js', {'a/Unique.js'}, {'Unique.js'})


def main(args):
    self_test()
    if not (WWW68 / 'go/modules').is_dir():
        sys.exit(f'no 6.8 checkout at {WWW68.parent} (set GO68)')
    mods = module_dirs()
    everywhere = all_neo_files()
    names = args or list(mods)
    bad = 0
    for n in names:
        if n not in mods:
            print(f'{n}: no views/neo', file=sys.stderr)
            bad += 1
            continue
        bad += check(n, mods[n], bool(args), everywhere) > 0
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
