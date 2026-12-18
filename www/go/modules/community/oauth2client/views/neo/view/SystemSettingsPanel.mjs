import EntityListPanel from '../../../../../../../views/neo/src/systemsettings/EntityListPanel.mjs';
import relations       from '../../../../../../../views/neo/src/Relations.mjs';
import {translator}    from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'oauth2client');

relations.register('Oauth2Client', {defaultClient: {store: 'DefaultClient', fk: 'defaultClientId'}});

/**
 * OAuth2 Client Settings card of System settings (oauth2client ClientGrid): the OAuth2
 * connections (Google, Azure, ...) e-mail accounts and single sign-on use
 */
class SystemSettingsPanel extends EntityListPanel {
    static config = {
        className : 'GO.community.oauth2client.view.SystemSettingsPanel',
        entity    : 'Oauth2Client',
        properties: ['id', 'name', 'clientId', 'projectId', 'defaultClientId'],
        relations : ['defaultClient'],
        dialog    : () => import('./ClientDialog.mjs'),
        columns   : [
            {text: t('ID'), field: 'id'},
            {text: t('Name'), field: 'name', flex: true},
            {text: t('Provider'), render: record => record.defaultClient?.name || ''},
            {text: t('Client ID'), field: 'clientId'},
            {text: t('Project ID'), field: 'projectId'}
        ]
    }
}

export default Neo.setupClass(SystemSettingsPanel);
