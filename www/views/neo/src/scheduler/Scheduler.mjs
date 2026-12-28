import NeoScheduler  from '../../node_modules/neo.mjs/src/scheduler/Container.mjs';
import TreeStore     from '../../node_modules/neo.mjs/src/data/TreeStore.mjs';
import {effectiveTimeZone, fromUserTime, resolveTimeZone, toUserTime} from '../DateUtil.mjs';
import {setDataAndFireLoad} from '../data/setData.mjs';
import {hexColor} from '../Format.mjs';
import {language, t} from '../Translate.mjs';
import {isDescriptor} from '../../node_modules/neo.mjs/src/core/ConfigSymbols.mjs';
import ResourceModel from './ResourceModel.mjs';
import TimeAxis from './TimeAxis.mjs';
import TimelineColumn from './TimelineColumn.mjs';
import Column from '../grid/Column.mjs';
import TreeColumn from '../grid/TreeColumn.mjs';

/**
 * @summary Reads one mapped value of a source record: a field name or a function of the record.
 * @param {Object} record
 * @param {String|Function} field
 * @returns {*}
 */
const read = (record, field) => typeof field === 'function' ? field(record) : record[field];

/**
 * @summary The user's GO language as a BCP 47 locale for the header labels ("en_uk" => "en-UK").
 * @returns {String|undefined} undefined: the browser's
 */
const userLocale = () => {
    try {
        return Intl.getCanonicalLocales(language().replace('_', '-'))[0]
    } catch (e) {
        return undefined
    }
};

const dayMinutes = 1440,
      dayMs      = dayMinutes * 60000,
      hourMs     = 3600000;

/**
 * @summary A source date (Date, ms or ISO text with an offset) as a Date.
 * @param {Date|Number|String|null} value
 * @returns {Date|null} null: empty or not a date
 */
const instant = value => {
    const date = value == null || value === '' ? null : new Date(value);

    return date && !isNaN(+date) ? date : null
};

/**
 * @summary Resource-by-time scheduler over GO data: tree resources, events from a JMAP store or an array, a
 * read-only mode that also stops keyboard moves.
 * @description Generic: the caller passes the resources and how its records map to events
 * (docs/neo-core-components.md, "GO.scheduler.Scheduler"). The resources are projected into a neo TreeStore, the
 * events into a `Neo.timeline.store.Events`, because neo's lookup reads the literal fields `resourceId`, `startDate`
 * and `endDate`. Dates show in the user's time zone, or in `timeZone` when set. The axis and the event store work on
 * instants with the axis calendar in that zone (GO.scheduler.TimeAxis); the public API takes and gives wall-time Dates.
 * @class GO.scheduler.Scheduler
 * @extends Neo.scheduler.Container
 */
class Scheduler extends NeoScheduler {
    /**
     * neo's column types; the plain `column` and `tree` escape the value (GO.grid.Column, GO.grid.TreeColumn,
     * htmlValue for trusted HTML)
     * @member {Object} columnTypes
     * @static
     */
    static columnTypes = {...NeoScheduler.columnTypes, column: Column, tree: TreeColumn}

    /**
     * neo's hour, day and week plus month, quarter and year; day ticks are one day wide (snapMinutes)
     * @member {Object} zoomPresets
     * @static
     */
    static zoomPresets = {
        ...NeoScheduler.zoomPresets,
        month  : {majorTickStep: 1, majorTickUnit: 'month', pxPerMinute: 0.03,   snapMinutes: dayMinutes, tickStep: 1, tickUnit: 'day'},
        quarter: {majorTickStep: 1, majorTickUnit: 'month', pxPerMinute: 0.01,   snapMinutes: dayMinutes, tickStep: 1, tickUnit: 'week'},
        year   : {majorTickStep: 3, majorTickUnit: 'month', pxPerMinute: 0.0025, snapMinutes: dayMinutes, tickStep: 1, tickUnit: 'month'}
    }

