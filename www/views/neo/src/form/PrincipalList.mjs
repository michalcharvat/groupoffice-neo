import TextList     from '../list/TextList.mjs';
import client       from '../jmap/Client.mjs';
import {avatarHtml, escapeHtml} from '../Format.mjs';
import {t}            from '../Translate.mjs';

/**
 * Avatar of a principal: its picture, or the initials of its name
 * @param {Object} principal {name, avatarId}
 * @param {String[]} [cls=['go-avatar-small']]
 * @param {Object} [options] {online}: true / false adds a presence dot (GO.Rtm.isOnline()), null none
 * @returns {String} HTML
 */
export function principalAvatarHtml(principal, cls=['go-avatar-small'], {online = null} = {}) {
    const name   = String(principal.name ?? ''),
          avatar = principal.avatarId
              ? `<img class="${['go-avatar', ...cls].join(' ')}" alt="" src="${escapeHtml(client.baseUrl + 'api/thumb.php?blob=' + encodeURIComponent(principal.avatarId) + '&w=64&h=64&zc=1')}">`
              : avatarHtml(name, cls);

    // presence (classic chat / rtm presence-online): a dot on the avatar, green while online
    return online === null ? avatar
        : `<span class="go-avatar-presence${online ? ' go-online' : ''}" title="${escapeHtml(online ? t('Online') : t('Offline'))}">${avatar}</span>`
}

/**
 * @summary A principal as a chip: avatar and its name, the name ends in an ellipsis (classic
 * `.go-history-user`; crew voyage detail, planning).
 * @param {Object} principal {name, avatarId}
 * @param {Object} [options] {small = true, online}: online as principalAvatarHtml()
 * @returns {String} HTML
 */
export function principalHtml(principal, {small = true, online = null} = {}) {
    return `<span class="go-principal">${principalAvatarHtml(principal, small ? ['go-avatar-small'] : [], {online})}<span>${escapeHtml(principal.name ?? '')}</span></span>`
}

/**
 * Picker list of PrincipalCombo: avatar, name and description (GOUI renders
 * <h3>name</h3><h4>description</h4>).
 */
class PrincipalList extends TextList {
    static config = {
        className: 'GO.form.PrincipalList',
        cls      : ['go-principal-list']
    }

    /**
     * @summary Avatar, the escaped name (or displayRenderer(record)) and the description
     * @param {Object} record
     * @returns {String} HTML
     */
    createItemContent(record) {
        const name = String((this.displayRenderer ? this.displayRenderer(record) : record.name) ?? '');

        return `${principalAvatarHtml(record)}<span class="go-principal-text"><span class="go-principal-name">${escapeHtml(name)}</span>`
            + (record.description ? `<span class="go-principal-description">${escapeHtml(record.description)}</span>` : '')
            + '</span>'
    }
}

export default Neo.setupClass(PrincipalList);
