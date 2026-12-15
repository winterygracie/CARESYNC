import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudOff,
  EyeOff,
  FileText,
  History,
  ListPlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Stethoscope,
  Thermometer,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import Modal from '../components/Modal.jsx'
import RegisterPatientDialog from '../components/RegisterPatientDialog.jsx'
import { DEFAULT_ADDRESS, VISIT_PURPOSES } from '../data/fixtures.js'
import {
  findSimilarPatients,
  fmtDate,
  initials,
  isBhw,
  isDoctor,
  isNurse,
  userName,
  useWorkspace,
} from '../lib/workspace.jsx'

const fmtLongDate = (iso) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Not recorded'

const calcAge = (dob) => {
  if (!dob) return null
  const age = Math.floor((Date.now() - new Date(dob).getTime()) / 3.15576e10)
  return Number.isFinite(age) && age >= 0 ? age : null
}

const BHW_TEMPLATES = [
  {
    id: 'bp_check',
    label: 'BP / Vital Check',
    purpose: 'BP Check',
    priority: 'routine',
    prompt: 'Routine BP & vital signs monitoring; ask about dizziness, headache, or missed maintenance meds.',
  },
  {
    id: 'maternal',
    label: 'Maternal / Prenatal',
    purpose: 'Prenatal',
    priority: 'priority',
    prompt: 'Prenatal check-in (AOG, fetal movement, maternal BP/weight, iron-folic acid compliance).',
  },
  {
    id: 'pediatric',
    label: 'Pediatric / Immunization',
    purpose: 'Immunization',
    priority: 'priority',
    prompt: 'Child growth & immunization schedule verification (weight, temp, vaccine dose due).',
  },
  {
    id: 'home_followup',
    label: 'Home Visit Follow-up',
    purpose: 'Follow-up',
    priority: 'routine',
    prompt: 'Barangay outreach / home-visit follow-up on previous consultation and medication adherence.',
  },
]

const PRIORITY_STYLES = {
  urgent: 'bg-rose-100 text-rose-700 ring-1 ring-rose-200',
  priority: 'bg-amber-100 text-amber-800 ring-1 ring-amber-200',
  routine: 'bg-sky-100 text-sky-700',
}