    static config = {
        className: 'GO.scheduler.Scheduler',
        baseCls  : ['neo-scheduler', 'neo-grid-container', 'go-scheduler'],
        eventStore: {},
        timelineText: t('Timeline'),
        resourceColumns: [{dataField: 'name', text: t('Name'), type: 'tree', width: 200, locked: 'start'}],
        /**
         * Resource tree: [{id, parentId, name, bookable, cls, collapsed}] in display order; `cls` goes on the
         * resource's row, a row with `bookable: false` is a group row (bold, `go-scheduler-group`)
         * @member {Object[]} resources_=[]
         * @reactive
         */
        resources_: [],
        // a resourceModel with more fields: store: {module: TreeStore, model: MyModel}
        store: {module: TreeStore, model: ResourceModel},
        /**
         * Source of the events: a GO.data.JmapStore (not loaded by the scheduler) or an array of objects
         * @member {Neo.data.Store|Object[]|null} events_=null
         * @reactive
         */
        // not cloned: getSourceRecord() returns the caller's own records
        events_: {[isDescriptor]: true, clone: 'none', cloneOnGet: 'none', isEqual: (a, b) => a === b, value: null},
        /**
         * Event field => source field name or function(record): startDate, endDate, resourceId, title, cls, point
         * (truthy: a point in time, drawn as a dot with the title on hover, e.g. `point: record => !record.endDate`),
         * color (a hex colour with or without '#', e.g. a project's: the bar's border, its fill tinted from it),
         * tooltip (text of the bar's title attribute; empty: none)
         * @member {Object} eventFields={}
         */
        eventFields: {},
        /**
         * record => Boolean, by source record: false refuses drag, resize and keyboard moves of that bar; null: every
         * bar is editable. Call rebuildEvents() when its answer changes without a change of the events.
         * @member {Function|null} eventEditable=null
         */
        eventEditable: null,
        /**
         * True: an event stays on its resource; a move to another row is refused as a whole, its dates too
         * @member {Boolean} lockResource=false
         */
        lockResource: false,
        /**
         * True: no drag, resize, event editor or keyboard moves
         * @member {Boolean} readOnly_=false
         * @reactive
         */
        readOnly_: false,
        /**
         * (record, descriptor) => {html, cls} or a label string, merged into neo's bar node
         * @member {Function|null} eventRenderer=null
         */
        eventRenderer: null,
        /**
         * Bands behind the bars: [{resourceId, startDate, endDate, cls, tone, color, inherit}]; inherit paints the
         * descendants too; tone (success, warning, danger, info) or color (a hex colour of the data) colours the band
         * @member {Object[]} backgrounds_=[]
         * @reactive
         */
        backgrounds_: [],
        /**
         * True: the time axis grows by whole months when the view comes near its start or end (rangeChange)
         * @member {Boolean} growRange=false
         */
        growRange: false,
        /**
         * Zoom preset applied at construction and on change: hour, day, week, month, quarter, year
         * @member {String|null} zoom_=null
         * @reactive
         */
        zoom_: null,
        /**
         * IANA zone of the bars, bands, axis and slotClick dates, e.g. one vessel's day in its own zone; null: the
         * user's. The axis range is a wall time in this zone; convert a date back with fromUserTime(date, timeZone).
         * @member {String|null} timeZone_=null
         * @reactive
         */
        timeZone_: null
    }

    /**
     * Source record per event id
     * @member {Map} sourceRecords
     */
    sourceRecords = new Map()

    /** True from onConstructed(): a store load before the grid is built fails */
    #built = false

    /** Background bands per resource id, inherited ones included */
    #rowBackgrounds = new Map()

    /** True while a grown range scrolls back to its date */
    #growing = false

    /** True while neo's zoomTo() runs: its scrollToDate() passes an instant */
    #zooming = false

    /** True while moveEvent() writes whole days: the day of a DST change can have 23 hours */
    #movingDays = false

