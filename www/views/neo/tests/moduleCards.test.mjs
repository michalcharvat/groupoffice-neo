// Run from www/views/neo: ../../node_modules/.bin/mocha tests/
import assert from 'node:assert/strict';
import {setup} from '../node_modules/neo.mjs/test/playwright/setup.mjs';
import '../node_modules/neo.mjs/src/Neo.mjs';
import '../node_modules/neo.mjs/src/core/_export.mjs';

setup({appConfig: {name: 'test'}});

const {default: client}         = await import('../src/jmap/Client.mjs');
const {default: ModuleRegistry} = await import('../src/ModuleRegistry.mjs');
const {default: Component}      = await import('../node_modules/neo.mjs/src/component/Base.mjs');
const {default: ModuleCards}    = await import('../src/detail/ModuleCards.mjs');

class DemoCard extends Component {
    static config = {className: 'Test.ModuleCards.DemoCard'}
    calls = []
    setEntity(...args) {this.calls.push(args)}
}
Neo.setupClass(DemoCard);

describe('GO.detail.ModuleCards (detailCards)', () => {
    let origSession;

    beforeEach(() => {
        origSession    = client.session;
        client.session = {userId: 1, capabilities: {'go:sf:democards': {mayRead: true}}};
        ModuleRegistry.register({package: 'sf', name: 'democards', capability: 'go:sf:democards',
            detailCards: {Contact: () => Promise.resolve({default: DemoCard})}});
        ModuleRegistry.register({package: 'sf', name: 'secretcards', capability: 'go:sf:secretcards',
            detailCards: {Contact: () => Promise.resolve({default: DemoCard})}});
        ModuleRegistry.register({package: 'sf', name: 'brokencards', capability: 'go:sf:democards',
            detailCards: {Contact: () => Promise.reject(new Error('gone'))}})
    });

    afterEach(() => {
        client.session = origSession;
        ['democards', 'secretcards', 'brokencards'].forEach(n => ModuleRegistry.unregister(n))
    });

    it('adds the accessible modules\' cards for its entity and hands them the entity shown meanwhile', async () => {
        const origError = console.error;
        console.error = () => {};

        try {
            const cards = Neo.create(ModuleCards, {appName: 'test', entityName: 'Contact'});

            cards.setEntity('Contact', '5', {id: '5'});
            await new Promise(r => setTimeout(r, 10));

            // secretcards: no access; brokencards: failed to load
            assert.equal(cards.cards.length, 1);
            assert.deepEqual(cards.cards[0].calls, [['Contact', '5', {id: '5'}]]);

            cards.setEntity(null, null);
            assert.deepEqual(cards.cards[0].calls[1], [null, null, null]);
            cards.destroy()
        } finally {
            console.error = origError
        }
    });

    it('a card that throws does not stop the others and is hidden', async () => {
        class BadCard extends DemoCard {
            static config = {className: 'Test.ModuleCards.BadCard'}
            setEntity() {throw new Error('bad')}
        }
        Neo.setupClass(BadCard);
        ModuleRegistry.unregister('brokencards');
        ModuleRegistry.register({package: 'sf', name: 'brokencards', capability: 'go:sf:democards',
            detailCards: {Contact: () => Promise.resolve({default: BadCard})}});

        const origError = console.error;
        console.error = () => {};

        try {
            const cards = Neo.create(ModuleCards, {appName: 'test', entityName: 'Contact'});

            await new Promise(r => setTimeout(r, 10));
            cards.setEntity('Contact', '7', {id: '7'});

            const [good, bad] = [cards.cards.find(c => !(c instanceof BadCard)), cards.cards.find(c => c instanceof BadCard)];
            assert.deepEqual(good.calls.at(-1), ['Contact', '7', {id: '7'}]);
            assert.equal(bad.hidden, true);
            cards.destroy()
        } finally {
            console.error = origError
        }
    });

    it('adds nothing for another entity', async () => {
        const cards = Neo.create(ModuleCards, {appName: 'test', entityName: 'Note'});

        await new Promise(r => setTimeout(r, 10));
        assert.equal(cards.cards.length, 0);
        cards.destroy()
    })
});
