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
 *     picker.markedDays = ['2026-12-24']      // days with something on them (busy days), Y-m-d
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
         * Days marked as having something on them (classic busy days of a month widget), as 'Y-m-d' strings
         * @member {String[]} markedDays_=[]
         * @reactive
         */
        markedDays_: [],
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
            {mouseleave: me.onLeave,     scope: me}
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
        me.render()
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

        me.anchor = me.hover = null;

        if (!me.enableRangeSelect || toYmd(start) === toYmd(end)) {
            me.fire('select', {date: me.enableRangeSelect ? start : day})
        } else {
            me.fire('selectRange', {start, end})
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
            day        = addDays(me.month, -((me.month.getDay() - firstDay + 7) % 7)),
            dayNames   = lookup('short_days') || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            monthName  = lookup('full_months')?.[month + 1] || formatDate(me.month, 'F'),
            rows       = [],
            arrow      = {tag: 'i', cls: ['go-icon'], text: 'arrow_drop_down'},
            weekNbs    = me.showWeekNbs,
            marked     = new Set(me.markedDays || []);

        for (let week = 0; week < 6; week++) {
            // the 4th day lies in the ISO week of a Monday and of a Sunday first weekday
            const cells = weekNbs ? [{tag: 'td', cls: ['go-datepicker-weeknb'], text: String(weekOfYear(addDays(day, 3)))}] : [];

            for (let i = 0; i < 7; i++) {
                const ymd = toYmd(day);

                cells.push({
                    tag        : 'td',
                    'data-date': ymd,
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
            tag: 'table',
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
