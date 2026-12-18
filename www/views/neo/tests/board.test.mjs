// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
// GO.board.Board (coverage card C12): the projection of a source store into columns and the one writer of moves.
// The board in the tasks module through the UI: community/tasks/views/neo/e2e/tasksBoard.spec.mjs (card M03).
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: Store}  = await import('../node_modules/neo.mjs/src/data/Store.mjs'),
      {default: client} = await import('../src/jmap/Client.mjs'),
      {default: Board}  = await import('../src/board/Board.mjs'),
      {default: Card}   = await import('../src/board/Card.mjs');

// JMAP ids are strings: the board looks the source records up by the card's sourceId
// other test files stub Neo.getComponent when they are imported: the instance needs neo's own
const getComponent = Neo.getComponent;

const tick = () => new Promise(resolve => setTimeout(resolve));

const columns = [{key: 'todo', title: 'Todo'}, {key: 'doing', title: 'Doing', color: '#00f'}, {key: 'done', title: 'Done', dropDisabled: true}];

describe('GO.board.Board', () => {
    let board, source, sets, set, stub;

    beforeEach(() => {
        board = source = null;
        stub = Neo.getComponent;
        Neo.getComponent = getComponent;
        set  = client.set;
        sets = [];
        client.set = async (entity, args) => sets.push([entity, args]);

        source = Neo.create(Store, {
            model: {fields: ['id', 'title', 'cols', 'rank', 'locked'].map(name => ({name}))},
            data : [
                {id: '1', title: 'B task', cols: ['todo'], rank: 2},
                {id: '2', title: 'A task', cols: ['todo', 'doing'], rank: 1},
                {id: '3', title: 'Hidden', cols: [], rank: 3},
                {id: '4', title: 'Read only', cols: ['doing'], rank: 4, locked: true},
                {id: '5', title: 'Unknown column', cols: ['archive'], rank: 5}
            ]
        });

        board = Neo.create(Board, {
            appName     : 'test',
            entity      : 'Task',
            boardColumns: columns,
            sourceStore : source,
            columnsOf   : record => record.cols,
            compare     : (a, b) => a.rank - b.rank,
            cardData    : record => ({title: record.title, due: '2026-12-01', overdue: true}),
            canDrag     : record => !record.locked,
            dropPatch   : (record, from, to) => ({cols: record.cols.filter(c => c !== from).concat(to)})
        })
    });

    afterEach(() => {
        try {
            board?.destroy();
            source?.destroy()
        } finally {
            client.set = set;
            Neo.getComponent = stub
        }
    });

    const cards = () => board.store.items.map(card => `${card.sourceId}@${card.status}#${card.order}`).sort();

    it('shows a card per record and column, in compare() order; no column hides it', () => {
        assert.deepEqual(board.columns.map(c => [c.status, c.title, c.color]), [['todo', 'Todo', null], ['doing', 'Doing', '#00f'], ['done', 'Done', null]]);
        assert.deepEqual(cards(), ['1@todo#1', '2@doing#0', '2@todo#0', '4@doing#3']);
        assert.equal(board.store.get('2::doing').title, 'A task');
        assert.equal(board.store.get('2::doing').overdue, true)
    });

    it('follows changes of the source store', () => {
        source.get('3').set({cols: ['done']});
        assert.ok(cards().includes('3@done#2'));

        source.add({id: '6', title: 'New', cols: ['todo'], rank: 0});
        source.fire('load', {items: source.items});
        assert.ok(cards().includes('6@todo#0'))
    });

    it('a hidden board waits for the caller to rebuild it', () => {
        board.hidden = true;
        source.get('3').set({cols: ['todo']});
        assert.equal(cards().some(c => c.startsWith('3@')), false);

        board.hidden = false;
        board.rebuild();
        assert.ok(cards().includes('3@todo#2'))
    });

    it('refuses a move to a closed column, to the same column, of a read-only record or that the caller refuses', () => {
        const record = id => source.get(String(id));

        assert.equal(board.getMovePatch(record(1), 'todo', 'done'), null, 'dropDisabled');
        assert.equal(board.getMovePatch(record(1), 'todo', 'todo'), null);
        assert.equal(board.getMovePatch(record(1), 'todo', 'nope'), null);
        assert.equal(board.getMovePatch(record(4), 'doing', 'todo'), null, 'canDrag false');
        assert.equal(board.getMovePatch(null, 'todo', 'doing'), null);
        assert.deepEqual(board.getMovePatch(record(1), 'todo', 'doing'), {cols: ['doing']});

        board.dropPatch = () => null;
        assert.equal(board.getMovePatch(record(1), 'todo', 'doing'), null);
        assert.equal(board.moveRecord(record(1), 'todo', 'doing'), null);
        assert.ok(cards().includes('1@todo#1'), 'stays')
    });

    it('"Move to column" moves the card at once, keeps its order and sends the patch', async () => {
        const moved = board.moveRecord(source.get('1'), 'todo', 'doing');

        assert.equal(moved.status, 'doing');
        assert.equal(moved.order, 1);
        await tick();
        assert.deepEqual(sets, [['Task', {update: {'1': {cols: ['doing']}}}]])
    });

    it('two cards of one record moved in the same drag become one patch', async () => {
        board.moveCard({key: '2::todo', status: 'done'});
        // the closed column refuses: nothing moved, nothing sent
        await tick();
        assert.deepEqual(sets, []);

        board.dropPatch = (record, from, to) => ({cols: record.cols.filter(c => c !== from).concat(to === 'todo' ? [] : to), [`moved_${from}`]: to});
        board.columnsOf = record => record.cols;
        board.boardColumns = [...columns, {key: 'later', title: 'Later'}];
        board.rebuild();

        board.moveCard({key: '2::todo', status: 'later'});
        board.moveCard({key: '2::doing', status: 'later'});
        await tick();

        assert.equal(sets.length, 1);
        const [[, {update: {'2': patch}}]] = sets;

        // the second move saw the first one's cols
        assert.deepEqual(patch, {cols: ['later', 'later'], moved_todo: 'later', moved_doing: 'later'})
    });

    it('a refused save puts the cards back and fires dropError', async () => {
        const errors = [];

        client.set = async () => { throw new Error('Permission denied') };
        board.on('dropError', ({error}) => errors.push(error.message));

        board.moveRecord(source.get('1'), 'todo', 'doing');
        assert.ok(cards().includes('1@doing#1'));
        await tick();
        await tick();

        assert.deepEqual(errors, ['Permission denied']);
        assert.ok(cards().includes('1@todo#1'))
    });

    it('selection, open and the card menu report the source records', () => {
        const events = [];

        board.on({
            cardSelect: ({records}) => events.push(['select', records.map(r => r.id)]),
            cardOpen  : ({record}) => events.push(['open', record.id]),
            cardMenu  : ({record, column, target}) => events.push(['menu', record.id, column, target])
        });

        // a record in two columns, selected twice, is one source record
        board.fire('selectionChange', {records: [board.store.get('2::todo'), board.store.get('2::doing'), board.store.get('1::todo')]});
        board.activateCard('2::doing');
        board.activateCard(board.store.get('1::todo'));
        board.activateCard('nope');
        board.openCardEditor(board.store.get('nope'));

        // the card's ⋯ button: the menu of its record and column, at the button
        const card = Neo.create(Card, {appName: 'test', board, record: board.store.get('2::doing')});

        try {
            board.openCardEditor(card);
            assert.equal(events.at(-1)[0], 'menu');
            assert.deepEqual(events.at(-1).slice(1), ['2', 'doing', `${card.id}__menu`])
        } finally {
            card.destroy()
        }

        assert.deepEqual(events.slice(0, 3), [['select', ['2', '1']], ['open', '2'], ['open', '1']]);
        assert.equal(board.getDataRecord(null), null)
    });

    it('a card opens its record instead of editing the title', () => {
        const opened = [],
              card   = Neo.create(Card, {appName: 'test', board, record: board.store.get('1::todo')});

        board.on('cardOpen', ({record}) => opened.push(record.id));

        try {
            assert.equal(card.startTitleEdit(), null);
            assert.deepEqual(opened, ['1'])
        } finally {
            card.destroy()
        }
    })
});
