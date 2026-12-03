// Display Units for number inputs: conversion factors and labels (stored values stay in kN, m).
global.window = globalThis; global.localStorage = { v: {}, getItem(k) { return this.v[k] ?? null; }, setItem(k, x) { this.v[k] = x; } };
require('../src/model.js'); const OS = globalThis.OS; OS.h = OS.h || (() => null); OS.$ = () => null; require('../src/tables.js'); require('../src/dialogs.js');
const D = OS.Dlg, assert = require('assert'), near = (a, b) => assert(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), a + ' vs ' + b);
assert.strictEqual(D.unitConv('kN/m'), null);                                  // default kN, m: nothing converted
OS.Tables.setUnit('N, mm');
let c = D.unitConv('kN/m'); near(c.k, 1); assert.strictEqual(c.txt, 'N/mm');      // 1 kN/m = 1 N/mm
c = D.unitConv('kN/m²'); near(c.k, 1e-3); assert.strictEqual(c.txt, 'N/mm²');    // 1 kN/m² = 0.001 N/mm²
c = D.unitConv('m (default 0)'); near(c.k, 1000); assert.strictEqual(c.txt, 'mm (default 0)');
c = D.unitConv('kN·m'); near(c.k, 1e6); assert.strictEqual(c.txt, 'N·mm');
assert.strictEqual(D.unitConv('mm'), null); assert.strictEqual(D.unitConv('MPa'), null); assert.strictEqual(D.unitConv('min (default 10)'), null);
OS.Tables.setUnit('tonf, m'); c = D.unitConv('kN'); near(c.k, 0.1019716); assert.strictEqual(c.txt, 'tonf');
console.log('Display units for inputs OK');
