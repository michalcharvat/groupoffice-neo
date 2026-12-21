// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
// neo's own unit-test globals (no browser): setup.mjs first, then the engine
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Gantt}    = await import('../src/gantt/Gantt.mjs');
const {default: DragZone} = await import('../src/gantt/DragZone.mjs');
const {default: Store}    = await import('../node_modules/neo.mjs/src/data/Store.mjs');

// other test files stub Neo.getComponent when they are imported: the instance tests need neo's own
const getComponent = Neo.getComponent;

const at = d => `2027-03-${String(d).padStart(2, '0')}T08:00:00Z`;

// shaped like SfProjectTask: own field names, links on the successor
const plan = () => [
    {id: 1, parent: null, sort: 1, title: 'Phase', from: at(1), to: at(10), done: 40, deps: []},
    {id: 3, parent: 1, sort: 2, title: 'Build', from: at(3), to: at(6), done: 0, deps: [{predecessorId: 2, type: 'FS', lag: 0}]},
    {id: 2, parent: 1, sort: 1, title: 'Design', from: at(1), to: at(3), done: 100, deps: []},
    {id: 4, parent: null, sort: 2, title: 'Launch', from: at(6), to: at(6), done: 0, milestone: true, deps: [{predecessorId: 3, type: 'XX', lag: 60}]},
    {id: 5, parent: 4, sort: 1, title: 'no start', from: null, to: at(7), deps: []},
    {id: 6, parent: 5, sort: 1, title: 'under no start', from: at(7), to: at(8), deps: []}
];

const taskFields = {parentId: 'parent', sortOrder: 'sort', name: 'title', start: 'from', finish: 'to', percentDone: 'done', isMilestone: 'milestone'};
const dependencies = record => record.deps.map(d => ({fromId: d.predecessorId, toId: record.id, type: d.type, lag: d.lag}));

