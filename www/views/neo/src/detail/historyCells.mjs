import {avatarHtml, escapeHtml} from '../Format.mjs';
import {t} from '../Translate.mjs';

/**
 * Cells of a history (LogEntry) grid (GO.detail.LogEntryGrid, in the detail panel and the history
 * module); creatorHtml() also in GO.detail.CreateModifyPanel. Their styles are global
 * (resources/scss/go/shared/_history.scss): neo loads a class's sheet only with that class.
 */

/**
 * The user who made the change: avatar and name
 * @param {Object} record LogEntry with creatorName, createdBy, avatarId
 * @returns {String} html
 */
export function creatorHtml(record) {
    const creator = record.creator,
          name    = creator?.name || (record.createdBy ? '' : t('Unknown user')),
          avatar  = avatarHtml(name || '?', ['go-avatar-small'], {blobId: creator?.avatarId});

    return `<span class="go-history-user">${avatar}<span>${escapeHtml(name)}</span></span>`
}

/**
 * The icon that opens GO.detail.HistoryDetailDialog, when the entry has changes
 * @param {*} changes
 * @returns {String} html
 */
export function changesHtml(changes) {
    return changes ? `<i class="go-icon go-history-changes" title="${escapeHtml(t('Show changes'))}">note</i>` : ''
}
