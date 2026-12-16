import Container from '../../node_modules/neo.mjs/src/container/Base.mjs';
import Button    from '../button/Button.mjs';
import client    from '../jmap/Client.mjs';
import {t}       from '../Translate.mjs';

/**
 * @summary "Tools" card of System settings (go.tools.SystemSettingsTools), for administrators:
 * maintenance scripts that each open in a new browser tab and print their output there.
 * The controller actions check for an administrator themselves.
 *
 * Each tool is a GO.button.Button with a `url` (a link to a new tab), in a list under the title.
 *
 * Not ported: "Clear calendar holiday cache" (calendar/calendar/truncateHolidays). It needs
 * the legacy calendar module, which 26.x no longer registers, so the ExtJS card never shows it.
 */
class SystemSettingsTools extends Container {
    static config = {
        className: 'GO.tools.SystemSettingsTools',
        baseCls  : ['go-systemsettings-panel', 'go-systemsettings-tools', 'neo-container'],
        layout   : null
    }

    /**
     * The tools the user can run: [name, URL]
     * @returns {Array[]}
     */
    static tools() {
        const url = (route, params) => client.legacyUrl(route, params);

        return [
            [t('System check'),                           client.baseUrl + 'install/gotest.php'],
            [t('Database check'),                         url('maintenance/checkDatabase')],
            [t('Update search index'),                    url('maintenance/buildSearchCache')],
            [t('Update search index (Complete rebuild)'), url('maintenance/buildSearchCache', {reset: 1})],
            [t('Rebuild principals'),                     url('maintenance/buildPrincipals')],
            [t('Remove duplicate contacts and events'),   url('maintenance/removeDuplicates')],
            ...client.hasCapability('go:legacy:files')      ? [[t('Sync file system'),        url('files/folder/syncFileSystem')]] : [],
            ...client.hasCapability('go:legacy:filesearch') ? [[t('Update filesearch index'), url('filesearch/filesearch/sync')]]  : []
        ]
    }

    /**
     * @summary Builds the title and a link button per admin tool.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        this.add([
            {ntype: 'component', tag: 'h3', cls: ['go-tools-title'], text: t('Admin tools')},
            ...SystemSettingsTools.tools().map(([text, url]) => ({module: Button, cls: ['go-tools-link'], text, url}))
        ])
    }
}

export default Neo.setupClass(SystemSettingsTools);
