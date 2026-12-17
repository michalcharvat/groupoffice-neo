// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// The values and texts of GO.form.DateRangeField (date filters) and GO.form.RecurrenceField (JMAP RecurrenceRule)
// (card C02, docs/neo-test-coverage.md). The menus and dialogs a user clicks: e2e/formFieldsTyping.spec.mjs.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: DateRangeField}  = await import('../src/form/DateRangeField.mjs'),
      {default: RecurrenceField} = await import('../src/form/RecurrenceField.mjs'),
      {toYmd}                    = await import('../src/DateUtil.mjs');

const roots  = [],
      create = (module, config) => {
          const cmp = Neo.create(module, {appName: 'test', windowId: 1, ...config});
          roots.push(cmp);
          return cmp
      },
      ymd = (value, key) => value?.[key] ? toYmd(value[key]) : null;

afterEach(() => roots.splice(0).forEach(cmp => cmp.destroy()));

describe('GO.form.DateRangeField', () => {
    it('setRange() writes the value GO date filters take: a range, from, until (exclusive day after)', () => {
        const field = create(DateRangeField, {name: 'date'});
        let changed;
        field.on('change', ({value}) => changed = value);

        field.setRange(new Date(2026, 9, 31), new Date(2026, 9, 1));
        assert.equal(field.value, '2026-10-01..2026-10-31', 'swapped into order');
        assert.equal(changed, field.value, 'a user change');

        field.setRange(new Date(2026, 9, 1), null);
        assert.equal(field.value, '>=2026-10-01');
        field.setRange(null, new Date(2026, 9, 31));
        assert.equal(field.value, '<2026-11-01');
        field.setRange(null, null);
        assert.equal(field.value, null)
    });

    it('getRange() reads every form back into dates, until inclusive', () => {
        const field = create(DateRangeField, {name: 'date'}),
              range = value => (field.value = value, ['from', 'until'].map(k => ymd(field.getRange(), k)));

        assert.deepEqual(range('2026-10-01..2026-10-31'), ['2026-10-01', '2026-10-31']);
        assert.deepEqual(range('>=2026-10-01'), ['2026-10-01', null]);
        assert.deepEqual(range('>2026-10-01'), ['2026-10-02', null]);
        assert.deepEqual(range('<=2026-10-31'), [null, '2026-10-31']);
        assert.deepEqual(range('<2026-11-01'), [null, '2026-10-31']);
        field.value = null;
        assert.equal(field.getRange(), null)
    });

    it('toText(): one day once, a range with a dash, open ends with >= / <= on the shown day', () => {
        assert.equal(DateRangeField.toText(null), '');
        const day = DateRangeField.toText('2020-03-05..2020-03-05');
        assert.ok(day && !day.includes(' - '), 'one day shown once');
        assert.equal(DateRangeField.toText('2020-03-05..2020-03-09'), day + ' - ' + DateRangeField.toText('2020-03-09..2020-03-09'));
        assert.equal(DateRangeField.toText('>=2020-03-05'), '>= ' + day);
        assert.equal(DateRangeField.toText('<=2020-03-05'), '<= ' + day);
        assert.equal(DateRangeField.toText('<2020-03-06'), '<= ' + day, 'until is exclusive: the day before is shown');
        assert.equal(DateRangeField.toText('>2020-03-04'), '>= ' + day, 'after: the next day is shown');
        assert.equal(DateRangeField.toText('odd'), 'odd')
    });

    it('the presets pick whole days, weeks, months and years; the clear button empties it', () => {
        const field = create(DateRangeField, {name: 'date'}),
              items = Object.fromEntries(field.menuItems().map(item => [item.id, item])),
              pick  = id => (items[id].handler(), field.value);

        const today = pick('today').split('..'),
              week  = pick('thisweek').split('..').map(d => Date.parse(d));
        assert.equal(today[0], today[1]);
        assert.equal((week[1] - week[0]) / 864e5, 6, 'this week: seven days');
        assert.equal(new Date(week[0]).getUTCDay(), 1, 'from Monday (DateUtil.weekStart)');
        assert.ok(week[0] <= Date.parse(today[0]) && Date.parse(today[0]) <= week[1], 'with today in it');
        assert.match(pick('thismonth'), /^\d{4}-\d{2}-01\.\.\d{4}-\d{2}-(28|29|30|31)$/);
        assert.match(pick('thisyear'), /^(\d{4})-01-01\.\.\1-12-31$/);

        const q2 = items.years.items[0].items[1];
        q2.handler();
        assert.match(field.value, /^(\d{4})-04-01\.\.\1-06-30$/, 'Q2 of last year');
        q2.items[2].handler();
        assert.match(field.value, /^(\d{4})-06-01\.\.\1-06-30$/, 'June');

        field.onBoxClick({path: [{cls: ['go-daterange-clear']}]});
        assert.equal(field.value, null)
    });
});

describe('GO.form.RecurrenceField', () => {
    // Friday 16 October 2026: the third Friday; 30 October is the last one
    const start = '2026-10-16';

    it('the presets build the JMAP rule of the start date', () => {
        const field = create(RecurrenceField, {name: 'recurrenceRule', startDate: start}),
              // the menu is built for the start date when it opens
              pick  = id => (field.menuItems().find(item => item.id === id).handler(), field.value);

        assert.deepEqual(pick('daily'), {frequency: 'daily'});
        assert.deepEqual(pick('monthday'), {frequency: 'monthly', byMonthDay: [16]});
        assert.deepEqual(pick('monthnth'), {frequency: 'monthly', byDay: [{day: 'fr', nthOfPeriod: 3}]});
        assert.deepEqual(pick('workdays').byDay.map(d => d.day), ['mo', 'tu', 'we', 'th', 'fr']);
        assert.equal(pick('none'), null);

        field.setStartDate('2026-10-30');
        assert.equal(field.weekOfMonth(), -1, 'the last week of the month');
        assert.deepEqual(pick('monthnth'), {frequency: 'monthly', byDay: [{day: 'fr', nthOfPeriod: -1}]})
    });

    it('toText() describes the rule as the classic client does', () => {
        const text = rule => RecurrenceField.toText(rule, new Date(2026, 9, 16));

        assert.equal(text(null), 'Not recurring');
        assert.equal(text({frequency: 'daily'}), 'Daily');
        assert.equal(text({frequency: 'weekly'}), 'Weekly at Friday');
        assert.equal(text({frequency: 'weekly', interval: 2, byDay: [{day: 'mo'}, {day: 'we'}]}), 'Every 2 weeks at Monday, Wednesday');
        assert.equal(text({frequency: 'weekly', byDay: ['mo', 'tu', 'we', 'th', 'fr'].map(day => ({day}))}), 'Weekly at Workdays');
        assert.equal(text({frequency: 'monthly', byDay: [{day: 'fr', nthOfPeriod: -1}]}), 'Monthly at the last Friday');
        assert.equal(text({frequency: 'monthly', byMonthDay: [1, 15], count: 6}), 'Monthly at day 1, 15, 6 times');
        assert.match(text({frequency: 'yearly', until: '2030-10-16'}), /^Annually, until /);
        assert.equal(text({frequency: 'hourly'}), 'Unsupported frequency: hourly')
    });

    it('keeps a copy of the rule it is given, null when there is no frequency', () => {
        const rule  = {frequency: 'weekly', byDay: [{day: 'mo'}]},
              field = create(RecurrenceField, {name: 'r', value: rule});

        rule.byDay[0].day = 'tu';
        assert.equal(field.value.byDay[0].day, 'mo');
        field.value = {interval: 2};
        assert.equal(field.value, null)
    });
});
