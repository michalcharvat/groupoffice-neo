import ModuleRegistry from '../../../../../../views/neo/src/ModuleRegistry.mjs';
import client         from '../../../../../../views/neo/src/jmap/Client.mjs';
import {translator}   from '../../../../../../views/neo/src/Translate.mjs';

const t = translator('community', 'jitsimeet');

/**
 * Random room name of 16 hexadecimal characters (GOUI randomRoom()): Jitsi Meet refuses some characters, such as "-"
 * @returns {String}
 */
function roomName() {
    return Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * A new meeting (GOUI onlineMeetingServices.register('Jitsi Meet')): its URL, signed with a
 * JWT when the server requires one
 * @returns {Promise<String>}
 */
async function createMeeting() {
    const {list}   = await client.queryGet('Module', {filter: {package: 'community', name: 'jitsimeet'}, properties: ['id', 'settings']}),
          settings = list[0]?.settings || {},
          room     = roomName();

    if (!settings.videoJwtEnabled) {
        return settings.videoUri + room
    }

    const {jwt} = await client.call('community/jitsimeet/Auth/generateJWT', {room});
    return settings.videoUri + room + '?jwt=' + jwt
}

ModuleRegistry.register({
    package   : 'community',
    name      : 'jitsimeet',
    title     : 'Jitsi Meet',
    iconCls   : 'fa fa-video',
    capability: 'go:community:jitsimeet',
    systemSettings: {
        title  : 'Jitsi Meet',
        iconCls: 'fa fa-video',
        panel  : () => import('./view/SystemSettingsPanel.mjs')
    },
    /**
     * Online meeting service for the calendar's event dialog (GOUI onlineMeetingServices):
     * the dialog sets the event's location to the URL and appends the join text to its description
     */
    onlineMeeting: {
        name    : 'Jitsi Meet',
        create  : createMeeting,
        joinText: () => t('Join the online meeting now')
    }
});
