import LocalCombo from './LocalCombo.mjs';
import TextList   from '../list/TextList.mjs';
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
        listConfig   : {module: TextList},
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
}

export default Neo.setupClass(LanguageCombo);
