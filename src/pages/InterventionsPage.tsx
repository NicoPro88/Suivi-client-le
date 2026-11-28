import { useMemo, useState } from 'react'
import { useStore } from '../data/store'
import { trackingInfo, URGENCY_RANK } from '../lib/tracking'
import { InterventionRow } from '../components/InterventionRow'
import { Chip, EmptyState, PageTitle } from '../components/ui'

export function InterventionsPage() {
  const { data, now } = useStore()
  const [filter, setFilter] = useState<'open' | 'all' | 'urgent' | string>('open')
  const openIds = useMemo(() => new Set(data.settings.statuses.filter((s) => s.open).map((s) => s.id)), [data.settings.statuses])
  const rank = useMemo(() => new Map(data.interventions.map((i) => [i.id, URGENCY_RANK[trackingInfo(i, data.settings, now).level]])), [data.interventions, data.settings, now])
  const urgentCount = [...rank.values()].filter((r) => r >= URGENCY_RANK.urgent).length
  const list = useMemo(() => {
    const items = data.interventions.filter((i) =>
      filter === 'open' ? openIds.has(i.status) : filter === 'all' ? true : filter === 'urgent' ? rank.get(i.id)! >= URGENCY_RANK.urgent : i.status === filter,
    )
    // Les dossiers les plus urgents d'abord, puis les plus récemment modifiés.
    return items.sort((a, b) => rank.get(b.id)! - rank.get(a.id)! || b.updatedAt - a.updatedAt)
  }, [data.interventions, filter, openIds, rank])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    data.interventions.forEach((i) => m.set(i.status, (m.get(i.status) ?? 0) + 1))
    return m
  }, [data.interventions])

  return (
    <div>
      <PageTitle title="Suivi des interventions" subtitle={`${list.length} affichée${list.length > 1 ? 's' : ''}`} />
      <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip active={filter === 'open'} onClick={() => setFilter('open')}>
          En cours
        </Chip>
        {urgentCount > 0 && (
          <Chip active={filter === 'urgent'} onClick={() => setFilter('urgent')}>
            Urgences ({urgentCount})
          </Chip>
        )}
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
          Toutes
        </Chip>
        {data.settings.statuses
          .filter((s) => counts.get(s.id))
          .map((s) => (
            <Chip key={s.id} active={filter === s.id} onClick={() => setFilter(s.id)}>
              {s.label} ({counts.get(s.id)})
            </Chip>
          ))}
      </div>
      <ul className="mt-4 space-y-2">
        {list.map((i) => (
          <li key={i.id}>
            <InterventionRow i={i} />
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <div className="mt-4">
          <EmptyState icon="wrench" title="Rien ici">
            Les interventions se créent depuis la fiche d'un client.
          </EmptyState>
        </div>
      )}
    </div>
  )
}
