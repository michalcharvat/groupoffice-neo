import EntityListPanel from '../../../../../../../views/neo/src/systemsettings/EntityListPanel.mjs';
import {translator}    from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'ldapauthenticator');

/**
 * LDAP Authenticator card of System settings (ldapauthenticator ServerGrid): server profiles
 */
class SystemSettingsPanel extends EntityListPanel {
    static config = {
        className   : 'GO.community.ldapauthenticator.view.SystemSettingsPanel',
        entity      : 'LdapAuthServer',
        properties  : ['id', 'hostname', 'domains'],
        displayField: 'hostname',
        dialog      : () => import('./ServerDialog.mjs'),
        // the servers' domains are the choices of the default domain (go.login.DomainCombo)
        authDomains : true,
        columns     : [
            {text: 'ID', field: 'id'},
            {text: t('Hostname'), field: 'hostname', flex: true},
            {text: t('Domains'), render: server => (server.domains || []).map(d => d.name).join(', ')}
        ]
    }
}

export default Neo.setupClass(SystemSettingsPanel);
