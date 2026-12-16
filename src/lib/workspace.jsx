import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  BATCHES,
  DEFAULT_ADDRESS,
  DISPENSING,
  PATIENTS,
  PERMISSIONS,
  STOCK_ADJUSTMENTS,
  SUPPLIES,
  USERS,
  VISITS,
} from '../data/fixtures.js'

const WorkspaceContext = createContext(null)
const SESSION_KEY = 'caresync.session'
const STATE_KEY = 'caresync.state'

export const todayISO = () => new Date().toISOString().slice(0, 10)
export const isExpired = (batch, today = todayISO()) => batch.expiration_date <= today
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))

// Role matchers
export const isDoctor = (u) =>
  /doctor|\bmd\b/i.test(`${u?.role || ''} ${u?.title || ''}`) || (u?.role || '').toLowerCase() === 'doctor'
export const isNurse = (u) =>
  /nurse|\brn\b/i.test(`${u?.role || ''} ${u?.title || ''}`) || (u?.role || '').toLowerCase() === 'nurse'
export const isClerk = (u) =>
  /clerk/i.test(`${u?.role || ''} ${u?.title || ''}`) || (u?.role || '').toLowerCase() === 'clerk'
export const isController = (u) =>
  /controller/i.test(`${u?.role || ''} ${u?.title || ''}`) || (u?.role || '').toLowerCase() === 'controller'
export const isBhw = (u) =>
  /barangay health worker|\bbhw\b/i.test(`${u?.role || ''} ${u?.title || ''}`) ||
  (u?.role || '').toLowerCase() === 'bhw'

const PATIENT_PERM = /^(patients?|visits?)[._:\-]/i
const INVENTORY_PERM = /^(inventory|supplies|batches|dispens)/i
const SYNC_PERM = /^sync[._:\-]/i

const mergeSupplies = (baseSupplies, customSupplies) => {
  const next = baseSupplies.map((s) => ({ ...s }))
  if (!Array.isArray(customSupplies)) return next
  for (const item of customSupplies) {
    if (!item?.supply_id) continue
    const idx = next.findIndex((s) => s.supply_id === item.supply_id)
    if (idx === -1) next.push({ ...item })
    else next[idx] = { ...next[idx], ...item }
  }
  return next
}

const loadState = () => {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY)) || {}
  } catch {
    return {}
  }
}

const norm = (s) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]/g, '')

function distance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
  return dp[a.length][b.length]
}

const close = (a, b) =>
  a && b && (a === b || (Math.min(a.length, b.length) >= 3 && distance(a, b) <= (a.length > 5 ? 2 : 1)))

export function findSimilarPatients(patients, { first_name, last_name, dob }) {
  const f = norm(first_name),
    l = norm(last_name)
  if (!l && !f) return []
  return patients
    .map((p) => {
      const pf = norm(p.first_name),
        pl = norm(p.last_name)
      let score = 0
      const reasons = []
      if (close(l, pl)) {
        score += 2
        reasons.push('last name')
      }
      if (close(f, pf)) {
        score += 2
        reasons.push('first name')
      }
      if (dob && p.dob === dob) {
        score += 2
        reasons.push('date of birth')
      }
      return { patient: p, score, reasons }
    })
    .filter((m) => m.score >= 4)
    .sort((a, b) => b.score - a.score)
}

export function planFefo(batches, supply_id, quantity, today = todayISO()) {
  const eligible = batches
    .filter((b) => b.supply_id === supply_id && b.quantity_on_hand > 0 && !isExpired(b, today))
    .sort((a, b) => a.expiration_date.localeCompare(b.expiration_date))

  const available = eligible.reduce((sum, b) => sum + b.quantity_on_hand, 0)
  if (quantity > available) {
    return { ok: false, available, allocations: [] }
  }

  let remaining = quantity
  const allocations = []

  for (const batch of eligible) {
    if (remaining <= 0) break
    const take = Math.min(batch.quantity_on_hand, remaining)
    allocations.push({ batch, quantity: take })
    remaining -= take
  }

  return { ok: true, available, allocations }
}

