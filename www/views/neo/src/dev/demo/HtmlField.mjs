import Button    from '../../button/Button.mjs';
import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import HtmlEditor from '../../form/HtmlEditor.mjs';
import HtmlFieldMentionPlugin from '../../form/HtmlEditorMentionPlugin.mjs';
import HtmlEditorEmojiPlugin from '../../form/HtmlEditorEmojiPlugin.mjs';
import Toolbar   from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';

const escape = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

/**
 * @summary Dev tab: GO.form.HtmlEditor with get / set value and "@name" mentions
 * (GO.form.HtmlEditorMentionPlugin), and the chat composer mode: no toolbar, Enter
 * submits, mentions by user id, dropped files as attachments
 */
class HtmlFieldDemo extends Container {
    static config = {
        className: 'GO.dev.demo.HtmlField',
        layout   : {ntype: 'vbox', align: 'stretch'},
        cls      : ['go-gap-md'],
        style    : {padding: '16px'}
    }

    /**
     * @summary Builds the demo HTML editor and its value output.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module     : HtmlEditor,
            reference  : 'field',
            name       : 'content',
            labelText  : 'Content',
            placeholder: 'Type something… "@" mentions a user',
            plugins    : [{module: HtmlFieldMentionPlugin}, {module: HtmlEditorEmojiPlugin}],
            flex       : 1,
            value      : '<p>Hello <b>world</b></p><ul><li>one</li><li>two</li></ul>'
        }, {
            module: Toolbar,
            flex  : 'none',
            items : [{
                module : Button,
                text   : 'Get value',
                handler: () => me.onGetValue()
            }, {
                module : Button,
                text   : 'Set value',
                handler: () => me.onSetValue()
            }, {
                module : Button,
                text   : 'Read only',
                handler: () => me.onReadOnly()
            }]
        }, {
            ntype    : 'component',
            reference: 'output',
            flex     : 'none',
            style    : {fontFamily: 'monospace', whiteSpace: 'pre-wrap', minHeight: '3em'},
            html     : ''
        }, {
            module       : HtmlEditor,
            reference    : 'composer',
            name         : 'message',
            compact      : true,
            submitOnEnter: true,
            dropFiles    : true,
            placeholder  : 'Chat composer: Enter sends, Shift+Enter adds a line, "@" mentions, drop files to attach',
            plugins      : [{module: HtmlFieldMentionPlugin, provider: HtmlFieldMentionPlugin.userIdProvider}],
            flex         : 'none',
            listeners    : {
                filesDropped: ({blobs}) => me.log('filesDropped', blobs.map(b => ({blobId: b.blobId || b.id, name: b.name}))),
                mentionPick : ({id, name}) => me.log('mentionPick', {id, name}),
                submit      : ({value}) => {
                    me.log('submit', value);
                    me.getReference('composer').value = ''
                }
            }
        }, {
            ntype    : 'component',
            reference: 'composerLog',
            flex     : 'none',
            style    : {fontFamily: 'monospace', whiteSpace: 'pre-wrap', minHeight: '3em'},
            html     : ''
        }]
    }

    /**
     * @summary Shows a composer event in the log below it, newest first.
     * @param {String} event
     * @param {*} data
     */
    log(event, data) {
        const log = this.getReference('composerLog');
        log.html = escape(event + ' ' + JSON.stringify(data)) + '\n' + log.html
    }

    async onGetValue() {
        const value = await this.getReference('field').flush();
        this.getReference('output').html = escape(value) || '<i>(empty)</i>'
    }

    onSetValue() {
        this.getReference('field').value = '<h3>Set from the worker</h3><p>at ' + new Date().toLocaleTimeString() + ' <img src="x" onerror="console.warn(\'HTMLFIELD-XSS\')"></p>'
    }

    onReadOnly() {
        const field = this.getReference('field');
        field.readOnly = !field.readOnly
    }
}

export default Neo.setupClass(HtmlFieldDemo);
