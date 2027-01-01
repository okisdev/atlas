import assert from 'node:assert/strict';
import test from 'node:test';
import { fareFor, type TransitLeg } from '../src/transit-fares.ts';

const effectiveDay = '2026-12-26';
const serviceDay = '2027-01-02';

function leg(
  mode: TransitLeg['mode'],
  line: string,
  km: number,
  board: number,
  alight: number,
  express?: boolean,
): TransitLeg {
  return express === undefined ? { mode, line, km, board, alight } : { mode, line, km, board, alight, express };
}

test('Dec 26 2026 PTC adult card fare table covers all 39 basic distance bands and express differential', () => {
  const expectedBands: readonly [number, number][] = [
    [3.2, 140],
    [4.2, 151],
    [5.2, 162],
    [6.2, 172],
    [7.2, 181],
    [8.2, 188],
    [9.2, 195],
    [10.2, 199],
    [11.2, 203],
    [12.2, 207],
    [13.2, 211],
    [14.2, 215],
    [15.2, 220],
    [16.2, 224],
    [17.2, 228],
    [18.2, 233],
    [19.2, 237],
    [20.2, 240],
    [21.2, 243],
    [22.2, 246],
    [23.2, 249],
    [24.2, 251],
    [25.2, 253],
    [26.2, 255],
    [27.2, 256],
    [28.2, 257],
    [29.2, 258],
    [30.2, 259],
    [31.2, 260],
    [32.2, 261],
    [33.2, 262],
    [34.2, 263],
    [35.2, 264],
    [36.2, 265],
    [37.2, 266],
    [38.2, 267],
    [39.2, 268],
    [40.2, 269],
    [40.3, 270],
  ];

  for (const [km, cents] of expectedBands) {
    assert.equal(fareFor([leg('metro', 'EWL', km, 480, 520)], effectiveDay), cents, `metro ${km} km`);
    assert.equal(fareFor([leg('light-rail', 'BPLRT', km, 480, 520)], effectiveDay), cents, `light-rail ${km} km`);
    assert.equal(fareFor([leg('bus', '10', km, 480, 520)], effectiveDay), cents, `basic bus ${km} km`);
    assert.equal(fareFor([leg('bus', '502', km, 480, 520, true)], effectiveDay), cents + 100, `express bus ${km} km`);
  }

  assert.equal(fareFor([leg('bus', '10', 0.1, 480, 482)], serviceDay), 140);
  assert.equal(fareFor([leg('bus', '10', 3.21, 480, 490)], serviceDay), 151);
  assert.equal(fareFor([leg('metro', 'TEL', 40.21, 480, 560)], serviceDay), 270);
  assert.equal(fareFor([leg('metro', 'TEL', 60.0, 480, 560)], serviceDay), 270);
  assert.equal(fareFor([leg('bus', '502', 60.0, 480, 560, true)], serviceDay), 370);
});

test('cumulative distance transfers combine eligible multimodal legs and handle floating-point boundaries', () => {
  const multimodal = [
    leg('bus', '98', 1.5, 480, 486),
    leg('metro', 'EWL', 6.0, 495, 508),
    leg('light-rail', 'BPLRT', 2.0, 513, 519),
    leg('bus', '98', 1.2, 530, 536),
  ];
  assert.equal(fareFor(multimodal, serviceDay), 203);

  const exactBoundary = [leg('bus', '10', 1.1, 480, 485), leg('metro', 'DTL', 2.1, 490, 497)];
  assert.equal(fareFor(exactBoundary, serviceDay), 140);
});

test('transfer windows enforce 45 min for bus/rail and 15 min for rail-to-rail', () => {
  assert.equal(fareFor([leg('bus', '10', 2.0, 480, 490), leg('bus', '14', 2.0, 535, 545)], serviceDay), 151);
  assert.equal(fareFor([leg('bus', '10', 2.0, 480, 490), leg('bus', '14', 2.0, 536, 545)], serviceDay), 280);

  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 490), leg('bus', '14', 2.0, 535, 545)], serviceDay), 151);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 490), leg('bus', '14', 2.0, 536, 545)], serviceDay), 280);

  assert.equal(fareFor([leg('bus', '14', 2.0, 480, 490), leg('light-rail', 'SKLRT', 2.0, 535, 545)], serviceDay), 151);
  assert.equal(fareFor([leg('bus', '14', 2.0, 480, 490), leg('light-rail', 'SKLRT', 2.0, 536, 545)], serviceDay), 280);

  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 490), leg('metro', 'EWL', 2.0, 490, 500)], serviceDay), 151);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 490), leg('metro', 'DTL', 2.0, 505, 515)], serviceDay), 151);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 490), leg('metro', 'DTL', 2.0, 506, 515)], serviceDay), 280);
  assert.equal(
    fareFor([leg('metro', 'NEL', 2.0, 480, 490), leg('light-rail', 'PGLRT', 2.0, 505, 515)], serviceDay),
    151,
  );
  assert.equal(
    fareFor([leg('metro', 'NEL', 2.0, 480, 490), leg('light-rail', 'PGLRT', 2.0, 506, 515)], serviceDay),
    280,
  );
});

