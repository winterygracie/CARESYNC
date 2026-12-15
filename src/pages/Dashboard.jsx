import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  CloudOff,
  Package,
  Pill,
  RefreshCw,
  Stethoscope,
  Users,
} from 'lucide-react'
import {
  fmtDate,
  isBhw,
  isController,
  isDoctor,
  isExpired,
  isNurse,
  todayISO,
  useWorkspace,
} from '../lib/workspace.jsx'

const calcAge = (dob) => {
  if (!dob) return null
  const age = Math.floor((Date.now() - new Date(dob).getTime()) / 3.15576e10)
  return Number.isFinite(age) && age >= 0 ? age : null
}

export default function Dashboard() {
  const {
    user,
    patients,
    visits,
    batches,
    dispensing,
    supplies,
    isOnline,
    syncing,
    pendingCount,
    lastSync,
    runSync,
  } = useWorkspace()

  const [range, setRange] = useState('all') // 'today' | '30d' | 'all'
  const today = todayISO()

  const filteredVisits = useMemo(() => {
    if (range === 'all') return visits
    if (range === 'today') return visits.filter((v) => v.visit_date === today)
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
    return visits.filter((v) => (v.visit_date || '') >= cutoff)
  }, [visits, range, today])

  // 1. Queue & Visit Throughput Analytics
  const queueStats = useMemo(() => {
    const waiting = visits.filter((v) => v.queue_status === 'waiting')
    const doneToday = visits.filter((v) => v.queue_status !== 'waiting' && v.visit_date === today)
    const urgentCount = waiting.filter((v) => v.priority === 'urgent' || v.priority === 'priority').length
    return {
      waitingCount: waiting.length,
      doneTodayCount: doneToday.length,
      urgentCount,
      waitingList: waiting.slice(0, 5),
    }
  }, [visits, today])

  // 2. Patient Demographics & Returning Ratio
  const demoStats = useMemo(() => {
    let pediatric = 0
    let adult = 0
    let senior = 0
    let returning = 0

    for (const p of patients) {
      const age = calcAge(p.dob)
      if (age != null) {
        if (age < 18) pediatric += 1
        else if (age < 60) adult += 1
        else senior += 1
      }
      const pVisits = visits.filter((v) => v.patient_id === p.patient_id).length
      if (p.patient_type === 'returning' || pVisits >= 1) returning += 1
    }

    const total = Math.max(patients.length, 1)
    return {
      pediatric,
      adult,
      senior,
      returning,
      firstTime: Math.max(0, patients.length - returning),
      pediatricPct: Math.round((pediatric / total) * 100),
      adultPct: Math.round((adult / total) * 100),
      seniorPct: Math.round((senior / total) * 100),
    }
  }, [patients, visits])

  // 3. Service / Visit Purpose Breakdown
  const purposeBreakdown = useMemo(() => {
    const counts = new Map()
    for (const v of filteredVisits) {
      const key = (v.purpose_of_visit || 'General consultation').trim()
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    const list = [...counts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
    const max = Math.max(...list.map((i) => i.count), 1)
    return list.map((item) => ({ ...item, pct: Math.round((item.count / max) * 100) }))
  }, [filteredVisits])

  // 4. Top Dispensed Medicines & Inventory Health
  const inventoryAnalytics = useMemo(() => {
    const dispMap = new Map()
    for (const d of dispensing) {
      const s = supplies.find((item) => item.supply_id === d.supply_id)
      const label = s?.item_name || d.supply_id || 'Unknown item'
      dispMap.set(label, (dispMap.get(label) || 0) + Number(d.quantity_dispensed || 0))
    }
    const topMeds = [...dispMap.entries()]
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)
    const maxDisp = Math.max(...topMeds.map((m) => m.qty), 1)

    const in60Days = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
    const expiringSoon = batches
      .filter((b) => b.quantity_on_hand > 0 && !isExpired(b, today) && b.expiration_date <= in60Days)
      .sort((a, b) => a.expiration_date.localeCompare(b.expiration_date))

    const lowStock = supplies.filter((s) => {
      const onHand = batches
        .filter((b) => b.supply_id === s.supply_id && !isExpired(b, today))
        .reduce((sum, b) => sum + Number(b.quantity_on_hand || 0), 0)
      return onHand <= Number(s.reorder_level ?? 10)
    })

    return {
      topMeds: topMeds.map((m) => ({ ...m, pct: Math.round((m.qty / maxDisp) * 100) })),
      expiringSoon,
      lowStock,
      totalUnits: batches
        .filter((b) => !isExpired(b, today))
        .reduce((sum, b) => sum + Number(b.quantity_on_hand || 0), 0),
    }
  }, [dispensing, supplies, batches, today])

  const roleGreeting = isDoctor(user)
    ? 'Clinical Consultation & Dispensing Overview'
    : isNurse(user)
      ? 'Triage Queue & Vitals Monitoring Overview'
      : isBhw(user)
        ? 'Barangay Intake, Census & Outreach Analytics'
        : isController(user)
          ? 'Device Sync & Data Integrity Overview'
          : 'Health Center Operations & Analytics'

  return (
    <div className="rise space-y-6">
      {/* Header + Timeframe Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="tracked text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
            Ampayon Super Health Center · Live Analytics
          </p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-indigo-deep">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-slate-500">{roleGreeting}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold shadow-xs">
            {[
              { id: 'today', label: 'Today' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'all', label: 'All Records' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRange(tab.id)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  range === tab.id ? 'bg-indigo-deep text-white' : 'text-slate-500 hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => runSync?.('manual')}
              disabled={!isOnline || syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : `Sync ${pendingCount} pending`}
            </button>
          )}
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Registered Patients
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold text-indigo-deep">{patients.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            <b className="text-indigo-700">{demoStats.returning}</b> returning ·{' '}
            <b className="text-slate-700">{demoStats.firstTime}</b> first-time
          </p>
        </div>

        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Active Triage Queue
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold text-indigo-deep">{queueStats.waitingCount}</p>
          <p className="mt-1 text-xs text-slate-500">
            <b className="text-amber-700">{queueStats.urgentCount}</b> priority/urgent ·{' '}
            <b className="text-emerald-700">{queueStats.doneTodayCount}</b> done today
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Usable Medicine Stock
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
              <Pill className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold text-indigo-deep">
            {inventoryAnalytics.totalUnits.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            <b className="text-rose-600">{inventoryAnalytics.lowStock.length}</b> low stock ·{' '}
            <b className="text-amber-700">{inventoryAnalytics.expiringSoon.length}</b> expiring soon
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Offline Sync Queue
            </span>
            <span
              className={`grid h-9 w-9 place-items-center rounded-xl ${
                pendingCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {pendingCount > 0 ? <CloudOff className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold text-indigo-deep">{pendingCount}</p>
          <p className="mt-1 text-xs text-slate-500">
            {isOnline ? 'Online' : 'Offline'} · Last sync{' '}
            {lastSync ? new Date(lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'now'}
          </p>
        </div>
      </div>

      {/* Middle Analytics Grid: Service Utilization + Age Cohort Breakdown */}
      <div className="grid gap-6 lg:grid-cols-[1.3fr_0.9fr]">
        {/* Visit Purpose / Service Utilization Chart */}
        <section className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-indigo-deep">
                <BarChart3 className="h-5 w-5 text-indigo-600" />
                Consultations by Service / Purpose
              </h2>
              <p className="text-xs text-slate-500">
                Breakdown of {filteredVisits.length} clinical encounter(s) in selected period
              </p>
            </div>
            <Link
              to="/patients"
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
            >
              Open Directory <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {purposeBreakdown.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
              No visits recorded for this timeframe yet.
            </p>
          ) : (
            <div className="mt-5 space-y-3.5">
              {purposeBreakdown.map((item) => (
                <div key={item.label}>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">{item.label}</span>
                    <span className="text-indigo-deep">{item.count} visit(s)</span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-500 transition-all"
                      style={{ width: `${Math.max(item.pct, 8)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Patient Age Group & Cohort Analytics */}
        <section className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-indigo-deep">
            <Activity className="h-5 w-5 text-indigo-600" />
            Barangay Age Cohorts
          </h2>
          <p className="text-xs text-slate-500">
            Population distribution for immunization &amp; chronic care planning
          </p>

          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-sky-100 bg-sky-50/50 p-3.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-sky-900">Pediatric (&lt;18 yrs)</span>
                <span className="text-sky-700">
                  {demoStats.pediatric} ({demoStats.pediatricPct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-sky-500"
                  style={{ width: `${demoStats.pediatricPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-indigo-900">Adult (18–59 yrs)</span>
                <span className="text-indigo-700">
                  {demoStats.adult} ({demoStats.adultPct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-indigo-600"
                  style={{ width: `${demoStats.adultPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-amber-900">Senior Citizens (60+ yrs)</span>
                <span className="text-amber-800">
                  {demoStats.senior} ({demoStats.seniorPct}%)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-amber-500"
                  style={{ width: `${demoStats.seniorPct}%` }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Grid: Top Dispensed Medicines + FEFO Stock Watchlist */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-indigo-deep">
                <Stethoscope className="h-5 w-5 text-emerald-600" />
                Top Dispensed Medicines
              </h2>
              <p className="text-xs text-slate-500">Most utilized pharmacy items across patient visits</p>
            </div>
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline"
            >
              Inventory <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {inventoryAnalytics.topMeds.length === 0 ? (
            <p className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
              No dispensing transactions recorded yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {inventoryAnalytics.topMeds.map((med) => (
                <div key={med.name}>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">{med.name}</span>
                    <span className="text-emerald-700">{med.qty} dispensed</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.max(med.pct, 8)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-indigo-deep">
                <Package className="h-5 w-5 text-amber-600" />
                FEFO &amp; Reorder Watchlist
              </h2>
              <p className="text-xs text-slate-500">
                Batches expiring within 60 days or items at/below reorder threshold
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {inventoryAnalytics.lowStock.slice(0, 3).map((s) => (
              <div
                key={s.supply_id}
                className="flex items-center justify-between rounded-xl border border-rose-100 bg-rose-50/60 px-3.5 py-2.5 text-xs"
              >
                <span className="flex items-center gap-2 font-bold text-rose-900">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  {s.item_name}
                </span>
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-700">
                  Low stock
                </span>
              </div>
            ))}

            {inventoryAnalytics.expiringSoon.slice(0, 3).map((b) => {
              const s = supplies.find((item) => item.supply_id === b.supply_id)
              return (
                <div
                  key={b.batch_id}
                  className="flex items-center justify-between rounded-xl border border-amber-100 bg-amber-50/60 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold text-amber-900">
                    {s?.item_name || b.supply_id} · Batch {b.batch_number}
                  </span>
                  <span className="font-semibold text-amber-800">
                    Exp {fmtDate(b.expiration_date)} ({b.quantity_on_hand} left)
                  </span>
                </div>
              )
            })}

            {inventoryAnalytics.lowStock.length === 0 &&
              inventoryAnalytics.expiringSoon.length === 0 && (
                <p className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 p-5 text-center text-xs font-semibold text-emerald-800">
                  All medicine batches are well-stocked and within safe expiration dates.
                </p>
              )}
          </div>
        </section>
      </div>
    </div>
  )
}
