// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const Format                                   = await import('../src/Format.mjs'),
      {applyPath, fetchPath}                   = await import('../src/util/Object.mjs'),
      {default: QuoteStripper}                 = await import('../src/util/QuoteStripper.mjs'),
      {default: Renderers}                     = await import('../src/grid/ColumnRenderers.mjs'),
      {default: Grid}                          = await import('../src/grid/GridPanel.mjs'),
      {default: DateColumn, NumberColumn, ValutaColumn} = await import('../src/grid/DateColumn.mjs'),
      {getType}                                = await import('../src/customfields/types.mjs');

const {userFormat} = Format,
      saved        = {...userFormat};

describe('GO.Format numbers (go.util.Format)', () => {
    beforeEach(() => Object.assign(userFormat, {decimalSeparator: ',', thousandsSeparator: '.', currency: '€'}));
    after(() => Object.assign(userFormat, saved));

    it('formatNumber() uses the user separators and decimals', () => {
        assert.equal(Format.formatNumber(1234567.891), '1.234.567,89');
        assert.equal(Format.formatNumber('1234.5', 0), '1.235');
        assert.equal(Format.formatNumber(-1234.5, 1), '-1.234,5');
        assert.equal(Format.formatNumber(-0.001), '0,00');
        assert.equal(Format.formatNumber(999), '999,00');
        assert.equal(Format.formatNumber('abc'), '');
        assert.equal(Format.formatNumber(null), '');
        userFormat.thousandsSeparator = '';
        userFormat.decimalSeparator   = '.';
        assert.equal(Format.formatNumber(1234.5), '1234.50')
    });

    it('valuta() puts the currency before the number', () => {
        assert.equal(Format.valuta(1500), '€ 1.500,00');
        assert.equal(Format.valuta(3, 0), '€ 3');
        assert.equal(Format.valuta(null), '');
        assert.equal(Format.valuta('N/A'), '')
    });

    it('duration(), timeRemaining() and minutes()', () => {
        assert.equal(Format.duration(5400), '1:30');
        assert.equal(Format.duration(5400, true), '01:30');
        assert.equal(Format.duration(3725, false, true), '1:02:05');
        assert.equal(Format.timeRemaining(3900), '1:05h');
        assert.equal(Format.timeRemaining(300), '5m');
        assert.equal(Format.timeRemaining(30), '30s');
        assert.equal(Format.minutes('2:04'), 124)
    });

    it('age() counts whole years', () => {
        const now  = new Date(),
              ymd  = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
              born = new Date(now.getFullYear() - 30, now.getMonth(), now.getDate()),
              next = new Date(now.getFullYear() - 30, now.getMonth(), now.getDate() + 1);

        assert.equal(Format.age(ymd(born)), 30);
        // a birthday tomorrow (same month or the next): not 30 yet
        next.getFullYear() === now.getFullYear() - 30 && assert.equal(Format.age(ymd(next)), 29);
        assert.equal(Format.age(null), '-')
    });
});

describe('GO.Format.textToHtml (go.util.textToHtml)', () => {
    it('escapes, links URLs and mail addresses and breaks lines', () => {
        const html = Format.textToHtml('See https://example.com/a?b=1&c=2.\n<b>mail</b> me@example.com or www.x.org');

        assert.ok(html.includes('<a class="normal-link" href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">https://example.com/a?b=1&amp;c=2</a>.<br>'));
        assert.ok(html.includes('&lt;b&gt;mail&lt;/b&gt;'));
        assert.ok(html.includes('href="mailto:me@example.com"'));
        assert.ok(html.includes('href="http://www.x.org"'));
        assert.equal(Format.textToHtml(''), '');
        assert.equal(Format.textToHtml(null), '')
    });

    it('a quote or bracket ends a link', () => {
        assert.ok(Format.textToHtml('"https://a.b/x" (https://c.d)').includes('href="https://c.d"'));
        assert.ok(!Format.textToHtml('https://a.b/"onmouseover=x').includes('"onmouseover'))
    })
});

describe('GO.util.Object (go.util.Object)', () => {
    it('applyPath() creates objects and arrays, returns the last parent', () => {
        const o = {};

        assert.equal(applyPath(o, 'foo.bar', 1), o.foo);
        applyPath(o, 'emails[].email', 'a@b');
        applyPath(o, 'emails[].email', 'c@d');
        applyPath(o, 'list[1]', 'x');
        applyPath(o, 'tags[]', 't');
        assert.deepEqual(o, {foo: {bar: 1}, emails: [{email: 'a@b'}, {email: 'c@d'}], list: o.list, tags: ['t']});
        assert.equal(o.list[1], 'x')
    });

    it('fetchPath() reads the path, null when missing', () => {
        const o = {permissions: {groups: [{id: 1}, {id: 2}]}, zero: 0};

        assert.equal(fetchPath(o, 'permissions.groups[1].id'), 2);
        assert.equal(fetchPath(o, 'permissions.groups[].id'), 2);
        assert.equal(fetchPath(o, 'zero'), 0);
        assert.equal(fetchPath(o, 'permissions.none.id'), null)
    })
});

