import List from './List.mjs';

/** The emojis of the ExtJS go.menu.EmojiMenu: faces, cats, monkeys, hands, objects */
const EMOJIS = [
    '😁','😂','😃','😄','😅','😆','😉','😊','😋','😌','😍',
    '😏','😒','😓','😔','😖','😘','😚','😜','😝','😞','😠',
    '😡','😢','😣','😤','😥','😨','😩','😪','😫','😭','😰',
    '😱','😲','😳','😵','😷',
    '😸','😹','😺','😻','😼','😽','😾','😿','🙀',
    '🙈','🙉','🙊',
    '👀','👂','👃','👄','👅','👆','👇','👈','👉','👊','👋',
    '👌','👍','👎','👏','👐','💪','✊','✋','✌','🙌','🙏',
    '💤','💰','💼','📁','💿','📄','📅','📋','📎','📒','📖',
    '📝','📠','📞','📦','📧','📷','🔊','🔍','🔔','🔗','🔖',
    '🕐','📍','🐒','🏠','🏢','🏁','🎧','🎉','🎈','🎄','🎂',
    '🍰','🎁','🍺','🍷','☕','❤️'
];

/**
 * @summary Emoji picker menu (ExtJS go.menu.EmojiMenu): a grid of emojis, a click fires
 * `emojiSelect` {emoji} (neo lists already fire `select` for the item selection).
 *
 *     EmojiMenu.showAt({appName, windowId, target: buttonId, listeners: {emojiSelect: ({emoji}) => ...}})
 *
 * @class GO.menu.EmojiMenu
 * @extends GO.menu.List
 */
class EmojiMenu extends List {
    static config = {
        className: 'GO.menu.EmojiMenu',
        cls      : ['go-menu', 'go-emojimenu']
    }

    /**
     * @summary One item per emoji.
     * @param {Object} config
     */
    construct(config) {
        // ids are indexes: an emoji is no valid DOM id
        config.items = EMOJIS.map((emoji, index) => ({
            id     : 'e' + index,
            text   : emoji,
            handler: () => this.fire('emojiSelect', {emoji})
        }));

        super.construct(config)
    }
}

export default Neo.setupClass(EmojiMenu);
