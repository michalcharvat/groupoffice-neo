import client from '../jmap/Client.mjs';
import {t}    from '../Translate.mjs';

/**
 * @summary A legacy ACL (core/aclGroup, ExtJS GO.grid.PermissionsPanel) as a SharePanel value.
 *
 * Legacy models (files folders, e-mail accounts and templates, sites) keep their ACL behind
 * core/aclGroup instead of JMAP; their dialogs show it in a SharePanel:
 *
 *     const {value, manage} = await loadAcl(aclId);
 *     sharePanel.readOnly = !manage;
 *     await sharePanel.setAclId(aclId, value);
 *     // on save
 *     await saveAcl(aclId, value, sharePanel.getSubmitValue());
 */

/**
 * @summary Loads a legacy ACL as {groupId: level} and whether the user manages it.
 * @param {Number|String} aclId
 * @returns {Promise<{value: Object, manage: Boolean}>}
 */
export async function loadAcl(aclId) {
    const {results = [], manage_permission} = await client.legacy('core/aclGroup/selectedStore', {model_id: aclId, limit: 0}),
          value = {};

    results.forEach(r => value[r.id] = +r.level);
    return {value, manage: !!manage_permission}
}

/**
 * @summary Saves the changes of a SharePanel value to a legacy ACL: added groups per level, changed levels, removed groups.
 * @param {Number|String} aclId
 * @param {Object} oldValue {groupId: level} as loaded
 * @param {Object} newValue {groupId: level|null} of the SharePanel
 * @returns {Promise<void>}
 */
export async function saveAcl(aclId, oldValue, newValue) {
    const added   = {},
          removed = [],
          changed = [];

    Object.entries(newValue || {}).forEach(([groupId, level]) => {
        const old = oldValue[groupId];

        if (!level) {
            old && removed.push(+groupId)
        } else if (!old) {
            (added[level] ??= []).push(+groupId)
        } else if (+old !== +level) {
            changed.push({id: +groupId, level: +level})
        }
    });

    for (const [level, ids] of Object.entries(added)) {
        await client.legacy('core/aclGroup/selectedStore', {model_id: aclId, add: JSON.stringify(ids), addAttributes: JSON.stringify({level: +level}), limit: 1})
    }

    for (const record of changed) {
        await client.legacy('core/aclGroup/updateRecord', {model_id: aclId, record: JSON.stringify(record)})
    }

    if (removed.length) {
        const response = await client.legacy('core/aclGroup/selectedStore', {model_id: aclId, delete_keys: JSON.stringify(removed), limit: 1});

        if (response.deleteSuccess === false) {
            throw new Error(response.deleteFeedback || t('Delete failed'))
        }
    }
}
