import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { VISIT_PURPOSES } from '../data/fixtures.js'
import { isNurse, useWorkspace } from '../lib/workspace.jsx'

export default function VitalsDialog({ patient, onClose }) {
  const { recordVitals, visits, user } = useWorkspace()
  const [f, setF] = useState({
    purpose_of_visit: VISIT_PURPOSES[0] || 'General consultation',
    bp: '',
    temp: '',
    weight: '',
    pulse: '',
    chief_complaint: '',
  })

  useEffect(() => {
    if (!patient) return
    const waiting = visits.find((v) => v.patient_id === patient.patient_id && v.queue_status === 'waiting')
    const vj = waiting?.vitals_json || {}
    setF({
      purpose_of_visit: waiting?.purpose_of_visit || VISIT_PURPOSES[0] || 'General consultation',
      bp: vj.bp || '',
      temp: vj.temp ?? '',
      weight: vj.weight ?? '',
      pulse: vj.pulse ?? '',
      chief_complaint: waiting?.chief_complaint || '',
    })
  }, [patient, visits])

  if (!patient || !isNurse(user)) return null

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const save = (e) => {
    e.preventDefault()
    recordVitals(patient.patient_id, f)
    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Record vitals">
      <form onSubmit={save}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          {user?.role} · Triage &amp; Vitals
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Record vitals · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          Saved to {patient.patient_id}’s active queue / visit record for the attending doctor.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Purpose of visit</label>
            <select className="input" value={f.purpose_of_visit} onChange={set('purpose_of_visit')}>
              {VISIT_PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Blood Pressure (BP)</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 120/80"
              value={f.bp}
              onChange={set('bp')}
            />
          </div>

          <div>
            <label className="label">Temperature (°C)</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 36.8"
              value={f.temp}
              onChange={set('temp')}
            />
          </div>

          <div>
            <label className="label">Weight (kg)</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 58"
              value={f.weight}
              onChange={set('weight')}
            />
          </div>

          <div>
            <label className="label">Pulse (bpm)</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 78"
              value={f.pulse}
              onChange={set('pulse')}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label">Chief complaint / triage note</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., Fever for 2 days, headache"
              value={f.chief_complaint}
              onChange={set('chief_complaint')}
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save vitals
          </button>
        </div>
      </form>
    </Modal>
  )
}
