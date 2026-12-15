#!/usr/bin/env python3
"""Checks that neo fields carry the classic selectOnFocus, allowNew and minChars of their classic counterpart.

For each module with views/neo it finds every classic site (views/extjs3, views/goui/script, for a core module also
the legacy www/modules/<name> client) that sets one of the keys to a non-default value (selectOnFocus true, allowNew
truthy, minChars > 0; false / null / 0 is the neo default and needs nothing) and looks for the neo counterpart in the
module's views/neo:

- a class body (`X = Ext.extend(Base, {...})`, `Ext.apply(this, {...})` in it, `this.key = ...`) -> the neo class whose
  className or file ends in X;
- a field object -> the neo objects with the same `name` (classic name / hiddenName), else the same label text
  (fieldLabel -> labelText), else the same placeholder (emptyText -> placeholderText).

A neo object has the key when it sets it itself or when its `module: Y` is a neo class that sets it. Output per site:
`ok`, `MISSING` (counterpart found, key absent or different, with the neo places) or `UNMATCHED` (no counterpart
found: check by hand). `--all` lists the ok sites too.

    python3 scripts/neo-field-options-check.py                       # core modules
    python3 scripts/neo-field-options-check.py --pkg amd [module ...]
    python3 scripts/neo-field-options-check.py --core68              # core sites whose value 26 changed from 6.8
    python3 scripts/neo-field-options-check.py --self-test

Env GO68, NEO_SF, NEO_AMD as in neo-conversion-check.py.
"""
import importlib.util
import re
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ in scripts/
_spec = importlib.util.spec_from_file_location('ncc', Path(__file__).with_name('neo-conversion-check.py'))
ncc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ncc)

KEYS = ('selectOnFocus', 'allowNew', 'minChars')
KEY = re.compile(r'(?<![\w$])(?:this\.|config\.|me\.)?(selectOnFocus|allowNew|minChars|createNew)\s*(?::|=(?!=))\s*')
STR = r'''(?:'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)")'''


def mask(src):
    """src with comments blanked and string contents replaced by `_` (same length, quotes kept), for brace matching."""
    out, i, n = [], 0, len(src)
    while i < n:
        c = src[i]
        if src.startswith('//', i):
            j = src.find('\n', i)
            j = n if j < 0 else j
            out.append(' ' * (j - i))
            i = j
        elif src.startswith('/*', i):
            j = src.find('*/', i + 2)
            j = n if j < 0 else j + 2
            out.append(re.sub(r'[^\n]', ' ', src[i:j]))
            i = j
        elif c in '\'"`':
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == '\\' else 1
            out.append(c + re.sub(r'[^\n]', '_', src[i + 1:j]) + c)
            i = j + 1
        else:
            out.append(c)
            i += 1
    return ''.join(out)[:n]


def enclosing(m, pos):
    """(start, end) of the innermost {...} around pos in masked text m, or None."""
    depth = 0
    for i in range(pos - 1, -1, -1):
        if m[i] == '}':
            depth += 1
        elif m[i] == '{':
            if depth == 0:
                d = 0
                for j in range(i, len(m)):
                    d += m[j] == '{'
                    d -= m[j] == '}'
                    if d == 0:
                        return i, j
                return i, len(m)
            depth -= 1
    return None


def top_props(src, m, start, end):
    """Text of each property at depth 1 of the object src[start:end], by name (the first wins)."""
    props, depth, i = {}, 0, start + 1
    while i < end:
        c = m[i]
        if c in '{[(':
            depth += 1
        elif c in '}])':
            depth -= 1
        elif depth == 0:
            pm = re.compile(r'([\w$]+)\s*:').match(m, i)
            if pm and (i == start + 1 or re.match(r'[\s,{]', m[i - 1])):
                j, d = pm.end(), 0
                while j < end and not (d == 0 and m[j] == ','):
                    d += m[j] in '{[('
                    d -= m[j] in '}])'
                    if d < 0:
                        break
                    j += 1
                props.setdefault(pm.group(1), src[pm.end():j].strip())
                i = j
                continue
        i += 1
    return props


