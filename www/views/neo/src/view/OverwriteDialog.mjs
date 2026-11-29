import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';
import Toolbar   from '../../node_modules/neo.mjs/src/toolbar/Base.mjs';
import Button    from '../button/Button.mjs';
import Window, {headerTools} from '../Window.mjs';
import client    from '../jmap/Client.mjs';
import {decodeEntities} from '../Format.mjs';
import {fmt, t} from '../Translate.mjs';

/**
 * @summary "Do you wish to overwrite the file '{file}'?" with Yes / Yes to all / No / No to all
 * (ExtJS files FileBrowser.sendOverwrite(), dms MainPanel). The answer is the legacy `overwrite`
 * parameter of an upload queue (files/folder/processUploadQueue). `failed` lists the files the
 * server did not store so far (dms `response.failed`: no permission or an error).
 *
 *     const overwrite = await OverwriteDialog.ask({appName, windowId, file: 'a.txt'})          // null: cancelled
 *     const overwrite = await OverwriteDialog.ask({appName, windowId, file, failed: ['b.txt']})
 *     await OverwriteDialog.storeInFolder(blobs, folderId, this)                                  // asks per collision
 */
class OverwriteDialog extends Window {
    static config = {
        className: 'GO.view.OverwriteDialog',
        cls      : ['go-confirm-dialog', 'go-overwrite-dialog'],
        modal    : true,
        headerConfig: headerTools('close'),
        resizable: false,
        title    : t('File exists'),
        wrapperStyle: {left: 'calc(50vw - 240px)', top: '30vh', width: '480px'},
        containerConfig: {
            layout: {ntype: 'vbox', align: 'stretch'}
        },
        /**
         * Name of the file that exists
         * @member {String} file=''
         */
        file: '',
        /**
         * Names of the files that were not stored, shown below the question
         * @member {String[]} failed=[]
         */
        failed: []
    }

    /**
     * 'yes', 'yestoall', 'no', 'notoall' or null (cancelled)
     * @member {String|null} answer=null
     */
    answer = null

    /**
     * @summary Builds the question, the list of files not stored and the answer buttons.
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me     = this,
            answer = value => () => {
                me.answer = value;
                me.close()
            };

        me.items = [{
            ntype: 'component',
            cls  : ['go-confirm-message'],
            text : fmt(t("Do you wish to overwrite the file '{file}'?"), {file: me.file})
        }, ...me.failed?.length ? [{
            module   : Component,
            reference: 'failed',
            cls      : ['go-overwrite-failed'],
            vdom     : {cn: [
                {tag: 'p', text: t('These files were not stored (no permission, or an error):')},
                // text, not html: file names are user input
                {tag: 'ul', cn: me.failed.map(name => ({tag: 'li', text: String(name)}))}
            ]}
        }] : [], {
            module: Toolbar,
            cls   : ['go-dialog-buttons'],
            items : [{
                module : Button,
                text   : t('Cancel'),
                handler: () => me.close()
            }, '->', {
                module : Button,
                text   : t('No to all'),
                handler: answer('notoall')
            }, {
                module : Button,
                text   : t('No'),
                handler: answer('no')
            }, {
                module : Button,
                text   : t('Yes to all'),
                handler: answer('yestoall')
            }, {
                module : Button,
                ui     : 'primary',
                text   : t('Yes'),
                handler: answer('yes')
            }]
        }]
    }

    /**
     * @summary Opens the dialog and resolves with the answer when it closes.
     * @param {Object} config appName, windowId, file, [failed]
     * @returns {Promise<String|null>}
     */
    static ask(config) {
        return new Promise(resolve => {
            const dialog = Neo.create(OverwriteDialog, config);
            dialog.on('close', () => resolve(dialog.answer))
        })
    }

    /**
     * @summary Stores uploaded blobs in a legacy files folder (files/folder/processUploadQueue) one
     * blob at a time and asks on every name collision, so an answer applies to that file only
     * ("Yes to all" / "No to all" to the rest). Cancel leaves the rest unstored.
     * @param {Object[]} blobs uploader.uploadMany() results: {id|blobId, name, [subfolder]}
     * @param {String|Number} folderId destination folder
     * @param {Neo.component.Base} owner gives appName and windowId of the dialog; nothing more is asked once it is destroyed
     * @param {Function} [active] () => Boolean: once false (or the owner is destroyed) nothing is asked
     *     and a pending answer is dropped: the rest goes on as "No to all", files without a collision
     *     are still stored (e.g. the owner shows another entity now)
     * @returns {Promise<Boolean>} false when the user cancelled
     */
    static async storeInFolder(blobs, folderId, owner, active = () => true) {
        const asking = () => !owner.isDestroyed && active();

        let all = null; // 'yestoall' / 'notoall'

        for (const blob of blobs) {
            let overwrite = all || 'ask';

            for (;;) {
                const response = await client.legacy('files/folder/processUploadQueue', {
                    upload               : 1,
                    destination_folder_id: folderId,
                    overwrite,
                    blobs                : JSON.stringify([{id: blob.id || blob.blobId, name: blob.name, subfolder: blob.subfolder}])
                });

                if (!response.fileExists || overwrite !== 'ask') {
                    break
                }

                // with its folder path: two "report.pdf" of a folder upload are told apart
                const file   = [...blob.subfolder || [], decodeEntities(response.fileExists)].join('/'),
                      answer = asking() ? await OverwriteDialog.ask({appName: owner.appName, windowId: owner.windowId, file}) : null;

                if (!asking()) {
                    all = 'notoall';
                    break
                }

                if (!answer) {
                    return false
                }

                overwrite = answer;
                answer.endsWith('toall') && (all = answer);

                if (answer === 'no' || answer === 'notoall') {
                    break
                }
            }
        }

        return true
    }
}

export default Neo.setupClass(OverwriteDialog);