export default function Patients() {
  const {
    patients,
    visits,
    can,
    markVisitDone,
    markPatientQueueDone,
    removeFromQueue,
    isOnline,
    syncing,
    pendingCount,
    lastSync,
    runSync,
    user,
  } = useWorkspace()

  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [ageFilter, setAgeFilter] = useState('all')
  const [sortBy, setSortBy] = useState('queue_first')
  const [selectedId, setSelectedId] = useState(null)
  const [registerOpen, setRegisterOpen] = useState(params.get('register') === '1')
  const [diagnosisFor, setDiagnosisFor] = useState(null)
  const [vitalsFor, setVitalsFor] = useState(null)
  const [editDetailsFor, setEditDetailsFor] = useState(null)
  const [queueFor, setQueueFor] = useState(null)

  useEffect(() => {
    if (params.get('register')) setParams({}, { replace: true })
  }, []) // eslint-disable-line

  const doctorRole = isDoctor(user) && !isNurse(user) && !isBhw(user)
  const nurseRole = isNurse(user) && !isDoctor(user) && !isBhw(user)
  const bhwRole = isBhw(user) && !isNurse(user) && !isDoctor(user)

  const waitingVisitMap = useMemo(() => {
    const waiting = visits
      .filter((v) => v.queue_status === 'waiting')
      .slice()
      .reverse()
    const map = new Map()
    waiting.forEach((v, idx) => {
      if (!map.has(v.patient_id)) {
        map.set(v.patient_id, { visit: v, order: idx + 1 })
      }
    })
    return map
  }, [visits])

  const patientMetaMap = useMemo(() => {
    const map = new Map()
    for (const p of patients) {
      const pVisits = visits
        .filter((v) => v.patient_id === p.patient_id)
        .sort((a, b) => (b.visit_date || '').localeCompare(a.visit_date || ''))
      const hasPending =
        p.sync_status === 'pending' || pVisits.some((v) => v.sync_status === 'pending')
      map.set(p.patient_id, {
        visitCount: pVisits.length,
        lastVisitDate: pVisits[0]?.visit_date || '',
        age: calcAge(p.dob),
        hasPending,
      })
    }
    return map
  }, [patients, visits])

  const pendingPatientCount = useMemo(
    () => patients.filter((p) => patientMetaMap.get(p.patient_id)?.hasPending).length,
    [patients, patientMetaMap],
  )

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    const filtered = patients.filter((p) => {
      const meta = patientMetaMap.get(p.patient_id) || {}
      const inQueue = waitingVisitMap.has(p.patient_id)

      if (statusFilter === 'queue' && !inQueue) return false
      if (statusFilter === 'pending' && !meta.hasPending) return false

      if (ageFilter !== 'all') {
        if (meta.age == null) return false
        if (ageFilter === 'pediatric' && meta.age >= 18) return false
        if (ageFilter === 'adult' && (meta.age < 18 || meta.age >= 60)) return false
        if (ageFilter === 'senior' && meta.age < 60) return false
      }

      if (!t) return true
      return (
        p.patient_id.toLowerCase().includes(t) ||
        `${p.first_name} ${p.last_name}`.toLowerCase().includes(t) ||
        `${p.last_name} ${p.first_name}`.toLowerCase().includes(t) ||
        (p.address || '').toLowerCase().includes(t)
      )
    })

    return filtered.sort((a, b) => {
      const metaA = patientMetaMap.get(a.patient_id) || {}
      const metaB = patientMetaMap.get(b.patient_id) || {}
      const qA = waitingVisitMap.get(a.patient_id)
      const qB = waitingVisitMap.get(b.patient_id)

      if (sortBy === 'queue_first') {
        if (qA && !qB) return -1
        if (!qA && qB) return 1
        if (qA && qB) return qA.order - qB.order
        return a.patient_id.localeCompare(b.patient_id)
      }
      if (sortBy === 'last_visit') {
        const cmp = (metaB.lastVisitDate || '').localeCompare(metaA.lastVisitDate || '')
        return cmp !== 0 ? cmp : a.patient_id.localeCompare(b.patient_id)
      }
      if (sortBy === 'visit_count') {
        const cmp = (metaB.visitCount || 0) - (metaA.visitCount || 0)
        return cmp !== 0 ? cmp : a.patient_id.localeCompare(b.patient_id)
      }
      if (sortBy === 'age') {
        const cmp = (metaB.age ?? -1) - (metaA.age ?? -1)
        return cmp !== 0 ? cmp : a.patient_id.localeCompare(b.patient_id)
      }
      return a.patient_id.localeCompare(b.patient_id)
    })
  }, [patients, q, statusFilter, ageFilter, sortBy, patientMetaMap, waitingVisitMap])

  useEffect(() => {
    if (results.length === 0) return
    if (!selectedId || !results.some((p) => p.patient_id === selectedId)) {
      setSelectedId(results[0].patient_id)
    }
  }, [results, selectedId])

  const selected = patients.find((p) => p.patient_id === selectedId) || results[0] || null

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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight">Patients &amp; Records</h1>
          <p className="mt-1 text-slate-500">
            Find patient profiles, manage walk-in queue triage, and document care.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-indigo-100 bg-white px-3.5 py-2 text-xs shadow-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-bold ${
              isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>
          <span className="text-slate-500">
            Last synced:{' '}
            <b className="text-slate-700">
              {lastSync
                ? new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : 'Just now'}
            </b>
          </span>
          {pendingCount > 0 ? (
            <button
              type="button"
              onClick={() => runSync?.('manual')}
              disabled={!isOnline || syncing}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-white transition hover:bg-amber-600 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : `Sync ${pendingCount} pending`}
            </button>
          ) : (
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">
              All records synced
            </span>
          )}
        </div>
      </div>

      <div className="sticky top-0 z-20 -mx-2 mt-5 flex flex-wrap items-center gap-2.5 bg-white/95 px-2 py-3 backdrop-blur">
        <label className="relative flex min-w-[240px] flex-1 items-center sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-periwinkle focus:ring-2 focus:ring-periwinkle/20"
            placeholder="Search name, ID (AMP-2026-0001), or purok..."
          />
        </label>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`rounded-lg px-3 py-1.5 transition ${
              statusFilter === 'all' ? 'bg-indigo-deep text-white' : 'text-slate-500 hover:text-ink'
            }`}
          >
            All ({patients.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('queue')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              statusFilter === 'queue' ? 'bg-indigo-deep text-white' : 'text-slate-500 hover:text-ink'
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> In Queue ({waitingVisitMap.size})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              statusFilter === 'pending' ? 'bg-amber-600 text-white' : 'text-slate-500 hover:text-ink'
            }`}
          >
            <CloudOff className="h-3.5 w-3.5" /> Unsynced ({pendingPatientCount})
          </button>
        </div>

        <select
          aria-label="Filter by age group"
          value={ageFilter}
          onChange={(e) => setAgeFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400"
        >
          <option value="all">All ages</option>
          <option value="pediatric">Pediatric (&lt;18y)</option>
          <option value="adult">Adult (18–59y)</option>
          <option value="senior">Senior (60+y)</option>
        </select>

        <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">
          <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
          <select
            aria-label="Sort directory"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-transparent outline-none"
          >
            <option value="queue_first">Sort: Queued first</option>
            <option value="last_visit">Sort: Last visit</option>
            <option value="visit_count">Sort: Most visits</option>
            <option value="age">Sort: Age (oldest)</option>
            <option value="id_asc">Sort: Patient ID (A–Z)</option>
          </select>
        </label>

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

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-[0.95fr_1.4fr]">
        <section className="flex flex-col overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm">
          <div className="flex items-end justify-between bg-gradient-to-r from-indigo-100 to-sky-100 px-5 py-4">
            <div>
              <h2 className="text-lg font-extrabold text-indigo-deep">
                {statusFilter === 'queue'
                  ? 'Active triage queue'
                  : statusFilter === 'pending'
                    ? 'Pending offline uploads'
                    : 'Patient directory'}
              </h2>
              <p className="text-xs text-indigo-900/60">
                {results.length} of {patients.length} records · Click row to preview chart
              </p>
            </div>
            <p className="tracked text-[10px] font-bold uppercase text-indigo-900/50">
              {waitingVisitMap.size} waiting
            </p>
          </div>

          <ul className="max-h-[640px] flex-1 divide-y divide-slate-100 overflow-y-auto">
            {results.map((p) => {
              const qEntry = waitingVisitMap.get(p.patient_id)
              const meta = patientMetaMap.get(p.patient_id) || {}
              const isSelected = selected?.patient_id === p.patient_id

              return (
                <li
                  key={p.patient_id}
                  className={`flex items-center gap-2 px-4 py-3 transition hover:bg-indigo-50/50 ${
                    isSelected ? 'bg-indigo-50/90 ring-1 ring-inset ring-indigo-200' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(p.patient_id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-xs font-bold text-rose-500">
                      {initials(`${p.first_name} ${p.last_name}`)}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-indigo-deep">
                        <span className="truncate">
                          {p.first_name} {p.last_name}
                        </span>
                        {qEntry && (
                          <QueueBadge
                            status="waiting"
                            order={qEntry.order}
                            purpose={qEntry.visit?.purpose_of_visit}
                            priority={qEntry.visit?.priority}
                          />
                        )}
                        {meta.hasPending && <Pending />}
                      </span>

                      <span className="mt-0.5 block truncate text-xs text-slate-500">
                        {p.patient_id} · DOB {fmtDate(p.dob)}
                        {meta.age != null ? ` (${meta.age}y)` : ''} · {meta.visitCount || 0} visits
                      </span>

                      <span className="block truncate text-[11px] text-slate-400">
                        Last visit: {meta.lastVisitDate ? fmtDate(meta.lastVisitDate) : 'No visits yet'}
                      </span>
                    </span>
                  </button>

                  {bhwRole ? (
                    qEntry ? (
                      <button
                        type="button"
                        onClick={() => removeFromQueue(p.patient_id)}
                        title="Remove from queue"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-700 transition hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700"
                      >
                        <X className="h-3 w-3" /> Dequeue
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(p.patient_id)
                          setQueueFor(p)
                        }}
                        title="Add walk-in patient to active queue"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-deep px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:brightness-110"
                      >
                        <ListPlus className="h-3.5 w-3.5" /> + Queue
                      </button>
                    )
                  ) : (
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-rose-300" />
                  )}
                </li>
              )
            })}

            {results.length === 0 && (
              <li className="p-8 text-center text-sm text-slate-500">
                No patient records match your current search or filter criteria.
              </li>
            )}
          </ul>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] font-semibold text-slate-500">
            <span>Showing {results.length} patient(s)</span>
            <span>{pendingPatientCount} unsynced</span>
          </div>
        </section>

        {selected ? (
          <PatientChart
            patient={selected}
            queueInfo={waitingVisitMap.get(selected.patient_id)}
            onAddDiagnosis={() => doctorRole && setDiagnosisFor(selected)}
            onAddVitals={() => nurseRole && setVitalsFor(selected)}
            onEditDetails={() => bhwRole && setEditDetailsFor(selected)}
            onOpenQueueModal={() => bhwRole && setQueueFor(selected)}
            onMarkDone={() => handleMarkPatientDone(selected.patient_id)}
          />
        ) : (
          <section className="grid min-h-[460px] place-items-center rounded-2xl border border-indigo-100 bg-sky-50/70 p-12 text-center">
            <div>
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white text-indigo-600 shadow-sm">
                <Users className="h-6 w-6" />
              </span>
              <h3 className="mt-4 text-xl font-extrabold">No patients available</h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500">
                Register a new patient or clear active filters to view patient charts.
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
      {doctorRole && (
        <DoctorDiagnosisModal patient={diagnosisFor} onClose={() => setDiagnosisFor(null)} />
      )}
      {nurseRole && <NurseVitalsModal patient={vitalsFor} onClose={() => setVitalsFor(null)} />}
      {bhwRole && (
        <>
          <BhwEditDetailsModal patient={editDetailsFor} onClose={() => setEditDetailsFor(null)} />
          <BhwQueueIntakeModal patient={queueFor} onClose={() => setQueueFor(null)} />
        </>
      )}
    </div>
  )
}

