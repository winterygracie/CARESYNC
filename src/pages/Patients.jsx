import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  EyeOff,
  Pencil,
  Pill,
  Plus,
  Search,
  Thermometer,
  Users,
} from 'lucide-react'
import Modal from '../components/Modal.jsx'
import RegisterPatientDialog from '../components/RegisterPatientDialog.jsx'
import VisitDialog from '../components/VisitDialog.jsx'
import { DEFAULT_ADDRESS, VISIT_PURPOSES } from '../data/fixtures.js'
import { fmtDate, initials, isBhw, isDoctor, isNurse, userName, useWorkspace } from '../lib/workspace.jsx'

const fmtLongDate = (iso) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Not recorded'

export default function Patients() {
  const { patients, visits, can, markVisitDone, markPatientQueueDone, user } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [queueOnly, setQueueOnly] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [registerOpen, setRegisterOpen] = useState(params.get('register') === '1')
  const [visitFor, setVisitFor] = useState(null)
  const [vitalsFor, setVitalsFor] = useState(null)
  const [editDetailsFor, setEditDetailsFor] = useState(null)

  useEffect(() => {
    if (params.get('register')) setParams({}, { replace: true })
  }, []) // eslint-disable-line

  const visitCount = useMemo(
    () => visits.reduce((m, v) => m.set(v.patient_id, (m.get(v.patient_id) || 0) + 1), new Map()),
    [visits],
  )

  const queuedPatientIds = useMemo(
    () => new Set(visits.filter((v) => v.queue_status === 'waiting').map((v) => v.patient_id)),
    [visits],
  )

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    const list = [...patients].sort((a, b) => {
      const aQ = queuedPatientIds.has(a.patient_id) ? 0 : 1
      const bQ = queuedPatientIds.has(b.patient_id) ? 0 : 1
      if (aQ !== bQ) return aQ - bQ
      return a.patient_id.localeCompare(b.patient_id)
    })
    return list.filter((p) => {
      if (queueOnly && !queuedPatientIds.has(p.patient_id)) return false
      if (!t) return true
      return (
        p.patient_id.toLowerCase().includes(t) ||
        `${p.first_name} ${p.last_name}`.toLowerCase().includes(t) ||
        `${p.last_name} ${p.first_name}`.toLowerCase().includes(t)
      )
    })
  }, [patients, q, queueOnly, queuedPatientIds])

  const selected = patients.find((p) => p.patient_id === selectedId)
  const doctorRole = isDoctor(user) && !isNurse(user) && !isBhw(user)
  const nurseRole = isNurse(user) && !isDoctor(user) && !isBhw(user)
  const bhwRole = isBhw(user) && !isNurse(user) && !isDoctor(user)

  const handleMarkPatientDone = (patientId) => {
    if (!doctorRole) return
    if (typeof markPatientQueueDone === 'function') {
      markPatientQueueDone(patientId)
      return
    }
    visits
      .filter((v) => v.patient_id === patientId && v.queue_status === 'waiting')
      .forEach((v) => markVisitDone?.(v.visit_id))
  }

  return (
    <div className="rise">
      <h1 className="text-4xl font-extrabold tracking-tight">Patients &amp; Records</h1>
      <p className="mt-1 text-slate-500">Find patient profiles, review visit history, and document care.</p>

      <div className="sticky top-0 z-20 -mx-2 mt-6 flex flex-wrap items-center gap-3 bg-white/90 px-2 py-3 backdrop-blur">
        <label className="relative flex flex-1 items-center sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-periwinkle focus:ring-2 focus:ring-periwinkle/20"
            placeholder="Search by patient name or ID (e.g. AMP-2026-0003)"
            autoFocus
          />
        </label>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setQueueOnly(false)}
            className={`rounded-lg px-3 py-1.5 transition ${
              !queueOnly ? 'bg-indigo-deep text-white' : 'text-slate-500 hover:text-ink'
            }`}
          >
            All ({patients.length})
          </button>
          <button
            type="button"
            onClick={() => setQueueOnly(true)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              queueOnly ? 'bg-indigo-deep text-white' : 'text-slate-500 hover:text-ink'
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> In Queue ({queuedPatientIds.size})
          </button>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can('patients.register') && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" /> Register new patient
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[0.85fr_1.45fr]">
        <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
          <div className="flex items-end justify-between bg-gradient-to-r from-indigo-100 to-sky-100 px-5 py-4">
            <div>
              <h2 className="text-lg font-extrabold text-indigo-deep">
                {queueOnly ? 'Active patient queue' : 'Patient directory'}
              </h2>
              <p className="text-xs text-indigo-900/60">
                {results.length} of {patients.length} records available on this device
              </p>
            </div>
            <p className="tracked text-[10px] font-bold uppercase text-indigo-900/50">
              {queuedPatientIds.size > 0 ? 'Queued first' : 'Patient ID · A–Z'}
            </p>
          </div>
          <ul className="max-h-[640px] divide-y divide-slate-100 overflow-y-auto">
            {results.map((p) => {
              const inQueue = queuedPatientIds.has(p.patient_id)
              return (
                <li key={p.patient_id}>
                  <button
                    onClick={() => setSelectedId(p.patient_id)}
                    className={`flex w-full items-center gap-3 px-5 py-3.5 text-left transition hover:bg-indigo-50/50 ${
                      selectedId === p.patient_id ? 'bg-indigo-50' : ''
                    }`}
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-xs font-bold text-rose-400">
                      {initials(`${p.first_name} ${p.last_name}`)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-indigo-deep">
                        {p.first_name} {p.last_name}
                        {inQueue && <QueueBadge status="waiting" />}
                        {p.sync_status === 'pending' && <Pending />}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {p.patient_id} · {p.gender} · DOB {fmtDate(p.dob)}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400">{visitCount.get(p.patient_id) || 0} visits</span>
                    <ArrowUpRight className="h-4 w-4 text-rose-300" />
                  </button>
                </li>
              )
            })}
            {results.length === 0 && (
              <li className="p-8 text-center text-sm text-slate-500">
                {queueOnly ? 'No patients currently waiting in queue.' : `No patient matches “${q}”.`}
              </li>
            )}
          </ul>
        </section>

        {selected ? (
          <PatientChart
            patient={selected}
            onAddVisit={() => doctorRole && setVisitFor(selected)}
            onAddVitals={() => nurseRole && setVitalsFor(selected)}
            onEditDetails={() => bhwRole && setEditDetailsFor(selected)}
            onMarkDone={() => handleMarkPatientDone(selected.patient_id)}
          />
        ) : (
          <section className="grid min-h-[460px] place-items-center rounded-2xl border border-indigo-100 bg-sky-50/70 p-12 text-center">
            <div>
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white text-indigo-600 shadow-sm">
                <Users className="h-6 w-6" />
              </span>
              <h3 className="mt-4 text-xl font-extrabold">Select a patient</h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500">
                Choose a patient from the directory to open their clinical chart and review visit history.
              </p>
            </div>
          </section>
        )}
      </div>

      <RegisterPatientDialog
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onDone={(id) => {
          setRegisterOpen(false)
          setSelectedId(id)
          setQ('')
        }}
      />
      {doctorRole && <VisitDialog patient={visitFor} onClose={() => setVisitFor(null)} />}
      {nurseRole && <NurseVitalsModal patient={vitalsFor} onClose={() => setVitalsFor(null)} />}
      {bhwRole && (
        <BhwEditDetailsModal patient={editDetailsFor} onClose={() => setEditDetailsFor(null)} />
      )}
    </div>
  )
}

