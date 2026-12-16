import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Layers,
  PackagePlus,
  Pencil,
  Pill,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react'
import Modal from '../components/Modal.jsx'
import {
  fmtDate,
  isClerk,
  isExpired,
  planFefo,
  todayISO,
  userName,
  useWorkspace,
} from '../lib/workspace.jsx'

const EXPIRY_SOON_DAYS = 60
const CATEGORY_OPTIONS = ['Medicine', 'Vaccine', 'Consumable', 'Medical Supply']

const addDaysISO = (baseISO, days) => {
  const dt = new Date(`${baseISO}T00:00:00`)
  dt.setDate(dt.getDate() + days)
  return dt.toISOString().slice(0, 10)
}

export default function Inventory() {
  const {
    user,
    supplies,
    batches,
    dispensing,
    adjustments,
    patients,
    receiveBatch,
    dispense,
    adjustStock,
    updateSupply,
    updateBatch,
  } = useWorkspace()

  const today = todayISO()
  const soonCutoff = addDaysISO(today, EXPIRY_SOON_DAYS)

  const [tab, setTab] = useState('stock') // 'stock' | 'batches' | 'dispensing' | 'adjustments'
  const [q, setQ] = useState('')
  const [stockFilter, setStockFilter] = useState('all') // 'all' | 'low' | 'expiring' | 'pending'
  const [sortBy, setSortBy] = useState('name') // 'name' | 'stock_asc' | 'stock_desc' | 'expiry'

  const [receiveOpen, setReceiveOpen] = useState(false)
  const [dispenseForSupply, setDispenseForSupply] = useState(null)
  const [editSupplyItem, setEditSupplyItem] = useState(null)
  const [editBatchItem, setEditBatchItem] = useState(null)
  const [adjustForBatch, setAdjustForBatch] = useState(null)

  const clerkRole = isClerk(user)
  const canReceive = clerkRole
  const canAdjust = clerkRole
  const canDispense = clerkRole

  const supplySummaries = useMemo(() => {
    return supplies.map((s) => {
      const sBatches = batches.filter((b) => b.supply_id === s.supply_id)
      const usableBatches = sBatches.filter((b) => b.quantity_on_hand > 0 && !isExpired(b, today))
      const expiredBatches = sBatches.filter((b) => b.quantity_on_hand > 0 && isExpired(b, today))
      const expiringSoonBatches = usableBatches.filter((b) => b.expiration_date <= soonCutoff)

      const usableQty = usableBatches.reduce((sum, b) => sum + Number(b.quantity_on_hand || 0), 0)
      const expiredQty = expiredBatches.reduce((sum, b) => sum + Number(b.quantity_on_hand || 0), 0)
      const nextExpiry =
        usableBatches
          .slice()
          .sort((a, b) => a.expiration_date.localeCompare(b.expiration_date))[0]?.expiration_date || ''

      const reorderLevel = Number(s.reorder_level ?? 10)
      const isLowStock = usableQty <= reorderLevel
      const hasPending =
        sBatches.some((b) => b.sync_status === 'pending') ||
        dispensing.some((d) => d.supply_id === s.supply_id && d.sync_status === 'pending')

      return {
        supply: s,
        sBatches,
        usableQty,
        expiredQty,
        nextExpiry,
        reorderLevel,
        isLowStock,
        expiringSoonCount: expiringSoonBatches.length,
        hasPending,
      }
    })
  }, [supplies, batches, dispensing, today, soonCutoff])

  const filteredSupplies = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = supplySummaries.filter((row) => {
      if (stockFilter === 'low' && !row.isLowStock) return false
      if (stockFilter === 'expiring' && row.expiringSoonCount === 0) return false
      if (stockFilter === 'pending' && !row.hasPending) return false

      if (!term) return true
      return (
        (row.supply.item_name || '').toLowerCase().includes(term) ||
        (row.supply.category || '').toLowerCase().includes(term) ||
        (row.supply.dosage_form || '').toLowerCase().includes(term) ||
        (row.supply.supply_id || '').toLowerCase().includes(term)
      )
    })

    return list.sort((a, b) => {
      if (sortBy === 'stock_asc') return a.usableQty - b.usableQty
      if (sortBy === 'stock_desc') return b.usableQty - a.usableQty
      if (sortBy === 'expiry') {
        if (!a.nextExpiry && !b.nextExpiry) return 0
        if (!a.nextExpiry) return 1
        if (!b.nextExpiry) return -1
        return a.nextExpiry.localeCompare(b.nextExpiry)
      }
      return (a.supply.item_name || '').localeCompare(b.supply.item_name || '')
    })
  }, [supplySummaries, q, stockFilter, sortBy])

  const kpis = useMemo(() => {
    const lowStockCount = supplySummaries.filter((r) => r.isLowStock).length
    const expiringCount = supplySummaries.filter((r) => r.expiringSoonCount > 0).length
    const totalUsableUnits = supplySummaries.reduce((sum, r) => sum + r.usableQty, 0)
    const pendingItems = supplySummaries.filter((r) => r.hasPending).length
    return { lowStockCount, expiringCount, totalUsableUnits, pendingItems }
  }, [supplySummaries])

  const patientNameById = useMemo(() => {
    const map = new Map()
    for (const p of patients) {
      map.set(p.patient_id, `${p.first_name} ${p.last_name}`.trim())
    }
    return map
  }, [patients])

  return (
    <div className="rise space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="tracked text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
            FEFO Batch Control · Pharmacy &amp; Supplies
          </p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-indigo-deep">
            Inventory &amp; Dispensing
          </h1>
          <p className="mt-1 text-slate-500">
            Track First-Expired, First-Out (FEFO) medicine batches, receive stock, edit medicines/batches, and dispense medicines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReceive && (
            <button
              type="button"
              onClick={() => setReceiveOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-deep px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-indigo-900/20 transition hover:brightness-110"
            >
              <PackagePlus className="h-4 w-4" /> Receive batch
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Usable Stock Units</p>
          <p className="mt-2 text-3xl font-extrabold text-indigo-deep">
            {kpis.totalUsableUnits.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">Across {supplies.length} tracked supply items</p>
        </div>

        <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Low / Reorder Stock</p>
          <p className="mt-2 text-3xl font-extrabold text-rose-600">{kpis.lowStockCount}</p>
          <p className="mt-1 text-xs text-slate-500">At or below reorder threshold</p>
        </div>

        <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Expiring Within {EXPIRY_SOON_DAYS}d
          </p>
          <p className="mt-2 text-3xl font-extrabold text-amber-700">{kpis.expiringCount}</p>
          <p className="mt-1 text-xs text-slate-500">Prioritize in FEFO allocation</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Dispensing Logs</p>
          <p className="mt-2 text-3xl font-extrabold text-indigo-deep">{dispensing.length}</p>
          <p className="mt-1 text-xs text-slate-500">{kpis.pendingItems} item(s) with pending sync</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 text-xs font-bold">
          {[
            { id: 'stock', label: 'Stock Summary', icon: Pill },
            { id: 'batches', label: `FEFO Batches (${batches.length})`, icon: Layers },
            { id: 'dispensing', label: `Dispensing Log (${dispensing.length})`, icon: ClipboardCheck },
            { id: 'adjustments', label: `Stock Adjustments (${adjustments.length})`, icon: SlidersHorizontal },
          ].map((t) => {
            const Icon = t.icon
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  tab === t.id ? 'bg-indigo-deep text-white shadow-xs' : 'text-slate-600 hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            )
          })}
        </div>

        {tab === 'stock' && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search medicine or form..."
                className="rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs font-medium text-ink outline-none focus:border-indigo-400"
              />
            </label>

            <select
              aria-label="Filter stock status"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
            >
              <option value="all">All items</option>
              <option value="low">Low stock only</option>
              <option value="expiring">Expiring soon</option>
              <option value="pending">Pending sync</option>
            </select>

            <label className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
              <ArrowDownUp className="h-3.5 w-3.5 text-slate-400" />
              <select
                aria-label="Sort stock"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent outline-none"
              >
                <option value="name">Name (A–Z)</option>
                <option value="stock_asc">Usable stock (low → high)</option>
                <option value="stock_desc">Usable stock (high → low)</option>
                <option value="expiry">Nearest expiry (FEFO)</option>
              </select>
            </label>
          </div>
        )}
      </div>

      {/* TAB 1: STOCK SUMMARY */}
      {tab === 'stock' && (
        <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Medicine / Supply</th>
                  <th className="px-4 py-3.5">Form / Category</th>
                  <th className="px-4 py-3.5">Usable Stock</th>
                  <th className="px-4 py-3.5">Nearest Expiry</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSupplies.map(
                  ({
                    supply: s,
                    usableQty,
                    expiredQty,
                    nextExpiry,
                    reorderLevel,
                    isLowStock,
                    expiringSoonCount,
                    hasPending,
                  }) => (
                    <tr key={s.supply_id} className="transition hover:bg-indigo-50/40">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-indigo-deep">{s.item_name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{s.supply_id}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <p className="font-semibold text-slate-700">{s.dosage_form || '—'}</p>
                        <p className="text-slate-400">{s.category || 'General'}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-base font-extrabold text-ink">
                          {usableQty}{' '}
                          <span className="text-xs font-semibold text-slate-500">
                            {s.unit || 'units'}
                          </span>
                        </span>
                        <p className="text-[11px] text-slate-400">
                          Reorder ≤ {reorderLevel}
                          {expiredQty > 0 ? ` · ${expiredQty} expired` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-slate-700">
                        {nextExpiry ? fmtDate(nextExpiry) : 'No active batch'}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {isLowStock && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                              <AlertTriangle className="h-3 w-3" /> Low stock
                            </span>
                          )}
                          {expiringSoonCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              <Clock className="h-3 w-3" /> Expiring soon
                            </span>
                          )}
                          {!isLowStock && expiringSoonCount === 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> Healthy
                            </span>
                          )}
                          {hasPending && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 ring-1 ring-amber-200">
                              Pending sync
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {clerkRole ? (
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditSupplyItem(s)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit medicine
                            </button>

                            {canDispense && (
                              <button
                                type="button"
                                disabled={usableQty <= 0}
                                onClick={() => setDispenseForSupply(s)}
                                className="inline-flex items-center gap-1 rounded-xl bg-indigo-deep px-3 py-1.5 text-xs font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Plus className="h-3.5 w-3.5" /> Dispense (FEFO)
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">View only</span>
                        )}
                      </td>
                    </tr>
                  ),
                )}

                {filteredSupplies.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-sm text-slate-500">
                      No supply items match your current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: FEFO BATCHES */}
      {tab === 'batches' && (
        <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Batch #</th>
                  <th className="px-4 py-3.5">Medicine</th>
                  <th className="px-4 py-3.5">Expiration</th>
                  <th className="px-4 py-3.5">On Hand</th>
                  <th className="px-4 py-3.5">Batch Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches
                  .slice()
                  .sort((a, b) => a.expiration_date.localeCompare(b.expiration_date))
                  .map((b) => {
                    const s = supplies.find((x) => x.supply_id === b.supply_id)
                    const expired = isExpired(b, today)
                    const soon = !expired && b.quantity_on_hand > 0 && b.expiration_date <= soonCutoff

                    return (
                      <tr key={b.batch_id} className="transition hover:bg-indigo-50/40">
                        <td className="px-5 py-3.5 font-mono text-xs font-bold text-indigo-deep">
                          {b.batch_number}
                          <span className="block text-[10px] font-normal text-slate-400">{b.batch_id}</span>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-slate-800">
                          {s?.item_name || b.supply_id}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-slate-700">
                          {fmtDate(b.expiration_date)}
                        </td>
                        <td className="px-4 py-3.5 font-extrabold text-ink">{b.quantity_on_hand}</td>
                        <td className="px-4 py-3.5">
                          {expired ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                              <ShieldAlert className="h-3 w-3" /> Expired
                            </span>
                          ) : soon ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              <Clock className="h-3 w-3" /> Expiring soon
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {canAdjust ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditBatchItem(b)}
                                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit batch
                              </button>
                              <button
                                type="button"
                                onClick={() => setAdjustForBatch(b)}
                                className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-bold text-indigo-deep transition hover:bg-indigo-100"
                              >
                                Adjust stock
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: DISPENSING LOG */}
      {tab === 'dispensing' && (
        <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Transaction</th>
                  <th className="px-4 py-3.5">Medicine &amp; Batch</th>
                  <th className="px-4 py-3.5">Qty</th>
                  <th className="px-4 py-3.5">Patient / Instructions</th>
                  <th className="px-5 py-3.5">Dispensed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dispensing.map((d) => {
                  const s = supplies.find((x) => x.supply_id === d.supply_id)
                  const b = batches.find((x) => x.batch_id === d.batch_id)
                  return (
                    <tr key={d.transaction_id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 font-mono text-xs font-bold text-indigo-deep">
                        {d.transaction_id}
                        <span className="block text-[10px] font-normal text-slate-400">
                          {fmtDate(d.dispensed_at)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-bold text-slate-800">{s?.item_name || d.supply_id}</p>
                        <p className="text-slate-500">Batch {b?.batch_number || d.batch_id}</p>
                      </td>
                      <td className="px-4 py-3.5 font-extrabold text-emerald-700">
                        -{d.quantity_dispensed}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <p className="font-semibold text-slate-700">
                          {d.patient_id ? patientNameById.get(d.patient_id) || d.patient_id : 'Walk-in / General'}
                        </p>
                        {d.dosage_instructions && (
                          <p className="text-slate-500">{d.dosage_instructions}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-slate-600">
                        {userName(d.dispensed_by)}
                      </td>
                    </tr>
                  )
                })}
                {dispensing.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-sm text-slate-500">
                      No dispensing records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: STOCK ADJUSTMENTS */}
      {tab === 'adjustments' && (
        <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Adjustment ID</th>
                  <th className="px-4 py-3.5">Batch</th>
                  <th className="px-4 py-3.5">Prev → New</th>
                  <th className="px-4 py-3.5">Reason &amp; Note</th>
                  <th className="px-5 py-3.5">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adjustments.map((a) => (
                  <tr key={a.adjustment_id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-indigo-deep">
                      {a.adjustment_id}
                      <span className="block text-[10px] font-normal text-slate-400">
                        {fmtDate(a.adjusted_at)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-700">{a.batch_id}</td>
                    <td className="px-4 py-3.5 text-xs font-bold text-ink">
                      {a.previous_qty} → {a.adjusted_qty}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      <p className="font-bold text-slate-700">{a.reason}</p>
                      {a.note && <p className="text-slate-500">{a.note}</p>}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-medium text-slate-600">
                      {userName(a.adjusted_by)}
                    </td>
                  </tr>
                ))}
                {adjustments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-sm text-slate-500">
                      No stock adjustments recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {canReceive && (
        <ReceiveBatchModal
          open={receiveOpen}
          onClose={() => setReceiveOpen(false)}
          supplies={supplies}
          onSubmit={(payload) => {
            receiveBatch(payload)
            setReceiveOpen(false)
          }}
        />
      )}

      {canAdjust && editSupplyItem && (
        <EditMedicineModal
          supply={editSupplyItem}
          onClose={() => setEditSupplyItem(null)}
          onConfirm={(payload) => {
            updateSupply(editSupplyItem.supply_id, payload)
            setEditSupplyItem(null)
          }}
        />
      )}

      {canAdjust && editBatchItem && (
        <EditBatchModal
          batch={editBatchItem}
          supply={supplies.find((s) => s.supply_id === editBatchItem.supply_id)}
          onClose={() => setEditBatchItem(null)}
          onConfirm={(payload) => {
            updateBatch(editBatchItem.batch_id, payload)
            setEditBatchItem(null)
          }}
        />
      )}

      {canDispense && dispenseForSupply && (
        <DispenseFefoModal
          supply={dispenseForSupply}
          batches={batches}
          patients={patients}
          onClose={() => setDispenseForSupply(null)}
          onConfirm={(payload) => {
            const res = dispense(payload)
            if (res.ok) setDispenseForSupply(null)
            return res
          }}
        />
      )}

      {canAdjust && adjustForBatch && (
        <AdjustStockModal
          batch={adjustForBatch}
          supply={supplies.find((s) => s.supply_id === adjustForBatch.supply_id)}
          onClose={() => setAdjustForBatch(null)}
          onConfirm={(payload) => {
            adjustStock(payload)
            setAdjustForBatch(null)
          }}
        />
      )}
    </div>
  )
}

function EditMedicineModal({ supply, onClose, onConfirm }) {
  const [f, setF] = useState({
    item_name: supply.item_name || '',
    category: supply.category || 'Medicine',
    dosage_form: supply.dosage_form || '',
    unit: supply.unit || 'tablet',
    reorder_level: supply.reorder_level ?? 10,
  })

  useEffect(() => {
    setF({
      item_name: supply.item_name || '',
      category: supply.category || 'Medicine',
      dosage_form: supply.dosage_form || '',
      unit: supply.unit || 'tablet',
      reorder_level: supply.reorder_level ?? 10,
    })
  }, [supply])

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))

  const submit = (e) => {
    e.preventDefault()
    if (!f.item_name.trim()) return
    onConfirm(f)
  }

  return (
    <Modal open onClose={onClose} width="max-w-md" label="Edit medicine details">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Administrative Clerk · Edit Medicine
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Edit medicine · {supply.supply_id}
        </h2>
        <p className="text-sm text-slate-500">
          Update medicine name, category, dosage form, unit, or reorder level.
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label className="label">Medicine / Item Name *</label>
            <input
              type="text"
              className="input"
              value={f.item_name}
              onChange={set('item_name')}
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Category *</label>
              <select className="input" value={f.category} onChange={set('category')} required>
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
                {f.category && !CATEGORY_OPTIONS.includes(f.category) && (
                  <option value={f.category}>{f.category}</option>
                )}
              </select>
            </div>

            <div>
              <label className="label">Dosage Form</label>
              <input
                type="text"
                className="input"
                placeholder="e.g., Tablet, Capsule, Vial"
                value={f.dosage_form}
                onChange={set('dosage_form')}
              />
            </div>

            <div>
              <label className="label">Unit</label>
              <input
                type="text"
                className="input"
                placeholder="e.g., tablet, capsule, vial"
                value={f.unit}
                onChange={set('unit')}
              />
            </div>

            <div>
              <label className="label">Reorder Level</label>
              <input
                type="number"
                min="0"
                className="input"
                value={f.reorder_level}
                onChange={set('reorder_level')}
              />
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save medicine
          </button>
        </div>
      </form>
    </Modal>
  )
}

function EditBatchModal({ batch, supply, onClose, onConfirm }) {
  const [f, setF] = useState({
    batch_number: batch.batch_number || '',
    expiration_date: batch.expiration_date || '',
    dosage_form: batch.dosage_form || '',
    quantity_on_hand: batch.quantity_on_hand ?? 0,
    reason: 'Batch edit reconciliation',
    note: '',
  })

  useEffect(() => {
    setF({
      batch_number: batch.batch_number || '',
      expiration_date: batch.expiration_date || '',
      dosage_form: batch.dosage_form || '',
      quantity_on_hand: batch.quantity_on_hand ?? 0,
      reason: 'Batch edit reconciliation',
      note: '',
    })
  }, [batch])

  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }))
  const qtyChanged = Number(f.quantity_on_hand) !== Number(batch.quantity_on_hand)

  const submit = (e) => {
    e.preventDefault()
    if (!f.batch_number.trim() || !f.expiration_date || Number(f.quantity_on_hand) < 0) return
    onConfirm(f)
  }

  return (
    <Modal open onClose={onClose} width="max-w-md" label="Edit batch details">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Administrative Clerk · Edit Batch
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Edit batch · {batch.batch_number}
        </h2>
        <p className="text-sm text-slate-500">
          {supply?.item_name || batch.supply_id} ({batch.batch_id})
        </p>

        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Batch Number *</label>
              <input
                type="text"
                className="input"
                value={f.batch_number}
                onChange={set('batch_number')}
                required
              />
            </div>

            <div>
              <label className="label">Expiration Date *</label>
              <input
                type="date"
                className="input"
                value={f.expiration_date}
                onChange={set('expiration_date')}
                required
              />
            </div>

            <div>
              <label className="label">Quantity On Hand *</label>
              <input
                type="number"
                min="0"
                className="input"
                value={f.quantity_on_hand}
                onChange={set('quantity_on_hand')}
                required
              />
            </div>

            <div>
              <label className="label">Dosage Form</label>
              <input
                type="text"
                className="input"
                placeholder="e.g., Tablet, Capsule"
                value={f.dosage_form}
                onChange={set('dosage_form')}
              />
            </div>
          </div>

          {qtyChanged && (
            <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-[11px] font-bold text-amber-900">
                Quantity changed ({batch.quantity_on_hand} → {f.quantity_on_hand}) · Will log to Stock Adjustments
              </p>
              <div>
                <label className="label">Adjustment Reason</label>
                <select className="input" value={f.reason} onChange={set('reason')}>
                  <option value="Batch edit reconciliation">Batch edit reconciliation</option>
                  <option value="Physical count reconciliation">Physical count reconciliation</option>
                  <option value="Damaged / spoiled stock">Damaged / spoiled stock</option>
                  <option value="Expired batch removal">Expired batch removal</option>
                  <option value="Data entry correction">Data entry correction</option>
                </select>
              </div>
              <div>
                <label className="label">Audit Note</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Optional remarks..."
                  value={f.note}
                  onChange={set('note')}
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save batch
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ReceiveBatchModal({ open, onClose, supplies, onSubmit }) {
  const [f, setF] = useState({
    supply_id: '',
    item_name: '',
    category: 'Medicine',
    medicine_type: 'Medicine',
    dosage_form: '',
    unit: 'tablet',
    batch_number: '',
    expiration_date: '',
    quantity: '',
  })

  useEffect(() => {
    if (!open) return
    setF({
      supply_id: '',
      item_name: '',
      category: 'Medicine',
      medicine_type: 'Medicine',
      dosage_form: '',
      unit: 'tablet',
      batch_number: '',
      expiration_date: '',
      quantity: '',
    })
  }, [open])

  if (!open) return null

  const set = (k) => (e) => {
    const val = e.target.value
    setF((prev) => {
      const next = {
        ...prev,
        [k]: val,
        ...(k === 'category' ? { medicine_type: val } : {}),
      }

      if (k === 'item_name') {
        const matched = supplies.find(
          (s) => s.item_name.toLowerCase() === val.trim().toLowerCase(),
        )
        if (matched) {
          const matchedCategory = matched.category || 'Medicine'
          next.supply_id = matched.supply_id
          next.category = matchedCategory
          next.medicine_type = matchedCategory
          if (matched.dosage_form) next.dosage_form = matched.dosage_form
          if (matched.unit) next.unit = matched.unit
        } else {
          next.supply_id = ''
        }
      }

      return next
    })
  }

  const submit = (e) => {
    e.preventDefault()
    if (
      !f.item_name.trim() ||
      !f.batch_number.trim() ||
      !f.expiration_date ||
      Number(f.quantity) <= 0
    ) {
      return
    }
    const matched = supplies.find(
      (s) => s.item_name.toLowerCase() === f.item_name.trim().toLowerCase(),
    )
    const finalCategory = f.category.trim() || 'Medicine'
    onSubmit({
      ...f,
      supply_id: matched?.supply_id || '',
      item_name: f.item_name.trim(),
      category: finalCategory,
      medicine_type: finalCategory,
    })
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Receive stock batch">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Administrative Clerk · Stock Intake
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">Receive Medicine Batch</h2>
        <p className="text-sm text-slate-500">
          Add a new batch with expiration date for automatic FEFO prioritization.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Medicine / Item Name *</label>
            <input
              type="text"
              list="care-sync-items"
              className="input"
              placeholder="e.g., Paracetamol 500 mg or Amoxicillin 500 mg"
              value={f.item_name}
              onChange={set('item_name')}
              required
            />
            <datalist id="care-sync-items">
              {supplies.map((s) => (
                <option key={s.supply_id} value={s.item_name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="label">Category *</label>
            <select className="input" value={f.category} onChange={set('category')} required>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
              {f.category && !CATEGORY_OPTIONS.includes(f.category) && (
                <option value={f.category}>{f.category}</option>
              )}
            </select>
          </div>

          <div>
            <label className="label">Dosage Form / Unit</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., Tablet / Capsule / Vial"
              value={f.dosage_form}
              onChange={set('dosage_form')}
            />
          </div>

          <div>
            <label className="label">Batch Number *</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., BATCH-2026-A1"
              value={f.batch_number}
              onChange={set('batch_number')}
              required
            />
          </div>

          <div>
            <label className="label">Expiration Date *</label>
            <input
              type="date"
              className="input"
              value={f.expiration_date}
              onChange={set('expiration_date')}
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label">Quantity Received *</label>
            <input
              type="number"
              min="1"
              className="input"
              placeholder="e.g., 100"
              value={f.quantity}
              onChange={set('quantity')}
              required
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save batch
          </button>
        </div>
      </form>
    </Modal>
  )
}

function DispenseFefoModal({ supply, batches, patients, onClose, onConfirm }) {
  const [qty, setQty] = useState(1)
  const [patientId, setPatientId] = useState('')
  const [instructions, setInstructions] = useState('')
  const [error, setError] = useState('')

  const preview = useMemo(
    () => planFefo(batches, supply.supply_id, Math.max(1, Number(qty) || 1), todayISO()),
    [batches, supply.supply_id, qty],
  )

  const submit = (e) => {
    e.preventDefault()
    const numQty = Number(qty)
    if (!numQty || numQty <= 0) {
      setError('Enter a valid quantity greater than 0.')
      return
    }
    const res = onConfirm({
      supply_id: supply.supply_id,
      dosage_form: supply.dosage_form || null,
      dosage_instructions: instructions.trim(),
      quantity: numQty,
      patient_id: patientId || null,
    })
    if (!res?.ok) {
      setError(`Insufficient usable stock. Available: ${res?.available ?? preview.available}`)
    }
  }

  return (
    <Modal open onClose={onClose} width="max-w-lg" label="Dispense medicine using FEFO">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-emerald-600">
          Administrative Clerk · First-Expired, First-Out (FEFO)
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Dispense · {supply.item_name}
        </h2>
        <p className="text-sm text-slate-500">
          Earliest non-expired batches are allocated automatically before later batches.
        </p>

        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Quantity ({supply.unit || 'units'}) *</label>
              <input
                type="number"
                min="1"
                className="input"
                value={qty}
                onChange={(e) => {
                  setError('')
                  setQty(e.target.value)
                }}
                required
              />
            </div>

            <div>
              <label className="label">Patient (optional)</label>
              <select
                className="input"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              >
                <option value="">General / Unlinked</option>
                {patients.map((p) => (
                  <option key={p.patient_id} value={p.patient_id}>
                    {p.first_name} {p.last_name} ({p.patient_id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Dosage / Dispensing Instructions</label>
            <input
              type="text"
              className="input"
              placeholder="e.g., 1 tablet every 8 hours after meals for 3 days"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>

          <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs">
            <p className="font-extrabold uppercase tracking-wider text-indigo-700">
              FEFO Batch Allocation Preview ({preview.available} usable available)
            </p>
            {preview.ok ? (
              <ul className="mt-2 space-y-1">
                {preview.allocations.map((a) => (
                  <li
                    key={a.batch.batch_id}
                    className="flex items-center justify-between font-semibold text-slate-700"
                  >
                    <span>
                      Batch <b>{a.batch.batch_number}</b> · Exp {fmtDate(a.batch.expiration_date)}
                    </span>
                    <span className="text-emerald-700">Take {a.quantity}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 font-semibold text-rose-600">
                Requested quantity exceeds usable non-expired stock ({preview.available} available).
              </p>
            )}
          </div>

          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={!preview.ok} className="btn-dark py-2 disabled:opacity-40">
            Confirm dispensing
          </button>
        </div>
      </form>
    </Modal>
  )
}

function AdjustStockModal({ batch, supply, onClose, onConfirm }) {
  const [qty, setQty] = useState(batch.quantity_on_hand)
  const [reason, setReason] = useState('Physical count reconciliation')
  const [note, setNote] = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (Number(qty) < 0) return
    onConfirm({
      batch_id: batch.batch_id,
      adjusted_qty: Number(qty),
      reason,
      note: note.trim(),
    })
  }

  return (
    <Modal open onClose={onClose} width="max-w-md" label="Adjust batch stock">
      <form onSubmit={submit}>
        <p className="tracked text-[10px] font-bold uppercase text-indigo-500">
          Administrative Clerk · Stock Adjustment
        </p>
        <h2 className="mt-1 text-xl font-extrabold text-indigo-deep">
          Adjust Batch · {batch.batch_number}
        </h2>
        <p className="text-sm text-slate-500">
          {supply?.item_name || batch.supply_id} · Current on-hand: <b>{batch.quantity_on_hand}</b>
        </p>

        <div className="mt-4 space-y-3">
          <div>
            <label className="label">New Quantity On Hand *</label>
            <input
              type="number"
              min="0"
              className="input"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label">Reason *</label>
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="Physical count reconciliation">Physical count reconciliation</option>
              <option value="Damaged / spoiled stock">Damaged / spoiled stock</option>
              <option value="Expired batch removal">Expired batch removal</option>
              <option value="Data entry correction">Data entry correction</option>
            </select>
          </div>

          <div>
            <label className="label">Audit Note</label>
            <input
              type="text"
              className="input"
              placeholder="Optional remarks for audit log..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn-dark py-2">
            Save adjustment
          </button>
        </div>
      </form>
    </Modal>
  )
}
