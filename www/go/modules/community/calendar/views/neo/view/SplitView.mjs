import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import calendarData from '../data.mjs';
import {addDays, dayNumber, format, startOfDay, weekOfYear, weekStart, ymd} from '../util/date.mjs';
import CalendarView from './CalendarView.mjs';
import MonthView    from './MonthView.mjs';
import {userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';

const t = translator('community', 'calendar');

/**
 * @summary One row per shown calendar, sorted by name, over the days of a week (GOUI SplitView). The rows have a fixed height
 * and the view scrolls. A mouse down in a row makes that calendar the one new events go into.
 */
class SplitView extends MonthView {
    static config = {
        className: 'GO.community.calendar.SplitView',
        baseCls  : ['go-cal', 'split']
    }

    /** @member {Object} calendars id → Calendar, also of calendars that are not subscribed */
    calendars = {}
    /** @member {Number} fit events shown per calendar and day; with more the last line is "+ n more" */
    fit = 5

    get weekNumbers() {
        return false
    }

    get dayNumbers() {
        return false
    }

    // GOUI SplitView: an event in two shown calendars is in both rows
    get mergesDuplicates() {
        return false
    }

    /**
     * @summary The row's calendar becomes the target before a drag draws the new event in it (GOUI setActiveCalendar()).
     */
    onDragDown(data) {
        const id = CalendarView.dataFromEvent(data, 'calid');
        id && (CalendarView.selectedCalendarId = id);
        super.onDragDown(data)
    }

    goto(date, days) {
        let me = this;

        me.wdays = days || 5;
        me.days  = me.wdays;
        me.month = null;
        me.day   = weekStart(startOfDay(date));
        me.viewModel = [];
        me.render();
        me.adapter.goto(me.day, addDays(me.day, me.wdays))
    }

    /**
     * @summary Nothing to fit: the rows have a fixed height and don't share the view's (MonthView's do).
     */
    async onResize() {}

    /**
     * @summary A row has room for fit + 1 lines: one line too many shows itself instead of "+ 1 more".
     * By line number, not by count: an event of more days keeps the line of its first day.
     * @param {Object} slots the day's taken lines: line number → true
     * @returns {Number}
     */
    hiddenLines(slots) {
        const lines = Object.keys(slots).map(Number);

        return lines.some(line => line > this.fit) ? lines.filter(line => line >= this.fit).length : 0
    }

    get calendarIds() {
        return this.adapter.byType('event').filter.inCalendars || []
    }

    populate() {
        let me      = this,
            ids     = me.calendarIds,
            missing = ids.filter(id => !calendarData.getCalendar(id) && !me.calendars[id]);

        if (missing.length && !me.loadingCalendars) {
            me.loadingCalendars = true;

            client.get('Calendar', missing, ['id', 'name', 'color']).then(list => {
                list.forEach(c => me.calendars[String(c.id)] = c)
            }).catch(e => console.error(e)).finally(() => {
                me.loadingCalendars = false;
                me.isDestroyed || me.render()
            })
        }

        super.populate()
    }

    /**
     * @summary Draws the heads of the days, then the name and the row of every shown calendar, by name.
     */
    render() {
        let me    = this,
            today = dayNumber(userNow()),
            heads = [{tag: 'li', cls: ['weeknb'], text: t('Wk') + ' ' + weekOfYear(me.day)}],
            cn;

        for (let i = 0; i < me.wdays; i++) {
            const day = addDays(me.day, i);
            heads.push({tag: 'li', cls: dayNumber(day) === today ? ['today'] : [], cn: [{vtype: 'text', text: format(day, 'D')}, {tag: 'em', text: format(day, 'j')}]})
        }

        cn = [{tag: 'ul', id: me.id + '__head', cn: heads}];

        const all = [...me.viewModel].sort((a, b) => a.start - b.start);

        const calendars = me.calendarIds.map(id => calendarData.getCalendar(id) || me.calendars[id]).filter(Boolean)
            .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')));

        calendars.forEach(calendar => {
            const id = calendar.id;

            me.viewModel = all.filter(item => String(item.data.calendarId) === String(id));
            me.continues = [];
            me.iterator  = 0;

            const row = me.renderWeek(me.day, today);
            row['data-calid'] = String(id);
            // the lines, their .4rem margin and the borders
            row.style = {height: `calc(${((me.fit + 1) * me.rowHeight + .4).toFixed(1)}rem + 2px)`};

            cn.push({tag: 'div', cn: [{tag: 'i', cls: ['go-icon'], style: {color: '#' + calendar.color}, text: 'event'}, {vtype: 'text', text: ' ' + calendar.name}]}, row)
        });

        me.viewModel = all;
        me.vdom.cn = cn;
        me.update()
    }
}

export default Neo.setupClass(SplitView);
