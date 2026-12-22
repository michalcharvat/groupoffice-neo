import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import calendarData from '../data.mjs';
import {addDays, dateSettings, dayNumber, diffDays, format, parseDate, startOfDay, weekDay, weekOfYear, weekStart, ymd} from '../util/date.mjs';
import {dayNames} from '../../../../../../../views/neo/src/Format.mjs';
import {groupByDay, scheduleRows} from '../util/schedule.mjs';
import CalendarView from './CalendarView.mjs';
import {userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';

const t = translator('community', 'calendar');

/**
 * Month (and "weeks") view: a row per week, all items as lines (GOUI MonthView)
 *
 * Compact (a month, not "weeks", on a phone: setPhone() by Main): short week rows with a dot per item instead of the
 * lines, a tap selects a day (`selectDay` {day}; one of another month: `monthClick`) and the selected day's items show
 * in `agenda` (a GO.community.calendar.DayList, owned by Main, hidden otherwise)
 */
class MonthView extends CalendarView {
    static config = {
        className: 'GO.community.calendar.MonthView',
        baseCls  : ['go-cal', 'month']
    }

    /** @member {Number} wdays days per row */
    wdays = 7
    /** @member {Number} fit lines that fit in a week row */
    fit = 3
    /** @member {Number|null} month 0-11 of a month view, null for "weeks" */
    month = null
    /** @member {Boolean} phone the window is as narrow as a phone */
    phone = false
    /** @member {Boolean} compact dots instead of lines, a tap selects the day: a month on a phone (render()) */
    compact = false
    /** @member {GO.community.calendar.DayList|null} agenda shows the selected day's items while compact */
    agenda = null
    /** @member {Number} dots most dots per day while compact */
    dots = 3

    get weekNumbers() {
        return calendarData.prefs.showWeekNumbers !== false
    }

    get dayNumbers() {
        return true
    }

    construct(config) {
        super.construct(config);
        this.addDomListeners({resize: this.onResize, scope: this})
    }

    /**
     * @param {Date} date
     * @param {Number} [days] weeks view: number of days from the week of date, else the month of date
     */
    goto(date, days) {
        let me    = this,
            start = startOfDay(date);

        me.selectedDay = start;

        if (days) {
            me.month = null;
            me.day   = weekStart(start);
            me.days  = Math.ceil(days / 7) * 7
        } else {
            me.month = start.getMonth();
            me.day   = weekStart(new Date(start.getFullYear(), start.getMonth(), 1));

            // the weeks that cover the month
            const last = new Date(start.getFullYear(), start.getMonth() + 1, 0);
            me.days = Math.ceil((diffDays(me.day, last) + 1) / 7) * 7
        }

        me.viewModel = [];
        me.render();
        me.adapter.goto(me.day, addDays(me.day, me.days), {decorate: true})
    }

    /**
     * @summary On a phone a month is compact: dots instead of lines, the selected day's items in the agenda.
     * @param {Boolean} value
     */
    setPhone(value) {
        this.phone = value;
        // before the first goto() there is nothing to draw
        this.selectedDay && this.render()
    }

    /**
     * @summary Compact: selects a day, shows its items in the agenda; `selectDay` {day}.
     * @param {Date} day
     */
    selectDay(day) {
        // a day of the month before or after: that month (forward() goes on from it)
        if (day.getMonth() !== this.month) {
            this.fire('monthClick', {day});
            return
        }

        this.selectedDay = startOfDay(day);
        this.render();
        this.fire('selectDay', {day: this.selectedDay})
    }

    /**
     * @summary Compact: a tap on a day selects it, also on its number (no day view)
     * @param {Object} data
     * @protected
     */
    onViewClick(data) {
        const node = this.compact && CalendarView.nodeWith(data, 'date');

        node ? this.selectDay(parseDate(node.data.date)) : super.onViewClick(data)
    }

    /**
     * @summary Compact: a tap is no drag (no new event on mousedown)
     * @param {Object} data
     * @protected
     */
    onDragDown(data) {
        this.compact || super.onDragDown(data)
    }

    async onResize() {
        let me = this;

        if (!me.mounted || !me.days) {
            return
        }

        const [rect, head] = await me.getDomRect([me.id, me.id + '__head']);

        if (!rect || !head?.height) {
            return
        }

        const remPx  = head.height / 4,
              rows   = me.days / me.wdays,
              rowRem = (rect.height - head.height) / rows / remPx,
              fit    = Math.max(0, Math.floor((rowRem - 3.4) / me.rowHeight));

        if (fit !== me.fit) {
            me.fit = fit;
            me.render()
        }
    }

    render() {
        let me    = this,
            today = dayNumber(userNow()),
            cn    = [me.renderHead()];

        // same start: by id (0 without one, e.g. holidays), so equal-start items keep one order across renders
        me.viewModel.sort((a, b) => (a.start - b.start) || (a.data.id > b.data.id) - (a.data.id < b.data.id));
        me.continues = [];
        me.iterator  = 0;
        me.compact   = me.phone && me.month !== null;
        me.toggleCls('compact', me.compact);
        me.agenda && (me.agenda.hidden = !me.compact);
        // compact: the items per day for the dots
        me.byDay     = me.compact ? new Map(groupByDay(me.viewModel, me.day, addDays(me.day, me.days)).map(d => [dayNumber(d.day), d.items])) : null;

        for (let week = 0; week < me.days / me.wdays; week++) {
            cn.push(me.renderWeek(addDays(me.day, week * me.wdays), today))
        }

        me.vdom.cn = cn;
        me.update();
        me.compact && me.agenda && me.showAgenda()
    }

    /**
     * @summary The selected day's items in the agenda; "No events" without any.
     */
    showAgenda() {
        const start = this.selectedDay,
              end   = addDays(start, 1);

        this.agenda.setRows(scheduleRows(groupByDay(this.viewModel, start, end), {start, end, today: start, months: false}))
    }

    renderHead() {
        const now     = userNow(),
              current = this.month !== null && this.month === now.getMonth() && this.day <= now && now < addDays(this.day, this.days);

        return {
            tag: 'ul',
            id : this.id + '__head',
            cn : dayNames(false, dateSettings.firstWeekday).map((name, i) => ({tag: 'li', cls: current && weekDay(now) === i ? ['current'] : [], text: name.substring(0, 2)}))
        }
    }

    /**
     * Lines of the items in one week row (GOUI drawWeek())
     * @param {Date} start
     * @returns {Object[]}
     */
    weekLines(start) {
        let me    = this,
            end   = addDays(start, me.wdays),
            lines = [],
            still = [],
            e;

        me.slots = Array.from({length: me.wdays}, () => ({}));

        while ((e = me.continues.shift())) {
            lines.push(me.eventLine(e, start));
            e.end > end && still.push(e)
        }

        me.continues = still;

        while ((e = me.viewModel[me.iterator]) && e.start < end) {
            if (e.end > start) {
                lines.push(me.eventLine(e, start));
                e.end > end && me.continues.push(e)
            }
            me.iterator++
        }

        return lines
    }

    /**
     * @summary The number of "+ n more" of a day, 0 or less: every line fits.
     * @param {Object} slots the day's taken lines: line number → true
     * @returns {Number}
     */
    hiddenLines(slots) {
        return Object.keys(slots).length - this.fit
    }

    /**
     * @summary One week row: its lines over the days, each day with its number and "+ n more".
     * @param {Date} start first day of the row
     * @param {Number} today day number of today
     * @returns {Object} vdom
     */
    renderWeek(start, today) {
        let me    = this,
            lines = me.compact ? [] : me.weekLines(start),
            showWeekNumbers = me.weekNumbers && !me.compact,
            selected = me.compact && dayNumber(me.selectedDay),
            days  = [];

        for (let i = 0; i < me.wdays; i++) {
            const day    = addDays(start, i),
                  dn     = dayNumber(day),
                  dots   = me.compact ? me.byDay.get(dn) || [] : null,
                  more   = me.compact ? 0 : me.hiddenLines(me.slots[i]);

            days.push({
                tag        : 'li',
                'data-date': ymd(day),
                cls        : [
                    dn === today ? 'today' : null,
                    dn < today ? 'past' : null,
                    me.month !== null && day.getMonth() !== me.month ? 'other' : null,
                    day.getDay() % 6 === 0 ? 'weekend' : null,
                    more > 0 ? 'showMore' : null,
                    dn === selected ? 'selected' : null
                ].filter(Boolean),
                cn: [
                    i === 0 && showWeekNumbers ? {tag: 'sub', cls: ['weeknb'], 'data-action': 'weekClick', text: t('W') + ' ' + weekOfYear(day)} : null,
                    !me.dayNumbers ? null : {tag: 'span', 'data-action': 'dayClick', cn: [{tag: 'em', text: String(day.getDate())}, {vtype: 'text', text: day.getDate() === 1 ? ' ' + format(day, 'M') : ''}]},
                    // floated right after the day number: shown left of it; not in SplitView (no day numbers)
                    ...(me.dayNumbers ? me.dayDecorations(day) : []),
                    dots ? {tag: 'div', cls: ['go-cal-dots'], cn: dots.slice(0, me.dots).map(item => ({tag: 'i', style: {backgroundColor: '#' + item.color}}))}
                        : {tag: 'div', cls: ['more'], 'data-action': 'dayClick', style: {height: me.rowHeight + 'rem'}, text: t('+ {n} more').replace('{n}', more)}
                ].filter(Boolean)
            })
        }

        return {tag: 'ol', cn: [{tag: 'li', cls: ['events'], 'data-week': ymd(start), 'data-days': String(me.wdays), cn: lines}, ...days]}
    }
}

export default Neo.setupClass(MonthView);
