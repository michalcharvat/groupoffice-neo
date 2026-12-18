import client from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {userNow} from '../../../../../../../views/neo/src/DateUtil.mjs';
import {addDays, addMonths, dayNumber, startOfDay, ymd} from '../util/date.mjs';
import {groupByDay, scheduleRows} from '../util/schedule.mjs';
import CalendarAdapter from '../CalendarAdapter.mjs';
import CalendarView from './CalendarView.mjs';
import DayList from './DayList.mjs';

/**
 * Rows from the edge of the mounted rows at which the next month loads
 * @type {Number}
 */
const EDGE = 5;

/**
 * Rows goto() wants after its day, so the day can scroll to the top (more than a tall window shows)
 * @type {Number}
 */
const SCREEN_ROWS = 20;

/**
 * ms after scrollToPx() in which a scroll the DOM reports elsewhere counts as one from before it
 * @type {Number}
 */
const PIN_MS = 500;

/**
 * Months goto() loads at most to find them
 * @type {Number}
 */
const MAX_EMPTY_MONTHS = 12;

/**
 * @summary The schedule view: an endless list of the days with items, grouped by day under month headers
 * (GO.community.calendar.DayList), opening at the asked day (today). It loads a month at a time, before and after the shown
 * ones while the user scrolls (docs/neo-calendar-phone.md "Recurrence"): the adapter's providers per page, each
 * page's occurrences only on its own days, so nothing shows twice. A change of the events (push), a refresh of
 * the main view and a pull reload the loaded months.
 *
 * Events: selectItem {item} (the main view shows it next to the list, on a phone in a dialog)
 * @class GO.community.calendar.ListView
 * @extends GO.community.calendar.DayList
 */
class ListView extends DayList {
    static config = {
        className: 'GO.community.calendar.ListView',
        baseCls  : ['go-phone-list', 'neo-list', 'neo-buffered-list', 'go-cal-day-list', 'go-cal-schedule'],
        /**
         * @member {CalendarAdapter|null} adapter=null its providers and filter
         */
        adapter: null
    }

    /**
     * Rows per loaded month 'YYYY-MM'
     * @member {Map<String, Object[]>} pages
     */
    pages = new Map()
    /**
     * First and last loaded month (first days)
     * @member {Date|null} first
     */
    first = null
    /** @member {Date|null} last */
    last = null
    /**
     * A load failed: no more months load until goto() or a reload
     * @member {Boolean} failed
     */
    failed = false
    /**
     * Pages loading at the top ('prev') or the end ('next'), new per goto()
     * @member {Object} extending
     */
    extending = {}
    /**
     * goto() has not scrolled to its day yet: no months load at the edges
     * @member {Boolean} positioning
     */
    positioning = false
    /**
     * {top, until} the place scrollToPx() set, until the DOM reports it (or the time is up)
     * @member {Object|null} pinned
     */
    pinned = null
    #generation = 0
    /** @member {Number} #version counts reload() calls: a month loaded meanwhile is loaded again */
    #version = 0
    /** @member {Promise} #running the last reload in line */
    #running = Promise.resolve()
    /** @member {Promise|null} #queued a reload that has not started yet: later calls share it */
    #queued = null

    onConstructed() {
        super.onConstructed();

        const me = this;

        // events, tasks, contacts changed elsewhere (push) or by us (own set: its push can come seconds later): the
        // loaded months again
        const onChanged = changed => {
            const types = Object.values(me.adapter?.providers || {}).filter(p => p.enabled && p.watch).map(p => p.watch);

            me.mounted && me.first && types.some(type => changed.includes(type)) && me.reload()
        };

        me.removeStateListener  = client.on('stateChange', ({changed}) => onChanged(changed));
        me.removeChangeListener = client.on('change', event => CalendarAdapter.changedAnything(event) && onChanged([event.entity]))
    }

    destroy(...args) {
        // answers still on their way and queued reloads must not touch the destroyed list
        this.#generation++;
        this.removeStateListener?.();
        this.removeChangeListener?.();
        super.destroy(...args)
    }

