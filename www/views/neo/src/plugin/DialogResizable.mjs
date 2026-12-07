import Resizable from '../../node_modules/neo.mjs/src/plugin/Resizable.mjs';

/**
 * @summary neo's Resizable for GO.Window: no resize handles on a maximized dialog.
 *
 * (Up to neo 13.4 it also copied the new size from `wrapperStyle` into `style`, which a move
 * by the header writes; neo 14's dialog resizes `style` itself (styleConfig: 'style').)
 */
class DialogResizable extends Resizable {
    static config = {
        className: 'GO.plugin.DialogResizable'
    }

    /**
     * No resize handles on a maximized dialog: a resize would replace the size it restores to
     * @param {Object} data
     */
    onMouseMove(data) {
        if (this.owner.maximized) {
            this.removeAllNodes();
            return
        }

        super.onMouseMove(data)
    }

    /**
     * @summary Commits the new size and lets the dialog remember it (GO.Window stateId).
     * @param {Object} data
     */
    onDragEnd(data) {
        super.onDragEnd(data);
        this.owner.onResized?.()
    }

    /**
     * neo's resize proxy holds a clone of the dialog's vdom: without the first-open centring transform
     * (GO.Window initVnode()), else the clone's content sits half a dialog up and left inside the proxy
     * @param {Object} data
     */
    onDragStart(data) {
        const style     = this.owner.vdom?.style,
              transform = style?.transform;

        transform && (style.transform = 'none');

        try {
            super.onDragStart(data)
        } finally {
            transform && (style.transform = transform)
        }
    }

    /**
     * Escape cancelled the resize: the dialog must not close on that key (Dialog.onEscape())
     * @param {Object} [data]
     */
    onDragCancel(data) {
        this.isDragging && this.owner.rememberCancelEscape?.(data);
        super.onDragCancel(data)
    }
}

export default Neo.setupClass(DialogResizable);
