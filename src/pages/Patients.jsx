import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  ListPlus,
  Search,
  Stethoscope,
  Thermometer,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import Modal from '../components/Modal.jsx'
import { DEFAULT_ADDRESS } from '../data/fixtures.js'
import {
  findSimilarPatients,
  fmtDate,
  initials,
  isBhw,
  isDoctor,
  isNurse,
  todayISO,
  userName,
  useWorkspace,
} from '../lib/workspace.jsx'

const QUICK_TEMPLATES = [
  {
    label: 'Fever / Flu Checkup',
    purpose_of_visit: 'General consultation',
    priority: 'routine',
    chief_complaint: 'Fever, body malaise, and cough',
  },
  {
    label: 'Prenatal / Maternal',
    purpose_of_visit: 'Prenatal checkup',
    priority: 'routine',
    chief_complaint: 'Routine prenatal monitoring and checkup',
  },
  {
    label: 'BP / Hypertension Follow-up',
    purpose_of_visit: 'Follow-up consultation',
    priority: 'routine',
    chief_complaint: 'Blood pressure monitoring and maintenance follow-up',
  },
  {
    label: 'Child Immunization',
    purpose_of_visit: 'Immunization',
    priority: 'routine',
    chief_complaint: 'Scheduled pediatric vaccination',
  },
]

const calcAge = (dob) => {
  if (!dob) return '—'
  const birth = new Date(`${dob}T00:00:00`)
  if (Number.isNaN(birth.getTime())) return '—'
  const now = new Date()
  let age = now.getFullYear() - birth.getFullYear()
  const m = now.getMonth() - birth.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
    age -= 1
  }
  return age >= 0 ? `${age} yrs` : '—'
}

const hasAnyVitals = (vit = {}) =>
  Boolean(vit.bp || vit.temp || vit.pulse || vit.weight || vit.rr || vit.spo2)