    /**
     * @summary Shows the month of a day and the ones around it, scrolled to the day (a 1st: to the month).
     * @param {Date} date
     * @returns {Promise}
     */
    async goto(date) {
        const me         = this,
              month      = new Date(date.getFullYear(), date.getMonth(), 1),
              generation = ++me.#generation,
              version    = me.#version;

        me.day         = startOfDay(date);
        me.positioning = true;
        me.failed      = false;
        me.extending = {};
        me.first     = addMonths(month, -1);
        me.last      = addMonths(month, 1);
        me.pages.clear();
        me.setRows([]);

        try {
            await me.loadPages(me.first, me.last, generation);

            // the day can only scroll to the top with a screen of rows after it (a quiet month after it): load on
            for (let i = 0; i < MAX_EMPTY_MONTHS && generation === me.#generation && me.rowsFrom(me.day) < SCREEN_ROWS; i++) {
                await me.loadPages(addMonths(me.last, 1), addMonths(me.last, 1), generation);
                generation === me.#generation && (me.last = addMonths(me.last, 1))
            }
        } catch (e) {
            generation === me.#generation && (me.positioning = false, me.fail(e));
            return
        }

        if (generation === me.#generation) {
            await me.scrollToDay(me.day);
            // the edges load once the list stands at the day: a month coming in above meanwhile would anchor the
            // rows that showed before the jump
            generation === me.#generation && (me.positioning = false, me.onCreateItems());
            // a change while the months loaded: their answers may be older
            generation === me.#generation && version !== me.#version && me.reload()
        }
    }

    /**
     * @summary The main view's items changed (filters, preferences, a reload of the adapter): the loaded months
     * again.
     */
    refresh() {
        this.isDestroyed || !this.first || this.reload()
    }

