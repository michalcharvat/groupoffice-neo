import Button       from '../../button/Button.mjs';
import Container    from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import List         from '../../list/MessageList.mjs';
import {escapeHtml} from '../../Format.mjs';
import Page, {code, output, p} from './Page.mjs';

const TOTAL   = 300,
      PAGE    = 50,
      AUTHORS = ['Anna', 'Bert', 'Carla'],
      // the demo's "last read" row: the "New" separator goes above the next one
      LAST_READ = TOTAL - 8;

/**
 * @summary A fake message of the demo channel: ids 1..TOTAL, the author changes every few rows.
 * @param {Number} id
 * @returns {Object}
 */
function message(id) {
    return {id, author: AUTHORS[Math.floor(id / 3) % AUTHORS.length], text: `Message ${id}` + (id % 7 ? '' : ' with a longer text that wraps onto a second line in a narrow window')}
}

/**
 * @summary The page before `before` (exclusive), oldest first, after a delay like a server.
 * @param {Number} before
 * @returns {Promise<Object[]>}
 */
function loadPage(before) {
    const ids = [];

    for (let id = Math.max(1, before - PAGE); id < before; id++) {
        ids.push(id)
    }

    return new Promise(resolve => setTimeout(() => resolve(ids.map(message)), 400))
}

/**
 * @summary Row html: the author only above the first row of a run (it changes when older rows are prepended),
 * the "New" separator, a chip and a button with data-* for rowClick.
 * @param {Object} row
 * @param {Object|null} previous
 * @returns {String}
 */
function renderRow(row, previous) {
    if (row.separator) {
        return '<div class="go-dev-msg-new">New</div>'
    }

    const head = previous && !previous.separator && previous.author === row.author ? '' : `<b>${escapeHtml(row.author)}</b><br>`;

    return `<div class="go-dev-msg">${head}${escapeHtml(row.text)} ` +
        `<span class="go-dev-msg-chip" data-entity="Contact" data-entity-id="${row.id}">#${row.id}</span> ` +
        `<button type="button" class="go-dev-msg-btn" data-action="react">👍</button></div>`
}

/**
 * @summary Dev demo of GO.list.MessageList: a fake channel of 300 messages, loaded 50 at a time from the bottom.
 * @class GO.dev.demo.MessageList
 * @extends GO.dev.demo.Page
 */
class MessageListDemo extends Page {
    static config = {
        /**
         * @member {String} className='GO.dev.demo.MessageList'
         * @protected
         */
        className: 'GO.dev.demo.MessageList',
        heading  : 'Message list'
    }

    /**
     * Id of the next live message
     * @member {Number} nextId=TOTAL+1
     * @protected
     */
    nextId = TOTAL + 1

    /**
     * @summary The list, buttons for live and own messages, and the rowClick log.
     * @returns {Object[]}
     */
    pageItems() {
        let me = this;

        const button = (text, handler) => ({module: Button, ui: 'secondary', text, handler});

        return [
            p('GO.list.MessageList: newest at the bottom, scroll to the top to load 50 older messages (400 ms delay) with the position kept. "Receive" appends a message: the list follows only when you are at the bottom. "Send own" always scrolls down. "Open at New" reloads the channel at the "New" separator. Click a chip or 👍 for rowClick.'),
            {
                module: Container,
                layout: {ntype: 'hbox', align: 'center', wrap: 'wrap'},
                cls   : ['go-gap-sm'],
                items : [
                    button('Receive', () => me.list.appendRows([message(me.nextId++)])),
                    button('Send own', () => me.list.appendRows([{...message(me.nextId++), author: 'Me'}], {forceBottom: true})),
                    button('Open at New', () => me.open(true)),
                    button('Open at bottom', () => me.open(false)),
                    button('Scroll to New', () => me.list.scrollToRow('new'))
                ]
            },
            {
                module     : List,
                reference  : 'list',
                rowRenderer: renderRow,
                loadOlder  : oldest => loadPage(oldest.id),
                style      : {height: '400px', border: '1px solid var(--fg-border)'},
                listeners  : {rowClick: ({row, target}) => me.log(`rowClick row ${row.id}, target data ${JSON.stringify(target.data)}`)}
            },
            output(),
            code(`{module: MessageList, rowRenderer: (row, previous) => html, loadOlder: oldest => loadPage({before: oldest.createdAt}),
 listeners: {rowClick: ({row, target}) => target.data.action === 'react' && react(row.id)}}

list.setRows(rows, {scrollToId: 'new', hasMoreOlder: total > rows.length});
list.appendRows([message], {forceBottom: message.userId === me});
list.scrollToRow(id);`)
        ]
    }

    /**
     * @summary The list component.
     * @returns {GO.list.MessageList}
     * @protected
     */
    get list() {
        return this.getReference('list')
    }

    /**
     * @summary Loads the last page, at the "New" separator or at the bottom.
     * @param {Boolean} atNew
     * @returns {Promise<void>}
     * @protected
     */
    async open(atNew) {
        let me   = this,
            rows = await loadPage(TOTAL + 1);

        // the page was left while loading
        if (me.isDestroyed || !me.list) {
            return
        }

        me.nextId = TOTAL + 1;

        if (atNew) {
            const index = rows.findIndex(row => row.id > LAST_READ);
            rows.splice(index, 0, {id: 'new', separator: true})
        }

        await me.list.setRows(rows, {scrollToId: atNew ? 'new' : null})
    }

    /**
     * @summary Opens the channel at the "New" separator once the page is there.
     * @protected
     */
    onConstructed() {
        super.onConstructed();
        this.open(true)
    }
}

export default Neo.setupClass(MessageListDemo);
