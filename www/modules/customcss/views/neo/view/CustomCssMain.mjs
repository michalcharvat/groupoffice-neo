import FormContainer from '../../../../../views/neo/node_modules/neo.mjs/src/form/Container.mjs';
import TextArea      from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import Toolbar       from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../views/neo/src/button/Button.mjs';
import client        from '../../../../../views/neo/src/jmap/Client.mjs';
import ModuleRegistry from '../../../../../views/neo/src/ModuleRegistry.mjs';
import {notify, notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'customcss');

/**
 * Custom CSS styles and scripts (GO.customcss.MainPanel): the style sheet and script
 * customcss/customcss/data stores in the file storage. The ExtJS page head includes
 * them (CustomcssModule::head()); they target the ExtJS client, so neo does not load them.
 *
 * "Select file" picks a file of public/customcss with the files module's picker
 * (ModuleRegistry selectFile) and inserts its download URL into the CSS at the cursor.
 */
class CustomCssMain extends FormContainer {
    static config = {
        className : 'GO.customcss.view.CustomCssMain',
        baseCls   : ['go-customcss', 'neo-container'],
        layout    : {ntype: 'vbox', align: 'stretch'},
        /**
         * Route prefix, set by the shell
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * Folder public/customcss, from customcss/customcss/data (null without the files module)
     * @member {Number|null} filesFolderId=null
     */
    filesFolderId = null

    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            cls   : ['go-bg-mid', 'go-border-bottom'],
            items : [{
                ntype: 'component',
                cls  : ['go-customcss-title'],
                text : t('name')
            }, '->', {
                module   : Button,
                reference: 'saveButton',
                ui       : 'primary',
                icon     : 'save',
                text     : coreT('Save'),
                disabled : true,
                handler  : () => me.save()
            }, {
                module   : Button,
                reference: 'selectFileButton',
                icon     : 'folder_open',
                text     : t('Select file'),
                // the files module offers the picker; hidden without it, as the classic client failed without it
                hidden   : !ModuleRegistry.getConfigs('selectFile')[0],
                // until load(): the folder id is not known and the loaded CSS would overwrite an inserted URL
                disabled : true,
                handler  : () => me.selectFile()
            }]
        }, {
            ntype : 'container',
            cls   : ['go-customcss-fields'],
            flex  : 1,
            layout: {ntype: 'vbox', align: 'stretch'},
            items : [{
                module       : TextArea,
                name         : 'css',
                labelText    : t('CSS'),
                labelPosition: 'inline',
                flex         : 1,
                spellCheck   : false
            }, {
                module       : TextArea,
                name         : 'javascript',
                labelText    : t('JavaScript'),
                labelPosition: 'inline',
                flex         : 1,
                spellCheck   : false
            }]
        }]
    }

    onConstructed() {
        super.onConstructed();
        this.load()
    }

    /**
     * Reads both files (a request without css / javascript writes nothing)
     * @protected
     */
    async load() {
        let me = this;

        try {
            // GET: a POST saves, and the server allows that only with manage permission
            const {data = {}} = await client.legacy('customcss/customcss/data', {}, {method: 'GET'});

            if (!me.isDestroyed) {
                me.filesFolderId = data.filesFolderId ?? null;
                await me.setValues({css: data.css || '', javascript: data.javascript || ''});
                me.getReference('saveButton').disabled = false;
                me.getReference('selectFileButton').disabled = false
            }
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * Picks a file of public/customcss and inserts its download URL at the cursor of the CSS
     * (ExtJS insertAtCursor; without a known cursor at the end)
     * @protected
     */
    async selectFile() {
        let me   = this,
            file = await ModuleRegistry.getConfigs('selectFile')[0]({
                appName : me.appName,
                windowId: me.windowId,
                folderId: me.filesFolderId,
                title   : t('Select file')
            });

        if (!file || me.isDestroyed) {
            return
        }

        // no security_token: the URL is stored in the style sheet, a session token must not be
        const url   = client.baseUrl + 'index.php?r=files/file/download&id=' + file.id,
              field = await me.getField('css'),
              {selectionStart, selectionEnd} = field && !me.isDestroyed ? await Neo.main.DomAccess.getAttributes({
                  id        : field.getInputElId(),
                  attributes: ['selectionStart', 'selectionEnd'],
                  windowId  : me.windowId
              }) : {};

        if (!field || me.isDestroyed) {
            return
        }

        // the textarea counts a line break as one character: a style sheet saved with CRLF would shift the cursor
        const value = (field.value || '').replace(/\r\n/g, '\n'),
              start = Number.isInteger(selectionStart) ? selectionStart : value.length,
              end   = Number.isInteger(selectionEnd) ? selectionEnd : start;

        field.value = value.slice(0, start) + url + value.slice(end)
    }

    /**
     * Writes both files
     * @protected
     */
    async save() {
        let me     = this,
            button = me.getReference('saveButton');

        button.disabled = true;

        try {
            const values = await me.getValues(),
                  {data = {}} = await client.legacy('customcss/customcss/data', {css: values.css ?? '', javascript: values.javascript ?? ''});

            if (!me.isDestroyed) {
                await me.setValues({css: data.css ?? values.css, javascript: data.javascript ?? values.javascript});
                notify(me, coreT('Saved successfully'))
            }
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            me.isDestroyed || (button.disabled = false)
        }
    }
}

export default Neo.setupClass(CustomCssMain);
