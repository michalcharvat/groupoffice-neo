import Toolbar      from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {LEVEL_DELETE} from '../../../../../../../views/neo/src/Acl.mjs';
import Button       from '../../../../../../../views/neo/src/button/Button.mjs';
import SearchButton from '../../../../../../../views/neo/src/toolbar/SearchButton.mjs';
import BoolCheckBox from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import client       from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import ConfirmDialog from '../../../../../../../views/neo/src/view/ConfirmDialog.mjs';
import Window       from '../../../../../../../views/neo/src/Window.mjs';
import {t}          from '../util.mjs';
import ContactGrid  from './ContactGrid.mjs';

// ExtJS DuplicateDialog checkboxes: the properties that must be equal
const DUPLICATE_PROPERTIES = [
    ['name', t('Name'), true],
    ['isOrganization', t('Organisation or contact'), true],
    ['emailAddresses', t('E-mail addresses'), false],
    ['phoneNumbers', t('Phone numbers'), false],
    ['addressBookId', t('Address book'), false]
];

/**
 * @summary "Look for duplicates" (ExtJS DuplicateDialog): contacts that are equal in the
 * checked properties (Contact filter "duplicate"); merge the selected ones.
 */
class DuplicateDialog extends Window {
    static config = {
        className   : 'GO.community.addressbook.view.DuplicateDialog',
        cls         : ['go-addressbook-duplicate-dialog'],
        modal       : true,
        resizable   : true,
        title       : t('Filter duplicates'),
        wrapperStyle: {height: '80vh', width: '1000px'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}}
    }

    /**
     * @summary Builds the toolbar and the list of duplicate contacts.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            style : {flexWrap: 'wrap'},
            items : [...DUPLICATE_PROPERTIES.map(([name, label, checked]) => ({
                module    : BoolCheckBox,
                reference : 'dup-' + name,
                valueLabel: label,
                checked,
                flex      : 'none',
                listeners : {change: () => me.doFilter()}
            })), '->', {
                module   : SearchButton,
                listeners: {search: ({text}) => me.getReference('grid').store.setFilter({text: text || undefined}).catch(() => {})}
            }]
        }, {
            // ExtJS DuplicateDialog: a ContactGrid with these columns
            module        : ContactGrid,
            reference     : 'grid',
            flex          : 1,
            stateId       : 'contact-duplicate',
            enabledColumns: ['name', 'organizations', 'emailAddresses', 'phoneNumbers', 'addressbook']
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                ui     : 'primary',
                text   : t('Merge selected'),
                handler: () => me.mergeSelected()
            }]
        }]
    }

    onConstructed() {
        super.onConstructed();

        // ContactGrid loads more on scroll and notifies a failed load
        this.doFilter()
    }

    doFilter() {
        let me        = this,
            duplicate = DUPLICATE_PROPERTIES.map(([name]) => name).filter(name => me.getReference('dup-' + name)?.checked);

        me.getReference('grid').store.setFilter({
            permissionLevel: LEVEL_DELETE,
            duplicate      : duplicate.length ? duplicate : undefined
        }).catch(() => {})
    }

    async mergeSelected() {
        let me   = this,
            grid = me.getReference('grid'),
            ids  = grid.getSelectedRecords().map(r => r.id);

        if (ids.length < 2) {
            notifyError(me, new Error(t('Please select at least two items to merge.')));
            return
        }

        const confirmed = await ConfirmDialog.ask({
            appName : me.appName,
            windowId: me.windowId,
            message : t("Are you sure you want to merge the selected items? This can't be undone.")
        });

        if (!confirmed || me.isDestroyed) {
            return
        }

        try {
            await client.call('Contact/merge', {ids});
            // a merge does not reach other stores by push (ExtJS getUpdates())
            me.fire('merged', {ids});
            grid.view.selectionModel.clear();
            grid.store.load().catch(() => {})
        } catch (e) {
            notifyError(me, e)
        }
    }
}

export default Neo.setupClass(DuplicateDialog);
