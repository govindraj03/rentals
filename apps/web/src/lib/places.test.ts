import { expect, test } from 'vitest';
import { STATES as API_STATES } from '../../../api/src/hub/states';
import { CITIES } from './cities';
import { layOut, nearest, SPOTS, STATES } from './places';

test('every area we cover has a spot, and each is nearest to itself', () => {
  for (const [city, { areas }] of Object.entries(CITIES)) {
    expect(Object.keys(SPOTS[city]).sort()).toEqual([...areas].sort());
    for (const area of areas) expect(nearest(...SPOTS[city][area])).toEqual({ city, area });
  }
  expect(nearest(26.45, 80.33)).toBeNull(); // Kanpur
});
test('both lists of states match', () => { expect(STATES).toEqual([...API_STATES]); });
test('names on the drawing don’t cover each other, even in a busy corner of a city', () => {
  const busy = ['Hebbal', 'Nagavara', 'HBR Layout', 'Thanisandra', 'Rachenahalli', 'Hennur', 'Kothanur', 'Koramangala'];
  const at = layOut('Bengaluru', busy);
  for (const a of busy) for (const b of busy) if (a !== b) {
    const [p, q] = [at.get(a)!, at.get(b)!];
    expect(Math.abs(p.x - q.x) > 27 || Math.abs(p.y - q.y) > 14, `${a} and ${b}`).toBe(true);
  }
});
