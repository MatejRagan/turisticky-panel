/** Quick sanity checks for the domain services. Usage: npm run check:domain */
import assert from 'node:assert/strict';
import { evaluateClosure } from '../src/services/closureService';
import { addDays, formatLocalTime } from '../src/services/dateUtils';
import { parseModelDetails } from '../src/services/modelDetailService';
import { windChillC } from '../src/services/weatherInsightsService';
import { calculateLatestStart } from '../src/services/latestStartService';
import { evaluatePhotoAge } from '../src/services/photoAgeService';

const rysy = { latitude: 49.1795, longitude: 20.0881, ascentMinutes: 240, descentMinutes: 180 };

for (const date of ['2026-06-21', '2026-12-05']) {
  const r = calculateLatestStart({ ...rysy, date });
  console.log(
    `${date}: východ ${formatLocalTime(r.sunrise)}, západ ${formatLocalTime(r.sunset)}, ` +
      `súmrak ${formatLocalTime(r.civilDusk)}, najneskorší štart ${formatLocalTime(r.latestStart)} (${r.status})`,
  );
  assert.equal(r.darknessAt.getTime() - r.latestStart.getTime(), (420 + 90) * 60_000);
}
assert.equal(calculateLatestStart({ ...rysy, date: '2026-12-05' }).status, 'before-sunrise');
assert.equal(calculateLatestStart({ ...rysy, date: '2026-06-21' }).status, 'ok');

const closure = (date: string) => evaluateClosure(date, '11-01', '06-14');
assert.deepEqual(closure('2026-12-05'), { status: 'closed', closedFrom: '2026-11-01', closedUntil: '2027-06-14' });
assert.deepEqual(closure('2027-06-14'), { status: 'closed', closedFrom: '2026-11-01', closedUntil: '2027-06-14' });
assert.deepEqual(closure('2027-06-15'), { status: 'open', nextClosureFrom: '2027-11-01' });
assert.deepEqual(closure('2026-10-31'), { status: 'open', nextClosureFrom: '2026-11-01' });
assert.equal(closure('2026-11-01').status, 'closed');
assert.deepEqual(evaluateClosure('2026-08-01', '03-01', '05-31'), { status: 'open', nextClosureFrom: '2027-03-01' });
assert.equal(evaluateClosure('2026-12-05', null, null).status, 'not-recorded');
assert.equal(evaluateClosure('2026-12-05', '11-01', null).status, 'invalid');
assert.equal(evaluateClosure('2026-12-05', '13-01', '06-14').status, 'invalid');

const now = new Date('2026-12-05T12:00:00Z');
assert.equal(evaluatePhotoAge('2026-12-02', now).freshness, 'fresh');
assert.equal(evaluatePhotoAge('2026-12-01', now).freshness, 'recent');
assert.equal(evaluatePhotoAge('2026-11-28', now).freshness, 'recent');
assert.equal(evaluatePhotoAge('2026-11-27', now).freshness, 'old');
assert.equal(evaluatePhotoAge('2026-11-21', now).freshness, 'old');
assert.equal(evaluatePhotoAge('2026-11-20', now).freshness, 'archived');
assert.equal(evaluatePhotoAge('2026-12-04T23:30:00Z', now).ageDays, 0); // already 5 Dec in Slovakia
assert.equal(evaluatePhotoAge('2026-12-06', now).freshness, 'unknown');
assert.equal(evaluatePhotoAge(null, now).showWarning, true);

assert.equal(addDays('2026-12-31', 1), '2027-01-01');
assert.equal(windChillC(-10, 30), -19.5);
assert.equal(windChillC(15, 30), null);
assert.deepEqual(parseModelDetails(null), []);
assert.equal(parseModelDetails({ models: { gfs_seamless: { wind_max: 12, snow: 'x' } } })[0]?.values.wind_max, 12);

console.log('OK: all domain checks passed.');
