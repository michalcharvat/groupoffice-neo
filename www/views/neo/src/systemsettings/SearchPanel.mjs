import BoolCheckBox    from '../form/BoolCheckBox.mjs';
import {fieldset}      from '../form/fieldset.mjs';
import {searchEntities} from '../links/linkTypes.mjs';
import {t}             from '../Translate.mjs';
import SettingsPanel   from './Panel.mjs';
import {hint}          from './fields.mjs';

/**
 * @summary "Search" card of System settings (go.systemsettings.SearchPanel): a checkbox per
 * searchable entity, the unchecked ones are saved as the core setting searchExcludedEntities.
 * The server removes their keywords from the search index and leaves them out of Search/query.
 * @class GO.systemsettings.SearchPanel
 * @extends GO.systemsettings.Panel
 */
class SearchPanel extends SettingsPanel {
    static config = {
        className: 'GO.systemsettings.SearchPanel'
    }

    /**
     * Excluded entities as loaded, also those this client offers no checkbox for
     * @member {String[]} loadedExcluded=[]
     */
    loadedExcluded = []

    /**
     * @summary One checkbox per entity, named "search.<entity>" (mapped to the setting on load and save).
     * @returns {Object[]}
     */
    createFields() {
        return [fieldset(t('Show in search'), [
            hint(t("Uncheck the items that you don't want to find in the search at the top. Their keywords are removed from the search index, which saves space and makes searching faster. Existing links to these items keep working, but you can't search for them when you create a link.")),
            {
                ntype: 'component',
                cls  : ['go-systemsettings-info'],
                flex : 'none',
                html : `<i class="go-icon">info</i>${t('When you check an item again, run "Update search index" in Tools to add it to the search index again.')}`
            },
            ...searchEntities().map(({entity, title}) => ({module: BoolCheckBox, name: 'search.' + entity, valueLabel: title}))
        ])]
    }

    /**
     * @summary Maps the checkboxes back to the setting on save.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);
        this.on({beforesave: this.onBeforeSave, scope: this})
    }

    /**
     * @summary Checks the entities that are not excluded, on load and on the reload after a save.
     * @param {Object} data the Module
     * @returns {Promise<void>}
     * @protected
     */
    applyData(data) {
        const excluded = this.loadedExcluded = [...(data.settings?.searchExcludedEntities || [])];

        data.search = Object.fromEntries(searchEntities().map(({entity}) => [entity, !excluded.includes(entity)]));
        return super.applyData(data)
    }

    /**
     * @summary Disables the checkboxes when the server configuration fixes searchExcludedEntities.
     * @param {Object} module
     * @protected
     */
    async onSettingsLoad(module) {
        await super.onSettingsLoad(module);

        if ((module.settings?.readOnlyKeys || []).includes('searchExcludedEntities')) {
            (await this.getFields()).forEach(field => String(field.name).startsWith('search.') && (field.disabled = true));
            this.getReference('readOnlyInfo').hidden = false
        }
    }

    /**
     * @summary Sends the changed checkboxes as the whole excluded list.
     * @param {Object} event {data}
     * @protected
     */
    onBeforeSave({data}) {
        if (!data.search) {
            return
        }

        const excluded = new Set(this.loadedExcluded);

        Object.entries(data.search).forEach(([entity, checked]) => checked ? excluded.delete(entity) : excluded.add(entity));
        delete data.search;
        data.settings = {...data.settings, searchExcludedEntities: [...excluded]}
    }
}

export default Neo.setupClass(SearchPanel);
