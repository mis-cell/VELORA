import assert from 'node:assert/strict';
import { ALL_SUBMODULES } from '../src/shared/modules.ts';
import { SIDEBAR } from '../src/shared/sidebar.ts';

const items = SIDEBAR.flatMap(group => group.submodules);
assert.equal(new Set(SIDEBAR.map(group => group.code)).size, SIDEBAR.length);
assert.equal(new Set(items.map(item => item.route)).size, ALL_SUBMODULES.length);
assert.deepEqual(items.map(item => item.code).sort(), ALL_SUBMODULES.map(item => item.code).sort());
for (const group of SIDEBAR) {
  assert.ok(group.submodules.length);
  for (const item of group.submodules) {
    const original = ALL_SUBMODULES.find(entry => entry.code === item.code);
    assert.equal(item.parentCode, group.code);
    assert.equal(item.route, original?.route);
    assert.equal(item.isAdminOnly, original?.isAdminOnly);
  }
}
