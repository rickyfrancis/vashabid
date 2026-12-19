/** Goes to another address in place of this page's entry in the history, so that Back comes to the page once (#166). */
export function leavePage(href: string) {
  window.location.replace(href)
}
