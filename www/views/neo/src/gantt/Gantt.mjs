import NeoGantt        from '../../node_modules/neo.mjs/src/gantt/Container.mjs';
import DependencyStore from '../../node_modules/neo.mjs/src/gantt/DependencyStore.mjs';
import TaskStore       from '../../node_modules/neo.mjs/src/gantt/TaskStore.mjs';
import {isDescriptor}  from '../../node_modules/neo.mjs/src/core/ConfigSymbols.mjs';
import {effectiveTimeZone, resolveTimeZone} from '../DateUtil.mjs';
import {formatDateTime} from '../Format.mjs';
import {language, t}   from '../Translate.mjs';
import Column          from '../grid/Column.mjs';
import TreeColumn      from '../grid/TreeColumn.mjs';
import TimeAxis        from '../scheduler/TimeAxis.mjs';
import GanttColumn     from './Column.mjs';
import DependencyLayer from './DependencyLayer.mjs';
import DragZone        from './DragZone.mjs';

/**
 * @summary Reads one mapped value of a source record: a field name or a function of the record.
 * @param {Object} record
 * @param {String|Function} field
 * @returns {*}
 */
const read = (record, field) => typeof field === 'function' ? field(record) : record[field];

/**
 * @summary A source date (Date, ms or ISO text with an offset) as epoch milliseconds.
 * @param {Date|Number|String|null} value
 * @returns {Number|null} null: empty or not a date
 */
const ms = value => {
    if (value == null || value === '') {
        return null
    }

    const n = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);

    return Number.isNaN(n) ? null : n
};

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

const dayMs = 86400000;

/** Task row fields the wrapper writes into neo's TaskStore (besides id and parentId) */
const ROW_FIELDS = ['title', 'startDate', 'endDate', 'percentDone', 'milestone', 'manuallyScheduled'];

/**
 * @summary Gantt chart over GO data: tasks from a JMAP store or an array projected into neo's task tree, the
 * caller's scheduler previewing the successors while a bar is dragged, a per-task edit lock, deadline markers and
 * a read-only mode.
 * @description Generic: the caller says how its records map to tasks (`taskFields`) and links (`dependencies`). The
 * wrapper never writes the source: a drag, resize, keyboard move or drawn link fires an event (`taskMove`,
 * `taskResize`, `linkCreate`), the caller sends JMAP and the push brings the result, which replaces the preview.
 * When the caller's request fails without a change of the source, it calls clearPreview(). Dates are instants; the
 * axis calendar (ticks, non-working days) runs in `timeZone`, or the user's zone. neo's context menu, cell editing,
 * header menu, add-column control and task editor are off, and neo's structural writers (addTask, deleteTask,
 * indentTask, outdentTask, convertTaskToMilestone) refuse (docs/neo-core-components.md, "GO.gantt.Gantt"). The rows
 * of neo's stores are keyed by taskKey() of the source id.
 * @class GO.gantt.Gantt
 * @extends Neo.gantt.Container
 */
class Gantt extends NeoGantt {
    /**
     * neo's column types; the plain `column` and `tree` escape the value (GO.grid.Column, GO.grid.TreeColumn)
     * @member {Object} columnTypes
     * @static
     */
    static columnTypes = {...NeoGantt.columnTypes, column: Column, tree: TreeColumn}

    /**
     * neo's relays of chart configs to its parts, plus lagLabel to the link layer
     * @member {Object} timelineRelays
     * @static
     */
    static timelineRelays = {...NeoGantt.timelineRelays, lagLabel: {layer: 'lagLabel'}}

    /**
     * Zoom levels of a project plan: days, weeks and months as the smallest tick
     * @member {Object} zoomPresets
     * @static
     */
    static zoomPresets = {
        ...NeoGantt.zoomPresets,
        day  : {majorTickStep: 1, majorTickUnit: 'week',  pxPerMinute: 0.05,  snapMinutes: 60,   tickStep: 1, tickUnit: 'day'},
        week : {majorTickStep: 1, majorTickUnit: 'month', pxPerMinute: 0.015, snapMinutes: 1440, tickStep: 1, tickUnit: 'week'},
        month: {majorTickStep: 3, majorTickUnit: 'month', pxPerMinute: 0.004, snapMinutes: 1440, tickStep: 1, tickUnit: 'month'}
    }

    /**
     * Most new rows a projection inserts one by one (keeping the rows' expansion); more replace the rows at once
     * @member {Number} maxRowInserts
     * @static
     */
    static maxRowInserts = 20

    /**
     * Default mapping of a source record to a task
     * @member {Object} defaultTaskFields
     * @static
     */
    static defaultTaskFields = {
        id         : 'id',
        parentId   : 'parentId',
        sortOrder  : 'sortOrder',
        name       : 'name',
        start      : 'start',
        finish     : 'finish',
        percentDone: 'percentDone',
        isMilestone: 'isMilestone',
        manual     : 'manual'
    }

