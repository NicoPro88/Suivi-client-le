import { DEVICE_TYPES } from '../lib/defaults'
import type { Device } from '../lib/types'
import { Field, Input } from './ui'

/** Champs de l'appareil : type (avec suggestions), marque, modèle, numéro de série. */
export function DeviceFields({ value, onChange, serialHint }: { value: Device; onChange: (d: Device) => void; serialHint?: string }) {
  const set = (patch: Partial<Device>) => onChange({ ...value, ...patch })
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Type d'appareil">
        <Input list="device-types" value={value.type ?? ''} onChange={(e) => set({ type: e.target.value })} placeholder="Lave-linge, four…" />
        <datalist id="device-types">
          {DEVICE_TYPES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </Field>
      <Field label="Marque">
        <Input value={value.brand ?? ''} onChange={(e) => set({ brand: e.target.value })} placeholder="Bosch, Whirlpool…" autoCapitalize="words" />
      </Field>
      <Field label="Modèle">
        <Input value={value.model ?? ''} onChange={(e) => set({ model: e.target.value })} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
      </Field>
      <Field label="N° de série" hint={serialHint}>
        <Input value={value.serial ?? ''} onChange={(e) => set({ serial: e.target.value })} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
      </Field>
    </div>
  )
}

/** Appareil sans champs vides (null si rien n'est renseigné). */
export function cleanDevice(d: Device): Device | null {
  const out: Device = {}
  for (const k of ['type', 'brand', 'model', 'serial'] as const) {
    const v = d[k]?.trim()
    if (v) out[k] = v
  }
  return Object.keys(out).length ? out : null
}

export function hasDevice(d?: Device | null): boolean {
  return Boolean(d && (d.type || d.brand || d.model || d.serial))
}
