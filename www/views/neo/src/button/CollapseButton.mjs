import Button from './Button.mjs';
import {getState, setState} from '../State.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary Collapses and expands another component by toggling its `hidden` (GOUI collapsebtn()), e.g. a list
 * below a toolbar title. With a stateId the collapsed state is saved per user and restored after construction.
 *
 *     {module: CollapseButton, target: () => me.getReference('categoryList'), stateId: 'calendar-categories'}
 *
 * GO.detail.Card has its own collapse button in its title row.
 * @class GO.button.CollapseButton
 * @extends GO.button.Button
 */
class CollapseButton extends Button {
    static config = {
        className: 'GO.button.CollapseButton',
        cls      : ['small'],
        icon     : 'expand_less',
        /**
         * The component to collapse, or a function returning it (a sibling that does not exist yet when the
         * button is configured)
         * @member {Neo.component.Base|Function|null} target=null
         */
        target: null,
        /**
         * State id of the collapsed state (GOUI stateId, e.g. "comments-collapser"); null: not saved
         * @member {String|null} stateId=null
         */
        stateId: null
    }

    /** @member {Boolean} toggled=false clicked since construction: a state read later must not override it */
    toggled = false

    /**
     * @summary Shows the look of the target's state, then applies the saved state.
     * @returns {Promise<void>}
     */
    async onConstructed() {
        super.onConstructed();

        let me = this;

        me.setCollapsed(me.isCollapsed(), false);

        if (me.stateId) {
            // a stored JSON null is no state either
            const collapsed = (await getState(me.stateId, me.windowId))?.collapsed;
            me.isDestroyed || me.toggled || collapsed === undefined || me.setCollapsed(!!collapsed, false)
        }
    }

    /**
     * @returns {Neo.component.Base|null}
     */
    getTarget() {
        const {target} = this;
        return (typeof target === 'function' ? target() : target) || null
    }

    /**
     * @returns {Boolean}
     */
    isCollapsed() {
        return !!this.getTarget()?.hidden
    }

    /**
     * @param {Object} data
     */
    onClick(data) {
        // a double click collapses once (GOUI collapses in its guarded handler)
        this.isRepeatClick(data) || this.setCollapsed(!this.isCollapsed());
        super.onClick(data)
    }

    /**
     * @param {Boolean} collapsed
     * @param {Boolean} [save=true] save to stateId (a user's click)
     */
    setCollapsed(collapsed, save=true) {
        let me     = this,
            target = me.getTarget();

        // no (or a destroyed) target: nothing to show or save
        if (!target || target.isDestroyed) {
            return
        }

        target.hidden = collapsed;
        me.toggled = me.toggled || save;
        me.vdom['aria-expanded'] = String(!collapsed);
        me.set({
            icon   : collapsed ? 'expand_more' : 'expand_less',
            tooltip: collapsed ? t('Expand') : t('Collapse')
        });

        save && me.stateId && setState(me.stateId, {collapsed}, me.windowId)
    }
}

export default Neo.setupClass(CollapseButton);
