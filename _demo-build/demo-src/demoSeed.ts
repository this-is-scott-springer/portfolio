// Sample data for the public demo copy of the app. Not part of the real app.
//
// It installs the app's own program with the app's own seeder, moves it with the
// app's own plan shift so "today" always lands in week 8, then logs made-up
// sessions for every planned day before today. The loads and reps are invented;
// they follow the same double-progression rule the app coaches from.
//
// Nothing here talks to a network. Everything is written to this browser's
// IndexedDB through the same Dexie tables the app uses.

import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns'
import { db, ensureSeeded } from '../db/db'
import { PROGRAM_START } from '../lib/program'
import { resetAndSeedProgram } from '../lib/programSeed'
import { shiftRemainingPlan } from '../lib/programSchedule'
import { progressionTarget, reducedTarget } from '../lib/loadRounding'
import type { BodyMetric, Exercise, LoggedExercise, RoutineExercise, SetEntry, Workout } from '../types'

const FLAG = 'pt-demo-seed'
const RESET = 'pt-demo-reset'
/** Today sits in this program week (1-based). Week 8 is block 2, week 3. */
const CURRENT_WEEK = 8
/** Days counted from the program's first Monday. Never logged, so the calendar shows a few misses. */
const SKIPPED = new Set([12, 24, 33])
/** Sundays with an easy walk logged, so the streak on the Today tab isn't always broken by the rest day. */
const WALK_DAYS = [41, 48]

/** Starting loads in pounds for a made-up intermediate lifter. */
const START_LB: Record<string, number> = {
  'Barbell Bench Press': 155,
  'Seated Dumbbell Shoulder Press': 45,
  'Incline Dumbbell Press': 50,
  'Dumbbell Lateral Raise': 15,
  'Overhead Dumbbell Triceps Extension': 45,
  'Weighted Dip': 25,
  'Bent-Over Barbell Row': 135,
  'Chest-Supported Row': 50,
  'Rear Delt Fly': 12.5,
  'Barbell Curl': 65,
  'Dumbbell Hammer Curl': 27.5,
  'Back Squat': 205,
  'Romanian Deadlift': 165,
  'Bulgarian Split Squat': 35,
  'Leg Curl': 80,
  'Standing Calf Raise': 150,
  'Incline Barbell Press': 125,
  'Overhead Press': 95,
  'Dumbbell Fly': 25,
  Skullcrusher: 60,
  'Triceps Pushdown': 50,
  'Single-Arm Dumbbell Row': 60,
  'Dumbbell Pullover': 40,
  'Face Pull': 40,
  'Incline Dumbbell Curl': 22.5,
  'Reverse Curl': 45,
  'Barbell Shrug': 185,
  'Trap Bar Deadlift': 255,
  'Front Squat': 145,
  'Walking Lunge': 35,
  'Seated Leg Curl': 85,
  'Seated Calf Raise': 90,
  'Low-Incline Barbell Press': 125,
  'Pendlay Row': 135,
  'Front-Foot-Elevated Split Squat': 35,
  'Cable Crossover': 25,
  'Dumbbell Step-Up': 30,
}

const NOTES: Record<number, string> = {
  14: 'Bench moved well today. Left one rep in the tank on every set.',
  23: 'Squats were a grind. Rested the full three minutes.',
  36: 'New block. Started light on the Pendlay rows to learn the setup.',
  43: 'Grip gave out on the last row set. Straps next time.',
}

/** Typed as weight and reps in the library, but done with no load. Logged with the weight left blank. */
const NO_LOAD = new Set(['Ab Wheel Rollout'])

interface LiftState {
  weight: number | null
  reps: number[]
}

/** Small seeded generator, so every visitor gets the same made-up history. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

function at(dateISO: string, hour: number, minute: number): number {
  const [y, m, d] = dateISO.split('-').map(Number)
  return new Date(y, m - 1, d, hour, minute).getTime()
}

/** Same jump the app's own suggestion uses: 10 lb for legs, 5 lb for everything else. */
const increment = (ex: Exercise) => (ex.group === 'Legs' ? 10 : 5)

function fallbackStart(ex: Exercise): number {
  if (ex.equipment === 'Dumbbell') return 30
  if (ex.equipment === 'Barbell') return 95
  return 50
}

