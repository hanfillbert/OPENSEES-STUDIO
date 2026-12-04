// U3: paste from Excel into the interactive database — block paste from a cell, header rows, new joints / frames by coordinates, bulk fill.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = { rename: () => {} }; OS.say = () => {};
require('../src/db.js');
const assert = require('assert'), DB = OS.DB;
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none' }); OS.App = { M, sel: new Set() };
// block paste into Frame (assignment) starting at the 'sec' column of row 0: two rows × (sec, angle)
const cols = DB.TABLES()['Frame (assignment)'].cols, ci = cols.indexOf('sec'), sec2 = M.frameSections[1].name;
let r = DB.applyTSV('Frame (assignment)', `${sec2}\t90\n${sec2}\t45`, { row: 0, col: ci }, M.frames.slice());
assert.deepStrictEqual([r.up, r.add], [2, 0]); assert.strictEqual(M.frames[0].sec, sec2); assert.strictEqual(M.frames[1].angle, 45);
// read-only columns are not written (id, i, j)
const id0 = M.frames[0].id; DB.applyTSV('Frame (assignment)', 'XX\tC\tS', { row: 0, col: cols.indexOf('id') }, M.frames.slice()); assert.strictEqual(M.frames[0].id, id0);
// header paste: frame loads added (table with add())
const nl = M.loads.frame.length; r = DB.applyTSV('Frame Loads', `frame\tpat\tdir\tw\n${M.frames[0].id}\tDead\tGravity\t12,5\n${M.frames[1].id}\tLive\tGravity\t4`);
assert.strictEqual(M.loads.frame.length, nl + 2); assert.strictEqual(M.loads.frame[nl].w, 12.5, 'decimal comma');
// header paste by key: material updated, new material added
r = DB.applyTSV('Material', `name\tfc\n${M.materials.find(m => m.type === 'Concrete').name}\t35\nC40new\t40`); assert.deepStrictEqual([r.up, r.add], [1, 1]); assert(M.materials.some(m => m.name === 'C40new' && m.fc === 40));
// new joints by coordinates, with restraint
const n0 = M.nodes.length; r = DB.applyTSV('Joint', 'x\ty\tz\trestraint\n10\t0\t0\t111111\n10\t0\t4\t000000'); assert.strictEqual(M.nodes.length, n0 + 2); assert.deepStrictEqual(OS.findNode(M, 10, 0, 0).restraint, [1, 1, 1, 1, 1, 1]);
// new frames by end coordinates
const f0 = M.frames.length; r = DB.applyTSV('Frame (assignment)', `xi\tyi\tzi\txj\tyj\tzj\tsec\tkind\n10\t0\t0\t10\t0\t4\t${M.frameSections[0].name}\tColumn\n10\t0\t4\t20\t0\t4\t${sec2}\tBeam`);
assert.strictEqual(M.frames.length, f0 + 2); assert.strictEqual(M.frames[M.frames.length - 1].kind, 'Beam'); assert.strictEqual(M.nodes.length, n0 + 3, 'joint shared, one new');
// bulk fill: set the section of all columns
const colsF = M.frames.filter(f => f.kind === 'Column'), k = DB.fill('Frame (assignment)', colsF, 'sec', sec2); assert.strictEqual(k, colsF.length); assert(colsF.every(f => f.sec === sec2));
// fill on a read-only column writes nothing
assert.strictEqual(DB.fill('Frame (assignment)', colsF, 'L', 3), 0);
console.log('db paste: block, header, joints / frames by coordinates, bulk fill — OK');
