import {fieldset}        from '../../../../../../../views/neo/src/form/fieldset.mjs';
import SettingsPanel     from '../../../../../../../views/neo/src/systemsettings/Panel.mjs';
import {hint, textField} from '../../../../../../../views/neo/src/systemsettings/fields.mjs';
import {t}               from './util.mjs';

/**
 * @summary Mail domains card of System settings (GOUI SystemSettings): the module setting mailHost, used for the PTR,
 * SPF and MX checks. A core GO.systemsettings.Panel over the maildomains module's settings.
 * @class GO.community.maildomains.view.SystemSettingsPanel
 * @extends GO.systemsettings.Panel
 */
class SystemSettingsPanel extends SettingsPanel {
    static config = {
        /**
         * @member {String} className='GO.community.maildomains.view.SystemSettingsPanel'
         * @protected
         */
        className    : 'GO.community.maildomains.view.SystemSettingsPanel',
        modulePackage: 'community',
        moduleName   : 'maildomains'
    }

    /**
     * @summary The mail host field and its hint.
     * @returns {Object[]}
     */
    createFields() {
        return [fieldset(t('Mail domains'), [
            textField('mailHost', t('Mail hostname'), {flex: 'none'}),
            hint(t('The hostname of the mail system. Used for PTR, SPF and MX checks.'))
        ])]
    }
}

export default Neo.setupClass(SystemSettingsPanel);