def text_of(v):
    """The string a property value names: 'x', t("x"), go.t('x', ...) -> x."""
    s = re.search(STR, v or '')
    return (s.group(1) if s.group(1) is not None else s.group(2)) if s else None


CLASSIC_CLASS = re.compile(r'([\w$.]+)\s*=\s*Ext\.extend\s*\(\s*[\w$.]+\s*,\s*$|Ext\.define\s*\(\s*[\'"]([\w$.]+)[\'"]\s*,\s*$')


def classic_class_at(src, m, pos):
    """Short name of the classic class whose body (or constructor / initComponent) holds pos, else None."""
    best = None
    for cm in re.finditer(r'(?m)^\s*(?:(?:var|let|const)\s+)?([\w$.]+)\s*=\s*(?:Ext\.extend\s*\(|function\s*\()|Ext\.define\s*\(\s*[\'"]([\w$.]+)', m):
        if cm.start() > pos:
            break
        name = (cm.group(1) or '') if cm.group(1) else None
        if cm.group(2):
            name = text_of(src[cm.start():cm.end() + 1]) or cm.group(2)
        best = name
    short = best.split('.')[-1] if best else None
    return short if short and short[:1].isupper() else None


def value_ok(key, v):
    v = v.strip().rstrip(',;').strip()
    if key == 'selectOnFocus':
        return v == 'true'
    if key == 'minChars':
        return int(v) > 0 if v.isdigit() else bool(re.fullmatch(r'[A-Z_$][\w$.]*', v))  # a neo constant
    return v not in ('false', 'null', 'undefined', '0', '')


def sites(path, neo):
    """Each non-default key setting in a file: dict(key, value, line, cls, name, label, empty, level)."""
    src = path.read_text(errors='replace')
    m = mask(src)
    out = []
    for km in KEY.finditer(m):
        if km.group(1) == 'createNew' and not neo:
            continue  # classic createNew is go.form.ComboBox's method, not a config
        key = 'allowNew' if km.group(1) == 'createNew' else km.group(1)  # neo Chips: createNew is allowNew
        vend = km.end()
        d = 0
        while vend < len(m) and not (d == 0 and m[vend] in ',;}\n' or d == 0 and m[vend] in ')]'):
            d += m[vend] in '{[('
            d -= m[vend] in '}])'
            vend += 1
        value = src[km.end():vend].strip()
        off = not neo and key == 'allowNew' and value in ('false', 'null')  # turns off a class default (ContactCombo)
        if not neo and not off and (not value_ok(key, value) or 'this.allowNew' in value):
            continue  # default, or the inner combo of a classic Chips passing the chips' own allowNew on
        # neo keeps a default too: a subclass's explicit `minChars: 0` overrides its superclass
        line = src.count('\n', 0, km.start()) + 1
        obj = enclosing(m, km.start())
        props = top_props(src, m, *obj) if obj else {}
        before = m[:obj[0]].rstrip() if obj else ''
        assign = '=' in km.group(0) and ':' not in km.group(0)
        rec = dict(key=key, value=value, line=line, file=path, off=off, name=None, label=None, empty=None, cls=None,
                   level=None, assign=assign)
        if neo:
            cns = [c for c in re.finditer(r'className\s*:\s*' + STR, src)] if assign else []
            before_cn = [c for c in cns if c.start() < km.start()] or cns[:1]
            cn = props.get('className') or (before_cn[-1].group(0) if before_cn else None)
            if cn:
                rec['level'], rec['cls'] = 'class', (text_of(cn) or '').split('.')[-1]
        else:
            body = obj and (CLASSIC_CLASS.search(m[max(0, obj[0] - 200):obj[0]] + '') or
                            re.search(r'Ext\.apply(?:If)?\s*\(\s*(this|config)\s*,\s*$', before))
            if assign or body or (obj and not any(p in props for p in ('name', 'hiddenName', 'fieldLabel', 'xtype'))
                                  and re.search(r'(?:function\s*\([^)]*\)|=>)\s*$', before) is None
                                  and re.search(r'\(\s*$', before) is None):
                rec['level'] = 'class'
                rec['cls'] = classic_class_at(src, m, km.start())
        rec['name'] = text_of(props.get('name')) or text_of(props.get('hiddenName'))
        rec['label'] = text_of(props.get('labelText' if neo else 'fieldLabel'))
        rec['empty'] = text_of(props.get('placeholderText' if neo else 'emptyText'))
        rec['module'] = (props.get('module') or '').strip() if neo else None
        rec['xtype'] = text_of(props.get('xtype'))
        rec['readonly'] = (props.get('editable') or '').strip() == 'false'
        out.append(rec)
    return out