    static config = {
        className: 'GO.gantt.Gantt',
        baseCls  : ['neo-gantt', 'neo-grid-container', 'go-gantt'],
        store    : {module: TaskStore},
        dependencyStore: {module: DependencyStore},
        dependencyLayerConfig: {module: DependencyLayer},
        // the wrapper never writes the tasks: no store-writing menu, cell editor, header menu or add-column button
        taskContextMenu : false,
        cellEditing     : false,
        headerMenu      : false,
        addColumnControl: false,
        barTooltip      : false,
        // neo's cascade motion clears drawnSpans, which hold the wrapper's preview
        animateCascade    : false,
        // double click / Enter: taskOpen (openEventEditor)
        editable          : true,
        showNonWorkingTime: true,
        taskColumns       : [{type: 'tree', dataField: 'title', text: t('Task'), width: 260, locked: 'start'}],
        timeAxis          : null,
        /**
         * Source of the tasks: a GO.data.JmapStore (not loaded by the gantt) or an array of objects
         * @member {Neo.data.Store|Object[]|null} tasks_=null
         * @reactive
         */
        // not cloned: getSourceRecord() returns the caller's own records
        tasks_: {[isDescriptor]: true, clone: 'none', cloneOnGet: 'none', isEqual: (a, b) => a === b, value: null},
        /**
         * Task field => source field name or function(record): id, parentId, sortOrder, name, start, finish (the end
         * instant, exclusive), percentDone (0-100), isMilestone, manual. Missing keys use defaultTaskFields.
         * @member {Object} taskFields={}
         */
        taskFields: {},
        /**
         * function(record) => [{fromId, toId, type ('FS'|'SS'|'FF'|'SF'), lag (minutes)}]: the links of a task
         * @member {Function|null} dependencies=null
         */
        dependencies: null,
        /**
         * function(lag) => the label of a link with a lag (signed minutes, never 0), e.g. "+2 d"; null: minutes ("+960m").
         * Set a new function when what it counts with changes (the minutes of a working day): the labels are drawn again
         * @member {Function|null} lagLabel_=null
         * @reactive
         */
        lagLabel_: null,
        /**
         * The caller's scheduling: {preview(records, change) => {id: {start, finish}}, analyse(records) =>
         * {critical: Set, deadlineMissed: Set}}. preview() runs while a bar is dragged and on the drop with change
         * {id, start, finish}; it returns the tasks that move (the changed one included or not). null: no preview
         * @member {Object|null} scheduler=null
         */
        scheduler: null,
        /**
         * Shading of the non-working time: {days: [0, 6] (Sunday 0), dates: ['2027-01-01'], workingDates:
         * ['2027-01-09']}; workingDates are worked although their weekday (or `dates`) says not: no shading (a caller's own
         * axis instance: a GO.scheduler.TimeAxis, neo's knows no workingDates)
         * @member {Object|null} nonWorking_=null
         * @reactive
         */
        nonWorking_: null,
        /**
         * function(record) => false: no drag, resize, keyboard move or link from or to that task
         * @member {Function|null} canEditTask=null
         */
        canEditTask: null,
        /**
         * True: no drag, resize, keyboard move or link; taskOpen and taskSelect still fire
         * @member {Boolean} readOnly_=false
         * @reactive
         */
        readOnly_: false,
        /**
         * True: the bars of critical tasks (scheduler.analyse()) get go-gantt-critical
         * @member {Boolean} showCritical_=false
         * @reactive
         */
        showCritical_: false,
        /**
         * function(record) => the task's deadline (an instant) or null: a marker in its row
         * @member {Function|null} deadlines=null
         */
        deadlines: null,
        /**
         * The project deadline (an instant): a line over all rows
         * @member {Date|String|Number|null} projectDeadline_=null
         * @reactive
         */
        projectDeadline_: null,
        /**
         * Zoom level: day, week or month
         * @member {String|null} zoom_='week'
         * @reactive
         */
        zoom_: 'week',
        /**
         * IANA zone of the axis calendar; null: the user's
         * @member {String|null} timeZone_=null
         * @reactive
         */
        timeZone_: null
    }

    /**
     * Source record per task key (taskKey())
     * @member {Map<String, Object>} sourceRecords
     */
    sourceRecords = new Map()

    /** True from onConstructed() */
    #built = false

    /** Task ids neo's store holds from the last projection */
    #rowIds = new Set()

    /** Signature of the projected links: a rebuild only when they changed */
    #linkSignature = ''

    /** Task ids whose bars the preview draws away from their stored dates */
    #previewIds = new Set()

    /** Start and end (ms) of the last drag preview: the scheduler runs again only on a new snapped span */
    #lastPreview = ''

    /** Result of scheduler.analyse(): {critical: Set, deadlineMissed: Set} of task ids */
    #analysis = {critical: new Set(), deadlineMissed: new Set()}

    /** The axis range was set by the caller: the projection does not grow it */
    #fixedRange = false

    /** The task rows of the last projection */
    #rows = []

    /**
     * Counts the date proposals sent as events, and is the id of the last one (`proposal` of taskMove and
     * taskResize): a drop without one leaves no preview (GO.gantt.DragZone)
     * @member {Number} proposals
     */
    proposals = 0

    /**
     * Grows when the source is replaced or loads anew (another plan): a gesture started before never proposes
     * @member {Number} sourceGeneration
     */
    sourceGeneration = 0

    /** The proposal whose dates the preview shows; null: a drag in progress or none */
    #previewProposal = null

    /** The caller's barDraggable and resizableBars while readOnly overrules them */
    #editFlags = null

    /**
     * @summary The key of a task in neo's stores: the source id, escaped where neo reserves it ('root', its tree
     * root) and where it starts with the escape character itself.
     * @param {String|Number} id source task id
     * @returns {String}
     */
    static taskKey(id) {
        const value = String(id);

        return value === 'root' || value.startsWith('~') ? '~' + value : value
    }

