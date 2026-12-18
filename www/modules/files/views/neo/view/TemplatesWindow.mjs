import Toolbar      from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button       from '../../../../../views/neo/src/button/Button.mjs';
import JsonStore    from '../../../../../views/neo/src/data/JsonStore.mjs';
import {escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import GridPanel    from '../../../../../views/neo/src/grid/GridPanel.mjs';
import {notifyError} from '../../../../../views/neo/src/Notify.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import ConfirmDialog from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import Window, {headerTools} from '../../../../../views/neo/src/Window.mjs';
import {decodeEntities, fileIcon} from '../util.mjs';
import TemplateDialog from './TemplateDialog.mjs';

const t = translator('legacy', 'files');

/**
 * @summary "Manage templates" (ExtJS GO.files.TemplateWindow): the templates the user may write
 * (files/template/store with permissionLevel 30), Add, Delete, double click edits. Fires `change` after a save or
 * delete, so the file browser rebuilds its "New" menu.
 *
 *     Neo.create(TemplatesWindow, {appName, windowId}).on('change', () => …)
 *
 * @class GO.legacy.files.view.TemplatesWindow
 * @extends GO.Window
 */
class TemplatesWindow extends Window {
    static config = {
        /**
         * @member {String} className='GO.legacy.files.view.TemplatesWindow'
         * @protected
         */
        className   : 'GO.legacy.files.view.TemplatesWindow',
        cls         : ['go-files-templates'],
        title       : t('Manage templates'),
        headerConfig: headerTools('close'),
        wrapperStyle: {height: 'min(600px, 90vh)', width: 'min(500px, 100vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        }
    }

    /**
     * @summary Builds the toolbar and the grid of templates.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            items : ['->', {
                module   : Button,
                reference: 'deleteButton',
                icon     : 'delete',
                tooltip  : t('Delete'),
                disabled : true,
                handler  : () => me.deleteSelected()
            }, {
                module : Button,
                icon   : 'add',
                text   : t('Add'),
                ui     : 'primary',
                handler: () => me.edit(0)
            }]
        }, {
            module     : GridPanel,
            reference  : 'grid',
            flex       : 1,
            multiSelect: true,
            store      : {
                module     : JsonStore,
                url        : 'files/template/store',
                baseParams : {permissionLevel: 30},
                keyProperty: 'id',
                defaultSort: {property: 'name', direction: 'ASC'},
                model      : {fields: [{name: 'id'}, {name: 'name', type: 'String'}, {name: 'type', type: 'String'}, {name: 'extension', type: 'String'}]}
            },
            autoExpandColumn: 'name',
            columns: [{
                dataField: 'name',
                text     : t('Name'),
                width    : 200,
                // the store answers HTML encoded names
                renderer : ({record}) => `<i class="go-icon go-files-icon">${fileIcon(record)}</i><span class="go-files-name">${escapeHtml(decodeEntities(record.name))}</span>`
            }, {
                dataField: 'type',
                text     : t('Type'),
                width    : 140,
                sortable : false,
                renderer : ({value}) => escapeHtml(value || '')
            }]
        }]
    }

    /**
     * @summary Wires the grid and loads the templates.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        grid.view.selectionModel.on('selectionChange', () => {
            me.getReference('deleteButton').disabled = !grid.getSelectedRecords().length
        });
        grid.on('rowDoubleClick', ({record}) => record && me.edit(record.id));
        grid.on('deleteKey', () => me.deleteSelected());

        grid.store.load().catch(e => me.isDestroyed || notifyError(me, e))
    }

    /**
     * @summary Opens a template (0: a new one) and reloads after its save.
     * @param {Number|String} templateId
     * @returns {Promise<void>}
     */
    async edit(templateId) {
        let me = this;

        try {
            const dialog = await TemplateDialog.open({appName: me.appName, windowId: me.windowId, templateId});

            if (me.isDestroyed) {
                dialog.close();
                return
            }

            // closing the window (or the files module) closes the editor too
            dialog.registerOwner(me);
            dialog.on('save', () => me.isDestroyed || me.changed())
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Deletes the selected templates after asking (delete_keys with the reload).
     * @returns {Promise<void>}
     */
    async deleteSelected() {
        let me       = this,
            grid     = me.getReference('grid'),
            selected = grid.getSelectedRecords();

        if (!selected.length || !await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : t('Are you sure you want to delete the selected item?')
        }) || me.isDestroyed) {
            return
        }

        try {
            await grid.store.deleteRecords(selected.map(r => r.id));
            me.isDestroyed || me.fire('change')
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Reloads the list and tells the file browser.
     */
    changed() {
        let me = this;

        me.getReference('grid').store.load().catch(e => me.isDestroyed || notifyError(me, e));
        me.fire('change')
    }
}

export default Neo.setupClass(TemplatesWindow);