    /**
     * @summary Loads the loaded months again. Calls during a reload share one more after it (a burst of pushes
     * loads twice at most).
     * @returns {Promise}
     */
    reload() {
        const me = this;

        if (!me.first || me.isDestroyed) {
            return Promise.resolve()
        }

        me.#version++;

        me.#queued ??= me.#running = me.#running.then(async () => {
            me.#queued = null;

            const generation = me.#generation;

            if (me.isDestroyed || !me.first) {
                return
            }

            me.failed = false;

            try {
                await me.loadPages(me.first, me.last, generation)
            } catch (e) {
                generation === me.#generation && me.fail(e)
            }
        });

        return me.#queued
    }

    /**
     * @summary Loads the months from first to last and shows them, unless goto() started over meanwhile.
     * @param {Date} first
     * @param {Date} last
     * @param {Number} generation
     * @returns {Promise}
     */
    async loadPages(first, last, generation) {
        const me     = this,
              months = [];

        for (let month = first; month <= last; month = addMonths(month, 1)) {
            months.push(month)
        }

        const pages = await Promise.all(months.map(month => me.loadPage(month)));

        if (generation === me.#generation) {
            months.forEach((month, i) => me.pages.set(ymd(month).substring(0, 7), pages[i]));
            me.showPages()
        }
    }

    /**
     * @summary The rows of one month from the enabled providers: the query a day wider on both ends (a timed
     * event's zone can move it across the edge), the occurrences of that month only.
     * @param {Date} month first day
     * @returns {Promise<Object[]>} scheduleRows()
     */
    async loadPage(month) {
        const start     = month,
              end       = addMonths(month, 1),
              providers = Object.entries(this.adapter?.providers || {}).filter(([, p]) => p.enabled);

        // the push must send their changes (a provider enabled later too)
        client.watch(providers.map(([, p]) => p.watch).filter(Boolean));

        const lists     = await Promise.all(providers.map(([, p]) => p.load(addDays(start, -1), addDays(end, 1)))),
              items     = [];

        providers.forEach(([type, p], i) => {
            // the provider's own items() (expansion, order, declined) over this page's list, not the adapter's
            for (const item of p.items.call({...p, list: lists[i] || []}, start, end)) {
                item.provider = type;
                items.push(item)
            }
        });

        return scheduleRows(groupByDay(CalendarView.mergeDuplicates(items), start, end), {start, end, today: userNow()})
    }

    /**
     * @summary Shows the loaded months; the first shown row stays at its place when months come in above it.
     */
    showPages() {
        const me     = this,
              height = me.itemHeight,
              anchor = me.store.getAt(Math.floor(me.scrollTop / height))?.id,
              offset = me.scrollTop % height;

        me.setRows([...me.pages.keys()].sort().flatMap(key => me.pages.get(key)));

        const index = anchor ? me.store.indexOfKey(anchor) : -1;

        // Buffered keeps the place itself, but not from the very top
        index > 0 && index * height + offset !== me.scrollTop && me.scrollToPx(index * height + offset)
    }

    /**
     * @summary Scrolls to a position once the rows' height is in the DOM (before it the browser clamps it).
     * @param {Number} top px
     * @param {Boolean} [pin=false] a jump: late scrolls the DOM reports from before it are undone (onScrollCapture())
     * @returns {Promise}
     */
    async scrollToPx(top, pin = false) {
        const me = this;

        me.scrollTop      = Math.min(Math.max(0, top), me.getMaxScrollTop());
        me.vdom.scrollTop = me.scrollTop;
        // the pin time starts once the place is sent: a render slower than it let a late scroll undo the jump
        const pinned = me.pinned = pin ? {top: me.scrollTop, until: Infinity} : null;
        await me.createItems();
        me.syncDomScrollTop();

        if (pinned && me.pinned === pinned) {
            pinned.until = Date.now() + PIN_MS;
            // under load the DOM at times missed the jump (stayed at 0, no scroll event, the list blank above the rows
            // and no earlier month loading): no scroll reported in the pin time and the DOM still at 0, the place is
            // sent once more (a user's scroll on its way is not at 0, it stays)
            setTimeout(async () => {
                if (me.pinned !== pinned || me.isDestroyed || !me.mounted) {
                    return
                }

                const {scrollTop} = await Neo.main.DomAccess.getAttributes({attributes: ['scrollTop'], id: me.id, windowId: me.windowId});

                me.pinned === pinned && !me.isDestroyed && pinned.top > 0 && !scrollTop && me.syncDomScrollTop()
            }, PIN_MS)
        }
    }

    /**
     * @summary Right after scrollToPx() a scroll the DOM reports from before it (the browser clamped the old rows'
     * place when they were replaced) arrives late: it would move the list back, so the place is sent again.
     * @param {Object} data
     * @protected
     */
    onScrollCapture(data) {
        const me       = this,
              pinned   = me.pinned,
              targetId = data?.target?.id;

        if (pinned && (targetId === me.id || targetId === me.getVdomRoot().id)) {
            if (Math.abs((Number(data.scrollTop) || 0) - pinned.top) > 1 && Date.now() < pinned.until) {
                me.syncDomScrollTop();
                return
            }

            me.pinned = null
        }

        super.onScrollCapture(data)
    }

    /**
     * @summary A list shown after goto() scrolled it takes the place in the DOM too.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     * @protected
     */
    afterSetMounted(value, oldValue) {
        super.afterSetMounted(value, oldValue);
        value && this.scrollTop > 0 && this.syncDomScrollTop()
    }

    /**
     * @summary Scrolls the day's first row (on a 1st its month header) or the next day with items to the top.
     * @param {Date} day
     */
    async scrollToDay(day) {
        const index = this.dayIndex(day);

        index < 0 || await this.scrollToPx(index * this.itemHeight, true)
    }

    /**
     * @summary Index of the day's first row (on a 1st its month header), or of the next day with items, else of
     * the day's month header.
     * @param {Date} day
     * @returns {Number} -1 when its month is not loaded
     */
    dayIndex(day) {
        const n      = dayNumber(day),
              header = day.getDate() === 1,
              month  = ymd(day).substring(0, 7),
              index  = this.store.items.findIndex(record => {
                  const row = this.rowOf(record);
                  return row && dayNumber(row.day) >= n && (header || row.kind !== 'month')
              });

        // no items from the day on: its month's header
        return index > -1 ? index : this.store.items.findIndex(record => record.id === 'm' + month)
    }

    /**
     * @summary Rows from the day's first row to the end.
     * @param {Date} day
     * @returns {Number}
     */
    rowsFrom(day) {
        const index = this.dayIndex(day);

        return index < 0 ? 0 : this.store.getCount() - index
    }

    /**
     * @summary Loads the month before or after the loaded ones when the mounted rows reach an edge.
     * @protected
     */
    onCreateItems() {
        super.onCreateItems();

        const me    = this,
              count = me.store?.getCount() || 0;

        if (!me.first || me.failed || me.positioning || !count) {
            return
        }

        me.mountedRange[0] <= EDGE && me.extend(-1);
        me.mountedRange[1] >= count - EDGE && me.extend(1)
    }

    /**
     * @summary Loads one more month before (-1) or after (1) the loaded ones.
     * @param {Number} direction
     * @returns {Promise}
     */
    async extend(direction) {
        const me         = this,
              key        = direction < 0 ? 'prev' : 'next',
              flags      = me.extending,
              generation = me.#generation,
              version    = me.#version,
              month      = direction < 0 ? addMonths(me.first, -1) : addMonths(me.last, 1);

        if (flags[key]) {
            return
        }

        flags[key] = true;

        try {
            const rows = await me.loadPage(month);

            if (generation !== me.#generation) {
                return
            }

            me.pages.set(ymd(month).substring(0, 7), rows);
            direction < 0 ? me.first = month : me.last = month;
            me.showPages();
            // a change while it loaded (a reload then did not cover this month yet)
            version !== me.#version && me.reload()
        } catch (e) {
            generation === me.#generation && me.fail(e)
        } finally {
            flags[key] = false
        }
    }

    /**
     * @param {Error} e
     * @protected
     */
    fail(e) {
        this.failed = true;
        this.adapter?.onError(e)
    }
}

export default Neo.setupClass(ListView);