function BhwEditDetailsModal({ patient, onClose }) {
  const { updatePatient, visits, user } = useWorkspace()
  const [f, setF] = useState({
    first_name: '',
    last_name: '',
    gender: '',
    dob: '',
    contact_number: '',
    address: '',
  })

  useEffect(() => {
    if (!patient) return
    setF({
      first_name: patient.first_name || '',
      last_name: patient.last_name || '',
      gender: patient.gender || '',
      dob: patient.dob || '',
      contact_number: patient.contact_number || '',
      address: patient.address || DEFAULT_ADDRESS,
    })
  }, [patient])

  if (!patient || !isBhw(user) || isNurse(user) || isDoctor(user)) return null

  const hasHistory = visits.some((v) => v.patient_id === patient.patient_id)
  const isPriorPatient = hasHistory || patient.patient_type === 'returning'
  if (!isPriorPatient) return null

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const save = (e) => {
    e.preventDefault()
    if (!isBhw(user) || isNurse(user) || isDoctor(user) || !isPriorPatient) return
    updatePatient(patient.patient_id, f)
    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Edit patient details">
      <form onSubmit={save}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          {user?.role} · Prior Patient Details
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Edit details · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          Update demographics and contact information for {patient.patient_id}.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">First name</label>
            <input type="text" className="input" value={f.first_name} onChange={set('first_name')} required />
          </div>

          <div>
            <label className="label">Last name</label>
            <input type="text" className="input" value={f.last_name} onChange={set('last_name')} required />
          </div>

          <div>
            <label className="label">Gender</label>
            <select className="input" value={f.gender} onChange={set('gender')}>
              <option value="">Select gender</option>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
          </div>

          <div>
            <label className="label">Date of Birth</label>
            <input type="date" className="input" value={f.dob} onChange={set('dob')} />
          </div>

          <div>
            <label className="label">Contact Number</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 09171234501"
              value={f.contact_number}
              onChange={set('contact_number')}
            />
          </div>

          <div>
            <label className="label">Address</label>
            <input
              type="text"
              className="input"
              placeholder={DEFAULT_ADDRESS}
              value={f.address}
              onChange={set('address')}
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save details
          </button>
        </div>
      </form>
    </Modal>
  )
}

