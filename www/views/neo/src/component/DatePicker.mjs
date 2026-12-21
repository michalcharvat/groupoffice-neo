import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import {addDays, addMonths, parseYmd, toYmd, userNow, weekOfYear} from '../DateUtil.mjs';
import {formatDate, userFormat} from '../Format.mjs';
import {lookup, t} from '../Translate.mjs';

/**
 * @summary A month of days to pick a date from (GOUI DatePicker), with an optional range: with
 * `enableRangeSelect` dragging over days picks a range. Weeks start on the user's first weekday; today is
 * outlined, the selected day or range filled. ‹ › page the months; the month name opens the 12 months and the
 * year a scrolling list of years (-100..+50) to jump without paging; ISO week numbers in front (`showWeekNbs`).
 *
 *     {module: DatePicker, enableRangeSelect: true, listeners: {
 *         select     : ({date}) => …,         // a click on a day
 *         selectRange: ({start, end}) => …    // a drag over days, both inclusive
 *     }}
 *     picker.setValue(start, end)             // shows that day or range and its month
 *     picker.markedDays = ['2026-12-24', {date: '2026-12-25', label: '25-12-2026: 2 appointments'}]
 *     picker.dayLabel   = date => …            // or a label per day; the label is the day's title and aria-label
 *
 * The keyboard: Tab reaches one day (the selected one, else today, else the 1st), the arrows move by a day and
 * a week (paging the month), Enter and Space pick it (select) and the focus stays on the day.
 *
 * Unlike neo's DateSelector (GO.form.DateField's picker) it shows a range and does not animate.
 *
 * Events: select {date}, selectRange {start, end} (local midnight Dates)
 * @class GO.component.DatePicker
 * @extends Neo.component.Base
 */
class DatePicker extends Component {
    static config = {
        className: 'GO.component.DatePicker',
        ntype    : 'go-datepicker',
        baseCls  : ['go-datepicker'],
        /**
         * Dragging over days picks a range (selectRange); without it the day under the mouse up is picked
         * @member {Boolean} enableRangeSelect=false
         */
        enableRangeSelect: false,
        /**
         * Shows the ISO week numbers in front of the weeks (GOUI DatePicker, on by default)
         * @member {Boolean} showWeekNbs=true
         */
        showWeekNbs: true,
        /**
         * Days marked as having something on them (classic busy days of a month widget): 'Y-m-d' strings, or
         * {date: 'Y-m-d', label} with the day's title and aria-label
         * @member {Array<String|Object>} markedDays_=[]
         * @reactive
         */
        markedDays_: [],
        /**
         * A label per day (title and aria-label), for days without a markedDays label: `date => String|null`
         * @member {Function|null} dayLabel=null
         */
        dayLabel: null,
        _vdom: {cn: []}
    }

    /** @member {Date} month first day of the shown month */
    month = null
    /** @member {Date|null} start */
    start = null
    /** @member {Date|null} end */
    end = null
    /** @member {Date|null} anchor day where a drag started */
    anchor = null
    /** @member {Date|null} hover day under the mouse while dragging */
    hover = null
    /** @member {Date|null} focused day the keyboard is on: the one day that Tab reaches */
    focused = null
    /** @member {String|null} dayFocus id of the day cell that has the browser focus */
    dayFocus = null
    /** @member {String|null} list the open month or year list instead of the days: 'months', 'years' */
    list = null

    /**
     * @summary Wires the navigation and the day clicks and drags, and renders the current month.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me    = this,
            today = userNow();

        me.month = new Date(today.getFullYear(), today.getMonth(), 1);

        me.addDomListeners([
            {click     : me.onNavClick,  delegate: '.go-datepicker-nav', scope: me},
            {click     : me.onListClick, delegate: '.go-datepicker-item', scope: me},
            {mousedown : me.onDayDown,   scope: me},
            {mouseenter: me.onDayEnter,  delegate: '.go-datepicker-day', scope: me},
            {mouseup   : me.onDayUp,     scope: me},
            {mouseleave: me.onLeave,     scope: me},
            {keydown   : me.onDayKey,    delegate: '.go-datepicker-day', scope: me},
            {focusin   : me.onDayFocus,  delegate: '.go-datepicker-day', scope: me},
            {focusout  : me.onDayBlur,   delegate: '.go-datepicker-day', scope: me}
        ]);

        me.render()
    }

    /**
     * @summary Redraws the days with the new marks (before construct ends, construct renders).
     * @param {String[]} value
     * @param {String[]} oldValue
     */
    afterSetMarkedDays(value, oldValue) {
        this.month && this.render()
    }

