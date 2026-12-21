import Component from '../../../node_modules/neo.mjs/src/component/Base.mjs';
import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import Store     from '../../../node_modules/neo.mjs/src/data/Store.mjs';
import Button    from '../../button/Button.mjs';
import Gantt     from '../../gantt/Gantt.mjs';
import TimeAxis  from '../../scheduler/TimeAxis.mjs';

const dayMs = 86400000;

// a Monday in the user's time zone, 08:00
const base = (() => {
    const d = new Date();
    d.setHours(8, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return +d
})();

const day = n => new Date(base + n * dayMs).toISOString();

// shaped like SfProjectTask records: own field names, the links on the successor
const plan = [
    [1, null, 1, 'Preparation', 0, 9, 60, false, []],
    [2, 1, 1, 'Kick-off', 0, 1, 100, false, []],
    [3, 1, 2, 'Requirements', 1, 4, 80, false, [2]],
    [4, 1, 3, 'Design (locked: no edit)', 4, 9, 20, false, [3]],
    [5, null, 2, 'Build', 9, 23, 0, false, []],
    [6, 5, 1, 'Backend', 9, 16, 0, false, [4]],
    [7, 5, 2, 'Frontend', 11, 18, 0, false, [4]],
    [8, 5, 3, 'Integration', 18, 23, 0, false, [6, 7]],
    [9, null, 3, 'Go-live', 23, 23, 0, true, [8]],
    [10, null, 4, 'Training <b>not bold</b>', 16, 19, 0, false, []]
].map(([id, parentId, sortOrder, name, from, to, percentDone, isMilestone, preds]) => ({
    id, parentId, sortOrder, name, percentDone, isMilestone, start: day(from), finish: day(to),
    // the links to Integration carry a lead of 960 minutes to show lagLabel; the demo's cascade() ignores the lag
    dependencies: preds.map(predecessorId => ({predecessorId, type: 'FS', lag: id === 8 ? -960 : 0}))
}));

/**
 * @summary A lag in working days of eight hours, as a task grid shows it: "-2 d".
 * @param {Number} lag signed minutes
 * @returns {String}
 */
const lagInDays = lag => `${lag > 0 ? '+' : '-'}${Math.abs(lag) / 480} d`;

// the day keys of the axis zone (the user's), not of UTC
const dayKey = n => TimeAxis.dayKey(new Date(base + n * dayMs));

/**
 * @summary A finish-to-start cascade over the demo records: the successors of a changed task start no earlier than
 * their predecessors finish, keeping their length. Stands in for the module's scheduler.
 * @param {Object[]} records
 * @param {Object} change {id, start, finish}
 * @returns {Object} id => {start, finish} of every task that moved, the changed one included
 */
const cascade = (records, change) => {
    const spans = new Map(records.map(r => [String(r.id), {start: Date.parse(r.start), finish: Date.parse(r.finish)}])),
          moved = {};

    spans.set(String(change.id), {start: +change.start, finish: +change.finish});
    moved[change.id] = {start: change.start, finish: change.finish};

    // relax the links until nothing moves (the demo plan has no cycle)
    for (let pass = 0, changed = true; changed && pass < records.length; pass++) {
        changed = false;

        records.forEach(r => (r.dependencies || []).forEach(dep => {
            const from = spans.get(String(dep.predecessorId)),
                  to   = spans.get(String(r.id));

            if (from && to && to.start < from.finish) {
                const shift = from.finish - to.start;

                spans.set(String(r.id), {start: to.start + shift, finish: to.finish + shift});
                moved[r.id] = {start: new Date(to.start + shift), finish: new Date(to.finish + shift)};
                changed = true
            }
        }))
    }

    return moved
};

/**
 * @summary The critical chain of the demo plan: back from the latest finish over links that leave no gap.
 * @param {Object[]} records
 * @returns {{critical: Set, deadlineMissed: Set}}
 */
const analyse = records => {
    const byId     = new Map(records.map(r => [String(r.id), r])),
          leaves   = records.filter(r => !records.some(o => o.parentId === r.id)),
          last     = leaves.reduce((a, b) => Date.parse(b.finish) > Date.parse(a.finish) ? b : a, leaves[0]),
          critical = new Set(),
          walk     = r => {
              critical.add(r.id);
              (r.dependencies || []).forEach(dep => {
                  const pred = byId.get(String(dep.predecessorId));
                  pred && Date.parse(pred.finish) === Date.parse(r.start) && !critical.has(pred.id) && walk(pred)
              })
          };

    last && walk(last);

    return {critical, deadlineMissed: new Set(records.filter(r => r.deadline && Date.parse(r.finish) > Date.parse(r.deadline)).map(r => r.id))}
};

/**
 * @summary Dev demo of GO.gantt.Gantt: SfProjectTask-like records in a store, a finish-to-start scheduler that
 * moves the successors while a bar is dragged, a "server" that answers a move after a delay (or refuses it), a
 * locked task, a lag label in days, a worked Saturday, task and project deadlines, the critical chain, links drawn by dragging, zoom and read-only.
 * @class GO.dev.demo.Gantt
 * @extends Neo.container.Base
 */
class GanttDemo extends Container {
    static config = {
        className: 'GO.dev.demo.Gantt',
        layout   : {ntype: 'vbox', align: 'stretch'},
        cls      : ['go-gap-sm'],
        style    : {padding: '16px'},
        items    : [{
            ntype : 'container',
            flex  : 'none',
            layout: {ntype: 'hbox', align: 'center'},
            cls   : ['go-gap-sm'],
            style : {flexWrap: 'wrap'},
            items : [{
                module : Button,
                ui     : 'secondary',
                text   : 'Toggle readOnly',
                handler: 'up.onToggleReadOnly'
            }, {
                module : Button,
                ui     : 'secondary',
                text   : 'Toggle critical',
                handler: 'up.onToggleCritical'
            }, {
                module   : Button,
                ui       : 'secondary',
                reference: 'refuse',
                text     : 'Server refuses: off',
                handler  : 'up.onToggleRefuse'
            }, {
                module : Button,
                ui     : 'secondary',
                text   : 'Push: rename Backend',
                handler: 'up.onRename'
            }, {
                module : Button,
                ui     : 'secondary',
                text   : 'Toggle lag label',
                handler: 'up.onToggleLagLabel'
            }, ...['day', 'week', 'month'].map(zoom => ({
                module : Button,
                ui     : 'secondary',
                text   : zoom,
                handler: 'up.onZoom'
            })), {
                module   : Component,
                reference: 'output',
                tag      : 'pre',
                cls      : ['go-dev-output'],
                style    : {margin: 0},
                text     : 'Drag a bar: the successors follow; the "server" saves after 600 ms'
            }]
        }, {
            module         : Gantt,
            reference      : 'gantt',
            flex           : 1,
            zoom           : 'day',
            taskFields     : {start: 'start', finish: 'finish'},
            dependencies   : record => record.dependencies.map(d => ({fromId: d.predecessorId, toId: record.id, type: d.type, lag: d.lag})),
            scheduler      : {preview: cascade, analyse},
            canEditTask    : record => record.id !== 4,
            deadlines      : record => record.deadline || null,
            projectDeadline: day(25),
            // a holiday on the second Thursday, the second Saturday is worked
            nonWorking     : {days: [0, 6], dates: [dayKey(10)], workingDates: [dayKey(12)]},
            lagLabel       : lagInDays,
            listeners      : {taskMove: 'up.onTaskMove', taskResize: 'up.onTaskMove', linkCreate: 'up.onLinkCreate', linkRemove: 'up.onLinkRemove', taskOpen: 'up.onTaskOpen', taskSelect: 'up.onTaskSelect'}
        }]
    }

    /** True: the "server" refuses the next changes */
    #refuse = false

    /**
     * @summary Feeds the gantt a store of the demo records, with a task deadline on Frontend.
     */
    onConstructed() {
        super.onConstructed();

        const store = Neo.create(Store, {
            model: {fields: ['id', 'parentId', 'sortOrder', 'name', 'start', 'finish', 'percentDone', 'isMilestone', 'dependencies', 'deadline'].map(name => ({name}))},
            data : plan.map(r => ({...r, deadline: r.id === 7 ? day(17) : null}))
        });

        this.taskStore = store;
        this.getReference('gantt').tasks = store
    }

    /**
     * @summary Shows a line in the output.
     * @param {String} text
     */
    log(text) {
        this.getReference('output').text = text
    }

    /**
     * @summary The "server" saves a move after a delay with the cascade, as a JMAP push would; or refuses it and
     * the gantt puts the bars back.
     * @param {Object} data {record, start, finish}
     */
    onTaskMove({record, start, finish}) {
        const me    = this,
              gantt = me.getReference('gantt');

        me.log(`taskMove/Resize #${record.id} ${start.toLocaleString()} – ${finish.toLocaleString()}: saving…`);

        setTimeout(() => {
            if (me.isDestroyed) {
                return
            }

            if (me.#refuse) {
                gantt.clearPreview();
                me.log(`#${record.id}: refused by the server, bars back`);
                return
            }

            const moved = cascade([...me.taskStore.items], {id: record.id, start, finish});

            Object.entries(moved).forEach(([id, span]) => me.taskStore.get(Number(id))?.set({
                start : new Date(span.start).toISOString(),
                finish: new Date(span.finish).toISOString()
            }));
            me.log(`#${record.id}: saved, ${Object.keys(moved).length} task(s) changed`)
        }, 600)
    }

    /**
     * @summary The "server" adds a drawn link.
     * @param {Object} data {fromId, toId, to}
     */
    onLinkCreate({fromId, toId, to}) {
        to.set({dependencies: [...to.dependencies, {predecessorId: fromId, type: 'FS', lag: 0}]});
        this.log(`linkCreate ${fromId} → ${toId}: saved`)
    }

    /**
     * @summary The "server" removes a link (Delete on a selected link).
     * @param {Object} data {fromId, toId, to}
     */
    onLinkRemove({fromId, toId, to}) {
        to.set({dependencies: to.dependencies.filter(d => String(d.predecessorId) !== String(fromId))});
        this.log(`linkRemove ${fromId} → ${toId}: saved`)
    }

    /**
     * @summary Shows the opened task.
     * @param {Object} data
     */
    onTaskOpen({record}) {
        this.log(`taskOpen #${record.id} ${record.name}`)
    }

    /**
     * @summary Shows the selected task.
     * @param {Object} data
     */
    onTaskSelect({record}) {
        this.log(`taskSelect ${record ? '#' + record.id + ' ' + record.name : 'none'}`)
    }

    /**
     * @summary A change from elsewhere (a push) updates one row in place.
     */
    onRename() {
        const backend = this.taskStore.get(6);

        backend.set({name: backend.name === 'Backend' ? 'Backend (renamed by a push)' : 'Backend'})
    }

    /**
     * @summary Applies the zoom level named by the button.
     * @param {Object} data
     */
    onZoom({component}) {
        this.getReference('gantt').zoom = component.text
    }

    /**
     * @summary Switches read-only on and off.
     */
    onToggleReadOnly() {
        const gantt = this.getReference('gantt');

        gantt.readOnly = !gantt.readOnly;
        this.log('readOnly: ' + gantt.readOnly)
    }

    /**
     * @summary Shows or hides the critical chain.
     */
    onToggleCritical() {
        const gantt = this.getReference('gantt');

        gantt.showCritical = !gantt.showCritical;
        this.log('showCritical: ' + gantt.showCritical)
    }

    /**
     * @summary Shows the lags in days, or in minutes as neo does.
     */
    onToggleLagLabel() {
        const gantt = this.getReference('gantt');

        gantt.lagLabel = gantt.lagLabel ? null : lagInDays;
        this.log('lagLabel: ' + (gantt.lagLabel ? 'days' : 'default'))
    }

    /**
     * @summary Lets the "server" refuse the next moves.
     */
    onToggleRefuse() {
        this.#refuse = !this.#refuse;
        this.getReference('refuse').text = 'Server refuses: ' + (this.#refuse ? 'on' : 'off')
    }

    /**
     * @summary Releases the demo store.
     * @param {...*} args
     */
    destroy(...args) {
        const store = this.taskStore;

        super.destroy(...args);
        store?.destroy()
    }
}

export default Neo.setupClass(GanttDemo);
