import {escapeHtml, fileSize} from '../../../../../views/neo/src/Format.mjs';
import {translator} from '../../../../../views/neo/src/Translate.mjs';
import {decodeEntities as decode, fileIcon, isFolder} from '../util.mjs';

const t = translator('legacy', 'files');

/**
 * @summary A link that opens in a new tab.
 * @param {String} url
 * @returns {{html: String}}
 */
const link = url => ({html: `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(url)}</a>`});

/**
 * @summary The fields of the file and folder detail (ModuleRegistry `detailFields` File and Folder), placed by
 * FileDetail's field card and the layout. One list for both: a field of the other kind has no value. The record is the
 * grid record completed by `files/file/display` or `files/folder/display`.
 * @module GO.legacy.files.view.fileFields
 */
export default [{
    // the preview over the name (no small avatar: thumbnails are pictures of the file)
    key  : 'name',
    label: () => t('Name'),
    cell : false,
    value: d => {
        const thumb = !isFolder(d) && d.thumbnail_url
            ? `<img class="go-files-thumb" src="${escapeHtml(d.thumbnail_url)}" alt="">`
            : `<i class="go-icon go-files-detail-icon">${fileIcon(d)}</i>`;

        return {html: `<div class="go-files-detail-head s12">${thumb}<h3>${escapeHtml(d.name)}</h3>` +
            (d.error ? `<p class="go-form-error">${escapeHtml(d.error)}</p>` : '') + '</div>'}
    }
}, {
    key  : 'path',
    label: () => t('Location'),
    value: d => decode(d.path)
}, {
    key  : 'url',
    label: () => t('URL'),
    value: d => isFolder(d) && d.url ? link(d.url) : ''
}, {
    key  : 'type',
    label: () => t('Type'),
    value: d => d.type
}, {
    key  : 'size',
    label: () => t('Size'),
    value: d => isFolder(d) ? '' : typeof d.size === 'number' || /^\d+$/.test(String(d.size ?? '')) ? fileSize(+d.size) : d.size
}, {
    key  : 'comment',
    label: () => t('Comment'),
    value: d => isFolder(d) ? d.comment : ''
}, {
    // ExtJS FolderPanel's CreateModifyPanel
    key  : 'ctime',
    label: () => t('Created at'),
    value: d => d.ctime
}, {
    key  : 'username',
    label: () => t('Created by'),
    value: d => decode(d.username)
}, {
    key  : 'mtime',
    label: () => t('Modified at'),
    value: d => d.mtime
}, {
    key  : 'musername',
    label: () => t('Modified by'),
    value: d => decode(d.musername)
}, {
    key  : 'locked',
    label: () => t('Locked by'),
    value: d => isFolder(d) ? '' : d.locked_user_name || (d.locked_user_id > 0 ? t('Yes') : '')
}, {
    key  : 'content_expire_date',
    label: () => t('Content expires at'),
    value: d => isFolder(d) ? '' : d.content_expire_date
}, {
    key  : 'download_link',
    label: () => t('Download link'),
    value: d => !isFolder(d) && d.download_link ? link(d.download_link) : ''
}];