function DoctorDiagnosisModal({ patient, onClose }) {
  const { addVisit, updateVisit, visits, user } = useWorkspace()
  const [f, setF] = useState({
    diagnosis: '',
    clinical_notes: '',
    prescription_notes: '',
  })

  const waitingVisit = useMemo(
    () =>
      patient
        ? visits.find((v) => v.patient_id === patient.patient_id && v.queue_status === 'waiting') || null
        : null,
    [patient, visits],
  )

  useEffect(() => {
    if (!patient) return
    setF({
      diagnosis: waitingVisit?.diagnosis || '',
      clinical_notes: waitingVisit?.clinical_notes || '',
      prescription_notes: waitingVisit?.prescription_notes || '',
    })
  }, [patient, waitingVisit])

  if (!patient || !isDoctor(user)) return null

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const save = (e) => {
    e.preventDefault()
    const payload = {
      diagnosis: f.diagnosis.trim(),
      clinical_notes: f.clinical_notes.trim(),
      prescription_notes: f.prescription_notes.trim(),
    }
    if (waitingVisit) {
      updateVisit(waitingVisit.visit_id, payload, true)
    } else {
      addVisit(patient.patient_id, {
        ...payload,
        purpose_of_visit: 'Clinical Diagnosis',
      })
    }
    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Add diagnosis">
      <form onSubmit={save}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          {user?.role || 'Doctor'} · Clinical Assessment
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Add diagnosis · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          Record diagnosis, clinical notes, and prescription notes for {patient.patient_id}.
        </p>

        <div className="mt-4 space-y-3.5">
          <div>
            <label className="label">Diagnosis *</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., Essential Hypertension (Stage 1)"
              value={f.diagnosis}
              onChange={set('diagnosis')}
              required
            />
          </div>

          <div>
            <label className="label">Clinical Notes</label>
            <textarea
              rows={3}
              className="input"
              placeholder="Physical exam findings, assessment, and clinical observations..."
              value={f.clinical_notes}
              onChange={set('clinical_notes')}
            />
          </div>

          <div>
            <label className="label">Prescription Notes</label>
            <textarea
              rows={3}
              className="input"
              placeholder="Treatment regimen, dosage instructions, lifestyle advice, and follow-up schedule..."
              value={f.prescription_notes}
              onChange={set('prescription_notes')}
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save diagnosis
          </button>
        </div>
      </form>
    </Modal>
  )
}

