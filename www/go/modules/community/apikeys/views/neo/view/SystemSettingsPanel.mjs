import EntityListPanel from '../../../../../../../views/neo/src/systemsettings/EntityListPanel.mjs';
import {formatUserDateTime} from '../../../../../../../views/neo/src/Format.mjs';
import relations       from '../../../../../../../views/neo/src/Relations.mjs';
import {translator}    from '../../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'apikeys');

relations.register('Key', {user: {store: 'Principal', fk: 'userId'}});

/**
 * API keys card of System settings (GOUI apikeys SystemSettingsPanel + KeyGrid):
 * name, user, created. The access token is shown once, after creating a key (KeyDialog).
 */
class SystemSettingsPanel extends EntityListPanel {
    static config = {
        className : 'GO.community.apikeys.view.SystemSettingsPanel',
        entity    : 'Key',
        // accessToken (always null in a get): Key::getUserId() reads the user from the key's token and falls back to
        // the current user without it, so every key showed the viewing administrator
        properties: ['id', 'name', 'userId', 'accessToken', 'createdAt'],
        relations : ['user'],
        jmapSort  : [{property: 'createdAt', isAscending: true}],
        intro     : t('API keys can be used for other services to connect to the API. A website feeding contact information for example.'),
        addText   : t('Add key'),
        // GOUI KeyGrid: no edit, the token is set on create
        editable  : false,
        dialog    : () => import('./KeyDialog.mjs'),
        columns   : [
            {text: t('Name'),       field: 'name', flex: true, sortable: true},
            {text: t('User'),       render: record => record.user?.name || ''},
            {text: t('Created at'), render: record => formatUserDateTime(record.createdAt), sortable: 'createdAt'}
        ]
    }
}

export default Neo.setupClass(SystemSettingsPanel);