def neo_objects(path):
    """Every object literal in a neo file with a name / labelText / placeholderText: (line, props)."""
    src = path.read_text(errors='replace')
    m = mask(src)
    out = []
    for om in re.finditer(r'(?<![\w$])(name|reference|labelText|placeholderText)\s*:', m):
        obj = enclosing(m, om.start())
        if obj:
            out.append((src.count('\n', 0, obj[0]) + 1, obj, top_props(src, m, *obj)))
    seen, uniq = set(), []
    for line, obj, props in out:
        if obj not in seen:
            seen.add(obj)
            uniq.append((line, props))
    return uniq


def index_files(files, classes):
    """Each class of the files by the short name of its className (a file may hold several): the options its own
    config sets ({key: value}), its file and its superclass (the `class X extends Y` before the className)."""
    for f in files:
        src = f.read_text(errors='replace')
        # the static config only: an assignment (construct()) is often conditional
        own = [s for s in sites(f, True) if s['level'] == 'class' and not s['assign']]
        decls = list(re.finditer(r'class\s+\w+\s+extends\s+([\w$]+)', src))
        names = [(cm.start(), (text_of(cm.group(0)) or '').split('.')[-1])
                 for cm in re.finditer(r'className\s*:\s*' + STR, src)] or [(len(src), f.stem)]
        found = []
        for pos, short in names:
            sup = [d.group(1) for d in decls if d.start() < pos]
            vals = {s['key']: s['value'] for s in own if s['cls'] == short or len(names) == 1}
            if short not in classes:
                classes[short] = {'vals': vals, 'file': f, 'super': sup[-1] if sup else None}
            found.append(short)
        classes.setdefault(f.stem, classes[f.stem if f.stem in found else found[0]])
    return classes


CORE_CLASSES = None


def neo_index(neo_root):
    """All neo files of the module and the neo classes (module, then core) by short name: keys, file, superclass."""
    global CORE_CLASSES
    if CORE_CLASSES is None:
        core = [ncc.WWW / 'views/neo/src', *ncc.WWW.glob('go/modules/community/*/views/neo'), *ncc.WWW.glob('modules/*/views/neo')]
        CORE_CLASSES = index_files([f for d in core for f in d.rglob('*.mjs')
                                    if 'node_modules' not in f.parts and 'tests' not in f.parts], {})
    files = [f for f in neo_root.rglob('*.mjs') if not ncc.SKIP_NEO.search(f.relative_to(neo_root).as_posix())
             and '/tests/' not in f.as_posix()]
    return files, {**CORE_CLASSES, **index_files(files, {})}


def class_vals(classes, name, seen=()):
    """The options a neo class sets, its own over its superclasses'."""
    c = classes.get(name)
    if not c or name in seen:
        return {}
    return {**class_vals(classes, c['super'], (*seen, name)), **c['vals']}


def same_value(key, want, got):
    """A classic minChars number is the neo number (a neo constant passes)."""
    return key != 'minChars' or not (str(want).isdigit() and str(got).isdigit()) or int(want) == int(got)


def ident_of(s):
    return s['cls'] if s['level'] == 'class' else (s['name'] or s['label'] or s['empty'] or s['xtype'] or '?')