    /**
     * @summary The source id of a task key (taskKey() reversed).
     * @param {String|Number} key
     * @returns {String}
     */
    static taskIdOf(key) {
        const value = String(key);

        return value.startsWith('~') ? value.slice(1) : value
    }

    /**
     * @summary The source records as task rows of neo's TaskStore, parents before their children, siblings by
     * sortOrder then id. A record without a valid start is left out, and its descendants with it; a record whose
     * parent is missing is a root task.
     * @param {Object[]} records source records (neo records or plain objects)
     * @param {Object} fields mapping, see taskFields
     * @returns {Object[]} [{id, parentId, title, startDate, endDate, percentDone, milestone, manuallyScheduled, collapsed}],
     * id and parentId as taskKey()
     */
    static toTaskRows(records, fields={}) {
        const map      = {...Gantt.defaultTaskFields, ...fields},
              byId     = new Map(),
              children = new Map(),
              rows     = [];

        records.forEach(record => {
            const id = read(record, map.id);

            id != null && byId.set(String(id), record)
        });

        byId.forEach((record, id) => {
            const raw    = read(record, map.parentId),
                  parent = raw != null && raw !== '' && byId.has(String(raw)) && String(raw) !== id ? String(raw) : null;

            children.has(parent) ? children.get(parent).push(id) : children.set(parent, [id])
        });

        const order = id => Number(read(byId.get(id), map.sortOrder)) || 0,
              sort  = ids => ids.sort((a, b) => order(a) - order(b) || (Number(a) - Number(b)) || (a < b ? -1 : a > b ? 1 : 0));

        // depth first from the roots: a parentId cycle is never reached, so it is left out
        const visit = (parentId) => {
            sort(children.get(parentId) || []).forEach(id => {
                const record    = byId.get(id),
                      milestone = !!read(record, map.isMilestone),
                      start     = ms(read(record, map.start)),
                      finish    = ms(read(record, map.finish));

                if (start == null) {
                    return
                }

                rows.push({
                    id               : Gantt.taskKey(id),
                    parentId         : parentId == null ? null : Gantt.taskKey(parentId),
                    title            : String(read(record, map.name) ?? ''),
                    startDate        : new Date(start),
                    endDate          : new Date(milestone || finish == null || finish < start ? start : finish),
                    percentDone      : Math.max(0, Math.min(100, Number(read(record, map.percentDone)) || 0)),
                    milestone,
                    manuallyScheduled: !!read(record, map.manual),
                    collapsed        : false
                });

                visit(id)
            })
        };

        visit(null);

        return rows
    }

    /**
     * @summary The links of the projected tasks: both ends must be rows, one link per pair.
     * @param {Object[]} records source records
     * @param {Function|null} dependencies function(record) => [{fromId, toId, type, lag}]
     * @param {Set<String>} rowIds the keys of the projected tasks (taskKey())
     * @returns {Object[]} [{id, fromId, toId, type, lag, lagUnit}], the ends as task keys
     */
    static toLinks(records, dependencies, rowIds) {
        const links = new Map();

        dependencies && records.forEach(record => {
            [].concat(dependencies(record) || []).forEach(dep => {
                const fromId = dep?.fromId == null ? null : Gantt.taskKey(dep.fromId),
                      toId   = dep?.toId == null ? null : Gantt.taskKey(dep.toId),
                      // an id no pair of keys shares ('a>b' to 'c' and 'a' to 'b>c' stay two links)
                      id     = JSON.stringify([fromId, toId]);

                if (!fromId || !toId || fromId === toId || !rowIds.has(fromId) || !rowIds.has(toId) || links.has(id)) {
                    return
                }

                links.set(id, {
                    id,
                    fromId,
                    toId,
                    type   : ['FS', 'SS', 'FF', 'SF'].includes(dep.type) ? dep.type : 'FS',
                    lag    : Number(dep.lag) || 0,
                    lagUnit: 'minute'
                })
            })
        });

        return [...links.values()]
    }

    /**
     * @summary Hands neo a schedule service that routes every date edit and drawn link to the caller as events,
     * and a barRenderer for the critical and missed-deadline classes.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // date edits go through consultScheduleService(), links through linkTasks(): nothing writes the store
        me.schedule = {
            moveTask : () => ({status: 'pending'}),
            linkTasks  : edge => me.proposeLink(edge),
            unlinkTasks: link => me.proposeUnlink(link)
        };

        me.dependencyCreation = (from, to) => me.isTaskEditable(from) && (to == null || me.isTaskEditable(to));

        me.barRenderer = (descriptor, {vdom}) => {
            const id = String(descriptor.bar?.id ?? '');

            me.showCritical && me.#analysis.critical.has(id) && vdom.cls.push('go-gantt-critical');
            me.#analysis.deadlineMissed.has(id) && vdom.cls.push('go-gantt-deadline-missed');

            return vdom
        }
    }

    /**
     * @summary Keeps neo's cascade motion off: it clears drawnSpans, which hold the wrapper's preview.
     * @param {Boolean} value
     * @returns {Boolean}
     */
    beforeSetAnimateCascade(value) {
        return false
    }

    /**
     * @summary The GO drag zone: drag preview through the caller's scheduler, cancel puts the bars back.
     * @returns {Neo.gantt.EventDragZone}
     */
    getEventDragZoneClass() {
        return DragZone
    }

