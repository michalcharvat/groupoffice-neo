import NeoDragZone from '../../node_modules/neo.mjs/src/gantt/EventDragZone.mjs';

/**
 * @summary neo's gantt drag zone that reports each snapped position to GO.gantt.Gantt while dragging, so the
 * caller's scheduler can move the successors before the drop, and clears that preview when a drag is cancelled.
 * @description A gesture belongs to the source it started on (Gantt.sourceGeneration): a drop after the source was
 * replaced or loaded anew proposes nothing. A release or cancel while the start still waits for the main thread
 * ends the gesture once the start is back, instead of leaving its proxy on screen.
 * @class GO.gantt.DragZone
 * @extends Neo.gantt.EventDragZone
 */
class DragZone extends NeoDragZone {
    static config = {
        className: 'GO.gantt.DragZone'
    }

    /**
     * The owner's sourceGeneration when the gesture started
     * @member {Number|null} gestureGeneration
     */
    gestureGeneration = null

    /** The start in progress: {cancelled}; null when none */
    #start = null

    /**
     * @summary Ends the gesture in progress as cancelled, its preview with it; a gesture still starting ends when
     * its start is back.
     */
    cancelActiveGesture() {
        const me = this;

        if (me.#start && !me.initialSnapshot) {
            me.#start.cancelled = true;
            return
        }

        (me.initialSnapshot || me.dragProxy || me.linkSource) && me.onDragCancel({})
    }

    /**
     * @summary Notes the source generation, starts as neo does, and ends a start that was released or cancelled
     * meanwhile.
     * @param {Object} data pointer data
     * @param {...*} args neo's further arguments
     * @returns {Promise<void>}
     */
    async dragStart(data={}, ...args) {
        const me    = this,
              owner = me.owner,
              start = me.#start = {cancelled: false};

        me.gestureGeneration = owner?.sourceGeneration ?? null;

        try {
            return await super.dragStart(data, ...args)
        } catch (error) {
            // a start ended meanwhile (released, cancelled, the zone destroyed) may fail on its way back
            if (!start.cancelled) {
                throw error
            }
        } finally {
            const newer = me.#start !== start && me.#start !== null;

            me.#start === start && (me.#start = null);
            // a newer gesture owns the zone's state now: leave it alone
            start.cancelled && !newer && me.discardLateStart(owner)
        }
    }

    /**
     * @summary Removes what a start released during its handshake left behind: the proxy, the link preview, the
     * drag preview, the dragging class of the chart.
     * @param {Neo.component.Base|null} owner the chart the start began on
     */
    discardLateStart(owner) {
        const me = this;

        if (me.isDestroyed) {
            const proxy = me.dragProxy;

            proxy && !proxy.isDestroyed && proxy.destroy();
            owner && !owner.isDestroyed && owner.removeCls?.('neo-is-dragging');
            return
        }

        me.dragEnd({cancelled: true})
    }

    /**
     * @summary Moves the proxy as neo does, then hands a changed snapped span of a bar move or resize to the gantt.
     * Nothing while a start that was already released catches up.
     * @param {Object} data pointer data
     * @returns {*}
     */
    dragMove(data={}) {
        const me = this;

        if (me.#start?.cancelled) {
            return
        }

        const result = super.dragMove(data),
              drop   = me.pendingDrop;

        if (!me.linkSource && me.eventRecord && drop?.startDate && drop?.endDate) {
            me.owner?.previewDrag?.(me.eventRecord, drop.startDate, drop.endDate)
        }

        return result
    }

    /**
     * @summary A cancelled drag (Escape), a drop on a source that changed since the start, or a drop that proposed
     * nothing puts the previewed bars back; a proposed drop keeps them until the gantt's source changes or the
     * caller clears them.
     * @param {Object} data
     * @returns {*}
     */
    dragEnd(data={}) {
        const me    = this,
              owner = me.owner,
              sent  = owner?.proposals,
              stale = owner && me.gestureGeneration !== null && owner.sourceGeneration !== me.gestureGeneration;

        stale && !data?.cancelled && (data = {...data, cancelled: true});

        try {
            return super.dragEnd(data)
        } finally {
            me.gestureGeneration = null;
            // cancelled, refused or back at its own dates: no proposal went out, so nothing will end the drag's preview
            (data?.cancelled || owner?.proposals === sent) && owner?.clearDragPreview?.()
        }
    }

    /**
     * @summary A release while the start still waits ends the gesture once the start is back (neo ignores it).
     * @param {Object} data
     */
    onDragEnd(data={}) {
        if (this.#start && !this.initialSnapshot) {
            this.#start.cancelled = true;
            return
        }

        super.onDragEnd(data)
    }

    /**
     * @summary Escape while the start still waits ends the gesture once the start is back.
     * @param {Object} data
     */
    onDragCancel(data={}) {
        if (this.#start && !this.initialSnapshot) {
            this.#start.cancelled = true;
            return
        }

        super.onDragCancel(data)
    }

    /**
     * @summary neo's teardown cancels a gesture without the GO drag end: the preview is cleared here.
     * @param {...*} args
     */
    destroy(...args) {
        const me    = this,
              owner = me.owner,
              busy  = me.initialSnapshot || me.dragProxy;

        me.#start && (me.#start.cancelled = true);
        busy && owner && !owner.isDestroyed && owner.clearDragPreview?.();
        super.destroy(...args)
    }
}

export default Neo.setupClass(DragZone);
