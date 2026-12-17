import Field from './Field.mjs';
import {formatUserDateTime} from '../Format.mjs';
import {t} from '../Translate.mjs';

/**
 * @summary A form field that only shows its value (GOUI goui/script/component/form/DisplayField.ts):
 * the value goes through `renderer(value, field)` into the field box, HTML-encoded unless
 * `htmlEncode: false`, and the field hides while the rendered text is empty (`hideWhenEmpty`).
 *
 * The renderer returns a String, a vdom Object or Array (GOUI: a Component), or a Promise of one
 * of those; "Loading..." shows until it resolves. A `tagName` other than 'label' renders only that
 * tag with the value, without label and box (GOUI displayfield({tagName: 'h3'})).
 *
 *     {module: DisplayField, name: 'lastError', cls: ['go-davclient-error']}
 *     {module: DisplayField, name: 'spfStatus', htmlEncode: false, renderer: v => statusIcon(!!v)}
 *     displayDateField({name: 'createdAt', labelText: t('Created at'), withTime: true})
 */
class DisplayField extends Field {
    static config = {
        className: 'GO.form.DisplayField',
        ntype    : 'go-displayfield',
        baseCls  : ['go-field', 'go-display-field'],
        /**
         * false puts the renderer's string in as HTML (GOUI htmlEncode / escapeValue)
         * @member {Boolean} htmlEncode_=true
         */
        htmlEncode_: true,
        /**
         * Hides the field while the rendered string is empty
         * @member {Boolean} hideWhenEmpty_=true
         */
        hideWhenEmpty_: true,
        /**
         * (value, field) => String | vdom Object/Array | Promise of those
         * @member {Function} renderer_=v => String(v ?? '')
         */
        // a string, so an object value is never taken as vdom (GOUI: str + "")
        renderer_: v => String(v ?? ''),
        /**
         * Tag of the outer node; anything but 'label' renders just that tag with the value
         * @member {String} tagName='label'
         */
        tagName: 'label'
    }

    /**
     * Counts renders, so a Promise that resolves after a newer value is dropped
     * @member {Number} renderCount=0
     * @protected
     */
    renderCount = 0

    construct(config) {
        super.construct(config);

        let me = this;

        if (me.isTagOnly()) {
            me.vdom.tag = me.tagName;
            me.boxNode.tag = 'span';
            // cls is re-merged with baseCls on every change
            me.baseCls = [];
            me.removeCls(['go-field', 'go-display-field']);
            me.afterSetLabelText(me.labelText);
            me.renderHint()
        }
    }

    /**
     * true: only the tag with the value, no label, box or hint
     * @returns {Boolean}
     */
    isTagOnly() {
        return !!this.tagName && this.tagName !== 'label'
    }

    afterSetLabelText(value) {
        super.afterSetLabelText(value);
        this.isTagOnly() && (this.labelNode.removeDom = true)
    }

    renderHint() {
        super.renderHint();
        this.isTagOnly() && (this.hintNode.removeDom = true)
    }

    afterSetHtmlEncode(value, oldValue) {
        oldValue !== undefined && this.renderControl()
    }

    afterSetHideWhenEmpty(value, oldValue) {
        if (oldValue !== undefined) {
            value || (this.hidden = false);
            this.renderControl()
        }
    }

    afterSetRenderer(value, oldValue) {
        oldValue !== undefined && this.renderControl()
    }

    /**
     * Box content for one renderer result; empty content hides the field with hideWhenEmpty
     * @param {String|Number|Object|Object[]|null} result
     * @returns {Object[]}
     * @protected
     */
    contentVdom(result) {
        let me  = this,
            str = result && typeof result === 'object' ? null : String(result ?? ''),
            cn  = str === null ? [].concat(result) : str === '' ? [] : [me.htmlEncode ? {tag: 'span', text: str} : {tag: 'span', html: str}];

        if (me.hideWhenEmpty) {
            me.hidden = !cn.length
        }

        return cn
    }

    /**
     * @returns {Object[]}
     * @protected
     */
    createControl() {
        let me     = this,
            count  = ++me.renderCount,
            result = me.renderer?.(me.value, me);

        if (result instanceof Promise) {
            const show = resolved => {
                if (count === me.renderCount && !me.isDestroyed) {
                    me.boxNode.cn = me.contentVdom(resolved);
                    me.update()
                }
            };

            result.then(show, error => {
                console.error('GO.form.DisplayField: renderer failed', error);
                show('')
            });

            return me.contentVdom(t('Loading...'))
        }

        return me.contentVdom(result)
    }
}

export default Neo.setupClass(DisplayField);

/**
 * @summary GOUI displaydatefield(): a DisplayField showing a date, or date and time with `withTime`,
 * in the user's format. A renderer in the config wins.
 * @param {Object} config DisplayField config plus `withTime`
 * @returns {Object}
 */
export function displayDateField({withTime = false, ...config}) {
    return {
        module  : DisplayField,
        renderer: v => v ? formatUserDateTime(v, null, withTime ? null : 'date') : '',
        ...config
    }
}

/**
 * @summary GOUI displaycheckboxfield(): a DisplayField showing a check icon for a truthy value, nothing otherwise.
 * @param {Object} config DisplayField config without renderer
 * @returns {Object}
 */
export function displayCheckboxField(config) {
    return {
        module    : DisplayField,
        ...config,
        htmlEncode: false,
        renderer  : v => v ? '<i class="go-icon">check</i>' : ''
    }
}
