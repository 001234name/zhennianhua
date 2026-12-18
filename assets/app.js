/* 真年化 · 界面逻辑 (app.js)
   依赖 calc.js 暴露的全局 ZNH；数据只写入浏览器 localStorage，不发起任何网络请求。 */
(function () {
  'use strict';

  var ZNH = window.ZNH;
  var STORAGE_KEY = 'znh.plans.v1';
  var MAX_PLANS = 3;
  var VERSION = 'v1.0.1';

  var EXAMPLES = [
    { name: '手机分期 · 示例', principal: 6999, months: 12, mode: 'flat_fee', value: 0.5 },
    { name: '消费贷 · 示例', principal: 7000, months: 12, mode: 'equal_installment', value: 623.5 }
  ];

  var MODE_UI = {
    flat_fee: {
      modeHint: '每期还「本金 ÷ 期数 ＋ 本金 × 月费率」，本金不随还款减少——花呗、信用卡账单分期的常见算法。',
      label: '每期手续费率（月，%）',
      suffix: '%/期',
      placeholder: '0.5',
      hint: '页面写「月费率 0.5%」就填 0.5；每期手续费 ＝ 本金 × 月费率，本金另算。'
    },
    equal_installment: {
      modeHint: '每期还款额固定，其中利息逐月减少——银行消费贷、借呗常见。填账单上的「每期应还」来反算利率。',
      label: '每期还款额（元）',
      suffix: '元/期',
      placeholder: '623.50',
      hint: '账单上「每期应还」的金额（含本金和利息），例如 623.50。'
    },
    interest_first: {
      modeHint: '每月只还利息，最后一期还本金——部分经营贷、网贷常见。填账单上的「每月利息」。',
      label: '每月利息（元）',
      suffix: '元/月',
      placeholder: '35',
      hint: '账单上「每月应还利息」的金额；最后一期另还全部本金。'
    }
  };

  var state = {
    plans: [],
    selectedId: null,
    results: []
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    form: $('planForm'), name: $('planName'), principal: $('principal'), months: $('months'),
    paramLabel: $('paramLabel'), paramValue: $('paramValue'), paramSuffix: $('paramSuffix'),
    paramHint: $('paramHint'), modeHint: $('modeHint'), formError: $('formError'),
    addBtn: $('addBtn'), demoBtn: $('demoBtn'), clearBtn: $('clearBtn'),
    cards: $('cards'), compareWrap: $('compareWrap'), compareTable: $('compareTable'),
    compareFoot: $('compareFoot'), planTabs: $('planTabs'), scheduleTable: $('scheduleTable'), scheduleSummary: $('scheduleSummary'),
    csvBtn: $('csvBtn'), verTag: $('verTag')
  };

  var moneyFmt = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function money(x) { return '¥' + moneyFmt.format(x); }
  function pct(x) { return (x * 100).toFixed(2) + '%'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function currentMode() {
    var checked = els.form.querySelector('input[name="mode"]:checked');
    return checked ? checked.value : 'flat_fee';
  }

  /* ---------- 存取 ---------- */
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ plans: state.plans, selectedId: state.selectedId }));
    } catch (e) { /* 隐私模式下写入失败不影响本次使用 */ }
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
    if (raw === null) {
      state.plans = EXAMPLES.map(function (p) { return Object.assign({ id: uid() }, p); });
      state.selectedId = state.plans[0].id;
      save();
      return;
    }
    try {
      var data = JSON.parse(raw);
      var plans = Array.isArray(data.plans) ? data.plans.slice(0, MAX_PLANS) : [];
      state.plans = plans.filter(function (p) {
        return p && typeof p.name === 'string' && typeof p.mode === 'string';
      }).map(function (p) {
        return {
          id: p.id || uid(),
          name: p.name.slice(0, 20) || '未命名方案',
          principal: Number(p.principal),
          months: Number(p.months),
          mode: p.mode,
          value: Number(p.value)
        };
      });
      state.selectedId = data.selectedId && state.plans.some(function (p) { return p.id === data.selectedId; })
        ? data.selectedId
        : (state.plans[0] ? state.plans[0].id : null);
    } catch (e) {
      state.plans = [];
      state.selectedId = null;
    }
  }

  /* ---------- 表单交互 ---------- */
  function applyModeUi() {
    var mode = currentMode();
    var ui = MODE_UI[mode];
    els.modeHint.textContent = ui.modeHint;
    els.paramLabel.textContent = ui.label;
    els.paramSuffix.textContent = ui.suffix;
    els.paramValue.placeholder = ui.placeholder;
    els.paramHint.textContent = ui.hint;
  }

  function clearError() {
    els.formError.textContent = '';
    [els.principal, els.months, els.paramValue].forEach(function (el) { el.classList.remove('invalid'); });
  }

  function showError(msg) {
    els.formError.textContent = msg;
    var target = els.paramValue;
    if (/本金/.test(msg)) target = els.principal;
    else if (/期数/.test(msg)) target = els.months;
    target.classList.add('invalid');
    target.focus();
  }

  function handleSubmit(e) {
    e.preventDefault();
    clearError();
    if (state.plans.length >= MAX_PLANS) {
      els.formError.textContent = '最多同时对比 ' + MAX_PLANS + ' 个方案，先点卡片右上角的 × 移除一个。';
      return;
    }
    var mode = currentMode();
    var plan = {
      id: uid(),
      name: (els.name.value || '').trim().slice(0, 20) || (ZNH.MODES[mode].short + '方案'),
      principal: Number(els.principal.value),
      months: Number(els.months.value),
      mode: mode,
      value: Number(els.paramValue.value)
    };
    if (els.principal.value === '' || els.months.value === '' || els.paramValue.value === '') {
      showError('请把本金、期数和还款参数都填上');
      return;
    }
    var res = ZNH.solvePlan(plan);
    if (!res.ok) { showError(res.error); return; }

    state.plans.push(plan);
    state.selectedId = plan.id;
    els.name.value = '';
    save();
    render();
    els.paramValue.focus();
  }

  /* ---------- 渲染：卡片 ---------- */
  function levelText(res) {
    if (res.level === 'top') return '高于 24% 参照线';
    if (res.level === 'high') return '高于 12% 参考线';
    return '低于 12% 参考线';
  }

  function cardSub(res) {
    if (res.mode === 'flat_fee') {
      var line2 = res.multiple && res.nominalRate > 0
        ? '真实是它的 <b>' + res.multiple.toFixed(2) + ' 倍</b>'
        : '按 IRR 口径折算';
      return '<span>表面费率（月费率×12）<b>' + pct(res.nominalRate) + '</b></span><span>' + line2 + '</span>';
    }
    if (res.mode === 'equal_installment') {
      return '<span>按每期还款额反算</span><span>每期还 <b>' + money(res.periodPay) + '</b></span>';
    }
    return '<span>每月付息 <b>' + money(res.value) + '</b></span><span>末期还本 <b>' + money(res.principal) + '</b></span>';
  }

  function renderCards() {
    var results = state.results;
    if (!results.length) {
      els.cards.innerHTML = '<div class="empty"><b>还没有方案</b>在左边填一个，或点「恢复示例」看看 6999 元分 12 期到底是多少年化。</div>';
      return;
    }
    var minCost = Math.min.apply(null, results.map(function (r) { return r.totalCost; }));
    var html = results.map(function (res) {
      var p = state.plans.filter(function (x) { return x.id === res.id; })[0];
      if (!p) return '';
      var isBest = results.length > 1 && Math.abs(res.totalCost - minCost) < 0.005;
      var selected = state.selectedId === p.id;
      var width = Math.max(0, Math.min(1, res.annualSimple / ZNH.OLD_LINE)) * 100;
      return '' +
        '<article class="card is-' + res.level + (selected ? ' is-selected' : '') + '" data-id="' + esc(p.id) + '">' +
          (isBest ? '<span class="best-flag">总费用最低</span>' : '') +
          '<div class="card-head">' +
            '<div class="card-title"><h3>' + esc(res.name) + '</h3><span class="mode-chip">' + esc(ZNH.MODES[res.mode].short) + '</span></div>' +
            '<button type="button" class="card-remove" data-remove="' + esc(p.id) + '" aria-label="移除方案 ' + esc(res.name) + '" title="移除">×</button>' +
          '</div>' +
          '<div class="card-rate"><span class="label">真实年化</span><span class="num">' + pct(res.annualSimple).replace('%', '') + '</span><span class="unit">%</span></div>' +
          '<p class="card-sub">' + cardSub(res) + '</p>' +
          '<div class="gauge" aria-hidden="true">' +
            '<div class="gauge-track">' +
              '<div class="gauge-fill" style="width:' + width.toFixed(1) + '%"></div>' +
              '<div class="gauge-tick" style="left:' + (ZNH.RED_LINE / ZNH.OLD_LINE * 100).toFixed(1) + '%"></div>' +
              '<div class="gauge-tick" style="left:99%"></div>' +
            '</div>' +
            '<div class="gauge-scale"><span>0%</span><span>12% 保护上限</span><span>24%</span></div>' +
          '</div>' +
          '<div class="metrics">' +
            '<div class="metric"><span>总费用</span><b>' + money(res.totalCost) + '</b></div>' +
            '<div class="metric"><span>总还款</span><b>' + money(res.totalRepay) + '</b></div>' +
            '<div class="metric"><span>' + (res.mode === 'interest_first' ? '每月还款' : '每期还款') + '</span><b>' + money(res.periodPay) + '</b></div>' +
            '<div class="metric"><span title="有效年化（复利）">有效年化</span><b>' + pct(res.annualEffective) + '</b></div>' +
          '</div>' +
          '<div class="card-level"><span class="level-chip ' + res.level + '">' + levelText(res) + '</span></div>' +
          '<div class="card-foot">' +
            '<button type="button" class="link-btn" data-view="' + esc(p.id) + '">看还款计划 →</button>' +
          '</div>' +
        '</article>';
    }).join('');
    els.cards.innerHTML = html;
  }

  /* ---------- 渲染：对比表 ---------- */
  function renderCompare() {
    var results = state.results;
    if (results.length < 2) {
      els.compareWrap.hidden = true;
      return;
    }
    els.compareWrap.hidden = false;
    var minCost = Math.min.apply(null, results.map(function (r) { return r.totalCost; }));
    var maxRate = Math.max.apply(null, results.map(function (r) { return r.annualSimple; }));
    var minRate = Math.min.apply(null, results.map(function (r) { return r.annualSimple; }));
    var best = results.filter(function (r) { return Math.abs(r.totalCost - minCost) < 0.005; })[0];
    var worst = results.filter(function (r) { return Math.abs(r.annualSimple - maxRate) < 1e-12; })[0];
    var bestRate = results.filter(function (r) { return Math.abs(r.annualSimple - minRate) < 1e-12; })[0];

    function row(label, cells) {
      return '<tr><th scope="row">' + label + '</th>' + cells.join('') + '</tr>';
    }
    var head = '<thead><tr><th>指标</th>' + results.map(function (r) {
      return '<th scope="col">' + esc(r.name) + '</th>';
    }).join('') + '</tr></thead>';

    var body = '<tbody>' +
      row('还款方式', results.map(function (r) { return '<td>' + esc(ZNH.MODES[r.mode].short) + '</td>'; })) +
      row('分期本金', results.map(function (r) { return '<td>' + money(r.principal) + '</td>'; })) +
      row('期数', results.map(function (r) { return '<td>' + r.months + ' 期</td>'; })) +
      row('每期还款', results.map(function (r) { return '<td>' + money(r.periodPay) + '</td>'; })) +
      row('真实年化（单利）', results.map(function (r) {
        var cls = r.level === 'top' ? 'val-bad' : (r.level === 'high' ? 'val-warn' : 'val-ok');
        return '<td class="' + cls + '">' + pct(r.annualSimple) + '</td>';
      })) +
      row('有效年化（复利）', results.map(function (r) { return '<td>' + pct(r.annualEffective) + '</td>'; })) +
      row('总费用', results.map(function (r) {
        return '<td' + (Math.abs(r.totalCost - minCost) < 0.005 ? ' class="is-best"' : '') + '>' + money(r.totalCost) + '</td>';
      })) +
      row('总还款', results.map(function (r) { return '<td>' + money(r.totalRepay) + '</td>'; })) +
      '</tbody>';
    els.compareTable.innerHTML = head + body;

    var diff = (maxRate - minRate) * 100;
    els.compareFoot.textContent = '总费用最低：' + best.name + '（' + money(minCost) + '）；真实年化最低：' +
      bestRate.name + '（' + pct(minRate) + '），最高：' + worst.name + '（' + pct(maxRate) + '），相差 ' +
      diff.toFixed(2) + ' 个百分点。';
  }

  /* ---------- 渲染：还款计划 ---------- */
  function renderSchedule() {
    var results = state.results;
    if (!results.length) {
      els.planTabs.innerHTML = '';
      els.scheduleTable.innerHTML = '<tbody><tr><td style="text-align:center;color:var(--muted);padding:28px 12px">先添加一个方案，这里会逐期列出本金、费用和剩余本金。</td></tr></tbody>';
      els.scheduleSummary.innerHTML = '';
      els.csvBtn.disabled = true;
      return;
    }
    els.csvBtn.disabled = false;
    var current = results.filter(function (r) { return r.id === state.selectedId; })[0] || results[0];
    state.selectedId = current.id;

    els.planTabs.innerHTML = results.map(function (r) {
      var sel = r.id === current.id;
      return '<button type="button" role="tab" class="plan-tab" aria-selected="' + sel + '" data-tab="' + esc(r.id) + '">' + esc(r.name) + '</button>';
    }).join('');

    var rows = current.schedule.map(function (s) {
      return '<tr><td>' + s.k + '</td><td>' + moneyFmt.format(s.payment) + '</td><td>' + moneyFmt.format(s.principal) +
        '</td><td>' + moneyFmt.format(s.cost) + '</td><td>' + moneyFmt.format(s.remaining) + '</td></tr>';
    }).join('');
    els.scheduleTable.innerHTML =
      '<thead><tr><th>期数</th><th>每期还款（元）</th><th>其中本金（元）</th><th>其中费用（元）</th><th>剩余本金（元）</th></tr></thead>' +
      '<tbody>' + rows + '</tbody>';
    els.scheduleSummary.innerHTML =
      '<span>合计还款<b>' + money(current.totalRepay) + '</b></span>' +
      '<span>本金<b>' + money(current.principal) + '</b></span>' +
      '<span>费用<b>' + money(current.totalCost) + '</b></span>' +
      '<span>共<b>' + current.months + '</b>期</span>';
  }

  /* ---------- 渲染入口 ---------- */
  function compute() {
    var results = [];
    state.plans.forEach(function (p) {
      var r = ZNH.solvePlan(p);
      if (r.ok) { r.id = p.id; results.push(r); }
    });
    state.results = results;
    if (results.length && !results.some(function (r) { return r.id === state.selectedId; })) {
      state.selectedId = results[0].id;
    }
  }

  function render() {
    compute();
    els.addBtn.disabled = state.plans.length >= MAX_PLANS;
    els.addBtn.querySelector('.btn-label').textContent = state.plans.length >= MAX_PLANS ? '已满 3 个方案' : '加入对比';
    renderCards();
    renderCompare();
    renderSchedule();
  }

  /* ---------- 事件 ---------- */
  els.form.addEventListener('submit', handleSubmit);

  Array.prototype.forEach.call(els.form.querySelectorAll('input[name="mode"]'), function (radio) {
    radio.addEventListener('change', function () {
      clearError();
      els.paramValue.value = '';
      applyModeUi();
    });
  });

  [els.principal, els.months, els.paramValue].forEach(function (el) {
    el.addEventListener('input', clearError);
  });

  els.cards.addEventListener('click', function (e) {
    var removeBtn = e.target.closest('[data-remove]');
    if (removeBtn) {
      var rid = removeBtn.getAttribute('data-remove');
      state.plans = state.plans.filter(function (p) { return p.id !== rid; });
      save();
      render();
      return;
    }
    var viewBtn = e.target.closest('[data-view]');
    if (viewBtn) {
      state.selectedId = viewBtn.getAttribute('data-view');
      save();
      render();
      $('scheduleTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  els.planTabs.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-tab]');
    if (!tab) return;
    state.selectedId = tab.getAttribute('data-tab');
    save();
    render();
  });

  els.demoBtn.addEventListener('click', function () {
    clearError();
    state.plans = EXAMPLES.map(function (p) { return Object.assign({ id: uid() }, p); });
    state.selectedId = state.plans[0].id;
    save();
    render();
  });

  els.clearBtn.addEventListener('click', function () {
    clearError();
    state.plans = [];
    state.selectedId = null;
    save();
    render();
  });

  els.csvBtn.addEventListener('click', function () {
    var r = state.results.filter(function (x) { return x.id === state.selectedId; })[0];
    if (!r) return;
    var lines = [];
    lines.push('方案,' + r.name.replace(/,/g, '，'));
    lines.push('还款方式,' + ZNH.MODES[r.mode].label);
    lines.push('本金(元),' + r.principal.toFixed(2));
    lines.push('期数(月),' + r.months);
    lines.push('真实年化(单利),' + pct(r.annualSimple));
    lines.push('有效年化(复利),' + pct(r.annualEffective));
    lines.push('总费用(元),' + r.totalCost.toFixed(2));
    lines.push('');
    lines.push('期数,每期还款(元),其中本金(元),其中费用(元),剩余本金(元)');
    r.schedule.forEach(function (s) {
      lines.push([s.k, s.payment.toFixed(2), s.principal.toFixed(2), s.cost.toFixed(2), s.remaining.toFixed(2)].join(','));
    });
    lines.push(['合计', r.totalRepay.toFixed(2), r.principal.toFixed(2), r.totalCost.toFixed(2), '0.00'].join(','));
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '真年化-还款计划-' + r.name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });

  /* ---------- 启动 ---------- */
  els.verTag.textContent = VERSION;
  load();
  applyModeUi();
  render();
})();
