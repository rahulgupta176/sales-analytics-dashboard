const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const state = { source: 'superstore', region: 'All', category: 'All', segment: 'All' };
const pages = { overview: ['SALES INTELLIGENCE', 'A clearer view of your business.', 'Track revenue, understand performance, and plan your next move.'], performance: ['PERFORMANCE WORKSPACE', 'See what is driving growth.', 'Explore monthly sales, category contribution, and regional performance.'], forecast: ['FORECASTING LAB', 'Plan with confidence.', 'Compare models and use data to estimate your next six months of sales.'] };
let latestDash = null, latestForecast = null, selectedModel = null, sourceCatalog = [], loadVersion = 0;
const API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : 'https://salescope-api-4rd7.onrender.com';
const apiUrl = path => `${API_BASE}${path}`;
const rupee = value => `\u20B9${compact.format(value)}`;
const format = value => money.format(value);
async function getJSON(url) { const response = await fetch(apiUrl(url), { cache: 'no-store' }); if (!response.ok) throw new Error((await response.json()).detail || 'Unable to load data'); return response.json(); }
function query() { const params = new URLSearchParams(); Object.entries(state).forEach(([key, value]) => { if (value !== 'All') params.set(key, value); }); return params.toString() ? `?${params}` : ''; }
function setOptions(id, values) { const select = document.getElementById(id); select.innerHTML = '<option>All</option>'; values.forEach(value => select.add(new Option(value, value))); select.value = 'All'; }
async function refreshFilters() { const data = await getJSON(`/api/filters?source=${encodeURIComponent(state.source)}`); setOptions('region', data.regions); setOptions('category', data.categories); setOptions('segment', data.segments); const source = sourceCatalog.find(item => item.id === state.source); document.getElementById('sourceName').textContent = `${source?.name || 'Selected'} data`; document.getElementById('sourceCount').textContent = 'Live dashboard source'; document.getElementById('sourceNote').textContent = data.source_note; }
function bars(id, items, label) { const max = Math.max(...items.map(item => item.sales), 1); document.getElementById(id).innerHTML = items.map(item => `<div class="bar-row"><span class="bar-label">${item[label]}</span><div class="bar-track"><div class="bar-fill" style="width:${item.sales / max * 100}%"></div></div><span class="bar-value">${rupee(item.sales)}</span></div>`).join(''); }
function line(canvasId, series, colors, labels) { const canvas = document.getElementById(canvasId), rect = canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return; const dpr = devicePixelRatio || 1; canvas.width = rect.width * dpr; canvas.height = rect.height * dpr; const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); const w = rect.width, h = rect.height, pad = { l: 53, r: 16, t: 20, b: 34 }; const values = series.flatMap(set => set.values).filter(Number.isFinite), max = Math.max(...values, 1) * 1.1, min = Math.min(0, ...values) * 1.03; const x = i => pad.l + i * (w - pad.l - pad.r) / Math.max(labels.length - 1, 1), y = value => pad.t + (max - value) / (max - min || 1) * (h - pad.t - pad.b); ctx.font = '10px Segoe UI'; ctx.fillStyle = '#a9a4bd'; ctx.strokeStyle = '#303246'; for (let i = 0; i < 4; i++) { const yy = pad.t + i * (h - pad.t - pad.b) / 3; ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(w - pad.r, yy); ctx.stroke(); ctx.fillText(rupee(max - i * (max - min) / 3), 1, yy + 3); } const every = Math.max(1, Math.ceil(labels.length / 5)); labels.forEach((label, i) => { if (i % every === 0 || i === labels.length - 1) ctx.fillText(label, x(i) - 14, h - 11); }); series.forEach((set, index) => { let drawing = false; ctx.beginPath(); set.values.forEach((value, i) => { if (!Number.isFinite(value)) { drawing = false; return; } if (drawing) ctx.lineTo(x(i), y(value)); else { ctx.moveTo(x(i), y(value)); drawing = true; } }); ctx.strokeStyle = colors[index]; ctx.lineWidth = 2.7; ctx.setLineDash(set.dashed ? [5, 5] : []); ctx.stroke(); ctx.setLineDash([]); }); }
function widgets(data) { const recent = data.monthly.slice(-10), max = Math.max(...recent.map(item => item.sales), 1), latest = recent.at(-1)?.sales || 0, previous = recent.at(-2)?.sales || 0, change = previous ? (latest - previous) / previous * 100 : 0; document.getElementById('monthlyPulse').innerHTML = recent.map((item, i) => `<i class="mini-bar" style="height:${Math.max(12, item.sales / max * 100)}%;animation-delay:${i * 35}ms"></i>`).join(''); document.getElementById('pulseValue').textContent = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`; document.getElementById('pulseCaption').textContent = `${rupee(latest)} in the latest month compared with the month before.`; const total = data.categories.reduce((sum, item) => sum + item.sales, 0) || 1; document.getElementById('categoryMini').innerHTML = data.categories.map(item => `<div class="category-dot"><i></i><span>${item.Category}</span><b>${(item.sales / total * 100).toFixed(0)}%</b></div>`).join(''); }
function dashboard(data) {
  latestDash = data;
  document.getElementById('sales').textContent = format(data.kpis.sales);
  document.getElementById('profit').textContent = format(data.kpis.profit);
  document.getElementById('orders').textContent = data.kpis.orders.toLocaleString('en-IN');
  document.getElementById('margin').textContent = `${data.kpis.margin}%`;
  bars('overviewRegions', data.regions, 'Region');
  bars('categoryChart', data.categories.slice(0, 8), 'Category');
  bars('regionChart', data.regions.slice(0, 8), 'Region');
  const isCatalog = data.chart_mode === 'catalog';
  const visualItems = isCatalog ? data.categories.slice(0, 8) : data.monthly;
  document.getElementById('trendTitle').textContent = isCatalog ? 'Product price by category' : 'Sales and profit trend';
  document.getElementById('trendSubtitle').textContent = isCatalog ? 'Amazon catalog price profile by category' : 'Monthly performance over time';
  document.getElementById('trendLegend').innerHTML = isCatalog ? '<i class="sales-dot"></i>Catalog value' : '<i class="sales-dot"></i>Sales <i class="profit-dot"></i>Profit';
  const graphSeries = isCatalog ? [{ values: visualItems.map(item => item.sales) }] : [{ values: visualItems.map(item => item.sales) }, { values: visualItems.map(item => item.profit) }];
  line('trendChart', graphSeries, isCatalog ? ['#ff4d7d'] : ['#ff4d7d', '#ff9b7b'], visualItems.map(item => isCatalog ? item.Category : item.month));
  document.getElementById('productTable').innerHTML = data.top_products.map(item => `<tr><td>${item.product}</td><td>${format(item.sales)}</td><td>${format(item.profit)}</td></tr>`).join('');
  document.getElementById('sourceNote').textContent = data.source_note || '';
  widgets(data);
}
function forecast(data, model = data.best_model) {
  if (data.error) { document.getElementById('forecastCaption').textContent = data.error; document.getElementById('bestModel').textContent = 'Forecast unavailable'; document.getElementById('modelMetrics').innerHTML = '<div class="metric"><strong>More history needed</strong><span>Choose Superstore or Walmart for time-based forecasting.</span></div>'; return; }
  const isProxy = Boolean(data.proxy), selected = data.model_forecasts?.[model] ? model : data.best_model, projected = data.model_forecasts?.[selected] || data.forecast;
  selectedModel = selected;
  document.getElementById('bestModel').textContent = isProxy ? data.best_model : selected;
  document.getElementById('forecastCaption').textContent = isProxy ? 'Amazon catalog demand outlook using price and review signals' : `Six-month projection using ${selected}`;
  const labels = [...data.history, ...projected].map(item => item.month), history = data.history.map(item => item.sales).concat(Array(projected.length).fill(null)), future = Array(Math.max(data.history.length - 1, 0)).fill(null).concat(data.history.slice(-1).map(item => item.sales), projected.map(item => item.sales));
  line('forecastChart', [{ values: history }, { values: future, dashed: true }], ['#ff4d7d', '#ff9b7b'], labels);
  document.getElementById('modelMetrics').innerHTML = isProxy ? '<div class="metric best"><strong>Catalog demand signal</strong><span>Uses product prices and review volume. It is an estimated demand outlook, not recorded sales forecasting.</span></div>' : Object.entries(data.metrics).map(([name, metric]) => `<div class="metric ${name === data.best_model ? 'best' : ''}"><strong>${name}${name === data.best_model ? ' - selected' : ''}</strong><span>MAE ${rupee(metric.mae)} &nbsp; RMSE ${rupee(metric.rmse)} &nbsp; R² ${metric.r2}</span></div>`).join('');
  if (!isProxy) {
    document.getElementById('modelMetrics').innerHTML = Object.entries(data.metrics).map(([name, metric]) => `<button type="button" class="metric model-option ${name === selected ? 'best' : ''}" data-model="${name}"><strong>${name}${name === selected ? ' - selected' : ''}</strong><span>MAE ${rupee(metric.mae)} &nbsp; RMSE ${rupee(metric.rmse)} &nbsp; R² ${metric.r2}</span><small>Click to preview this model</small></button>`).join('');
    document.querySelectorAll('.model-option').forEach(button => button.addEventListener('click', () => forecast(latestForecast, button.dataset.model)));
  }
}
async function load() { const version = ++loadVersion; try { const [dash, forecastData] = await Promise.all([getJSON(`/api/dashboard${query()}`), getJSON(`/api/forecast${query()}`)]); if (version !== loadVersion) return; dashboard(dash); latestForecast = forecastData; forecast(forecastData, selectedModel); } catch (error) { if (version === loadVersion) { console.error(error); document.getElementById('forecastCaption').textContent = error.message; } } }
function switchView(view) { document.querySelectorAll('.view').forEach(section => { section.classList.toggle('active', section.id === view); section.classList.remove('enter'); }); const active = document.getElementById(view); active.classList.add('enter'); setTimeout(() => active.classList.remove('enter'), 650); document.querySelectorAll('.nav-link').forEach(link => link.classList.toggle('active', link.dataset.view === view)); const [eyebrow, title, subtitle] = pages[view]; document.getElementById('pageEyebrow').textContent = eyebrow; document.getElementById('pageTitle').textContent = title; document.getElementById('pageSubtitle').textContent = subtitle; history.replaceState(null, '', `#${view}`); scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(load, 30); }
function detail(type) { if (!latestDash) return; const map = { sales: ['Sales story', 'Total sales', latestDash.kpis.sales, 'Sales combines every selected transaction into a single revenue picture. The chart shows how demand changes across the selected time period.', 'Compare sales peaks with categories to find the products behind growth.', latestDash.monthly.map(item => item.sales)], profit: ['Profitability story', 'Total profit', latestDash.kpis.profit, 'Profit shows what remains after costs and discounts. Sales growth is most valuable when profit and margin rise too.', 'Use filters to find categories where discounts may be reducing profitability.', latestDash.monthly.map(item => item.profit)], orders: ['Order activity', 'Customer orders', latestDash.kpis.orders, 'Unique orders show the breadth of customer activity within this selected dataset.', 'Compare regions and segments to discover the strongest demand pockets.', latestDash.monthly.map(item => item.sales / Math.max(latestDash.kpis.orders / latestDash.monthly.length, 1))], margin: ['Margin quality', 'Profit margin', latestDash.kpis.margin, 'Margin explains how efficiently sales turn into profit. It is a helpful health check before expanding discounts.', 'Strong sales with weak margins should be investigated before scaling promotions.', latestDash.monthly.map(item => item.sales ? item.profit / item.sales * 100 : 0)] }[type]; document.getElementById('modalTag').textContent = 'INTERACTIVE DETAIL'; document.getElementById('modalTitle').textContent = map[0]; document.getElementById('modalLabel').textContent = map[1]; document.getElementById('modalValue').textContent = type === 'margin' ? `${map[2]}%` : type === 'orders' ? map[2].toLocaleString('en-IN') : format(map[2]); document.getElementById('modalCopy').textContent = map[3]; document.getElementById('modalNote').textContent = map[4]; const modal = document.getElementById('detailModal'); modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false'); setTimeout(() => line('modalChart', [{ values: map[5] }], ['#ff4d7d'], latestDash.monthly.map(item => item.month)), 50); }
function closeModal() { const modal = document.getElementById('detailModal'); modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); }
function cursor() { if (!matchMedia('(min-width:701px) and (pointer:fine)').matches || matchMedia('(prefers-reduced-motion:reduce)').matches) return; const head = document.querySelector('.cursor-glow'), tails = Array.from({ length: 9 }, () => { const node = document.createElement('i'); node.className = 'cursor-tail'; document.body.append(node); return { node, x: -40, y: -40 }; }); let target = { x: -40, y: -40 }; addEventListener('pointermove', event => target = { x: event.clientX, y: event.clientY }); const animate = () => { head.style.left = `${target.x}px`; head.style.top = `${target.y}px`; let previous = target; tails.forEach((tail, index) => { const ease = .32 - index * .022; tail.x += (previous.x - tail.x) * ease; tail.y += (previous.y - tail.y) * ease; tail.node.style.left = `${tail.x}px`; tail.node.style.top = `${tail.y}px`; tail.node.style.opacity = `${.68 - index * .06}`; tail.node.style.scale = `${1 - index * .065}`; previous = tail; }); requestAnimationFrame(animate); }; animate(); document.querySelectorAll('a,button,select,.interactive-card').forEach(item => { item.addEventListener('pointerenter', () => head.classList.add('hover')); item.addEventListener('pointerleave', () => head.classList.remove('hover')); }); }
async function start() { sourceCatalog = (await getJSON('/api/sources')).filter(item => item.available); const source = document.getElementById('source'); sourceCatalog.forEach(item => source.add(new Option(item.name, item.id))); await refreshFilters(); ['region', 'category', 'segment'].forEach(id => document.getElementById(id).addEventListener('change', () => { state[id] = document.getElementById(id).value; load(); })); source.addEventListener('change', async () => { state.source = source.value; state.region = state.category = state.segment = 'All'; await refreshFilters(); load(); }); document.getElementById('reset').addEventListener('click', () => { ['region', 'category', 'segment'].forEach(id => { state[id] = 'All'; document.getElementById(id).value = 'All'; }); load(); }); document.getElementById('uploadTrigger').addEventListener('click', () => document.getElementById('uploadFile').click()); document.getElementById('uploadFile').addEventListener('change', async event => { const file = event.target.files[0]; if (!file) return; const form = new FormData(); form.append('file', file); document.getElementById('uploadTrigger').textContent = 'Uploading...'; try { const response = await fetch('/api/upload', { method: 'POST', body: form }); const result = await response.json(); if (!response.ok) throw new Error(result.detail || 'Upload failed'); sourceCatalog = (await getJSON('/api/sources')).filter(item => item.available); source.innerHTML = ''; sourceCatalog.forEach(item => source.add(new Option(item.name, item.id))); state.source = 'custom'; source.value = 'custom'; state.region = state.category = state.segment = 'All'; await refreshFilters(); load(); document.getElementById('sourceNote').textContent = `${result.rows.toLocaleString()} rows mapped successfully. ${document.getElementById('sourceNote').textContent}`; } catch (error) { alert(error.message); } finally { document.getElementById('uploadTrigger').textContent = 'Upload CSV'; event.target.value = ''; } }); document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', event => { event.preventDefault(); switchView(button.dataset.view); })); document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.go))); document.querySelectorAll('[data-detail]').forEach(card => card.addEventListener('click', () => detail(card.dataset.detail))); document.querySelectorAll('[data-detail-button]').forEach(button => button.addEventListener('click', () => detail(button.dataset.detailButton))); document.getElementById('modalClose').addEventListener('click', closeModal); document.getElementById('detailModal').addEventListener('click', event => { if (event.target.id === 'detailModal') closeModal(); }); addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); }); cursor(); switchView(['overview', 'performance', 'forecast'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview'); }
addEventListener('resize', () => load()); start();