def load_checked(path=Path(__file__).with_name('neo-field-options-checked.txt')):
    """Sites checked by hand: `<module>/<classic file> <key> <class or field|*> | reason` per line."""
    out = {}
    for line in path.read_text().splitlines() if path.exists() else []:
        if line.strip() and not line.startswith('#'):
            site, _, reason = line.partition('|')
            f, key, ident = site.split()
            out[(f, key, ident)] = reason.strip()
    return out


CHECKED = load_checked()


def check_module(mod, core, show_all):
    neo_root = mod.neo
    files, classes = neo_index(neo_root)
    objects = [(f, line, props) for f in files if 'model' not in f.parent.name for line, props in neo_objects(f)]  # model fields are no fields
    nsites = [s for f in files for s in sites(f, True)]
    if core == 'framework':
        csrc = ncc.view_files(ncc.WWW, ['go/core/views/extjs3', 'views/Extjs3/javascript'])
        csrc = {r: fs for r, fs in csrc.items() if not re.match(r'ext-|views/Extjs3/javascript/ext-', Path(r).name)}
        porting = (ncc.WWW.parent / 'docs/neo-core-map.md').read_text()
    else:
        csrc = ncc.sources(ncc.WWW if core else None, mod, mod.root26)
        path = mod.neo / 'PORTING.md'
        porting = path.read_text(errors='replace') if path.exists() else ''
    rows = []
    for rel, fs in sorted(csrc.items()):
        for f in fs:
            for s in sites(f, False):
                cell = porting_row(porting, rel, s['cls'] if s['level'] == 'class' else None) or ''
                if core == 'framework' and re.search(r'\bnot needed\b', cell):  # its Status column
                    status, where = 'n/a', [cell[:60]]
                elif core == 'framework':  # the whole core client is one module: only the files its map row names
                    stems = {Path(rel).stem, *re.findall(r'(\w+)\.mjs', cell)}
                    status, where = match(s, classes, [o for o in objects if o[0].stem in stems], nsites)
                else:
                    status, where = match(s, classes, objects, nsites)
                if status != 'ok' and s['key'] == 'selectOnFocus' and s['readonly']:
                    status, where = 'n/a', ['editable: false: no typed text to select']
                elif status != 'ok' and s['level'] != 'class' and CHIPS.search(f.read_text(errors='replace')):
                    status, where = 'n/a', ['the inner combo of a classic Chips: core Chips']
                if status == 'UNMATCHED':
                    status, where = by_porting(s, rel, porting, classes)
                rows.append((rel, s, (status, where)))
    bad = 0
    for i, (rel, s, (status, where)) in enumerate(rows):
        site = f'{mod.name}/{rel}'
        reason = next((CHECKED[k] for k in ((site, s['key'], ident_of(s)), (site, s['key'], '*'), (site, '*', '*')) if k in CHECKED), None)
        if status not in ('ok', 'n/a') and reason:
            rows[i] = (rel, s, ('checked', [reason]))
    for rel, s, (status, where) in rows:
        if status != 'ok' or show_all:
            ident = ident_of(s)
            print(f'  {status:9} {mod.name}/{rel}:{s["line"]} {s["key"]}: {s["value"][:40]}  [{s["level"] or "field"} {ident}]'
                  + (f'  -> {", ".join(where)}' if where else ''))
        bad += status not in ('ok', 'n/a', 'checked')
    return len(rows), bad


def rel_neo(f, line):
    for base in (ncc.WWW, *[ncc.pkg_root(p) for p in ('amd', 'sf')]):
        try:
            return f'{f.relative_to(base)}:{line}'
        except ValueError:
            pass
    return f'{f}:{line}'


def chain(classes, name, seen=()):
    c = classes.get(name)
    return [] if not c or name in seen else [name, *chain(classes, c['super'], (*seen, name))]


def allows_new(props, classes):
    """The neo object offers to create from typed text: its own allowNew / createNew, else its class's (a
    ContactCombo with `createDialog: null` does not)."""
    mod = re.match(r'[\w$]+', props.get('module') or '')
    if mod and (props.get('createDialog') or '').strip().rstrip(',') == 'null' and \
            'ContactCombo' in chain(classes, mod.group(0)):
        return False
    if 'allowNew' in props:
        return value_ok('allowNew', props['allowNew'])
    if 'createNew' in props:
        return value_ok('createNew', props['createNew'])
    return bool(mod) and value_ok('allowNew', class_vals(classes, mod.group(0)).get('allowNew') or '')


