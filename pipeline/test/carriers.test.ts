import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { networkCodeChanges } from '../src/refresh/carriers.ts';
import { loadSource } from '../src/load.ts';
import { data } from '../src/paths.ts';

const bulletin = (rows) => `
Annex to ITU Operational Bulletin No. 1280 - 15.XI.2023
                    (Amendment No. 23)

Country/Geographical area         MCC+MNC          Operator/Network
${rows}
____________
MCC: Mobile Country Code
List of ITU Carrier Codes
                 999 99   Not a network code
`;

test('a bulletin yields the codes it adds, withdraws and renames', () => {
  assert.deepEqual(
    networkCodeChanges(
      bulletin(`Greece      SUP
                                  202 17         NOVA M.A.E.
Greece      ADD
                                  202 18         HELLENIC NAVY
Mexico LIR
334 050         AT&T COMERCIALIZACION MOVIL`),
    ),
    [
      { action: 'SUP', territory: 'Greece', plmn: '20217', name: 'NOVA M.A.E.' },
      { action: 'ADD', territory: 'Greece', plmn: '20218', name: 'HELLENIC NAVY' },
      { action: 'LIR', territory: 'Mexico', plmn: '334050', name: 'AT&T COMERCIALIZACION MOVIL' },
    ],
  );
});

test('a name that wraps around its code keeps the code', () => {
  assert.deepEqual(
    networkCodeChanges(
      bulletin(`Germany ADD
                                 Bundesamt für Ausrüstung
                      262 13
                                 Bundeswehr`),
    ).map(({ plmn }) => plmn),
    ['26213'],
  );
});

test('a bulletin without an amendment to the list changes nothing', () => {
  assert.deepEqual(networkCodeChanges('Sweden ADD\n 240 25  Example'), []);
});

test('what is left out has a reason and is not published', () => {
  const { carriers, airports } = loadSource(data).subjects;
  const unlisted = JSON.parse(readFileSync(join(data, 'review/unlisted.json'), 'utf8'));
  const published = {
    plmns: new Set(carriers.flatMap(({ plmns }) => plmns)),
    asns: new Set(carriers.flatMap(({ asns }) => asns.map(String))),
    airports: new Set(airports.map(({ iata }) => iata)),
  };
  assert.deepEqual(Object.keys(unlisted), ['plmns', 'asns', 'airports']);
  for (const [kind, entries] of Object.entries<Record<string, string>>(unlisted)) {
    for (const [code, reason] of Object.entries(entries)) {
      assert.match(code, kind === 'airports' ? /^[A-Z]{3}$/ : /^\d+$/);
      assert.ok(typeof reason === 'string' && reason.trim(), code);
      assert.ok(!published[kind].has(code), `${code} is published`);
    }
  }
});