describe('GO.util.QuoteStripper', () => {
    it('splits at a blockquote', () => {
        const qs = new QuoteStripper('Hi<br><blockquote>old</blockquote>');

        assert.equal(qs.getBodyWithoutQuote(), 'Hi<br>');
        assert.equal(qs.getQuote(), '<blockquote>old</blockquote>')
    });

    it('splits at a header block or a "> " line, keeps a body without one', () => {
        const qs = new QuoteStripper('<p>New</p><p>Subject: x</p><p>From: Some One &lt;one@example.com&gt;</p><p>old</p>');

        assert.equal(qs.getBodyWithoutQuote(), '<p>New</p>');
        assert.equal(new QuoteStripper('Hi<br>&gt; old').getQuote(), '&gt; old');
        assert.equal(new QuoteStripper('Hi').getQuote(), '')
    })
});

describe('GO.grid.ColumnRenderers', () => {
    it('yes/no, coloured, country, currency, duration, check', () => {
        assert.equal(Renderers.yesNo({value: 1}), 'Yes');
        assert.equal(Renderers.yesNo({value: '<x>'}), '&lt;x&gt;');
        assert.equal(Renderers.coloredYesNo({value: 0}), '<span class="go-no">No</span>');
        assert.equal(Renderers.countryCode({value: 'zz'}), 'zz');
        assert.equal(Renderers.currency({value: null}), '-');
        assert.equal(Renderers.duration({value: 90}), '1:30');
        assert.equal(Renderers.check({value: 0}), '')
    });

    it('dateExpired() marks a past date', () => {
        assert.ok(Renderers.dateExpired({value: '2000-01-01T00:00:00Z'}).includes('go-no'));
        assert.equal(Renderers.dateExpired({value: Date.now() / 1000 + 3600}), '')
    });

    it('Text() cuts at a word and keeps the full text as title', () => {
        assert.equal(Renderers.Text({value: 'Hello wonderful world', column: {maxLength: 12}}),
            '<span title="Hello wonderful world">Hello ...</span>');
        assert.equal(Renderers.Text({value: 'short', column: {}}), '<span title="short">short</span>');
        assert.equal(Renderers.Text({value: 'Hello wonderful', column: {maxLength: 8, cutWholeWords: false, showTooltip: false}}),
            'Hello wo ...')
    })
});

describe('GO.grid.DateColumn / NumberColumn / ValutaColumn', () => {
    beforeEach(() => Object.assign(userFormat, {dateFormat: 'd-m-Y', timeFormat: 'G:i', decimalSeparator: ',',
        thousandsSeparator: '.', currency: '$', shortDateInList: false}));
    after(() => Object.assign(userFormat, saved));

    it('are the ExtJS column types of GO.grid.GridPanel', () => {
        assert.equal(Grid.columnTypes.datecolumn, DateColumn);
        assert.equal(Grid.columnTypes.numbercolumn, NumberColumn);
        assert.equal(Grid.columnTypes.valutacolumn, ValutaColumn)
    });

    it('render in the user format', () => {
        const proto = DateColumn.prototype;

        assert.equal(proto.cellRenderer({column: {dateOnly: true}, value: '2026-03-04'}), '04-03-2026');
        assert.equal(proto.cellRenderer({column: {shortDate: false}, value: '2026-03-04T10:05:00'}), '04-03-2026 10:05');
        assert.ok(proto.cellRenderer({column: {shortDate: true}, value: '2026-03-04T10:05:00'}).startsWith('<span title="04-03-2026 10:05">'));
        assert.equal(proto.cellRenderer({column: {}, value: null}), '');
        assert.equal(NumberColumn.prototype.cellRenderer({column: {decimals: 1}, value: 1234.56}), '1.234,6');
        assert.equal(ValutaColumn.prototype.cellRenderer({column: {decimals: 2}, value: 5}), '$ 5,00');
        // not a number: the escaped text, never a bare currency
        assert.equal(NumberColumn.prototype.cellRenderer({column: {}, value: 'N/A'}), 'N/A');
        assert.equal(ValutaColumn.prototype.cellRenderer({column: {}, value: '<b>'}), '&lt;b&gt;')
    });

    it('visibleColumns() puts the header defaults under the config', () => {
        const [date, short, num, own] = Grid.visibleColumns([
            {type: 'datecolumn', dataField: 'a', text: 'A'},
            {type: 'datecolumn', dataField: 'b', text: 'B', shortDate: true},
            {type: 'numbercolumn', dataField: 'c', text: 'C'},
            {type: 'datecolumn', dataField: 'd', text: 'D', width: 90, cellAlign: 'left'}
        ], {autoExpandColumn: false});

        assert.deepEqual([date.width, date.cellAlign, short.width, num.cellAlign, own.width, own.cellAlign],
            [190, 'right', 128, 'right', 90, 'left'])
    })
});

