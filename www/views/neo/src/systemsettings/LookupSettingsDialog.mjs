import Toolbar         from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button          from '../button/Button.mjs';
import Window          from '../Window.mjs';
import {t}             from '../Translate.mjs';
import LookupSettingsPanel from './LookupSettingsPanel.mjs';

/**
 * @summary A module Settings dialog with several lookup lists (the classic amd SettingsDialog with
 * SettingsGridTrait grids): a LookupSettingsPanel with a left tab bar (as System settings), one tab
 * per lookup definition (see LookupSettingsPanel). The lookup dialogs save right away, so the
 * dialog has only Close.
 *
 *     Neo.create(LookupSettingsDialog, {appName, windowId, title: t('Settings'), lookups: [{
 *         itemId: 'currency', tab: t('Currency'), entity: 'AmdCrewCurrency', dialogTitle: t('Currency'),
 *         properties: ['id', 'name', 'permissionLevel'], columns: [...], fields: () => [...]
 *     }]});
 */
class LookupSettingsDialog extends Window {
    static config = {
        className   : 'GO.systemsettings.LookupSettingsDialog',
        cls         : ['go-lookup-settings-dialog'],
        title       : t('Settings'),
        modal       : true,
        resizable   : true,
        wrapperStyle: {
            height: '86vh',
            left  : 'max(0px, calc(50vw - 500px))',
            top   : '7vh',
            width : 'min(1000px, 100vw)'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The lookup definitions, in tab order (see above)
         * @member {Object[]} lookups=[]
         */
        lookups: []
    }

    /**
     * @summary The tabs and the Close button.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            module        : LookupSettingsPanel,
            reference     : 'lookups',
            flex          : 1,
            tabBarPosition: 'left',
            lookups       : me.lookups
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {
                module : Button,
                text   : t('Close'),
                handler: () => me.requestClose()
            }]
        }]
    }

    /**
     * @summary The lookup panels, in tab order.
     * @returns {GO.systemsettings.LookupListPanel[]}
     */
    get panels() {
        return this.getReference('lookups').panels
    }

    /**
     * @summary Loads every list once the tabs exist.
     */
    onConstructed() {
        super.onConstructed();
        this.getReference('lookups').load()
    }
}

export default Neo.setupClass(LookupSettingsDialog);
