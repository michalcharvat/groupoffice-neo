import NeoDependencyLayer from '../../node_modules/neo.mjs/src/gantt/DependencyLayer.mjs';

/**
 * @summary neo's link overlay with the caller's text for a link's lag (`lagLabel` of GO.gantt.Gantt).
 * @class GO.gantt.DependencyLayer
 * @extends Neo.gantt.DependencyLayer
 */
class DependencyLayer extends NeoDependencyLayer {
    static config = {
        /**
         * @member {String} className='GO.gantt.DependencyLayer'
         * @protected
         */
        className: 'GO.gantt.DependencyLayer',
        /**
         * function(lag) => the label of a link with that signed lag in minutes; null: neo's text ("+90m")
         * @member {Function|null} lagLabel_=null
         * @reactive
         */
        lagLabel_: null
    }

    /**
     * @summary Draws the labels again with the new texts.
     * @param {Function|null} value
     * @param {Function|null} oldValue
     */
    afterSetLagLabel(value, oldValue) {
        this.onInputChange(oldValue)
    }

    /**
     * @summary The caller's label of a lag, or neo's; no label without a lag. The layer escapes it.
     * @param {Number} lag signed lag
     * @param {String} [lagUnit='minute']
     * @returns {String}
     * @protected
     */
    formatLag(lag, lagUnit='minute') {
        const text = super.formatLag(lag, lagUnit);

        return text && this.lagLabel ? String(this.lagLabel(Number(lag)) ?? '') : text
    }
}

export default Neo.setupClass(DependencyLayer);
