/** Dates en toutes lettres, comme sur les fiches PDF (heure de Paris). */
const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })

export const pdfDate = (ms: number) => dateFmt.format(ms)
export const pdfDateTime = (ms: number) => `${dateFmt.format(ms)} à ${timeFmt.format(ms).replace(':', ' h ')}`
