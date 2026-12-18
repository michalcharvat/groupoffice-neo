import calendarData from '../data.mjs';
import {addDays, addDuration, dayNumber, diffDays, diffDuration, format, formatTime, parseDate, startOfDay, ymd, ymdhis} from '../util/date.mjs';
import CalendarView from './CalendarView.mjs';
import SplitView    from './SplitView.mjs';
import {userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';

/** rem width of one hour column */
const HOUR_WIDTH = 4;

/**
 * @summary Timeline: one row per shown calendar or resource (rooms, cars, people) over the hours of a day or a week,
 * scrolled horizontally (SplitView per hour).
 *
 * A mouse down in a row makes its calendar the target (SplitView), a drag over the hours draws a new event, a drag of
 * an item moves it by the hour (all day items by the day).
 */
class TimelineView extends SplitView {
    static config = {
        className: 'GO.community.calendar.TimelineView',
        baseCls  : ['go-cal', 'split', 'timeline']
    }

    /** @member {Boolean} scrolled scrolled to the morning once */
    scrolled = false

    /**
     * @summary Hour columns of the shown period
     * @returns {Number}
     */
    get columns() {
        return this.days * 24
    }

    /**
     * The empty slot menu pastes at the clicked hour
     * @returns {Boolean}
     */
    get viewSupportsTime() {
        return true
    }

    /**
     * @param {Date} date the first day (Main passes the week start of a week)
     * @param {Number} [days] 1 (day) or 7 (week)
     */
    goto(date, days) {
        let me = this;

        // another span (day / week) has other columns: scroll to its morning again
        me.scrolled = me.scrolled && me.days === (days || 1);
        me.days  = days || 1;
        me.wdays = me.days;
        me.month = null;
        me.day   = startOfDay(date);
        me.viewModel = [];
        me.render();
        me.adapter.goto(me.day, addDays(me.day, me.days));

        // as the week view: 6 hours to the right, once per span
        if (!me.scrolled) {
            me.scrolled = true;
            me.scrollToMorning()
        }
    }

    async scrollToMorning() {
        let me = this;

        await me.timeout(50);

        if (me.isDestroyed || !me.mounted) {
            me.scrolled = false;
            return
        }

        Neo.main.DomAccess.scrollTo({id: me.id, direction: 'left', value: 0, windowId: me.windowId});
        const [head] = await me.getDomRect([me.id + '__head']).catch(() => []);
        head?.width && Neo.main.DomAccess.scrollTo({id: me.id, direction: 'left', value: Math.round(head.width / me.columns * 6), windowId: me.windowId})
    }

    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);
        value && !this.scrolled && this.days && (this.scrolled = true, this.scrollToMorning())
    }

    /**
     * @summary Start of an hour column
     * @param {Number} index
     * @returns {Date}
     */
    columnDate(index) {
        // shortcut: wall clock hours; on a DST change day one column repeats or skips an hour, fine for a timeline
        const day = addDays(this.day, Math.floor(index / 24));
        day.setHours(index % 24);
        return day
    }

    /**
     * @summary Position of a time in hour columns, within the shown period
     * @param {Date} date
     * @returns {Number}
     */
    columnOf(date) {
        const pos = diffDays(this.day, startOfDay(date)) * 24 + date.getHours() + date.getMinutes() / 60;
        return Math.max(0, Math.min(this.columns, pos))
    }

    /**
     * @summary An item over its hours, a lane below the items it overlaps
     * @param {CalendarItem} item
     * @returns {Object}
     */
    lineStyle(item) {
        const cols  = this.columns,
              from  = this.columnOf(item.start),
              to    = Math.max(this.columnOf(item.end), from + .25),
              first = Math.min(cols - 1, Math.floor(from)),
              row   = this.calcRow(first, Math.max(1, Math.ceil(to) - first));

        this.lanes = Math.max(this.lanes, row + 1);

        return {
            left : (from * 100 / cols).toFixed(3) + '%',
            width: ((to - from) * 100 / cols - .05).toFixed(3) + '%',
            top  : (row * this.rowHeight).toFixed(2) + 'rem'
        }
    }

    /**
     * @summary Hour under the mouse: the cell, or the column of the events layer
     * @param {Object} data
     * @returns {Date|null}
     */
    dateAt(data) {
        const cell = CalendarView.nodeWith(data, 'date');

        if (cell && !CalendarView.nodeWith(data, 'uid')) {
            return parseDate(cell.data.date)
        }

        const layer = CalendarView.nodeWith(data, 'week');

        if (layer?.rect) {
            const cols = this.columns;
            return this.columnDate(Math.max(0, Math.min(cols - 1, Math.floor((data.clientX - layer.rect.x) / layer.rect.width * cols))))
        }

        return null
    }

    /**
     * @summary On an hour cell: draws a new timed event from that hour (the base draws by days)
     * @param {Object} data mousedown
     */
    dragDown(data) {
        let me   = this,
            cell = !CalendarView.nodeWith(data, 'uid') && CalendarView.nodeWith(data, 'date');

        if (!cell || me.currentCreation) {
            super.dragDown(data);
            return
        }

        const start = parseDate(cell.data.date),
              item  = CalendarView.newItem(start, {showWithoutTime: false});

        me.currentCreation = item;
        me.drag = {type: 'createDay', item, anchor: start, last: start, moved: false};
        me.addCls('go-cal-dragging');
        me.populate()
    }

    /**
     * @summary Moves the item by the hours the mouse passed (all day items by days), or stretches the new event over them
     * @param {Object} data mousemove
     */
    dragMove(data) {
        let me   = this,
            drag = me.drag,
            date = me.dateAt(data);

        if (!date || +drag.last === +date) {
            return
        }

        const item = drag.item;

        if (drag.type === 'moveDay') {
            if (item.data.showWithoutTime) {
                const days = diffDays(startOfDay(drag.last), startOfDay(date));

                if (!days) {
                    return
                }

                item.start = addDays(item.start, days);
                item.end   = addDays(item.end, days)
            } else {
                // the same wall clock duration after the move, also over a DST change
                const start = new Date(+item.start + (date - drag.last));

                item.end   = addDuration(start, diffDuration(item.start, item.end));
                item.start = start
            }
        } else {
            const [from, till] = drag.anchor <= date ? [drag.anchor, date] : [date, drag.anchor];

            item.start = new Date(from);
            item.end   = new Date(+till + 3600000)
        }

        drag.last  = date;
        drag.moved = true;
        me.addCls('go-cal-dragging');
        me.render()
    }

    render() {
        let me    = this,
            cols  = me.columns,
            width = {minWidth: cols * HOUR_WIDTH + 'rem'},
            now   = userNow(),
            heads = [],
            cn;

        for (let i = 0; i < cols; i++) {
            const hour = me.columnDate(i),
                  text = formatTime(hour);

            heads.push({
                tag: 'li',
                cls: [i % 24 === 0 ? 'daystart' : null, hour <= now && now < me.columnDate(i + 1) ? 'today' : null].filter(Boolean),
                cn : i % 24 === 0 && me.days > 1 ? [{tag: 'em', text: format(hour, 'D j')}, {vtype: 'text', text: ' ' + text}] : [{vtype: 'text', text}]
            })
        }

        cn = [{tag: 'ul', id: me.id + '__head', style: width, cn: heads}];

        const all   = [...me.viewModel].sort((a, b) => a.start - b.start),
              end   = addDays(me.day, me.days),
              today = dayNumber(now);

        me.calendarIds.forEach(id => {
            const calendar = calendarData.getCalendar(id) || me.calendars[id];

            if (!calendar) {
                return
            }

            me.slots = Array.from({length: cols}, () => ({}));
            me.lanes = 0;

            const lines = all.filter(item => String(item.data.calendarId) === String(id) && item.end > me.day && item.start < end)
                .map(item => me.eventLine(item, me.day)),
                  cells = [];

            for (let i = 0; i < cols; i++) {
                const hour = me.columnDate(i);

                cells.push({
                    tag        : 'li',
                    'data-date': ymdhis(hour),
                    cls        : [
                        i % 24 === 0 ? 'daystart' : null,
                        dayNumber(hour) < today ? 'past' : null,
                        hour.getDay() % 6 === 0 ? 'weekend' : null
                    ].filter(Boolean)
                })
            }

            cn.push(
                {tag: 'div', cn: [{tag: 'i', cls: ['go-icon'], style: {color: '#' + calendar.color}, text: 'event'}, {vtype: 'text', text: ' ' + calendar.name}]},
                {
                    tag        : 'ol',
                    'data-calid': String(id),
                    // as many lanes as the overlapping items need: nothing hides behind "+ more"
                    style      : {...width, minHeight: (Math.max(1, me.lanes) * me.rowHeight + 1) + 'rem'},
                    cn         : [{tag: 'li', cls: ['events'], 'data-week': ymd(me.day), 'data-days': String(cols), cn: lines}, ...cells]
                }
            )
        });

        me.vdom.cn = cn;
        me.update()
    }
}

export default Neo.setupClass(TimelineView);