/** One exercise in one session. Advances `state` the way a lifter following the app would. */
function logExercise(
  rx: RoutineExercise,
  ex: Exercise,
  state: Map<string, LiftState>,
  weekInBlock: number,
  rand: () => number,
): LoggedExercise {
  const lo = rx.repMin ?? rx.targetReps
  const hi = rx.repMax ?? lo
  const n = rx.targetSets
  const body = ex.type === 'bodyweight' || NO_LOAD.has(ex.name)
  let st = state.get(ex.id)

  if (weekInBlock === 5) {
    // Deload: half the sets at about 65% of the working load. Progress is not advanced.
    const count = Math.max(1, Math.ceil(n / 2))
    const working = st?.weight ?? (body ? null : START_LB[ex.name] ?? fallbackStart(ex))
    const weight = working ? reducedTarget(working, 0.65, ex.equipment, 'lb') : null
    const reps = body ? Math.max(lo, (st?.reps[0] ?? lo + 2) - 3) : Math.min(hi, lo + 2)
    return {
      exerciseId: ex.id,
      sets: Array.from({ length: count }, (): SetEntry => ({ weight, reps, done: true })),
      difficulty: rand() < 0.5 ? 4 : 5,
    }
  }

  if (!st) {
    st = {
      weight: body ? null : START_LB[ex.name] ?? fallbackStart(ex),
      reps: Array.from({ length: n }, (_, i) => Math.max(lo, lo + 1 - Math.floor(i / 3))),
    }
  } else {
    // A block can add a set to a slot; the new set starts a rep behind the last one.
    const cur = Array.from({ length: n }, (_, i) => st!.reps[i] ?? Math.max(lo, st!.reps[st!.reps.length - 1] - 1))
    if (cur.every((r) => r >= hi)) {
      // Every set reached the top of the range: add load and drop back to the bottom.
      if (!body && st.weight != null) {
        st = { weight: progressionTarget(st.weight, increment(ex), ex.equipment, 'lb'), reps: cur.map((_, i) => (i === 0 ? lo + 1 : lo)) }
      } else {
        st = { weight: st.weight, reps: cur }
      }
    } else {
      const next = cur.slice()
      const odds = [0.95, 0.9, 0.8, 0.7, 0.6]
      for (let i = 0; i < n; i++) {
        if (next[i] < hi && rand() < (odds[i] ?? 0.4)) next[i]++
        if (i > 0 && next[i] > next[i - 1]) next[i] = next[i - 1]
      }
      st = { weight: st.weight, reps: next }
    }
  }
  state.set(ex.id, st)

  const base = [7, 8, 8, 9][weekInBlock - 1] ?? 8
  const roll = rand()
  const difficulty = Math.min(10, Math.max(6, base + (roll < 0.25 ? 1 : roll > 0.82 ? -1 : 0)))
  return {
    exerciseId: ex.id,
    sets: st.reps.map((reps): SetEntry => ({ weight: st!.weight, reps, done: true })),
    difficulty,
  }
}

async function wipeEverything() {
  await db.transaction('rw', [db.exercises, db.workouts, db.routines, db.planned, db.settings, db.metrics], async () => {
    await Promise.all([
      db.exercises.clear(),
      db.workouts.clear(),
      db.routines.clear(),
      db.planned.clear(),
      db.settings.clear(),
      db.metrics.clear(),
    ])
  })
  await ensureSeeded()
}

async function wipeSampleData() {
  await db.transaction('rw', [db.workouts, db.routines, db.planned, db.metrics], async () => {
    await Promise.all([db.workouts.clear(), db.routines.clear(), db.planned.clear(), db.metrics.clear()])
  })
}

interface Flag {
  day: string
  at: number
  workouts: number
  planned: number
  metrics: number
}

function readFlag(): Flag | null {
  try {
    const raw = localStorage.getItem(FLAG)
    return raw ? (JSON.parse(raw) as Flag) : null
  } catch {
    return null
  }
}

/** True when the visitor hasn't logged, edited, added or removed anything since the sample data went in. */
async function untouched(flag: Flag): Promise<boolean> {
  const [workouts, plannedCount, metricsCount, routines, custom] = await Promise.all([
    db.workouts.toArray(),
    db.planned.count(),
    db.metrics.count(),
    db.routines.toArray(),
    db.exercises.filter((e) => !!e.custom).count(),
  ])
  return (
    workouts.length === flag.workouts &&
    plannedCount === flag.planned &&
    metricsCount === flag.metrics &&
    custom === 0 &&
    routines.every((r) => !!r.program && !r.archived) &&
    workouts.every((w) => w.id.startsWith('demo-') && (w.touchedAt ?? 0) <= flag.at)
  )
}

