// Command Inspector: dependency closure of an element in a traced command list (no OpenSees needed).
global.window = globalThis; require('../src/model.js'); const OS = globalThis.OS; OS.h = OS.h || (() => null); require('../src/inspect.js');
const I = OS.Inspect, assert = require('assert');
const cmds = [['model', ['basic', '-ndm', 3, '-ndf', 6]], ['node', [1, 0, 0, 0]], ['node', [2, 0, 0, 4]], ['node', [3, 6, 0, 4]], ['fix', [1, 1, 1, 1, 1, 1, 1]],
  ['uniaxialMaterial', ['Concrete02', 1, -30, -0.002, -6, -0.0035, 0.1, 3, 1500]], ['uniaxialMaterial', ['Multiplier', 2, 1, 1000]], ['uniaxialMaterial', ['Steel02', 3, 420000, 2e8, 0.01, 18, 0.925, 0.15]],
  ['uniaxialMaterial', ['Elastic', 9, 1]], ['section', ['Fiber', 1, '-GJ', 1e4]], ['patch', ['rect', 2, 10, 10, -0.2, -0.2, 0.2, 0.2]], ['fiber', [0.15, 0.15, 3e-4, 3]],
  ['geomTransf', ['PDelta', 1, 1, 0, 0]], ['beamIntegration', ['Lobatto', 1, 1, 5]], ['element', ['forceBeamColumn', 1, 1, 2, 1, 1, '-iter', 30, 1e-12]],
  ['geomTransf', ['Linear', 2, 0, 0, 1]], ['element', ['elasticBeamColumn', 2, 2, 3, 0.1, 2e7, 8e6, 1e-3, 1e-3, 1e-3, 2]], ['mass', [2, 1, 1, 0, 0, 0, 0]], ['rigidDiaphragm', [3, 2, 3]]];
const X = I.index(cmds);
const got = I.closure(cmds, X, [1], []).map(i => cmds[i][0] + (cmds[i][1][0] === 'Elastic' ? '!' : ''));
assert.deepStrictEqual(got, ['node', 'node', 'fix', 'uniaxialMaterial', 'uniaxialMaterial', 'uniaxialMaterial', 'section', 'patch', 'fiber', 'geomTransf', 'beamIntegration', 'element', 'mass']);
const g2 = I.closure(cmds, X, [2], []); assert(g2.includes(15) && g2.includes(16) && !g2.includes(14), g2);   // its own transformation, not element 1
const g3 = I.closure(cmds, X, [], [3]); assert(g3.includes(18) && g3.includes(3), g3);                         // joint 3 → node + diaphragm
assert.strictEqual(I.tcl(cmds[10]), 'patch rect 2 10 10 -0.2 -0.2 0.2 0.2');
console.log('Inspector closure OK');