describe('GO.gantt.Gantt', () => {
    it('projects records into a task tree: parents first, siblings by sortOrder, no row without a start', () => {
        const rows = Gantt.toTaskRows(plan(), taskFields);

        assert.deepEqual(rows.map(r => [r.id, r.parentId]), [['1', null], ['2', '1'], ['3', '1'], ['4', null]]);
        assert.equal(rows[1].percentDone, 100);
        assert.equal(rows.every(r => r.collapsed === false), true);
        assert.equal(+rows[3].endDate, +rows[3].startDate, 'a milestone ends where it starts');
    });

    it('treats a missing parent as a root and leaves a parent cycle out', () => {
        const rows = Gantt.toTaskRows([
            {id: 'a', parentId: 'gone', start: at(1), finish: at(2)},
            {id: 'b', parentId: 'c', start: at(1), finish: at(2)},
            {id: 'c', parentId: 'b', start: at(1), finish: at(2)}
        ]);

        assert.deepEqual(rows.map(r => [r.id, r.parentId]), [['a', null]]);
    });

    it('builds the links between projected tasks only, one per pair, FS for an unknown type', () => {
        const links = Gantt.toLinks(plan(), dependencies, new Set(['1', '2', '3', '4']));

        assert.deepEqual(links.map(l => [l.id, l.type, l.lag]), [['["2","3"]', 'FS', 0], ['["3","4"]', 'FS', 60]]);
    });

    describe('instance', () => {
        let gantt, stub, source, events;

        const make = (config={}) => Neo.create(Gantt, {
            appName : 'test',
            tasks   : source,
            taskFields,
            dependencies,
            timeAxis: {start: '2027-02-20', end: '2027-04-20'},
            ...config
        });

        beforeEach(() => {
            stub = Neo.getComponent;
            Neo.getComponent = getComponent;
            source = Neo.create(Store, {model: {fields: ['id', 'parent', 'sort', 'title', 'from', 'to', 'done', 'milestone', 'deps'].map(name => ({name}))}, data: plan()});
            events = [];
            gantt  = make();
            ['taskMove', 'taskResize', 'linkCreate', 'taskOpen', 'taskSelect'].forEach(name => gantt.on(name, data => events.push([name, data])));
        });

        afterEach(() => {
            gantt.destroy();
            source.destroy();
            Neo.getComponent = stub;
        });

        it('projects the source store into neo\'s task and link stores', () => {
            assert.deepEqual(gantt.store.items.map(r => r.id), ['1', '2', '3', '4']);
            assert.deepEqual(gantt.dependencyStore.items.map(l => [l.fromId, l.toId]), [['2', '3'], ['3', '4']]);
            assert.equal(gantt.getSourceRecord(3).title, 'Build');
        });

        it('updates a changed record in place: same row object, expansion kept', () => {
            const row = gantt.store.get('3');

            gantt.store.collapse('1');
            source.get(3).set({title: 'Build it', to: at(7)});

            assert.equal(gantt.store.get('3'), row, 'no rebuild');
            assert.equal(row.title, 'Build it');
            assert.equal(+row.endDate, Date.parse(at(7)));
            assert.equal(gantt.store.get('1').collapsed, true);
        });

        it('inserts, moves and removes single rows when the structure changes', () => {
            const phase = gantt.store.get('1');

            source.add({id: 7, parent: 1, sort: 0, title: 'Kick-off', from: at(1), to: at(2), deps: []});
            assert.deepEqual(gantt.store.getRawChildren('1').map(n => String(gantt.store.getKey(n))), ['7', '2', '3']);

            source.get(3).set({parent: null, sort: 5});
            assert.deepEqual(gantt.store.getRawChildren('root').map(n => String(gantt.store.getKey(n))), ['1', '4', '3']);

            source.remove(2);
            assert.equal(gantt.store.getRow('2'), undefined);
            assert.equal(gantt.store.get('1'), phase, 'the parent row stays');
            assert.deepEqual(gantt.dependencyStore.items.map(l => l.id), ['["3","4"]']);
        });

        it('another plan with no row in common goes in at once, not record by record', () => {
            let perRow = 0;
            const apply = gantt.applyRows;

            gantt.applyRows = (...args) => {perRow++; return apply.apply(gantt, args)};
            source.data = [11, 12, 13].map((id, i) => ({id, parent: id === 11 ? null : 11, sort: i, title: 'P' + id, from: at(1), to: at(2), deps: []}));

            assert.equal(perRow, 0);
            assert.deepEqual(gantt.store.items.map(r => r.id), ['11', '12', '13']);

            // a push that keeps rows still goes row by row
            source.add({id: 14, parent: 11, sort: 9, title: 'P14', from: at(1), to: at(2), deps: []});
            assert.equal(perRow, 1);
        });

        it('canEditTask false: no drag context, no keyboard or code move, no link from or to the task', () => {
            gantt.destroy();
            gantt = make({canEditTask: record => record.id !== 2});
            gantt.on('taskMove', data => events.push(['taskMove', data]));
            gantt.on('linkCreate', data => events.push(['linkCreate', data]));

            const locked = gantt.store.get('2'),
                  open   = gantt.store.get('3'),
                  zone   = {getLinkTerminal: () => null};

            assert.equal(gantt.getBarDragContext(zone, [], locked), null);
            assert.notEqual(gantt.getBarDragContext(zone, [], open), null);
            assert.equal(gantt.canLinkTasks(locked), false);
            assert.equal(gantt.canLinkTasks(open, locked), false);
            assert.equal(gantt.canLinkTasks(open, gantt.store.get('4')), true);

            const refused = gantt.moveTask(locked, {startDate: new Date(at(2)), endDate: new Date(at(4))}, {source: 'keyboard'});
            assert.equal(refused.status, 'refused');
            assert.equal(gantt.linkTasks({fromId: '2', toId: '3'}).status, 'refused');
            assert.equal(gantt.linkTasks({fromId: '3', toId: '2'}).status, 'refused');
            assert.deepEqual(events, []);
        });

        it('a move fires taskMove with the source record and writes nothing', () => {
            const row = gantt.store.get('3'),
                  result = gantt.moveTask(row, {startDate: new Date(at(4)), endDate: new Date(at(7))}, {source: 'keyboard'});

            assert.equal(result.status, 'pending');
            assert.equal(events[0][0], 'taskMove');
            assert.equal(events[0][1].record, source.get(3));
            assert.equal(+events[0][1].start, Date.parse(at(4)));
            assert.equal(+row.startDate, Date.parse(at(3)), 'the store keeps the stored date');
            assert.deepEqual(gantt.drawnSpans.get('3'), [Date.parse(at(4)), Date.parse(at(7))], 'the bar stays at the proposal');
        });

        it('a resize of the end fires taskResize', () => {
            gantt.moveTask(gantt.store.get('3'), {endDate: new Date(at(8))}, {source: 'resize', resizeEdge: 'end'});

            assert.equal(events[0][0], 'taskResize');
            assert.equal(+events[0][1].finish, Date.parse(at(8)));
            assert.equal(events[0][1].edge, 'end');
        });

        it('a drawn link fires linkCreate and adds no link', () => {
            const result = gantt.linkTasks({fromId: '2', toId: '4'});

            assert.equal(result.status, 'pending');
            assert.deepEqual(events.map(([name, data]) => [name, data.fromId, data.toId]), [['linkCreate', 2, 4]]);
            assert.equal(gantt.dependencyStore.getCount(), 2);
        });

        it('readOnly refuses edits and links; toggling it back allows them again', () => {
            gantt.readOnly = true;
            assert.equal(gantt.barDraggable, false);
            assert.equal(gantt.moveTask(gantt.store.get('3'), {startDate: new Date(at(4)), endDate: new Date(at(7))}).status, 'refused');
            assert.equal(gantt.canLinkTasks(gantt.store.get('2'), gantt.store.get('4')), false);

            gantt.readOnly = false;
            assert.equal(gantt.barDraggable, true);
            assert.equal(gantt.moveTask(gantt.store.get('3'), {startDate: new Date(at(4)), endDate: new Date(at(7))}).status, 'pending');
        });

        it('a drag preview moves a successor before the drop; cancel and a push put it back', () => {
            const calls = [];

            gantt.scheduler = {
                preview: (records, change) => {
                    calls.push(change);
                    // the successor 4 follows the end of 3
                    return {3: {start: change.start, finish: change.finish}, 4: {start: change.finish, finish: change.finish}}
                }
            };

            const zone = Neo.create(DragZone, {appName: 'test', owner: gantt});
            zone.eventRecord = gantt.store.get('3');
            zone.pendingDrop = {startDate: new Date(at(5)), endDate: new Date(at(8))};
            // as dragMove() does after neo has snapped the pointer position
            gantt.previewDrag(zone.eventRecord, zone.pendingDrop.startDate, zone.pendingDrop.endDate);
            gantt.previewDrag(zone.eventRecord, zone.pendingDrop.startDate, zone.pendingDrop.endDate);

            assert.equal(calls.length, 1, 'the same snapped span runs the scheduler once');
            assert.equal(calls[0].id, 3);
            assert.deepEqual(gantt.drawnSpans.get('4'), [Date.parse(at(8)), Date.parse(at(8))]);
            assert.equal(+gantt.store.get('4').startDate, Date.parse(at(6)), 'nothing written');

            gantt.clearPreview();
            assert.equal(gantt.drawnSpans.has('4'), false);
            assert.equal(gantt.drawnSpans.has('3'), false);

            // a drop holds the preview until the source changes
            gantt.moveTask(gantt.store.get('3'), {startDate: new Date(at(5)), endDate: new Date(at(8))}, {source: 'drag'});
            assert.equal(gantt.drawnSpans.has('4'), true);
            source.get(3).set({from: at(5), to: at(8)});
            assert.equal(gantt.drawnSpans.size, 0);
            assert.equal(+gantt.store.get('3').startDate, Date.parse(at(5)));
            zone.destroy();
        });

        it('the drag zone hands each snapped move to the gantt; Escape clears the preview and fires nothing', () => {
            const base     = Object.getPrototypeOf(DragZone.prototype),
                  dragMove = base.dragMove,
                  dragEnd  = base.dragEnd,
                  calls    = [];

            gantt.scheduler = {preview: (records, change) => (calls.push(change), {4: {start: change.finish, finish: change.finish}})};

            const zone = Neo.create(DragZone, {appName: 'test', owner: gantt});

            // neo's part (snapping, proxy) needs a DOM: stand in for it
            base.dragMove = function() {this.pendingDrop = {startDate: new Date(at(5)), endDate: new Date(at(8))}};
            base.dragEnd  = function() {};

            try {
                zone.eventRecord = gantt.store.get('3');
                zone.dragMove({});
                assert.equal(calls.length, 1);
                assert.equal(gantt.drawnSpans.has('4'), true);

                zone.linkSource = gantt.store.get('3');
                zone.dragMove({});
                assert.equal(calls.length, 1, 'a link drag previews nothing');
                zone.linkSource = null;

                zone.dragEnd({cancelled: true});
                assert.equal(gantt.drawnSpans.size, 0);
                assert.deepEqual(events, []);
            } finally {
                base.dragMove = dragMove;
                base.dragEnd  = dragEnd;
                zone.destroy()
            }
        });

        it('analyse(): critical bars only with showCritical, the missed deadline always', () => {
            gantt.destroy();
            gantt = make({scheduler: {analyse: () => ({critical: new Set([3]), deadlineMissed: new Set(['4'])})}});

            const bar = id => gantt.barRenderer({bar: gantt.store.get(id)}, {vdom: {cls: ['neo-timeline-bar']}}).cls;

            assert.deepEqual(bar('3'), ['neo-timeline-bar']);
            assert.deepEqual(bar('4'), ['neo-timeline-bar', 'go-gantt-deadline-missed']);
            gantt.showCritical = true;
            assert.deepEqual(bar('3'), ['neo-timeline-bar', 'go-gantt-critical']);
        });

        it('row markers: the task deadline and the project deadline', () => {
            gantt.deadlines = record => record.id === 3 ? at(9) : null;
            gantt.projectDeadline = at(12);

            assert.deepEqual(gantt.getRowMarkers(gantt.store.get('3')).map(m => [+m.date, m.cls[0]]),
                [[Date.parse(at(9)), 'go-gantt-deadline'], [Date.parse(at(12)), 'go-gantt-project-deadline']]);
            assert.equal(gantt.getRowMarkers(gantt.store.get('2')).length, 1);
        });

        it('a child that moves out of a removed parent keeps its row and its expansion', () => {
            source.add({id: 8, parent: 3, sort: 1, title: 'Sub', from: at(3), to: at(4), deps: []});
            gantt.store.collapse('3');
            const build = gantt.store.get('3') || gantt.store.getRow('3');

            // parent 1 goes; its child 3 (itself a parent, collapsed) becomes a root
            source.get(3).set({parent: null, sort: 0});
            source.remove(1);

            assert.equal(gantt.store.getRow('1'), undefined);
            assert.equal(gantt.store.getRow('3'), build, 'the same row');
            assert.equal(build.collapsed, true);
            assert.ok(gantt.store.getRow('8'));
            // 2 is still in the source: its parent is gone, so it is a root
            assert.deepEqual(gantt.store.getRawChildren('root').map(n => String(gantt.store.getKey(n))), ['3', '2', '4']);
        });

        it('a parentId 0 names task 0 as a string 0 does', () => {
            const rows = Gantt.toTaskRows([
                {id: 0, parentId: null, start: at(1), finish: at(2)},
                {id: 1, parentId: 0, start: at(1), finish: at(2)},
                {id: 2, parentId: '0', start: at(1), finish: at(2)}
            ]);

            assert.deepEqual(rows.map(r => [r.id, r.parentId]), [['0', null], ['1', '0'], ['2', '0']]);
        });

        it('Delete on a link fires linkRemove and keeps the link', () => {
            const removed = [];

            gantt.on('linkRemove', data => removed.push(data));
            const result = gantt.unlinkTasks(gantt.dependencyStore.get('["2","3"]'));

            assert.equal(result.status, 'pending');
            assert.deepEqual(removed.map(data => [data.fromId, data.toId, data.type]), [[2, 3, 'FS']]);
            assert.equal(gantt.dependencyStore.getCount(), 2);
            source.get(3).set({title: 'x'});
            assert.equal(gantt.dependencyStore.getCount(), 2, 'a push does not lose it either');
        });

        it('the L key path refuses a duplicate and a cycle as the pointer does', () => {
            assert.equal(gantt.linkTasks({fromId: '2', toId: '3'}).status, 'refused');
            assert.equal(gantt.linkTasks({fromId: '3', toId: '2'}).status, 'refused');
            assert.deepEqual(events, []);
        });

        it('a title-only edit is no move', () => {
            gantt.moveTask(gantt.store.get('3'), {title: 'B'});
            assert.deepEqual(events, []);
        });

        it('readOnly off restores the caller\'s drag and resize settings', () => {
            gantt.destroy();
            gantt = make({barDraggable: false, resizableBars: false});
            gantt.readOnly = true;
            gantt.readOnly = false;

            assert.equal(gantt.barDraggable, false);
            assert.equal(gantt.resizableBars, false);
        });

        it('a fixed axis range with nonWorking constructs, and nonWorking null restores the weekend', () => {
            gantt.destroy();
            gantt = make({timeAxis: {start: '2027-03-01', end: '2027-03-05'}, nonWorking: {days: [1], dates: ['2027-03-03']}});

            assert.deepEqual([...gantt.timeAxis.nonWorkingDays], [1]);
            assert.equal(+gantt.timeAxis.end - +gantt.timeAxis.start < 10 * 86400000, true, 'the caller\'s range is kept');
            gantt.nonWorking = null;
            assert.deepEqual([...gantt.timeAxis.nonWorkingDays], [0, 6]);
        });

        it('workingDates are not shaded although their weekday or date is non-working', () => {
            const days = () => gantt.timeAxis.getNonWorkingRanges().map(r => [r.key, (r.end - r.start) / 3600000]);

            gantt.destroy();
            // Friday 5 to Monday 15 March 2027
            gantt = make({timeZone: 'UTC', timeAxis: {start: '2027-03-05', end: '2027-03-16'}, nonWorking: {days: [0, 6], dates: ['2027-03-10', '2027-03-11']}});
            assert.deepEqual(days().map(d => d[0]), ['2027-03-06', '2027-03-10', '2027-03-13']);

            // only workingDates change: neo's own observers see no change
            let header = 0;
            const {headerComponent} = gantt.timelineColumn;
            if (headerComponent) {
                const {project} = headerComponent;
                headerComponent.project = (...args) => {header++; return project.apply(headerComponent, args)}
            }
            gantt.nonWorking = {days: [0, 6], dates: ['2027-03-10', '2027-03-11'], workingDates: ['2027-03-06', '2027-03-11']};
            assert.deepEqual(days(), [['2027-03-07', 24], ['2027-03-10', 24], ['2027-03-13', 48]]);
            assert.equal(!headerComponent || header > 0, true, 'the header is drawn again');

            gantt.nonWorking = {days: [0, 6]};
            assert.deepEqual(days().map(d => d[0]), ['2027-03-06', '2027-03-13'], 'left out: none');
            gantt.nonWorking = {days: [0, 6], workingDates: ['2027-03-06']};
            gantt.nonWorking = null;
            assert.deepEqual(days().map(d => d[0]), ['2027-03-06', '2027-03-13'], 'null: neo\'s weekend');
        });

        it('lagLabel gives the text of a lag, a new function draws the links again; without it minutes', () => {
            const layer = gantt.ensureDependencyLayer();

            assert.equal(layer.formatLag(-960, 'minute'), '-960m');

            let drawn = 0;
            const {project} = layer;
            layer.project = (...args) => {drawn++; return project.apply(layer, args)};

            gantt.lagLabel = lag => `${lag / 480} d`;
            assert.equal(layer.formatLag(-960, 'minute'), '-2 d');
            assert.equal(layer.formatLag(0, 'minute'), '', 'no label without a lag');
            gantt.lagLabel = lag => `${lag / 240} d`;
            assert.equal(layer.formatLag(-960, 'minute'), '-4 d');
            gantt.lagLabel = null;
            assert.equal(layer.formatLag(-960, 'minute'), '-960m');
            assert.equal(drawn, 3);

            gantt.destroy();
            gantt = make({lagLabel: () => 'given'});
            assert.equal(gantt.ensureDependencyLayer().formatLag(60), 'given', 'set at construction');
        });

        it('a custom id field: links, events and the preview use the mapped ids', () => {
            const records = [
                {id: 'db-a', uuid: 'a', from: at(1), to: at(2), preds: []},
                {id: 'db-b', uuid: 'b', from: at(2), to: at(3), preds: []}
            ];
            const changes = [];

            gantt.destroy();
            gantt = make({tasks: records, taskFields: {id: 'uuid', start: 'from', finish: 'to'}, dependencies: null,
                scheduler: {preview: (r, change) => (changes.push(change.id), {})}});
            gantt.on('linkCreate', data => events.push(['linkCreate', data]));

            assert.equal(gantt.linkTasks({fromId: 'a', toId: 'b'}).status, 'pending');
            assert.deepEqual([events[0][1].fromId, events[0][1].toId], ['a', 'b']);
            gantt.previewDrag(gantt.store.get('a'), new Date(at(2)), new Date(at(3)));
            assert.deepEqual(changes, ['a']);
        });

        it('the scheduler may move the dragged task itself; a drop that proposed nothing clears the preview', () => {
            const base    = Object.getPrototypeOf(DragZone.prototype),
                  dragEnd = base.dragEnd;

            gantt.scheduler = {preview: (records, change) => ({[change.id]: {start: at(8), finish: at(9)}})};
            gantt.previewDrag(gantt.store.get('3'), new Date(at(6)), new Date(at(7)));
            assert.deepEqual(gantt.drawnSpans.get('3'), [Date.parse(at(8)), Date.parse(at(9))]);

            const zone = Neo.create(DragZone, {appName: 'test', owner: gantt});

            // neo dropped at the stored dates: moveTask() returned null, no proposal
            base.dragEnd = function() {};

            try {
                zone.dragEnd({});
                assert.equal(gantt.drawnSpans.size, 0);
            } finally {
                base.dragEnd = dragEnd;
                zone.destroy()
            }
        });

        it('a double click or Enter fires taskOpen instead of opening neo\'s editor', () => {
            assert.equal(gantt.openEventEditor('2'), null);
            assert.deepEqual(events.map(([name, data]) => [name, data.record.id]), [['taskOpen', 2]]);
        });

        it('neo\'s structural writers refuse: the rows stay the projection of the source', () => {
            assert.equal(gantt.deleteTask('2').status, 'refused');
            assert.equal(gantt.addTask({title: 'extra'}).status, 'refused');
            assert.equal(gantt.indentTask('4').status, 'refused');
            assert.equal(gantt.outdentTask('2').status, 'refused');
            assert.equal(gantt.convertTaskToMilestone({taskIdOrRecord: '2', milestone: true}).status, 'refused');
            assert.equal(gantt.canIndentTask('4'), false);
            assert.deepEqual(gantt.store.items.map(r => r.id), ['1', '2', '3', '4']);
            assert.equal(gantt.dependencyStore.getCount(), 2);
        });

        it('a refused earlier proposal leaves the preview of a later one', () => {
            gantt.moveTask(gantt.store.get('3'), {startDate: new Date(at(4)), endDate: new Date(at(7))}, {source: 'keyboard'});
            gantt.moveTask(gantt.store.get('2'), {startDate: new Date(at(2)), endDate: new Date(at(4))}, {source: 'keyboard'});

            const [first, second] = events.map(([, data]) => data.proposal);

            assert.equal(second, first + 1);
            gantt.clearPreview(first);
            assert.deepEqual(gantt.drawnSpans.get('2'), [Date.parse(at(2)), Date.parse(at(4))], 'the later preview stays');
            gantt.clearPreview(second);
            assert.equal(gantt.drawnSpans.size, 0);
        });

        describe('gestures', () => {
            const base = Object.getPrototypeOf(DragZone.prototype),
                  saved = {dragEnd: base.dragEnd, dragMove: base.dragMove, dragStart: base.dragStart};
            let zone, ends, own;

            beforeEach(() => {
                ends = [];
                // neo's part (snapping, proxy, main thread handshake) needs a DOM: stand in for it
                base.dragEnd  = function(data) {ends.push(!!data?.cancelled); this.initialSnapshot = null};
                base.dragMove = function() {this.pendingDrop = {startDate: new Date(at(5)), endDate: new Date(at(8))}};
                own  = gantt.eventDragZone;
                zone = Neo.create(DragZone, {appName: 'test', owner: gantt});
                gantt.eventDragZone = zone
            });

            afterEach(() => {
                Object.assign(base, saved);
                gantt.eventDragZone === zone && (gantt.eventDragZone = own);
                zone.isDestroyed || zone.destroy()
            });

            it('a load of the source (another plan, same ids) cancels the gesture; a drop after it proposes nothing', () => {
                const generation = gantt.sourceGeneration;

                zone.gestureGeneration = generation;
                zone.initialSnapshot   = {};
                gantt.keyboardLinkSource = {barId: 'x', record: gantt.store.get('2')};
                source.data = plan().map(record => ({...record, title: 'other ' + record.title}));

                assert.equal(gantt.sourceGeneration, generation + 1);
                assert.deepEqual(ends, [true]);
                assert.equal(gantt.keyboardLinkSource, null);

                zone.gestureGeneration = generation;
                zone.initialSnapshot   = {};
                zone.dragEnd({});
                assert.deepEqual(ends, [true, true], 'the late drop ends cancelled');
                assert.deepEqual(events, []);
            });

            it('read-only during a drag cancels it and clears its preview', () => {
                gantt.scheduler = {preview: change => ({})};
                zone.gestureGeneration = gantt.sourceGeneration;
                zone.initialSnapshot   = {};
                zone.eventRecord       = gantt.store.get('3');
                zone.dragMove({});
                assert.equal(gantt.drawnSpans.has('3'), true);

                gantt.readOnly = true;

                assert.deepEqual(ends, [true]);
                assert.equal(gantt.drawnSpans.size, 0);
            });

            it('a released start that settles after a newer one began leaves the newer gesture alone', async () => {
                const answers = [];

                base.dragStart = async function() {
                    await new Promise(resolve => answers.push(resolve));
                    this.initialSnapshot = {};
                };
                zone.eventRecord = gantt.store.get('3');

                const first = zone.dragStart({});
                zone.onDragEnd({});
                const second = zone.dragStart({});

                answers[0]();
                await first;
                assert.deepEqual(ends, [], 'the old start does not end the new gesture');

                answers[1]();
                await second;
                assert.deepEqual(zone.initialSnapshot, {});
            });

            it('a cancelled start that settles keeps the preview of a proposal sent meanwhile', async () => {
                let answer;

                base.dragStart = async function() {
                    await new Promise(resolve => answer = resolve);
                    this.initialSnapshot = {};
                };
                zone.eventRecord = gantt.store.get('3');

                const started = zone.dragStart({});
                zone.onDragEnd({});
                gantt.moveTask(gantt.store.get('2'), {startDate: new Date(at(2)), endDate: new Date(at(4))}, {source: 'keyboard'});
                answer();
                await started;

                assert.deepEqual(ends, [true]);
                assert.deepEqual(gantt.drawnSpans.get('2'), [Date.parse(at(2)), Date.parse(at(4))]);
            });

            it('a zone destroyed during the start: no error, the chart is no longer marked as dragging', async () => {
                let answer;

                base.dragStart = async function() {
                    await new Promise(resolve => answer = resolve);
                    gantt.addCls('neo-is-dragging');
                    throw new Error('zone gone')
                };
                zone.eventRecord = gantt.store.get('3');

                const started = zone.dragStart({});
                zone.destroy();
                answer();
                await started;

                assert.equal(gantt.cls.includes('neo-is-dragging'), false);
            });

            it('a release while the start waits ends the gesture once the start is back, without a preview', async () => {
                let answer;
                const previews = [];

                gantt.scheduler = {preview: (records, change) => (previews.push(change), {})};
                base.dragStart = async function() {
                    await new Promise(resolve => answer = resolve);
                    this.initialSnapshot = {};
                    this.dragMove({})
                };
                zone.eventRecord = gantt.store.get('3');

                const started = zone.dragStart({});

                zone.onDragEnd({});
                answer();
                await started;

                assert.deepEqual(ends, [true]);
                assert.deepEqual(previews, []);
                assert.equal(gantt.drawnSpans.size, 0);
            });
        });

        it('a push on a wide plan reads each parent\'s children once', () => {
            source.data = Array.from({length: 400}, (_, i) => ({id: i + 101, parent: null, sort: i, title: 'T' + i, from: at(1), to: at(2), deps: []}));

            const store = gantt.store,
                  read  = store.getRawChildren;
            let reads = 0;

            store.getRawChildren = function(...args) {reads++; return read.apply(this, args)};

            try {
                source.get(105).set({title: 'changed'});
            } finally {
                store.getRawChildren = read
            }

            assert.equal(reads, 1);
            assert.equal(gantt.store.get('105').title, 'changed');
        });

        it('many new rows beside kept ones go in at once', () => {
            let perRow = 0;
            const apply = gantt.applyRows;

            gantt.applyRows = (...args) => {perRow++; return apply.apply(gantt, args)};
            source.add(Array.from({length: Gantt.maxRowInserts + 1}, (_, i) => ({id: 100 + i, parent: null, sort: 10 + i, title: 'N', from: at(1), to: at(2), deps: []})));

            assert.equal(perRow, 0);
            assert.equal(gantt.store.getCount(), 4 + Gantt.maxRowInserts + 1);
        });

        it('task ids neo reserves or that look like a link key are kept apart', () => {
            assert.equal(Gantt.taskKey('root'), '~root');
            assert.equal(Gantt.taskKey('~a'), '~~a');
            assert.equal(Gantt.taskIdOf(Gantt.taskKey('~a')), '~a');
            assert.equal(Gantt.taskKey(7), '7');

            const links = Gantt.toLinks(
                [{id: 'c', deps: [{fromId: 'a>b', toId: 'c'}]}, {id: 'b>c', deps: [{fromId: 'a', toId: 'b>c'}]}],
                record => record.deps, new Set(['a', 'a>b', 'c', 'b>c']));

            assert.equal(links.length, 2);

            source.data = [
                {id: 'root', parent: null, sort: 1, title: 'Root', from: at(1), to: at(3), deps: []},
                {id: 'x', parent: 'root', sort: 1, title: 'X', from: at(1), to: at(2), deps: [{predecessorId: 'root', type: 'SS', lag: 0}]}
            ];

            assert.deepEqual(gantt.store.items.map(r => [r.id, r.parentId ?? null]), [['~root', null], ['x', '~root']]);
            assert.equal(gantt.getSourceRecord('~root').title, 'Root');
            assert.deepEqual(gantt.dependencyStore.items.map(l => [l.fromId, l.toId]), [['~root', 'x']]);
        });
    });
});