def has_key(props, key, classes, want=None):
    """The neo object sets the option (to the classic value): itself, else through its `module` class. Its own
    false / null wins over the class."""
    if key == 'allowNew':
        return allows_new(props, classes)
    if key in props:
        return value_ok(key, props[key]) and same_value(key, want, props[key].strip().rstrip(','))
    mod = re.match(r'[\w$]+', props.get('module') or '')
    v = class_vals(classes, mod.group(0)).get(key) if mod else None
    return v is not None and value_ok(key, v) and same_value(key, want, v)


NO_TEXT = {'SelectField'}  # neo fields without a text input: selectOnFocus does nothing
CHIPS = re.compile(r'Ext\.extend\s*\(\s*go\.form\.Chips\b')
NA = re.compile(r'\b(none|not needed|not ported|dead)\b', re.I)


def map_rows(porting):
    """(cells, index of the neo column) of each row of a table with a neo column (a PORTING.md map, neo-core-map.md)."""
    hdr = None
    for line in porting.splitlines():
        line = line.strip()
        if not line.startswith('|'):
            hdr = None
            continue
        cells = [c.strip() for c in re.split(r'(?<!\\)\|', line[1:-1] if line.endswith('|') else line[1:])]
        if hdr is None:
            hdr = next((k for k, h in enumerate(cells) if h.lower().startswith('neo')), -1)
        elif hdr > 0 and not set(line) <= set('|-: '):
            yield cells, hdr


def porting_row(porting, rel, cls):
    """The neo cell of the first map row whose classic cells name the file (its path or its name) or the class."""
    names = [Path(rel).name] + ([cls] if cls else [])
    for cells, i in map_rows(porting):
        if any(f'`{rel}`' in c or re.search(r'(?<![\w/])' + re.escape(n) + r'\b', c) for n in names for c in cells[:i]):
            return ' '.join(cells[i:])
    return None


def by_porting(s, rel, porting, classes):
    """An unmatched site through the module's PORTING.md: `n/a` when its row says the component is not ported (none,
    dead, not needed), else the classes its neo cell names (`Foo.mjs`, `GO.x.form.Foo`) checked for the key."""
    cell = porting_row(porting, rel, s['cls'] if s['level'] == 'class' else None)
    if cell is None:
        return 'UNMATCHED', []
    stems = re.findall(r'(\w+)\.mjs', cell) + [g.split('.')[-1] for g in re.findall(r'\bGO\.[\w.]+', cell)]
    if not stems:
        return ('n/a', [cell[:60]]) if NA.search(cell) else ('UNMATCHED', [])
    found = [st for st in stems if st in classes]
    if s.get('off'):  # classic turned allowNew off: the mapped class must not offer it (else check its fields by hand)
        on = [st for st in found if allows_new({'module': st}, classes)]
        return ('ON', [f'PORTING: {", ".join(on[:3])}']) if on else ('ok', [])
    want = s.get('value', '').rstrip(',')
    ok = any(has_key({'module': st}, s['key'], classes, want) for st in found)
    if s['level'] != 'class':  # a field of a component the row maps to a neo class: that class sets it
        return ('ok', []) if ok else ('UNMATCHED', [f'PORTING: {", ".join(stems[:3])}'])
    if ok:
        return 'ok', []
    return ('MISSING', [rel_neo(classes[st]['file'], 1) for st in found[:2]]) if found else ('UNMATCHED', [])


