import LocalCombo from './LocalCombo.mjs';
import {lookup, t} from '../Translate.mjs';

/**
 * @summary A country combo, value the ISO code ("NL", "CZ") (legacy GO.form.SelectCountry).
 *
 * The options are the core translation 'countries', sorted by the translated name. Defaults:
 * name "country", label "Country", typing filters.
 *
 *     {module: SelectCountry, name: 'countryCode'}
 * @class GO.form.SelectCountry
 * @extends GO.form.LocalCombo
 */
class SelectCountry extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.form.SelectCountry'
         * @protected
         */
        className    : 'GO.form.SelectCountry',
        selectOnFocus: true,
        /**
         * @member {String} ntype='go-selectcountry'
         * @protected
         */
        ntype        : 'go-selectcountry',
        displayField : 'name',
        editable     : true,
        labelPosition: 'inline',
        name         : 'country',
        valueField   : 'id',
        // neo's default combo width
        width        : null
    }

    /**
     * @summary Fills the store with the countries; label and names are translated here, the
     * translations load after this module.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            labelText      : t('Country'),
            placeholderText: t('No country selected'),
            store          : {keyProperty: 'id', data: countryOptions()},
            ...config
        })
    }
}

/**
 * The countries of the user's language, sorted by name
 * @returns {Object[]} [{id: iso, name}]
 */
export function countryOptions() {
    return Object.entries(lookup('countries') || {})
        .map(([id, name]) => ({id, name: String(name)}))
        .sort((a, b) => a.name.localeCompare(b.name))
}

export default Neo.setupClass(SelectCountry);
