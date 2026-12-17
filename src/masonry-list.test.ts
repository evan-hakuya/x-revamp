import assert from 'node:assert/strict'
import { test } from 'node:test'
import { place } from './masonry-list.ts'

test('places each card in the shortest lane, as a single column X can draw', () => {
  // Cards of 100, 300, 50, 80 with a gap of 10, in two lanes, at 1 device px per CSS px.
  const { lanes, sizes, overhang } = place([100, 300, 50, 80], 2, 10, 1)
  assert.deepEqual(lanes, [0, 1, 0, 0])
  // Tops: 0, 1 (one px below the first), 110, 170; the list ends with the shortest lane, at 260.
  assert.deepEqual(sizes, [1, 109, 60, 90])
  assert.equal(overhang, 311 - 260)
})

test('a hidden card takes no room, and sizes are whole device pixels', () => {
  const { sizes } = place([100, 0, 100.2], 1, 0, 2)
  assert.deepEqual(sizes, [100, 0, 100.5]) // 100.2 px is 200.4 device px: X rounds it up to 201
  assert.equal(sizes.reduce((sum, size) => sum + size, 0), 200.5)
})

test('a wide row spans every lane, and the cards go on below it', () => {
  const { lanes, sizes, overhang } = place([48, 100, 200, 50], 2, 10, 1, [true])
  assert.deepEqual(lanes, [0, 0, 1, 0])
  // Tops: 0, 58 (below the row in both lanes), 59, 168; the list ends at 228.
  assert.deepEqual(sizes, [58, 1, 109, 60])
  assert.equal(overhang, 269 - 228)
})
