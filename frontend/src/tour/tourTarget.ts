/** True when the element takes room on screen (display:none parents give no boxes). */
export function isShown(element: Element): boolean {
  return element.getClientRects().length > 0
}

/** The first on-screen element among the given `data-tour` values (phones and desktops show different copies of a button). */
export function findTarget(target: string | string[] | undefined, root: ParentNode = document): HTMLElement | null {
  if (!target) return null
  const wanted = Array.isArray(target) ? target : [target]
  const all = Array.from(root.querySelectorAll<HTMLElement>('[data-tour]'))
  for (const name of wanted) {
    const hit = all.find((element) => element.dataset.tour === name && isShown(element))
    if (hit) return hit
  }
  return null
}
