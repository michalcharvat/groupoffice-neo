import Component from '../../node_modules/neo.mjs/src/component/Base.mjs';

const ICONS = {info: 'info', success: 'check_circle', warning: 'warning', danger: 'error'};

/**
 * @summary A notice: an icon and a message in a tinted box (classic `.info`, the settings panels'
 * "set in config.php" box), for a hint above a form, a batch note or a blocked action.
 *
 *     {module: Notice, text: t('Only the selected jobs are updated.')}
 *     {module: Notice, type: 'warning', html: t('Carried out by {name}').replace('{name}', escapeHtml(name))}
 *
 * `type`: info (default), success, warning or danger; `icon` replaces the type's icon. `text` is
 * plain text, `html` trusted markup (escape user data yourself). Styles: go/shared/_components.scss.
 *
 * @class GO.component.Notice
 * @extends Neo.component.Base
 */
class Notice extends Component {
    static config = {
        /**
         * @member {String} className='GO.component.Notice'
         * @protected
         */
        className: 'GO.component.Notice',
        baseCls  : ['go-notice'],
        /**
         * Material icon, null: the icon of the type
         * @member {String|null} icon_=null
         */
        icon_: null,
        /**
         * info, success, warning or danger
         * @member {String} type_='info'
         */
        type_: 'info',
        role : 'note',
        _vdom: {cn: [
            {tag: 'i', cls: ['go-icon'], 'aria-hidden': 'true', text: ''},
            {tag: 'div', cls: ['go-notice-text']}
        ]}
    }

    /**
     * @summary Shows the icon.
     */
    afterSetIcon() {
        this.renderType()
    }

    /**
     * @summary Shows the type's tint and icon.
     */
    afterSetType() {
        this.renderType()
    }

    /**
     * @summary Puts the text in the message node, not in the root like Neo.component.Base.
     * @param {String|null} value
     */
    afterSetText(value) {
        const node = this.vdom.cn[1];

        // the empty default must not clear an html config
        if (value == null && node.html) {
            return
        }

        delete node.html;
        node.text = value ?? '';
        // text replaces html: clear the config too, so setting the same html again applies
        value != null && this.html != null && (this.html = null);
        this.update()
    }

    /**
     * @summary Puts trusted markup in the message node.
     * @param {String|null} value
     */
    afterSetHtml(value) {
        const node = this.vdom.cn[1];

        if (value == null && node.text) {
            return
        }

        delete node.text;
        node.html = value ?? '';
        value != null && this.text != null && (this.text = null);
        this.update()
    }

    /**
     * @summary Tint class and icon of the type.
     * @protected
     */
    renderType() {
        let me   = this,
            type = ICONS[me.type] ? me.type : 'info';

        Object.keys(ICONS).forEach(key => me.toggleCls('go-notice-' + key, key === type));
        me.vdom.cn[0].text = me.icon || ICONS[type];
        me.update()
    }
}

export default Neo.setupClass(Notice);
