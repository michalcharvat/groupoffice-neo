import Toolbar       from '../../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button        from '../../../../../../../views/neo/src/button/Button.mjs';
import Notice        from '../../../../../../../views/neo/src/component/Notice.mjs';
import {setDataAndFireLoad} from '../../../../../../../views/neo/src/data/setData.mjs';
import {escapeHtml, statusHtml} from '../../../../../../../views/neo/src/Format.mjs';
import SelectField   from '../../../../../../../views/neo/src/form/SelectField.mjs';
import GridPanel     from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import {fmt, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import Window, {headerTools} from '../../../../../../../views/neo/src/Window.mjs';
import {defaultTargetBranch, readiness} from '../catalog.mjs';

const t = translator('community', 'marketplace');

/**
 * @summary Upgrade readiness (classic SystemSettingsPanel.showUpgradeReadiness()): pick a target GO branch, see how many
 * of the downloaded modules of all repositories have a build for it (a success or warning notice) and one row per
 * module, the ones without a build first.
 *
 *     Neo.create(UpgradeReadinessWindow, {appName, windowId, modules, branches, goVersion})
 *
 * @class GO.community.marketplace.view.UpgradeReadinessWindow
 * @extends GO.Window
 */
class UpgradeReadinessWindow extends Window {
    static config = {
        className   : 'GO.community.marketplace.view.UpgradeReadinessWindow',
        modal       : true,
        headerConfig: headerTools('close'),
        title       : t('Upgrade readiness'),
        wrapperStyle: {height: 'min(560px, 90vh)', width: 'min(600px, 100vw)'},
        containerConfig: {layout: {ntype: 'vbox', align: 'stretch'}},
        /**
         * Downloaded modules of every repository (catalog.mjs installedModules())
         * @member {Object[]} modules=[]
         */
        modules: [],
        /**
         * Published GO branches, sorted
         * @member {String[]} branches=[]
         */
        branches: [],
        /**
         * This instance's GO branch
         * @member {String|null} goVersion=null
         */
        goVersion: null
    }

    /**
     * @summary The branch select, the notice, the module list and Close.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        const me = this;

        me.items = [{
            ntype: 'container',
            cls  : ['go-pad'],
            flex : 'none',
            layout: {ntype: 'vbox', align: 'stretch'},
            items: [{
                ntype: 'component',
                tag  : 'p',
                cls  : ['go-hint'],
                text : t('Check whether the modules you use have a build for a newer Group-Office version before you upgrade.')
            }, {
                module   : SelectField,
                reference: 'branch',
                labelText: t('Target Group-Office version'),
                options  : me.branches.map(branch => ({value: branch, text: branch})),
                value    : defaultTargetBranch(me.branches, me.goVersion),
                listeners: {change: ({value}) => me.showBranch(value)}
            }, {
                module   : Notice,
                reference: 'summary'
            }]
        }, {
            module          : GridPanel,
            reference       : 'grid',
            flex            : 1,
            multiSelect     : false,
            autoExpandColumn: 'title',
            emptyText       : t("You don't use any modules from this repository yet."),
            store           : {
                keyProperty: 'id',
                model      : {keyProperty: 'id', fields: ['id', 'title', 'installed', 'version'].map(name => ({name}))}
            },
            columns: [{
                dataField: 'title', text: t('Name'), width: 200,
                renderer : ({record}) => escapeHtml(record.title) + (record.installed
                    ? `&nbsp;<span class="go-hint">(${escapeHtml(t('Installed') + ' ' + record.installed)})</span>` : '')
            }, {
                dataField: 'version', text: '', width: 140, sortable: false,
                renderer : ({record}) => record.version ? statusHtml(record.version, 'success') : statusHtml(t('No build yet'), 'danger')
            }]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : ['->', {module: Button, text: t('Close'), handler: () => me.close()}]
        }]
    }

    /**
     * @summary Shows the default target branch.
     */
    onConstructed() {
        super.onConstructed();
        this.showBranch(this.getReference('branch').value)
    }

    /**
     * @summary Fills the notice and the list for a target branch.
     * @param {String} branch
     * @protected
     */
    showBranch(branch) {
        const me                  = this,
              {ready, total, rows} = readiness(me.modules, branch),
              summary             = me.getReference('summary');

        summary.hidden = !total;
        summary.type   = ready === total ? 'success' : 'warning';
        summary.text   = fmt(t('{ready} of {total} modules ready for Group-Office {branch}'), {ready, total, branch});

        setDataAndFireLoad(me.getReference('grid').store, rows.map((row, i) => ({id: String(i), ...row})))
    }
}

export default Neo.setupClass(UpgradeReadinessWindow);
