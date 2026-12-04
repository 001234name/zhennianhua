// 真年化 · 计算内核单元测试（node tests/calc.test.mjs）
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ZNH = require('../assets/calc.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('  ✓ ' + name);
}
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} 期望 ${expected}，实际 ${actual}`);
}

console.log('真年化 calc.js 单测');

check('等本等息每期还款额 = 本金/期数 + 本金×月费率', () => {
  near(ZNH.flatFeePayment(6999, 12, 0.005), 618.245, 1e-9);
});

check('等本等息 6999 元 12 期 月费率 0.5%：真实年化 10.90%，总费用 419.94 元', () => {
  const r = ZNH.solvePlan({ name: '手机分期', principal: 6999, months: 12, mode: 'flat_fee', value: 0.5 });
  assert.equal(r.ok, true);
  near(r.annualSimple * 100, 10.8964, 0.0005);
  near(r.annualEffective * 100, 11.4574, 0.0005);
  near(r.totalCost, 419.94, 0.005);
  near(r.totalRepay, 7418.94, 0.005);
  near(r.nominalRate * 100, 6, 1e-9);
  near(r.multiple, 10.8964 / 6, 0.001);
  assert.equal(r.level, 'low');
});

check('等额本息 7000 元 12 期 每期 623.50 元：真实年化 12.48%，越过 12% 参考线', () => {
  const r = ZNH.solvePlan({ principal: 7000, months: 12, mode: 'equal_installment', value: 623.5 });
  assert.equal(r.ok, true);
  near(r.annualSimple * 100, 12.4756, 0.0005);
  near(r.annualEffective * 100, 13.2143, 0.0005);
  assert.equal(r.overRedLine, true);
  assert.equal(r.level, 'high');
  assert.equal(r.nominalRate, null);
});

check('先息后本 7000 元 12 期 每月利息 35 元：真实年化 6.00%', () => {
  const r = ZNH.solvePlan({ principal: 7000, months: 12, mode: 'interest_first', value: 35 });
  assert.equal(r.ok, true);
  near(r.annualSimple * 100, 6.0, 1e-6);
  near(r.totalCost, 420, 1e-6);
  near(r.schedule[11].payment, 7035, 1e-6);
  near(r.schedule[11].remaining, 0, 1e-9);
});

check('等本等息 12000 元 24 期 月费率 0.6%：真实年化 13.27%', () => {
  const r = ZNH.solvePlan({ principal: 12000, months: 24, mode: 'flat_fee', value: 0.6 });
  near(r.annualSimple * 100, 13.2656, 0.0005);
  assert.equal(r.level, 'high');
});

check('真实年化超过 24% 时标记为 top', () => {
  const r = ZNH.solvePlan({ principal: 10000, months: 12, mode: 'flat_fee', value: 1.2 });
  assert.equal(r.level, 'top');
});

check('IRR 回代：各期还款按求得的月利率折现，现值等于本金', () => {
  const plans = [
    { principal: 6999, months: 12, mode: 'flat_fee', value: 0.5 },
    { principal: 7000, months: 12, mode: 'equal_installment', value: 623.5 },
    { principal: 7000, months: 12, mode: 'interest_first', value: 35 },
    { principal: 50000, months: 36, mode: 'flat_fee', value: 0.35 }
  ];
  for (const p of plans) {
    const r = ZNH.solvePlan(p);
    assert.ok(Math.abs(ZNH.npvResidual(p, r)) < 1e-6, 'NPV 残差过大: ' + ZNH.npvResidual(p, r));
  }
});

check('还款计划合计与总还款一致，末期剩余本金为 0', () => {
  const plans = [
    { principal: 6999, months: 12, mode: 'flat_fee', value: 0.5 },
    { principal: 7000, months: 12, mode: 'equal_installment', value: 623.5 },
    { principal: 7000, months: 12, mode: 'interest_first', value: 35 }
  ];
  for (const p of plans) {
    const r = ZNH.solvePlan(p);
    assert.equal(r.schedule.length, p.months);
    const sum = r.schedule.reduce((s, row) => s + row.payment, 0);
    near(sum, r.totalRepay, 1e-6, '计划合计');
    near(r.schedule[r.schedule.length - 1].remaining, 0, 1e-9, '末期剩余本金');
  }
});

check('「月费率 × 12」会低估真实年化：10.90% > 6.00%', () => {
  const r = ZNH.solvePlan({ principal: 6999, months: 12, mode: 'flat_fee', value: 0.5 });
  assert.ok(r.annualSimple > r.nominalRate * 1.8);
});

check('非法输入被拦截并给出可读提示', () => {
  assert.equal(ZNH.solvePlan({ principal: 0, months: 12, mode: 'flat_fee', value: 0.5 }).ok, false);
  assert.equal(ZNH.solvePlan({ principal: 1000, months: 0, mode: 'flat_fee', value: 0.5 }).ok, false);
  assert.equal(ZNH.solvePlan({ principal: 1000, months: 1.5, mode: 'flat_fee', value: 0.5 }).ok, false);
  assert.equal(ZNH.solvePlan({ principal: 1000, months: 12, mode: 'flat_fee', value: -1 }).ok, false);
  assert.equal(ZNH.solvePlan({ principal: 1000, months: 12, mode: 'equal_installment', value: 50 }).ok, false);
  assert.equal(ZNH.solvePlan({ principal: 1000, months: 12, mode: 'wat', value: 1 }).ok, false);
});

console.log(`\n全部通过：${passed} 项`);