export default function Patients() {
  const {
    user,
    patients,
    visits,
    registerPatient,
    updatePatient,
    enqueuePatient,
    removeFromQueue,
    recordVitals,
    addVisit,
    updateVisit,
    markVisitDone,
  } = useWorkspace()

  const bhwRole = isBhw(user)
  const nurseRole = isNurse(user)
  const doctorRole = isDoctor(user)

  const [view, setView] = useState('all') // 'all' | 'queue'
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('all') // 'all' | 'first_time' | 'returning'
  const [selectedPatientId, setSelectedPatientId] = useState(null)

  const [registerOpen, setRegisterOpen] = useState(false)
  const [editPatientTarget, setEditPatientTarget] = useState(null)
  const [queueTarget, setQueueTarget] = useState(null)
  const [vitalsTarget, setVitalsTarget] = useState(null)
  const [diagnosisTarget, setDiagnosisTarget] = useState(null)

  const waitingByPatient = useMemo(() => {
    const map = new Map()
    for (const v of visits) {
      if (v.queue_status === 'waiting' && !map.has(v.patient_id)) {
        map.set(v.patient_id, v)
      }
    }
    return map
  }, [visits])

  const visitsByPatient = useMemo(() => {
    const map = new Map()
    for (const v of visits) {
      const list = map.get(v.patient_id) || []
      list.push(v)
      map.set(v.patient_id, list)
    }
    return map
  }, [visits])

  const filteredPatients = useMemo(() => {
    const term = q.trim().toLowerCase()
    return patients.filter((p) => {
      const waitingVisit = waitingByPatient.get(p.patient_id)
      if (view === 'queue' && !waitingVisit) return false
      if (typeFilter !== 'all' && p.patient_type !== typeFilter) return false

      if (!term) return true
      const fullName = `${p.first_name || ''} ${p.last_name || ''}`.toLowerCase()
      return (
        fullName.includes(term) ||
        (p.patient_id || '').toLowerCase().includes(term) ||
        (p.address || '').toLowerCase().includes(term) ||
        (p.contact_number || '').toLowerCase().includes(term)
      )
    })
  }, [patients, q, typeFilter, view, waitingByPatient])

  const selectedPatient = useMemo(
    () => patients.find((p) => p.patient_id === selectedPatientId) || null,
    [patients, selectedPatientId],
  )

  const selectedVisits = useMemo(() => {
    if (!selectedPatient) return []
    return (visitsByPatient.get(selectedPatient.patient_id) || [])
      .slice()
      .sort((a, b) =>
        (b.queued_at || b.visit_date || '').localeCompare(a.queued_at || a.visit_date || ''),
      )
  }, [selectedPatient, visitsByPatient])

  const latestVitalsVisit = useMemo(
    () => selectedVisits.find((v) => hasAnyVitals(v.vitals_json)) || null,
    [selectedVisits],
  )

  const waitingCount = waitingByPatient.size
  const returningCount = patients.filter((p) => p.patient_type === 'returning').length

  return (
    <div className="rise space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="tracked text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
            Patient Registry · Triage &amp; Clinical Records
          </p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-indigo-deep">
            Patients &amp; Records
          </h1>
          <p className="mt-1 text-slate-500">
            Manage patient profiles, active queue, vitals recording, and clinical consultations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedPatient && (
            <button
              type="button"
              onClick={() => setSelectedPatientId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" /> Back to directory
            </button>
          )}
          {bhwRole && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
            >
              <UserPlus className="h-4 w-4" /> Register patient
            </button>
          )}
        </div>
      </div>

      {/* Selected Patient Profile Card (Maria Santos Style) */}
      {selectedPatient && (
        <PatientProfileCard
          patient={selectedPatient}
          visits={selectedVisits}
          latestVitalsVisit={latestVitalsVisit}
          waitingVisit={waitingByPatient.get(selectedPatient.patient_id) || null}
          bhwRole={bhwRole}
          nurseRole={nurseRole}
          doctorRole={doctorRole}
          onEdit={() => setEditPatientTarget(selectedPatient)}
          onQueue={() => setQueueTarget(selectedPatient)}
          onAddVitals={() =>
            setVitalsTarget({
              patient: selectedPatient,
              visit: waitingByPatient.get(selectedPatient.patient_id) || null,
            })
          }
          onAddDiagnosis={() =>
            setDiagnosisTarget({
              patient: selectedPatient,
              visit: waitingByPatient.get(selectedPatient.patient_id) || null,
            })
          }
        />
      )}

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Patients</p>
          <p className="mt-2 text-3xl font-extrabold text-indigo-deep">{patients.length}</p>
          <p className="mt-1 text-xs text-slate-500">{returningCount} returning patient record(s)</p>
        </div>

        <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Waiting in Queue</p>
          <p className="mt-2 text-3xl font-extrabold text-amber-700">{waitingCount}</p>
          <p className="mt-1 text-xs text-slate-500">Active encounters awaiting care</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Logged Visits</p>
          <p className="mt-2 text-3xl font-extrabold text-indigo-deep">{visits.length}</p>
          <p className="mt-1 text-xs text-slate-500">Vitals &amp; clinical consultation history</p>
        </div>
      </div>

      {/* View Switcher & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setView('all')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              view === 'all' ? 'bg-indigo-deep text-white shadow-xs' : 'text-slate-600 hover:text-ink'
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Patient Directory ({patients.length})
          </button>
          <button
            type="button"
            onClick={() => setView('queue')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              view === 'queue' ? 'bg-indigo-deep text-white shadow-xs' : 'text-slate-600 hover:text-ink'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" /> Active Queue ({waitingCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, ID, address..."
              className="rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs font-medium text-ink outline-none focus:border-indigo-400"
            />
          </label>

          <select
            aria-label="Filter patient type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
          >
            <option value="all">All types</option>
            <option value="first_time">First-time</option>
            <option value="returning">Returning</option>
          </select>
        </div>
      </div>

      {/* Patient Directory / Queue Table */}
      <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Patient</th>
                <th className="px-4 py-3.5">Demographics / Address</th>
                <th className="px-4 py-3.5">Type &amp; Sync</th>
                <th className="px-4 py-3.5">Queue / Visit Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPatients.map((p) => {
                const waitingVisit = waitingByPatient.get(p.patient_id)
                const history = visitsByPatient.get(p.patient_id) || []
                const isPrior = history.length > 0 || p.patient_type === 'returning'
                const isSelected = selectedPatientId === p.patient_id

                return (
                  <tr
                    key={p.patient_id}
                    className={`transition hover:bg-indigo-50/40 ${
                      isSelected ? 'bg-indigo-50/60' : ''
                    }`}
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedPatientId(p.patient_id)}
                        className="text-left font-bold text-indigo-deep hover:underline"
                      >
                        {p.first_name} {p.last_name}
                      </button>
                      <p className="font-mono text-[11px] text-slate-400">
                        {p.patient_id} · {history.length} visit(s)
                      </p>
                    </td>

                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      <p className="font-semibold text-slate-700">
                        {p.gender || '—'} · DOB {p.dob ? fmtDate(p.dob) : '—'}
                      </p>
                      <p className="text-slate-400">{p.address || DEFAULT_ADDRESS}</p>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            p.patient_type === 'returning'
                              ? 'bg-indigo-100 text-indigo-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {p.patient_type === 'returning' ? 'Returning' : 'First-time'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            p.sync_status === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {p.sync_status || 'synced'}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-xs">
                      {waitingVisit ? (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            <Clock className="h-3 w-3" /> Waiting · {waitingVisit.purpose_of_visit}
                          </span>
                          {waitingVisit.chief_complaint && (
                            <p className="mt-1 text-[11px] text-slate-500">
                              {waitingVisit.chief_complaint}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Not in queue</span>
                      )}
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedPatientId(p.patient_id)}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                        >
                          View profile
                        </button>

                        {bhwRole && (
                          <>
                            <button
                              type="button"
                              onClick={() => setQueueTarget(p)}
                              className="inline-flex items-center gap-1 rounded-xl bg-indigo-deep px-2.5 py-1.5 text-xs font-bold text-white transition hover:brightness-110"
                            >
                              <ListPlus className="h-3.5 w-3.5" />
                              {waitingVisit ? 'Update queue' : 'Queue'}
                            </button>

                            {isPrior && (
                              <button
                                type="button"
                                onClick={() => setEditPatientTarget(p)}
                                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                              >
                                <Edit3 className="h-3.5 w-3.5" /> Edit
                              </button>
                            )}

                            {waitingVisit && (
                              <button
                                type="button"
                                onClick={() => removeFromQueue(p.patient_id)}
                                title="Remove from queue"
                                className="inline-flex items-center rounded-xl border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-bold text-rose-600 transition hover:bg-rose-100"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}

                        {nurseRole && (
                          <button
                            type="button"
                            onClick={() =>
                              setVitalsTarget({ patient: p, visit: waitingVisit || null })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-deep px-2.5 py-1.5 text-xs font-bold text-white transition hover:brightness-110"
                          >
                            <Thermometer className="h-3.5 w-3.5" /> Add vitals
                          </button>
                        )}

                        {doctorRole && (
                          <button
                            type="button"
                            onClick={() =>
                              setDiagnosisTarget({ patient: p, visit: waitingVisit || null })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-deep px-2.5 py-1.5 text-xs font-bold text-white transition hover:brightness-110"
                          >
                            <Stethoscope className="h-3.5 w-3.5" /> + Add diagnosis
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}

              {filteredPatients.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-sm text-slate-500">
                    No patients match the current search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Register Patient Modal (BHW) */}
      {bhwRole && registerOpen && (
        <RegisterPatientModal
          patients={patients}
          onClose={() => setRegisterOpen(false)}
          onRegister={(payload) => {
            const created = registerPatient(payload)
            setRegisterOpen(false)
            if (created?.patient_id) setSelectedPatientId(created.patient_id)
          }}
        />
      )}

      {/* Edit Prior Patient Details Modal (BHW) */}
      {bhwRole && editPatientTarget && (
        <EditPatientModal
          patient={editPatientTarget}
          onClose={() => setEditPatientTarget(null)}
          onSave={(payload) => {
            updatePatient(editPatientTarget.patient_id, payload)
            setEditPatientTarget(null)
          }}
        />
      )}

      {/* Enqueue / Quick Template Modal (BHW) */}
      {bhwRole && queueTarget && (
        <QueuePatientModal
          patient={queueTarget}
          existingVisit={waitingByPatient.get(queueTarget.patient_id) || null}
          onClose={() => setQueueTarget(null)}
          onEnqueue={(payload) => {
            enqueuePatient(queueTarget.patient_id, payload)
            setQueueTarget(null)
          }}
        />
      )}

      {/* Add Vitals Modal (Nurse) */}
      {nurseRole && vitalsTarget && (
        <RecordVitalsModal
          patient={vitalsTarget.patient}
          visit={vitalsTarget.visit}
          onClose={() => setVitalsTarget(null)}
          onSave={(payload, done) => {
            const savedVisit = recordVitals(vitalsTarget.patient.patient_id, payload)
            if (done && savedVisit?.visit_id) markVisitDone(savedVisit.visit_id)
            setVitalsTarget(null)
          }}
        />
      )}

      {/* Clinical Diagnosis Modal (Doctor) */}
      {doctorRole && diagnosisTarget && (
        <DiagnosisModal
          patient={diagnosisTarget.patient}
          visit={diagnosisTarget.visit}
          onClose={() => setDiagnosisTarget(null)}
          onSave={(payload) => {
            if (diagnosisTarget.visit?.visit_id) {
              updateVisit(diagnosisTarget.visit.visit_id, payload, true)
            } else {
              addVisit(diagnosisTarget.patient.patient_id, payload)
            }
            setDiagnosisTarget(null)
          }}
        />
      )}
    </div>
  )
}

function PatientProfileCard({
  patient,
  visits,
  latestVitalsVisit,
  waitingVisit,
  bhwRole,
  nurseRole,
  doctorRole,
  onEdit,
  onQueue,
  onAddVitals,
  onAddDiagnosis,
}) {
  const fullName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim()
  const isPrior = visits.length > 0 || patient.patient_type === 'returning'
  const vit = latestVitalsVisit?.vitals_json || {}
  const vitalsDate = latestVitalsVisit?.visit_date || latestVitalsVisit?.queued_at

  const detailRows = [
    { label: 'GENDER', value: patient.gender || '—' },
    { label: 'DATE OF BIRTH', value: patient.dob ? fmtDate(patient.dob) : '—' },
    { label: 'AGE', value: calcAge(patient.dob) },
    { label: 'CONTACT NUMBER', value: patient.contact_number || '—' },
    { label: 'ADDRESS', value: patient.address || DEFAULT_ADDRESS },
  ]

  const vitalChips = [
    vit.bp && `BP ${vit.bp}`,
    vit.temp && `Temp ${vit.temp}°C`,
    vit.weight && `Wt ${vit.weight} kg`,
    vit.pulse && `Pulse ${vit.pulse} bpm`,
  ].filter(Boolean)

  return (
    <section className="rounded-3xl border border-indigo-100/90 bg-white p-6 shadow-xs">
      {/* Top Identity Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-deep text-lg font-extrabold text-white shadow-sm">
            {initials(fullName) || 'PT'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-extrabold tracking-tight text-indigo-deep">
                {fullName}
              </h2>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-600 ring-1 ring-indigo-100">
                {isPrior ? 'Returning · Prior History' : 'First-time Patient'}
              </span>
              {waitingVisit && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  In Queue · {waitingVisit.purpose_of_visit}
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-xs font-semibold text-indigo-500">
              {patient.patient_id}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {nurseRole && (
            <button
              type="button"
              onClick={onAddVitals}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
            >
              <Thermometer className="h-4 w-4" /> Add vitals
            </button>
          )}
          {doctorRole && (
            <button
              type="button"
              onClick={onAddDiagnosis}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-110"
            >
              <Stethoscope className="h-4 w-4" /> + Add diagnosis
            </button>
          )}
          {bhwRole && (
            <>
              <button
                type="button"
                onClick={onQueue}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-deep px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:brightness-110"
              >
                <ListPlus className="h-4 w-4" />
                {waitingVisit ? 'Update queue' : 'Add to queue'}
              </button>
              {isPrior && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit details
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Patient Details Stack */}
      <div className="mt-6 rounded-2xl border border-indigo-100/70 bg-slate-50/40 p-5">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
          PATIENT DETAILS
        </p>

        <div className="mt-3.5 space-y-2.5">
          {detailRows.map((row) => (
            <div
              key={row.label}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white px-4 py-3 text-sm"
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {row.label}
              </span>
              <span className="font-bold text-indigo-deep">{row.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Latest Vitals Strip */}
      {latestVitalsVisit && vitalChips.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/60 px-4 py-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
            <Activity className="h-3.5 w-3.5" />
            LATEST VITALS ({fmtDate(vitalsDate).toUpperCase()}):
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {vitalChips.map((chip) => (
              <span
                key={chip}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-indigo-deep shadow-2xs"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Visit & Clinical Encounters Log */}
      {visits.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            <UserCheck className="h-3.5 w-3.5 text-indigo-500" /> Visit History ({visits.length})
          </p>
          <div className="mt-3 grid gap-2.5 md:grid-cols-2">
            {visits.map((v) => (
              <div
                key={v.visit_id}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-indigo-deep">
                    {v.visit_id} · {fmtDate(v.visit_date)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      v.queue_status === 'done'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" /> {v.queue_status || 'waiting'}
                  </span>
                </div>
                <p className="mt-1 font-semibold text-slate-700">
                  {v.purpose_of_visit}
                  {v.attending_staff_id ? ` · ${userName(v.attending_staff_id)}` : ''}
                </p>
                {v.chief_complaint && (
                  <p className="mt-1 text-slate-600">
                    <b>Chief Complaint:</b> {v.chief_complaint}
                  </p>
                )}
                {v.diagnosis && (
                  <p className="mt-1 text-slate-800">
                    <b>Diagnosis:</b> {v.diagnosis}
                  </p>
                )}
                {v.clinical_notes && (
                  <p className="mt-1 text-slate-600">
                    <b>Clinical Notes:</b> {v.clinical_notes}
                  </p>
                )}
                {v.prescription_notes && (
                  <p className="mt-1 text-slate-600">
                    <b>Prescription Notes:</b> {v.prescription_notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function RegisterPatientModal({ patients, onClose, onRegister }) {
  const [f, setF] = useState({
    first_name: '',
    last_name: '',
    dob: '',
    gender: 'Female',
    patient_type: 'first_time',
    address: DEFAULT_ADDRESS,
    contact_number: '',
  })

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const similar = useMemo(
    () =>
      findSimilarPatients(patients, {
        first_name: f.first_name,
        last_name: f.last_name,
        dob: f.dob,
      }),
    [patients, f.first_name, f.last_name, f.dob],
  )

  const submit = (e) => {
    e.preventDefault()
    if (!f.first_name.trim() || !f.last_name.trim()) return
    onRegister(f)
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Register new patient">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Barangay Health Worker · Patient Intake
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">Register Patient</h2>
        <p className="text-sm text-slate-500">
          Creates a patient record (or offline `TMP-` ID when offline).
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">First Name *</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., Maria"
              value={f.first_name}
              onChange={set('first_name')}
              required
            />
          </div>

          <div>
            <label className="label">Last Name *</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., Santos"
              value={f.last_name}
              onChange={set('last_name')}
              required
            />
          </div>

          <div>
            <label className="label">Date of Birth</label>
            <input type="date" className="input" value={f.dob} onChange={set('dob')} />
          </div>

          <div>
            <label className="label">Sex / Gender</label>
            <select className="input" value={f.gender} onChange={set('gender')}>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="label">Patient Type</label>
            <select className="input" value={f.patient_type} onChange={set('patient_type')}>
              <option value="first_time">First-time</option>
              <option value="returning">Returning</option>
            </select>
          </div>

          <div>
            <label className="label">Contact Number</label>
            <input
              type="text"
              className="input"
              placeholder="09XX XXX XXXX"
              value={f.contact_number}
              onChange={set('contact_number')}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label">Address / Purok</label>
            <input
              type="text"
              className="input"
              value={f.address}
              onChange={set('address')}
            />
          </div>
        </div>

        {similar.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
            <p className="inline-flex items-center gap-1 font-bold text-amber-900">
              <AlertCircle className="h-3.5 w-3.5" /> Possible existing patient match found:
            </p>
            <ul className="mt-1.5 space-y-1 text-amber-800">
              {similar.slice(0, 3).map((m) => (
                <li key={m.patient.patient_id}>
                  <b>
                    {m.patient.first_name} {m.patient.last_name}
                  </b>{' '}
                  ({m.patient.patient_id}) · matched on {m.reasons.join(', ')}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save patient
          </button>
        </div>
      </form>
    </Modal>
  )
}

function EditPatientModal({ patient, onClose, onSave }) {
  const [f, setF] = useState({
    first_name: patient.first_name || '',
    last_name: patient.last_name || '',
    dob: patient.dob || '',
    gender: patient.gender || 'Female',
    address: patient.address || DEFAULT_ADDRESS,
    contact_number: patient.contact_number || '',
  })

  useEffect(() => {
    setF({
      first_name: patient.first_name || '',
      last_name: patient.last_name || '',
      dob: patient.dob || '',
      gender: patient.gender || 'Female',
      address: patient.address || DEFAULT_ADDRESS,
      contact_number: patient.contact_number || '',
    })
  }, [patient])

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const submit = (e) => {
    e.preventDefault()
    if (!f.first_name.trim() || !f.last_name.trim()) return
    onSave(f)
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Edit patient details">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Barangay Health Worker · Edit Prior Patient
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Edit · {patient.first_name} {patient.last_name}
        </h2>
        <p className="font-mono text-xs text-slate-400">{patient.patient_id}</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">First Name *</label>
            <input type="text" className="input" value={f.first_name} onChange={set('first_name')} required />
          </div>
          <div>
            <label className="label">Last Name *</label>
            <input type="text" className="input" value={f.last_name} onChange={set('last_name')} required />
          </div>
          <div>
            <label className="label">Date of Birth</label>
            <input type="date" className="input" value={f.dob} onChange={set('dob')} />
          </div>
          <div>
            <label className="label">Sex / Gender</label>
            <select className="input" value={f.gender} onChange={set('gender')}>
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="label">Contact Number</label>
            <input type="text" className="input" value={f.contact_number} onChange={set('contact_number')} />
          </div>
          <div>
            <label className="label">Address / Purok</label>
            <input type="text" className="input" value={f.address} onChange={set('address')} />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save changes
          </button>
        </div>
      </form>
    </Modal>
  )
}

function QueuePatientModal({ patient, existingVisit, onClose, onEnqueue }) {
  const [f, setF] = useState({
    purpose_of_visit: existingVisit?.purpose_of_visit || 'General consultation',
    priority: existingVisit?.priority || 'routine',
    chief_complaint: existingVisit?.chief_complaint || '',
  })

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const applyTemplate = (tpl) => {
    setF({
      purpose_of_visit: tpl.purpose_of_visit,
      priority: tpl.priority,
      chief_complaint: tpl.chief_complaint,
    })
  }

  const submit = (e) => {
    e.preventDefault()
    onEnqueue(f)
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Add patient to queue">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Barangay Health Worker · Queue Intake
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Queue · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          Select a quick-entry template or enter visit details for {patient.patient_id}.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="rounded-full border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100"
            >
              {tpl.label}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Purpose of Visit</label>
              <input
                type="text"
                className="input"
                value={f.purpose_of_visit}
                onChange={set('purpose_of_visit')}
                required
              />
            </div>
            <div>
              <label className="label">Priority</label>
              <select className="input" value={f.priority} onChange={set('priority')}>
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label className="label">Chief Complaint</label>
            <textarea
              rows={2}
              className="input"
              placeholder="Symptoms or reason for visit..."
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
            {existingVisit ? 'Update queue' : 'Add to queue'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function RecordVitalsModal({ patient, visit, onClose, onSave }) {
  const existingVitals = visit?.vitals_json || {}
  const [f, setF] = useState({
    bp: existingVitals.bp || '',
    temp: existingVitals.temp || '',
    pulse: existingVitals.pulse || '',
    weight: existingVitals.weight || '',
    chief_complaint: visit?.chief_complaint || '',
    purpose_of_visit: visit?.purpose_of_visit || 'General consultation',
    markDone: false,
  })

  const set = (k) => (e) =>
    setF((prev) => ({
      ...prev,
      [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    }))

  const submit = (e) => {
    e.preventDefault()
    onSave(
      {
        bp: f.bp,
        temp: f.temp,
        pulse: f.pulse,
        weight: f.weight,
        chief_complaint: f.chief_complaint,
        purpose_of_visit: f.purpose_of_visit,
      },
      f.markDone,
    )
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Record patient vitals">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-600">
          Nurse · Triage &amp; Vitals
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Vitals · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">{patient.patient_id}</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Blood Pressure (BP)</label>
            <input type="text" className="input" placeholder="e.g., 130/85" value={f.bp} onChange={set('bp')} />
          </div>
          <div>
            <label className="label">Temperature (°C)</label>
            <input type="text" className="input" placeholder="e.g., 36.7" value={f.temp} onChange={set('temp')} />
          </div>
          <div>
            <label className="label">Pulse Rate (bpm)</label>
            <input type="text" className="input" placeholder="e.g., 80" value={f.pulse} onChange={set('pulse')} />
          </div>
          <div>
            <label className="label">Weight (kg)</label>
            <input type="text" className="input" placeholder="e.g., 59" value={f.weight} onChange={set('weight')} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Chief Complaint</label>
            <input
              type="text"
              className="input"
              placeholder="Patient complaint..."
              value={f.chief_complaint}
              onChange={set('chief_complaint')}
            />
          </div>
          <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input type="checkbox" checked={f.markDone} onChange={set('markDone')} />
            Mark triage/queue step complete
          </label>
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

function DiagnosisModal({ patient, visit, onClose, onSave }) {
  const [f, setF] = useState({
    chief_complaint: visit?.chief_complaint || '',
    diagnosis: visit?.diagnosis || '',
    clinical_notes: visit?.clinical_notes || '',
    prescription_notes: visit?.prescription_notes || '',
    purpose_of_visit: visit?.purpose_of_visit || 'Clinical Diagnosis',
  })

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const submit = (e) => {
    e.preventDefault()
    if (!f.diagnosis.trim()) return
    onSave(f)
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Record clinical diagnosis">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-600">
          Doctor · Clinical Consultation
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Diagnosis · {patient.first_name} {patient.last_name}
        </h2>
        <p className="text-sm text-slate-500">
          {patient.patient_id} · Visit date {fmtDate(visit?.visit_date || todayISO())}
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label className="label">Diagnosis *</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., Acute Upper Respiratory Tract Infection"
              value={f.diagnosis}
              onChange={set('diagnosis')}
              required
            />
          </div>

          <div>
            <label className="label">Clinical Notes</label>
            <textarea
              rows={2}
              className="input"
              placeholder="Physical exam findings, assessment..."
              value={f.clinical_notes}
              onChange={set('clinical_notes')}
            />
          </div>

          <div>
            <label className="label">Prescription Notes</label>
            <textarea
              rows={2}
              className="input"
              placeholder="Recommended medications, dosage, and follow-up instructions..."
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
```[cite: 5, 6]
