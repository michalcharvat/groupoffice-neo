import Text           from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';

/**
 * @summary Modules decorate every text field of the webclient: each Neo.form.field.Text (and its subclasses: text
 * area, number, combo, date, password …) is passed to the `onTextField` hook of the registered modules the user has
 * access to, once it is fully constructed (classic: an Ext.override of Ext.form.TextField.initComponent, e.g.
 * sf/aiassistant's dictation mic). The hook picks the fields it wants (type, readOnly, `field.parent`) and may add triggers or listen to
 * `focusEnter` / `focusLeave`.
 *
 * A field configured `decorate: false` is left out (e.g. a composer that has its own mic button). Fields created before
 * login (the login view) see only the modules registered by then.
 *
 *     ModuleRegistry.register({…, onTextField: field => field.on('focusEnter', () => {})});
 */
Text.prototype.decorate = true;

const {onAfterConstructed} = Text.prototype;

// after the whole onConstructed() chain of the subclass (JmapComboBox applies its pending value there): isConstructed
Text.prototype.onAfterConstructed = function() {
    onAfterConstructed.call(this);
    this.decorate !== false && ModuleRegistry.callHook('onTextField', this)
};
