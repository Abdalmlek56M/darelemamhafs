/**
 * One stack for every open dialog and sheet (Modal and the confirmation sheet).
 * - only the top entry reacts to Escape and to Tab (focus trap);
 * - the page scroll lock (body.modal-open) is released only when the LAST one closes;
 * - the depth gives each layer its z-index, so a confirmation always sits above the dialog that asked for it.
 */
const stack: symbol[] = []
const LOCK_CLASS = 'modal-open'
/** Above the teacher and supervisor app layer (1200); same number as --z-modal-base in styles/tokens.css. Toasts use --z-toast (3000). */
export const MODAL_BASE_Z = 1250

function syncLock() {
  if (typeof document === 'undefined') return
  document.body.classList.toggle(LOCK_CLASS, stack.length > 0)
}

/** Adds a layer on top and returns the function that removes it. */
export function pushModal(): { id: symbol; depth: number; release: () => void } {
  const id = Symbol('modal')
  stack.push(id)
  syncLock()
  return {
    id,
    depth: stack.length - 1,
    release: () => {
      const index = stack.indexOf(id)
      if (index >= 0) stack.splice(index, 1)
      syncLock()
    },
  }
}

export function isTopModal(id: symbol): boolean {
  return stack.length > 0 && stack[stack.length - 1] === id
}

export function openModalCount(): number {
  return stack.length
}

/** Touch screens: do not pop the on-screen keyboard just because a dialog opened. */
export function prefersTouchInput(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}
