import PasswordField from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Password.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import DisplayField  from '../../../../../../../views/neo/src/form/DisplayField.mjs';
import LocalCombo    from '../../../../../../../views/neo/src/form/LocalCombo.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import ActionTable   from '../../../../../../../views/neo/src/list/ActionTable.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import Dialog    from '../../../../../../../views/neo/src/form/Dialog.mjs';
import {formatUserDateTime} from '../../../../../../../views/neo/src/Format.mjs';
import {translator}  from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'davclient');

/**
 * @summary CalDAV account (GOUI davclient AccountWindow): server and login on the first card
 * ("Connect" logs in and finds the calendars), the synchronised collections on the second,
 * permissions on the third. Stays open after saving: a failed connection shows its error,
 * a working one shows the collections.
 */
class AccountDialog extends Dialog {
    static config = {
        className    : 'GO.community.davclient.view.AccountDialog',
        cls          : ['go-davclient-account'],
        entityName   : 'DavAccount',
        title        : t('Account'),
        closeOnSave  : false,
        generalHeader: {text: t('Server')},
        wrapperStyle : {height: 'min(650px, 90vh)', width: 'min(740px, 100vw)'},
        values       : {active: true, verifySSL: true, refreshInterval: 15}
    }

    createFormItems() {
        const field = (module, name, labelText, config = {}) => ({module, name, labelText, labelPosition: 'inline', ...config});

        return [
            // GOUI: shown for a working account (switch it off); after a failed connection
            // saving connects again
            {module: BoolCheckBox, name: 'active', reference: 'activeField', valueLabel: t('Enabled'), hidden: true},
            field(TextField, 'name', t('Name')),
            field(TextField, 'host', t('Host')),
            {module: BoolCheckBox, name: 'verifySSL', valueLabel: t('Verify SSL certificate')},
            field(TextField, 'username', t('Username')),
            field(PasswordField, 'password', t('Password'), {autoComplete: 'new-password'}),
            field(LocalCombo, 'refreshInterval', t('Refresh calendars'), {
                width       : null,
                displayField: 'name',
                valueField  : 'id',
                editable    : false,
                store       : {keyProperty: 'id', data: [{id: 15, name: t('Every 15 minutes')}, {id: 60, name: t('Every hour')}]}
            }),
            // GOUI displayfield 'lastError'; no name: the dialog must not submit it
            {module: DisplayField, reference: 'lastError', cls: ['go-davclient-error']}
        ]
    }

    addCustomFields() {
        // DavAccount has no custom fields
    }

    /**
     * @summary Adds the Collections and Permissions cards and wires load and save.
     */
    onConstructed() {
        const result = super.onConstructed();

        let me = this;

        me.addCard({
            header: {text: t('Collections')},
            items : [{
                module   : ActionTable,
                reference: 'collections',
                flex     : 'none',
                emptyText: t('Connect to find the calendars of the account'),
                columns  : [
                    {text: '', vdom: c => [{tag: 'span', title: c.lastError || null, text: c.lastError ? '⚠' : ''}]},
                    {text: t('Name'), flex: true, render: c => `${c.name || ''}${c.uri ? ' (' + c.uri + ')' : ''}`},
                    {text: t('Last Sync'), render: c => c.lastSync ? formatUserDateTime(c.lastSync) : t('Never')}
                ],
                actions  : [
                    {action: 'sync',   icon: 'sync',   tooltip: t('Sync now')},
                    {action: 'remove', icon: 'delete', tooltip: t('Remove from sync')}
                ],
                listeners: {action: ({action, record}) => action === 'sync' ? me.syncCollection(record) : me.removeCollection(record)}
            }]
        });

        me.addSharePanel();

        me.form.on('load', ({data}) => me.showAccount(data));

        me.form.on('beforesave', ({data}) => {
            // GOUI: saving after an error connects again
            me.lastError && (data.active = true);
            // collections removed from the sync (the map replaces the account's)
            me.collectionsModified && (data.collections = me.collections)
        });

        // not afterSave(): that is GO.form.Dialog's, which fires `save`
        me.on('save', ({data}) => me.onAccountSaved(data?.id || me.form.currentId));

        return result
    }

    /**
     * Error, button text and collections of the loaded account
     * @param {Object} account
     */
    showAccount(account) {
        let me    = this,
            error = me.getReference('lastError');

        me.lastError = account.lastError || null;
        me.collections = account.collections || {};
        me.collectionsModified = false;

        error.value = me.lastError || '';
        me.getReference('activeField').hidden = !account.id || !!me.lastError;
        // GOUI: "Connect" until the account works
        me.getReference('saveButton').text = !account.id || me.lastError ? t('Connect') : t('Save');

        me.showCollections()
    }

    /**
     * Rows of the collections that stay in the sync
     */
    showCollections() {
        this.getReference('collections').records = Object.entries(this.collections).map(([id, c]) => ({...c, id}))
    }

    /**
     * Removed collections are no form value
     * @returns {Promise<Boolean>}
     */
    async isModified() {
        return !!this.collectionsModified || await super.isModified()
    }

    /**
     * Saved: the server connected (or not). Errors stay on the first card, a working
     * account shows its collections, a switched off one closes.
     * @param {String} id
     */
    async onAccountSaved(id) {
        let me = this;

        try {
            const [account] = await client.get('DavAccount', [id]);

            if (me.isDestroyed || !account) {
                return
            }

            await me.form.load(id);

            if (account.lastError) {
                return
            }

            account.active ? (me.cards.activeIndex = 1) : me.close()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * GOUI masks the collection while it syncs; the dialog is masked here (no second sync meanwhile).
     * Reloads the account, like GOUI: removals not saved yet come back.
     * @param {Object} collection
     */
    async syncCollection(collection) {
        let me = this;

        if (me.isLoading) {
            return
        }

        me.isLoading = t('Sync') + '…';

        try {
            const response = await client.call('DavAccount/sync', {accountId: me.form.currentId, collectionId: collection.id});
            // GOUI: only a synced collection reloads the account
            response?.collection && !me.isDestroyed && await me.form.load(me.form.currentId)
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        } finally {
            me.isDestroyed || (me.isLoading = false)
        }
    }

    /**
     * GOUI "Remove from sync": the collection leaves the account's map when the dialog is saved
     * @param {Object} collection
     */
    removeCollection(collection) {
        let me = this,
            {[collection.id]: _, ...rest} = me.collections;

        me.collections = rest;
        me.collectionsModified = true;
        me.showCollections()
    }
}

export default Neo.setupClass(AccountDialog);
