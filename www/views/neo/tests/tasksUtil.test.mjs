// Run from www/views/neo: ../../node_modules/.bin/mocha tests/tasksUtil.test.mjs
// The logic of the tasks module that the grid, the detail, the board and the notification area show: durations, the
// overdue / started state of a date, the status chip, the name caches and the text of a task notification.
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const base = '../../../go/modules/community/tasks/views/neo/',
      {default: client} = await import('../src/jmap/Client.mjs'),
      {userFormat}      = await import('../src/Format.mjs'),
      util              = await import(base + 'util.mjs'),
      {default: taskAlert} = await import(base + 'alerts.mjs');

/** "Y-m-d" of today + days, local */
const ymd = (days = 0) => {
    const d = new Date();

    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
};

describe('tasks util', () => {
    const originalGet = client.get;

    afterEach(() => {
        client.get = originalGet
    });

    it('formatDuration: seconds as h:mm, nothing for none', () => {
        assert.equal(util.formatDuration(5400), '1:30');
        assert.equal(util.formatDuration(36000), '10:00');
        // rounded to the minute
        assert.equal(util.formatDuration(59), '0:01');
        assert.equal(util.formatDuration(0), '');
        assert.equal(util.formatDuration(null), '')
    });

    it('formatTaskDate / toDate: a task date in the user\'s format, its time ignored', () => {
        const saved = userFormat.dateFormat;

        try {
            userFormat.dateFormat = 'd-m-Y';
            assert.equal(util.formatTaskDate('2027-03-05'), '05-03-2027');
            assert.equal(util.formatTaskDate('2027-03-05T23:30:00'), '05-03-2027');
            assert.equal(util.formatTaskDate(null), '');
            assert.equal(util.toDate(null), null)
        } finally {
            userFormat.dateFormat = saved
        }
    });

    it('dateState: overdue red, started green, completed and future plain', () => {
        assert.equal(util.dateState({due: ymd(-1)}), 'go-tasks-danger');
        assert.equal(util.dateState({start: ymd(0)}), 'go-tasks-success');
        assert.equal(util.dateState({start: ymd(-3), due: ymd(2)}), 'go-tasks-success');
        assert.equal(util.dateState({start: ymd(1)}), null);
        // due today is not overdue yet
        assert.equal(util.dateState({due: ymd(0)}), null);
        assert.equal(util.dateState({due: ymd(-5), progress: 'completed'}), null)
    });

    it('progressHtml / progressBarHtml: the status chip and the bar, escaped and capped', () => {
        assert.equal(util.progressHtml('in-progress'), '<span class="go-tasks-status go-tasks-status-in-progress">In progress</span>');
        // a value of another client is shown as it is, escaped
        assert.equal(util.progressHtml('<x>'), '<span class="go-tasks-status go-tasks-status-&lt;x&gt;">&lt;x&gt;</span>');
        assert.equal(util.progressHtml(''), '');
        assert.match(util.progressBarHtml(150), /width:100%/);
        assert.match(util.progressBarHtml(33.2), /title="33%".*width:34%/);
        assert.match(util.progressBarHtml(null), /width:0%/)
    });

    it('progress and priority options in the GOUI order, priority 0 is Normal', () => {
        assert.deepEqual(util.progressOptions().map(o => o.id), ['completed', 'failed', 'in-progress', 'needs-action', 'cancelled']);
        assert.deepEqual(util.priorityOptions(), [{id: 9, name: 'Low'}, {id: 0, name: 'Normal'}, {id: 1, name: 'High'}])
    });

    it('EntityCache: loads only missing ids, once, and remembers unknown ones', async () => {
        const cache = new util.EntityCache('TaskList'),
              asked = [];

        client.get = async (entity, ids) => {
            asked.push([entity, ids]);
            return ids.filter(id => id !== '9').map(id => ({id, name: 'List ' + id}))
        };

        assert.equal(await cache.fetch([1, '2', null, '', 2, 9]), true);
        assert.deepEqual(asked, [['TaskList', ['1', '2', '9']]]);
        assert.equal(cache.get(1).name, 'List 1');
        assert.equal(cache.get('9'), null);
        assert.equal(cache.get(null), null);

        // all known (also the unknown 9): no request
        assert.equal(await cache.fetch(['1', '9']), false);
        assert.equal(asked.length, 1);

        // put(): records loaded elsewhere
        cache.put([{id: 3, name: 'Three'}]);
        assert.equal(cache.get('3').name, 'Three')
    });

    it('fetchTaskNames: users, lists and categories of the tasks; true when something new came', async () => {
        const asked = {};

        client.get = async (entity, ids) => {
            asked[entity] = ids;
            return ids.map(id => ({id, name: entity + ' ' + id}))
        };

        assert.equal(await util.fetchTaskNames([{responsibleUserId: 'u-ftn', createdBy: 'c-ftn', tasklistId: 'l-ftn', categories: ['k-ftn']}]), true);
        assert.deepEqual(asked, {Principal: ['u-ftn', 'c-ftn'], TaskList: ['l-ftn'], TaskCategory: ['k-ftn']});
        assert.equal(util.taskLists.get('l-ftn').name, 'TaskList l-ftn');
        assert.equal(await util.fetchTaskNames([{responsibleUserId: 'u-ftn', tasklistId: 'l-ftn'}]), false);

        // a failing entity doesn't keep the others
        client.get = async entity => {
            if (entity === 'Principal') {
                throw new Error('down')
            }
            return [{id: 'l2-ftn', name: 'L2'}]
        };
        assert.equal(await util.fetchTaskNames([{responsibleUserId: 'x-ftn', tasklistId: 'l2-ftn'}]), true)
    });

    it('hasRight: the module right from the session\'s capabilities', () => {
        const session = client.session;

        try {
            client.session = {capabilities: {'go:community:tasks': {mayChangeCategories: true}}};
            assert.equal(util.hasRight('mayChangeCategories'), true);
            assert.equal(util.hasRight('mayChangeTasklists'), false);
            client.session = null;
            assert.equal(util.hasRight('mayChangeCategories'), false)
        } finally {
            client.session = session
        }
    });
});

