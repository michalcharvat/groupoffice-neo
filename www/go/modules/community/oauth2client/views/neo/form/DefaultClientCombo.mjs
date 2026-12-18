import ComboBox     from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'oauth2client');

/**
 * @summary Pick an OAuth2 provider (ExtJS go.modules.community.oauth2client.DefaultClientCombo): the DefaultClients
 * (Google, Azure …) by name.
 *
 *     {module: DefaultClientCombo, required: true}
 *
 * @class GO.community.oauth2client.form.DefaultClientCombo
 * @extends GO.form.ComboBox
 */
class DefaultClientCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.oauth2client.form.DefaultClientCombo'
         * @protected
         */
        className    : 'GO.community.oauth2client.form.DefaultClientCombo',
        entity       : 'DefaultClient',
        name         : 'defaultClientId',
        properties   : ['id', 'name'],
        displayField : 'name',
        labelText    : t('Provider'),
        labelPosition: 'inline'
    }
}

export default Neo.setupClass(DefaultClientCombo);