async function writeSampleData(today: Date) {
  const todayISO = iso(today)
  const start = addDays(startOfWeek(today, { weekStartsOn: 1 }), -7 * (CURRENT_WEEK - 1))

  // 1. The app's own program, installed by the app's own seeder (no backup download in the demo).
  await resetAndSeedProgram({ backup: false })
  // 2. Moved by the app's own plan shift so the program's first Monday is `start`.
  const delta = differenceInCalendarDays(start, parseISO(PROGRAM_START))
  if (delta !== 0) await shiftRemainingPlan(delta, '1900-01-01')

  const [planned, routines, exercises] = await Promise.all([
    db.planned.orderBy('date').toArray(),
    db.routines.toArray(),
    db.exercises.toArray(),
  ])
  const routineById = new Map(routines.map((r) => [r.id, r]))
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const rand = mulberry32(20260831)
  const state = new Map<string, LiftState>()
  const workouts: Workout[] = []
  const consumed: { id: string; completedWorkoutId: string }[] = []

  // 3. A logged session for every planned day before today, except the few skipped ones.
  for (const p of planned) {
    if (p.date >= todayISO) break
    const routine = routineById.get(p.routineId)
    const day = routine?.days.find((d) => d.id === p.routineDayId)
    if (!routine || !day) continue
    const dayIndex = differenceInCalendarDays(parseISO(p.date), start)
    if (dayIndex < 0 || SKIPPED.has(dayIndex)) continue
    const weekInBlock = (Math.floor(dayIndex / 7) % 5) + 1

    const logged: LoggedExercise[] = []
    for (const rx of day.exercises) {
      const ex = exerciseById.get(rx.exerciseId)
      if (ex) logged.push(logExercise(rx, ex, state, weekInBlock, rand))
    }

    const saturday = parseISO(p.date).getDay() === 6
    const startedAt = at(p.date, saturday ? 9 : 17, 10 + Math.floor(rand() * 35))
    const minutes = weekInBlock === 5 ? 30 + Math.floor(rand() * 9) : 47 + Math.floor(rand() * 15)
    const completedAt = startedAt + minutes * 60_000
    const id = `demo-${p.date}`
    workouts.push({
      id,
      date: p.date,
      name: `${routine.name} — ${day.name}`,
      routineId: routine.id,
      routineDayId: day.id,
      exercises: logged,
      startedAt,
      completedAt,
      touchedAt: completedAt,
      ...(NOTES[dayIndex] ? { notes: NOTES[dayIndex] } : {}),
    })
    consumed.push({ id: p.id, completedWorkoutId: id })
  }

  // 4. Two Sunday walks, logged with the app's cardio fields.
  for (const dayIndex of WALK_DAYS) {
    const date = iso(addDays(start, dayIndex))
    if (date >= todayISO || !exerciseById.has('seed-incline-walk')) continue
    const startedAt = at(date, 9, 30)
    const completedAt = startedAt + 31 * 60_000
    workouts.push({
      id: `demo-walk-${date}`,
      date,
      name: 'Recovery walk',
      exercises: [{ exerciseId: 'seed-incline-walk', sets: [{ weight: null, reps: null, minutes: 30, distance: 1.6, done: true }] }],
      startedAt,
      completedAt,
      touchedAt: completedAt,
    })
  }

  // 5. A weekly weigh-in, with tape measurements at the start and last week.
  const weights = [176.4, 176.0, 175.2, 175.6, 174.8, 174.2, 174.4, 173.6]
  const metrics: BodyMetric[] = []
  weights.forEach((weight, week) => {
    const date = iso(addDays(start, week * 7))
    if (date > todayISO) return
    const entry: BodyMetric = { id: `demo-body-${date}`, date, weight }
    if (week === 0) Object.assign(entry, { chest: 41.5, waist: 34.25, hips: 39, arm: 14.5, thigh: 23.5 })
    if (week === 6) Object.assign(entry, { chest: 41.75, waist: 33.5, hips: 38.75, arm: 14.75, thigh: 23.75 })
    metrics.push(entry)
  })

  const seededAt = Date.now()
  await db.transaction('rw', [db.workouts, db.planned, db.metrics, db.settings], async () => {
    await db.workouts.bulkPut(workouts)
    for (const c of consumed) await db.planned.update(c.id, { completedWorkoutId: c.completedWorkoutId })
    await db.metrics.bulkPut(metrics)
    // Counts as backed up, so the "Back up your training" reminder waits for the visitor's own sessions.
    await db.settings.update('settings', { lastExportAt: seededAt })
  })

  const flag: Flag = { day: todayISO, at: seededAt, workouts: workouts.length, planned: planned.length, metrics: metrics.length }
  try {
    localStorage.setItem(FLAG, JSON.stringify(flag))
  } catch {
    /* private browsing: the sample data still loads, it just can't be refreshed later */
  }
}

let running: Promise<void> | null = null

/**
 * Load the sample data when this browser has none, and refresh it on a later
 * day if the visitor hasn't changed anything. Once they log or edit something,
 * their copy is left alone until they press "Start over".
 */
export function seedDemo(): Promise<void> {
  running ??= (async () => {
    const today = new Date()
    let reset = false
    try {
      reset = localStorage.getItem(RESET) === '1'
      if (reset) localStorage.removeItem(RESET)
    } catch {
      /* ignore */
    }

    if (reset) {
      await wipeEverything()
      await writeSampleData(today)
      return
    }

    const flag = readFlag()
    if (!flag) {
      const [w, r] = await Promise.all([db.workouts.count(), db.routines.count()])
      if (w === 0 && r === 0) await writeSampleData(today)
      return
    }
    if (flag.day !== iso(today) && (await untouched(flag))) {
      await wipeSampleData()
      await writeSampleData(today)
    }
  })()
  return running
}
