import Toolbar            from '../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import TextField          from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import Button             from '../../../../../views/neo/src/button/Button.mjs';
import TabbedFormDialog   from '../../../../../views/neo/src/dialog/TabbedFormDialog.mjs';
import DateTimeField      from '../../../../../views/neo/src/form/DateTimeField.mjs';
import HtmlEditor         from '../../../../../views/neo/src/form/HtmlEditor.mjs';
import SelectField        from '../../../../../views/neo/src/form/SelectField.mjs';
import EntitySelectDialog from '../../../../../views/neo/src/form/multiselect/Window.mjs';
import GridPanel          from '../../../../../views/neo/src/grid/GridPanel.mjs';
import JsonStore          from '../../../../../views/neo/src/data/JsonStore.mjs';
import client             from '../../../../../views/neo/src/jmap/Client.mjs';
import ConfirmDialog      from '../../../../../views/neo/src/view/ConfirmDialog.mjs';
import {notifyError}      from '../../../../../views/neo/src/Notify.mjs';
import {escapeHtml, userFormat} from '../../../../../views/neo/src/Format.mjs';
import {toIsoAt, userDateToYmd, userTimeToHi} from '../../../../../views/neo/src/DateUtil.mjs';
import {fmt, t as coreT, translator} from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'reminders');

/** Snooze times of the classic combo, in seconds */
const SNOOZE = [[300, 5, 'Minutes'], [600, 10, 'Minutes'], [1200, 20, 'Minutes'], [1800, 30, 'Minutes'],
    [3600, 1, 'Hour'], [7200, 2, 'Hours'], [10800, 3, 'Hours'], [14400, 4, 'Hours'], [86400, 1, 'Day'],
    ...[2, 3, 4, 5, 6, 7].map(days => [days * 86400, days, 'Days'])];

/**
 * @summary A popup reminder (GO.reminders.ReminderDialog, reminders/reminder/load|submit): name, time, snooze time and
 * text, and a "Users" tab with the users it pops up for (reminders/reminder/reminderUsers adds users and the members
 * of groups, and deletes them, at once like classic). The Users tab opens after the first save of a new reminder.
 *
 *     ReminderDialog.open({appName, windowId, remoteModelId: id}) // 0: a new reminder; → the dialog, after loading
 */
class ReminderDialog extends TabbedFormDialog {
    static config = {
        className        : 'GO.reminders.view.ReminderDialog',
        title            : t('Popup reminder'),
        generalHeader    : {text: coreT('Properties')},
        wrapperStyle     : {height: 'min(560px, 90vh)', left: 'calc(50vw - 350px)', top: 'max(5vh, calc(50vh - 280px))', width: 'min(700px, 100vw)'},
        formControllerUrl: 'reminders/reminder'
    }

    /**
     * @summary Opens the dialog; a new reminder starts now with a snooze time of 2 hours (classic defaults)
     * @param {Object} config appName, windowId, remoteModelId
     * @returns {Promise<ReminderDialog>}
     */
    static open(config={}) {
        return super.open(config.remoteModelId ? config : {
            ...config,
            // the user's wall time now, "Y-m-dTH:i"
            values: {time: toIsoAt(Date.now()).slice(0, 16), snooze_time: 7200, ...config.values}
        })
    }

    /**
     * @summary The fields of a loaded reminder: the controller sends date and time in the user's formats
     * @param {Object} data
     * @returns {Object}
     */
    static loadValues(data) {
        const ymd = userDateToYmd(data.date, userFormat.dateFormat),
              hi  = userTimeToHi(data.time);

        return {
            name       : data.name || '',
            time       : ymd ? ymd + 'T' + (hi || '00:00') : null,
            snooze_time: +data.snooze_time || 7200,
            text       : data.text || '',
            // no field: sent back on save, the controller clears the link of a submit without it
            link       : data.link || ''
        }
    }

    /**
     * @summary Name, time, snooze time and text (the Properties tab)
     * @returns {Object[]}
     */
    createFormItems() {
        return [{
            module       : TextField,
            name         : 'name',
            labelText    : coreT('Name'),
            labelPosition: 'inline',
            flex         : 'none',
            required     : true,
            maxLength    : 100
        }, {
            module      : DateTimeField,
            name        : 'time',
            labelText   : t('Time'),
            flex        : 'none',
            required    : true,
            // the controller reads date and time in the user's time zone
            withTimeZone: false
        }, {
            module   : SelectField,
            name     : 'snooze_time',
            labelText: t('Snooze time'),
            flex     : 'none',
            options  : SNOOZE.map(([value, count, unit]) => ({value, text: count + ' ' + coreT(unit)}))
        }, {
            module   : HtmlEditor,
            name     : 'text',
            labelText: t('Text'),
            flex     : 1
        }]
    }

