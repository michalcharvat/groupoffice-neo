import ComboBox     from '../../../../../../../views/neo/src/form/ComboBox.mjs';
import {translator} from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'oauth2client');

/**
 * @summary Pick an OAuth2 connection (ExtJS go.modules.community.oauth2client.ClientCombo): the Oauth2Clients by name,
 * with the `defaultClientId` of their provider; empty means no connection.
 *
 *     {module: ClientCombo, reference: 'oauth2ClientField', listeners: {change: ({value}) => …}}
 *
 * @class GO.community.oauth2client.form.ClientCombo
 * @extends GO.form.ComboBox
 */
class ClientCombo extends ComboBox {
    static config = {
        /**
         * @member {String} className='GO.community.oauth2client.form.ClientCombo'
         * @protected
         */
        className    : 'GO.community.oauth2client.form.ClientCombo',
        entity       : 'Oauth2Client',
        // the e-mail account property the module's backend listeners read and store
        name         : 'oauth2_client_id',
        properties   : ['id', 'name', 'defaultClientId'],
        displayField : 'name',
        labelText    : t('OAuth2 connection'),
        labelPosition: 'inline'
    }
}

export default Neo.setupClass(ClientCombo);
