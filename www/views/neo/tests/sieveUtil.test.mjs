// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

// without loaded language files t() returns the English key
const u = await import('../../../modules/sieve/views/neo/util.mjs');

describe('sieve util: the texts of the rule dialog (ExtJS CriteriumGrid / ActionCreatorDialog)', () => {
    it('criteriumText(): header tests per header, operator and "not"', () => {
        const h = (arg1, type, not = false) => u.criteriumText({test: 'header', arg1, type, not, arg2: 'x'});

        assert.equal(h('Subject', 'contains'), 'Subject contains x');
        assert.equal(h('Subject', 'contains', true), "Subject doesn't contain x");
        assert.equal(h('From', 'is'), 'From equals x');
        assert.equal(h('To', 'matches', '1'), "To doesn't match x");
        // "0" and "false" from the server are not "not"
        assert.equal(h('From', 'contains', '0'), 'Sender contains x');
        assert.equal(h('To', 'is', 'false'), 'To equals x');
        assert.equal(h('X-Custom', 'is'), 'Mailheader: X-Custom is x');
        assert.equal(h('X-Custom', 'contains', true), "Mailheader: X-Custom doesn't contain x");
        assert.equal(h('X-Spam-Flag', 'contains'), 'Marked as spam');
        assert.equal(h('Subject', 'regex'), 'Error while displaying test line')
    });

    it('criteriumText(): body, exists, size, current date, all mail and unknown tests', () => {
        assert.equal(u.criteriumText({test: 'body', type: 'contains', arg: 'y'}), 'Body contains y');
        assert.equal(u.criteriumText({test: 'body', type: 'contains', arg: 'y', not: true}), "Body doesn't contain y");
        assert.equal(u.criteriumText({test: 'body', type: 'matches', arg: 'y*'}), 'Body matches y*');
        assert.equal(u.criteriumText({test: 'body', type: 'matches', not: true}), "Body doesn't match ");
        assert.equal(u.criteriumText({test: 'exists', arg: 'Subject'}), 'Subject exists');
        assert.equal(u.criteriumText({test: 'exists', arg: 'From', not: true}), "Sender doesn't exist");
        assert.equal(u.criteriumText({test: 'exists', arg: 'List-Unsubscribe'}), 'Is from mailing list');
        assert.equal(u.criteriumText({test: 'exists', arg: 'X-Foo', not: true}), "Mailheader: X-Foo doesn't exist");
        assert.equal(u.criteriumText({test: 'size', type: 'under', arg: '10K'}), 'Size is smaller than 10K');
        assert.equal(u.criteriumText({test: 'size', type: 'over', arg: '1M'}), 'Size is bigger than 1M');
        assert.equal(u.criteriumText({test: 'currentdate', type: 'value-le', arg: '2026-12-18'}), 'Current Date before 2026-12-18');
        assert.equal(u.criteriumText({test: 'currentdate', type: 'odd'}), 'Current Date odd ');
        assert.equal(u.criteriumText({test: 'true'}), 'all incoming emails');
        assert.equal(u.criteriumText({test: 'envelope'}), 'Error while displaying test line')
    });

    it('actionText(): every action type, vacation with and without addresses', () => {
        assert.equal(u.actionText({type: 'addflag', target: '\\Seen'}), 'Mark message as read');
        assert.equal(u.actionText({type: 'set_read'}), 'Mark message as read');
        assert.equal(u.actionText({type: 'fileinto', target: 'Archive'}), 'Move email to the folder: Archive');
        assert.equal(u.actionText({type: 'fileinto_copy', target: 'Archive'}), 'Copy email to the folder: Archive');
        assert.equal(u.actionText({type: 'redirect', target: 'a@b.test'}), 'Redirect to: a@b.test');
        assert.equal(u.actionText({type: 'redirect_copy', target: 'a@b.test'}), 'Send a copy to: a@b.test');
        assert.equal(u.actionText({type: 'reject', target: 'no'}), 'Reject with message: "no"');
        assert.equal(u.actionText({type: 'vacation', days: 3, reason: 'away', addresses: ['a@b.test', 'c@b.test']}),
            'Reply every 3 day(s). Autoreply is active for: a@b.test, c@b.test. Message: "away"');
        assert.equal(u.actionText({type: 'vacation'}), 'Reply every 7 day(s). Message: ""');
        assert.equal(u.actionText({type: 'discard'}), 'Discard');
        assert.equal(u.actionText({type: 'stop'}), 'Stop');
        assert.equal(u.actionText({type: 'keep'}), 'Error while displaying test line')
    });

    it('isSpamRule(): X-Spam-Flag or Subject contains "spam", nothing else', () => {
        assert.equal(u.isSpamRule([{test: 'header', type: 'contains', arg1: 'X-Spam-Flag', arg2: 'YES'}]), true);
        assert.equal(u.isSpamRule([{test: 'true'}, {test: 'header', type: 'contains', arg1: 'Subject', arg2: 'spam'}]), true);
        assert.equal(u.isSpamRule([{test: 'header', type: 'contains', arg1: 'Subject', arg2: 'ham'}]), false);
        assert.equal(u.isSpamRule([{test: 'header', type: 'is', arg1: 'X-Spam-Flag', arg2: 'YES'}]), false);
        assert.equal(u.isSpamRule([]), false)
    });

    it('fullCriterium() / fullAction() fill every key the server reads and keep the given ones', () => {
        assert.deepEqual(u.fullCriterium({test: 'true'}), {test: 'true', not: false, type: '', arg: '', arg1: '', arg2: '', part: ''});
        assert.deepEqual(u.fullAction({type: 'stop'}), {type: 'stop', target: '', days: '', reason: '', addresses: '', subject: null})
    });

    it('the option lists of the dialogs: ids of the ExtJS stores', () => {
        const ids = list => list.map(o => o.id).join();

        assert.equal(ids(u.criteriumFields()), 'Subject,From,To,size,body,X-Spam-Flag,List-Unsubscribe,currentdate,custom');
        assert.equal(ids(u.headerOperators()), 'contains,notcontains,is,notis,matches,notmatches,exists,notexists');
        assert.equal(ids(u.bodyOperators()), 'contains,notcontains,matches,notmatches');
        assert.equal(ids(u.dateOperators()), 'value-le,is,value-ge');
        assert.equal(ids(u.sizeOperators()), 'under,over');
        assert.equal(ids(u.sizeUnits()), 'B,K,M,G');
        assert.equal(ids(u.actionTypes()), 'set_read,fileinto,fileinto_copy,redirect_copy,redirect,vacation,reject,discard,stop')
    })
});
