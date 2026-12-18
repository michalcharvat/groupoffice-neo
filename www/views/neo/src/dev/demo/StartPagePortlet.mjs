import Component from '../../../node_modules/neo.mjs/src/component/Base.mjs';

/**
 * @summary Dev demo: a `multiple` start page portlet whose instances each keep their own text.
 *
 * Registered by the Dev module (src/dev/Index.mjs) as "Dev: several instances". Add it on the
 * start page more than once, give each a text in "Settings" (TextPrompt) and reload: every
 * instance keeps its own text, title and column.
 */
class StartPagePortlet extends Component {
    static config = {
        className: 'GO.dev.demo.StartPagePortlet',
        cls      : ['go-dev-page'],
        /**
         * The instance's settings ({text}), set by GO.legacy.summary.Portlet
         * @member {Object|null} settings_=null
         * @reactive
         */
        settings_: null
    }

    /**
     * @summary Shows the instance's id and text.
     * @param {Object|null} value
     * @param {Object|null} oldValue
     */
    afterSetSettings(value, oldValue) {
        this.text = `${this.instanceId}: ${value?.text ?? ''}`
    }
}

export default Neo.setupClass(StartPagePortlet);