    /**
     * @summary Normalises source records into neo event data: {id, resourceId, startDate, endDate, title, cls}.
     * @param {Object[]} records source records (neo records or plain objects)
     * @param {Object} fields mapping, see eventFields
     * @returns {Object[]} events with an id, a resource and a valid range; dates as instants
     */
    static normalizeEvents(records, fields={}) {
        const map = {startDate: 'startDate', endDate: 'endDate', resourceId: 'resourceId', title: 'title', cls: 'cls', point: null, ...fields},
              events = [];

        records.forEach(record => {
            const resourceId = read(record, map.resourceId),
                  start      = read(record, map.startDate),
                  end        = read(record, map.endDate),
                  point      = !!(map.point && read(record, map.point)),
                  startDate  = instant(start),
                  // a point is drawn as a one-minute bar (a dot, go-scheduler-point); it needs no end
                  endDate    = point && startDate ? new Date(+startDate + 60000) : instant(end);

            if (record.id == null || resourceId == null || !startDate || !endDate || +endDate < +startDate) {
                return
            }

            events.push({
                id        : String(record.id),
                resourceId: String(resourceId),
                startDate,
                endDate,
                title     : String(read(record, map.title) ?? ''),
                cls       : point ? [...[].concat(read(record, map.cls) || []), 'go-scheduler-point'] : read(record, map.cls) || null
            })
        });

        return events
    }

    /**
     * @summary Turns the flat resource list into TreeStore data: string ids, isLeaf from the children.
     * @param {Object[]} resources [{id, parentId, ...}]
     * @returns {Object[]}
     */
    static toTreeData(resources) {
        const parents = new Set(resources.filter(r => r.parentId != null).map(r => String(r.parentId)));

        return resources.map(resource => ({
            collapsed: false,
            ...resource,
            id      : String(resource.id),
            parentId: resource.parentId == null ? null : String(resource.parentId),
            isLeaf  : !parents.has(String(resource.id))
        }))
    }

    /**
     * @summary Merges an eventRenderer result into neo's bar node: html replaces the label, cls is added.
     * @param {Object} node neo's bar vdom
     * @param {Object|String|null} result {html, cls} or a label text
     * @returns {Object} the node
     */
    static mergeBar(node, result) {
        if (result == null || result === false) {
            return node
        }

        const label = node.cn.find(child => child.id === `${node.id}__label`);

        if (typeof result === 'string') {
            label && (label.text = result);
            return node
        }

        if (label && result.html != null) {
            delete label.text;
            label.html = result.html
        }

        result.cls && node.cls.push(...[].concat(result.cls));

        return node
    }

    /**
     * @summary The bar style of an event colour: neo's bar variables, the fill tinted towards the background as the
     * built-in tones (light and dark).
     * @param {*} color hex with or without '#'; anything else gives none, so data never reaches the style
     * @returns {Object|null}
     */
    static colorStyle(color) {
        const hex = hexColor(color);

        return hex ? {
            '--neo-timeline-bar-border-color'      : '#' + hex,
            '--neo-timeline-bar-border-color-hover': '#' + hex,
            '--neo-timeline-bar-background'        : `color-mix(in srgb, #${hex} 22%, var(--bg-lowest))`
        } : null
    }

    /**
     * @summary Groups the background bands by the row they paint: inherit adds each descendant of the resource.
     * @param {Object[]} backgrounds [{resourceId, startDate, endDate, cls, tone, color, inherit}], dates as instants
     * @param {Object[]} resources [{id, parentId}]
     * @returns {Map<String, Object[]>} resource id => [{startDate, endDate, cls: String[], color}], dates as instants,
     *     color the hex digits or null
     */
    static mapBackgrounds(backgrounds, resources) {
        const children = new Map(),
              rows     = new Map(),
              add      = (id, band) => rows.has(id) ? rows.get(id).push(band) : rows.set(id, [band]);

        resources.forEach(r => {
            const parent = r.parentId == null ? null : String(r.parentId);
            children.has(parent) ? children.get(parent).push(String(r.id)) : children.set(parent, [String(r.id)])
        });

        backgrounds.forEach(bg => {
            const startDate = instant(bg.startDate),
                  endDate   = instant(bg.endDate);

            if (bg.resourceId == null || !startDate || !endDate || +endDate < +startDate) {
                return
            }

            const tone = ['success', 'warning', 'danger', 'info'].includes(bg.tone) ? ['go-scheduler-background-' + bg.tone] : [],
                  band = {startDate, endDate, cls: [...[].concat(bg.cls || []), ...tone], color: hexColor(bg.color)},
                  ids  = new Set([String(bg.resourceId)]);

            // breadth first over the descendants; a Set iterates what is added meanwhile and stops a parent cycle
            ids.forEach(id => {
                add(id, band);
                bg.inherit && (children.get(id) || []).forEach(child => ids.add(child))
            })
        });

        return rows
    }

