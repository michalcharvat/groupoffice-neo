import client                    from '../jmap/Client.mjs';
import {escapeHtml, sanitizeHtml} from '../Format.mjs';
import {notifyError}             from '../Notify.mjs';
import {fmt, t}                  from '../Translate.mjs';
import ConfirmDialog from '../view/ConfirmDialog.mjs';

/**
 * Own delete questions per JMAP entity (setDeleteMessage()): {message, title}
 * @type {Map<String, Object>}
 */
const deleteMessages = new Map();

/**
 * Owners whose delete runs (confirmation and Entity/set destroy): a second one is refused
 * @type {WeakSet<Object>}
 */
const deleting = new WeakSet();

/**
 * @summary Gives an entity its own delete question for every core delete (grid, detail, destroyEntities()), e.g. what
 * happens to the files on a server (classic sftp), and optionally its own dialog title (classic `Ext.MessageBox.confirm(t('Confirm'), …)`).
 * null restores the generic question and title.
 *
 *     setDeleteMessage('SftpAccount', records => fmt(t('Delete "{name}"? The files stay on the server.'), {name: records[0].name}))
 *     setDeleteMessage('JobQueueQueue', t('Jobs will be reassigned to the default queue.'), {title: t('Confirm')})
 * @param {String} entity JMAP entity
 * @param {String|Function|null} message plain text, or records => plain text (null or '': the generic question)
 * @param {Object} [options]
 * @param {String} [options.title] dialog title instead of "Confirm delete"
 */
export function setDeleteMessage(entity, message, {title} = {}) {
    message ? deleteMessages.set(entity, {message, title}) : deleteMessages.delete(entity)
}

/**
 * @summary Asks "Confirm delete" for records: one by its name (or "the selected item"), several by their count;
 * `message` and `title` (or the entity's setDeleteMessage()) replace the question and the dialog title.
 * @param {Neo.component.Base} owner the component the dialog belongs to
 * @param {Object[]} records
 * @param {Object} [options]
 * @param {String} [options.displayField='name'] name of a single record in the question
 * @param {String|Function} [options.message] the question, plain text or records => plain text
 * @param {String} [options.title] dialog title (default: the entity's setDeleteMessage() title, else "Confirm delete")
 * @param {String} [options.entity] JMAP entity whose setDeleteMessage() applies when there is no message or title
 * @returns {Promise<Boolean>} true on Yes
 */
export function confirmDelete(owner, records, {displayField = 'name', message, title, entity} = {}) {
    const name     = records.length === 1 ? records[0][displayField] : null,
          byEntity = (entity && deleteMessages.get(entity)) || {},
          own      = message || byEntity.message,
          text     = typeof own === 'function' ? own(records) : own;

    return ConfirmDialog.ask({
        appName : owner.appName,
        windowId: owner.windowId,
        title   : title || byEntity.title || t('Confirm delete'),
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
 * While the request runs the owner is masked "Deleting..." (classic GridTrait doDelete()); a second
 * delete of the same owner while one asks or runs returns false without asking.
 *
 *     await destroyEntities(this, 'SmtpAccount', [record]) && this.load()
 *
 * @param {Neo.component.Base} owner the component the dialog and the error belong to
 * @param {String} entity JMAP entity
 * @param {Object[]} records rows with an `id`
 * @param {Object} [options]
 * @param {String} [options.displayField='name'] name of a record in the question and the error list
 * @param {String|Function} [options.message] own question (see confirmDelete()); default: the entity's setDeleteMessage()
 * @param {String} [options.title] own dialog title (see confirmDelete())
 * @param {Boolean} [options.confirm=true] false: the caller asked already
 * @returns {Promise<{destroyed: String[], failed: Object}|false>} the destroyed ids (strings) and the
 * set errors by id, false when nothing was destroyed (no records, "No", all refused, a failed request)
 */
export async function destroyEntities(owner, entity, records, {displayField = 'name', message, title, confirm = true} = {}) {
    if (!records?.length || deleting.has(owner)) {
        return false
    }

    let response, masked = false;

    deleting.add(owner);

    try {
        if (confirm && !await confirmDelete(owner, records, {displayField, message, title, entity}) || owner.isDestroyed) {
            return false
        }

        masked = true;
        owner.isLoading = t('Deleting...');

        try {
            response = await client.call(entity + '/set', {destroy: records.map(record => record.id)})
        } catch (e) {
            owner.isDestroyed || notifyError(owner, e);
            return false
        }
    } finally {
        deleting.delete(owner);
        masked && !owner.isDestroyed && (owner.isLoading = false)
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
