import Component      from '../../node_modules/neo.mjs/src/component/Base.mjs';
import ModuleRegistry from '../ModuleRegistry.mjs';
import {t}            from '../Translate.mjs';

/**
 * @summary The empty state: a big Material icon over a line of plain text, centered in its slot.
 *
 * The one look for a slot that has nothing to show yet: GO.detail.Panel with nothing selected, a
 * module's own detail pane or a map before a selection. Modules use it instead of their own placeholder;
 * the icon defaults to the module's (ModuleRegistry), the text to "Select an item to see its details".
 *
 *     {module: EmptyState, moduleName: 'files', flex: 1}
 *
 * A detail pane that is not a GO.detail.Panel gives it `cls: ['go-selection-empty']` and toggles
 * `go-has-selection` on itself while it shows something (toggleCls()): without it only its toolbar
 * and this empty state show, with it the empty state hides. CSS does it, because hidden would remove
 * the DOM of the cards.
 *
 * @class GO.component.EmptyState
 * @extends Neo.component.Base
 */
class EmptyState extends Component {
    static config = {
        /**
         * @member {String} className='GO.component.EmptyState'
         * @protected
         */
        className: 'GO.component.EmptyState',
        baseCls  : ['go-empty-state'],
        /**
         * Material icon, null: the icon of moduleName, else 'description'
         * @member {String|null} icon_=null
         */
        icon_: null,
        /**
         * ModuleRegistry name of the module whose icon shows when `icon` is null, e.g. 'notes'
         * @member {String|null} moduleName_=null
         */
        moduleName_: null,
        /**
         * Plain text below the icon, null: "Select an item to see its details" (not the root's text, see afterSetText())
         * @member {String|null} text=null
         */
        text: null,
        _vdom: {cn: [
            {tag: 'i', cls: ['go-icon'], text: ''},
            {tag: 'p', text: ''}
        ]}
    }

    /**
     * @summary Shows the icon.
     */
    afterSetIcon() {
        this.renderIcon()
    }

    /**
     * @summary Shows the module's icon when there is no own icon.
     */
    afterSetModuleName() {
        this.renderIcon()
    }

    /**
     * @summary Puts the text in the paragraph, not in the root node like Neo.component.Base.
     * @param {String|null} value
     */
    afterSetText(value) {
        this.vdom.cn[1].text = value || t('Select an item to see its details');
        this.update()
    }

    /**
     * @summary Shows `icon`, else the icon of `moduleName`, else a generic one.
     * @protected
     */
    renderIcon() {
        let me = this;

        me.vdom.cn[0].text = me.icon || ModuleRegistry.get(me.moduleName)?.icon || 'description';
        me.update()
    }
}

export default Neo.setupClass(EmptyState);
