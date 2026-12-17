import NeoArray from '../../node_modules/neo.mjs/src/util/Array.mjs';
import Trigger  from '../../node_modules/neo.mjs/src/form/field/trigger/Base.mjs';

/**
 * @summary A unit or a fixed text inside a text field's box (Material / classic GO suffix and prefix
 * adornment): "bar" after a pressure, "€" before an amount. It sits in neo's trigger slot, so the field keeps
 * its outer width and the rows of a form line up; it is no part of the value and takes no click (a click puts
 * the cursor in the field). The input names it in `aria-describedby`, so a screen reader reads it with the
 * label. Works on any neo text based field (TextField, NumberField, TextArea: there top right on the first line, …);
 * use the helpers:
 *
 *     import {prefix, suffix} from '…/views/neo/src/form/AffixTrigger.mjs';
 *     {module: TextField, name: 'comment', labelText: t('Comment'), triggers: [suffix(question.unit)]}
 *     {module: NumberField, name: 'price', labelText: t('Price'), triggers: [prefix('€')]}
 * @class GO.form.AffixTrigger
 * @extends Neo.form.field.trigger.Base
 */
class AffixTrigger extends Trigger {
    static config = {
        /**
         * @member {String} className='GO.form.AffixTrigger'
         * @protected
         */
        className: 'GO.form.AffixTrigger',
        baseCls  : ['go-field-affix'],
        /**
         * neo's trigger type (the trigger's id): one suffix and one prefix (GO.form.PrefixTrigger) per field
         * @member {String} type='suffix'
         */
        type     : 'suffix',
        // next to the input: after it (DESC) or before it (ASC) of the other triggers
        weight   : 100,
        /**
         * The text, shown as text (neo's component `text`, escaped)
         * @member {String|null} text=null
         */
        text     : null,
        _vdom    : {tag: 'span'}
    }

    /**
     * @summary Shows the text, an empty one hides the trigger.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetText(value, oldValue) {
        super.afterSetText?.(value, oldValue);

        let me = this;

        me.vdom.removeDom = value == null || value === '';
        // a hidden text describes nothing
        me.field && me.describe(me.field, !me.vdom.removeDom);
        me.update()
    }

    /**
     * @summary The field's input names the text in aria-describedby.
     * @param {Neo.form.field.Text|null} value
     * @param {Neo.form.field.Text|null} oldValue
     */
    afterSetField(value, oldValue) {
        super.afterSetField(value, oldValue);

        oldValue && this.describe(oldValue, false);
        value && this.describe(value, !this.vdom.removeDom)
    }

    /**
     * @summary Adds this trigger's id to the field input's aria-describedby, or removes it.
     * @param {Neo.form.field.Text} field
     * @param {Boolean} add
     * @protected
     */
    describe(field, add) {
        const input = !field.isDestroyed && field.getInputEl?.();

        if (input) {
            const ids = String(input['aria-describedby'] || '').split(/\s+/).filter(Boolean);

            NeoArray[add ? 'add' : 'remove'](ids, this.id);

            if (ids.length) input['aria-describedby'] = ids.join(' ');
            else delete input['aria-describedby']
        }
    }

    /**
     * @summary A removed trigger leaves no id in the input's aria-describedby.
     * @param {Boolean} [updateParentVdom]
     * @param {Boolean} [silent]
     */
    destroy(updateParentVdom, silent) {
        this.field && this.describe(this.field, false);
        super.destroy(updateParentVdom, silent)
    }

    /**
     * @summary Stays shown on a read-only field (neo hides every trigger there): it is part of the shown value.
     * @param {Boolean} value
     * @returns {Boolean}
     */
    beforeSetHidden(value) {
        return false
    }

    /**
     * @summary The text takes no click: neo puts the focus in the input (the trigger's data-focus).
     */
    onTriggerClick() {}
}

Neo.setupClass(AffixTrigger);

/**
 * @summary The prefix variant of GO.form.AffixTrigger (neo keys a field's triggers by the class's `type`).
 * @class GO.form.PrefixTrigger
 * @extends GO.form.AffixTrigger
 */
class PrefixTrigger extends AffixTrigger {
    static config = {
        /**
         * @member {String} className='GO.form.PrefixTrigger'
         * @protected
         */
        className: 'GO.form.PrefixTrigger',
        align    : 'start',
        cls      : ['go-field-prefix'],
        type     : 'prefix'
    }
}

Neo.setupClass(PrefixTrigger);

/**
 * @summary A Material icon at the start of the field box (GOUI Field `icon`, e.g. "search" in a search field).
 * Decorative: the input does not name it in aria-describedby.
 *
 *     {module: TextField, name: 'username', labelText: t('Username'), triggers: [icon('alternate_email')]}
 * @class GO.form.IconTrigger
 * @extends GO.form.PrefixTrigger
 */
class IconTrigger extends PrefixTrigger {
    static config = {
        /**
         * @member {String} className='GO.form.IconTrigger'
         * @protected
         */
        className: 'GO.form.IconTrigger',
        cls      : ['go-field-prefix', 'go-field-icon', 'go-icon'],
        type     : 'icon',
        // before a prefix text
        weight   : 90,
        _vdom    : {tag: 'i', 'aria-hidden': 'true'}
    }

    /**
     * @summary The icon is decoration: nothing to describe.
     */
    describe() {}
}

Neo.setupClass(IconTrigger);

export {IconTrigger, PrefixTrigger};
export default AffixTrigger;

/**
 * @summary A unit after the value inside the field box.
 * @param {String} text
 * @returns {Object} a trigger config for the field's `triggers`
 */
export function suffix(text) {
    return {module: AffixTrigger, text}
}

/**
 * @summary A fixed text before the value inside the field box.
 * @param {String} text
 * @returns {Object} a trigger config for the field's `triggers`
 */
export function prefix(text) {
    return {module: PrefixTrigger, text}
}

/**
 * @summary A Material icon at the start of the field box (GOUI Field `icon`).
 * @param {String} name Material icon name, e.g. 'search'
 * @returns {Object} a trigger config for the field's `triggers`
 */
export function icon(name) {
    return {module: IconTrigger, text: name}
}