export function WorkspaceProvider({ children }) {
  const saved = useMemo(() => loadState(), [])
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY))
    } catch {
      return null
    }
  })
  const [patients, setPatients] = useState(() => saved.patients || PATIENTS)
  const [visits, setVisits] = useState(() => saved.visits || VISITS)
  const [batches, setBatches] = useState(() => saved.batches || BATCHES)
  const [dispensing, setDispensing] = useState(() => saved.dispensing || DISPENSING)
  const [adjustments, setAdjustments] = useState(() => saved.adjustments || STOCK_ADJUSTMENTS)
  const [supplies, setSupplies] = useState(() => mergeSupplies(SUPPLIES, saved.customSupplies))
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [simulateOffline, setSimulateOffline] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState(() => new Date())
  const [syncLog, setSyncLog] = useState([
    {
      id: uuid(),
      at: new Date(Date.now() - 1000 * 60 * 42),
      kind: 'info',
      message: 'Scheduled sync complete · 0 records pushed',
    },
  ])
  const seq = useRef({
    patient: (saved.patients || PATIENTS).length,
    visit: (saved.visits || VISITS).length,
    dispense: (saved.dispensing || DISPENSING).length,
    adjust: (saved.adjustments || STOCK_ADJUSTMENTS).length,
    offline: 0,
  })

  const isOnline = online && !simulateOffline

  useEffect(() => {
    try {
      localStorage.setItem(
        STATE_KEY,
        JSON.stringify({ patients, visits, batches, dispensing, adjustments, customSupplies: supplies }),
      )
    } catch {}
  }, [patients, visits, batches, dispensing, adjustments, supplies])

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== STATE_KEY || !e.newValue) return
      try {
        const next = JSON.parse(e.newValue)
        if (Array.isArray(next.patients)) setPatients(next.patients)
        if (Array.isArray(next.visits)) setVisits(next.visits)
        if (Array.isArray(next.batches)) setBatches(next.batches)
        if (Array.isArray(next.dispensing)) setDispensing(next.dispensing)
        if (Array.isArray(next.adjustments)) setAdjustments(next.adjustments)
        if (Array.isArray(next.customSupplies)) setSupplies(mergeSupplies(SUPPLIES, next.customSupplies))
      } catch {}
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    const up = () => setOnline(true),
      down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  const can = useCallback(
    (perm) => {
      if (!user) return false
      if (isNurse(user)) {
        return perm === 'patients.read' || perm === 'visits.vitals'
      }
      if (isController(user)) {
        return SYNC_PERM.test(perm)
      }
      if (SYNC_PERM.test(perm)) {
        return false
      }
      if (isClerk(user)) {
        if (
          perm === 'dispensing.create' ||
          perm === 'inventory.dispense' ||
          perm === 'patients.read'
        ) {
          return true
        }
        if (!INVENTORY_PERM.test(perm)) return false
        return (PERMISSIONS[user.role] || []).includes(perm)
      }
      if (isDoctor(user)) {
        if (['patients.read', 'patients.history', 'visits.clinical', 'visits.complete'].includes(perm)) {
          return true
        }
      }
      if (isBhw(user)) {
        return PATIENT_PERM.test(perm) && perm !== 'visits.clinical'
      }
      const rolePerms = PERMISSIONS[user.role]
      if (Array.isArray(rolePerms)) {
        return rolePerms.includes(perm)
      }
      return false
    },
    [user],
  )

  const canAccessDashboard = !!user && !isClerk(user)
  const canAccessPatients =
    !!user && (isBhw(user) || isNurse(user) || isDoctor(user) || (!isClerk(user) && !isController(user)))
  // BHW only handles patient registration/queue and cannot access Inventory
  const canAccessInventory = !!user && !isBhw(user) && !isController(user)
  const canAccessSync = !!user && isController(user)

  const signIn = useCallback((email) => {
    const found = USERS.find((u) => u.email.toLowerCase() === (email || '').trim().toLowerCase())
    if (!found) return null
    localStorage.setItem(SESSION_KEY, JSON.stringify(found))
    setUser(found)
    return found
  }, [])

  const signOut = useCallback(() => {
    localStorage.removeItem(SESSION_KEY)
    setUser(null)
  }, [])

  const log = (kind, message) =>
    setSyncLog((l) => [{ id: uuid(), at: new Date(), kind, message }, ...l].slice(0, 40))
  const status = () => (isOnline ? 'synced' : 'pending')

  const registerPatient = (data) => {
    const temp = !isOnline
    let patient_id
    if (temp) {
      seq.current.offline += 1
      patient_id = `TMP-${String(seq.current.offline).padStart(3, '0')}`
    } else {
      seq.current.patient += 1
      patient_id = `AMP-2026-${String(seq.current.patient).padStart(4, '0')}`
    }
    const now = new Date().toISOString()
    const patient = {
      patient_id,
      client_uuid: uuid(),
      first_name: (data?.first_name || '').trim(),
      last_name: (data?.last_name || '').trim(),
      dob: data?.dob || '',
      gender: data?.gender || '',
      patient_type: data?.patient_type || 'first_time',
      address: data?.address?.trim() || DEFAULT_ADDRESS,
      contact_number: data?.contact_number?.trim() || '',
      created_at: now,
      updated_at: now,
      sync_status: status(),
    }
    setPatients((p) => [patient, ...p])
    if (temp) {
      log('pending', `Patient ${patient.first_name} ${patient.last_name} saved offline as ${patient_id}`)
    }
    return patient
  }

  const updatePatient = (patient_id, data) => {
    if (!isBhw(user) || isNurse(user) || isDoctor(user)) return null
    const target = patients.find((p) => p.patient_id === patient_id)
    if (!target) return null
    const hasHistory = visits.some((v) => v.patient_id === patient_id)
    const isPriorPatient = hasHistory || target.patient_type === 'returning'
    if (!isPriorPatient) return null

    const now = new Date().toISOString()
    const updated = {
      ...target,
      first_name: data?.first_name?.trim() || target.first_name,
      last_name: data?.last_name?.trim() || target.last_name,
      dob: data?.dob ?? target.dob,
      gender: data?.gender ?? target.gender,
      contact_number:
        data?.contact_number !== undefined ? String(data.contact_number).trim() : target.contact_number,
      address:
        data?.address !== undefined ? String(data.address).trim() || DEFAULT_ADDRESS : target.address,
      updated_at: now,
      sync_status: status(),
    }
    setPatients((prev) => prev.map((p) => (p.patient_id === patient_id ? updated : p)))
    if (!isOnline) log('pending', `Updated details offline for ${patient_id}`)
    return updated
  }

  const enqueuePatient = (patient_id, data = {}) => {
    if (!isBhw(user) || isNurse(user) || isDoctor(user)) return null
    const existingWaiting = visits.find(
      (v) => v.patient_id === patient_id && v.queue_status === 'waiting',
    )
    if (existingWaiting) {
      const updated = {
        ...existingWaiting,
        purpose_of_visit:
          data?.purpose_of_visit || existingWaiting.purpose_of_visit || 'General consultation',
        priority: data?.priority || existingWaiting.priority || 'routine',
        chief_complaint: data?.chief_complaint?.trim() || existingWaiting.chief_complaint,
        sync_status: status(),
      }
      setVisits((prev) => prev.map((v) => (v.visit_id === existingWaiting.visit_id ? updated : v)))
      return updated
    }

    seq.current.visit += 1
    const now = new Date().toISOString()
    const visit = {
      visit_id: `VIS-${String(seq.current.visit).padStart(4, '0')}`,
      client_uuid: uuid(),
      patient_id,
      attending_staff_id: user?.id,
      visit_date: todayISO(),
      queued_at: now,
      purpose_of_visit: data?.purpose_of_visit || 'General consultation',
      priority: data?.priority || 'routine',
      vitals_json: data?.vitals_json || {},
      chief_complaint: (data?.chief_complaint || '').trim(),
      diagnosis: '',
      clinical_notes: '',
      prescription_notes: '',
      queue_status: 'waiting',
      sync_status: status(),
    }
    setVisits((prev) => [visit, ...prev])
    setPatients((prev) =>
      prev.map((p) =>
        p.patient_id === patient_id
          ? {
              ...p,
              patient_type: 'returning',
              updated_at: now,
              sync_status: p.sync_status === 'pending' ? 'pending' : status(),
            }
          : p,
      ),
    )
    if (!isOnline) log('pending', `Queued ${patient_id} offline (${visit.purpose_of_visit})`)
    return visit
  }

  const removeFromQueue = (patient_id) => {
    if (!isBhw(user) || isNurse(user) || isDoctor(user)) return
    setVisits((prev) =>
      prev.filter((v) => !(v.patient_id === patient_id && v.queue_status === 'waiting')),
    )
  }

  // Administrative Clerk dispenses medicine using FEFO allocation
  const dispense = useCallback(
    ({
      supply_id,
      batch_id = null,
      therapeutic_type = null,
      dosage_form = null,
      dosage_instructions = '',
      quantity,
      patient_id = null,
      visit_id = null,
    }) => {
      if (!isClerk(user)) return { ok: false, available: 0, allocations: [] }

      const qty = Number(quantity)
      if (!supply_id || qty <= 0) return { ok: false, available: 0, allocations: [] }

      const today = todayISO()
      let allocations = []

      if (batch_id) {
        const targetBatch = batches.find(
          (b) => b.batch_id === batch_id && b.supply_id === supply_id && !isExpired(b, today),
        )
        if (!targetBatch || qty > targetBatch.quantity_on_hand) {
          return { ok: false, available: targetBatch?.quantity_on_hand || 0, allocations: [] }
        }
        allocations = [{ batch: targetBatch, quantity: qty }]
      } else {
        const plan = planFefo(batches, supply_id, qty, today)
        if (!plan.ok) return plan
        allocations = plan.allocations
      }

      const take = new Map(
        allocations.map((allocation) => [allocation.batch.batch_id, allocation.quantity]),
      )

      setBatches((prevBatches) =>
        prevBatches.map((batch) =>
          take.has(batch.batch_id)
            ? {
                ...batch,
                quantity_on_hand: Math.max(0, batch.quantity_on_hand - take.get(batch.batch_id)),
                sync_status: status(),
              }
            : batch,
        ),
      )

      const dispensedAt = new Date().toISOString()
      const rows = allocations.map((allocation) => {
        seq.current.dispense += 1
        return {
          transaction_id: `DSP-${String(seq.current.dispense).padStart(4, '0')}`,
          client_uuid: uuid(),
          patient_id: patient_id || null,
          visit_id: visit_id || null,
          supply_id,
          therapeutic_type: therapeutic_type || null,
          dosage_form: dosage_form || allocation.batch.dosage_form || null,
          dosage_instructions: dosage_instructions || '',
          batch_id: allocation.batch.batch_id,
          quantity_dispensed: allocation.quantity,
          dispensed_by: user?.id,
          dispensed_at: dispensedAt,
          sync_status: status(),
        }
      })

      setDispensing((prevDispensing) => [...rows, ...prevDispensing])

      if (!isOnline) {
        log('pending', `${rows.length} dispensing record(s) queued offline`)
      }

      return {
        ok: true,
        available: allocations.reduce((s, a) => s + a.batch.quantity_on_hand, 0),
        allocations,
      }
    },
    [batches, isOnline, user], // eslint-disable-line
  )

  const recordVitals = (patient_id, data) => {
    if (!isNurse(user) || isDoctor(user)) return null

    const nextVitals = {
      ...(data?.bp ? { bp: String(data.bp).trim() } : {}),
      ...(data?.temp !== '' && data?.temp != null ? { temp: String(data.temp).trim() } : {}),
      ...(data?.weight !== '' && data?.weight != null ? { weight: String(data.weight).trim() } : {}),
      ...(data?.pulse !== '' && data?.pulse != null ? { pulse: String(data.pulse).trim() } : {}),
    }

    const existingWaiting = visits.find(
      (v) => v.patient_id === patient_id && v.queue_status === 'waiting',
    )

    if (existingWaiting) {
      const updated = {
        ...existingWaiting,
        vitals_json: {
          ...(existingWaiting.vitals_json || {}),
          ...nextVitals,
        },
        chief_complaint: data?.chief_complaint?.trim() || existingWaiting.chief_complaint,
        purpose_of_visit: data?.purpose_of_visit || existingWaiting.purpose_of_visit,
        sync_status: status(),
      }
      setVisits((prev) => prev.map((v) => (v.visit_id === existingWaiting.visit_id ? updated : v)))
      if (!isOnline) log('pending', `Vitals updated offline for ${patient_id}`)
      return updated
    }

    seq.current.visit += 1
    const now = new Date().toISOString()
    const visit = {
      visit_id: `VIS-${String(seq.current.visit).padStart(4, '0')}`,
      client_uuid: uuid(),
      patient_id,
      attending_staff_id: user?.id,
      visit_date: todayISO(),
      queued_at: now,
      purpose_of_visit: data?.purpose_of_visit || 'General consultation',
      priority: 'routine',
      vitals_json: nextVitals,
      chief_complaint: (data?.chief_complaint || '').trim(),
      diagnosis: '',
      clinical_notes: '',
      prescription_notes: '',
      queue_status: 'waiting',
      sync_status: status(),
    }

    setVisits((prev) => [visit, ...prev])
    setPatients((prev) =>
      prev.map((p) =>
        p.patient_id === patient_id
          ? {
              ...p,
              patient_type: 'returning',
              updated_at: now,
              sync_status: p.sync_status === 'pending' ? 'pending' : status(),
            }
          : p,
      ),
    )
    if (!isOnline) log('pending', `Vitals visit ${visit.visit_id} queued for ${patient_id}`)
    return visit
  }

  // Doctor updates diagnosis, clinical notes, and prescription notes (no medicine dispensing)
  const updateVisit = (visit_id, data, markDone = false) => {
    if (isNurse(user) || isClerk(user)) return null

    const target = visits.find((v) => v.visit_id === visit_id)
    if (!target) return null

    const updated = {
      ...target,
      attending_staff_id: isDoctor(user) ? user?.id : target.attending_staff_id,
      purpose_of_visit: data?.purpose_of_visit ?? target.purpose_of_visit,
      vitals_json: {
        ...(target.vitals_json || {}),
        ...(data?.vitals_json || {}),
      },
      chief_complaint: data?.chief_complaint ?? target.chief_complaint,
      diagnosis: isDoctor(user) ? (data?.diagnosis ?? target.diagnosis) : target.diagnosis,
      clinical_notes: isDoctor(user)
        ? (data?.clinical_notes ?? target.clinical_notes)
        : target.clinical_notes,
      prescription_notes: isDoctor(user)
        ? (data?.prescription_notes ?? target.prescription_notes)
        : target.prescription_notes,
      queue_status: markDone || isDoctor(user) ? 'done' : target.queue_status || 'waiting',
      sync_status: status(),
    }

    setVisits((prev) => prev.map((v) => (v.visit_id === visit_id ? updated : v)))
    return updated
  }

  // Doctor records a new diagnosis encounter (preserves prior encounters in history)
  const addVisit = (patient_id, data) => {
    if (isNurse(user) || isClerk(user)) return null

    const existingWaiting = visits.find(
      (v) => v.patient_id === patient_id && v.queue_status === 'waiting',
    )
    if (existingWaiting) {
      return updateVisit(existingWaiting.visit_id, data, isDoctor(user))
    }

    seq.current.visit += 1
    const now = new Date().toISOString()
    const visit = {
      visit_id: `VIS-${String(seq.current.visit).padStart(4, '0')}`,
      client_uuid: uuid(),
      patient_id,
      attending_staff_id: user?.id,
      visit_date: todayISO(),
      queued_at: now,
      purpose_of_visit: data?.purpose_of_visit || 'Clinical Diagnosis',
      priority: data?.priority || 'routine',
      vitals_json: data?.vitals_json || {},
      chief_complaint: data?.chief_complaint || '',
      diagnosis: isDoctor(user) ? (data?.diagnosis || '') : '',
      clinical_notes: isDoctor(user) ? (data?.clinical_notes || '') : '',
      prescription_notes: isDoctor(user) ? (data?.prescription_notes || '') : '',
      queue_status: isDoctor(user) ? 'done' : 'waiting',
      sync_status: status(),
    }

    const nextVisits = [visit, ...visits]
    setVisits(nextVisits)
    setPatients((prev) =>
      prev.map((p) =>
        p.patient_id === patient_id
          ? {
              ...p,
              patient_type: 'returning',
              updated_at: now,
              sync_status: p.sync_status === 'pending' ? 'pending' : status(),
            }
          : p,
      ),
    )

    if (!isOnline) {
      log('pending', `Diagnosis record ${visit.visit_id} queued for ${patient_id}`)
    }
    return visit
  }

  const markVisitDone = (visit_id) => {
    setVisits((prev) =>
      prev.map((v) =>
        v.visit_id === visit_id ? { ...v, queue_status: 'done', sync_status: status() } : v,
      ),
    )
  }

  const markPatientQueueDone = (patient_id) => {
    setVisits((prev) =>
      prev.map((v) =>
        v.patient_id === patient_id && v.queue_status === 'waiting'
          ? { ...v, queue_status: 'done', sync_status: status() }
          : v,
      ),
    )
  }

  const receiveBatch = ({
    supply_id,
    item_name,
    category,
    medicine_type,
    dosage_form,
    unit,
    batch_number,
    expiration_date,
    quantity,
  }) => {
    if (!isClerk(user)) return null

    const resolvedCategory = (category || medicine_type || 'Medicine').trim()
    const trimmedName = (item_name || '').trim()
    const matchedSupply =
      supplies.find((s) => s.supply_id === supply_id) ||
      (trimmedName
        ? supplies.find((s) => s.item_name.toLowerCase() === trimmedName.toLowerCase())
        : null)

    const isNewSupply = !matchedSupply && Boolean(trimmedName)
    const resolvedSupplyId =
      matchedSupply?.supply_id ||
      (isNewSupply ? `MED-${uuid().slice(0, 6).toUpperCase()}` : supply_id)

    setSupplies((prev) => {
      if (isNewSupply) {
        return [
          ...prev,
          {
            supply_id: resolvedSupplyId,
            item_name: trimmedName,
            category: resolvedCategory,
            dosage_form: dosage_form || '',
            unit: unit || 'unit',
            reorder_level: 10,
          },
        ]
      }
      if (matchedSupply && (resolvedCategory || dosage_form)) {
        return prev.map((s) =>
          s.supply_id === matchedSupply.supply_id
            ? {
                ...s,
                category: resolvedCategory || s.category,
                dosage_form: dosage_form || s.dosage_form,
              }
            : s,
        )
      }
      return prev
    })

    const batch = {
      batch_id: `BAT-${uuid().slice(0, 6).toUpperCase()}`,
      supply_id: resolvedSupplyId,
      medicine_type: resolvedCategory || matchedSupply?.category || null,
      dosage_form: dosage_form || matchedSupply?.dosage_form || null,
      batch_number: (batch_number || '').trim(),
      expiration_date,
      quantity_on_hand: Number(quantity),
      received_date: todayISO(),
      received_by: user?.id,
      sync_status: status(),
    }
    setBatches((b) => [...b, batch])
    return batch
  }

  const updateSupply = (supply_id, data) => {
    if (!isClerk(user)) return null
    const target = supplies.find((s) => s.supply_id === supply_id)
    if (!target) return null

    const nextCategory = data?.category?.trim() || target.category || 'General'
    const updated = {
      ...target,
      item_name: data?.item_name?.trim() || target.item_name,
      category: nextCategory,
      dosage_form:
        data?.dosage_form !== undefined ? String(data.dosage_form).trim() : target.dosage_form,
      unit: data?.unit?.trim() || target.unit || 'unit',
      reorder_level:
        data?.reorder_level !== undefined && data?.reorder_level !== ''
          ? Math.max(0, Number(data.reorder_level))
          : target.reorder_level,
    }

    setSupplies((prev) => prev.map((s) => (s.supply_id === supply_id ? updated : s)))
    return updated
  }

  const updateBatch = (batch_id, data) => {
    if (!isClerk(user)) return null
    const target = batches.find((b) => b.batch_id === batch_id)
    if (!target) return null

    const nextQty =
      data?.quantity_on_hand !== undefined && data?.quantity_on_hand !== ''
        ? Math.max(0, Number(data.quantity_on_hand))
        : target.quantity_on_hand

    if (nextQty !== target.quantity_on_hand) {
      seq.current.adjust += 1
      const adjRow = {
        adjustment_id: `ADJ-${String(seq.current.adjust).padStart(4, '0')}`,
        batch_id,
        previous_qty: target.quantity_on_hand,
        adjusted_qty: nextQty,
        reason: data?.reason || 'Batch edit reconciliation',
        note: (data?.note || '').trim(),
        adjusted_by: user?.id,
        adjusted_at: new Date().toISOString(),
      }
      setAdjustments((prev) => [adjRow, ...prev])
    }

    const updated = {
      ...target,
      batch_number: data?.batch_number?.trim() || target.batch_number,
      expiration_date: data?.expiration_date || target.expiration_date,
      dosage_form:
        data?.dosage_form !== undefined ? String(data.dosage_form).trim() : target.dosage_form,
      quantity_on_hand: nextQty,
      sync_status: status(),
    }

    setBatches((prev) => prev.map((b) => (b.batch_id === batch_id ? updated : b)))
    return updated
  }

  const adjustStock = ({ batch_id, adjusted_qty, reason, note }) => {
    if (!isClerk(user)) return null

    const batch = batches.find((b) => b.batch_id === batch_id)
    if (!batch) return null
    seq.current.adjust += 1
    const nextQty = Number(adjusted_qty)
    const row = {
      adjustment_id: `ADJ-${String(seq.current.adjust).padStart(4, '0')}`,
      batch_id,
      previous_qty: batch.quantity_on_hand,
      adjusted_qty: nextQty,
      reason,
      note,
      adjusted_by: user?.id,
      adjusted_at: new Date().toISOString(),
    }
    setAdjustments((a) => [row, ...a])
    setBatches((bs) =>
      bs.map((b) => (b.batch_id === batch_id ? { ...b, quantity_on_hand: nextQty } : b)),
    )
    return row
  }

  const pendingCount = useMemo(
    () =>
      [patients, visits, dispensing, batches].reduce(
        (n, list) => n + list.filter((r) => r.sync_status === 'pending').length,
        0,
      ),
    [patients, visits, dispensing, batches],
  )

  const latest = useRef({ patients })
  latest.current = { patients }

  const runSync = useCallback(
    async (reason = 'manual') => {
      if (!isOnline || syncing) return
      setSyncing(true)
      await new Promise((r) => setTimeout(r, 1200))
      const snap = latest.current
      const pushed = pendingCount
      const idMap = new Map()
      for (const p of snap.patients) {
        if (p.sync_status === 'pending' && p.patient_id.startsWith('TMP-')) {
          seq.current.patient += 1
          idMap.set(p.patient_id, `AMP-2026-${String(seq.current.patient).padStart(4, '0')}`)
        }
      }
      const settle = (r) =>
        r.sync_status === 'pending' || idMap.has(r.patient_id)
          ? { ...r, patient_id: idMap.get(r.patient_id) || r.patient_id, sync_status: 'synced' }
          : r
      setPatients((ps) => ps.map(settle))
      setVisits((v) => v.map(settle))
      setDispensing((d) => d.map(settle))
      setBatches((b) => b.map((x) => (x.sync_status === 'pending' ? { ...x, sync_status: 'synced' } : x)))
      const mapped = [...idMap.entries()].map(([a, b]) => `${a} → ${b}`).join(', ')
      const label = reason === 'auto' ? 'Scheduled' : reason === 'reconnect' ? 'Reconnect' : 'Manual'
      log(
        'success',
        `${label} sync complete · ${pushed} record(s) pushed${mapped ? ` · IDs assigned: ${mapped}` : ''}`,
      )
      setLastSync(new Date())
      setSyncing(false)
    },
    [isOnline, syncing, pendingCount],
  )

  const wasOnline = useRef(isOnline)
  useEffect(() => {
    if (isOnline && !wasOnline.current) runSync('reconnect')
    wasOnline.current = isOnline
  }, [isOnline, runSync])

  useEffect(() => {
    const t = setInterval(() => {
      if (pendingCount > 0) runSync('auto')
    }, 60_000)
    return () => clearInterval(t)
  }, [pendingCount, runSync])

  const value = {
    user,
    signIn,
    signOut,
    can,
    canAccessDashboard,
    canAccessPatients,
    canAccessInventory,
    canAccessSync,
    patients,
    visits,
    batches,
    dispensing,
    adjustments,
    supplies,
    users: USERS,
    registerPatient,
    updatePatient,
    enqueuePatient,
    removeFromQueue,
    recordVitals,
    addVisit,
    updateVisit,
    markVisitDone,
    markPatientQueueDone,
    receiveBatch,
    updateSupply,
    updateBatch,
    dispense,
    adjustStock,
    isOnline,
    simulateOffline,
    setSimulateOffline,
    syncing,
    pendingCount,
    lastSync,
    syncLog,
    runSync,
  }
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export const useWorkspace = () => useContext(WorkspaceContext)
export const userName = (id) => USERS.find((u) => u.id === id)?.full_name || '—'
export const supplyById = (id) => SUPPLIES.find((s) => s.supply_id === id)
export const fmtDate = (iso) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '—'
export const initials = (name) =>
  (name || '')
    .replace(/^(Dr|Nurse)\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
