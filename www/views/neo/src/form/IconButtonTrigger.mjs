import Trigger from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';

/**
 * @summary A field trigger showing a Material icon given by config, drawn like the core triggers (round dp(32)
 * button, trigger/Base.scss); a module needs no `::before` content rule of its own (classic ic-touch-app trigger of
 * sf/tours). Subclass it, or use it with a `handler` function:
 *
 *     {module: TextField, triggers: [{module: IconButtonTrigger, type: 'pick', icon: 'touch_app', tipText: t('Pick'),
 *         handler: field => field.pick()}]}
 *
 *     class PickTrigger extends IconButtonTrigger {
 *         static config = {className: 'GO.sf.tours.view.PickTrigger', type: 'pick', icon: 'touch_app'}
 *         onTriggerClick() {this.field.pick()}
 *     }
 *
 * `type` names the trigger in its field (neo: one trigger per type; default 'iconButton').
 * @class GO.form.IconButtonTrigger
 * @extends Neo.form.field.trigger.Base
 */
class IconButtonTrigger extends Trigger {
    static config = {
        /**
         * @member {String} className='GO.form.IconButtonTrigger'
         * @protected
         */
        className: 'GO.form.IconButtonTrigger',
        baseCls  : ['neo-field-trigger', 'go-trigger-icon-button'],
        // not 'icon': that is the decorative lead icon of AffixTrigger.mjs; two buttons on a field need own types
        type     : 'iconButton',
        /**
         * The Material icon (its ligature name), e.g. 'touch_app'
         * @member {String} icon='more_horiz'
         */
        icon     : 'more_horiz',
        /**
         * Tooltip and accessible name (not neo's `tooltip`, a tooltip component)
         * @member {String} tipText=''
         */
        tipText  : '',
        /**
         * (field, trigger) => void on a click; a method name as in neo (`handler` and `scope`) works too
         * @member {Function|String|null} handler=null
         */
        handler  : null
    }

    /**
     * @summary The icon and tooltip, in the vdom only: an update before the field renders would break the
     * trigger's vnode.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        // a button for the keyboard too: Tab reaches it, Enter and Space press it
        Object.assign(me.vdom, {'data-icon': me.icon, role: 'button', tabIndex: 0});
        me.addDomListeners({keydown: data => ['Enter', ' '].includes(data.key) && me.onTriggerClick(data), scope: me});

        if (me.tipText) {
            me.vdom.title          = me.tipText;
            me.vdom['aria-label'] = me.tipText
        }
    }

    /**
     * @summary Calls a `handler` function with the field, else neo's handler by name.
     * @param {Object} data
     * @protected
     */
    onTriggerClick(data) {
        typeof this.handler === 'function' ? this.handler(this.field, this) : super.onTriggerClick(data)
    }
}

export default Neo.setupClass(IconButtonTrigger);
