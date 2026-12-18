import ChipsField   from '../../../../../../../views/neo/src/form/ChipsField.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';
import {parseBranches} from '../marketplaceserverRules.mjs';

const t = translator('community', 'marketplaceserver');

/**
 * @summary Free text chips of the supported Group-Office branches (classic BranchChips): type a branch and press
 * Enter (or "," / paste a comma-separated list), a branch already listed is not added again (exact match: "6.8" next
 * to "16.8.1"). The value is the comma-separated `supportedGoBranches` setting: a string in, a string out.
 *
 *     {module: BranchChips, name: 'settings.supportedGoBranches', labelText: t('Supported Group-Office branches')}
 *
 * @class GO.community.marketplaceserver.form.BranchChips
 * @extends GO.form.ChipsField
 */
class BranchChips extends ChipsField {
    static config = {
        /**
         * @member {String} className='GO.community.marketplaceserver.form.BranchChips'
         * @protected
         */
        className    : 'GO.community.marketplaceserver.form.BranchChips',
        labelPosition: 'inline',
        placeholder  : t('Type a branch and press Enter, e.g. 6.8')
    }

    /**
     * @summary Typed text → a branch, refused when empty or listed already.
     * @param {Object} config
     */
    construct(config) {
        super.construct({
            textInputToValue: text => {
                const branch = String(text).trim();
                return branch && !(this.value || []).includes(branch) ? branch : null
            },
            ...config
        })
    }

    /**
     * @summary The setting's text (or a list) as the branch list.
     * @param {String|String[]|null} value
     * @returns {String[]}
     */
    beforeSetValue(value) {
        return parseBranches(Array.isArray(value) ? value.join(',') : value)
    }

    /**
     * @summary The branches as the comma-separated setting.
     * @returns {String}
     */
    getSubmitValue() {
        return parseBranches((this.value || []).join(',')).join(',')
    }

    /**
     * @summary Changed when the branch list differs from the loaded one ("6.8, 25" equals "6.8,25").
     * @returns {Boolean}
     */
    get isDirty() {
        return !this.isSameValue(this.getSubmitValue(), this.originalConfig.value)
    }

    /**
     * @summary Same branches in the same order, whatever the spacing (GO.form.EntityPanel asks it).
     * @param {*} value
     * @param {*} original
     * @returns {Boolean}
     */
    isSameValue(value, original) {
        const list = v => parseBranches(Array.isArray(v) ? v.join(',') : v).join(',');
        return list(value) === list(original)
    }
}

export default Neo.setupClass(BranchChips);
