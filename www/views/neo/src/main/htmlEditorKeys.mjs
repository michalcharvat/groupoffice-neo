/**
 * @summary Enter that sends a chat message: plain Enter, not Shift+Enter (newline), not with a
 * modifier, not auto-repeated and not while an IME composes text (Safari confirms a candidate
 * with isComposing false but keyCode 229).
 * @param {KeyboardEvent} e
 * @returns {Boolean}
 */
export function isSubmitEnter(e) {
    return e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat && !e.isComposing && e.keyCode !== 229
}

/**
 * @summary Capital after punctuation (user setting auto_punctuation, legacy GO.form.HtmlEditor
 * correctPunctuation()): the first letter typed after ". ", "! ", "? " or Enter, and the first one in the
 * editor, becomes a capital. Keys with Ctrl, Alt or Meta (Ctrl+Enter saves, Ctrl+A) are shortcuts: they pass
 * and change nothing.
 * @param {{capNext: Boolean, lastKey: (String|null)}} state of one editor, changed in place
 * @param {KeyboardEvent} e
 * @returns {String|null} the capital to insert in place of the key, null to let the key through
 */
export function punctuationKey(state, e) {
    let capital = null;

    if (e.key === 'Shift' || e.ctrlKey || e.altKey || e.metaKey) {
        return null
    }

    if (!state.capNext) {
        state.capNext = e.key === 'Enter' || (e.key === ' ' && ['.', '!', '?'].includes(state.lastKey))
    } else if (/^[a-z]$/.test(e.key)) {
        capital       = e.key.toUpperCase();
        state.capNext = false
    } else if (e.key !== ' ' && e.key !== 'Enter') {
        state.capNext = false
    }

    state.lastKey = e.key;
    return capital
}
