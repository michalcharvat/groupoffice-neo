import Button     from '../button/Button.mjs';
import NeoArray   from '../../node_modules/neo.mjs/src/util/Array.mjs';

/**
 * @summary One destination of a GO.navigation.BottomNavigationBar: an icon over its label, a count badge.
 *
 * Flutter's BottomNavigationBarItem. The `icon` is a Material Symbols ligature (`'task_alt'`) or the URL of a
 * picture (a module icon, `moduleIconUrl()` of GO.view.AppLauncher). The `badge` is a count like the module tab
 * badges (src/Badges.mjs): hidden at 0 or null. The bar sets `active`; the item states it as `aria-current="page"`
 * (a navigation, not a toggle: no `aria-pressed`).
 *
 *     {icon: 'task_alt', text: t('Tasks'), badge: 3}
 * @class GO.navigation.BottomNavigationBarItem
 * @extends GO.button.Button
 * @see GO.navigation.BottomNavigationBar
 */
class BottomNavigationBarItem extends Button {
    static config = {
        /**
         * @member {String} className='GO.navigation.BottomNavigationBarItem'
         * @protected
         */
        className: 'GO.navigation.BottomNavigationBarItem',
        /**
         * @member {String} ntype='go-bottom-navigation-bar-item'
         * @protected
         */
        ntype: 'go-bottom-navigation-bar-item',
        cls: ['go-bottom-nav-item'],
        iconPosition: 'top',
        /**
         * The item is the shown destination; set by its GO.navigation.BottomNavigationBar
         * @member {Boolean} active_=false
         * @reactive
         */
        active_: false,
        /**
         * Count on the icon, hidden at 0 or null
         * @member {Number|String|null} badge_=null
         * @reactive
         */
        badge_: null
    }

    /**
     * @summary Highlights the active destination and states it as `aria-current="page"`.
     * @param {Boolean} value
     * @param {Boolean} oldValue
     */
    afterSetActive(value, oldValue) {
        this[value ? 'addCls' : 'removeCls']('go-active');
        this.changeVdomRootKey('aria-current', value ? 'page' : null)
    }

    /**
     * @summary Shows the badge count, none at 0 or null.
     * @param {Number|String|null} value
     * @param {Number|String|null} oldValue
     */
    afterSetBadge(value, oldValue) {
        this.badgeText = value && value !== '0' ? String(value) : null
    }

    /**
     * @summary A Material ligature or a picture URL in the glyph node.
     * @param {String|null} value
     */
    afterSetIcon(value) {
        super.afterSetIcon(value);
        this.syncPicture()
    }

    /**
     * @summary Font Awesome iconCls wins over the icon, a picture too.
     * @param {String|null} value
     * @param {String|null} oldValue
     */
    afterSetIconCls(value, oldValue) {
        super.afterSetIconCls(value, oldValue);
        this.syncPicture()
    }

    /**
     * @summary Lets the bar report the tap.
     * @param {Object} data
     */
    onClick(data) {
        super.onClick(data);
        this.parent?.onItemClick?.(this)
    }

    /**
     * @summary Shows a picture in the glyph when `icon` is a URL (a ligature has no `/` or `.`): an `<img>`, whose
     * `src` attribute both vdom renderers escape (a CSS `url("...")` inside a `style` attribute would not be).
     * @protected
     */
    syncPicture() {
        let me      = this,
            {icon, iconCls, iconNode} = me,
            picture = !!icon && !iconCls && /[/.]/.test(icon);

        iconNode['aria-hidden'] = true; // the label names the item
        NeoArray.toggle(iconNode.cls, 'go-bottom-nav-picture', picture);

        if (picture) {
            NeoArray.remove(iconNode.cls, 'go-icon');
            delete iconNode.text;
            iconNode.cn        = [{tag: 'img', src: icon, alt: ''}];
            iconNode.removeDom = false
        } else {
            delete iconNode.cn
        }

        me.update()
    }
}

export default Neo.setupClass(BottomNavigationBarItem);
