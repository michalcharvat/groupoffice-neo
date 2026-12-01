import Plugin from '../../node_modules/neo.mjs/src/plugin/Base.mjs';
import client from '../jmap/Client.mjs';

/**
 * @summary "@name" mentions for GO.form.HtmlEditor, port of GOUI HtmlFieldMentionPlugin.
 *
 * Adds a "Mention user" button to the toolbar. Typing "@" after a space (or the button)
 * shows suggestions at the caret; arrow keys, Enter / Tab or a click pick one, Escape
 * closes them. The pick replaces "@typed" with "@" + value.
 *
 *     {module: HtmlEditor, name: 'text', plugins: [{module: HtmlEditorMentionPlugin}]}
 *
 * The main thread editor (GO.main.addon.HtmlEditor) watches the caret and owns the
 * suggestion list; this plugin only answers its "mentionQuery" events with provider().
 * The default provider suggests users and inserts their username, which the comments
 * module turns into a notification (Comment::findMentions()).
 *
 * A suggestion may carry "insert", the text put after "@" instead of its value. Every
 * pick fires "mentionPick" {component, id: value, name: display} on the editor; with
 * userIdProvider (chat) that is the user id while the text shows "@Display Name".
 */
class HtmlEditorMentionPlugin extends Plugin {
    static config = {
        className: 'GO.form.HtmlEditorMentionPlugin',
        ntype    : 'plugin-go-htmleditormention',
        /**
         * Toolbar position of the button, null: at the end
         * @member {Number|null} btnIndex=null
         */
        btnIndex: null,
        /**
         * Suggestions
         * @member {Number} limit=10
         */
        limit: 10,
        /**
         * (text, limit) => Promise<[{value, display, sub?, insert?}]>, null: users (value = username)
         * @member {Function|null} provider=null
         */
        provider: null
    }

    /** bumped per query: only the latest answer is shown */
    generation = 0

    /**
     * @summary Adds the toolbar button and listens to the editor's mention queries and picks.
     */
    onOwnerConstructed() {
        super.onOwnerConstructed();

        let me      = this,
            {owner} = me,
            toolbar = [...owner.toolbar];

        owner.mentionPlugin = me;

        if (!toolbar.includes('mention')) {
            toolbar.splice(me.btnIndex ?? toolbar.length, 0, 'mention');
            owner.toolbar = toolbar;
            owner.renderToolbar()
        }

        owner.addDomListeners({mentionPick: me.onMentionPick, mentionQuery: me.onMentionQuery, scope: me})
    }

    /**
     * Users whose name, username or e-mail matches
     * @param {String} text
     * @param {Number} limit
     * @returns {Promise<Object[]>}
     */
    static async userProvider(text, limit) {
        const {list} = await client.queryGet('Principal', {
            filter    : {entity: 'User', text},
            sort      : [{property: 'name'}],
            limit,
            properties: ['id', 'name', 'description']
        });

        // a user's Principal.description is the username; the server finds "@name" with
        // letters, digits, "_", "-" and inner dots only (e-mail usernames can't be mentioned)
        return list.filter(p => /^[\w-]+(\.[\w-]+)*$/.test(p.description || '')).map(p => ({value: p.description, display: p.name, sub: '@' + p.description}))
    }

    /**
     * @summary Users whose name matches, value = user id, the display name inserted (chat stores mentions by id).
     * @param {String} text
     * @param {Number} limit
     * @returns {Promise<Object[]>}
     */
    static async userIdProvider(text, limit) {
        const {list} = await client.queryGet('Principal', {
            filter    : {entity: 'User', text},
            sort      : [{property: 'name'}],
            limit,
            properties: ['id', 'name', 'description']
        });

        return list.map(p => ({value: p.id, display: p.name, insert: p.name, sub: p.description || null}))
    }

    /**
     * @summary Fires "mentionPick" {component, id, name} on the editor for a picked suggestion.
     * @param {Object} data
     * @param {String} data.id the editor
     * @param {String} data.value
     * @param {String|null} data.display
     */
    onMentionPick({id, value, display}) {
        let {owner} = this;

        id === owner.id && owner.fire('mentionPick', {component: owner, id: value, name: display ?? value})
    }

    /**
     * @summary Answers a mention query with the matching users.
     * @param {Object} data
     * @param {String} data.id
     * @param {String} data.query the text after "@"
     * @param {Number} data.request returned with the answer
     */
    async onMentionQuery({id, query, request}) {
        let me         = this,
            {owner}    = me,
            windowId   = owner.editorWindowId,
            generation = ++me.generation,
            failed     = false,
            items;

        if (id !== owner.id || !windowId) {
            return
        }

        try {
            items = await (me.provider || HtmlEditorMentionPlugin.userProvider)(query || '', me.limit)
        } catch (e) {
            console.error('HtmlFieldMentionPlugin', e);
            items  = [];
            failed = true
        }

        if (generation !== me.generation || me.isDestroyed || owner.isDestroyed || owner.editorWindowId !== windowId) {
            return
        }

        owner.addon.showMentions({
            id   : owner.id,
            query,
            request,
            items: items.map(({value, display, sub, insert}) => ({value: String(value), display: display ?? null, sub: sub ?? null, insert: insert ?? null})),
            failed,
            windowId
        }).catch(() => {})
    }
}

export default Neo.setupClass(HtmlEditorMentionPlugin);
