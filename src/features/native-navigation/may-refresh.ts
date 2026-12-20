/** Fields a learner types into. */
const TEXT_ENTRY = 'textarea, input:not([type]), input[type=text], input[type=email], input[type=password], input[type=search], input[type=number], input[type=date], input[type=tel], input[type=url], [contenteditable]:not([contenteditable=false])'
const DIALOG = 'dialog[open], [role=dialog]:not(dialog):not([hidden]), [role=alertdialog]:not(dialog):not([hidden])'

/**
 * Whether the page on screen may be brought up to date now (#190): not under an open dialog, not while somebody is
 * typing, and not without a network, which would make the refresh a page load that fails.
 */
export function mayRefresh(document: Document): boolean {
  if (!navigator.onLine) return false
  if (document.querySelector(DIALOG)) return false
  return !document.activeElement?.matches(TEXT_ENTRY)
}
