import Base from '../../../node_modules/neo.mjs/src/main/addon/Base.mjs';

/**
 * @summary Main thread side of src/download.mjs: downloads a file through a clicked `<a download>`.
 *
 * Setting location.href instead (Neo.Main.redirectTo) fires beforeunload, and neo then disconnects the window from
 * the shared worker even though the page stays: the window no longer reacts. Loaded per window:
 *     await Neo.Main.importAddon({name: 'WS/Download', windowId})
 * @class GO.main.addon.Download
 * @extends Neo.main.addon.Base
 */
class Download extends Base {
    static config = {
        className: 'GO.main.addon.Download',
        // no library files to load
        preloadFilesDelay: false,
        remote: {
            app: ['download', 'downloadContent']
        }
    }

    /**
     * @summary Clicks a hidden `<a download>` for the URL.
     * @param {String} url
     * @param {String} fileName '' lets the server's Content-Disposition (or the URL) name the file
     */
    clickLink(url, fileName) {
        const a = document.createElement('a');

        a.href     = url;
        a.download = fileName;
        a.hidden   = true;
        document.body.appendChild(a);
        a.click();
        a.remove()
    }

    /**
     * @summary Downloads the file a URL answers with.
     * @param {Object} data
     * @param {String} data.url same origin URL that answers with a file (Content-Disposition: attachment)
     */
    download({url}) {
        this.clickLink(url, '')
    }

    /**
     * @summary Downloads content built in the App worker (a JSON export) as a file with the given name.
     * @param {Object} data
     * @param {String} data.content the file's text
     * @param {String} data.fileName name the browser saves it under
     * @param {String} data.type MIME type
     */
    downloadContent({content, fileName, type}) {
        const url = URL.createObjectURL(new Blob([content], {type}));

        this.clickLink(url, fileName);
        // the click starts the download synchronously; revoke after it took the blob
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
}

export default Neo.setupClass(Download);