describe('custom field Number / FunctionField detail', () => {
    beforeEach(() => Object.assign(userFormat, {decimalSeparator: ',', thousandsSeparator: ' '}));
    after(() => Object.assign(userFormat, saved));

    it('uses the user separators; a function result of 0 or below shows too', () => {
        const field = {options: {numberDecimals: 1}};

        assert.equal(getType({type: 'Number'}).detailHtml(field, 12345.67), '12 345,7');
        assert.equal(getType({type: 'FunctionField'}).detailHtml(field, -2), '-2,0');
        assert.equal(getType({type: 'FunctionField'}).detailHtml(field, 0), '0,0');
        assert.equal(getType({type: 'Number'}).detailHtml(field, null), null)
    })
});

describe('client.setUser() number formats', () => {
    after(() => Object.assign(userFormat, saved));

    it('takes the separators, currency and short date setting of the user, also an empty separator', async () => {
        const {default: client} = await import('../src/jmap/Client.mjs');

        client.setUser({id: 77, decimalSeparator: '.', thousandsSeparator: '', currency: 'CZK', shortDateInList: 0});
        assert.deepEqual([userFormat.decimalSeparator, userFormat.thousandsSeparator, userFormat.currency, userFormat.shortDateInList],
            ['.', '', 'CZK', 0]);
        assert.equal(Format.valuta(1234.5), 'CZK 1234.50');
        client.setUser(null)
    })
});

describe('C7 review fixes', () => {
    it('keeps a balanced bracket in a link, drops an unbalanced one', () => {
        assert.ok(Format.textToHtml('see https://x.org/Topic_(a).').includes('href="https://x.org/Topic_(a)"'));
        assert.ok(Format.textToHtml('(https://x.org/a)').includes('href="https://x.org/a"'))
    });

    it('negative durations like ExtJS', () => {
        assert.equal(Format.duration(-60), '-1:59');
        assert.equal(Format.timeRemaining(-60), '-1:59h')
    });

    it('applyPath() refuses prototype paths', () => {
        assert.throws(() => applyPath({}, '__proto__.polluted', 1));
        assert.equal({}.polluted, undefined)
    });

    it('a dateOnly cell escapes the user format', () => {
        const saved = userFormat.dateFormat;
        userFormat.dateFormat = '<Y>';
        assert.equal(DateColumn.prototype.cellRenderer({column: {dateOnly: true}, value: '2026-03-04'}), '&lt;2026&gt;');
        userFormat.dateFormat = saved
    })
});

describe('GO.Format list row helpers', () => {
    after(() => Object.assign(userFormat, saved));

    it('plainText() strips HTML and Markdown to one line', () => {
        assert.equal(Format.plainText('<p>Hello&nbsp;<b>world</b></p><p>a &amp; b</p><script>x()</script>'), 'Hello world a & b');
        assert.equal(Format.plainText('# Title\n\n- **bold** and _it_\n> [link](http://x) `code`', 'markdown'), 'Title bold and it link code');
        assert.equal(Format.plainText('  two\n\nlines ', 'text'), 'two lines');
        assert.equal(Format.plainText(null), '')
    });

    it('plainText() keeps underscores inside words, decodes hex and named entities, skips > in quoted attributes', () => {
        assert.equal(Format.plainText('see some_file_name and __bold__ or _it_', 'markdown'), 'see some_file_name and bold or it');
        assert.equal(Format.plainText('<p>it&#x2019;s &hellip; &mdash; &amp;lt; &unknown;</p>'), 'it\u2019s \u2026 \u2014 &lt; &unknown;');
        assert.equal(Format.plainText('<a title="a > b" href=\'x>y\'>link</a> text'), 'link text');
        assert.equal(Format.decodeEntities('&#39;&#039;&quot;&#X41;&nbsp;'), `''"A\u00A0`);
        assert.equal(Format.plainText('`_id_` and é_x_é, *a* ~~b~~', 'markdown'), '_id_ and é_x_é, a b');
        assert.equal(Format.plainText("<!-- don't show this -->Visible"), 'Visible');
        assert.equal(Format.decodeEntities('&constructor;'), '&constructor;')
    });

    it('shortDate() gives the time today, day and month this year, else the date', () => {
        Object.assign(userFormat, {dateFormat: 'd-m-Y', timeFormat: 'H:i'});
        const now = new Date(), pad = n => String(n).padStart(2, '0'),
              ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        assert.equal(Format.shortDate(`${ymd(now)} 07:05:00`), '07:05');
        assert.equal(Format.shortDate('2001-03-04 10:00:00'), '04-03-2001');
        const other = new Date(now.getFullYear(), now.getMonth() === 0 ? 1 : 0, 15);
        assert.match(Format.shortDate(`${ymd(other)} 10:00:00`), /^15 \S+$/);
        assert.equal(Format.shortDate(null), '')
    });
});