test('journey limits enforce 2-hour first-to-last boarding span and 5 transfers maximum', () => {
  const withinTwoHours = [
    leg('bus', '10', 2.0, 480, 530),
    leg('metro', 'EWL', 5.0, 540, 595),
    leg('bus', '14', 2.0, 600, 610),
  ];
  assert.equal(fareFor(withinTwoHours, serviceDay), 195);

  const pastTwoHours = [
    leg('bus', '10', 2.0, 480, 530),
    leg('metro', 'EWL', 5.0, 540, 595),
    leg('bus', '14', 2.0, 601, 610),
    leg('bus', '16', 1.0, 620, 625),
  ];
  assert.equal(fareFor(pastTwoHours, serviceDay), 181 + 140);

  const fiveTransfers = [
    leg('bus', '10', 1.0, 480, 485),
    leg('bus', '14', 1.0, 490, 495),
    leg('bus', '16', 1.0, 500, 505),
    leg('bus', '36', 1.0, 510, 515),
    leg('bus', '51', 1.0, 520, 525),
    leg('bus', '65', 1.0, 530, 535),
  ];
  assert.equal(fareFor(fiveTransfers, serviceDay), 172);

  const sixTransfers = [...fiveTransfers, leg('bus', '85', 1.0, 540, 545)];
  assert.equal(fareFor(sixTransfers, serviceDay), 172 + 140);
});

test('consecutive same bus service and variants start a new journey while non-consecutive repeats transfer', () => {
  assert.equal(fareFor([leg('bus', '98', 2.0, 480, 490), leg('bus', '98', 2.0, 495, 505)], serviceDay), 280);
  assert.equal(fareFor([leg('bus', '98', 2.0, 480, 490), leg('bus', '98A', 2.0, 495, 505)], serviceDay), 280);
  assert.equal(fareFor([leg('bus', '98a', 2.0, 480, 490), leg('bus', '98B', 2.0, 495, 505)], serviceDay), 280);
  assert.equal(
    fareFor([leg('bus', '12', 2.0, 480, 490), leg('bus', '12e', 2.0, 495, 505, true)], serviceDay),
    140 + 240,
  );

  assert.equal(fareFor([leg('bus', '10', 2.0, 480, 490), leg('bus', '100', 2.0, 495, 505)], serviceDay), 151);
  assert.equal(
    fareFor(
      [leg('bus', '98', 1.5, 480, 485), leg('bus', '14', 1.0, 490, 495), leg('bus', '98', 1.5, 500, 505)],
      serviceDay,
    ),
    151,
  );
});

test('express bus differential applies once per journey containing express service and resets on a new journey', () => {
  assert.equal(fareFor([leg('bus', '10', 3.0, 480, 490), leg('bus', '502', 5.0, 500, 515, true)], serviceDay), 288);
  assert.equal(fareFor([leg('bus', '502', 5.0, 480, 495, true), leg('metro', 'NSL', 3.0, 505, 515)], serviceDay), 288);
  assert.equal(
    fareFor([leg('bus', '502', 4.0, 480, 495, true), leg('bus', '518', 4.0, 505, 520, true)], serviceDay),
    288,
  );
  assert.equal(
    fareFor([leg('bus', '502', 4.0, 480, 495, true), leg('bus', '10', 2.0, 541, 550)], serviceDay),
    251 + 140,
  );
  assert.equal(fareFor([leg('bus', '12e', 3.0, 480, 490)], serviceDay), 140);
});

test('absolute service minutes support transfers crossing midnight without wrapping', () => {
  const lateNight = [leg('metro', 'NSL', 4.0, 1430, 1442), leg('bus', '190', 3.0, 1452, 1462)];
  assert.equal(fareFor(lateNight, serviceDay), 181);
});

test('invalid or incomplete paths return undefined and are never guessed', () => {
  assert.equal(fareFor([], serviceDay), undefined);
  assert.equal(fareFor([leg('bus', '', 2.0, 480, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('bus', '   ', 2.0, 480, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 0, 480, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', -1.5, 480, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', Number.NaN, 480, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', Number.POSITIVE_INFINITY, 480, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, -5, 10)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 480)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 490, 480)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, Number.NaN, 490)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, Number.POSITIVE_INFINITY)], serviceDay), undefined);
  assert.equal(fareFor([leg('metro', 'NSL', 2.0, 480, 490, true)], serviceDay), undefined);
  assert.equal(fareFor([leg('light-rail', 'BPLRT', 2.0, 480, 490, true)], serviceDay), undefined);
  assert.equal(fareFor([leg('bus', '10', 2.0, 480, 495), leg('bus', '14', 2.0, 494, 505)], serviceDay), undefined);
  assert.equal(
    fareFor([{ mode: 'ferry', line: 'F1', km: 2.0, board: 480, alight: 495 } as unknown as TransitLeg], serviceDay),
    undefined,
  );
  assert.equal(
    fareFor(
      [{ mode: 'bus', line: '10', km: 2.0, board: 480, alight: 495, express: 'yes' } as unknown as TransitLeg],
      serviceDay,
    ),
    undefined,
  );
});
