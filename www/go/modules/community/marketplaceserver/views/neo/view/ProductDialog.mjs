import TextArea      from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/TextArea.mjs';
import TextField     from '../../../../../../../views/neo/node_modules/neo.mjs/src/form/field/Text.mjs';
import JmapStore     from '../../../../../../../views/neo/src/data/JmapStore.mjs';
import {escapeHtml}  from '../../../../../../../views/neo/src/Format.mjs';
import AutocompleteField from '../../../../../../../views/neo/src/form/AutocompleteField.mjs';
import BoolCheckBox  from '../../../../../../../views/neo/src/form/BoolCheckBox.mjs';
import DateField     from '../../../../../../../views/neo/src/form/DateField.mjs';
import Dialog        from '../../../../../../../views/neo/src/form/Dialog.mjs';
import {fieldset}    from '../../../../../../../views/neo/src/form/fieldset.mjs';
import ImageField    from '../../../../../../../views/neo/src/form/ImageField.mjs';
import NumberField   from '../../../../../../../views/neo/src/form/NumberField.mjs';
import OptionsChips  from '../../../../../../../views/neo/src/form/OptionsChips.mjs';
import SelectField   from '../../../../../../../views/neo/src/form/SelectField.mjs';
import GridPanel     from '../../../../../../../views/neo/src/grid/GridPanel.mjs';
import client        from '../../../../../../../views/neo/src/jmap/Client.mjs';
import {notifyError} from '../../../../../../../views/neo/src/Notify.mjs';
import {t as coreT, translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {flagHtml, labelOf, PRODUCT_TYPES} from '../marketplaceserverRules.mjs';
import {ReleaseModel} from '../model/models.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * Currencies offered (classic: amd/catalog CurrencyCombo); any other code can be typed
 * @type {String[]}
 */
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CZK', 'CHF', 'PLN'];

/**
 * @summary Create / edit a MarketplaceServerProduct (classic ProductDialog): title, logo, type, the module name (a
 * module product) or the member modules (a collection: chips over the other module products' module names),
 * description, price and currency, Stripe price id, sort order, active and "available until". A saved module product
 * lists its releases (read-only) below the fields.
 * @class GO.community.marketplaceserver.view.ProductDialog
 * @extends GO.form.Dialog
 */
class ProductDialog extends Dialog {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.view.ProductDialog'
         * @protected
         */
        className   : 'GO.community.marketplaceserver.view.ProductDialog',
        entityName  : 'MarketplaceServerProduct',
        title       : t('Product'),
        titleField  : 'title',
        properties  : ['id', 'title', 'logoBlobId', 'type', 'moduleName', 'modules', 'description', 'price', 'currency',
            'stripePriceId', 'sortOrder', 'active', 'availableUntil'],
        wrapperStyle: {height: '80vh', left: 'calc(50vw - 400px)', top: '10vh', width: '800px'}
    }

    /**
     * The product whose releases the list shows
     * @member {String|null} releasesFor=null
     */
    releasesFor = null

    /**
     * @summary A new product starts as an active module product in EUR at sort order 0 (classic field defaults).
     * @param {Object} config
     */
    construct(config) {
        config.entityId || (config = {...config, values: {type: 'module', currency: 'EUR', sortOrder: 0, active: true,
            modules: [], ...config.values}});
        super.construct(config)
    }

    /**
     * @summary The product fields and the release list.
     * @returns {Object[]}
     */
    createFormItems() {
        const me   = this,
              none = {flex: 'none', labelPosition: 'inline'};

        return [fieldset(null, [
            {module: TextField, ...none, name: 'title', labelText: coreT('Title'), required: true},
            {module: ImageField, flex: 'none', name: 'logoBlobId', placeholderIcon: 'store'},
            {
                module   : SelectField,
                ...none,
                name     : 'type',
                labelText: t('Type'),
                required : true,
                options  : PRODUCT_TYPES.map(([value]) => ({value, text: labelOf(PRODUCT_TYPES, value, t)})),
                listeners: {change: ({value}) => me.onTypeChange(value)}
            },
            {module: TextField, ...none, name: 'moduleName', reference: 'moduleName', labelText: t('Module name'), required: true},
            {module: OptionsChips, ...none, name: 'modules', reference: 'modules', labelText: t('Member modules'), hidden: true, options: []},
            {module: TextArea, ...none, name: 'description', labelText: coreT('Description'), height: 96},
            {module: NumberField, ...none, name: 'price', labelText: t('Price'), decimals: 2},
            {
                // classic editable currency combo: the common codes, any other typed
                module        : AutocompleteField,
                ...none,
                name          : 'currency',
                labelText     : t('Currency'),
                forceSelection: false,
                displayField  : 'text',
                valueProperty : 'text',
                fetch         : async text => CURRENCIES.filter(c => c.includes(String(text || '').toUpperCase())).map(text => ({text}))
            },
            {module: TextField, ...none, name: 'stripePriceId', labelText: t('Stripe price ID')},
            {module: NumberField, ...none, name: 'sortOrder', labelText: coreT('Sort order'), decimals: 0},
            {module: BoolCheckBox, flex: 'none', name: 'active', valueLabel: t('Active')},
            {module: DateField, ...none, name: 'availableUntil', labelText: t('Available until')}
        ]), fieldset(t('Releases'), [{
            module            : GridPanel,
            reference         : 'releases',
            flex              : 'none',
            style             : {height: '220px'},
            navigateOnRowClick: false,
            forceFit          : true,
            emptyText         : t('No releases yet — add them in the Releases tab.'),
            store             : {
                module    : JmapStore,
                entity    : 'MarketplaceServerRelease',
                model     : ReleaseModel,
                properties: ['id', 'version', 'goVersion', 'publishedAt', 'active'],
                jmapSort  : [{property: 'publishedAt', isAscending: false}]
            },
            columns: [
                {dataField: 'version', text: t('Version'), width: 120, renderer: ({value}) => escapeHtml(value)},
                {dataField: 'goVersion', text: t('Group-Office branch'), width: 130, renderer: ({value}) => escapeHtml(value)},
                {dataField: 'publishedAt', text: t('Published at'), width: 140, type: 'datecolumn'},
                {dataField: 'active', text: t('Active'), width: 70, cellAlign: 'center', renderer: ({value}) => value ? flagHtml(true) : ''}
            ]
        }], {reference: 'releasesSet', hidden: true})]
    }

    /**
     * @summary Loads the member module choices and shows the fields of the loaded type.
     */
    onReady() {
        super.onReady();

        const me = this;

        me.onTypeChange(me.form.entityData?.type ?? me.values?.type);
        me.loadModuleOptions()
    }

    /**
     * @summary Every module product but this one as a member choice: {value: moduleName, text: title}. A stored member
     * the list lacks stays a choice of its own.
     * @returns {Promise<void>}
     */
    async loadModuleOptions() {
        const me = this;

        try {
            const {list} = await client.queryGet('MarketplaceServerProduct', {
                filter    : {type: 'module'},
                sort      : [{property: 'title', isAscending: true}],
                properties: ['id', 'title', 'moduleName']
            });

            if (me.isDestroyed) {
                return
            }

            const field   = me.getReference('modules'),
                  options = list.filter(p => p.moduleName && String(p.id) !== String(me.form.currentId))
                      .map(p => ({value: p.moduleName, text: p.title || p.moduleName}));

            (field.value || []).forEach(value => options.some(o => o.value === value) || options.push({value, text: value}));
            field.options = options;
            // the stored members got their chip texts before the options existed: show the titles now
            field.chipTexts.clear();
            field.resolveTexts()
        } catch (e) {
            me.isDestroyed || notifyError(me, e)
        }
    }

    /**
     * @summary Module name (required) for a module product, member modules for a collection (cleared otherwise, so a
     * former collection saves no members); a saved module product shows its releases.
     * @param {String|null} type
     */
    onTypeChange(type) {
        const me         = this,
              moduleName = me.getReference('moduleName'),
              modules    = me.getReference('modules'),
              releases   = me.getReference('releasesSet'),
              isModule   = type === 'module',
              id         = me.form?.currentId;

        if (!moduleName) {
            return
        }

        moduleName.hidden   = !isModule;
        moduleName.required = isModule;
        modules.hidden      = type !== 'collection';
        type !== 'collection' && (modules.value || []).length && (modules.value = []);

        releases.hidden = !(isModule && id);

        if (isModule && id && me.releasesFor !== id) {
            me.releasesFor = id;
            me.getReference('releases').store.setFilter({productId: id}).catch(e => me.isDestroyed || notifyError(me, e))
        }
    }
}

export default Neo.setupClass(ProductDialog);
