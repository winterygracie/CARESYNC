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
    const firstSupply = availableSupplies[0]
    setF({
      purpose_of_visit: v.purpose_of_visit || VISIT_PURPOSES[1],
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

  if (!patient || nurseRole) return null

  const selectedBatch = eligibleBatches.find((b) => b.batch_id === f.batch_id) || null
  const existingVitals = visit?.vitals_json || {}
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const save = (e) => {
    e.preventDefault()
    setErrorMsg('')
    if (!doctorRole) return

    if (!f.clinical_notes.trim() || !f.diagnosis.trim()) {
      setErrorMsg('Please enter both consultation notes and diagnosis before saving.')
      return
    }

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
      clinical_notes: f.clinical_notes.trim(),
      diagnosis: f.diagnosis.trim(),
      prescription_notes: f.prescription_notes.trim(),
      dispensed_medicines: formattedMeds,
    }

    // Keep queue_status as 'waiting' so Doctor reviews and clicks "Mark as Done" afterwards
    if (visit?.visit_id) {
      updateVisit(visit.visit_id, payload, false)
    } else {
      addVisit(patient.patient_id, payload, false)
    }

    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-xl" label="Record consultation">
      <form onSubmit={save}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          {user?.role}
        </p>
        <h2 className="mt-1 text-xl font-extrabold">
          Record consultation · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          Save consultation, diagnosis, and prescription notes to {patient.patient_id}, then mark the visit as done.
        </p>

        {errorMsg && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
            {errorMsg}
          </p>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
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
            <label className="label">Consultation / clinical notes *</label>
            <textarea
              rows={2}
              className="input"
              placeholder="Assessment, findings, and consultation notes..."
              value={f.clinical_notes}
              onChange={set('clinical_notes')}
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label">Diagnosis *</label>
            <input
              className="input"
              placeholder="Primary diagnosis..."
              value={f.diagnosis}
              onChange={set('diagnosis')}
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label">Prescription notes</label>
            <textarea
              rows={2}
              className="input"
              placeholder="Prescribed medications, dosage, and instructions..."
              value={f.prescription_notes}
              onChange={set('prescription_notes')}
            />
          </div>

          <div className="sm:col-span-2 mt-1 border-t border-slate-200 pt-3">
            <span className="label mb-2 block">Dispensed medicine (optional)</span>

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
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save consultation
          </button>
        </div>
      </form>
    </Modal>
  )
}