    /**
     * @summary The timeline column of GO: per-task lock, deadline markers, header locale.
     * @returns {Neo.gantt.Column}
     */
    getTimelineColumnClass() {
        return GanttColumn
    }

    /**
     * @summary Gives the timeline column the user's locale unless timelineColumnConfig names one.
     * @param {Object[]|null} extraColumns
     * @returns {Object[]}
     */
    buildSchedulerColumns(extraColumns=null) {
        const built    = super.buildSchedulerColumns(extraColumns),
              timeline = built[built.length - 1];

        timeline.locale ??= userLocale();

        return built
    }

    /**
     * @summary A timeAxis config becomes a GO.scheduler.TimeAxis in the zone of timeZone; without one the axis
     * spans the coming two months and grows to the tasks. A config with start and end fixes the range.
     * @param {Neo.timeline.TimeAxis|Object|null} value
     * @returns {Neo.timeline.TimeAxis|null}
     */
    beforeSetTimeAxis(value) {
        const object = Neo.typeOf(value) === 'Object',
              plain  = value == null || object && !value.module && !value.className && !value.ntype;

        // an axis instance or a config naming its class is the caller's, so is a config with both ends
        this.#fixedRange = value != null && (!plain || value.start != null && value.end != null);

        if (!plain) {
            return super.beforeSetTimeAxis(value)
        }

        const today = new Date(),
              start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7);

