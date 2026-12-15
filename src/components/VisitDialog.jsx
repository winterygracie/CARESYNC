import { useEffect, useMemo, useState } from 'react'
import Modal from './Modal.jsx'
import { VISIT_PURPOSES } from '../data/fixtures.js'
import { isDoctor, isExpired, isNurse, todayISO, useWorkspace } from '../lib/workspace.jsx'

export default function VisitDialog({ patient, visit = null, onClose }) {
  const { addVisit, updateVisit, supplies, batches, user } = useWorkspace()

  const doctorRole = isDoctor(user)
  const nurseRole = isNurse(user)

  const availableSupplies = useMemo(() => {
    const today = todayISO()
    return supplies.filter((s) =>
      batches.some((b) => b.supply_id === s.supply_id && b.quantity_on_hand > 0 && !isExpired(b, today))
    )
  }, [supplies, batches])

  const [f, setF] = useState({
    purpose_of_visit: VISIT_PURPOSES[1],
    bp: '',
    temp: '',
    weight: '',
    pulse: '',
    chief_complaint: '',
    diagnosis: '',
    clinical_notes: '',
    prescription_notes: '',
    supply_id: '',
    batch_id: '',
    form: '',
    dosage_instructions: '',
    quantity_dispensed: '',
  })
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!patient) return
    const v = visit || {}
    const vj = v.vitals_json || {}
    const firstSupply = availableSupplies[0]
    setF({
      purpose_of_visit: v.purpose_of_visit || VISIT_PURPOSES[1],
      bp: vj.bp || '',
      temp: vj.temp ?? '',
      weight: vj.weight ?? '',
      pulse: vj.pulse ?? '',
      chief_complaint: v.chief_complaint || '',
      diagnosis: v.diagnosis || '',
      clinical_notes: v.clinical_notes || '',
      prescription_notes: v.prescription_notes || '',
      supply_id: firstSupply?.supply_id || '',
      batch_id: '',
      form: firstSupply?.dosage_form || '',
      dosage_instructions: '',
      quantity_dispensed: '',
    })
    setErrorMsg('')
  }, [patient, visit, availableSupplies])

  const eligibleBatches = useMemo(() => {
    if (!f.supply_id) return []
    const today = todayISO()
    return batches
      .filter((b) => b.supply_id === f.supply_id && b.quantity_on_hand > 0 && !isExpired(b, today))
      .sort((a, b) => a.expiration_date.localeCompare(b.expiration_date))
  }, [batches, f.supply_id])

  useEffect(() => {
    if (!f.supply_id) {
      setF((prev) => ({ ...prev, batch_id: '', form: '' }))
      return
    }
    const matchedSupply = supplies.find((s) => s.supply_id === f.supply_id)
    const firstBatch = eligibleBatches[0]
    setF((prev) => ({
      ...prev,
      batch_id: eligibleBatches.some((b) => b.batch_id === prev.batch_id)
        ? prev.batch_id
        : (firstBatch?.batch_id || ''),
      form: matchedSupply?.dosage_form || firstBatch?.dosage_form || prev.form || '',
    }))
  }, [f.supply_id, supplies, eligibleBatches])

  if (!patient) return null

  // Nurse can ONLY save vitals onto an existing queued visit—never create a new visit
  if (nurseRole && !visit?.visit_id) return null

  const selectedBatch = eligibleBatches.find((b) => b.batch_id === f.batch_id) || null
  const existingVitals = visit?.vitals_json || {}
  const hasExistingVitals = Boolean(
    existingVitals.bp || existingVitals.temp || existingVitals.weight || existingVitals.pulse
  )

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const save = (e) => {
    e.preventDefault()
    setErrorMsg('')

    // NURSE: strictly save vitals only onto the existing visit
    if (nurseRole) {
      if (!visit?.visit_id) return
      const vitalsPayload = {}
      if (f.bp) vitalsPayload.bp = f.bp
      if (f.temp !== '') vitalsPayload.temp = Number(f.temp)
      if (f.weight !== '') vitalsPayload.weight = Number(f.weight)
      if (f.pulse !== '') vitalsPayload.pulse = Number(f.pulse)

      updateVisit(visit.visit_id, { vitals_json: vitalsPayload }, false)
      onClose()
      return
    }

    // DOCTOR: clinical notes, diagnosis, prescription, dispensing, and visit completion
    if (!doctorRole) return

    const qty = Number(f.quantity_dispensed)
    if (f.supply_id && qty > 0) {
      if (!selectedBatch) {
        setErrorMsg('Please select an available medicine batch.')
        return
      }
      if (qty > selectedBatch.quantity_on_hand) {
        setErrorMsg(
          `Only ${selectedBatch.quantity_on_hand} unit(s) left in batch ${selectedBatch.batch_number}.`
        )
        return
      }
    }

    const formattedMeds =
      f.supply_id && qty > 0
        ? [
            {
              supply_id: f.supply_id,
              batch_id: selectedBatch?.batch_id || null,
              form: f.form.trim(),
              dosage_instructions: f.dosage_instructions.trim(),
              quantity_dispensed: qty,
            },
          ]
        : []

    const payload = {
      purpose_of_visit: f.purpose_of_visit,
      chief_complaint: f.chief_complaint,
      vitals_json: existingVitals,
      clinical_notes: f.clinical_notes,
      diagnosis: f.diagnosis,
      prescription_notes: f.prescription_notes,
      dispensed_medicines: formattedMeds,
    }

    if (visit?.visit_id) {
      updateVisit(visit.visit_id, payload, true)
    } else {
      addVisit(patient.patient_id, payload)
    }

    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-xl" label={doctorRole ? 'Document visit' : 'Record vitals'}>
      <form onSubmit={save}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          {user?.role}
        </p>
        <h2 className="mt-1 text-xl font-extrabold">
          {nurseRole
            ? `Record vitals · ${patient.first_name} ${patient.last_name}`
            : visit?.visit_id
              ? `Document queued visit · ${patient.first_name} ${patient.last_name}`
              : `New visit · ${patient.first_name} ${patient.last_name}`}
        </h2>
        <p className="text-sm text-slate-500">
          {doctorRole
            ? `Completes ${patient.patient_id}’s clinical record and updates queue status.`
            : `Vitals entry only for ${patient.patient_id}’s queued visit (${visit?.purpose_of_visit || 'Visit'}).`}
        </p>

        {errorMsg && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
            {errorMsg}
          </p>
        )}

        {doctorRole && hasExistingVitals && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-bold text-slate-500">Nurse Triage Vitals:</span>
            {existingVitals.bp && (
              <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                <b>BP</b> {existingVitals.bp}
              </span>
            )}
            {existingVitals.temp && (
              <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                <b>Temp</b> {existingVitals.temp}°C
              </span>
            )}
            {existingVitals.weight && (
              <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                <b>Wt</b> {existingVitals.weight} kg
              </span>
            )}
            {existingVitals.pulse && (
              <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                <b>Pulse</b> {existingVitals.pulse} bpm
              </span>
            )}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {/* NURSE ONLY: Vitals inputs only (cannot edit visit details) */}
          {nurseRole && (
            <>
              <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <b>Queued Visit:</b> {visit?.purpose_of_visit || '—'}
                {visit?.chief_complaint ? ` · Complaint: ${visit.chief_complaint}` : ''}
              </div>

              <div>
                <label className="label">Blood pressure</label>
                <input
                  className="input"
                  placeholder="120/80"
                  value={f.bp}
                  onChange={set('bp')}
                />
              </div>

              <div>
                <label className="label">Temperature (°C)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={f.temp}
                  onChange={set('temp')}
                />
              </div>

              <div>
                <label className="label">Weight (kg)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={f.weight}
                  onChange={set('weight')}
                />
              </div>

              <div>
                <label className="label">Pulse (bpm)</label>
                <input
                  className="input"
                  type="number"
                  value={f.pulse}
                  onChange={set('pulse')}
                />
              </div>
            </>
          )}

          {/* DOCTOR ONLY: Visit details, clinical notes, diagnosis, prescription, dispensing */}
          {doctorRole && (
            <>
              <div className="sm:col-span-2">
                <label className="label">Purpose of visit *</label>
                <select
                  className="input"
                  value={f.purpose_of_visit}
                  onChange={set('purpose_of_visit')}
                >
                  {VISIT_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="label">Chief complaint</label>
                <input
                  className="input"
                  value={f.chief_complaint}
                  onChange={set('chief_complaint')}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">Clinical notes</label>
                <textarea
                  rows={2}
                  className="input"
                  value={f.clinical_notes}
                  onChange={set('clinical_notes')}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">Diagnosis</label>
                <input
                  className="input"
                  value={f.diagnosis}
                  onChange={set('diagnosis')}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">Prescription notes</label>
                <textarea
                  rows={2}
                  className="input"
                  value={f.prescription_notes}
                  onChange={set('prescription_notes')}
                />
              </div>

              <div className="sm:col-span-2 mt-1 border-t border-slate-200 pt-3">
                <span className="label mb-2 block">Dispensed medicine</span>

                <div className="grid gap-2.5 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
                  <div>
                    <label className="label">Medicine</label>
                    <select
                      className="input"
                      value={f.supply_id}
                      onChange={set('supply_id')}
                    >
                      <option value="">— Select medicine —</option>
                      {availableSupplies.map((s) => (
                        <option key={s.supply_id} value={s.supply_id}>
                          {s.item_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="label">Batch (FEFO / stock left)</label>
                    <select
                      className="input"
                      value={f.batch_id}
                      onChange={set('batch_id')}
                      disabled={!f.supply_id || eligibleBatches.length === 0}
                    >
                      {eligibleBatches.length === 0 ? (
                        <option value="">No available batch</option>
                      ) : (
                        eligibleBatches.map((b) => (
                          <option key={b.batch_id} value={b.batch_id}>
                            {b.batch_number} · Exp {b.expiration_date} ({b.quantity_on_hand} left)
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="label">Type / form</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="e.g., Capsule, Tablet, Syrup"
                      value={f.form}
                      onChange={set('form')}
                    />
                  </div>

                  <div>
                    <label className="label">Quantity dispensed</label>
                    <input
                      type="number"
                      min="0"
                      max={selectedBatch?.quantity_on_hand || undefined}
                      step="1"
                      className="input"
                      placeholder="0"
                      value={f.quantity_dispensed}
                      onChange={set('quantity_dispensed')}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="label">Dosage / sig instructions</label>
                    <input
                      type="text"
                      className="input"
                      placeholder="e.g., 1 cap every 8 hours for 7 days"
                      value={f.dosage_instructions}
                      onChange={set('dosage_instructions')}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {nurseRole && (
          <p className="mt-3 text-[11px] text-slate-400">
            Nurses record vitals only; new visits, diagnosis, and prescriptions are handled by the Doctor.
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            {doctorRole ? 'Complete visit' : 'Save vitals'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