def match(s, classes, objects, nsites):
    key = s['key']
    if s.get('off') and s['level'] == 'class' and s['cls'] in classes:
        c = classes[s['cls']]
        return ('ON', [rel_neo(c['file'], 1)]) if allows_new({'module': s['cls']}, classes) else ('ok', [])
    if s['level'] == 'class':
        c = classes.get(s['cls'] or '')
        if not c:
            return 'UNMATCHED', []
        if key == 'selectOnFocus' and NO_TEXT & set(chain(classes, s['cls'])):
            return 'n/a', ['no text input: ' + ', '.join(NO_TEXT & set(chain(classes, s['cls'])))]
        v = class_vals(classes, s['cls']).get(key)
        if v is not None and value_ok(key, v) and same_value(key, s.get('value', '').rstrip(','), v):
            return 'ok', []
        return 'MISSING', [rel_neo(c['file'], 1)]
    for prop, val in (('name', s['name']), ('labelText', s['label']), ('placeholderText', s['empty'])):
        if not val:
            continue
        hits = [(f, line, p) for f, line, p in objects
                if text_of(p.get(prop)) == val or (prop == 'name' and text_of(p.get('reference')) == val)]
        same = [h for h in hits if h[0].stem == Path(s.get('file', '')).stem]
        hits = same or hits  # the neo file named like the classic one holds the counterpart
        mods = [re.match(r'[\w$]*', p.get('module') or '').group(0) for f, line, p in hits]
        if hits and key == 'selectOnFocus' and all(NO_TEXT & set(chain(classes, m)) for m in mods):
            return 'n/a', ['no text input: ' + ', '.join(sorted(set(mods)))]
        if hits and s.get('off'):  # classic turned allowNew off: no neo counterpart may offer it
            on = [rel_neo(f, line) for f, line, p in hits if allows_new(p, classes)]
            return ('ON', on[:3]) if on else ('ok', [])
        if hits:
            # an object without `module` in a class file is that class's own config (e.g. in construct())
            if any(has_key(p, key, classes, s.get('value', '').rstrip(',')) or
                   'module' not in p and has_key({'module': f.stem}, key, classes, s.get('value', '').rstrip(','))
                   for f, line, p in hits):
                return 'ok', []
            return 'MISSING', [rel_neo(f, line) for f, line, p in hits[:3]]
    return 'UNMATCHED', []


def core68():
    """Core sites (views/extjs3, legacy modules) whose key value 26 changed from 6.8, by file and key."""
    n = 0
    for mod in ncc.core_modules().values():
        f26 = ncc.sources(ncc.WWW, mod, mod.root26)
        f68 = ncc.sources(ncc.WWW68, mod, mod.root68)
        for rel in sorted(set(f26) | set(f68)):
            def vals(fs):
                out = {}
                for f in fs or []:
                    src = f.read_text(errors='replace')
                    for km in KEY.finditer(mask(src)):
                        out.setdefault(km.group(1), []).append(src[km.end():km.end() + 30].split('\n')[0].split(',')[0].strip())
                return out
            a, b = vals(f68.get(rel)), vals(f26.get(rel))
            for k in KEYS:
                if sorted(a.get(k, [])) != sorted(b.get(k, [])):
                    print(f'  {mod.name}/{rel} {k}: 6.8 {a.get(k, [])} -> 26 {b.get(k, [])}')
                    n += 1
    return n


def self_test():
    with tempfile.TemporaryDirectory() as tmp:
        _self_test(Path(tmp))