    /**
     * @summary The range the axis grows to when the visible window is less than a window away from an edge.
     * @param {Neo.timeline.TimeAxis} axis
     * @param {Number} left axis offset of the visible window's left edge
     * @param {Number} width visible width in px
     * @returns {{start: Date, end: Date}|null} null: far enough from both edges
     */
    static grownRange(axis, left, width) {
        // whole months keep the axis start's day of the month: month ticks are anchored to it
        const months = Math.max(1, Math.ceil(2 * width / (30 * dayMinutes * axis.pxPerMinute))),
              start  = left < width ? axis.addTick(axis.start, 'month', -months) : null,
              end    = axis.totalSize - left - width < width ? axis.addTick(axis.end, 'month', months) : null;

        return start || end ? {start: start || axis.start, end: end || axis.end} : null
    }

    /**
     * @summary The range the axis grows to so that it contains date, in whole months plus one to scroll in.
     * @param {Neo.timeline.TimeAxis} axis
     * @param {Date} date an instant
     * @returns {{start: Date, end: Date}|null} null: date is already inside
     */
    static rangeIncluding(axis, date) {
        // the axis returns a new Date on every read
        const axisStart = axis.start,
              axisEnd   = axis.end;

        let start = axisStart,
            end   = axisEnd,
            n     = 0;

        while (+start > +date) {
            start = axis.addTick(axisStart, 'month', -(++n))
        }

        n = 0;

        while (+end <= +date) {
            end = axis.addTick(axisEnd, 'month', ++n)
        }

        return start === axisStart && end === axisEnd ? null : {
            start: start === axisStart ? start : axis.addTick(start, 'month', -1),
            end  : end === axisEnd ? end : axis.addTick(end, 'month', 1)
        }
    }

    /**
     * @summary Hands neo a barRenderer that merges eventRenderer() into the default bar.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.barRenderer = (descriptor, {vdom}) => {
            const record = me.getSourceRecord(descriptor.bar?.id);

            // neo marks every bar draggable (move cursor) and gives all of them resize handles
            if (!me.isEventEditable(descriptor.bar?.id)) {
                vdom.cls = vdom.cls.filter(cls => cls !== 'neo-draggable');
                vdom.cn  = vdom.cn?.filter(child => !child.cls?.includes('neo-resizable'))
            }

            const color = record && me.eventFields?.color && Scheduler.colorStyle(read(record, me.eventFields.color));

            color && (vdom.style = {...vdom.style, ...color});

            // a point's label is hidden by its size: the title on hover
            record && me.eventFields?.point && read(record, me.eventFields.point) &&
                (vdom.title = String(read(record, me.eventFields.title || 'title') ?? ''));

            const tooltip = record && me.eventFields?.tooltip ? read(record, me.eventFields.tooltip) : null;

            tooltip != null && tooltip !== '' && (vdom.title = String(tooltip));

            return record && me.eventRenderer ? Scheduler.mergeBar(vdom, me.eventRenderer(record, descriptor)) : vdom
        };

        // bars sit inside the track: one listener tells a bar from the empty track
        me.addDomListeners({click: me.onTrackClick, delegate: '.neo-timeline-track', scope: me})
    }

    /**
     * @summary The timeline column of GO: backgrounds, header locale, growing range.
     * @returns {Neo.timeline.Column}
     */
    getTimelineColumnClass() {
        return TimelineColumn
    }

    /**
     * @summary Gives the timeline column the user's locale unless timelineColumnConfig names one.
     * @param {Object[]|null} extraColumns
     * @returns {Object[]}
     */
    buildSchedulerColumns(extraColumns=null) {
        const built = super.buildSchedulerColumns(extraColumns),
              timeline = built[built.length - 1];

        timeline.locale ??= userLocale();

        return built
    }

