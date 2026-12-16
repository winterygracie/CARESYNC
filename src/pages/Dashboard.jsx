import { useMemo } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Flame,
  ListChecks,
  Pill,
  Stethoscope,
  Users,
} from 'lucide-react'
import {
  fmtDate,
  initials,
  isBhw,
  isDoctor,
  isExpired,
  isNurse,
  todayISO,
  userName,
  useWorkspace,
} from '../lib/workspace.jsx'

const PRIORITY_WEIGHT = {
  urgent: 0,
  priority: 1,
  routine: 2,
}

export default function Dashboard({ onNavigate }) {
  const {
    user,
    patients,
    visits,
    supplies,
    batches,
    canAccessPatients,
    canAccessInventory,
    markVisitDone,
  } = useWorkspace()

  const today = todayISO()
  const bhwRole = isBhw(user)
  const nurseRole = isNurse(user)
  const doctorRole = isDoctor(user)

  const patientById = useMemo(() => {
    const map = new Map()
    for (const p of patients) {
      map.set(p.patient_id, p)
    }
    return map
  }, [patients])

  // Waiting queue sorted by Priority first (Urgent -> Priority -> Routine), then earliest queued_at
  const prioritizedQueue = useMemo(() => {
    return visits
      .filter((v) => v.queue_status === 'waiting')
      .slice()
      .sort((a, b) => {
        const pa = PRIORITY_WEIGHT[(a.priority || 'routine').toLowerCase()] ?? 2
        const pb = PRIORITY_WEIGHT[(b.priority || 'routine').toLowerCase()] ?? 2
        if (pa !== pb) return pa - pb
        return (a.queued_at || a.visit_date || '').localeCompare(b.queued_at || b.visit_date || '')
      })
      .map((v) => ({
        visit: v,
        patient: patientById.get(v.patient_id) || null,
      }))
  }, [visits, patientById])

  const urgentCount = useMemo(
    () =>
      prioritizedQueue.filter(
        ({ visit }) => (visit.priority || '').toLowerCase() === 'urgent',
      ).length,
    [prioritizedQueue],
  )

  const stockAlerts = useMemo(() => {
    const soonDate = new Date(${today}T00:00:00)
    soonDate.setDate(soonDate.getDate() + 60)
    const soonCutoff = soonDate.toISOString().slice(0, 10)

    let lowCount = 0
    let expiringCount = 0

    for (const s of supplies) {
      const sBatches = batches.filter(
        (b) => b.supply_id === s.supply_id && b.quantity_on_hand > 0 && !isExpired(b, today),
      )
      const usableQty = sBatches.reduce((sum, b) => sum + Number(b.quantity_on_hand || 0), 0)
      if (usableQty <= Number(s.reorder_level ?? 10)) lowCount += 1
      if (sBatches.some((b) => b.expiration_date <= soonCutoff)) expiringCount += 1
    }

    return { lowCount, expiringCount }
  }, [supplies, batches, today])

  const completedTodayCount = useMemo(
    () => visits.filter((v) => v.queue_status === 'done' && v.visit_date === today).length,
    [visits, today],
  )

  const goToPatients = () => {
    if (typeof onNavigate === 'function') onNavigate('patients')
  }

  return (
    <div className="rise space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="tracked text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
            Ampayon Super Health Center · Operations Overview
          </p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-indigo-deep">
            Dashboard
          </h1>
          <p className="mt-1 text-slate-500">
            Welcome back, <span className="font-bold text-indigo-deep">{user?.full_name || 'Staff'}</span>. Monitor priority queue patients and clinic activity.
          </p>
        </div>

        {canAccessPatients && (
          <button
            type="button"
            onClick={goToPatients}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
          >
            Open Patients &amp; Queue <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Urgent / Priority Queue
          </p>
          <p className="mt-2 text-3xl font-extrabold text-rose-600">{urgentCount}</p>
          <p className="mt-1 text-xs text-slate-500">
            Out of {prioritizedQueue.length} waiting in queue
          </p>
        </div>

        <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Total Waiting in Queue
          </p>
          <p className="mt-2 text-3xl font-extrabold text-amber-700">{prioritizedQueue.length}</p>
          <p className="mt-1 text-xs text-slate-500">Sorted by priority &amp; arrival time</p>
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Registered Patients
          </p>
          <p className="mt-2 text-3xl font-extrabold text-indigo-deep">{patients.length}</p>
          <p className="mt-1 text-xs text-slate-500">{completedTodayCount} consultation(s) done today</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Inventory Alerts
          </p>
          <p className="mt-2 text-3xl font-extrabold text-indigo-deep">
            {stockAlerts.lowCount + stockAlerts.expiringCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stockAlerts.lowCount} low stock · {stockAlerts.expiringCount} expiring soon
          </p>
        </div>
      </div>

      {/* Priority in Queue Section */}
      <section className="overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-indigo-deep">Priority in Queue</h2>
              <p className="text-xs text-slate-500">
                Urgent cases appear first so triage, nurse vitals, and doctor consultations attend to them immediately.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-extrabold text-rose-700">
              {urgentCount} Urgent
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              {prioritizedQueue.length - urgentCount} Routine
            </span>
          </div>
        </div>

        {prioritizedQueue.length === 0 ? (
          <div className="p-10 text-center">
            <ListChecks className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-700">No patients waiting in queue</p>
            <p className="mt-1 text-xs text-slate-400">
              Patients queued by the Barangay Health Worker will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {prioritizedQueue.map(({ visit: v, patient: p }, index) => {
              const fullName = p ? ${p.first_name} ${p.last_name}.trim() : v.patient_id
              const isUrgent = (v.priority || '').toLowerCase() === 'urgent'
              const vit = v.vitals_json || {}
              const hasVitals = Boolean(vit.bp || vit.temp || vit.pulse || vit.weight)

              return (
                <div
                  key={v.visit_id}
                  className={`flex flex-wrap items-center justify-between gap-4 px-6 py-4 transition hover:bg-indigo-50/40 ${
                    isUrgent ? 'bg-rose-50/35' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xs font-extrabold ${
                        isUrgent
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'bg-indigo-100 text-indigo-deep'
                      }`}
                    >
                      #{index + 1}
                    </div>

                    <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-deep text-xs font-extrabold text-white sm:flex">
                      {initials(fullName) || 'PT'}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-extrabold text-indigo-deep">{fullName}</p>
                        <span className="font-mono text-[11px] text-slate-400">{v.patient_id}</span>

                        {isUrgent ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-rose-700">
                            <AlertTriangle className="h-3 w-3" /> Urgent Priority
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-600">
                            <Clock className="h-3 w-3" /> Routine
                          </span>
                        )}

                        {hasVitals ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            Vitals recorded
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                            Needs vitals
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-slate-600">
                        <span className="font-bold text-slate-700">{v.purpose_of_visit}</span>
                        {v.chief_complaint ?  — ${v.chief_complaint} : ''}
                      </p>

                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Visit {v.visit_id} · {fmtDate(v.visit_date)}
                        {v.attending_staff_id ?  · Queued by ${userName(v.attending_staff_id)} : ''}
                      </p>
                    </div>
                  </div>

                  {/* Quick Role Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {canAccessPatients && (
                      <button
                        type="button"
                        onClick={goToPatients}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                      >
                        {nurseRole ? (
                          <>
                            <Activity className="h-3.5 w-3.5 text-indigo-600" /> Record vitals
                          </>
                        ) : doctorRole ? (
                          <>
                            <Stethoscope className="h-3.5 w-3.5 text-indigo-600" /> Consult
                          </>
                        ) : bhwRole ? (
                          <>
                            <Users className="h-3.5 w-3.5 text-indigo-600" /> Manage queue
                          </>
                        ) : (
                          'Open record'
                        )}
                      </button>
                    )}

                    {(doctorRole || nurseRole) && (
                      <button
                        type="button"
                        onClick={() => markVisitDone(v.visit_id)}
                        className="rounded-xl bg-indigo-deep px-3 py-1.5 text-xs font-bold text-white transition hover:brightness-110"
                      >
                        Mark done
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Quick Navigation Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {canAccessPatients && (
          <div className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-deep">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-indigo-deep">Patients &amp; Records</h3>
                <p className="text-xs text-slate-500">
                  Register first-time patients, queue visits, record vitals, and add diagnoses.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={goToPatients}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-indigo-deep hover:bg-slate-50"
            >
              Go
            </button>
          </div>
        )}

        {canAccessInventory && (
          <div className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-deep">
                <Pill className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-indigo-deep">Inventory &amp; FEFO Batches</h3>
                <p className="text-xs text-slate-500">
                  {stockAlerts.lowCount} low stock item(s) · {stockAlerts.expiringCount} expiring soon
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => typeof onNavigate === 'function' && onNavigate('inventory')}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-indigo-deep hover:bg-slate-50"
            >
              Go
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
