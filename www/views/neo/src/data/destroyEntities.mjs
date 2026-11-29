import client                    from '../jmap/Client.mjs';
import {escapeHtml, sanitizeHtml} from '../Format.mjs';
import {notifyError}             from '../Notify.mjs';
import {fmt, t}                  from '../Translate.mjs';
import ConfirmDialog from '../view/ConfirmDialog.mjs';

/**
 * @summary Asks "Confirm delete" for records: one by its name (or "the selected item"), several by their count.
 * @param {Neo.component.Base} owner the component the dialog belongs to
 * @param {Object[]} records
 * @param {Object} [options]
 * @param {String} [options.displayField='name'] name of a single record in the question
 * @returns {Promise<Boolean>} true on Yes
 */
export function confirmDelete(owner, records, {displayField = 'name'} = {}) {
    const name = records.length === 1 ? records[0][displayField] : null;

    return ConfirmDialog.ask({
        appName : owner.appName,
        windowId: owner.windowId,
        title   : t('Confirm delete'),
        message : records.length > 1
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
 * @returns {Promise<{destroyed: String[], failed: Object}|false>} the destroyed ids (strings) and the
 * set errors by id, false when nothing was destroyed (no records, "No", all refused, a failed request)
 */
export async function destroyEntities(owner, entity, records, {displayField = 'name'} = {}) {
    if (!records?.length) {
        return false
    }

    if (!await confirmDelete(owner, records, {displayField}) || owner.isDestroyed) {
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