    /**
     * @summary A timeAxis config becomes a GO.scheduler.TimeAxis in the zone of timeZone (its own timeZone is
     * overruled); an axis instance or a config naming a class is the caller's, and must take instants.
     * @param {Neo.timeline.TimeAxis|Object|null} value
     * @returns {Neo.timeline.TimeAxis|null}
     */
    beforeSetTimeAxis(value) {
        const plain = Neo.typeOf(value) === 'Object' && !value.module && !value.className && !value.ntype;

        return super.beforeSetTimeAxis(plain ? {module: TimeAxis, ...value, timeZone: effectiveTimeZone(this.timeZone)} : value)
    }

    /**
     * @summary Regroups the background bands and repaints the rows.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     */
    afterSetBackgrounds(value, oldValue) {
        this.#built && this.updateBackgrounds()
    }

    /**
     * @summary Checks the zone name: an unknown one falls back to the user's (with a console warning).
     * @param {String|null} value
     * @returns {String|null}
     */
    beforeSetTimeZone(value) {
        return resolveTimeZone(value)
    }

    /**
     * @summary Shows the axis in the new zone; its range keeps its wall time, the bars their instants.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetTimeZone(value, oldValue) {
        this.timeAxis && (this.timeAxis.timeZone = effectiveTimeZone(value))
    }

    /**
     * @summary Applies a zoom preset.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetZoom(value, oldValue) {
        this.#built && value && this.zoomTo(value)
    }

    /**
     * @summary Projects the resource list into the TreeStore of the rows.
     * @param {Object[]} value
     * @param {Object[]} oldValue
     */
    afterSetResources(value, oldValue) {
        if (this.#built) {
            setDataAndFireLoad(this.store, Scheduler.toTreeData(value || []));
            // inherited bands follow the tree
            this.updateBackgrounds()
        }
    }

    /**
     * @summary Rebuilds the events on every change of a source store.
     * @param {Neo.data.Store|Object[]|null} value
     * @param {Neo.data.Store|Object[]|null} oldValue
     */
    afterSetEvents(value, oldValue) {
        const listeners = {load: this.rebuildEvents, loadMore: this.rebuildEvents, recordChange: this.rebuildEvents, scope: this};

        Array.isArray(oldValue) || oldValue?.un(listeners);
        Array.isArray(value) || value?.on(listeners);
        this.rebuildEvents()
    }

    /**
     * @summary Read-only turns off drag, resize and the event editor; the keyboard is guarded in onBarKeyDown().
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetReadOnly(value, oldValue) {
        let me = this;

        // false at construction keeps the caller's own barDraggable, resizableBars and editable
        if (value || oldValue) {
            me.barDraggable  = !value;
            me.resizableBars = !value;
            me.editable      = !value
        }
    }

    /**
     * @summary Applies the configs whose stores did not exist yet in their hooks.
     */
    onConstructed() {
        super.onConstructed();

        let me = this;

        me.#built = true;
        me.hookRowClasses();
        me.readOnly && me.afterSetReadOnly(true);
        me.zoom && me.zoomTo(me.zoom);
        me.afterSetResources(me.resources);
        me.rebuildEvents()
    }

    /**
     * @summary Gives the rows of every body (also one a later column lock adds) the resource's `cls`, and
     * `go-scheduler-group` to a row that is not bookable (a parent such as a company or a vessel: bold).
     * @protected
     */
    hookRowClasses() {
        let me     = this,
            {view} = me,
            update = view?.updateBodies;

        if (!view) {
            return
        }

        const hook = body => {
            if (!body || body.goRowClasses) {
                return
            }

            body.goRowClasses = true;

            const getRowClass = body.getRowClass;

            body.getRowClass = function(record, rowIndex) {
                const cls   = getRowClass.call(this, record, rowIndex),
                      // class names only: a quote would break the class attribute of the string renderer
                      extra = record ? [...[].concat(record.cls || []).filter(c => /^[\w-]+$/.test(c)), ...record.bookable === false ? ['go-scheduler-group'] : []] : [];

                return extra.length ? [...cls, ...extra] : cls
            };

            // rows rendered before the hook render again with it
            body.items?.some(row => row.record) && body.view?.createViewData(false, true)
        };

        view.updateBodies = function(...args) {
            const result = update.apply(this, args);
            this.bodies.forEach(hook);
            return result
        };

        view.bodies.forEach(hook)
    }

