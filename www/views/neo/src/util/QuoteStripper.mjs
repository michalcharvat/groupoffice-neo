/**
 * @summary go.util.QuoteStripper: splits an HTML mail body into the new text and the quoted reply
 * (a `<blockquote>` or a header block like "From: name <mail@example.com>" or lines starting with "&gt; "),
 * so the quote can be collapsed. Plain class like the ExtJS one, not a neo class.
 * @example const qs = new QuoteStripper(body); qs.getBodyWithoutQuote(); qs.getQuote()
 */
export default class QuoteStripper {
    /**
     * @summary Takes the body; it is split on the first get.
     * @param {String} body HTML
     */
    constructor(body) {
        this.body = body
    }

    /**
     * @summary The body up to the quote.
     * @returns {String}
     */
    getBodyWithoutQuote() {
        this.quote === undefined && this.split();
        return this.bodyWithoutQuote
    }

    /**
     * @summary The quote, '' without one.
     * @returns {String}
     */
    getQuote() {
        this.quote === undefined && this.split();
        return this.quote
    }

    /**
     * @summary Sets bodyWithoutQuote and quote at the first blockquote or header block.
     */
    split() {
        const blockQuoteIndex  = this.body.indexOf('<blockquote'),
              headerBlockIndex = this.findQuoteByHeaderBlock();
        let quoteIndex = blockQuoteIndex;

        if (blockQuoteIndex < 1 || (headerBlockIndex > 0 && headerBlockIndex < blockQuoteIndex)) {
            quoteIndex = headerBlockIndex
        }

        this.bodyWithoutQuote = quoteIndex > 0 ? this.body.substring(0, quoteIndex) : this.body;
        this.quote            = quoteIndex > 0 ? this.body.substring(quoteIndex) : ''
    }

    /**
     * @summary The body split after block ends and <br>.
     * @returns {String[]}
     */
    splitLines() {
        this.lines ??= this.body
            .replace(/<\/(p|div|ul|ol|table|dl)>/ig, '$&|BR|')
            .replace(/<br[^>]*>/ig, '$&|BR|')
            .split('|BR|');
        return this.lines
    }

    /**
     * @summary Offset of a header block ("Van: Name [mailto:name@example.com]" with the following header lines)
     * or of the first "&gt; " line.
     * @returns {Number} -1 when there is none
     */
    findQuoteByHeaderBlock() {
        const greaterThan = /^&gt;(\s|&nbsp;)/,
              header      = /[a-z]+:.*[a-z0-9._\-+&]+@[a-z0-9.\-_]+/i,
              maybeHeader = /[a-z]+:.*/i;
        let pos = 0, maybePos = 0;

        for (const line of this.splitLines()) {
            const plain = line.replace(/(<([^>]+)>)/ig, '');

            maybePos = maybeHeader.test(plain) ? maybePos || pos : 0;

            if (header.test(plain)) {
                return maybePos || pos
            }

            if (greaterThan.test(plain)) {
                return pos
            }

            pos += line.length
        }

        return -1
    }
}
