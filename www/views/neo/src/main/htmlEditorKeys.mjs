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
