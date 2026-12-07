import Container     from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Button        from '../button/Button.mjs';
import client        from '../jmap/Client.mjs';
import {destroyEntities} from '../data/destroyEntities.mjs';
import ActionTable   from '../list/ActionTable.mjs';
import {notifyError} from '../Notify.mjs';
import SearchButton  from '../toolbar/SearchButton.mjs';
import {t}           from '../Translate.mjs';
import SmtpAccountDialog from './AccountDialog.mjs';

/**
 * @summary SMTP accounts of a module (go.smtp.GridPanel), e.g. in a module's System settings card:
 *
 *     {module: SmtpAccountGrid, smtpModule: {package: 'community', name: 'newsletters'}}
 *
 * Call load() when the card loads. Double click or ⋮ edit, delete asks first. The search (hostname, from name and
 * e-mail) and the Hostname / E-mail headers query the accounts again (classic tbsearch and sortable columns).
 */
class GridPanel extends Container {
    static config = {
        className : 'GO.smtp.GridPanel',
        baseCls   : ['go-smtp-grid', 'neo-container'],
        layout    : {ntype: 'vbox', align: 'stretch'},
        /**
         * Owning module: {package, name}
         * @member {Object|null} smtpModule=null
         */
        smtpModule: null
    }

    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            ntype : 'toolbar',
            cls   : ['go-smtp-grid-tbar'],
            flex  : 'none',
            items : [{
                ntype: 'component',
                cls  : ['go-smtp-grid-title'],
                text : t('SMTP Accounts')
            }, '->', {
                module   : SearchButton,
                cls      : ['small'],
                listeners: {search: ({text}) => me.search(text)}
            }, {
                module : Button,
                icon   : 'add',
                tooltip: t('Add'),
                handler: () => me.edit(null)
            }]
        }, {
            module   : ActionTable,
            reference: 'table',
            flex     : 'none',
            columns  : [
                {text: t('Hostname'), field: 'hostname', flex: true, sortable: true},
                {text: t('E-mail'),   field: 'fromEmail', sortable: true}
            ],
            actions  : [
                {action: 'edit',   icon: 'edit',   tooltip: t('Edit')},
                {action: 'delete', icon: 'delete', tooltip: t('Delete')}
            ],
            listeners: {
                action        : ({action, record}) => action === 'edit' ? me.edit(record.id) : me.remove(record),
                rowDoubleClick: ({record}) => me.edit(record.id),
                sort          : () => me.load()
            }
        }]
    }

    /**
     * The search text (JMAP `text` filter), '' for none
     * @member {String} searchText=''
     */
    searchText = ''

    /**
     * @summary Filters the accounts by the text (server text filter: hostname, from name, from e-mail).
     * @param {String} text
     * @returns {Promise<void>}
     */
    search(text) {
        this.searchText = (text || '').trim();
        return this.load()
    }

    /**
     * Loads the module's accounts, searched and sorted as the toolbar and the headers say; a later load wins
     */
    async load() {
        let me         = this,
            generation = me.loadGeneration = (me.loadGeneration || 0) + 1,
            table      = me.getReference('table'),
            filter     = {...me.smtpModule ? {module: me.smtpModule} : null, ...me.searchText ? {text: me.searchText} : null};

        try {
            const {list} = await client.queryGet('SmtpAccount', {
                filter    : Object.keys(filter).length ? filter : undefined,
                ...table.sort?.length ? {sort: table.sort} : null,
                properties: ['id', 'hostname', 'fromEmail', 'fromName']
            });

            me.isDestroyed || generation !== me.loadGeneration || (table.records = list)
        } catch (e) {
            me.isDestroyed || generation !== me.loadGeneration || notifyError(me, e)
        }
    }

    /**
     * @param {String|null} id null: new account of smtpModule
     * @protected
     */
    edit(id) {
        let me     = this,
            config = {appName: me.appName, windowId: me.windowId};

        id ? (config.entityId = id) : (config.values = {module: me.smtpModule});

        Neo.create(SmtpAccountDialog, config).on('save', () => me.load())
    }

    /**
     * @summary Deletes the row after a confirmation and reloads.
     * @param {Object} record
     * @protected
     */
    async remove(record) {
        await destroyEntities(this, 'SmtpAccount', [record], {displayField: 'hostname'}) && this.load()
    }
}

export default Neo.setupClass(GridPanel);