    /**
     * @summary Once in the DOM, Space on a day picks it without scrolling the page (the arrows and Enter are
     * cancelled by the table's data-neo-worker-keys, which cannot name Space).
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);

        // mounted in another window (popout): the keys move along
        if (value && this.spaceWindowId !== this.windowId) {
            this.unregisterSpace();
            this.spaceWindowId = this.windowId;
            this.dayIds().forEach(id => Neo.main.DomEvents.registerPreventDefaultKeys({id, keys: [' '], windowId: this.windowId}).catch(() => {}))
        }
    }

    destroy(...args) {
        this.unregisterSpace();
        super.destroy(...args)
    }

    /**
     * @summary Lets Space through again on the day cells of the window it was registered in.
     */
    unregisterSpace() {
        const windowId = this.spaceWindowId;

        windowId !== undefined && this.dayIds().forEach(id => Promise.resolve(Neo.main.DomEvents.unregisterPreventDefaultKeys({id, windowId})).catch(() => {}));
        this.spaceWindowId = undefined
    }

    /**
     * @summary The ids of the 42 day cells: by position, so a cell keeps its node (and the focus) across months.
     * @returns {String[]}
     */
    dayIds() {
        return Array.from({length: 42}, (_, i) => `${this.id}__day-${i}`)
    }

    /**
     * @summary The first day of the grid: the user's first weekday on or before the 1st of the shown month.
     * @returns {Date}
     */
    gridStart() {
        return addDays(this.month, -((this.month.getDay() - (Number(userFormat.firstWeekday) || 0) + 7) % 7))
    }

    /**
     * @summary Shows a day or a range, and its month.
     * @param {Date} start
     * @param {Date|null} [end] inclusive
     */
    setValue(start, end = null) {
        let me = this;

        me.start = parseYmd(start);
        me.end   = end ? parseYmd(end) : null;
        me.month = new Date(start.getFullYear(), start.getMonth(), 1);
        me.list  = null;
        // Tab reaches the new value, unless the keyboard is on a day (the listener of its pick sets a value)
        me.pendingFocus || me.dayFocus || (me.focused = null);
        me.render();

        // the cells are by position: another month puts the focused cell on another date, the focus follows the date
        if (me.dayFocus && !me.pendingFocus && me.focused) {
            const id = me.dayIds()[Math.round((me.focused - me.gridStart()) / 864e5)];

            id ? id !== me.dayFocus && me.focusDay(me.focused, false) : me.focused = null
        }
    }

    /**
     * @summary Remembers the day cell that has the browser focus.
     * @param {Object} data neo focusin event
     */
    onDayFocus({target}) {
        this.dayFocus = target?.id || null;
        // Tab or a click: the keyboard is on that date from now on
        this.focused  = parseYmd(target?.data?.date) || this.focused
    }

    /**
     * @summary The browser focus left a day cell.
     * @param {Object} data neo focusout event
     */
    onDayBlur({target}) {
        target?.id === this.dayFocus && (this.dayFocus = null)
    }

    /**
     * @summary ‹ › page the months, the month name and the year open (or close) their list.
     * @param {Object} data neo click event
     */
    onNavClick(data) {
        let me   = this,
            nav  = data.path.find(n => n.data?.step || n.data?.list)?.data || {},
            step = Number(nav.step || 0);

        if (step) {
            me.month = addMonths(me.month, step);
            me.list  = null
        } else {
            me.list = me.list === nav.list ? null : nav.list || null
        }

        me.render();

        me.list === 'years' && me.promiseUpdate().then(() => me.centerYear()).catch(() => {})
    }

    /**
     * @summary Scrolls the open year list (only the list, not the page around it) to centre the shown year, as GOUI.
     */
    async centerYear() {
        let me       = this,
            {windowId} = me,
            id       = `${me.id}__list`,
            [list, year] = await Neo.main.DomAccess.getBoundingClientRect({id: [id, `${me.id}__year-${me.month.getFullYear()}`], windowId});

        // the list opens scrolled to the top: the year's offset in it is its distance from the list's top
        year?.height && await Neo.main.DomAccess.scrollTo({id, value: year.top - list.top - (list.height - year.height) / 2, windowId})
    }

    /**
     * @summary A month or a year in the open list shows that month and closes the list.
     * @param {Object} data neo click event
     */
    onListClick(data) {
        let me   = this,
            pick = data.path.find(n => n.data?.month || n.data?.year)?.data;

        if (pick) {
            me.month = new Date(Number(pick.year || me.month.getFullYear()), pick.month ? pick.month - 1 : me.month.getMonth(), 1);
            me.list  = null;
            me.render()
        }
    }

    /**
     * @summary The day of a cell on the event's path.
     * @param {Object} data neo DOM event
     * @returns {Date|null}
     */
    static dayOf(data) {
        return parseYmd(data.path?.find(n => n.data?.date)?.data.date)
    }

