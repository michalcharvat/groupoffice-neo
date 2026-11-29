import Button    from '../../button/Button.mjs';
import Container from '../../../node_modules/neo.mjs/src/container/Base.mjs';
import HtmlEditor from '../../form/HtmlEditor.mjs';
import HtmlFieldMentionPlugin from '../../form/HtmlEditorMentionPlugin.mjs';
import HtmlEditorEmojiPlugin from '../../form/HtmlEditorEmojiPlugin.mjs';
import Toolbar   from '../../../node_modules/neo.mjs/src/toolbar/Base.mjs';

const escape = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

/**
 * @summary Dev tab: GO.form.HtmlEditor with get / set value and "@name" mentions
 * (GO.form.HtmlEditorMentionPlugin)
 */
class HtmlFieldDemo extends Container {
    static config = {
        className: 'GO.dev.demo.HtmlField',
        layout   : {ntype: 'vbox', align: 'stretch'},
        style    : {padding: '16px', gap: '12px'}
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
        }]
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
