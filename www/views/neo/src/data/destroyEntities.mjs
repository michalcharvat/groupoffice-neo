import client                    from '../jmap/Client.mjs';
import {escapeHtml, sanitizeHtml} from '../Format.mjs';
import {notifyError}             from '../Notify.mjs';
import {fmt, t}                  from '../Translate.mjs';
import ConfirmDialog from '../view/ConfirmDialog.mjs';

/**
 * Own delete questions per JMAP entity (setDeleteMessage())
 * @type {Map<String, String|Function>}
 */
const deleteMessages = new Map();

/**
 * @summary Gives an entity its own delete question for every core delete (grid, detail, destroyEntities()), e.g. what
 * happens to the files on a server (classic sftp). null restores the generic question.
 *
 *     setDeleteMessage('SftpAccount', records => fmt(t('Delete "{name}"? The files stay on the server.'), {name: records[0].name}))
 * @param {String} entity JMAP entity
 * @param {String|Function|null} message plain text, or records => plain text (null or '': the generic question)
 */
export function setDeleteMessage(entity, message) {
    message ? deleteMessages.set(entity, message) : deleteMessages.delete(entity)
}

/**
 * @summary Asks "Confirm delete" for records: one by its name (or "the selected item"), several by their count;
 * `message` (or the entity's setDeleteMessage()) replaces the question.
 * @param {Neo.component.Base} owner the component the dialog belongs to
 * @param {Object[]} records
 * @param {Object} [options]
 * @param {String} [options.displayField='name'] name of a single record in the question
 * @param {String|Function} [options.message] the question, plain text or records => plain text
 * @param {String} [options.entity] JMAP entity whose setDeleteMessage() applies when there is no message
 * @returns {Promise<Boolean>} true on Yes
 */
export function confirmDelete(owner, records, {displayField = 'name', message, entity} = {}) {
    const name = records.length === 1 ? records[0][displayField] : null,
          own  = message || (entity && deleteMessages.get(entity)),
          text = typeof own === 'function' ? own(records) : own;

    return ConfirmDialog.ask({
        appName : owner.appName,
        windowId: owner.windowId,
        title   : t('Confirm delete'),
        message : text ? String(text) : records.length > 1
            ? fmt(t('Are you sure you want to delete the {count} items?'), {count: records.length})
            : name ? fmt(t("Are you sure you want to delete '{item}'?"), {item: name}) : t('Are you sure you want to delete the selected item?')
    })
}

/**
 * @summary Asks "Confirm delete" and destroys the records of a JMAP entity (Entity/set destroy).
 * Like classic GridTrait deleteSelected(), a partly failed delete is no exception: the items the server
 * refused (notDestroyed) are listed in one dialog, each with its name and the error description
 * (HTML, sanitised: e.g. amd/ports lists what uses a port). A failed request is an error notification.
 *
 *     await destroyEntities(this, 'SmtpAccount', [record]) && this.load()
 *
 * @param {Neo.component.Base} owner the component the dialog and the error belong to
 * @param {String} entity JMAP entity
 * @param {Object[]} records rows with an `id`
 * @param {Object} [options]
 * @param {String} [options.displayField='name'] name of a record in the question and the error list
 * @param {String|Function} [options.message] own question (see confirmDelete()); default: the entity's setDeleteMessage()
 * @returns {Promise<{destroyed: String[], failed: Object}|false>} the destroyed ids (strings) and the
 * set errors by id, false when nothing was destroyed (no records, "No", all refused, a failed request)
 */
export async function destroyEntities(owner, entity, records, {displayField = 'name', message} = {}) {
    if (!records?.length) {
        return false
    }

    if (!await confirmDelete(owner, records, {displayField, message, entity}) || owner.isDestroyed) {
        return false
    }

    let response;

    try {
        response = await client.call(entity + '/set', {destroy: records.map(record => record.id)})
    } catch (e) {
        owner.isDestroyed || notifyError(owner, e);
        return false
    }

    const failed    = response.notDestroyed || {},
          destroyed = (response.destroyed || []).map(String),
          refused   = records.filter(record => Object.hasOwn(failed, record.id));

    refused.length && !owner.isDestroyed && ConfirmDialog.alert({
        appName : owner.appName,
        windowId: owner.windowId,
        title   : t('Error'),
        messageHtml: escapeHtml(t('Could not delete some items:')) + '<ul>' + refused.map(record =>
            `<li><b>${escapeHtml(record[displayField] ?? record.id)}</b>: ${sanitizeHtml(client.constructor.describeSetError(failed[record.id]))}</li>`
        ).join('') + '</ul>'
    });

    return destroyed.length ? {destroyed, failed} : false
}
