/**
 * Prix proposé au client : un mémo pour l'artisan, visible seulement dans l'appli
 * (il n'est imprimé sur aucune fiche).
 */

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })

/** 1200.5 → « 1 200,50 € ». */
export function formatEuros(amount: number): string {
  return euros.format(amount)
}

/**
 * Lit un prix tapé à la main : « 120 », « 85,50 », « 1 200 € », « 1.200,50 ».
 * Renvoie null si le champ est vide et NaN si le texte n'est pas un prix.
 */
export function parsePrice(input: string): number | null {
  let t = input.replace(/[\s  ]/g, '').replace(/(€|euros?)$/i, '')
  if (!t) return null
  // « 1.200,50 » : le point sépare les milliers quand il y a une virgule.
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN
  return Math.round(Number(t) * 100) / 100
}

/** Prix enregistré → texte du champ de saisie (120 → « 120 », 85.5 → « 85,50 »). */
export function priceInput(amount: number | null | undefined): string {
  if (amount == null) return ''
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace('.', ',')
}

/** Ligne du journal quand le prix proposé change (null s'il ne change pas). */
export function priceLogText(before: number | null | undefined, after: number | null | undefined): string | null {
  if ((before ?? null) === (after ?? null)) return null
  if (after == null) return 'Prix proposé retiré'
  return `Prix proposé : ${formatEuros(after)}`
}
