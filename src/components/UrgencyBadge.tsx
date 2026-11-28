import { LEVEL_LABELS } from '../lib/tracking'
import type { UrgencyLevel } from '../lib/types'

const styles: Record<Exclude<UrgencyLevel, 'none'>, string> = {
  reminder: 'bg-amber-50 text-amber-800 ring-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800',
  urgent: 'bg-red-50 text-red-700 ring-red-300 dark:bg-red-950 dark:text-red-300 dark:ring-red-800',
  critical: 'bg-red-700 text-white ring-red-800 dark:bg-red-600 dark:ring-red-500',
}

/** Niveau d'urgence d'un dossier (rien tant que le premier seuil n'est pas passé). */
export function UrgencyBadge({ level, days }: { level: UrgencyLevel; days?: number }) {
  if (level === 'none') return null
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ring-1 ${styles[level]}`}>
      {level !== 'reminder' && <span aria-hidden="true">!</span>}
      {LEVEL_LABELS[level]}
      {days != null && days > 0 && <span className="font-semibold opacity-80">· J+{days}</span>}
    </span>
  )
}
