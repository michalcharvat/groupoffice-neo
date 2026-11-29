import client from '../jmap/Client.mjs';
import {escapeHtml, formatUserDateTime} from '../Format.mjs';
import {t} from '../Translate.mjs';
import {cellsHtml} from './cells.mjs';
import {creatorHtml} from './historyCells.mjs';
import PropertyList from './PropertyList.mjs';

/**
 * @summary "Info" card of a detail: who created and who last modified the record, and when.
 *
 * Reads `createdBy` / `modifiedBy` (also `ownedBy`, legacy `user_id` / `muser_id`) and `createdAt` /
 * `modifiedAt` (legacy formatted `ctime` / `mtime`) of the record; the users' names and avatars
 * come from Principal. GO.detail.Panel adds it as the `createModify` card, and shows it instead of
 * the `history` card for users without the history module (ExtJS go.detail.Panel.addHistory()).
 *
 *     {module: CreateModifyPanel, reference: 'info'}
 *     info.setRecord(record)   // a record of a legacy display response too
 * @class GO.detail.CreateModifyPanel
 * @extends GO.detail.PropertyList
 */
class CreateModifyPanel extends PropertyList {
    static config = {
        /**
         * @member {String} className='GO.detail.CreateModifyPanel'
         * @protected
         */
        className: 'GO.detail.CreateModifyPanel',
        title    : t('Info'),
        stateId  : 'create-modify-detail'
    }

    /**
     * @summary Card interface of GO.detail.Panel: shows the record, or hides the card without one.
     * @param {String|null} entity
     * @param {String|null} entityId
     * @param {Object|null} [record=null]
     */
    setEntity(entity, entityId, record=null) {
        this.setRecord(entityId ? record : null)
    }

    /**
     * @summary Shows created and modified of the record; a later call wins over a pending one.
     * @param {Object|null} record
     * @returns {Promise<void>}
     */
    async setRecord(record) {
        let me         = this,
            generation = me.generation = (me.generation || 0) + 1;

        const createdBy  = record ? record.createdBy || record.ownedBy || record.user_id || null : null,
              modifiedBy = record ? record.modifiedBy || record.muser_id || createdBy : null,
              createdAt  = record?.createdAt ? formatUserDateTime(record.createdAt) : record?.ctime || '',
              modifiedAt = record?.modifiedAt ? formatUserDateTime(record.modifiedAt) : record?.mtime || '';

        if (!record || (!createdBy && !modifiedBy && !createdAt && !modifiedAt)) {
            me.setHtml('');
            return
        }

        const ids        = [...new Set([createdBy, modifiedBy].filter(Boolean).map(String))],
              principals = {};

        try {
            ids.length && (await client.get('Principal', ids, ['id', 'name', 'avatarId']))
                .forEach(p => principals[String(p.id)] = p)
        } catch (e) {
            console.warn('CreateModifyPanel: cannot load users', e)
        }

        if (me.isDestroyed || generation !== me.generation) {
            return
        }

        const cell = (label, userId, date) => {
            const p = userId ? principals[String(userId)] : null;

            return ['s6 pad', label, {
                html: (userId ? creatorHtml({creatorName: p?.name || '', createdBy: userId, avatarId: p?.avatarId || ''}) : '')
                    + `<span class="go-create-modify-date">${escapeHtml(date)}</span>`
            }]
        };

        me.setHtml(cellsHtml([
            cell(t('Created'), createdBy, createdAt),
            cell(t('Modified'), modifiedBy, modifiedAt)
        ]))
    }
}

export default Neo.setupClass(CreateModifyPanel);
