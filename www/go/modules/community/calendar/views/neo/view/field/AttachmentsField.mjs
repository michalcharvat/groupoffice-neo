import CoreAttachmentsField from '../../../../../../../../views/neo/src/form/AttachmentsField.mjs';

let nextKey = 0;

/**
 * @summary Attachments of an event (CalendarEvent.links, GOUI mapfield 'links') on core GO.form.AttachmentsField:
 * a chip per file that opens it, a remove button and "Attach files".
 *
 * Value: {key: {title, size, contentType, blobId}}; the core field holds them as its list, each with its key.
 * @class GO.calendar.field.AttachmentsField
 * @extends GO.form.AttachmentsField
 */
class AttachmentsField extends CoreAttachmentsField {
    static config = {
        className     : 'GO.calendar.field.AttachmentsField',
        name          : 'links',
        hasDisposition: false
    }

    /**
     * @summary The links map as the core field's list; a list (the core's own changes) stays as it is.
     * @param {Object|Object[]|null} value
     * @returns {Object[]}
     */
    beforeSetValue(value) {
        const list = Array.isArray(value) ? value : Object.entries(value || {}).map(([key, link]) => ({
            key, blobId: link.blobId, name: link.title, size: link.size, type: link.contentType
        }));

        // a counter: several blobs are added in the same millisecond
        return super.beforeSetValue(list.map(a => a.key ? a : {...a, key: 'n' + Date.now() + '-' + (++nextKey)}))
    }

    /**
     * @summary Keeps the size and type of an uploaded file for the link.
     * @param {Object} blob
     * @returns {Object}
     */
    blobToItem(blob) {
        return {...super.blobToItem(blob), size: blob.size, type: blob.type}
    }

    /**
     * @summary The list as the links map.
     * @returns {Object|null} the links map, null for none
     */
    getSubmitValue() {
        const value = this.value || [];

        return value.length ? Object.fromEntries(value.map(a => [a.key, {blobId: a.blobId, title: a.name, size: a.size, contentType: a.type}])) : null
    }
}

export default Neo.setupClass(AttachmentsField);
