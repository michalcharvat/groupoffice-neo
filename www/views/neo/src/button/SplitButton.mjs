import Button from './Button.mjs';

/**
 * The main button of a center grid toolbar, as GO 26 draws it (classic `cls: 'primary'` button): a
 * primary rounded rectangle of the classic button height, a ▾ after the icon while it has a menu,
 * and disabled it keeps the primary colour, only faded.
 *
 *     {module: SplitButton, icon: 'add', tooltip: t('Add'), handler: () => me.onAdd()}
 *     {module: SplitButton, icon: 'add', tooltip: t('Add'), menu: [{text: t('Contact'), icon: 'person', handler: …}]}
 *
 * The whole button opens the menu (one click area, as classic); handler and menu work as in GO.button.Button.
 * @class GO.button.SplitButton
 * @extends GO.button.Button
 */
class SplitButton extends Button {
    static config = {
        className: 'GO.button.SplitButton',
        ui       : 'primary'
    }

    /**
     * @summary Adds the ▾ node, shown while the button has a menu. Last child: neo finds glyph, text, badge
     * and ripple by their index (badge and ripple are positioned, so the ▾ still follows the text).
     * @param {Object} config
     */
    construct(config) {
        super.construct(config);

        let me = this;

        me.addCls('go-split-button');
        me.getVdomRoot().cn.push({
            tag          : 'span',
            cls          : ['go-icon', 'go-split-button-arrow'],
            'aria-hidden': true,
            removeDom    : !me.menu,
            text         : 'arrow_drop_down'
        });
        me.update()
    }

    /**
     * @summary Shows the ▾ while there is a menu.
     * @param {Object|Object[]|null} value
     * @param {Object|Object[]|null} oldValue
     */
    afterSetMenu(value, oldValue) {
        super.afterSetMenu(value, oldValue);

        let arrow = this.getVdomRoot().cn[4];

        // afterSetMenu also runs inside super.construct(), before the arrow exists
        if (arrow) {
            arrow.removeDom = !value;
            this.update()
        }
    }
}

export default Neo.setupClass(SplitButton);
