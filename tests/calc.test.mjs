// 真年化 · 计算内核单元测试（v0.3 起）
// 运行：node tests/calc.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ZNH = require('../assets/calc.js');

let passed = 0;
function check(name, fn) { fn(); passed += 1; console.log('  ✓ ' + name); }
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} 期望 ${expected}，实际 ${actual}`);
}

console.log('真年化 calc.js 单测');

check('等本等息 6999 元 12 期、月费率 0.5%：每期 618.25 元，真实年化 10.90%', () => {
  const r = ZNH.solveFlatFee(6999, 12, 0.005);
  assert.equal(r.ok, true);
  near(r.payment, 618.245, 1e-9);
  near(r.nominalRate * 100, 6, 1e-9);
  near(r.annualSimple * 100, 10.8964, 0.0005, '真实年化');
  near(r.annualEffective * 100, 11.4574, 0.0005, '有效年化');
  near(r.totalCost, 419.94, 0.005);
});

check('真实年化不是「月费率 × 12」：10.90% ≈ 6.00% 的 1.82 倍', () => {
  const r = ZNH.solveFlatFee(6999, 12, 0.005);
  near(r.multiple, 1.816, 0.002);
});

check('IRR 回代：各期还款按求得的月利率折现，现值等于本金', () => {
  const P = 6999, pay = ZNH.flatFeePayment(P, 12, 0.005);
  const payments = Array.from({ length: 12 }, () => pay);
  const r = ZNH.solveMonthlyIrr(P, payments);
  let pv = 0;
  payments.forEach((p, i) => { pv += p / Math.pow(1 + r, i + 1); });
  near(pv, P, 1e-6, '现值');
});

check('等额本息：年利率 7.2%、12 期，月供与总利息正确', () => {
  const r = ZNH.solveEqualInstallment(10000, 12, 0.072);
  near(r.payment, 866.19, 0.01);
  near(r.totalCost, 394.28, 0.01);
});

check('非法输入被拦截', () => {
  assert.equal(ZNH.solveFlatFee(0, 12, 0.005).ok, false);
  assert.equal(ZNH.solveFlatFee(1000, 0, 0.005).ok, false);
  assert.equal(ZNH.solveFlatFee(1000, 12, -0.1).ok, false);
});

console.log(`\n全部通过：${passed} 项`);