    /**
     * @summary Adds the Users tab, disabled until the reminder is saved
     */
    onConstructed() {
        let me     = this,
            result = super.onConstructed();

        me.usersCard = me.addCard({
            header: {text: coreT('Users')},
            items : [{
                module: Toolbar,
                flex  : 'none',
                items : [{
                    module   : Button,
                    reference: 'deleteUsersButton',
                    icon     : 'delete',
                    text     : coreT('Delete'),
                    disabled : true,
                    handler  : () => me.deleteUsers()
                }, {
                    module : Button,
                    icon   : 'add',
                    text   : t('Add users'),
                    handler: () => me.addPrincipals('Principal', {entity: 'User'}, 'add_users', t('Add users'))
                }, {
                    module : Button,
                    icon   : 'add',
                    text   : t('Add user groups'),
                    handler: () => me.addPrincipals('Group', {hideUsers: true}, 'add_groups', t('Add user groups'))
                }]
            }, {
                module     : GridPanel,
                reference  : 'usersGrid',
                flex       : 1,
                multiSelect: true,
                // created in a hidden card, where a flex column gets no width: the width is its minimum
                autoExpandColumn: 'name',
                emptyText  : coreT('No items to display'),
                store      : {
                    module    : JsonStore,
                    url       : 'reminders/reminder/reminderUsers',
                    // the action lists every user at once
                    pageSize  : 0,
                    remoteSort: false,
                    baseParams: {reminder_id: me.remoteModelId || 0},
                    model     : {fields: [{name: 'id'}, {name: 'name'}]}
                },
                columns: [{dataField: 'name', text: coreT('Name'), width: 300, renderer: ({value}) => escapeHtml(value ?? '')}]
            }]
        });

        const grid = me.getReference('usersGrid');

        grid.view.selectionModel.on('selectionChange', () => {
            me.getReference('deleteUsersButton').disabled = !grid.getSelectedRecords().length
        });

        me.setCardDisabled(me.usersCard, !me.remoteModelId);
        me.remoteModelId && me.loadUsers();

        return result
    }

    /**
     * @summary Loads the users of the reminder; `params` adds or deletes some first
     * @param {Object} [params] add_users, add_groups or delete_keys
     * @returns {Promise<void>}
     */
    async loadUsers(params) {
        let me    = this,
            store = me.getReference('usersGrid').store;

        store.baseParams = {...store.baseParams, reminder_id: me.remoteModelId};

        try {
            params?.delete_keys
                ? await store.deleteRecords(JSON.parse(params.delete_keys))
                : await store.load({params})
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Picks users or groups and adds them (a group adds its members)
     * @param {String} entity Principal (users) or Group
     * @param {Object} jmapFilter
     * @param {String} param add_users or add_groups
     * @param {String} title
     */
    async addPrincipals(entity, jmapFilter, param, title) {
        let me = this;

        const ids = await EntitySelectDialog.ask({
            appName   : me.appName,
            windowId  : me.windowId,
            title,
            entity,
            jmapFilter,
            properties: entity === 'Principal' ? ['id', 'name', 'description', 'avatarId'] : null,
            value     : []
        });

        ids?.length && !me.isDestroyed && await me.loadUsers({[param]: JSON.stringify(ids.map(Number))})
    }

    /**
     * @summary Removes the selected users from the reminder after a confirmation (classic deleteSelected())
     */
    async deleteUsers() {
        let me       = this,
            selected = me.getReference('usersGrid').getSelectedRecords();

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

        yes && !me.isDestroyed && await me.loadUsers({delete_keys: JSON.stringify(selected.map(r => r.id))})
    }

    /**
     * @summary Saves; a new reminder stays open on its Users tab (classic afterSubmit()).
     * @returns {Promise<Object|false>}
     */
    async submit() {
        let me          = this,
            form        = me.form,
            isNew       = !me.remoteModelId,
            closeOnSave = me.closeOnSave,
            result;

        isNew && (me.closeOnSave = false);

        try {
            result = await super.submit()
        } finally {
            me.isDestroyed || (me.closeOnSave = closeOnSave)
        }

        if (!result || me.isDestroyed) {
            return result
        }

        if (isNew && me.remoteModelId) {
            const {cards} = me;

            // the saved values are the unmodified state now: closing the dialog asks nothing
            form.originalValues = await form.collectValues();
            me.setCardDisabled(me.usersCard, false);
            cards.activeIndex = cards.getCardContainer().items.indexOf(me.usersCard);
            await me.loadUsers()
        }

        return result
    }

    /**
     * @summary Sends every field: the controller builds the time from date and time, cleans the text and sets the
     * link on each submit. A changed time moves the users' popups too: reminderUsers sets the reminder's time on the
     * users it adds again (classic left them at the old time).
     * @param {Object} modified
     * @param {Object} values
     * @returns {Promise<Object>}
     */
    async save(modified, values) {
        let me    = this,
            isNew = !me.remoteModelId;

        const [date, time] = String(values.time || '').split('T');

        const all = {
            name       : values.name,
            date,
            time       : (time || '').slice(0, 5),
            snooze_time: values.snooze_time,
            text       : values.text || '',
            link       : me.values?.link || ''
        };

        const result = await super.save(all, all);

        if (!isNew && 'time' in modified) {
            // shortcut: a user another editor removes between these two calls is added again; a backend action that
            // moves the users' times with the reminder would close that gap
            try {
                const ids = (await client.legacy('reminders/reminder/reminderUsers', {reminder_id: me.remoteModelId}))
                    .results?.map(r => r.id) || [];

                ids.length && await client.legacy('reminders/reminder/reminderUsers', {reminder_id: me.remoteModelId, add_users: JSON.stringify(ids)})
            } catch (e) {
                notifyError(me, e)
            }
        }

        return result
    }

    /**
     * @summary None: a legacy record without custom fields
     */
    addCustomFields() {
    }
}

export default Neo.setupClass(ReminderDialog);