def _self_test(tmp):
    js = ("GO.x.Combo = Ext.extend(go.form.ComboBox, {\n  selectOnFocus: true, // x {\n  minChars: 0\n});\n"
          "var f = new GO.x.Combo({name: 'a', allowNew: {b: 1}, fieldLabel: t(\"Label\")});\n"
          "GO.x.Y = Ext.extend(Ext.Panel, {initComponent: function() {\n this.allowNew = {c: 1};\n"
          " this.items = [{xtype: 'combo', hiddenName: 'h', selectOnFocus: false, minChars: 2, emptyText: 'E'}];}});\n")
    p = tmp / 'selftest.js'
    p.write_text(js)
    got = [(s['key'], s['level'], s['cls'], s['name'], s['label'], s['empty']) for s in sites(p, False)]
    assert got == [('selectOnFocus', 'class', 'Combo', None, None, None),
                   ('allowNew', None, None, 'a', 'Label', None),
                   ('allowNew', 'class', 'Y', None, None, None),
                   ('minChars', None, None, 'h', None, 'E')], got
    mjs = ("class C extends ComboBox {\n static config = {\n className: 'GO.m.C',\n selectOnFocus: true\n }\n}\n"
           "const items = [{module: C, name: 'a'}, {module: ComboBox, name: 'h', minChars: 2}];\n")
    p = tmp / 'selftest.mjs'
    p.write_text(mjs)
    ns = sites(p, True)
    objs = neo_objects(p)
    assert [(s['key'], s['level'], s['cls']) for s in ns] == [('selectOnFocus', 'class', 'C'), ('minChars', None, None)]
    classes = index_files([p], {})
    assert classes['C']['vals'] == {'selectOnFocus': 'true'} and classes['C']['super'] == 'ComboBox'
    objects = [(p, line, props) for line, props in objs]
    assert match({'key': 'selectOnFocus', 'level': None, 'name': 'a', 'label': None, 'empty': None}, classes, objects, ns)[0] == 'ok'
    assert match({'key': 'allowNew', 'level': None, 'name': 'a', 'label': None, 'empty': None}, classes, objects, ns)[0] == 'MISSING'
    assert match({'key': 'minChars', 'level': None, 'name': 'h', 'label': None, 'empty': None, 'value': '2'}, classes, objects, ns)[0] == 'ok'
    assert match({'key': 'minChars', 'level': None, 'name': 'h', 'label': None, 'empty': None, 'value': '3'}, classes, objects, ns)[0] == 'MISSING'
    # two classes in one file: each keeps its own options and superclass
    two = tmp / 'two.mjs'
    two.write_text("class L extends List {\n static config = {className: 'GO.m.L', allowNew: true}\n}\n"
                   "class K extends ComboBox {\n static config = {className: 'GO.m.K', minChars: 2}\n}\n")
    cl = index_files([two], {})
    assert cl['L']['vals'] == {'allowNew': 'true'} and cl['K']['vals'] == {'minChars': '2'} and cl['K']['super'] == 'ComboBox'
    # a field's own false wins over its class
    assert not has_key({'module': 'C', 'selectOnFocus': 'false'}, 'selectOnFocus', classes)
    # createNew: null and a ContactCombo without its dialog create nothing
    cc = {'ContactCombo': {'vals': {'allowNew': 'true'}, 'file': p, 'super': 'ComboBox'}}
    assert not allows_new({'createNew': 'null'}, cc)
    assert not allows_new({'module': 'ContactCombo', 'allowNew': 'true', 'createDialog': 'null'}, cc)
    assert allows_new({'module': 'ContactCombo'}, cc)
    assert match({'key': 'minChars', 'level': None, 'name': 'zz', 'label': None, 'empty': None}, classes, objects, ns)[0] == 'UNMATCHED'


def main(args):
    self_test()
    if args[:1] == ['--self-test']:
        print('self-test ok')
        return 0
    if args[:1] == ['--core68']:
        return 1 if core68() else 0
    show_all = '--all' in args
    args = [a for a in args if a != '--all']
    pkg = None
    if args[:1] == ['--pkg']:
        pkg, args = args[1], args[2:]
    if args[:1] == ['--framework']:
        mod = ncc.Module('core', ncc.WWW / 'views/neo/src', None, False)
        mod.__class__ = type('Framework', (ncc.Module,), {'neo': property(lambda self: self.root26)})
        t, b = check_module(mod, 'framework', show_all)
        print(f'{t} classic sites, {b} not ok')
        return 1 if b else 0
    mods = ncc.pkg_modules(pkg) if pkg else ncc.core_modules()
    total = bad = 0
    for n in args or list(mods):
        if n not in mods:
            print(f'{n}: no views/neo', file=sys.stderr)
            bad += 1
            continue
        print(n)
        t, b = check_module(mods[n], not pkg, show_all)
        total, bad = total + t, bad + b
    print(f'{total} classic sites, {bad} not ok')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
