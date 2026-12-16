import SwipeItem from './SwipeItem.mjs';
import {avatarColor, initials, thumbUrl} from '../Format.mjs';

/**
 * @summary A row of a phone list (Material list tile): an optional leading avatar or icon, then the title with a
 * short trailing text (a date), a subtitle and an optional third line (body), each one line with an ellipsis.
 *
 * The list owns what a row shows: its `tile` function maps a record to
 *
 *     {title, subtitle, subtitleIcon, body, trailing, leading}
 *
 * `leading` is an avatar `{name, blobId, color, icon, square}` (as Format avatarVdom(); `square: true` gives a
 * square avatar with slightly rounded corners, e.g. for an organization) or a material symbol name (String); empty slots are left out. `body` shows only in a list with `lines: 3`. The nodes are built once; a recycled row
 * only changes texts and styles (GO.list.SwipeItem: a touch gesture stops when its node leaves the DOM).
 * @class GO.list.ListTile
 * @extends GO.list.SwipeItem
 * @see GO.list.PhoneList
 */
class ListTile extends SwipeItem {
    static config = {
        /**
         * @member {String} className='GO.list.ListTile'
         * @protected
         */
        className: 'GO.list.ListTile',
        /**
         * @member {String[]} baseCls=['go-swipe-item', 'go-list-tile']
         * @protected
         */
        baseCls: ['go-swipe-item', 'go-list-tile']
    }

    /**
     * The GO.list.PhoneList the row belongs to
     * @member {GO.list.PhoneList|null} list
     */
    get list() {
        return this.parent || null
    }

    /**
     * @summary Paints the first record again: while the config was applied the row may not have known its list yet.
     */
    onConstructed() {
        super.onConstructed();
        this.paintFront(this.vdom.cn[2], this.record)
    }

    /**
     * @summary Paints the front (and an open row's actions) again, e.g. after the list's `lines` or the names its `tile` reads changed.
     */
    repaint() {
        this.paintFront(this.vdom.cn[2], this.record);
        // an open row's actions may read the record too (text / icon functions)
        this.swipe && this.paintSwipe();
        this.isConstructed && this.update()
    }

    /**
     * @summary Fills the slots with what the list's `tile` makes of the record.
     * @param {Object} front vdom of the front
     * @param {Object|null} record
     */
    paintFront(front, record) {
        const list = this.list,
              tile = (record && list?.tile?.(record, list)) || {},
              {leading} = tile;

        front.cn ??= ListTile.slots();

        const [lead, text]                    = front.cn,
              [img, avatar, icon]             = lead.cn,
              [line1, subtitle, body]         = text.cn,
              [title, trailing]               = line1.cn,
              [subtitleIcon, subtitleText]    = subtitle.cn,
              avatarOf                        = typeof leading === 'object' && leading ? leading : null,
              showBody                        = list?.lines === 3;

        title.text    = tile.title ?? '';
        trailing.text = tile.trailing ?? '';
        trailing.removeDom = !tile.trailing;

        subtitleText.text     = tile.subtitle ?? '';
        subtitleIcon.text     = tile.subtitleIcon ?? '';
        subtitleIcon.removeDom = !tile.subtitleIcon;
        subtitle.removeDom    = !tile.subtitle && !tile.subtitleIcon;

        body.text      = showBody ? tile.body ?? '' : '';
        body.removeDom = !showBody || !tile.body;

        lead.removeDom = !leading;
        img.removeDom  = !avatarOf?.blobId;
        img.src        = avatarOf?.blobId ? thumbUrl(avatarOf.blobId, 80) : null;

        // initials (or the avatar's icon) on a colour from the name
        const name = String(avatarOf?.name ?? '');

        avatar.removeDom = !avatarOf || !!avatarOf.blobId;
        avatar.cls       = ['go-avatar', ...avatarOf?.icon ? ['go-icon'] : [], ...avatarOf?.square ? ['go-avatar-square'] : []];
        img.cls          = avatarOf?.square ? ['go-avatar', 'go-avatar-square'] : ['go-avatar'];
        avatar.text      = avatarOf ? avatarOf.icon || initials(name) : '';
        avatar.style     = {backgroundColor: avatarOf ? (avatarOf.color ? '#' + String(avatarOf.color).replace('#', '') : avatarColor(name)) : null};
        img.title = avatar.title = avatarOf ? name : null;

        icon.removeDom = typeof leading !== 'string';
        icon.text      = typeof leading === 'string' ? leading : ''
    }

    /**
     * @summary The tile's nodes, built once per row.
     * @returns {Object[]} vdom of the front's children
     */
    static slots() {
        return [
            {cls: ['go-list-tile-leading'], cn: [
                {tag: 'img', cls: ['go-avatar'], alt: ''},
                {tag: 'span', cls: ['go-avatar']},
                {tag: 'i', cls: ['go-icon']}
            ]},
            {cls: ['go-list-tile-text'], cn: [
                {cls: ['go-list-tile-line'], cn: [
                    {tag: 'span', cls: ['go-list-tile-title']},
                    {tag: 'span', cls: ['go-list-tile-trailing']}
                ]},
                {cls: ['go-list-tile-subtitle'], cn: [
                    {tag: 'i', cls: ['go-icon']},
                    {tag: 'span'}
                ]},
                {cls: ['go-list-tile-body']}
            ]}
        ]
    }
}

export default Neo.setupClass(ListTile);
