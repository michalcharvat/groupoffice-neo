import TextField    from '../../node_modules/neo.mjs/src/form/field/Text.mjs';
import BoolCheckBox from '../form/BoolCheckBox.mjs';
import Dialog   from '../form/Dialog.mjs';
import {t}          from '../Translate.mjs';

/** AppPasswordScope protocols */
const PROTOCOLS = [
    {protocol: 'dav',        text: 'WebDAV, CalDAV, CardDAV'},
    {protocol: 'activesync', text: 'Microsoft ActiveSync'}
];

/**
 * @summary New app password (go.usersettings.AppPasswordDialog): a label and the protocols it may
 * log in to. The server generates the secret and returns it only in the create response
 * (`created.secret` of the save event): AppPasswordsPanel shows it once. Open it with
 * `values: {userId}`.
 */
class AppPasswordDialog extends Dialog {
    static config = {
        className   : 'GO.usersettings.AppPasswordDialog',
        entityName  : 'AppPassword',
        title       : t('New app password'),
        wrapperStyle: {height: 'auto', width: 'min(460px, 100vw)'}
    }

    onConstructed() {
        const promise = super.onConstructed();

        this.form.on('beforesave', event => this.onBeforeSave(event));

        return promise
    }

    /**
     * @summary One checkbox per protocol (scopes.dav: true) → scopes [{protocol: 'dav'}]. A new password
     * needs at least one protocol (go.usersettings.AppPasswordDialog: scopes allowBlank false): without one
     * the save is cancelled with an error.
     * @param {Object} event {data, isNew, cancel}
     * @protected
     */
    onBeforeSave(event) {
        const {data} = event;

        if (data.scopes && !Array.isArray(data.scopes)) {
            data.scopes = PROTOCOLS.filter(({protocol}) => data.scopes[protocol]).map(({protocol}) => ({protocol}))
        }

        if (event.isNew && !data.scopes?.length) {
            event.cancel = true;
            this.showError(t('Select at least one item'))
        }
    }

    createFormItems() {
        return [{
            module       : TextField,
            name         : 'label',
            labelText    : t('Label'),
            labelPosition: 'inline',
            required     : true
        }, {
            ntype: 'component',
            tag  : 'h4',
            cls  : ['go-apppassword-protocols'],
            text : t('Protocols')
        }, ...PROTOCOLS.map(({protocol, text}) => ({
            module    : BoolCheckBox,
            name      : 'scopes.' + protocol,
            valueLabel: text
        }))]
    }

    addCustomFields() {
        // AppPassword has no custom fields
    }
}

export default Neo.setupClass(AppPasswordDialog);
