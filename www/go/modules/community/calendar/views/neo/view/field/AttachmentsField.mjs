import CoreAttachmentsField from '../../../../../../../../views/neo/src/form/AttachmentsField.mjs';

let nextKey = 0;

/**
 * @summary Attachments of an event (CalendarEvent.links, GOUI mapfield 'links') on core GO.form.AttachmentsField:
 * a chip per file that opens it, a remove button and "Attach files".
 *
 * Value: {key: {title, size, contentType, blobId}}; the core field holds them as its list, each with its key.
 * @class GO.community.calendar.field.AttachmentsField
 * @extends GO.form.AttachmentsField
 */
class AttachmentsField extends CoreAttachmentsField {
    static config = {
        className     : 'GO.community.calendar.field.AttachmentsField',
        name          : 'links',
        hasDisposition: false,
        // shortcut: files/file/createBlob gives no type, which blobToItem() keeps; offer it once createBlob returns the type
        addFromFiles  : false
    }

    /**
     * @summary The links map as the core field's list; a list (the core's own changes) stays as it is.
     * @param {Object|Object[]|null} value
     * @returns {Object[]}
     */
    beforeSetValue(value) {
        const list = Array.isArray(value) ? value : AttachmentsField.toList(value);

        // a counter: several blobs are added in the same millisecond
        return super.beforeSetValue(list.map(a => a.key ? a : {...a, key: 'n' + Date.now() + '-' + (++nextKey)}))
    }

    /**
     * @summary The links map as the list, each item with the link it came from (its other properties, e.g. rel).
     * @param {Object|null} links
     * @returns {Object[]}
     */
    static toList(links) {
        return Object.entries(links || {}).map(([key, link]) => ({
            key, link, blobId: link.blobId, name: link.title, size: link.size, type: link.contentType, sizeOf: link.blobId
        }))
    }

    /**
     * @summary The list as the links map: a link keeps its other properties; size and type only while they are
     * those of its blob ("Open with" saves another blob).
     * @param {Object[]} list
     * @returns {Object|null} null for none
     */
    static toMap(list) {
        return list?.length ? Object.fromEntries(list.map(a => {
            const link = {...a.link, blobId: a.blobId, title: a.name};

            delete link.size;
            delete link.contentType;
            a.sizeOf === a.blobId && Object.assign(link, {size: a.size, contentType: a.type});
            return [a.key, link]
        })) : null
    }

    /**
     * @summary Whether the links differ from the loaded ones (the original value is the map).
     * @returns {Boolean}
     */
    get isDirty() {
        const orig = this.originalConfig.value;
        return JSON.stringify(this.getSubmitValue()) !== JSON.stringify(Array.isArray(orig) ? AttachmentsField.toMap(orig) : orig || null)
    }

    /**
     * @summary Keeps the size and type of an uploaded file for the link.
     * @param {Object} blob
     * @returns {Object}
     */
    blobToItem(blob) {
        return {...super.blobToItem(blob), size: blob.size, type: blob.type, sizeOf: blob.blobId}
    }

    /**
     * @summary The list as the links map.
     * @returns {Object|null} the links map, null for none
     */
    getSubmitValue() {
        return AttachmentsField.toMap(this.value)
    }
}

export default Neo.setupClass(AttachmentsField);
