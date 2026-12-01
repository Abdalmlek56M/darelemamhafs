import { useState, type ReactNode } from 'react'
import { AnimatePresence } from 'framer-motion'
import { MoreHorizontal } from 'lucide-react'
import Modal from './Modal'

export type MoreMenuItem = { id: string; label: string; icon?: ReactNode; danger?: boolean; onSelect: () => void }

type Props = { title: string; items: MoreMenuItem[]; label?: string }

/**
 * "المزيد" menu: the secondary actions of a row or card behind one labelled button.
 * Opens the shared Modal (bottom sheet on phones), so it is never clipped by a table or a card.
 */
export default function MoreMenu({ title, items, label = 'المزيد' }: Props) {
  const [open, setOpen] = useState(false)
  if (items.length === 0) return null
  return <>
    <button type="button" className="secondary-button compact-button more-menu-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><MoreHorizontal size={15}/> {label}</button>
    <AnimatePresence>{open && <Modal title={title} close={() => setOpen(false)}>
      <ul className="more-menu-list">
        {items.map((item) => <li key={item.id}><button type="button" className={'more-menu-item' + (item.danger ? ' danger-action' : '')} onClick={() => { setOpen(false); item.onSelect() }}>{item.icon}<span>{item.label}</span></button></li>)}
      </ul>
    </Modal>}</AnimatePresence>
  </>
}