    /**
     * @summary A mouse down on a day starts a pick (a drag with enableRangeSelect).
     * @param {Object} data neo mousedown event
     */
    onDayDown(data) {
        const day = DatePicker.dayOf(data);

        if (day && data.button === 0) {
            // the mouse takes over from a pending arrow
            this.focusGen     = (this.focusGen || 0) + 1;
            this.pendingFocus = null;
            this.anchor = day;
            this.hover  = day;
            this.render()
        }
    }

    /**
     * @summary Dragging over the days shows the range (enableRangeSelect) or the day under the mouse.
     * @param {Object} data neo mouseenter event
     */
    onDayEnter(data) {
        const day = DatePicker.dayOf(data);

        if (this.anchor && day && toYmd(day) !== toYmd(this.hover)) {
            this.hover = day;
            this.render()
        }
    }

    /**
     * @summary The mouse up picks: one day fires select, a range selectRange.
     * @param {Object} data neo mouseup event
     */
    onDayUp(data) {
        let me  = this,
            day = DatePicker.dayOf(data) || me.hover;

        if (!me.anchor) {
            return
        }

        const [start, end] = me.range();

        // the mouse down focused the cell it started on
        me.focused = me.anchor;
        me.anchor = me.hover = null;
        me.render();

        if (!me.enableRangeSelect || toYmd(start) === toYmd(end)) {
            me.fire('select', {date: me.enableRangeSelect ? start : day})
        } else {
            me.fire('selectRange', {start, end})
        }
    }

    /**
     * @summary The arrows move the focus a day or a week (paging the month), Enter and Space pick the day.
     * @param {Object} data neo keydown event
     */
    onDayKey(data) {
        // a key before the focus of the previous one arrived steps on from where that one went
        const day  = this.pendingFocus || DatePicker.dayOf(data),
              step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7}[data.key];

        if (!day || this.anchor || data.altKey || data.ctrlKey || data.metaKey || data.shiftKey) {
            return Promise.resolve()
        }

        if (step) {
            return this.focusDay(addDays(day, step), true)
        }

        if (data.key === 'Enter' || data.key === ' ') {
            this.fire('select', {date: day});
            // the listener may show another month (setValue of a week): the focus stays on this date
            return this.focusDay(day, false)
        }

