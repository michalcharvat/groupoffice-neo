import LocalCombo from './LocalCombo.mjs';
import {t}        from '../Translate.mjs';

/**
 * @summary A combo of the installed GroupOffice languages, value the ISO code ("en", "nl")
 * (ExtJS go.form.LanguageCombo `golanguagecombo`).
 *
 * The options are `Neo.config.goLanguages` ([[iso, name]], from the bootstrap). Defaults:
 * name "language", label "Language", typing filters.
 *
 *     {module: LanguageCombo, name: 'settings.language', flex: 'none'}
 * @class GO.form.LanguageCombo
 * @extends GO.form.LocalCombo
 */
class LanguageCombo extends LocalCombo {
    static config = {
        /**
         * @member {String} className='GO.form.LanguageCombo'
         * @protected
         */
        className    : 'GO.form.LanguageCombo',
        /**
         * @member {String} ntype='go-languagecombo'
         * @protected
         */
        ntype        : 'go-languagecombo',
        displayField : 'name',
        editable     : true,
        labelPosition: 'inline',
        name         : 'language',
        valueField   : 'id',
        // neo's default combo width
        width        : null
    }

    /**
     * @summary Fills the store with the languages; the label is translated here, the
     * translations load after this module.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            labelText: t('Language'),
            store    : {keyProperty: 'id', data: (Neo.config.goLanguages || []).map(([id, name]) => ({id, name}))},
            ...config
        })
    }

    /**
     * @summary A stored code the list lacks (an uninstalled language, a locale such as "cs_CZ") stays the value and
     * shows as the code, as the classic combo kept it: the field adds it as an option instead of submitting null.
     * @param {Object|String|null} value
     * @param {Object|null} oldValue
     * @returns {Object|null}
     * @protected
     */
    beforeSetValue(value, oldValue) {
        let me = this;

        if (typeof value === 'string' && value !== '' && me.store && !me.store.get(value)) {
            me.store.add({id: value, name: value})
        }

        return super.beforeSetValue(value, oldValue)
    }
}

export default Neo.setupClass(LanguageCombo);
