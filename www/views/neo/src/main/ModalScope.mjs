import NeoModalScope from '../../node_modules/neo.mjs/src/main/ModalScope.mjs';
import DomAccess     from '../../node_modules/neo.mjs/src/main/DomAccess.mjs';

const level = node => parseInt(getComputedStyle(node).zIndex) || 0;

/**
 * @summary While a modal dialog is open, what is painted above it stays usable: row menus, toasts, a window opened from
 * the dialog, an editor's own menu.
 *
 * neo makes every child of the body inert except the dialog and the floating components it knows as the dialog's own
 * (`data-neo-dialog-owner`, from their parentComponent). GO's menus are opened at a DOM id and main-thread addons add plain
 * nodes, so neither has such an owner: they could not be clicked or focused, and Escape in a menu closed the dialog.
 * @class GO.main.ModalScope
 * @extends Neo.main.ModalScope
 */
class ModalScope extends NeoModalScope {
    static config = {
        /**
         * @member {String} className='GO.main.ModalScope'
         * @protected
         */
        className: 'GO.main.ModalScope'
    }

    /**
     * The owner each node got here, not from neo
     * @member {WeakMap} adopted
     */
    adopted = new WeakMap()

    /**
     * @summary Gives the nodes above the top modal dialog that dialog as their owner, and takes it back once they are below.
     */
    refresh() {
        super.refresh();

        const {modalMask} = DomAccess,
              // neo keeps the mask right below the top modal dialog and removes it when there is none
              holder      = modalMask.isConnected && modalMask.nextElementSibling;

        if (!holder) {
            return
        }

        const {adopted} = this,
              id        = this.getNodeId(holder),
              nodes     = [...document.body.children],
              index     = nodes.indexOf(holder),
              top       = level(holder),
              above     = [];
        let changed = false;

        nodes.forEach((node, i) => {
            const owner = node.dataset.neoDialogOwner;

            // an owner set by neo stays
            if (node === holder || node === modalMask || (owner && owner !== adopted.get(node))) {
                return
            }

            // same level: the later node is painted above
            if (level(node) > top || (i > index && level(node) === top)) {
                above.push(node);

                if (owner !== id) {
                    adopted.set(node, id);
                    node.dataset.neoDialogOwner = id;
                    changed = true
                }
            } else if (owner === id) {
                adopted.delete(node);
                delete node.dataset.neoDialogOwner;
                changed = true
            }
        });

        changed && super.refresh();

        // neo leaves a hidden one inert and does not notice when it is shown
        above.forEach(node => {node.inert = false})
    }
}

const GoModalScope = Neo.setupClass(ModalScope);

DomAccess.modalScopeConfig = {module: GoModalScope};

export default GoModalScope;
