import relations from '../Relations.mjs';
import {avatarHtml, formatUserDateTime} from '../Format.mjs';
import {t} from '../Translate.mjs';
import {cellsHtml, iconListHtml} from './cells.mjs';
import PropertyList from './PropertyList.mjs';

/**
 * @summary "Info" card of a detail: who created and who last modified the record, and when.
 *
 * Laid out as classic 26: two cells, each the user's avatar (the name as its tooltip), the date and
 * "Created" / "Modified" under it.
 *
 * Reads `createdBy` / `modifiedBy` (also `ownedBy`, legacy `user_id` / `muser_id`) and `createdAt` /
 * `modifiedAt` (legacy formatted `ctime` / `mtime`) of the record; the users' names and avatars
 * come from Principal (the default creator / modifier of GO.Relations). GO.detail.Panel adds it as the `createModify` card, and shows it instead of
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

        // the default creator / modifier relations (Principal), as HistoryPanel and CommentsPanel
        const users  = {createdBy, modifiedBy},
              render = () => me.setHtml(cellsHtml([
                  cell(t('Created'), users.creator, createdAt),
                  cell(t('Modified'), users.modifier, modifiedAt)
              ])),
              cell   = (label, user, date) => ['s6 pad', null, {block: true, html: iconListHtml([{
                  avatar: avatarHtml(user?.name || '', [], {blobId: user?.avatarId}),
                  value : String(date), // text: iconListHtml() takes an {html} object as markup
                  label
              }])}];

        // this record's dates at once, so the users of the previous record never show with it
        render();

        await relations.get('', [users], ['creator', 'modifier']);

        if (!me.isDestroyed && generation === me.generation) {
            render()
        }
    }
}

export default Neo.setupClass(CreateModifyPanel);
