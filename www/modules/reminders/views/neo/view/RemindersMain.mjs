import Container      from '../../../../../views/neo/node_modules/neo.mjs/src/container/Base.mjs';
import Toolbar        from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button         from '../../../../../views/neo/src/button/Button.mjs';
import GridPanel      from '../../../../../views/neo/src/grid/GridPanel.mjs';
import JsonStore      from '../../../../../views/neo/src/data/JsonStore.mjs';
import client         from '../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError}  from '../../../../../views/neo/src/Notify.mjs';
import ConfirmDialog  from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {decodeEntities, escapeHtml} from '../../../../../views/neo/src/Format.mjs';
import {fmt, t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';
import ReminderDialog from './ReminderDialog.mjs';

const t = translator('legacy', 'reminders');

const text = ({value}) => escapeHtml(value ?? '');

/**
 * @summary Popup reminders (GO.reminders.RemindersGrid): the manual reminders (reminders/reminder/store) with Add,
 * Delete and a double click that opens the reminder dialog.
 */
class RemindersMain extends Container {
    static config = {
        className : 'GO.reminders.view.RemindersMain',
        layout    : {ntype: 'vbox', align: 'stretch'},
        /**
         * Route prefix, set by the shell
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * @summary Builds the toolbar and the reminders grid.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            cls   : ['go-bg-mid', 'go-border-bottom'],
            items : [{
                module   : Button,
                reference: 'addButton',
                icon     : 'add',
                text     : coreT('Add'),
                handler  : () => me.edit(0)
            }, {
                module   : Button,
                reference: 'deleteButton',
                icon     : 'delete',
                text     : coreT('Delete'),
                disabled : true,
                handler  : () => me.deleteSelected()
            }]
        }, {
            module     : GridPanel,
            reference  : 'grid',
            flex       : 1,
            multiSelect: true,
            autoExpandColumn: 'name',
            stateId    : 'reminders-grid',
            emptyText  : coreT('No items to display'),
            emptyIcon  : 'notifications_active',
            store      : {
                module : JsonStore,
                url    : 'reminders/reminder/store',
                // the store action sends its text columns with HTML entities
                toRecord: data => ({...data, name: decodeEntities(data.name ?? ''), time: decodeEntities(data.time ?? '')}),
                // the "time" column is a formatted text: the controller sorts by the timestamp column of that name
                sorters: [{property: 'time', direction: 'ASC'}],
                model  : {fields: ['id', 'name', 'time'].map(name => ({name}))}
            },
            columns: [
                {dataField: 'time', text: t('Time'), width: 200, renderer: text},
                {dataField: 'name', text: coreT('Name'), width: 300, renderer: text}
            ]
        }]
    }

    /**
     * @summary Wires the grid selection and double click, then loads the reminders.
     */
    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        grid.view.selectionModel.on('selectionChange', () => me.updateButtons());
        grid.store.on('load', () => me.updateButtons());
        grid.on('rowDoubleClick', ({record}) => record && me.edit(record.id));

        me.load()
    }

    /**
     * @summary Loads the reminders again
     * @returns {Promise<void>}
     */
    load() {
        return this.getReference('grid').store.load({keepCount: true}).catch(e => this.isDestroyed || notifyError(this, e))
    }

    /**
     * @summary Delete is enabled with a selection.
     */
    updateButtons() {
        this.getReference('deleteButton').disabled = !this.getReference('grid').getSelectedRecords().length
    }

    /**
     * @summary Opens the reminder dialog; the list reloads after each save
     * @param {Number|String} id 0 for a new reminder
     */
    async edit(id) {
        let me = this;

        try {
            const dialog = await ReminderDialog.open({appName: me.appName, windowId: me.windowId, remoteModelId: id});

            dialog.on('save', () => me.isDestroyed || me.load())
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Deletes the selected reminders after a confirmation. One reminders/reminder/delete per reminder: its
     * guard refuses reminders that were not made in this module (events, tasks).
     */
    async deleteSelected() {
        let me       = this,
            selected = me.getReference('grid').getSelectedRecords();

        if (!selected.length) {
            return
        }

        const yes = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            title   : coreT('Confirm delete'),
            message : selected.length === 1
                ? fmt(coreT("Are you sure you want to delete '{item}'?"), {item: selected[0].name})
                : fmt(coreT('Are you sure you want to delete the {count} selected items?'), {count: selected.length})
        });

        if (!yes || me.isDestroyed) {
            return
        }

        try {
            for (const {id} of selected) {
                await client.legacy('reminders/reminder/delete', {id})
            }
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }

        me.isDestroyed || me.load()
    }
}

export default Neo.setupClass(RemindersMain);
