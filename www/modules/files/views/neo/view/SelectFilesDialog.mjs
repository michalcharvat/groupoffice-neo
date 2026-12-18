import Toolbar      from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button       from '../../../../../views/neo/src/button/Button.mjs';
import {t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';
import Window, {headerTools} from '../../../../../views/neo/src/Window.mjs';
import TreePanel    from './TreePanel.mjs';

const t = translator('legacy', 'files');

/**
 * @summary Picks files below a folder with checkboxes (ExtJS GO.email.openFolderTree with
 * GO.files.TreeFilePanel): "E-mail files" of a folder lets the user choose its files first.
 *
 *     const files = await SelectFilesDialog.ask({appName, windowId, folderId: 12})
 *     // [{id, name, path, size, extension}], null when cancelled
 *
 * With `single` it picks one file (ExtJS GO.files.createSelectFileBrowser() / GO.files.SelectFile): checking a file
 * unchecks the others, and there is no "Select all". Without `folderId` the tree starts at the user's roots. Other
 * modules open it through the registry: ModuleRegistry.getConfigs('selectFile')[0]({appName, windowId, folderId?}).
 * @class GO.legacy.files.view.SelectFilesDialog
 * @extends GO.Window
 */
class SelectFilesDialog extends Window {
    static config = {
        className   : 'GO.legacy.files.view.SelectFilesDialog',
        cls         : ['go-files-select-dialog'],
        modal       : true,
        headerConfig: headerTools('maximize', 'close'),
        title       : t('File browser'),
        wrapperStyle: {
            height: 'min(560px, 90vh)',
            width : 'min(440px, 100vw)'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Folder whose files are shown
         * @member {Number|String|null} folderId=null
         */
        folderId: null,
        /**
         * One file: checking a file unchecks the others, no "Select all"
         * @member {Boolean} single=false
         */
        single: false
    }

    /**
     * Checked files once OK was clicked, null otherwise
     * @member {Object[]|null} answer=null
     */
    answer = null
    /**
     * State of the "Select all" toggle
     * @member {Boolean} allChecked=false
     */
    allChecked = false

    /**
     * @summary Builds the toolbar and the file list of the picker.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            items : [{
                module : Button,
                icon   : 'refresh',
                text   : coreT('Refresh'),
                handler: () => me.reload()
            }, {
                module   : Button,
                reference: 'selectAllButton',
                hidden   : me.single,
                icon     : 'done_all',
                text     : coreT('Select all'),
                handler  : () => me.toggleAll()
            }]
        }, {
            ntype: 'container',
            cls  : ['go-scroll'],
            flex : 1,
            items: [{
                module      : TreePanel,
                reference   : 'tree',
                showFiles   : true,
                rootFolderId: me.folderId,
                listeners   : {checkChange: data => me.onCheckChange(data)}
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                text   : coreT('Cancel'),
                handler: () => me.close()
            }, {
                module : Button,
                ui     : 'primary',
                text   : coreT('Ok'),
                handler: () => me.onOk()
            }]
        }]
    }

    /**
     * @summary In `single` mode a checked file unchecks the others.
     * @param {Object} data
     * @param {Object} data.node
     * @param {Boolean} data.checked
     * @protected
     */
    onCheckChange({node, checked}) {
        let me   = this,
            tree = me.getReference('tree');

        me.single && checked && tree.getChecked().filter(other => other.id !== node.id).forEach(other => tree.setChecked(other.id, false))
    }

    reload() {
        this.allChecked = false;
        this.getReference('tree').reload().catch(e => console.error('SelectFilesDialog', e))
    }

    /**
     * Checks or unchecks every loaded file (ExtJS: cascade over the loaded nodes)
     */
    toggleAll() {
        let me   = this,
            tree = me.getReference('tree');

        me.allChecked = !me.allChecked;

        [...tree.nodes.values()].filter(node => node.check !== undefined).forEach(node => tree.setChecked(node.id, me.allChecked))
    }

    onOk() {
        let me = this;

        me.answer = me.getReference('tree').getChecked().filter(node => node.fileId).map(node => ({
            id       : node.fileId,
            name     : node.text,
            path     : node.path,
            size     : node.size,
            extension: node.extension
        }));

        me.close()
    }

    /**
     * @param {Object} config appName, windowId, folderId
     * @returns {Promise<Object[]|null>} the checked files, null when cancelled
     */
    static ask(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(SelectFilesDialog, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }
}

export default Neo.setupClass(SelectFilesDialog);
