/**
 * Classic text load mask around one request (ExtJS `el.mask(t("Loading..."))` / `GO.request({maskEl})`), see
 * docs/neo-core-components.md "Load masks".
 */

/** per component: {count, text} of the withMask() calls running on it */
const running = new WeakMap();

/**
 * @summary Masks `cmp` with `text` while `request` runs and takes the mask away on success and on error. Calls that
 * overlap on one component (tree levels loading at once) keep the mask until the last one ends; a mask another code
 * path put up meanwhile (a grid or detail load mask) stays.
 * @param {Neo.component.Base} cmp
 * @param {String} text translated, e.g. t('Saving...')
 * @param {Function} request async () => result
 * @returns {Promise<*>} the result of `request`
 */
export async function withMask(cmp, text, request) {
    const entry = running.get(cmp) || {count: 0, text};

    entry.count++;
    entry.text = text;
    running.set(cmp, entry);
    cmp.isLoading = text;

    try {
        return await request()
    } finally {
        if (--entry.count === 0) {
            running.delete(cmp);
            cmp.isDestroyed || cmp.isLoading !== entry.text || (cmp.isLoading = false)
        }
    }
}