// This final initializer replaces the earlier compact version so updates happen
// in a deliberate order and an uploaded file always becomes the active source.
async function start() {
  sourceCatalog = (await getJSON('/api/sources')).filter(item => item.available);
  const source = document.getElementById('source');
  sourceCatalog.forEach(item => source.add(new Option(item.name, item.id)));
  await refreshFilters();

  ['region', 'category', 'segment'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      state[id] = document.getElementById(id).value;
      selectedModel = null;
      load();
    });
  });

  source.addEventListener('change', async () => {
    state.source = source.value;
    state.region = state.category = state.segment = 'All';
    selectedModel = null;
    await refreshFilters();
    await load();
  });

  document.getElementById('reset').addEventListener('click', async () => {
    ['region', 'category', 'segment'].forEach(id => {
      state[id] = 'All';
      document.getElementById(id).value = 'All';
    });
    selectedModel = null;
    await load();
  });

  document.getElementById('uploadTrigger').addEventListener('click', () => document.getElementById('uploadFile').click());
  document.getElementById('uploadFile').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    document.getElementById('uploadTrigger').textContent = 'Uploading...';
    try {
      const response = await fetch(apiUrl('/api/upload'), { method: 'POST', body: form, cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Upload failed');
      sourceCatalog = (await getJSON('/api/sources')).filter(item => item.available);
      source.innerHTML = '';
      sourceCatalog.forEach(item => source.add(new Option(item.name, item.id)));
      state.source = 'custom';
      state.region = state.category = state.segment = 'All';
      selectedModel = null;
      source.value = 'custom';
      await refreshFilters();
      await load();
      document.getElementById('sourceNote').textContent = `${result.rows.toLocaleString()} uploaded rows are now active in every chart and KPI.`;
    } catch (error) {
      alert(error.message);
    } finally {
      document.getElementById('uploadTrigger').textContent = 'Upload CSV';
      event.target.value = '';
    }
  });

  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    switchView(button.dataset.view);
  }));
  document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.go)));
  document.querySelectorAll('[data-detail]').forEach(card => card.addEventListener('click', () => detail(card.dataset.detail)));
  document.querySelectorAll('[data-detail-button]').forEach(button => button.addEventListener('click', () => detail(button.dataset.detailButton)));
  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('detailModal').addEventListener('click', event => { if (event.target.id === 'detailModal') closeModal(); });
  addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });

  // The animated cursor is intentionally not started: it was covering select fields.
  switchView(['overview', 'performance', 'forecast'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
}