function NurseVitalsModal({ patient, onClose }) {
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

  if (!patient || !isNurse(user) || isDoctor(user)) return null

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const save = (e) => {
    e.preventDefault()
    if (!isNurse(user) || isDoctor(user)) return
    recordVitals(patient.patient_id, f)
    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Add vitals">
      <form onSubmit={save}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          {user?.role} · Vitals
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Add vitals · {patient.first_name} {patient.last_name}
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
            <label className="label">Chief complaint</label>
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

function Pending() {
  return <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700">Pending</span>
}

function QueueBadge({ status }) {
  if (status === 'waiting') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-700">
        <Clock className="h-3 w-3" /> In Queue
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
      <CheckCircle2 className="h-3 w-3" /> Done
    </span>
  )
}

function PatientChart({ patient, onAddVisit, onAddVitals, onEditDetails, onMarkDone }) {
  const { visits, dispensing, supplies, batches, user } = useWorkspace()
  const history = visits
    .filter((v) => v.patient_id === patient.patient_id)
    .sort((a, b) => b.visit_date.localeCompare(a.visit_date))
  const meds = dispensing.filter((d) => d.patient_id === patient.patient_id)
  const doctorRole = isDoctor(user) && !isNurse(user) && !isBhw(user)
  const nurseRole = isNurse(user) && !isDoctor(user) && !isBhw(user)
  const bhwRole = isBhw(user) && !isNurse(user) && !isDoctor(user)
  const canViewHistory = doctorRole
  const age = patient.dob ? Math.floor((Date.now() - new Date(patient.dob).getTime()) / 3.15576e10) : null

  const isReturning = history.length >= 1 || patient.patient_type === 'returning'
  const canBhwEditPrior = bhwRole && isReturning
  const hasWaitingVisit = history.some((v) => v.queue_status === 'waiting')
  const latestWithVitals = history.find((v) => v.vitals_json && Object.keys(v.vitals_json).length > 0)

  return (
    <section className="card rise overflow-hidden border border-indigo-100 shadow-md">
      <div className="border-b border-slate-200/80 bg-gradient-to-r from-indigo-50/90 via-white to-sky-50/70 px-7 pt-6 pb-6">
        <div className="flex items-center justify-between gap-2 border-b border-indigo-100/80 pb-4">
          <span className="tracked text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
            Patient Clinical Chart
          </span>
          <span className="font-mono text-xs font-bold text-slate-500">
            Record ID: <b className="text-indigo-deep">{patient.patient_id}</b>
          </span>
        </div>

        {/* Patient identity row with action button aligned on the far right */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-extrabold text-white shadow-sm">
              {initials(`${patient.first_name} ${patient.last_name}`)}
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-3xl font-extrabold tracking-tight text-indigo-deep">
                  {patient.first_name} {patient.last_name}
                </h2>
                <span className="rounded-full bg-indigo-100/80 px-3 py-1 text-xs font-bold text-indigo-800">
                  {isReturning ? 'Returning · Prior History' : 'First-Time Patient'}
                </span>
                {patient.sync_status === 'pending' && <Pending />}
              </div>
              <p className="mt-1 font-mono text-sm font-bold text-indigo-600">{patient.patient_id}</p>
            </div>
          </div>

          {nurseRole && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onAddVitals}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
              >
                <Thermometer className="h-4 w-4" /> Add vitals
              </button>
            </div>
          )}

          {doctorRole && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {hasWaitingVisit ? (
                <button
                  type="button"
                  onClick={onMarkDone}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> Mark as Done
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAddVisit}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-5 py-3 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
                >
                  <Plus className="h-4 w-4" /> New visit
                </button>
              )}
            </div>
          )}
        </div>

        {/* CareSync-styled Patient Details Card */}
        <div className="mt-6 rounded-2xl border border-indigo-100/90 bg-slate-50/70 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="tracked text-[10px] font-bold uppercase text-indigo-900/60">
              Patient details
            </p>
            {canBhwEditPrior && (
              <button
                type="button"
                onClick={onEditDetails}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-deep shadow-xs transition hover:bg-indigo-50"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit details
              </button>
            )}
          </div>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-slate-100 bg-white px-4 py-2.5">
              <dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Gender</dt>
              <dd className="font-bold text-indigo-deep">{patient.gender || 'Not recorded'}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-slate-100 bg-white px-4 py-2.5">
              <dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Date of Birth</dt>
              <dd className="font-bold text-indigo-deep">{fmtLongDate(patient.dob)}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-slate-100 bg-white px-4 py-2.5">
              <dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Age</dt>
              <dd className="font-bold text-indigo-deep">
                {age != null && Number.isFinite(age) ? `${age} yrs` : 'Not recorded'}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-slate-100 bg-white px-4 py-2.5">
              <dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Contact Number</dt>
              <dd className="font-bold text-indigo-deep">{patient.contact_number || 'Not recorded'}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-slate-100 bg-white px-4 py-2.5">
              <dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Address</dt>
              <dd className="font-bold text-indigo-deep">{patient.address || 'Not recorded'}</dd>
            </div>
          </dl>
        </div>

        {/* Latest Recorded Vitals Strip */}
        {latestWithVitals && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-rose-100 bg-rose-50/50 px-4 py-2.5 text-xs">
            <span className="mr-1 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
              <Thermometer className="h-3.5 w-3.5" /> Latest Vitals ({fmtDate(latestWithVitals.visit_date)}):
            </span>
            {latestWithVitals.vitals_json.bp && <Vital k="BP" v={latestWithVitals.vitals_json.bp} />}
            {latestWithVitals.vitals_json.temp && <Vital k="Temp" v={`${latestWithVitals.vitals_json.temp}°C`} />}
            {latestWithVitals.vitals_json.weight && <Vital k="Wt" v={`${latestWithVitals.vitals_json.weight} kg`} />}
            {latestWithVitals.vitals_json.pulse && <Vital k="Pulse" v={`${latestWithVitals.vitals_json.pulse} bpm`} />}
          </div>
        )}
      </div>

      {/* Clinical Encounter History */}
      <div className="p-7">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-600">
            Clinical Encounter History · {history.length}
          </h3>
          {!canViewHistory && (
            <span className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-500">
              <EyeOff className="h-3.5 w-3.5" /> Clinical chart records restricted to Doctor
            </span>
          )}
        </div>

        {history.length === 0 && (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No clinical encounters recorded yet.
          </p>
        )}

        <ol className="relative mt-5 space-y-5 border-l-2 border-indigo-100 pl-6">
          {history.map((v) => {
            const vm = meds.filter((d) => d.visit_id === v.visit_id)
            const isWaiting = v.queue_status === 'waiting'
            return (
              <li key={v.visit_id} className="relative">
                <span
                  className={`absolute -left-[31px] top-2 h-3.5 w-3.5 rounded-full border-2 border-white ring-2 ${
                    isWaiting ? 'bg-sky-500 ring-sky-200' : 'bg-indigo-600 ring-indigo-100'
                  }`}
                />
                <div
                  className={`rounded-2xl border p-5 transition ${
                    isWaiting ? 'border-sky-200 bg-sky-50/40' : 'border-slate-200/80 bg-slate-50/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="text-base font-extrabold text-ink">{fmtDate(v.visit_date)}</p>
                    <span className="rounded-lg bg-indigo-100/80 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                      {v.purpose_of_visit}
                    </span>
                    <QueueBadge status={v.queue_status || 'done'} />
                    {v.sync_status === 'pending' && <Pending />}
                    <span className="ml-auto text-xs font-medium text-slate-500">
                      Attending: <b className="text-slate-700">{userName(v.attending_staff_id)}</b>
                    </span>
                  </div>

                  {isWaiting && (
                    <div className="mt-3 rounded-xl border border-sky-200 bg-white px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-sky-800">
                        Patient is currently waiting in the clinical queue.
                      </span>
                    </div>
                  )}

                  {v.vitals_json && Object.keys(v.vitals_json).length > 0 && (
                    <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs">
                      <Thermometer className="h-4 w-4 text-rose-400" />
                      {v.vitals_json.bp && <Vital k="BP" v={v.vitals_json.bp} />}
                      {v.vitals_json.temp && <Vital k="Temp" v={`${v.vitals_json.temp}°C`} />}
                      {v.vitals_json.weight && <Vital k="Wt" v={`${v.vitals_json.weight} kg`} />}
                      {v.vitals_json.pulse && <Vital k="Pulse" v={`${v.vitals_json.pulse} bpm`} />}
                    </div>
                  )}

                  {canViewHistory && (
                    <>
                      <div className="mt-3.5 space-y-1.5 text-sm text-slate-700">
                        {v.chief_complaint && (
                          <p>
                            <b className="text-slate-900">Chief Complaint:</b> {v.chief_complaint}
                          </p>
                        )}
                        {v.diagnosis && (
                          <p>
                            <b className="text-slate-900">Diagnosis:</b> {v.diagnosis}
                          </p>
                        )}
                        {v.clinical_notes && (
                          <p>
                            <b className="text-slate-900">Clinical Notes:</b> {v.clinical_notes}
                          </p>
                        )}
                        {v.prescription_notes && (
                          <p className="flex items-center gap-1.5 pt-0.5">
                            <ClipboardList className="h-4 w-4 shrink-0 text-indigo-500" />
                            <span>
                              <b className="text-slate-900">Rx / Instructions:</b> {v.prescription_notes}
                            </span>
                          </p>
                        )}
                      </div>

                      {vm.length > 0 && (
                        <div className="mt-4 border-t border-slate-200/70 pt-3.5">
                          <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-emerald-700">
                            <Pill className="h-3.5 w-3.5" /> Dispensed Medicines ({vm.length})
                          </p>
                          <ul className="grid gap-2 sm:grid-cols-2">
                            {vm.map((d) => (
                              <DispensedItem key={d.transaction_id} d={d} supplies={supplies} batches={batches} />
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

function DispensedItem({ d, supplies, batches }) {
  const s = supplies.find((item) => item.supply_id === d.supply_id) || {}
  const b = batches.find((batch) => batch.batch_id === d.batch_id) || {}

  const name = s.item_name || s.name || s.medicine_name || 'Unknown item'
  const type = d.dosage_form || s.dosage_form || s.form || s.category || null
  const instructions = d.dosage_instructions || d.instructions || null
  const unit = s.unit || s.uom || ''
  const qty = d.quantity_dispensed ?? d.quantity ?? d.qty

  return (
    <li className="rounded-lg bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900 ring-1 ring-emerald-100">
      <p className="text-sm font-bold">{name}</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        {b.batch_number && (
          <>
            <dt className="font-semibold text-emerald-700">Batch</dt>
            <dd>
              {b.batch_number} {b.expiration_date ? `(Exp ${b.expiration_date})` : ''}
            </dd>
          </>
        )}
        <dt className="font-semibold text-emerald-700">Type / form</dt>
        <dd>{type || 'Not recorded'}</dd>
        <dt className="font-semibold text-emerald-700">Dosage / instructions</dt>
        <dd>{instructions || 'Not recorded'}</dd>
        <dt className="font-semibold text-emerald-700">Quantity</dt>
        <dd>{qty != null ? `${qty}${unit ? ` ${unit}` : ''}` : 'Not recorded'}</dd>
      </dl>
    </li>
  )
}

const Vital = ({ k, v }) => (
  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-slate-200">
    <b className="text-slate-500">{k}</b> {v}
  </span>
)
