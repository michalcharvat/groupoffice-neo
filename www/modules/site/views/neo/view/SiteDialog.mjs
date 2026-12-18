import TextField        from '../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox     from '../../../../../views/neo/src/form/BoolCheckBox.mjs';
import client           from '../../../../../views/neo/src/jmap/Client.mjs';
import TabbedFormDialog from '../../../../../views/neo/src/dialog/TabbedFormDialog.mjs';
import {translator}     from '../../../../../views/neo/src/Translate.mjs';

const t = translator('legacy', 'site');

/** Fields of the dialog that site/site/submit takes */
const FIELDS = ['name', 'domain', 'base_path', 'language', 'ssl', 'mod_rewrite', 'mod_rewrite_base_path'];

/**
 * @summary Properties of a site (GO.site.SiteDialog, site/site/load|submit) with a Permissions tab for
 * the site's ACL (TabbedFormDialog.addPermissionsPanel()).
 *
 *     SiteDialog.open({appName, windowId, id}) // → the dialog, after loading
 */
class SiteDialog extends TabbedFormDialog {
    static config = {
        className   : 'GO.legacy.site.view.SiteDialog',
        // custom fields of the site (the legacy model has CustomFieldsTrait)
        entityName  : 'Site',
        title       : t('Options'),
        generalHeader: {text: t('Options')},
        wrapperStyle: {height: 'min(640px, 90vh)', width: 'min(520px, 100vw)'},
        /**
         * Site id
         * @member {String|Number|null} siteId=null
         */
        siteId: null
    }

    /**
     * Loads the site, then shows the dialog
     * @param {Object} config appName, windowId, id
     * @returns {Promise<SiteDialog>}
     */
    static async open({id, ...config}) {
        const {data} = await client.legacy('site/site/load', {id}, {method: 'GET'});

        return Neo.create(SiteDialog, {
            ...config,
            siteId: id,
            aclId : +data.acl_id || null,
            values: {
                name                 : data.name || '',
                module               : data.module || '',
                domain               : data.domain || '',
                base_path            : data.base_path || '',
                language             : data.language || '',
                ssl                  : !!+data.ssl,
                mod_rewrite          : !!+data.mod_rewrite,
                mod_rewrite_base_path: data.mod_rewrite_base_path || '',
                customFields         : data.customFields || {}
            }
        })
    }

    createFormItems() {
        const text = (name, label, config={}) => ({
            module       : TextField,
            name,
            labelText    : label,
            labelPosition: 'inline',
            maxLength    : 100,
            ...config
        });

        return [
            text('name', t('Name'), {required: true}),
            text('module', t('Module'), {readOnly: true, clearable: false}),
            text('domain', t('Domain'), {required: true}),
            text('base_path', t('Base path')),
            text('language', t('Language'), {maxLength: 10}),
            {module: BoolCheckBox, name: 'ssl', valueLabel: t('SSL')},
            {module: BoolCheckBox, name: 'mod_rewrite', valueLabel: t('Mod rewrite')},
            text('mod_rewrite_base_path', t('Mod rewrite base path'), {required: true, maxLength: 50})
        ]
    }

    onConstructed() {
        const result = super.onConstructed();
        this.addPermissionsPanel();
        return result
    }

    async save(modified, values) {
        let me     = this,
            params = {id: me.siteId};

        FIELDS.forEach(key => {
            if (key in modified) {
                params[key] = typeof modified[key] === 'boolean' ? (modified[key] ? 1 : 0) : (modified[key] ?? '')
            }
        });

        // the legacy model takes its custom fields as JSON; only the changed ones, so a save
        // doesn't undo another user's change of another field
        'customFields' in modified && (params.customFieldsJSON = JSON.stringify(modified.customFields || {}));

        Object.keys(params).length > 1 && await client.legacy('site/site/submit', params);

        return {id: me.siteId}
    }
}

export default Neo.setupClass(SiteDialog);
