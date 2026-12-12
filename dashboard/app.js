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
  $('stats').innerHTML = [
    [R.universe, 'protocols scanned'],
    [R.watchlist_count + ' / ' + R.watchlist_count, 'watchlist covered'],
    [rows.length, 'pre-token ranked'],
    [money(watchValue), 'watchlist implied value'],
  ].map(function (s) { return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('');
  $('asof').textContent = R.as_of;

  // Hero: the five biggest implied launches and the headline totals, so the
  // first screen answers "what is this worth and where" before any scrolling.
  var top5 = rows.slice(0, 5);
  $('hero').innerHTML =
    '<div class="heroHead"><h2>Biggest implied launches</h2>' +
    '<p>' + money(R.totals.board_value_usd) + ' total implied across ' + rows.length + ' pre-token protocols · ' +
    'top 10 hold ' + R.totals.top10_share_pct + '% of it · ' + R.totals.rising + ' rising in TVL this week · ' +
    'model backtest: rank correlation ' + R.validation.rank_correlation.toFixed(2) + ' on ' + R.validation.tested + ' traded protocols</p></div>' +
    '<div class="heroGrid">' + top5.map(function (r) {
      return '<button class="heroCard" data-slug="' + esc(r.slug) + '">' +
        '<span class="heroRank">#' + r.rank + ' · ' + esc(r.category) + '</span>' +
        '<span class="heroName">' + esc(r.name) + '</span>' +
        '<span class="heroVal">' + money(r.implied_value_usd) + '</span>' +
        '<span class="heroRange">range ' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + '</span>' +
        '<span class="heroMeta">' + money(r.tvl_usd) + ' TVL · ' + r.multiple.toFixed(2) + '× · farm $' + r.farm_cost_usd + ' / ' + r.farm_weeks + ' wks</span>' +
        '</button>';
    }).join('') + '</div>';
  Array.prototype.forEach.call($('hero').querySelectorAll('.heroCard'), function (b) {
    b.addEventListener('click', function () { select(b.getAttribute('data-slug')); });
  });

  // Methodology, stated on the page so the ranking can be argued with.
  $('method').innerHTML =
    '<div class="formula">Implied value = TVL × <em>category multiple</em> × momentum × seasoning × breadth</div>' +
    '<p>The multiple is not invented: ' + R.traded_count + ' protocols in this snapshot already trade a token, ' +
    'so each category has an observed market-cap-to-TVL ratio (global median ' + R.global_multiple.toFixed(2) + '×). ' +
    'Category medians are shrunk toward that global median by sample size and clamped to 0.02–2.5×. ' +
    'Traded tokens are the calibration set below — never ranked. The watchlist (' + R.watchlist_count +
    ' at or above ' + money(R.floor_usd) + ' TVL, no token recorded) is the floor; the board adds the strongest below it.</p>' +
    '<div class="cols">' +
    '<div><b>Momentum</b>7-day TVL change, clamped ±25%, half weight. Gathering deposits means gathering future claimants.</div>' +
    '<div><b>Seasoning</b>Months tracked with no token recorded. Under 3 months ×0.72; over a year up to ×1.10 for survival.</div>' +
    '<div><b>Breadth</b>Distinct chains, log-scaled, up to +12%. Distribution is worth something, never everything.</div>' +
    '<div><b>Honesty</b>Every row shows its inputs and a confidence grade. No launch is promised; implied value prices today’s record only.</div>' +
    '</div>';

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
            '<span class="badge">' + esc(r.confidence) + ' confidence</span>' +
          '</div><div class="chains">' + esc(r.chains.slice(0, 4).join(' · ')) +
            (r.chains.length > 4 ? ' +' + (r.chains.length - 4) : '') + '</div></td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + r.multiple.toFixed(2) + '×</td>' +
        '<td class="num"><span class="value">' + money(r.implied_value_usd) + '</span>' +
          '<div class="range">' + money(r.value_low_usd) + ' – ' + money(r.value_high_usd) + '</div>' +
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
      '<span>interquartile range of traded ' + esc(r.category) + ' peers</span>' +
      '<span>' + money(r.value_high_usd) + ' high</span></div></div>';
  }

  function renderDetail() {
    var r = rows.filter(function (x) { return x.slug === state.sel; })[0] || rows[0];
    $('detail').innerHTML =
      '<div class="kicker">Rank #' + r.rank + ' · ' + esc(r.tier) + (r.watchlist ? ' · watchlist' : ' · below the floor, early') + '</div>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="thesis">' + esc(r.thesis) + '</p>' +
      '<div class="bigval">' + money(r.implied_value_usd) + '<small>implied launch value</small></div>' +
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
      factor('Category multiple', r.multiple, 'observed mcap/TVL of traded ' + r.category + ' peers') +
      factor('Momentum', r.momentum, '7-day TVL change, half weight') +
      factor('Seasoning', r.seasoning, 'survival without a token') +
      factor('Breadth', r.breadth, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's')) +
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
      '<div><b>' + r.farm_steps.length + ' steps</b><span>concrete, costed</span></div></div>' +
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
      '<div><b>' + R.validation.rank_correlation.toFixed(2) + '</b><span>rank correlation, predicted vs real market cap</span></div>' +
      '<div><b>' + R.validation.within_2x_pct + '%</b><span>of predictions within 2× of real market cap</span></div>' +
      '<div><b>' + R.validation.median_error_x.toFixed(1) + '×</b><span>median level error — read values as orders of magnitude, ranks as signal</span></div>' +
    '</div>' +
    '<p>' + esc(R.validation.note) + ' The dispersion is the point: traded mcap/TVL ratios span orders of magnitude, ' +
    'so every board row carries an interquartile range instead of pretending to a precise price.</p>' +
    scatter() +
    '<div class="calGrid">' + R.calibration.slice(0, 12).map(function (c) {
      var w = Math.max(3, Math.min(100, Math.round(38 * Math.log10(1 + c.multiple * 10))));
      return '<div><b>' + c.multiple.toFixed(2) + '×</b><span>' + esc(c.category) +
        ' · range ' + c.low.toFixed(2) + '–' + c.high.toFixed(2) + '× · raw median ' + c.raw_median.toFixed(2) +
        '× · ' + c.samples + ' traded peers</span><div class="bar"><i style="width:' + w + '%"></i></div></div>';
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
