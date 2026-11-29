import client     from '../jmap/Client.mjs';
import {fmt, t}   from '../Translate.mjs';
import TextPrompt from '../view/TextPrompt.mjs';

/** Length of core_link.description; Link::internalValidate() counts bytes (strlen) */
const MAX_LENGTH = 190;

/**
 * @summary UTF-8 length of a text, as the server counts it.
 * @param {String} value
 * @returns {Number}
 */
export const byteLength = value => new TextEncoder().encode(value).length;

/**
 * @summary Edits the description of a link (ExtJS go.links.EditLinkDialog): a text prompt that saves
 * through Link/set. An empty text clears the description.
 *
 *     const saved = await EditLinkDialog.edit(owner, link);   // link: {id, description}
 *
 * @class GO.links.EditLinkDialog
 * @extends GO.view.TextPrompt
 */
class EditLinkDialog extends TextPrompt {
    static config = {
        /**
         * @member {String} className='GO.links.EditLinkDialog'
         * @protected
         */
        className : 'GO.links.EditLinkDialog',
        title     : t('Edit link'),
        label     : t('Description'),
        allowEmpty: true,
        validator : value => byteLength(value) > MAX_LENGTH ? fmt(t('The maximum length for this field is {max}'), {max: MAX_LENGTH}) : null
    }

    /**
     * @summary Asks for the description of a link and saves it.
     * @param {Neo.component.Base} owner for appName / windowId of the dialog
     * @param {Object} link {id, description}
     * @returns {Promise<Boolean>} true when saved, false when cancelled or unchanged
     * @throws {Error} when the server refused it
     */
    static edit(owner, link) {
        return new Promise((resolve, reject) => {
            const dialog = Neo.create(EditLinkDialog, {appName: owner.appName, windowId: owner.windowId, value: link.description || ''});

            dialog.on('close', () => {
                const description = dialog.answer;

                if (description === null || description === (link.description || '')) {
                    resolve(false);
                    return
                }

                client.set('Link', {update: {[link.id]: {description}}}).then(() => resolve(true), reject)
            })
        })
    }
}

export default Neo.setupClass(EditLinkDialog);
