import Plugin    from '../../node_modules/neo.mjs/src/plugin/Base.mjs';
import EmojiMenu from '../menu/EmojiMenu.mjs';

/**
 * @summary Emoji button for GO.form.HtmlEditor (ExtJS go.form.HtmlEditor.emojiPlugin).
 *
 * Adds an "Emoji" button to the toolbar; it opens GO.menu.EmojiMenu below itself and inserts
 * the picked emoji at the caret (insertText(), which restores the caret the click left).
 *
 *     {module: HtmlEditor, name: 'body', plugins: [{module: HtmlEditorEmojiPlugin}]}
 *
 * @class GO.form.HtmlEditorEmojiPlugin
 * @extends Neo.plugin.Base
 */
class HtmlEditorEmojiPlugin extends Plugin {
    static config = {
        className: 'GO.form.HtmlEditorEmojiPlugin',
        ntype    : 'plugin-go-htmleditoremoji',
        /**
         * Toolbar position of the button, null: at the end
         * @member {Number|null} btnIndex=null
         */
        btnIndex: null
    }

    /**
     * @summary Adds the button to the owner's toolbar and listens to its clicks.
     */
    onOwnerConstructed() {
        super.onOwnerConstructed();

        let me      = this,
            {owner} = me,
            toolbar = [...owner.toolbar];

        if (!toolbar.includes('emoji')) {
            toolbar.splice(me.btnIndex ?? toolbar.length, 0, 'emoji');
            owner.toolbar = toolbar;
            owner.renderToolbar()
        }

        owner.addDomListeners({click: me.onEmojiClick, delegate: '.go-htmleditor-emoji', scope: me})
    }

    /**
     * @summary Opens the emoji menu below the button.
     */
    onEmojiClick() {
        let {owner} = this;

        if (owner.readOnly || owner.disabled) {
            return
        }

        EmojiMenu.showAt({
            appName  : owner.appName,
            windowId : owner.windowId,
            target   : owner.id + '__emoji',
            listeners: {emojiSelect: ({emoji}) => owner.insertText(emoji)}
        })
    }
}

export default Neo.setupClass(HtmlEditorEmojiPlugin);
