/*
 * 真年化 · 计算内核 v0.2
 * 新增等本等息（分期手续费）：每期还款 = 本金/期数 + 本金×月费率。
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
      mode: 'equal_installment',
      modeLabel: '等额本息',
      payment: payment,
      totalPay: totalPay,
      totalCost: totalPay - principal
    };
  }

  /**
   * 等本等息：每期手续费按原本金收，本金每期等额归还。
   * monthlyFeeRate 为小数，如 0.005 表示月费率 0.5%。
   */
  function solveFlatFee(principal, months, monthlyFeeRate) {
    if (!(principal > 0)) return { ok: false, error: '请填写大于 0 的分期本金' };
    if (!(months >= 1) || Math.floor(months) !== months) return { ok: false, error: '期数需为正整数（月）' };
    if (!(monthlyFeeRate >= 0)) return { ok: false, error: '月费率不能为负数' };
    var payment = principal / months + principal * monthlyFeeRate;
    var totalPay = payment * months;
    var totalFee = principal * monthlyFeeRate * months;
    return {
      ok: true,
      mode: 'flat_fee',
      modeLabel: '等本等息',
      payment: payment,
      totalPay: totalPay,
      totalCost: totalFee,
      monthlyFeeRate: monthlyFeeRate,
      annualNominal: monthlyFeeRate * 12
    };
  }

  root.ZNH = {
    solveEqualInstallment: solveEqualInstallment,
    solveFlatFee: solveFlatFee
  };
})(typeof self !== 'undefined' ? self : this);
