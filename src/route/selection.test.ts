import { afterEach, expect, it } from 'vitest'
import { BUILT_IN_WORKOUTS } from '../workout/builtins'
import { workoutRoad } from '../workout/road'
import { buildRoute } from './profile'
import { useRouteSelection } from './selection'

afterEach(() => useRouteSelection.getState().select(null))

const route = buildRoute('r', Array.from({ length: 11 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 })))

it('selecting a workout also selects its generated road', () => {
  const w = BUILT_IN_WORKOUTS[0]
  useRouteSelection.getState().selectWorkout(w)
  const s = useRouteSelection.getState()
  expect(s.workout).toBe(w)
  expect(s.route?.name).toBe(w.name)
  expect(s.route?.lengthM).toBeCloseTo(workoutRoad(w).lengthM, 6)
})

it('selecting a route clears the workout, and selecting null clears both', () => {
  useRouteSelection.getState().selectWorkout(BUILT_IN_WORKOUTS[1])
  useRouteSelection.getState().select(route)
  expect(useRouteSelection.getState()).toMatchObject({ route, workout: null })
  useRouteSelection.getState().selectWorkout(BUILT_IN_WORKOUTS[1])
  useRouteSelection.getState().selectWorkout(null)
  expect(useRouteSelection.getState()).toMatchObject({ route: null, workout: null })
})