describe('tasks notifications (alerts.mjs)', () => {
    const originalGet = client.get;

    afterEach(() => {
        client.get = originalGet
    });

    it('assigned / createdforyou: the time and who did it, escaped', async () => {
        client.get = async (entity, ids) => entity === 'Principal' && ids[0] === '7' ? [{id: '7', name: 'Ann <Admin>'}] : [];

        const assigned = await taskAlert({alert: {entity: 'Task', tag: 'assigned', triggerAt: '2027-01-02T10:00:00Z', data: {assignedBy: '7'}}, message: {}});

        assert.match(assigned.text, /: You were assigned to this task by Ann <Admin>$/);
        assert.match(assigned.html, /by Ann &lt;Admin&gt;$/);
        assert.equal(assigned.snooze, undefined);

        const created = await taskAlert({alert: {entity: 'SupportTicket', tag: 'createdforyou', triggerAt: '2027-01-02T10:00:00Z', data: {createdBy: '8'}}, message: {}});

        // a principal that can't be read
        assert.match(created.text, /: A new task was created in your list by Unknown user$/)
    });

    it('a reminder can be snoozed; alerts of other entities pass unchanged', async () => {
        const reminder = await taskAlert({alert: {entity: 'Task', tag: null, data: {}}, message: {text: 'Due'}});

        assert.equal(reminder.text, 'Due');
        assert.equal(typeof reminder.snooze, 'function');

        const other = {text: 'x'};
        assert.equal(await taskAlert({alert: {entity: 'Note', tag: 'assigned'}, message: other}), other);
        assert.equal(other.snooze, undefined)
    });
});