        return super.beforeSetTimeAxis({
            module    : TimeAxis,
            start,
            end       : new Date(+start + 70 * dayMs),
            ...Gantt.zoomPresets.week,
            ...value,
            ...this.nonWorkingAxisConfig(),
            timeZone  : effectiveTimeZone(this.timeZone)
        })
    }

    /**
     * @summary The axis configs of nonWorking.
     * @returns {Object} {nonWorkingDays, nonWorkingDates, workingDates}, empty without nonWorking
     */
    nonWorkingAxisConfig() {
        const value = this.nonWorking;

        return value ? {nonWorkingDays: [...(value.days || [])], nonWorkingDates: [...(value.dates || [])],
            workingDates: [...(value.workingDates || [])]} : {}
    }

    /**
     * @summary Shades the new non-working days and dates, in the rows and the header.
     * @param {Object|null} value
     * @param {Object|null} oldValue
     */
    afterSetNonWorking(value, oldValue) {
        const axis = this.timeAxis;

        // while constructing, the axis may still be a config: beforeSetTimeAxis() applies nonWorking itself
        if (typeof axis?.set === 'function' && (value || oldValue)) {
            axis.set(value ? this.nonWorkingAxisConfig() : {nonWorkingDays: [0, 6], nonWorkingDates: [], workingDates: []});

            // neo's column and header don't observe workingDates
            if (this.#built) {
                this.timelineColumn?.refreshMountedRows();
                this.timelineColumn?.headerComponent?.project()
            }
        }
    }

    /**
     * @summary Hands the lag texts to the link layer.
     * @param {Function|null} value
     * @param {Function|null} oldValue
     */
    afterSetLagLabel(value, oldValue) {
        this.relayTimelineConfig('lagLabel', value, oldValue)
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
     * @summary Shows the axis calendar in the new zone.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetTimeZone(value, oldValue) {
        this.timeAxis && (this.timeAxis.timeZone = effectiveTimeZone(value))
    }

    /**
     * @summary Applies a zoom level.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetZoom(value, oldValue) {
        this.#built && value && this.zoomTo(value)
    }

    /**
     * @summary Applies a zoom preset or axis config, then grows a range that got short for the new scale.
     * @param {String|Object} presetOrConfig
     * @returns {Neo.timeline.TimeAxis|null}
     */
    zoomTo(presetOrConfig) {
        const axis = super.zoomTo(presetOrConfig);

        this.#built && this.growRange();

        return axis
    }

    /**
     * @summary Reprojects the tasks on every change of a source store.
     * @param {Neo.data.Store|Object[]|null} value
     * @param {Neo.data.Store|Object[]|null} oldValue
     */
    afterSetTasks(value, oldValue) {
        const listeners = {load: this.onSourceLoad, loadMore: this.syncTasks, recordChange: this.syncTasks, scope: this};

        Array.isArray(oldValue) || oldValue?.un(listeners);
        Array.isArray(value) || value?.on(listeners);
        this.newSource();
        this.syncTasks()
    }

    /**
     * @summary A load of the source store may be another plan with the same task ids: a new source.
     */
    onSourceLoad() {
        this.newSource();
        this.syncTasks()
    }

    /**
     * @summary The source was replaced or loaded anew: the gesture in progress and a link endpoint armed with the L
     * key, both of the old one, end without a proposal.
     */
    newSource() {
        const me = this;

        me.sourceGeneration++;
        me.cancelActiveGesture();
        me.keyboardLinkSource && me.cancelKeyboardLink()
    }

    /**
     * @summary Ends the drag, resize or link gesture in progress (also one still starting) as cancelled, and with
     * it its preview.
     */
    cancelActiveGesture() {
        const zone = this.eventDragZone;

        zone && !zone.isDestroyed && zone.cancelActiveGesture?.()
    }

    /**
     * @summary Read-only turns off drag, resize and links; the keyboard and code paths are refused in
     * consultScheduleService().
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetReadOnly(value, oldValue) {
        const me = this;

        if (value && !me.#editFlags) {
            // before the drag zone goes: its teardown skips the GO drag end, which clears the preview
            me.cancelActiveGesture();
            me.#editFlags    = {barDraggable: me.barDraggable, resizableBars: me.resizableBars};
            me.barDraggable  = false;
            me.resizableBars = false
        } else if (!value && me.#editFlags) {
            me.barDraggable  = me.#editFlags.barDraggable;
            me.resizableBars = me.#editFlags.resizableBars;
            me.#editFlags    = null
        }

        (value || oldValue) && me.#built && me.timelineColumn?.refreshMountedRows()
    }

    /**
     * @summary Repaints the bars with or without the critical class.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetShowCritical(value, oldValue) {
        this.#built && this.timelineColumn?.refreshMountedRows()
    }

    /**
     * @summary Repaints the project deadline line.
     * @param {*} value
     * @param {*} oldValue
     */
    afterSetProjectDeadline(value, oldValue) {
        this.#built && this.timelineColumn?.refreshMountedRows()
    }

    /**
     * @summary Projects the tasks and wires the row selection to taskSelect.
     */
    onConstructed() {
        super.onConstructed();

        const me = this;

        me.#built = true;
        me.readOnly && me.afterSetReadOnly(true);
        me.zoom && me.zoomTo(me.zoom);
        me.view?.selectionModel?.on('selectionChange', me.onTaskSelectionChange, me);
        me.syncTasks()
    }

    /**
     * @summary Fires taskSelect with the source record of the selected row (null: none).
     * @param {Object} data {records}
     */
    onTaskSelectionChange({records}={}) {
        const row = records?.[0];

        this.fire('taskSelect', {record: row ? this.getSourceRecord(row.id) : null})
    }

    /**
     * @summary The task id of a source record (taskFields.id).
     * @param {Object|null} record
     * @returns {*}
     */
    sourceId(record) {
        return record == null ? null : read(record, {...Gantt.defaultTaskFields, ...this.taskFields}.id)
    }

    /**
     * @summary The source record a task came from.
     * @param {String|Number|null} taskId the task's key in neo's stores (taskKey() of the source id)
     * @returns {Object|null}
     */
    getSourceRecord(taskId) {
        return taskId == null ? null : this.sourceRecords.get(String(taskId)) || null
    }

    /**
     * @summary Whether the user may change the task's dates or links here: not read-only, and canEditTask agrees.
     * @param {Neo.data.Model|Object|String|Number|null} task a row of neo's store, a source record or a task key
     * @returns {Boolean}
     */
    isTaskEditable(task) {
        const me = this;

        if (me.readOnly || task == null) {
            return false
        }

        // a key, a row of neo's store (its key), or a source record (its mapped id)
        const row    = typeof task === 'object' && (me.store?.get(task.id) === task || me.store?.getRow(task.id) === task),
              own    = typeof task === 'object' && !row ? me.sourceId(task) : null,
              id     = typeof task !== 'object' ? task : row ? task.id : own == null ? null : Gantt.taskKey(own),
              source = me.getSourceRecord(id);

        return !!source && (!me.canEditTask || me.canEditTask(source) !== false)
    }

    /**
     * @summary Refuses a pointer drag, resize or link drag from a task the user may not edit.
     * @param {Neo.gantt.EventDragZone} zone
     * @param {Object[]} path
     * @param {Neo.data.Model} record
     * @returns {Object|null}
     */
    getBarDragContext(zone, path, record) {
        return this.isTaskEditable(record) ? super.getBarDragContext(zone, path, record) : null
    }

    /**
     * @summary No keyboard moves (Ctrl + arrows) of a task the user may not edit.
     * @param {Neo.data.Model} record
     * @returns {Boolean}
     */
    canKeyboardStep(record) {
        return super.canKeyboardStep(record) && this.isTaskEditable(record)
    }

    /**
     * @summary Double click or Enter on a bar: fires taskOpen with the source record instead of neo's editor.
     * @param {String|Number|Neo.data.Model} taskIdOrRecord
     * @param {String|null} barId
     * @returns {null}
     */
    openEventEditor(taskIdOrRecord, barId=null) {
        const row    = this.resolveTaskRecord(taskIdOrRecord),
              record = row && this.getSourceRecord(row.id);

        record && this.fire('taskOpen', {record});

        return null
    }

    /**
     * @summary Every date edit (drag, resize, keyboard, code) ends here: a task the user may not edit is refused,
     * otherwise the bars stay at the proposed dates (with the scheduler's successors) and taskMove or taskResize
     * fires with the proposal's id (`proposal`, for clearPreview()). Nothing is written: the receipt is pending until
     * the source changes.
     * @param {Object} edit neo's GanttTaskEdit with `updates`
     * @returns {Object} a GanttScheduleReceipt
     */
    consultScheduleService({meta={}, record, updates, startField=this.startDateField, endField=this.endDateField}) {
        const me     = this,
              source = me.getSourceRecord(record?.id);

        if (!source || !me.isTaskEditable(record)) {
            return {status: 'refused'}
        }

        // a title or progress change is no date proposal
        if (!(startField in updates) && !(endField in updates)) {
            return {status: 'unchanged'}
        }

        const start  = new Date(updates[startField] ?? record[startField]),
              finish = new Date(updates[endField] ?? record[endField]),
              resize = meta.source === 'resize' || (!(startField in updates) && endField in updates) ||
                  (startField in updates && !(endField in updates));

        const proposal = ++me.proposals;

        me.previewChange(record, start, finish, true);
        me.#previewProposal = proposal;

        resize ?
            me.fire('taskResize', {record: source, start, finish, edge: meta.resizeEdge || (startField in updates ? 'start' : 'end'), proposal}) :
            me.fire('taskMove', {record: source, start, finish, proposal});

        return {status: 'pending'}
    }

    /**
     * @summary A drawn link (pointer or the L key) becomes linkCreate; nothing is written.
     * @param {Object} edge {fromId, toId} store keys
     * @returns {Object} a receipt
     */
    proposeLink(edge) {
        const me      = this,
              from    = me.getSourceRecord(edge?.fromId),
              to      = me.getSourceRecord(edge?.toId),
              refusal = from && to && me.dependencyStore ? DependencyStore.getFinishToStartRefusal({
                  input: {fromId: edge.fromId, toId: edge.toId}, store: me.dependencyStore, tasks: me.store
              }) : 'invalid-endpoints';

        // the same check for the pointer and the L key: no self link, duplicate or cycle
        if (refusal || !me.isTaskEditable(edge.fromId) || !me.isTaskEditable(edge.toId)) {
            return {status: 'refused', reason: refusal || 'locked'}
        }

        me.fire('linkCreate', {fromId: me.sourceId(from), toId: me.sourceId(to), from, to});

        return {status: 'pending'}
    }

    /**
     * @summary Delete on a selected link becomes linkRemove; nothing is removed.
     * @param {Neo.data.Model} link a record of the link store
     * @returns {Object} a receipt
     */
    proposeUnlink(link) {
        const me   = this,
              from = me.getSourceRecord(link?.fromId),
              to   = me.getSourceRecord(link?.toId);

        if (!from || !to || !me.isTaskEditable(link.fromId) || !me.isTaskEditable(link.toId)) {
            return {status: 'refused'}
        }

        me.fire('linkRemove', {fromId: me.sourceId(from), toId: me.sourceId(to), from, to, type: link.type, lag: link.lag});

        return {status: 'pending'}
    }

    /**
     * @summary A snapped drag position: previews it when it differs from the last one.
     * @param {Neo.data.Model} record the dragged task row
     * @param {Date} start
     * @param {Date} finish
     */
    previewDrag(record, start, finish) {
        const me  = this,
              key = `${record?.id}:${+start}:${+finish}`;

        // removed by a push or locked meanwhile: no preview
        if (!record || !me.store?.getRow(record.id) || !me.isTaskEditable(record.id)) {
            me.#lastPreview && me.clearPreview();
            return
        }

        if (key !== this.#lastPreview) {
            this.#lastPreview     = key;
            this.#previewProposal = null;
            this.previewChange(record, start, finish, true)
        }
    }

    /**
     * @summary Draws the task at the proposed dates and the tasks scheduler.preview() moves with it, without
     * touching the stores (neo's drawnSpans). Replaces the previous preview.
     * @param {Neo.data.Model} record task row
     * @param {Date} start
     * @param {Date} finish
     * @param {Boolean} self true: draw the task itself at the proposed dates too
     */
    previewChange(record, start, finish, self=true) {
        const me    = this,
              id    = String(record.id),
              spans = new Map();

        self && spans.set(id, [+start, +finish]);

        if (me.scheduler?.preview) {
            let moved = null;

            try {
                moved = me.scheduler.preview([...me.sourceRecords.values()], {id: me.sourceId(me.getSourceRecord(id)) ?? Gantt.taskIdOf(id), start, finish})
            } catch (e) {
                // a plan the scheduler refuses (a cycle) previews the task alone
                console.warn('GO.gantt.Gantt: scheduler.preview() failed', e)
            }

            moved && Object.entries(moved).forEach(([taskId, span]) => {
                const key = Gantt.taskKey(taskId),
                      s   = ms(span?.start),
                      f   = ms(span?.finish);

                // the changed task too: the scheduler may move it (a start on a weekend goes to Monday)
                if (me.#rowIds.has(key) && s != null && f != null && (key !== id || self)) {
                    spans.set(key, [s, Math.max(s, f)])
                }
            })
        }

        me.drawSpans(spans)
    }

    /**
     * @summary Puts every previewed bar back at its stored dates. With a proposal id (of taskMove or taskResize):
     * only when the preview still shows that proposal, so a refused earlier save leaves a later one's preview.
     * @param {Number|null} [proposal=null] null: whatever the preview shows
     */
    clearPreview(proposal=null) {
        if (proposal != null && proposal !== this.#previewProposal) {
            return
        }

        this.#lastPreview     = '';
        this.#previewProposal = null;
        this.drawSpans(new Map())
    }

    /**
     * @summary Puts back the bars of a drag preview; a preview that shows a proposal sent meanwhile (a keyboard move
     * while an old drag start still settles) stays until its own answer.
     */
    clearDragPreview() {
        this.#previewProposal == null && this.clearPreview()
    }

    /**
     * @summary Replaces the wrapper's drawn spans and repaints the rows that changed and the links.
     * @param {Map<String, Number[]>} spans task id => [startMs, endMs]
     */
    drawSpans(spans) {
        const me    = this,
              drawn = me.drawnSpans,
              keys  = new Set([...me.#previewIds, ...spans.keys()]);

        if (!drawn || !keys.size) {
            return
        }

        // neo reads the same Map: mutate, never replace
        me.#previewIds.forEach(key => spans.has(key) || drawn.delete(key));
        spans.forEach((span, key) => drawn.set(key, span));
        me.#previewIds = new Set(spans.keys());

        me.repaintRows([...keys])
    }

    /**
     * @summary Repaints the bars of the given tasks and the link overlay, as neo's cascade motion does.
     * @param {String[]} keys task ids
     */
    repaintRows(keys) {
        const me     = this,
              {view} = me;

        if (!me.#built || me.isDestroyed) {
            return
        }

        me.dependencyLayer?.project();

        view && !view.isDestroyed && keys.length && view.onStoreRowsChange({
            fields: [me.startDateField, me.endDateField],
            keys
        })
    }

    /**
     * @summary The markers of a task row: its deadline (deadlines()) and the project deadline.
     * @param {Neo.data.Model} row
     * @returns {Object[]} [{date, cls: String[], title}]
     */
    getRowMarkers(row) {
        const me      = this,
              markers = [],
              source  = me.deadlines && me.getSourceRecord(row?.id),
              own     = source ? ms(me.deadlines(source)) : null,
              project = ms(me.projectDeadline);

        own != null && markers.push({date: new Date(own), cls: ['go-gantt-deadline'], title: t('Deadline') + ': ' + formatDateTime(new Date(own), me.timeZone)});
        project != null && markers.push({date: new Date(project), cls: ['go-gantt-project-deadline'], title: t('Project deadline') + ': ' + formatDateTime(new Date(project), me.timeZone)});

        return markers
    }

    /**
     * @summary Refused: the rows project the caller's source, which only the caller changes.
     * @returns {Object} a refused receipt
     */
    addTask() {
        return Gantt.refusedStructure()
    }

    /**
     * @summary Refused: the rows project the caller's source, which only the caller changes.
     * @returns {Object} a refused receipt
     */
    deleteTask() {
        return Gantt.refusedStructure()
    }

    /**
     * @summary Refused: the rows project the caller's source, which only the caller changes.
     * @returns {Object} a refused receipt
     */
    indentTask() {
        return Gantt.refusedStructure()
    }

    /**
     * @summary Refused: the rows project the caller's source, which only the caller changes.
     * @returns {Object} a refused receipt
     */
    outdentTask() {
        return Gantt.refusedStructure()
    }

    /**
     * @summary Refused: the rows project the caller's source, which only the caller changes.
     * @returns {Object} a refused receipt
     */
    convertTaskToMilestone() {
        return Gantt.refusedStructure()
    }

    /**
     * @summary No structural edit here (indentTask()).
     * @returns {Boolean} false
     */
    canIndentTask() {
        return false
    }

    /**
     * @summary No structural edit here (outdentTask()).
     * @returns {Boolean} false
     */
    canOutdentTask() {
        return false
    }

    /**
     * @summary No structural edit here (convertTaskToMilestone()).
     * @returns {Boolean} false
     */
    canConvertToMilestone() {
        return false
    }

    /**
     * @summary The receipt of a refused structural edit.
     * @returns {Object} {status: 'refused', reason: 'projection'}
     */
    static refusedStructure() {
        return {status: 'refused', reason: 'projection'}
    }

    /**
     * @summary Stops listening to the source store.
     * @param {...*} args
     */
    destroy(...args) {
        this.#built = false;
        this.tasks  = null;
        super.destroy(...args)
    }

    /**
     * @summary Projects the current source into neo's task and link stores record by record: removed tasks go,
     * new ones are inserted at their place, moved ones are moved, changed values are written in one batch. Rows keep
     * their expansion and the view its scroll. Ends a preview: the source now holds the result.
     */
    syncTasks() {
        const me     = this,
              source = me.tasks,
              store  = me.store;

        if (me.isDestroyed || !me.#built || !store) {
            return
        }

        const records = Array.isArray(source) ? source : [...(source?.items || [])],
              rows    = Gantt.toTaskRows(records, me.taskFields),
              wanted  = new Map(rows.map(row => [row.id, row])),
              map     = {...Gantt.defaultTaskFields, ...me.taskFields};

        me.sourceRecords = new Map();
        records.forEach(record => {
            const id = read(record, map.id);
            id != null && me.sourceRecords.set(Gantt.taskKey(id), record)
        });

        // the preview is replaced by what the source says now
        me.#lastPreview     = '';
        me.#previewProposal = null;
        me.#previewIds.forEach(key => me.drawnSpans?.delete(key));
        const previewed = [...me.#previewIds];
        me.#previewIds = new Set();

        me.analyse(records);

        // nothing to keep (a first load, or another plan: no row stays) goes in at once, and so do many new rows:
        // neo's insertNode() costs about a full pass over the store each, so thousands of them take minutes
        const added = rows.reduce((count, row) => count + (me.#rowIds.has(row.id) ? 0 : 1), 0);

        if (!me.#rowIds.size || added === rows.length || added > Gantt.maxRowInserts) {
            store.data = rows
        } else {
            me.applyRows(rows, wanted)
        }

        me.#rowIds = new Set(wanted.keys());
        me.#rows   = rows;
        me.syncLinks(records);
        me.growRange(rows);

        // bars whose stored dates did not change leave the preview position; a lock, a deadline or the critical
        // chain may have changed without a row value, so the mounted rows render again
        previewed.length && me.repaintRows(previewed.filter(key => me.#rowIds.has(key)));
        me.timelineColumn?.refreshMountedRows()
    }

    /**
     * @summary The record-by-record part of syncTasks(): remove, insert or move, then one batch of value changes.
     * Linear in the rows while nothing moves: the wanted children of a parent are read from the store once and kept
     * in step with the inserts and moves.
     * @param {Object[]} rows the wanted rows in tree order
     * @param {Map<String, Object>} wanted the same by id
     */
    applyRows(rows, wanted) {
        const store    = this.store,
              updates  = [],
              done     = new Map(),
              siblings = new Map(),
              key      = node => String(store.getKey(node)),
              parentOf = id => String(wanted.get(id)?.parentId ?? 'root'),
              // the wanted children of a parent in the store's order; rows that are about to go or to move under
              // another parent do not count
              kept     = parent => {
                  let list = siblings.get(parent);

                  if (!list) {
                      list = store.getRawChildren(parent).map(key).filter(id => wanted.has(id) && parentOf(id) === parent);
                      siblings.set(parent, list)
                  }

                  return list
              };

        // inserts and moves first: a surviving child leaves a parent that goes before the parent is removed
        rows.forEach(row => {
            const parent   = String(row.parentId ?? 'root'),
                  index    = done.get(parent) ?? 0,
                  list     = kept(parent),
                  // placed after the previous wanted sibling: the list's first `index` entries are the rows done
                  previous = index ? list[index - 1] : null,
                  place    = previous ? {afterId: previous} : {index: 0},
                  current  = store.getRow(row.id);

            done.set(parent, index + 1);

            if (!current) {
                store.insertNode({...row}, {parentId: row.parentId, ...place});
                list.splice(index, 0, row.id);
                return
            }

            if (list[index] !== row.id) {
                const at = list.indexOf(row.id);

                at !== -1 && list.splice(at, 1);
                list.splice(index, 0, row.id);
                store.moveNode({nodeOrKey: row.id, targetParentId: row.parentId ?? 'root', options: place})
            }

            const record = store.get(row.id) || store.getRow(row.id),
                  values = {};

            ROW_FIELDS.forEach(field => {
                const a = record[field], b = row[field];

                if (a instanceof Date || b instanceof Date ? +a !== +b : a !== b) {
                    values[field] = b
                }
            });

            Object.keys(values).length && updates.push({key: row.id, values})
        });

        // deepest first; what is left under a removed row is removed itself
        [...this.#rowIds].filter(id => !wanted.has(id) && store.getRow(id))
            .sort((a, b) => (store.getRow(b)?.depth || 0) - (store.getRow(a)?.depth || 0))
            .forEach(id => store.getRow(id) && store.remove(id));

        updates.length && store.updateRows(updates)
    }

    /**
     * @summary Rebuilds the link store when the links changed.
     * @param {Object[]} records source records
     */
    syncLinks(records) {
        const me        = this,
              links     = Gantt.toLinks(records, me.dependencies, me.#rowIds),
              signature = links.map(l => `${l.id}:${l.type}:${l.lag}`).join('|');

        if (signature !== me.#linkSignature && me.dependencyStore) {
            me.#linkSignature = signature;
            me.dependencyStore.data = links
        }
    }

    /**
     * @summary Runs scheduler.analyse() for the critical and missed-deadline classes.
     * @param {Object[]} records source records
     */
    analyse(records) {
        let result = null;

        try {
            result = this.scheduler?.analyse ? this.scheduler.analyse(records) : null
        } catch (e) {
            console.warn('GO.gantt.Gantt: scheduler.analyse() failed', e)
        }

        const ids = set => new Set([...(set || [])].map(Gantt.taskKey));

        this.#analysis = {critical: ids(result?.critical), deadlineMissed: ids(result?.deadlineMissed)}
    }

    /**
     * @summary Grows the axis to the tasks (a week before the first, two after the last) and to at least the width
     * of a wide screen at the current zoom, unless the caller fixed the range; it never shrinks, so a push does not
     * move the view.
     * @param {Object[]} rows
     */
    growRange(rows=this.#rows) {
        const axis = this.timeAxis;

        if (this.#fixedRange || !axis) {
            return
        }

        const first = rows.length ? Math.min(...rows.map(row => +row.startDate)) - 7 * dayMs : +axis.start,
              last  = rows.length ? Math.max(...rows.map(row => +row.endDate), ms(this.projectDeadline) ?? 0) + 14 * dayMs : +axis.end,
              start = Math.min(+axis.start, first),
              // 2560 px of timeline: the chart never ends inside the view
              wide  = axis.pxPerMinute > 0 ? start + 2560 / axis.pxPerMinute * 60000 : 0,
              end   = Math.max(+axis.end, last, wide);

        if (start !== +axis.start || end !== +axis.end) {
            const column = this.mounted && this.timelineColumn,
                  // read before the scale moves, as neo's zoomTo() does
                  edge   = column && start !== +axis.start ? axis.offsetToDate(Math.max(0, column.scrollLeft - column.axisLeft)) : null;

            axis.setInstants ? axis.setInstants({start: new Date(start), end: new Date(end)}) : axis.set({start: new Date(start), end: new Date(end)});
            edge && super.scrollToDate(edge)
        }
    }
}

export default Neo.setupClass(Gantt);