function BhwQueueIntakeModal({ patient, onClose }) {
  const { enqueuePatient, patients, user } = useWorkspace()
  const [templateId, setTemplateId] = useState('bp_check')
  const [purpose, setPurpose] = useState('BP Check')
  const [priority, setPriority] = useState('routine')
  const [notes, setNotes] = useState('')
  const [bp, setBp] = useState('')
  const [temp, setTemp] = useState('')

  useEffect(() => {
    if (!patient) return
    const tpl = BHW_TEMPLATES[0]
    setTemplateId(tpl.id)
    setPurpose(tpl.purpose)
    setPriority(tpl.priority)
    setNotes('')
    setBp('')
    setTemp('')
  }, [patient])

  if (!patient || !isBhw(user) || isNurse(user) || isDoctor(user)) return null

  const applyTemplate = (tpl) => {
    setTemplateId(tpl.id)
    setPurpose(tpl.purpose)
    setPriority(tpl.priority)
    if (!notes) setNotes(tpl.prompt)
  }

  const duplicates = findSimilarPatients(patients, patient).filter(
    (m) => m.patient.patient_id !== patient.patient_id,
  )

  const submit = (e) => {
    e.preventDefault()
    enqueuePatient(patient.patient_id, {
      purpose_of_visit: purpose,
      priority,
      chief_complaint: notes,
      vitals_json: {
        ...(bp.trim() ? { bp: bp.trim() } : {}),
        ...(temp.trim() ? { temp: temp.trim() } : {}),
      },
    })
    onClose()
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Add patient to triage queue">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          BHW Triage &amp; Quick Intake
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Add to Queue · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          Select a structured BHW workflow template to queue {patient.patient_id} for the Nurse &amp; Doctor.
        </p>

        {duplicates.length > 0 && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Possible duplicate profile detected</p>
              <p className="mt-0.5">
                Matches {duplicates[0].patient.first_name} {duplicates[0].patient.last_name} (
                {duplicates[0].patient.patient_id}) on {duplicates[0].reasons.join(', ')}. Verify before queuing.
              </p>
            </div>
          </div>
        )}

        <div className="mt-4">
          <label className="label">BHW Quick-Entry Template</label>
          <div className="grid grid-cols-2 gap-2">
            {BHW_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                  templateId === tpl.id
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-deep'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Visit Purpose Tag *</label>
            <input
              type="text"
              list="bhw-purposes"
              className="input"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              required
            />
            <datalist id="bhw-purposes">
              <option value="BP Check" />
              <option value="Prenatal" />
              <option value="Immunization" />
              <option value="Follow-up" />
              {VISIT_PURPOSES.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="label">Triage Priority *</label>
            <select
              className="input"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="routine">Routine</option>
              <option value="priority">Priority (Prenatal / Pedia / Senior)</option>
              <option value="urgent">Urgent (Immediate attention)</option>
            </select>
          </div>

          <div>
            <label className="label">Initial BP (optional)</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 120/80"
              value={bp}
              onChange={(e) => setBp(e.target.value)}
            />
          </div>

          <div>
            <label className="label">Initial Temp °C (optional)</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 36.7"
              value={temp}
              onChange={(e) => setTemp(e.target.value)}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label">Reason / BHW Intake Notes *</label>
            <textarea
              rows={2}
              className="input"
              placeholder="Brief reason for visit or outreach notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Add to Queue
          </button>
        </div>
      </form>
    </Modal>
  )
}

function BhwEditDetailsModal({ patient, onClose }) {
  const { updatePatient, visits, patients, user } = useWorkspace()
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

  const potentialDuplicates = findSimilarPatients(patients, f).filter(
    (m) => m.patient.patient_id !== patient.patient_id,
  )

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

        {potentialDuplicates.length > 0 && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              Warning: Another chart ({potentialDuplicates[0].patient.first_name}{' '}
              {potentialDuplicates[0].patient.last_name}, {potentialDuplicates[0].patient.patient_id}) matches{' '}
              {potentialDuplicates[0].reasons.join(', ')}.
            </p>
          </div>
        )}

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
              <option value="BP Check">BP Check</option>
              <option value="Prenatal">Prenatal</option>
              <option value="Immunization">Immunization</option>
              <option value="Follow-up">Follow-up</option>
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
  return (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
      Pending upload
    </span>
  )
}

