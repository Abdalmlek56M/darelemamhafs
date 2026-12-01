type Tab<Id extends string> = { id: Id; label: string }
type Props<Id extends string> = { tabs: Tab<Id>[]; value: Id; onChange: (id: Id) => void; label: string }

/** Few big tabs under a page title: one job per screen. Hidden when there is only one tab. */
export default function SubTabs<Id extends string>({ tabs, value, onChange, label }: Props<Id>) {
  if (tabs.length < 2) return null
  return <div className="admin-insight-toolbar sub-tabs">
    <div className="admin-insight-segment" role="tablist" aria-label={label}>
      {tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={tab.id === value} className={tab.id === value ? 'active' : ''} onClick={() => onChange(tab.id)}>{tab.label}</button>)}
    </div>
  </div>
}