        return Promise.resolve()
    }

    /**
     * @summary Moves the keyboard focus to a day.
     * @param {Date} day
     * @param {Boolean} page true: show the day's month, false: only when the day is not in the shown grid
     */
    async focusDay(day, page) {
        let me    = this,
            start = me.gridStart(),
            index = Math.round((day - start) / 864e5),
            gen   = me.focusGen = (me.focusGen || 0) + 1,
            id;

        me.focused      = day;
        me.pendingFocus = day;

        if (page ? day.getMonth() !== me.month.getMonth() || day.getFullYear() !== me.month.getFullYear() : index < 0 || index > 41) {
            me.month = new Date(day.getFullYear(), day.getMonth(), 1)
        }

        me.list = null;
        me.render();

        try {
            await me.promiseUpdate();
            // dates are local midnights: rounding absorbs a DST hour; a value set meanwhile may show another grid
            id = me.dayIds()[Math.round((day - me.gridStart()) / 864e5)];
            // a later key or an open list took over meanwhile, or the focus left the days (Tab, a click elsewhere)
            gen === me.focusGen && !me.list && me.dayFocus && id && await Neo.main.DomAccess.focus({id, windowId: me.windowId})
        } catch (e) {
            // the picker went away
        } finally {
            gen === me.focusGen && (me.pendingFocus = null)
        }
    }

    /**
     * @summary Leaving the picker while dragging drops the pick.
     * @param {Object} data neo mouseleave event
     */
    onLeave(data) {
        // neo listens with capture: leaving a cell fires too, only leaving the picker counts
        if (this.anchor && data.target?.id === this.id) {
            this.anchor = this.hover = null;
            this.render()
        }
    }

    /**
     * @summary The days shown as selected: the drag (one day without enableRangeSelect) or the value.
     * @returns {Date[]} [from, to], [null, null] for none
     */
    range() {
        const {anchor, hover} = this;

        if (anchor) {
            return !this.enableRangeSelect ? [hover, hover] : anchor <= hover ? [anchor, hover] : [hover, anchor]
        }

        return [this.start, this.end || this.start]
    }

    /**
     * @summary Renders the month grid and its navigation buttons into the vdom.
     */
    render() {
        let me         = this,
            today      = toYmd(userNow()),
            month      = me.month.getMonth(),
            firstDay   = Number(userFormat.firstWeekday) || 0,
            [from, to] = me.range().map(d => d && toYmd(d)),
            day        = me.gridStart(),
            ids        = me.dayIds(),
            last       = toYmd(addDays(day, 41)),
            inGrid     = d => d && toYmd(d) >= toYmd(day) && toYmd(d) <= last,
            focus      = toYmd([me.focused, me.start, userNow()].find(inGrid) || me.month),
            dayNames   = lookup('short_days') || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            monthName  = lookup('full_months')?.[month + 1] || formatDate(me.month, 'F'),
            rows       = [],
            arrow      = {tag: 'i', cls: ['go-icon'], text: 'arrow_drop_down'},
            weekNbs    = me.showWeekNbs,
            marked     = new Map((me.markedDays || []).map(d => typeof d === 'string' ? [d, null] : [d.date, d.label || null]));

        for (let week = 0; week < 6; week++) {
            // the 4th day lies in the ISO week of a Monday and of a Sunday first weekday
            const cells = weekNbs ? [{tag: 'td', cls: ['go-datepicker-weeknb'], text: String(weekOfYear(addDays(day, 3)))}] : [];

            for (let i = 0; i < 7; i++) {
                const ymd   = toYmd(day),
                      label = marked.get(ymd) || me.dayLabel?.(day) || null;

                cells.push({
                    tag         : 'td',
                    id          : ids[week * 7 + i],
                    'data-date' : ymd,
                    tabIndex    : ymd === focus ? 0 : -1,
                    title       : label,
                    'aria-label': label || formatDate(day, userFormat.dateFormat),
                    cls        : ['go-datepicker-day',
                        day.getMonth() !== month ? 'other' : null,
                        ymd === today ? 'today' : null,
                        marked.has(ymd) ? 'marked' : null,
                        from && ymd >= from && ymd <= to ? 'selected' : null,
                        // GOUI datepicker: the selected range is rounded at its ends
                        from && ymd === from ? 'head' : null,
                        from && ymd === to ? 'tail' : null
                    ].filter(Boolean),
                    text: String(day.getDate())
                });

                day = addDays(day, 1)
            }

            rows.push({tag: 'tr', cn: cells})
        }

        me.toggleCls('go-datepicker-weeknbs', weekNbs);

        me.vdom.cn = [{
            cls: ['go-datepicker-header'],
            cn : [
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-icon'], 'data-step': '-1', title: t('Previous'), text: 'chevron_left'},
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-datepicker-title'], 'data-list': 'months', cn: [{tag: 'span', text: monthName}, arrow]},
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-datepicker-title'], 'data-list': 'years', cn: [{tag: 'span', text: String(me.month.getFullYear())}, {...arrow}]},
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-icon'], 'data-step': '1', title: t('Next'), text: 'chevron_right'}
            ]
        }, me.list ? me.renderList() : {
            tag                   : 'table',
            // the day keys must not scroll the page (Space: afterSetMounted())
            'data-neo-worker-keys': 'ArrowLeft ArrowRight ArrowUp ArrowDown Enter',
            cn : [{tag: 'tr', cn: [
                ...weekNbs ? [{tag: 'th'}] : [],
                ...Array.from({length: 7}, (_, i) => ({tag: 'th', text: String(dayNames[(i + firstDay) % 7]).substring(0, 2)}))
            ]}, ...rows]
        }];

        me.update()
    }

    /**
     * @summary The open month list (the 12 months) or year list (150 years from 100 before this year, as GOUI) as
     * vdom; the shown month or year is selected, the current one outlined. The items are buttons: Tab and Enter pick.
     * @returns {Object}
     */
    renderList() {
        let me     = this,
            now    = userNow(),
            months = lookup('full_months'),
            items;

        if (me.list === 'months') {
            items = Array.from({length: 12}, (_, i) => ({
                'data-month': String(i + 1),
                cls : [i === me.month.getMonth() ? 'selected' : null, i === now.getMonth() ? 'now' : null].filter(Boolean),
                text: months?.[i + 1] || formatDate(new Date(2000, i, 1), 'F')
            }))
        } else {
            items = Array.from({length: 150}, (_, i) => {
                const year = now.getFullYear() - 100 + i;

                return {
                    id         : `${me.id}__year-${year}`,
                    'data-year': String(year),
                    cls : [year === me.month.getFullYear() ? 'selected' : null, year === now.getFullYear() ? 'now' : null].filter(Boolean),
                    text: String(year)
                }
            })
        }

        return {
            id : `${me.id}__list`,
            cls: ['go-datepicker-list', `go-datepicker-${me.list}`],
            cn : items.map(item => ({tag: 'button', type: 'button', ...item, cls: ['go-datepicker-item', ...item.cls]}))
        }
    }
}

export default Neo.setupClass(DatePicker);
