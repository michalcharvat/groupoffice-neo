import NeoDragZone from '../../node_modules/neo.mjs/src/gantt/EventDragZone.mjs';

/**
 * @summary neo's gantt drag zone that reports each snapped position to GO.gantt.Gantt while dragging, so the
 * caller's scheduler can move the successors before the drop, and clears that preview when a drag is cancelled.
 * @class GO.gantt.DragZone
 * @extends Neo.gantt.EventDragZone
 */
class DragZone extends NeoDragZone {
    static config = {
        className: 'GO.gantt.DragZone'
    }

    /**
     * @summary Moves the proxy as neo does, then hands a changed snapped span of a bar move or resize to the gantt.
     * @param {Object} data pointer data
     * @returns {*}
     */
    dragMove(data={}) {
        const me     = this,
              result = super.dragMove(data),
              drop   = me.pendingDrop;

        if (!me.linkSource && me.eventRecord && drop?.startDate && drop?.endDate) {
            me.owner?.previewDrag?.(me.eventRecord, drop.startDate, drop.endDate)
        }

        return result
    }

    /**
     * @summary A cancelled drag (Escape) or a drop that proposed nothing puts the previewed bars back; a proposed
     * drop keeps them until the gantt's source changes or the caller clears them.
     * @param {Object} data
     * @returns {*}
     */
    dragEnd(data={}) {
        const owner = this.owner,
              sent  = owner?.proposals;

        try {
            return super.dragEnd(data)
        } finally {
            // cancelled, refused or back at its own dates: no proposal went out, so nothing will end the preview
            (data?.cancelled || owner?.proposals === sent) && owner?.clearPreview?.()
        }
    }
}

export default Neo.setupClass(DragZone);