function QueueBadge({ status, order, purpose, priority }) {
  if (status === 'waiting') {
    const tone = PRIORITY_STYLES[priority] || PRIORITY_STYLES.routine
    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${tone}`}>
        <Clock className="h-3 w-3" />
        {order ? `#${order}` : 'Queued'}
        {purpose ? ` · ${purpose}` : ''}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
      <CheckCircle2 className="h-3 w-3" /> Done
    </span>
  )
}

function PatientChart({
  patient,
  queueInfo,
  onAddDiagnosis,
  onAddVitals,
  onEditDetails,
  onOpenQueueModal,
  onMarkDone,
}) {
  const { visits, user } = useWorkspace()
  const history = useMemo(
    () =>
      visits
        .filter((v) => v.patient_id === patient.patient_id)
        .sort((a, b) => (b.visit_date || '').localeCompare(a.visit_date || '')),
    [visits, patient.patient_id],
  )

  const doctorRole = isDoctor(user) && !isNurse(user) && !isBhw(user)
  const nurseRole = isNurse(user) && !isDoctor(user) && !isBhw(user)
  const bhwRole = isBhw(user) && !isNurse(user) && !isDoctor(user)
  const canViewHistory = doctorRole
  const age = calcAge(patient.dob)

  const isReturning = history.length >= 1 || patient.patient_type === 'returning'
  const canBhwEditPrior = bhwRole && isReturning
  const hasWaitingVisit = history.some((v) => v.queue_status === 'waiting')
  const latestWithVitals = history.find((v) => v.vitals_json && Object.keys(v.vitals_json).length > 0)
  const latestCompleted = history.find((v) => v.queue_status !== 'waiting') || history[0]
  const priorDiagnoses = history
    .slice(1)
    .filter((v) => v.diagnosis && String(v.diagnosis).trim().length > 0)

  return (
    <section className="card rise overflow-hidden border border-indigo-100 shadow-md">
      <div className="border-b border-slate-200/80 bg-gradient-to-r from-indigo-50/90 via-white to-sky-50/70 px-7 pt-6 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100/80 pb-4">
          <div className="flex items-center gap-2">
            <span className="tracked text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
              Patient Clinical Chart
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                patient.sync_status === 'pending'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {patient.sync_status === 'pending' ? 'Pending upload' : 'Synced'}
            </span>
          </div>
          <span className="font-mono text-xs font-bold text-slate-500">
            Record ID: <b className="text-indigo-deep">{patient.patient_id}</b>
          </span>
        </div>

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
                {queueInfo && (
                  <QueueBadge
                    status="waiting"
                    order={queueInfo.order}
                    purpose={queueInfo.visit?.purpose_of_visit}
                    priority={queueInfo.visit?.priority}
                  />
                )}
              </div>
              <p className="mt-1 font-mono text-sm font-bold text-indigo-600">{patient.patient_id}</p>
            </div>
          </div>

          {bhwRole && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenQueueModal}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
              >
                <ListPlus className="h-4 w-4" />
                {hasWaitingVisit ? 'Update Triage' : 'Add to Queue'}
              </button>
            </div>
          )}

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
              <button
                type="button"
                onClick={onAddDiagnosis}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-5 py-3 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
              >
                <Stethoscope className="h-4 w-4" /> Add diagnosis
              </button>
              {hasWaitingVisit && (
                <button
                  type="button"
                  onClick={onMarkDone}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> Mark as Done
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-indigo-100 bg-white px-4 py-3 text-xs">
            <p className="tracked text-[10px] font-bold uppercase text-indigo-500">Active Triage / Care Note</p>
            <p className="mt-1 font-semibold text-slate-700">
              {queueInfo?.visit
                ? `${queueInfo.visit.purpose_of_visit}${
                    queueInfo.visit.chief_complaint ? ` — ${queueInfo.visit.chief_complaint}` : ''
                  }`
                : 'Not currently in waiting queue'}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-100 bg-white px-4 py-3 text-xs">
            <p className="tracked text-[10px] font-bold uppercase text-indigo-500">Last Visit Summary</p>
            <p className="mt-1 font-semibold text-slate-700">
              {latestCompleted
                ? `${fmtDate(latestCompleted.visit_date)} · ${latestCompleted.purpose_of_visit || 'Visit'}${
                    latestCompleted.diagnosis ? ` (${latestCompleted.diagnosis})` : ''
                  }`
                : 'No prior visit recorded'}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-indigo-100/90 bg-slate-50/70 p-5">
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
                {age != null ? `${age} yrs` : 'Not recorded'}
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

        {canViewHistory && priorDiagnoses.length > 0 && (
          <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-xs">
            <p className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-indigo-700">
              <History className="h-3.5 w-3.5" /> Prior Diagnoses on Record ({priorDiagnoses.length})
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {priorDiagnoses.map((pv) => (
                <span
                  key={pv.visit_id}
                  className="rounded-lg border border-indigo-200/80 bg-white px-2.5 py-1 font-semibold text-indigo-950"
                >
                  {fmtDate(pv.visit_date)}: <b>{pv.diagnosis}</b>
                </span>
              ))}
            </div>
          </div>
        )}

        {history.length === 0 && (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No clinical encounters recorded yet.
          </p>
        )}

        <ol className="relative mt-5 ml-1 space-y-5 border-l-2 border-indigo-100 pl-7">
          {history.map((v, idx) => {
            const isWaiting = v.queue_status === 'waiting'
            const isPriorEncounter = idx > 0
            return (
              <li key={v.visit_id} className="relative">
                <span
                  className={`absolute -left-[35px] top-4 h-3.5 w-3.5 rounded-full border-2 border-white ring-2 ${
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
                    {isPriorEncounter && (
                      <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        Prior Encounter
                      </span>
                    )}
                    <QueueBadge
                      status={v.queue_status || 'done'}
                      order={isWaiting ? queueInfo?.order : undefined}
                      priority={v.priority}
                    />
                    {v.sync_status === 'pending' && <Pending />}
                    <span className="ml-auto text-xs font-medium text-slate-500">
                      Attending: <b className="text-slate-700">{userName(v.attending_staff_id)}</b>
                    </span>
                  </div>

                  {isWaiting && (
                    <div className="mt-3 rounded-xl border border-sky-200 bg-white px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-sky-800">
                        Patient is currently waiting in the clinical queue
                        {v.chief_complaint ? ` · ${v.chief_complaint}` : '.'}
                      </span>
                    </div>
                  )}

                  {v.vitals_json && Object.keys(v.vitals_json).length > 0 && (
                    <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs">
                      <Thermometer className="h-4 w-4 shrink-0 text-rose-400" />
                      {v.vitals_json.bp && <Vital k="BP" v={v.vitals_json.bp} />}
                      {v.vitals_json.temp && <Vital k="Temp" v={`${v.vitals_json.temp}°C`} />}
                      {v.vitals_json.weight && <Vital k="Wt" v={`${v.vitals_json.weight} kg`} />}
                      {v.vitals_json.pulse && <Vital k="Pulse" v={`${v.vitals_json.pulse} bpm`} />}
                    </div>
                  )}

                  {canViewHistory && (
                    <div className="mt-3.5 space-y-2 text-sm text-slate-700">
                      {v.chief_complaint && (
                        <p>
                          <b className="text-slate-900">Chief Complaint:</b> {v.chief_complaint}
                        </p>
                      )}
                      {v.diagnosis && (
                        <p className="flex items-start gap-1.5">
                          <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                          <span>
                            <b className="text-slate-900">
                              {isPriorEncounter ? 'Prior Diagnosis:' : 'Diagnosis:'}
                            </b>{' '}
                            {v.diagnosis}
                          </span>
                        </p>
                      )}
                      {v.clinical_notes && (
                        <p className="flex items-start gap-1.5">
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                          <span>
                            <b className="text-slate-900">Clinical Notes:</b> {v.clinical_notes}
                          </span>
                        </p>
                      )}
                      {v.prescription_notes && (
                        <p className="flex items-start gap-1.5 pt-0.5">
                          <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
                          <span>
                            <b className="text-slate-900">Prescription Notes:</b> {v.prescription_notes}
                          </span>
                        </p>
                      )}
                    </div>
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

const Vital = ({ k, v }) => (
  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-slate-200">
    <b className="text-slate-500">{k}</b> {v}
  </span>
)
