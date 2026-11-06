/*
 * 月供计算器 · 计算内核 v0.1
 * 只支持等额本息：已知年利率（单利）求月供。
 */
(function (root) {
  'use strict';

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
      payment: payment,
      totalPay: totalPay,
      totalInterest: totalPay - principal
    };
  }

  root.ZNH = { solveEqualInstallment: solveEqualInstallment };
})(typeof self !== 'undefined' ? self : this);
