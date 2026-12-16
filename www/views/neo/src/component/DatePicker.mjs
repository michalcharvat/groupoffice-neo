import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import {addDays, addMonths, parseYmd, toYmd, userNow} from '../DateUtil.mjs';
import {formatDate, userFormat} from '../Format.mjs';
import {lookup, t} from '../Translate.mjs';

/**
 * @summary A month of days to pick a date from (GOUI DatePicker), with an optional range: with
 * `enableRangeSelect` dragging over days picks a range. Weeks start on the user's first weekday; today is
 * outlined, the selected day or range filled. ‹ › page the months, the month title picks today.
 *
 *     {module: DatePicker, enableRangeSelect: true, listeners: {
 *         select     : ({date}) => …,         // a click on a day, or the title (today)
 *         selectRange: ({start, end}) => …    // a drag over days, both inclusive
 *     }}
 *     picker.setValue(start, end)             // shows that day or range and its month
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
            {mousedown : me.onDayDown,   scope: me},
            {mouseenter: me.onDayEnter,  delegate: '.go-datepicker-day', scope: me},
            {mouseup   : me.onDayUp,     scope: me},
            {mouseleave: me.onLeave,     scope: me}
        ]);

        me.render()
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
        me.render()
    }

    /**
     * @summary ‹ › page the months, the title picks today.
     * @param {Object} data neo click event
     */
    onNavClick(data) {
        const step = Number(data.path.find(n => n.data?.step)?.data.step || 0);

        if (step) {
            this.month = addMonths(this.month, step);
            this.render()
        } else {
            this.fire('select', {date: parseYmd(userNow())})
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
            rows       = [];

        for (let week = 0; week < 6; week++) {
            const cells = [];

            for (let i = 0; i < 7; i++) {
                const ymd = toYmd(day);

                cells.push({
                    tag        : 'td',
                    'data-date': ymd,
                    cls        : ['go-datepicker-day',
                        day.getMonth() !== month ? 'other' : null,
                        ymd === today ? 'today' : null,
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

        me.vdom.cn = [{
            cls: ['go-datepicker-header'],
            cn : [
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-icon'], 'data-step': '-1', title: t('Previous'), text: 'chevron_left'},
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-datepicker-title'], title: t('Today'), text: `${monthName} ${me.month.getFullYear()}`},
                {tag: 'button', type: 'button', cls: ['go-datepicker-nav', 'go-icon'], 'data-step': '1', title: t('Next'), text: 'chevron_right'}
            ]
        }, {
            tag: 'table',
            cn : [{tag: 'tr', cn: Array.from({length: 7}, (_, i) => ({tag: 'th', text: String(dayNames[(i + firstDay) % 7]).substring(0, 2)}))}, ...rows]
        }];

        me.update()
    }
}

export default Neo.setupClass(DatePicker);
