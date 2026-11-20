/*
 * 真年化 · 计算内核 v0.3
 * 修正：真实年化不再用「月费率 × 12」，改为按现金流求月 IRR 再 × 12。
 * 口径：到手本金 = 各期还款按 r 折现之和，r 为月 IRR。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ZNH = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 等本等息：每期还款 = 本金 / 期数 + 本金 × 月费率 */
  function flatFeePayment(principal, months, monthlyFeeRate) {
    return principal / months + principal * monthlyFeeRate;
  }

  /** 二分法求月 IRR；总还款不大于本金时返回 0 */
  function solveMonthlyIrr(principal, payments) {
    var total = payments.reduce(function (s, p) { return s + p; }, 0);
    if (!(principal > 0) || total <= principal) return 0;
    function npv(r) {
      var pv = 0;
      for (var i = 0; i < payments.length; i++) pv += payments[i] / Math.pow(1 + r, i + 1);
      return pv - principal;
    }
    var lo = 0;
    var hi = 1;
    while (npv(hi) > 0 && hi < 1e6) hi *= 2;
    for (var k = 0; k < 240; k++) {
      var mid = (lo + hi) / 2;
      if (npv(mid) > 0) lo = mid; else hi = mid;
      if (hi - lo < 1e-13) break;
    }
    return (lo + hi) / 2;
  }

  function solveFlatFee(principal, months, monthlyFeeRate) {
    if (!(principal > 0)) return { ok: false, error: '请填写大于 0 的分期本金' };
    if (!(months >= 1) || Math.floor(months) !== months) return { ok: false, error: '期数需为正整数（月）' };
    if (!(monthlyFeeRate >= 0)) return { ok: false, error: '月费率不能为负数' };
    var payment = flatFeePayment(principal, months, monthlyFeeRate);
    var payments = [];
    for (var i = 0; i < months; i++) payments.push(payment);
    var r = solveMonthlyIrr(principal, payments);
    var totalPay = payment * months;
    return {
      ok: true,
      mode: 'flat_fee',
      modeLabel: '等本等息',
      payment: payment,
      totalPay: totalPay,
      totalCost: totalPay - principal,
      nominalRate: monthlyFeeRate * 12,
      annualSimple: r * 12,
      annualEffective: Math.pow(1 + r, 12) - 1,
      multiple: monthlyFeeRate > 0 ? (r * 12) / (monthlyFeeRate * 12) : null
    };
  }

  function solveEqualInstallment(principal, months, annualRate) {
    if (!(principal > 0)) return { ok: false, error: '请填写大于 0 的借款本金' };
    if (!(months >= 1) || Math.floor(months) !== months) return { ok: false, error: '期数需为正整数（月）' };
    if (!(annualRate >= 0)) return { ok: false, error: '年利率不能为负数' };
    var r = annualRate / 12;
    var payment;
    if (r === 0) {
      payment = principal / months;
    } else {
      var f = Math.pow(1 + r, months);
      payment = principal * r * f / (f - 1);
    }
    var totalPay = payment * months;
    return {
      ok: true,
      mode: 'equal_installment',
      modeLabel: '等额本息',
      payment: payment,
      totalPay: totalPay,
      totalCost: totalPay - principal,
      nominalRate: null,
      annualSimple: annualRate,
      annualEffective: Math.pow(1 + r, 12) - 1,
      multiple: null
    };
  }

  return {
    flatFeePayment: flatFeePayment,
    solveMonthlyIrr: solveMonthlyIrr,
    solveFlatFee: solveFlatFee,
    solveEqualInstallment: solveEqualInstallment
  };
});