    /**
     * @summary The background bands of one row.
     * @param {String|Number|null} resourceId
     * @returns {Object[]|null} [{startDate, endDate, cls}] in wall time
     */
    getRowBackgrounds(resourceId) {
        return resourceId == null ? null : this.#rowBackgrounds.get(String(resourceId)) || null
    }

    /**
     * @summary Regroups the background bands by row and repaints the mounted rows.
     */
    updateBackgrounds() {
        this.#rowBackgrounds = Scheduler.mapBackgrounds(this.backgrounds || [], this.resources || []);
        this.timelineColumn?.refreshMountedRows()
    }

    /**
     * @summary The bookable resource and the date under a click on the empty track (not a bar).
     * @param {Object} data click data: path with the nodes' rects, clientX
     * @returns {{resource: Neo.data.Record, date: Date}|null} date as the local wall time in timeZone; null on a bar, a
     * grouping row or without a position
     */
    getSlotTarget(data) {
        let me                  = this,
            path                = data.path || [],
            {barNode, trackNode} = me.extractBarTarget(path),
            rowNode             = path.find(node => [].concat(node?.cls || []).includes('neo-grid-row')),
            resource            = rowNode ? me.body?.getRecord(rowNode.data?.recordId || rowNode.id) : null,
            left                = trackNode?.rect?.left ?? trackNode?.rect?.x;

        if (barNode || !resource || resource.bookable === false || !Number.isFinite(left) || !Number.isFinite(data.clientX)) {
            return null
        }

        return {resource, date: toUserTime(me.timeAxis.xToDate(data.clientX - left), me.timeZone)}
    }

    /**
     * @summary A click on the timeline: eventClick on a bar, slotClick on the empty track of a bookable row.
     * @param {Object} data
     */
    onTrackClick(data) {
        const target = this.getSlotTarget(data);

        target ? this.fire('slotClick', target) : this.onBarClick(data)
    }

    /**
     * @summary Grows the axis when the view comes near its start or end and keeps the visible date in place.
     * @param {Neo.timeline.Column} column
     * @param {Date|null} edgeDate the date at the visible left edge when the scroll position is stale (zoom)
     */
    async onTimelineScroll(column, edgeDate=null) {
        let me    = this,
            axis  = me.timeAxis,
            left  = edgeDate ? Math.max(0, axis.dateToOffset(edgeDate)) : column.scrollLeft - column.axisLeft,
            width = column.effectiveViewportWidth,
            range = me.growRange && !me.#growing && axis && width > 0 ? Scheduler.grownRange(axis, left, width) : null;

        if (range) {
            await me.applyRange(range, axis.offsetToDate(Math.max(0, left)))
        }
    }

    /**
     * @summary Sets a new axis range, fires rangeChange and scrolls date back to the left edge.
     * @param {{start: Date, end: Date}} range instants
     * @param {Date|null} date an instant
     */
    async applyRange(range, date) {
        let me = this;

        me.#growing = true;

        try {
            // an axis of the caller's own class takes instants as they are
            me.timeAxis.setInstants ? me.timeAxis.setInstants(range) : me.timeAxis.set(range);
            date && await super.scrollToDate(date)
        } finally {
            me.#growing = false
        }

        // after the scroll back: a listener's own scrollToDate() is not undone
        me.fire('rangeChange', {start: toUserTime(me.timeAxis.start, me.timeZone), end: toUserTime(me.timeAxis.end, me.timeZone)})
    }

    /**
     * @summary Applies a zoom preset or axis config; with growRange a range that got short for the new scale grows.
     * @param {String|Object} presetOrConfig
     * @returns {Neo.timeline.TimeAxis|null}
     */
    zoomTo(presetOrConfig) {
        const me     = this,
              column = me.mounted && me.timelineColumn,
              before = me.timeAxis,
              // read before the scale changes, as neo's zoomTo() does
              edge   = column && before ? before.offsetToDate(Math.max(0, column.scrollLeft - column.axisLeft)) : null,
              axis   = me.#zoom(presetOrConfig);

        // zooming out can leave the whole range in view, without a scrollbar that would grow it
        edge && me.onTimelineScroll(column, edge);

        return axis
    }

