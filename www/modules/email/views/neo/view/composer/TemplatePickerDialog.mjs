import Button    from '../../../../../../views/neo/src/button/Button.mjs';
import GridPanel from '../../../../../../views/neo/src/grid/GridPanel.mjs';
import ColumnRenderers from '../../../../../../views/neo/src/grid/ColumnRenderers.mjs';
import {escapeHtml} from '../../../../../../views/neo/src/Format.mjs';
import {t as coreT} from '../../../../../../views/neo/src/Translate.mjs';
import Window    from '../../../../../../views/neo/src/Window.mjs';
import Store     from '../../../../../../views/neo/node_modules/neo.mjs/src/data/Store.mjs';
import TextField from '../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import Toolbar   from '../../../../../../views/neo/node_modules/neo.mjs/src/toolbar/Base.mjs';
import {t, unescapeHtml} from '../../util.mjs';

const text = ({value}) => escapeHtml(value ?? '');

/**
 * @summary Picks the composer's template from a searchable list (ExtJS GO.email.TemplateSelectionDialog
 * with GO.email.TemplateGridPanel), which the composer opens instead of its menu when there are
 * more than 10 templates.
 *
 * Name, group and the default mark; the search field filters the names. A double click or Ok picks
 * the template; the buttons store the selected (or else the current) template as the default.
 *
 *     TemplatePickerDialog.open({appName, windowId, composer}) // composer: GO.legacy.email.composer.ComposerWindow
 */
class TemplatePickerDialog extends Window {
    static config = {
        className   : 'GO.legacy.email.composer.TemplatePickerDialog',
        cls         : ['go-email-template-picker'],
        modal       : true,
        resizable   : true,
        wrapperStyle: {height: 'min(600px, 90vh)', width: 'min(800px, 100vw)'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The composer the template is picked for: its templates, templateId, pickTemplate()
         * and setDefaultTemplate()
         * @member {Object|null} composer=null
         */
        composer: null
    }

    /**
     * @summary Builds the search field, the grid and the buttons.
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.title ||= t('E-mail template');

        me.items = [{
            module: Toolbar,
            flex  : 'none',
            items : [{
                module         : TextField,
                reference      : 'searchField',
                flex           : 1,
                hideLabel      : true,
                autoComplete   : false,
                placeholderText: coreT('Search') + '...',
                listeners      : {change: () => me.filter()}
            }]
        }, {
            module   : GridPanel,
            reference: 'grid',
            flex     : 1,
            store    : {
                module     : Store,
                keyProperty: 'template_id',
                model      : {fields: ['template_id', 'name', 'group_name', 'isDefault'].map(name => ({name}))}
            },
            columns: [
                {dataField: 'name', text: coreT('Name'), flex: 1, hideable: false, renderer: text},
                {dataField: 'group_name', text: t('Group'), width: 200, renderer: text},
                {dataField: 'isDefault', text: t('Default'), width: 110, renderer: ColumnRenderers.check}
            ]
        }, {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            flex  : 'none',
            items : [{
                module : Button,
                icon   : 'person',
                tooltip: t('Set current template as default for myself'),
                handler: () => me.setDefault('default')
            }, {
                module : Button,
                icon   : 'alternate_email',
                tooltip: t('Set current template as default for this email account'),
                handler: () => me.setDefault('default_for_account')
            }, '->', {
                module : Button,
                text   : coreT('Cancel'),
                handler: () => me.close()
            }, {
                module   : Button,
                ui       : 'primary',
                reference: 'okButton',
                text     : coreT('Ok'),
                disabled : true,
                handler  : () => me.pick(me.getReference('grid').getSelectedRecords()[0])
            }]
        }]
    }

    onConstructed() {
        super.onConstructed();

        let me   = this,
            grid = me.getReference('grid');

        grid.view.selectionModel.on('selectionChange', () => {
            me.getReference('okButton').disabled = !grid.getSelectedRecords().length
        });
        grid.on('rowDoubleClick', ({record}) => me.pick(record));

        me.filter();
        me.timeout(50).then(() => me.getReference('searchField').focus())
    }

    /**
     * @summary Shows the composer's templates whose name or group contains the search text,
     * "None" first, then by group and name like the template menu.
     */
    filter() {
        let me       = this,
            query    = String(me.getReference('searchField').value || '').trim().toLowerCase(),
            // the default of the current From account (the server's `checked` is of the account at load)
            selected = String(me.composer.defaultTemplateId());

        // only the name comes HTML encoded (formatEmailSelectionRecord), the group name is raw
        me.getReference('grid').store.data = me.composer.templates
            .map(tpl => ({...tpl, name: unescapeHtml(tpl.name), group_name: tpl.group_name || '', isDefault: String(tpl.template_id) === selected}))
            .filter(tpl => !query || `${tpl.name} ${tpl.group_name}`.toLowerCase().includes(query))
            .sort((a, b) =>
                (a.template_id === 0 ? -1 : b.template_id === 0 ? 1 : 0) ||
                a.group_name.localeCompare(b.group_name) ||
                a.name.localeCompare(b.name))
    }

    /**
     * @param {Object|undefined} record
     */
    async pick(record) {
        let me = this;

        if (record) {
            const {composer} = me;

            me.close();
            await composer.pickTemplate(record.template_id)
        }
    }

    /**
     * @summary Stores the selected template (none selected: the composer's current one) as a
     * default and shows the new default mark (ExtJS: the template checked in the Default column).
     * @param {String} type 'default' or 'default_for_account'
     */
    async setDefault(type) {
        let me     = this,
            record = me.getReference('grid').getSelectedRecords()[0];

        await me.composer.setDefaultTemplate(type, record ? record.template_id : me.composer.templateId);
        me.isDestroyed || me.filter()
    }

    /**
     * @param {Object} config appName, windowId, composer
     * @returns {TemplatePickerDialog}
     */
    static open(config) {
        return Neo.create(TemplatePickerDialog, config)
    }
}

export default Neo.setupClass(TemplatePickerDialog);
