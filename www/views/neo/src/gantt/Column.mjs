import NeoGanttColumn from '../../node_modules/neo.mjs/src/gantt/Column.mjs';

/**
 * @summary neo's gantt timeline column with GO.gantt.Gantt's per-task lock (no drag cursor, resize handles or link
 * terminal on a bar the user may not edit), the task deadline and project deadline markers in the track, and the
 * locale handed on to the header.
 * @class GO.gantt.Column
 * @extends Neo.gantt.Column
 */
class Column extends NeoGanttColumn {
    static config = {
        className: 'GO.gantt.Column'
    }

    /**
     * @summary Hands the column's locale to the header too: neo's header keeps Neo.config.locale.
     * @param {Neo.timeline.TimeAxisHeader|null} headerInstance
     */
    bindGridContext(headerInstance=null) {
        super.bindGridContext(headerInstance);

        const header = this.headerComponent;

        header && this.locale && header.locale !== this.locale && (header.locale = this.locale)
    }

    /**
     * @summary neo's bar without the drag affordances when the gantt refuses edits of the task.
     * @param {Object} descriptor bar geometry and task record
     * @param {Object} context renderer context
     * @returns {Object}
     */
    buildBarVdom(descriptor, context) {
        const node  = super.buildBarVdom(descriptor, context),
              gantt = context?.gridContainer;

        if (gantt?.isTaskEditable && !gantt.isTaskEditable(descriptor.bar)) {
            node.cls = node.cls.filter(cls => cls !== 'neo-draggable' && cls !== 'neo-gantt-linkable');
            node.cn  = (node.cn || []).filter(child => {
                const cls = [].concat(child.cls || []);
                return !cls.includes('neo-timeline-bar-handle') && !cls.includes('neo-gantt-link-terminal')
            })
        }

        return node
    }

    /**
     * @summary Adds the task's deadline marker and the project deadline line to the row's track.
     * @param {Object} data
     * @returns {Object}
     */
    cellRenderer(data) {
        const cell    = super.cellRenderer(data),
              track   = cell.cn?.[0],
              gantt   = this.parent,
              markers = track && data.record && this.timeAxis ? gantt?.getRowMarkers?.(data.record) : null;

        if (!markers?.length) {
            return cell
        }

        const {timeAxis} = this,
              {visibleStart, visibleEnd} = this.getProjectedDateRange();

        markers.forEach((marker, index) => {
            const at = +marker.date;

            if (!(at >= +visibleStart && at <= +visibleEnd)) {
                return
            }

            track.cn.unshift({
                id           : `${track.id}__marker-${index}`,
                cls          : ['go-gantt-marker', ...marker.cls],
                'aria-hidden': 'true',
                title        : marker.title || null,
                style        : {insetInlineStart: `${timeAxis.dateToOffset(marker.date)}px`}
            })
        });

        return cell
    }
}

export default Neo.setupClass(Column);
