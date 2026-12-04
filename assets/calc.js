/*
 * 真年化 · 计算内核 (calc.js)
 * 纯函数、零依赖，浏览器与 Node 共用。
 *
 * 口径说明：
 *  - 真实年化（单利口径）= 月 IRR × 12，即央行公告〔2021〕第 3 号要求贷款机构
 *    明示年化利率时采用的口径；
 *  - 有效年化（复利口径）= (1 + 月 IRR)^12 − 1；
 *  - IRR 定义：使「到手本金 = 各期还款按 r 折现之和」成立的月折现率 r。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ZNH = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 一年期 LPR：3.00%（全国银行间同业拆借中心 2026-11-20 公布）
  var LPR_1Y = 0.03;
  var LPR_DATE = '2026-11-20';
  // 民间借贷司法保护上限 = 一年期 LPR × 4
  var RED_LINE = LPR_1Y * 4;
  // 2020-08-20 前旧民间借贷司法解释「两线三区」的上限，仅作横向参照
  var OLD_LINE = 0.24;

  var MODES = {
    flat_fee: { label: '等本等息（分期手续费）', short: '等本等息' },
    equal_installment: { label: '等额本息', short: '等额本息' },
    interest_first: { label: '先息后本', short: '先息后本' }
  };

  function round2(x) {
    return Math.round((x + Number.EPSILON) * 100) / 100;
  }

  /** 等本等息：每期还款 = 本金 / 期数 + 本金 × 月费率 */
  function flatFeePayment(principal, months, monthlyFeeRate) {
    return principal / months + principal * monthlyFeeRate;
  }

  /**
   * 二分法求月 IRR。
   * payments: 第 1..n 期每期还款额数组。总还款不大于本金时返回 0。
   */
  function solveMonthlyIrr(principal, payments) {
    var total = payments.reduce(function (s, p) { return s + p; }, 0);
    if (!(principal > 0) || total <= principal) return 0;
    function npv(r) {
      var pv = 0;
      for (var i = 0; i < payments.length; i++) {
        pv += payments[i] / Math.pow(1 + r, i + 1);
      }
      return pv - principal;
    }
    var lo = 0;
    var hi = 1; // 100%/月 上限，不够再翻倍
    while (npv(hi) > 0 && hi < 1e6) hi *= 2;
    for (var k = 0; k < 240; k++) {
      var mid = (lo + hi) / 2;
      if (npv(mid) > 0) lo = mid; else hi = mid;
      if (hi - lo < 1e-13) break;
    }
    return (lo + hi) / 2;
  }

  /**
   * 校验并计算一个方案。
   * plan: { name, principal, months, mode, value }
   *   mode = flat_fee          → value 为月费率（百分数，如 0.5 表示 0.5%/期）
   *   mode = equal_installment → value 为每期还款额（元）
   *   mode = interest_first    → value 为每月利息（元）
   * 返回 { ok: true, ... } 或 { ok: false, error: '...' }
   */
  function solvePlan(plan) {
    var mode = plan.mode;
    var P = Number(plan.principal);
    var n = Number(plan.months);
    var v = Number(plan.value);

    if (!MODES[mode]) return { ok: false, error: '未知的还款方式' };
    if (!isFinite(P) || P <= 0) return { ok: false, error: '本金需为大于 0 的数字' };
    if (P > 100000000) return { ok: false, error: '本金超出支持范围（最大 1 亿元）' };
    if (!isFinite(n) || n < 1 || Math.floor(n) !== n || n > 120) {
      return { ok: false, error: '期数需为 1–120 的整数（月）' };
    }
    if (!isFinite(v) || v < 0) return { ok: false, error: '请填写不小于 0 的数字' };

    var payments = [];
    var schedule = [];
    var nominalRate = null;
    var monthlyRate = 0;
    var i;

    if (mode === 'flat_fee') {
      if (v > 100) return { ok: false, error: '月费率请填百分数，如 0.5 表示 0.5%/期' };
      monthlyRate = v / 100;
      var c = flatFeePayment(P, n, monthlyRate);
      for (i = 0; i < n; i++) payments.push(c);
      nominalRate = monthlyRate * 12;
    } else if (mode === 'equal_installment') {
      var pay = v;
      if (pay * n <= P) {
        return { ok: false, error: '每期还款额 × 期数 未超过本金，请检查输入' };
      }
      for (i = 0; i < n; i++) payments.push(pay);
    } else if (mode === 'interest_first') {
      for (i = 0; i < n - 1; i++) payments.push(v);
      payments.push(v + P);
    }

    var totalRepay = payments.reduce(function (s, p) { return s + p; }, 0);
    var totalCost = totalRepay - P;
    var r = solveMonthlyIrr(P, payments);
    var annualSimple = r * 12;
    var annualEffective = Math.pow(1 + r, 12) - 1;
    var periodPay = payments[0];

    // 逐期还款计划
    if (mode === 'flat_fee') {
      var perPrincipal = P / n;
      var perFee = P * monthlyRate;
      var remain = P;
      for (i = 1; i <= n; i++) {
        remain = i === n ? 0 : P - perPrincipal * i;
        schedule.push({
          k: i,
          payment: perPrincipal + perFee,
          principal: perPrincipal,
          cost: perFee,
          remaining: remain
        });
      }
    } else if (mode === 'equal_installment') {
      var bal = P;
      for (i = 1; i <= n; i++) {
        var fee = bal * r;
        var prin = periodPay - fee;
        if (i === n) { prin = bal; fee = periodPay - prin; }
        bal = i === n ? 0 : bal - prin;
        schedule.push({ k: i, payment: periodPay, principal: prin, cost: fee, remaining: bal });
      }
    } else {
      var rest = P;
      for (i = 1; i <= n; i++) {
        var isLast = i === n;
        if (isLast) rest = 0;
        schedule.push({
          k: i,
          payment: isLast ? v + P : v,
          principal: isLast ? P : 0,
          cost: v,
          remaining: rest
        });
      }
    }

    var level = 'low';
    if (annualSimple > OLD_LINE) level = 'top';
    else if (annualSimple > RED_LINE + 1e-12) level = 'high';

    return {
      ok: true,
      name: plan.name || MODES[mode].short + '方案',
      mode: mode,
      modeLabel: MODES[mode].label,
      principal: P,
      months: n,
      value: v,
      periodPay: periodPay,
      totalRepay: totalRepay,
      totalCost: totalCost,
      monthlyIrr: r,
      annualSimple: annualSimple,
      annualEffective: annualEffective,
      nominalRate: nominalRate,
      multiple: nominalRate && nominalRate > 0 ? annualSimple / nominalRate : null,
      level: level,
      overRedLine: annualSimple > RED_LINE + 1e-12,
      schedule: schedule
    };
  }

  /** IRR 自检：把求得的月利率代回现金流，PV 应等于本金 */
  function npvResidual(plan, result) {
    if (!result || !result.ok) return NaN;
    var pv = 0;
    for (var i = 0; i < result.schedule.length; i++) {
      pv += result.schedule[i].payment / Math.pow(1 + result.monthlyIrr, i + 1);
    }
    return pv - result.principal;
  }

  return {
    LPR_1Y: LPR_1Y,
    LPR_DATE: LPR_DATE,
    RED_LINE: RED_LINE,
    OLD_LINE: OLD_LINE,
    MODES: MODES,
    round2: round2,
    flatFeePayment: flatFeePayment,
    solveMonthlyIrr: solveMonthlyIrr,
    solvePlan: solvePlan,
    npvResidual: npvResidual
  };
});
