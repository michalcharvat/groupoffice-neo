import Window, {headerTools} from '../../../../../views/neo/src/Window.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import Main from './Main.mjs';

const t = translator('legacy', 'files');

/**
 * The open browser per browser window: a new folder reuses it, like the classic hidden window
 * @type {Map<String, GO.legacy.files.view.FileBrowserWindow>}
 */
const open = new Map();

/**
 * @summary The files of an entity in a window over the page (ExtJS GO.files.openFolder(): GO.Window "File browser"
 * with a GO.files.FileBrowser rooted at the entity's folder). The tree starts at that folder, the page route stays
 * on the record. Phones show it full screen (GO.Window).
 *
 *     FileBrowserWindow.open({appName, windowId, rootId: 12, folderId: 15})
 *
 * Other code opens it through ModuleRegistry `openFolder` (core GO.detail.FilesPanel, site).
 * @class GO.legacy.files.view.FileBrowserWindow
 * @extends GO.Window
 */
class FileBrowserWindow extends Window {
    static config = {
        className   : 'GO.legacy.files.view.FileBrowserWindow',
        cls         : ['go-files-browser-window'],
        headerConfig: headerTools('maximize', 'close'),
        title       : t('File browser'),
        stateId     : 'go-files-browser-win',
        wrapperStyle: {
            height: 'min(800px, 90vh)',
            // classic 1200; ModulePanel turns the tree into a drawer up to 1200px of its own width
            width : 'min(1280px, 100vw)'
        },
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * The entity's folder: the root of the tree
         * @member {Number|String|null} rootId=null
         */
        rootId: null
    }

    /**
     * @summary Hosts the files Main panel rooted at `rootId`.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        this.items = [{
            module      : Main,
            reference   : 'main',
            // own splitter state: not the module's
            stateName   : 'files-browser',
            rootFolderId: this.rootId,
            flex        : 1
        }]
    }

    /**
     * @summary Opens `folderId` below the root (a subfolder clicked in a detail panel).
     * @param {Number|String} folderId
     * @returns {Promise<void>}
     */
    async showFolder(folderId) {
        const main    = this.getReference('main'),
              request = main.rootRequest;

        await main.initialLoad;

        // a setRoot() meanwhile shows another record's folder
        if (!main.isDestroyed && request === main.rootRequest && String(folderId) !== String(main.folderId)) {
            main.revealFolder(String(folderId));
            await main.openFolder(folderId, {setRoute: false})
        }
    }

    /**
     * @summary Opens the browser of the browser window, rooted at `rootId`; reuses an open one with the new root.
     * @param {Object} options
     * @param {String} options.appName
     * @param {String} options.windowId
     * @param {Number|String} options.rootId the entity's folder
     * @param {Number|String} [options.folderId=rootId] folder to show
     * @returns {Promise<GO.legacy.files.view.FileBrowserWindow>}
     */
    static async open({appName, windowId, rootId, folderId=rootId}) {
        let win = open.get(windowId);

        if (win && !win.isDestroyed && !win.isClosing) {
            if (String(rootId) === String(win.getReference('main').rootFolderId)) {
                await win.showFolder(folderId)
            } else {
                try {
                    await win.getReference('main').setRoot(rootId, folderId)
                } catch (e) {
                    // the previous record's files must not stay open under the new record
                    win.close();
                    throw e
                }
            }
            return win
        }

        win = Neo.create(FileBrowserWindow, {appName, windowId, rootId});
        open.set(windowId, win);
        win.on('close', () => open.get(windowId) === win && open.delete(windowId));
        String(folderId) !== String(rootId) && await win.showFolder(folderId);
        return win
    }
}

export default Neo.setupClass(FileBrowserWindow);