    /**
     * @summary neo's zoomTo(), whose own scrollToDate() call passes an instant.
     * @param {String|Object} presetOrConfig
     * @returns {Neo.timeline.TimeAxis|null}
     */
    #zoom(presetOrConfig) {
        this.#zooming = true;

        try {
            return super.zoomTo(presetOrConfig)
        } finally {
            this.#zooming = false
        }
    }

    /**
     * @summary Scrolls date to the visible left edge; with growRange the axis first grows to contain it.
     * @param {Date} date wall time in timeZone
     * @returns {Promise<void>}
     */
    async scrollToDate(date) {
        const me      = this,
              instant = me.#zooming ? date : fromUserTime(date, me.timeZone),
              range   = me.growRange && me.timeAxis ? Scheduler.rangeIncluding(me.timeAxis, instant) : null;

        return range ? me.applyRange(range, instant) : super.scrollToDate(instant)
    }

    /**
     * @summary The source record an event came from.
     * @param {String|Number|null} eventId
     * @returns {Object|null}
     */
    getSourceRecord(eventId) {
        return eventId == null ? null : this.sourceRecords.get(String(eventId)) || null
    }

    /**
     * @summary Fires eventClick with the source record of the clicked bar.
     * @param {Object} data
     */
    onBarClick(data) {
        let me        = this,
            {barNode} = me.extractBarTarget(data.path || []),
            eventId   = barNode?.data?.eventId,
            record    = me.getSourceRecord(eventId);

        record && me.fire('eventClick', {record, eventRecord: me.eventStore?.get(eventId) || null})
    }

    /**
     * @summary Whether the user may move and resize an event: not read-only and not refused by eventEditable.
     * @param {String|Number|null} eventId
     * @returns {Boolean}
     */
    isEventEditable(eventId) {
        const {eventEditable, readOnly} = this,
              record = this.getSourceRecord(eventId);

        return !readOnly && (!eventEditable || !!record && !!eventEditable(record))
    }

    /**
     * @summary No drag or resize gesture on a bar that is not editable.
     * @param {Neo.timeline.draggable.EventDragZone} zone
     * @param {Object[]} path pointer path
     * @param {Neo.data.Model} record the event record
     * @returns {Object|null}
     */
    getBarDragContext(zone, path, record) {
        return this.isEventEditable(record?.id) ? super.getBarDragContext(zone, path, record) : null
    }

    /**
     * @summary Ctrl + arrows edit a bar unless read-only, also with neo's own editor off (`editable: false`): neo ties the
     * two together.
     * @returns {Boolean}
     */
    canKeyboardEdit() {
        return this.keyboardEditable ?? !this.readOnly
    }

    /**
     * @summary No keyboard moves of a bar that is not editable.
     * @param {Neo.data.Model} record the event record
     * @returns {Boolean}
     */
    canKeyboardStep(record) {
        return super.canKeyboardStep(record) && this.isEventEditable(record.id)
    }

    /**
     * @summary With neo's own editor off (editable: false) Enter and Space fire eventClick, so a caller's dialog opens from
     * the keyboard instead of neo's menu with scheduling commands.
     * @param {Object} data
     * @returns {*}
     */
    onBarKeyDown(data={}) {
        const path      = data.path || [],
              {barNode} = this.extractBarTarget(path);

        if ((data.key === 'Enter' || data.key === ' ') && !this.editable && !this.readOnly
            // as neo: no other key held, and not in a control inside the bar
            && !data.altKey && !data.ctrlKey && !data.metaKey && !data.shiftKey && (!barNode || path[0]?.id === barNode.id)) {
            return this.onBarClick(data)
        }

        return super.onBarKeyDown(data)
    }

    /**
     * @summary neo's single writer of event dates: refuses a move, also from code and the editor, when read-only, when
     * eventEditable refuses the event and, with lockResource, to another resource. Whole days stay whole days.
     * @param {...*} args see Neo.scheduler.Container.moveEvent()
     * @returns {Object|null} the applied changes; null when refused or nothing changed
     */
    moveEvent(...args) {
        const me = this,
              {eventIdOrRecord, changes, meta} = me.normalizeMoveEventArgs(args[0], args[1], args[2], args.length),
              record = me.resolveEventRecord(eventIdOrRecord);

        if (!record || !changes || !me.isEventEditable(record.id) ||
            me.lockResource && changes.resourceId !== undefined && String(changes.resourceId) !== String(record.resourceId)) {
            return null
        }

        const axis = me.timeAxis,
              days = me.wholeDayChanges(record, changes, meta);

        // a move past the axis: neo would cut the dates to it by the hour
        if (days && meta.source !== 'resize' && (+(days.startDate ?? record.startDate) < +axis.start || +days.endDate > +axis.end)) {
            return null
        }

        const next  = {...changes, ...days},
              start = axis?.toDate(next.startDate ?? record.startDate),
              end   = axis?.toDate(next.endDate ?? record.endDate);

        // also from code: the 23-hour day is a whole day, neo's minimum of 24 hours would move its dates
        me.#movingDays = !!days || !!axis &&
            end - start >= me.getMinimumDurationMs() - hourMs && me.isMidnight(start) && me.isMidnight(end);

        try {
            return super.moveEvent(record, next, meta)
        } finally {
            me.#movingDays = false
        }
    }

    /**
     * @summary Whether an instant is midnight in the axis zone.
     * @param {Date} date
     * @returns {Boolean}
     */
    isMidnight(date) {
        return +this.timeAxis.parseDayKey(this.timeAxis.dayKey(date)) === +date
    }

    /**
     * @summary The dates of a drag, resize or key step on an event of whole days (midnight to midnight, day snapping)
     * as midnights again: neo adds hours, which lands at 23:00 or 01:00 across a DST change.
     * @param {Neo.data.Model} record
     * @param {Object} changes {startDate, endDate}
     * @param {Object} meta {source, resizeEdge}
     * @returns {Object|null} the changed dates; null: not such an event or gesture
     * @protected
     */
    wholeDayChanges(record, {startDate, endDate}, {source, resizeEdge}) {
        const me       = this,
              axis     = me.timeAxis,
              // half a day on: the midnight an hour before or after the date
              nearest  = date => axis.parseDayKey(axis.dayKey(new Date(+date + dayMs / 2))),
              days     = ms => Math.max(1, Math.round(ms / dayMs));

        if (!['drag', 'resize', 'keyboard'].includes(source) || !axis || axis.snapMinutes % dayMinutes ||
            !me.isMidnight(record.startDate) || !me.isMidnight(record.endDate)) {
            return null
        }

        const start = startDate == null ? null : nearest(startDate);

        if (start && !resizeEdge) {
            return {startDate: start, endDate: axis.addTick(start, 'day', days(record.endDate - record.startDate))}
        }

        const least = days(me.getMinimumDurationMs()),
              end   = nearest(endDate ?? record.endDate);

        // the start handle: the end stays, the start stops the shortest duration before it
        if (start && +end === +record.endDate) {
            return {startDate: new Date(Math.min(+start, +axis.addTick(end, 'day', -least))), endDate: end}
        }

        return {
            ...start && {startDate: start},
            endDate: new Date(Math.max(+end, +axis.addTick(start ?? record.startDate, 'day', least)))
        }
    }

    /**
     * @summary neo's shortest duration, an hour less while whole days are written (a DST day has 23 hours).
     * @returns {Number} milliseconds
     */
    getMinimumDurationMs() {
        return super.getMinimumDurationMs() - (this.#movingDays ? hourMs : 0)
    }

    /**
     * @summary Stops listening to the events source store.
     * @param {...*} args
     */
    destroy(...args) {
        // no rebuild while going away
        this.#built = false;
        this.events = null;
        super.destroy(...args)
    }

    /**
     * @summary Normalises the current events source into the event store.
     */
    rebuildEvents() {
        let me      = this,
            source  = me.events,
            records = Array.isArray(source) ? source : [...(source?.items || [])];

        if (me.isDestroyed || !me.#built || !me.eventStore) {
            return
        }

        me.sourceRecords = new Map(records.map(record => [String(record.id), record]));
        setDataAndFireLoad(me.eventStore, Scheduler.normalizeEvents(records, me.eventFields))
    }
}

export default Neo.setupClass(Scheduler);
