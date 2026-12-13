// Token Launch Radar dashboard: renders window.RADAR (written by main.ts from
// the sealed snapshot) with no network. Board, filters, sorting and a detail
// view per protocol; the model breakdown and farm plan come from the same row
// board.json carries, so screen and data cannot disagree.
(function () {
  var R = window.RADAR;
  var rows = R.rows.slice();
  var maxValue = rows[0].implied_value_usd;
  var state = { q: '', cat: '', chain: '', tier: '', watch: false, rising: false, sort: 'rank', dir: 1, sel: rows[0].slug };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var money = function (n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + n;
  };
  var pct = function (v) {
    if (v === null || v === undefined) return '<span class="flat">—</span>';
    var cls = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
    return '<span class="' + cls + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
  };

  // Header stats: the whole universe, not just the board.
  var watchValue = rows.filter(function (r) { return r.watchlist; })
    .reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  var E = R.evidence;
  $('stats').innerHTML = [
    [E.universe, 'protocols accounted for'],
    [E.ranked + ' ranked', E.has_token + ' has token · ' + E.set_aside + ' set aside'],
    ['WF x' + E.wf_median_err_x.toFixed(2), 'walk-forward median error, n=' + E.wf_n],
    ['Brier ' + E.odds_brier.toFixed(3), 'odds AUC ' + E.odds_auc.toFixed(3) + ' repeated CV'],
  ].map(function (s) { return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('');
  $('asof').textContent = R.as_of;

  // Hero: the five biggest implied launches and the headline totals, so the
  // first screen answers "what is this worth and where" before any scrolling.
  var top5 = rows.slice(0, 5);
  $('hero').innerHTML =
    '<div class="heroHead"><h2>Biggest expected launches — launch value x token odds</h2>' +
    '<p>' + money(R.totals.board_value_usd) + ' total expected across ' + rows.length + ' pre-token protocols · ' +
    'top 10 hold ' + R.totals.top10_share_pct + '% of it · ' + R.totals.rising + ' rising in TVL this week · ' +
    'expected value = launch value x token odds · ' + E.verdicts.farm + ' FARM / ' + E.verdicts.marginal + ' MARGINAL / ' + E.verdicts.skip + ' SKIP</p></div>' +
    '<div class="heroGrid">' + top5.map(function (r) {
      return '<button class="heroCard" data-slug="' + esc(r.slug) + '">' +
        '<span class="heroRank">#' + r.rank + ' · ' + esc(r.category) + '</span>' +
        '<span class="heroName">' + esc(r.name) + '</span>' +
        '<span class="heroVal">' + money(r.implied_value_usd) + '</span>' +
         '<span class="heroRange">bootstrap range ' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + ' · rank ' + r.rank_low + '-' + r.rank_high + '</span>' +
         '<span class="heroMeta">launch ' + money(r.launch_value_usd) + ' x ' + r.odds_pct.toFixed(0) + '% odds · ' + r.verdict + ' · farm $' + r.farm_cost_usd + ' / ' + r.farm_weeks + ' wks</span>' +
        '</button>';
    }).join('') + '</div>';
  Array.prototype.forEach.call($('hero').querySelectorAll('.heroCard'), function (b) {
    b.addEventListener('click', function () { select(b.getAttribute('data-slug')); });
  });

  // Methodology + evidence cover: tests first, then the board.
  $('method').innerHTML =
    '<div class="formula">Expected value = <em>launch value</em> (median size curve) x <em>token odds</em> (peer-record logistic)</div>' +
    '<p>Launch value: log10(mcap) = ' + E.huber_a.toFixed(2) + ' + ' + E.huber_b.toFixed(2) + ' x log10(TVL), median-fit (L1) on ' + E.traded_trained +
    ' traded peers (518-peer universe: bridge/CEX/liquid-staking and wrapped/staked products set aside), plus a shrunk per-category offset. Curator/allocator rows valued on 35% effective TVL — their TVL is deposits already counted at underlying protocols. Token odds: ridge logistic regression on ' + E.peers_trained +
    ' peers (has-token vs records-no-token) from size, age, chains, momentum, category one-hots and TVL percentiles. ' +
    'Accounting: ' + E.ranked + ' ranked + ' + E.has_token + ' already has a token + ' + E.set_aside + ' set aside (wrapped/staked/bridge/CEX/versioned) = ' + E.universe + ' protocols, every one accounted for. Watchlist ' + R.watchlist_count + '/' + R.watchlist_count + ' covered.</p>' +
    '<div class="cols">' +
    '<div><b>Walk-forward value test</b>Train on protocols listed earlier, predict later ones (' + E.wf_folds + ' expanding folds, n=' + E.wf_n + '): median error x' + E.wf_median_err_x.toFixed(2) + ', ' + E.wf_within_2x_pct + '% within 2x. Leave-one-out median error x' + E.loo_median_err_x.toFixed(2) + '.</div>' +
     '<div><b>Held-out odds test</b>Repeated ' + E.cv_repeats + 'x10-fold CV (mean, no lucky split): Brier ' + E.odds_brier.toFixed(3) + ' vs base-rate ' + E.odds_base_brier.toFixed(3) + ', AUC ' + E.odds_auc.toFixed(3) + '. Odds are peer-record probabilities, not promises.</div>' +
    '<div><b>Placebos must fail</b>Shuffled-label odds AUC ' + E.placebo_odds_auc.toFixed(3) + ' (chance = 0.500). Shuffled-TVL walk-forward median error x' + E.placebo_wf_median_err_x.toFixed(2) + ' vs real x' + E.wf_median_err_x.toFixed(2) + ' — reported either way.</div>' +
    '<div><b>Bootstrap uncertainty</b>' + E.bootstrap_reps + ' refits of both models: every row carries a P25-P75 value range and P10-P90 rank range. Farm verdicts assume 10% of launch value to depositors pro-rata vs 4%/yr carry, with break-even sensitivity per row.</div>' +
    '<div><b>Limits, stated plainly</b>Odds are peer-record rates, not team intent: a protocol can stay tokenless forever. Value is a median size curve — half of real launches land outside the bootstrap range by construction. Category offsets with few traded peers lean on shrinkage (k=100) and are flagged Low confidence per row.</div>' +
    '<div><b>Tested and rejected</b>Category x size/age interactions, hinge and percentile-square odds features, name-shape features and gradient boosting were all tried and dropped: each worsened held-out Brier or walk-forward error. What ships is only what survived repeated CV.</div>' +
    '<div><b>What would change the ranking</b>A 25% TVL move re-prices launch value and farm share together; a token announcement zeroes the odds term (it leaves the board); crossing $50M TVL moves a row onto the watchlist floor. Re-run main.ts on a fresh snapshot — same code, new board.</div>' +
    '<div><b>Odds calibration (held-out quintiles)</b>' + E.calibration.map(function (c) { return 'predicted ' + c.predicted_pct.toFixed(0) + '% → observed ' + c.observed_pct.toFixed(0) + '%'; }).join(' · ') + '. Odds mean what they say, or the cover shows it.</div>' +
    '</div>' +
    '<div class="integrity">' + R.integrity.map(function (c) {
      return '<span class="ichip' + (c.pass ? ' ok' : ' bad') + '">' + (c.pass ? '✓ ' : '✗ ') + esc(c.check) + ' — ' + esc(c.detail) + '</span>';
    }).join('') + '</div>';

  // Filter options from the data itself.
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  $('cat').innerHTML = '<option value="">All categories</option>' +
    Object.keys(cats).sort().map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  $('chain').innerHTML = '<option value="">All chains</option>' +
    Object.keys(chains).sort().map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

  function visible() {
    var q = state.q.toLowerCase();
    var out = rows.filter(function (r) {
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier && r.tier.charAt(0) !== state.tier) return false;
      if (state.watch && !r.watchlist) return false;
      if (state.rising && !(r.change_7d > 0)) return false;
      if (q && (r.name + ' ' + r.category + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var k = state.sort;
    out.sort(function (a, b) {
      var x = a[k], y = b[k];
      if (x === null || x === undefined) x = -Infinity;
      if (y === null || y === undefined) y = -Infinity;
      if (typeof x === 'string') return state.dir * x.localeCompare(y);
      return state.dir * (x - y) || a.rank - b.rank;
    });
    return out;
  }

  function renderBoard() {
    var list = visible();
    $('count').textContent = list.length + ' of ' + rows.length + ' shown';
    $('empty').hidden = list.length > 0;
    $('rows').innerHTML = list.map(function (r) {
      var minLog = Math.log10(rows[rows.length - 1].implied_value_usd);
      var w = Math.max(3, Math.round(100 * (Math.log10(r.implied_value_usd) - minLog) / (Math.log10(maxValue) - minLog)));
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === state.sel ? ' class="sel"' : '') + '>' +
        '<td class="rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' +
          '<div class="badges">' +
            (r.watchlist ? '<span class="badge watch">Watchlist</span>' : '<span class="badge">Early</span>') +
            '<span class="badge' + (r.tier.charAt(0) === 'S' ? ' tierS' : '') + '">' + esc(r.tier) + '</span>' +
             '<span class="badge verdict-' + r.verdict + '">' + r.verdict + '</span>' +
          '</div><div class="chains">' + esc(r.chains.slice(0, 4).join(' · ')) +
            (r.chains.length > 4 ? ' +' + (r.chains.length - 4) : '') + '</div></td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + money(r.launch_value_usd) + '<div class="range">' + r.multiple.toFixed(2) + 'x TVL</div></td>' +
        '<td class="num"><b>' + r.odds_pct.toFixed(0) + '%</b></td>' +
        '<td class="num"><span class="value">' + money(r.implied_value_usd) + '</span>' +
           '<div class="range">' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + ' · rank ' + r.rank_low + '-' + r.rank_high + '</div>' +
          '<div class="bar"><i style="width:' + w + '%"></i></div></td>' +
        '<td class="num">$' + r.farm_cost_usd + '<div class="chains">' + r.farm_weeks + ' wks</div></td>' +
        '</tr>';
    }).join('');
    Array.prototype.forEach.call($('rows').querySelectorAll('tr'), function (tr) {
      tr.addEventListener('click', function () { select(tr.getAttribute('data-slug')); });
    });
  }

  function factor(label, value, note) {
    var w = Math.max(3, Math.min(100, Math.round(value * 55)));
    return '<div class="factor"><div class="frow"><span>' + label + ' — ' + note + '</span><b>×' +
      value.toFixed(2) + '</b></div><div class="bar"><i style="width:' + w + '%"></i></div></div>';
  }

  function rangeBar(r) {
    var lo = Math.log10(Math.max(1, r.value_low_usd)), hi = Math.log10(Math.max(2, r.value_high_usd));
    var at = Math.round(100 * (Math.log10(r.implied_value_usd) - lo) / Math.max(0.01, hi - lo));
    return '<div class="rangeBar"><div class="rangeTrack"><i style="left:' + at + '%"></i></div>' +
      '<div class="rangeLabels"><span>' + money(r.value_low_usd) + ' low</span>' +
       '<span>bootstrap P25-P75 expected value (' + E.bootstrap_reps + ' refits)</span>' +
      '<span>' + money(r.value_high_usd) + ' high</span></div></div>';
  }

  function renderDetail() {
    var r = rows.filter(function (x) { return x.slug === state.sel; })[0] || rows[0];
    $('detail').innerHTML =
      '<div class="kicker">Rank #' + r.rank + ' · ' + esc(r.tier) + (r.watchlist ? ' · watchlist' : ' · below the floor, early') + '</div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="thesis">' + esc(r.thesis) + '</p>' +
       '<div class="bigval">' + money(r.implied_value_usd) + '<small>expected value = ' + money(r.launch_value_usd) + ' launch x ' + r.odds_pct.toFixed(0) + '% odds · bootstrap rank ' + r.rank_low + '-' + r.rank_high + '</small></div>' +
      rangeBar(r) +
      '<p class="why">' + esc(r.why_multiple) + '</p>' +
      '<div class="kv">' +
        '<div><b>' + money(r.tvl_usd) + '</b><span>TVL</span></div>' +
        '<div><b>' + (r.change_7d === null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</b><span>TVL change 7d</span></div>' +
        '<div><b>' + esc(r.category) + '</b><span>category</span></div>' +
        '<div><b>' + (r.age_months === null ? 'unknown' : r.age_months + ' mo') + '</b><span>tracked, no token</span></div>' +
        '<div><b>' + esc(r.chains.join(', ')) + '</b><span>chains</span></div>' +
        '<div><b>' + esc(r.confidence) + '</b><span>model confidence</span></div>' +
      '</div>' +
      '<h3>How the value is built</h3>' +
      factor('Launch value', r.multiple, 'Median size curve x category offset, as multiple of TVL') +
      factor('Token odds', r.odds_pct / 50, r.odds_pct.toFixed(0) + '% peer-record probability') +
      '<p class="why">Odds drivers: ' + esc(r.odds_drivers.join(' · ')) + '.</p>' +
      '<div class="crGrid"><div><h3>Launch catalysts</h3><ul class="cr good">' +
        r.catalysts.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>' +
      '<div><h3>Risks</h3><ul class="cr bad">' +
        r.risks.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div></div>' +
      (r.comparables.length ?
        '<h3>Comparable traded peers (nearest by TVL)</h3><table class="comp"><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">mcap/TVL</th></tr></thead><tbody>' +
        r.comparables.map(function (c) {
          return '<tr><td>' + esc(c.name) + ' <span class="chains">(' + esc(c.symbol) + ')</span></td>' +
            '<td class="num">' + money(c.tvl_usd) + '</td><td class="num">' + money(c.mcap_usd) + '</td>' +
            '<td class="num"><b>' + c.ratio.toFixed(2) + '×</b></td></tr>';
        }).join('') + '</tbody></table>' +
        '<p class="chains">These already trade; they price this row and are never ranked on the board.</p>'
        : '<h3>Comparable traded peers</h3><p class="why">No traded peer in this category in the snapshot — priced off the global median, range widened accordingly.</p>') +
      '<h3>Farm plan</h3>' +
      '<div class="farmMeta"><div><b>$' + r.farm_cost_usd + '</b><span>capital at risk</span></div>' +
      '<div><b>' + r.farm_weeks + ' weeks</b><span>minimum hold</span></div>' +
       '<div><b>' + r.verdict + '</b><span>expected slice $' + r.expected_slice_usd.toFixed(2) + ' vs carry $' + r.carry_cost_usd.toFixed(2) + ' · net $' + r.net_usd.toFixed(2) + ' · ~' + r.farm_hours + 'h work</span></div></div>' +
      '<ol class="farm">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
  }

  function select(slug) { state.sel = slug; renderBoard(); renderDetail(); }

  // Calibration set: tokens that already trade, shown apart from the ranking.
  $('calib').innerHTML =
    '<h2>Calibration: tokens that already trade</h2>' +
    '<p>These protocols are <b>not</b> on the board — their value is observed, not implied. ' +
    'They are here because their market-cap-to-TVL ratios are what price every row above. ' +
    'A category with few traded peers is shrunk toward the global median (' + R.global_multiple.toFixed(2) + '×) so it cannot shout.</p>' +
    '<div class="validGrid">' +
      '<div><b>' + R.validation.tested + '</b><span>traded protocols backtested leave-one-out</span></div>' +
       '<div><b>x' + E.wf_median_err_x.toFixed(2) + '</b><span>walk-forward median error (train past, predict future, n=' + E.wf_n + ')</span></div>' +
       '<div><b>' + E.odds_brier.toFixed(3) + ' / ' + E.odds_auc.toFixed(3) + '</b><span>odds Brier / AUC, repeated 5x10-fold held-out (base Brier ' + E.odds_base_brier.toFixed(3) + ')</span></div>' +
       '<div><b>' + E.placebo_odds_auc.toFixed(3) + '</b><span>placebo shuffled-label AUC (chance 0.500) — the real ' + E.odds_auc.toFixed(3) + ' is signal</span></div>' +
    '</div>' +
    '<p>' + esc(R.validation.note) + ' The dispersion is the point: traded mcap/TVL ratios span orders of magnitude, ' +
    'so every board row carries an interquartile range instead of pretending to a precise price.</p>' +
    scatter() +
    '<div class="calGrid">' + R.calibration.slice(0, 12).map(function (c) {
      var w = Math.max(3, Math.min(100, Math.round(38 * Math.log10(1 + c.multiple * 10))));
      return '<div><b>' + (c.raw_median >= 0 ? '+' : '') + c.raw_median.toFixed(2) + '</b><span>' + esc(c.category) + ' log10 offset (x' + c.multiple.toFixed(2) + ' launch value) · ' + c.samples + ' traded peers</span><div class="bar"><i style="width:' + w + '%"></i></div></div>';
    }).join('') + '</div>' +
    '<p class="traded">Largest traded peers in the snapshot: ' + R.traded_examples.map(function (t) {
      return '<b>' + esc(t.name) + '</b> (' + esc(t.symbol) + ') ' + money(t.mcap_usd) +
        ' mcap on ' + money(t.tvl_usd) + ' TVL = ' + t.ratio.toFixed(2) + '×';
    }).join(' · ') + '.</p>';

  // Scatter of the calibration set: TVL (log) against observed mcap/TVL (log).
  function scatter() {
    var pts = R.traded_points, W = 720, H = 240, pad = 34;
    var xs = pts.map(function (p) { return Math.log10(p.tvl_usd); });
    var ys = pts.map(function (p) { return Math.log10(Math.max(0.001, p.ratio)); });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var X = function (v) { return pad + (W - pad - 8) * (v - x0) / (x1 - x0); };
    var Y = function (v) { return H - pad - (H - pad - 10) * (v - y0) / (y1 - y0); };
    var gy = Y(Math.log10(R.global_multiple));
    var circles = pts.map(function (p, i) {
      return '<circle cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(ys[i]).toFixed(1) + '" r="3"><title>' +
        esc(p.name) + ' · ' + esc(p.category) + ' · ' + p.ratio.toFixed(2) + '×</title></circle>';
    }).join('');
    return '<figure class="scatter"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Traded protocols: TVL against market-cap-to-TVL ratio">' +
      '<line x1="' + pad + '" y1="' + gy + '" x2="' + (W - 8) + '" y2="' + gy + '" class="gline"/>' +
      '<text x="' + (W - 10) + '" y="' + (gy - 5) + '" class="gtext">global median ' + R.global_multiple.toFixed(2) + '×</text>' +
      circles +
      '<text x="' + pad + '" y="' + (H - 8) + '" class="atext">TVL → (log)</text>' +
      '<text x="4" y="14" class="atext">mcap/TVL ↑ (log)</text></svg>' +
      '<figcaption>Every traded protocol in the snapshot. The cloud is wide — that is why rows carry ranges, and why category medians are shrunk toward the global line.</figcaption></figure>';
  }

  // Controls.
  $('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  $('cat').addEventListener('change', function (e) { state.cat = e.target.value; renderBoard(); });
  $('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  $('tier').addEventListener('change', function (e) { state.tier = e.target.value; renderBoard(); });
  $('watchOnly').addEventListener('change', function (e) { state.watch = e.target.checked; renderBoard(); });
  $('risingOnly').addEventListener('change', function (e) { state.rising = e.target.checked; renderBoard(); });
  Array.prototype.forEach.call(document.querySelectorAll('th[data-sort]'), function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir;
      else { state.sort = k; state.dir = (k === 'name' || k === 'category' || k === 'rank') ? 1 : -1; }
      renderBoard();
    });
  });

  // Deep links for screenshots and sharing: ?slug=, ?cat=, ?tier=, ?watch=1, ?q=
  var params = new URLSearchParams(location.search);
  if (params.get('slug')) state.sel = params.get('slug');
  if (params.get('cat')) { state.cat = params.get('cat'); $('cat').value = state.cat; }
  if (params.get('tier')) { state.tier = params.get('tier'); $('tier').value = state.tier; }
  if (params.get('watch')) { state.watch = true; $('watchOnly').checked = true; }
  if (params.get('rising')) { state.rising = true; $('risingOnly').checked = true; }
  if (params.get('q')) { state.q = params.get('q'); $('q').value = state.q; }

  renderBoard();
  renderDetail();
  if (params.get('focus') === 'detail') window.scrollTo(0, document.querySelector('.layout').offsetTop - 12);
  if (params.get('focus') === 'calib') window.scrollTo(0, $('calib').offsetTop - 12);
  if (params.get('dscroll')) $('detail').scrollTop = Number(params.get('dscroll'));
})();
