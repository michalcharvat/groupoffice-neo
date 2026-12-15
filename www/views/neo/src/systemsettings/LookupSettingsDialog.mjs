import Toolbar         from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button          from '../button/Button.mjs';
import Window          from '../Window.mjs';
import ModuleRegistry  from '../ModuleRegistry.mjs';
import {t}             from '../Translate.mjs';
import LookupSettingsPanel from './LookupSettingsPanel.mjs';

/**
 * @summary A module Settings dialog with several lookup lists (the classic amd SettingsDialog with
 * SettingsGridTrait grids): a LookupSettingsPanel with a left tab bar (as System settings), one tab
 * per lookup definition (see LookupSettingsPanel). The lookup dialogs save right away, so the
 * dialog has only Close.
 *
 * `moduleName` (the registry name, e.g. a ModulePanel's moduleName) puts the module's title before the title
 * ("DMS: Settings"), so the dialog says which module it belongs to.
 *
 *     Neo.create(LookupSettingsDialog, {appName, windowId, moduleName: 'crew', title: t('Settings'), lookups: [{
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
            width : 'min(1000px, 100vw)'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The lookup definitions, in tab order (see above)
         * @member {Object[]} lookups=[]
         */
        lookups: [],
        /**
         * Registry name of the module whose title goes before the title (see above)
         * @member {String|null} moduleName=null
         */
        moduleName: null
    }

    /**
     * @summary The module title before the title, the tabs and the Close button.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me     = this,
              module = me.moduleName && ModuleRegistry.get(me.moduleName);

        // after super: a subclass's own title (static config) is set by now
        module?.title && (me.title = `${module.title}: ${me.title}`);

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
                handler: () => me.close()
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
