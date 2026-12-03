export const storageHomeUri = 'ui://storage-ops/home.html';

export const storageHomeHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Ops</title>
<link href="https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&display=swap" rel="stylesheet">
<style>
  :root {
    color-scheme: light dark;
    --canvas: light-dark(#e8ece6, #141925);
    --surface: light-dark(#fbfbf8, #182022);
    --ink: light-dark(#1b2227, #eef3ff);
    --muted: light-dark(#5e6a66, #abbad2);
    --line: light-dark(#d3d9d2, #3b465a);
    --blue: light-dark(#34506e, #a9c6ff);
    --tint: light-dark(#f1f4ef, #253754);
    font: 15px/1.5 Lato, system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: antialiased;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; color: var(--ink); background: var(--canvas); }
  .shell { display: grid; grid-template-columns: 220px minmax(0, 1fr); min-height: 100vh; }
  aside { display: flex; flex-direction: column; gap: 16px; background: var(--surface); border-right: 1px solid var(--line); padding: 22px 16px; position: sticky; top: 0; height: 100vh; }
  .brand { display: flex; gap: 9px; align-items: center; margin: 0 0 17px; font-weight: 700; }
  .mark { background: #34506e; color: white; border-radius: 8px; padding: 4px 8px; }
  .workspace { min-width: 0; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; min-height: 61px; padding: 12px clamp(14px, 4vw, 36px); border-bottom: 1px solid var(--line); }
  main { max-width: 1350px; padding: 36px clamp(16px, 3vw, 44px) 56px; }
  header[hidden] + main { padding-top: 36px; }
  h1, h2, p { margin: 0 0 12px; }
  h1 { font-size: clamp(26px, 4vw, 38px); letter-spacing: -.035em; }
  h2 { font-size: 22px; }
  small, dt, #crumb { color: var(--muted); }
  button, select { font: inherit; color: inherit; padding: 8px 11px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); max-width: 100%; }
  button:not(:disabled) { cursor: pointer; }
  button:not(:disabled):hover { border-color: var(--blue); }
  :focus-visible { outline: 2px solid var(--blue); outline-offset: 3px; }
  nav { display: grid; gap: 5px; }
  nav button { text-align: left; border-color: transparent; }
  nav button[aria-current="page"] { color: var(--ink); background: var(--tint); box-shadow: inset 3px 0 var(--blue); font-weight: 700; }
  dl { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(150px,100%),1fr)); gap: 12px; margin: 16px 0; }
  .panel, dl div { padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
  .panel + .panel { margin-top: 12px; }
  dd { margin: 0; font-size: 1.6em; font-weight: 700; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 8px 5px; text-align: left; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
  .identity { margin-top: auto; border-top: 1px solid var(--line); padding: 16px 6px 0; }
  .identity small, .kpi small, .facility-row small { display: block; }
  .topline { margin-bottom: 24px; font-size: 13px; color: var(--muted); }
  .hero { padding: 25px 24px; border-radius: 14px; }
  .hero h1, .hero h2 { margin: 0; font-size: clamp(30px, 4.2vw, 48px); line-height: 1.08; letter-spacing: -.02em; max-width: 26ch; }
  .org { margin: 0 0 6px; font-weight: 700; color: var(--muted); }
  .insight { margin: 16px 0 0; font-size: 17px; color: var(--muted); }
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 16px 0 20px; padding: 0; overflow: hidden; border-radius: 14px; }
  .kpi { padding: 20px 24px 22px; border-left: 1px solid var(--line); }
  .kpi:first-child { border-left: 0; }
  .kpi .label { font-size: 13px; font-weight: 700; color: var(--blue); }
  .kpi .value { display: block; margin: 6px 0; font-size: 32px; line-height: 1.1; }
  .comparison { padding: 0; overflow: hidden; border-radius: 14px; }
  .section-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--line); }
  .section-head h2 { margin: 0; font-size: 19px; }
  .columns, .facility-row { display: grid; grid-template-columns: minmax(130px, 1fr) minmax(180px, 1.9fr) repeat(3, minmax(85px, 1fr)); column-gap: 28px; align-items: start; padding: 0 24px; }
  .columns { min-height: 46px; align-items: center; font-size: 13px; font-weight: 700; color: var(--muted); }
  .facility-row { width: 100%; padding-block: 20px; border: 0; border-top: 1px solid var(--line); border-radius: 0; text-align: left; }
  button.facility-row:hover { background: var(--tint); border-color: var(--line); }
  .facility-row > span { min-width: 0; overflow-wrap: anywhere; }
  .facility-row strong { font-size: 22px; line-height: 1.2; }
  .facility-row .name { font-size: 19px; color: var(--blue); }
  .facility-row small { margin-top: 2px; }
  .facility-row meter { display: block; width: 100%; height: 8px; margin-top: 10px; }
  .facility-row meter::-webkit-meter-bar { background: var(--tint); border: 0; }
  .facility-row meter::-webkit-meter-optimum-value { background: var(--blue); }
  @media (max-width: 1050px) {
    .shell { grid-template-columns: 1fr; }
    aside { position: static; height: auto; flex-direction: row; flex-wrap: wrap; align-items: center; border-right: 0; border-bottom: 1px solid var(--line); padding: 12px 16px; }
    .brand { margin: 0; }
    nav { display: flex; flex-wrap: wrap; }
    .identity { margin: 0 0 0 auto; padding: 0; border: 0; }
    .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .kpi:nth-child(odd) { border-left: 0; }
    .kpi:nth-child(n+3) { border-top: 1px solid var(--line); }
    .columns { display: none; }
    .facility-row { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 14px; padding-inline: 18px; }
    .facility-row [data-label]::before { content: attr(data-label); display: block; color: var(--muted); font-size: 13px; font-weight: 700; }
  }
  @media (max-width: 480px) {
    .facility-row .name-cell, .facility-row .occupancy-cell { grid-column: 1 / -1; }
    .hero, .kpi { padding: 14px 18px; }
    .kpi .value { font-size: 25px; }
    .identity { margin-left: 0; }
  }
  #unit-options { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  #back { color: var(--blue); }
</style>
<div class="shell">
  <aside>
    <div class="brand"><svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
      <rect width="48" height="48" rx="11" fill="#34506E"/>
      <rect x="10" y="12" width="28" height="24" rx="2" fill="#E0A526"/>
      <rect x="10" y="10" width="28" height="5" rx="1.5" fill="#F4F2E9"/>
      <rect x="10" y="17" width="28" height="5" rx="1.5" fill="#F4F2E9"/>
      <rect x="10" y="24" width="28" height="5" rx="1.5" fill="#F4F2E9"/>
      <rect x="21" y="25.5" width="6" height="2" rx="1" fill="#34506E"/>
      <rect x="10" y="36" width="28" height="2.5" rx="1" fill="#F4F2E9"/>
    </svg> Storage Ops</div>
    <nav aria-label="Workspace">
      <button id="nav-home" disabled><span aria-hidden="true">⌂</span> Home</button>
      <button id="nav-dashboard" hidden>Facility dashboard</button>
      <button id="nav-units" hidden>Manage units</button>
    </nav>
    <div id="identity" class="identity" hidden><strong id="identity-name"></strong><small id="identity-role"></small></div>
  </aside>
  <div class="workspace">
    <header id="workspace-header" hidden>
      <button id="back" hidden><span aria-hidden="true">⌂</span> Home</button>
      <span id="crumb" hidden></span>
      <label id="facility-label" hidden>Facility <select id="facility"></select></label>
      <strong id="facility-name" hidden></strong>
    </header>
    <main>
      <h1 id="page-title" tabindex="-1">Storage Ops</h1>
      <p id="status" role="status" tabindex="-1">Loading your facilities…</p>
      <button id="retry" hidden>Try again</button>
      <section id="portfolio" aria-label="Organization overview" hidden></section>
      <div id="unit-options" hidden>
        <label>Status <select id="filter"></select></label>
        <button id="previous">Previous page</button>
        <button id="next">Next page</button>
      </div>
      <section id="detail" aria-label="Facility details" hidden></section>
    </main>
  </div>
</div>
<script type="module">
  const byId = id => document.getElementById(id);
  const picker = byId('facility');
  const filter = byId('filter');
  const detail = byId('detail');
  const status = byId('status');
  const retry = byId('retry');
  const labels = { vacant:'Vacant', occupied:'Occupied', reserved:'Reserved', out_of_service:'Out of service' };
  let view = 'dashboard';
  let page = 1;
  let portfolios = [];
  let request = 0;
  let rpcId = 0;
  let ready;
  const pending = new Map();

  window.addEventListener('message', event => {
    const message = event.data;
    if (event.source !== window.parent || message?.jsonrpc !== '2.0') return;
    const reply = pending.get(message.id);
    if (reply) reply(message);
  });

  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++rpcId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('ChatGPT did not respond.'));
      }, 15000);
      pending.set(id, message => {
        clearTimeout(timer);
        pending.delete(id);
        if (message.error) reject(message.error);
        else resolve(message.result);
      });
      window.parent.postMessage({ jsonrpc:'2.0', id, method, params }, '*');
    });
  }

  async function call(name, args = {}) {
    ready ??= rpc('ui/initialize', {
      appInfo: { name:'Storage Ops', version:'1.0.0' }, appCapabilities:{}, protocolVersion:'2026-01-26',
    }).then(() => {
      window.parent.postMessage({ jsonrpc:'2.0', method:'ui/notifications/initialized' }, '*');
    }).catch(error => {
      ready = undefined;
      throw error;
    });
    await ready;
    const result = await rpc('tools/call', { name, arguments:args });
    if (result?.isError || !result?.structuredContent) throw new Error('Storage report unavailable.');
    return result.structuredContent;
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  async function loadHome() {
    const current = ++request;
    retry.hidden = true;
    status.textContent = 'Loading your facilities…';
    try {
      const result = await call('open_storage_ops');
      const { facilities } = result;
      if (current !== request) return;
      picker.replaceChildren(...facilities.map(facility => new Option(facility.name, facility.facility_id)));
      portfolios = result.portfolios ?? [];
      if (facilities.length) show(defaultView());
      else status.textContent = 'No facilities are assigned to this account.';
    } catch {
      if (current !== request) return;
      status.textContent = 'Could not load your facilities.';
      retry.hidden = false;
      retry.onclick = loadHome;
    }
  }

  const format = new Intl.NumberFormat('en-IN');
  const rate = (occupied, total) => total ? Math.round(100 * occupied / total) : null;
  const percent = value => value === null ? 'No units' : value + '%';
  const defaultView = () => portfolios.length ? 'portfolio' : 'dashboard';

  function metricCards(activeTenants, tenantNote) {
    const cards = element('div', '');
    cards.className = 'panel kpis';
    for (const [label, value, note] of [
      ['Active tenants', activeTenants, tenantNote],
      ['Pending to collect', null, 'Payment data unavailable'],
      ['Tenants to follow up', null, 'Follow-up data unavailable'],
      ['Units to clean', null, 'Cleaning data unavailable'],
    ]) {
      const card = element('div', '');
      card.className = 'kpi';
      const title = element('span', label);
      title.className = 'label';
      const number = element('strong', value === null ? '—' : format.format(value));
      number.className = 'value';
      card.append(title, number, element('small', note));
      cards.append(card);
    }
    return cards;
  }

  function hero(heading, context, headline, insight) {
    const panel = element('div', '');
    panel.className = 'panel hero';
    const org = element('p', context);
    org.className = 'org';
    const caption = element('p', insight);
    caption.className = 'insight';
    panel.append(org, element(heading, headline), caption);
    return panel;
  }

  function facilityComparison(facilities, canOpen) {
    const comparison = element('div', '');
    comparison.className = 'panel comparison';
    const heading = element('div', '');
    heading.className = 'section-head';
    heading.append(element('h2', canOpen ? 'Facility comparison' : 'Unit status and collections'));
    if (canOpen) heading.append(element('small', 'Select a facility to open it'));
    const columns = element('div', '');
    columns.className = 'columns';
    columns.setAttribute('aria-hidden','true');
    for (const label of ['Facility', 'Occupancy', 'Vacant units', 'Tenants', 'Pending to collect']) {
      columns.append(element('span', label));
    }
    comparison.append(heading, columns);
    for (const facility of facilities) {
      const row = element(canOpen ? 'button' : 'div', '');
      row.className = 'facility-row';
      const name = element('span', '');
      name.className = 'name-cell';
      const title = element('strong', facility.name + (canOpen ? ' ↗' : ''));
      title.className = 'name';
      name.append(title, element('small', format.format(facility.total) + ' units'));

      const occupancy = element('span', '');
      occupancy.className = 'occupancy-cell';
      occupancy.append(element('strong', percent(rate(facility.occupied, facility.total))));
      occupancy.append(element('small', format.format(facility.occupied) + ' of ' + format.format(facility.total) + ' units occupied'));
      if (facility.total) {
        const meter = document.createElement('meter');
        meter.max = facility.total;
        meter.value = facility.occupied;
        meter.setAttribute('aria-label', 'Occupied units');
        occupancy.append(meter);
      }
      row.append(name, occupancy);
      for (const [label, value, note] of [
        ['Vacant units', facility.vacant_units, 'Cleaning status unavailable'],
        ['Tenants', facility.active_tenants ?? null, 'Active tenants'],
        ['Pending to collect', null, 'Payment data unavailable'],
      ]) {
        const cell = element('span', '');
        cell.dataset.label = label;
        const count = element('strong', value === null ? '—' : format.format(value));
        count.setAttribute('aria-label', label + ': ' + (value === null ? 'unavailable' : format.format(value)));
        cell.append(count, element('small', note));
        row.append(cell);
      }
      if (canOpen) {
        row.type = 'button';
        row.onclick = () => {
          picker.value = facility.facility_id;
          show('dashboard');
          status.focus();
        };
      }
      comparison.append(row);
    }
    return comparison;
  }

  async function renderPortfolios(current) {
    const section = byId('portfolio');
    section.replaceChildren();
    for (const portfolio of portfolios) {
      const group = element('div', '');
      section.append(group);
      const total = portfolio.facilities.reduce((sum, facility) => sum + facility.total, 0);
      const occupied = portfolio.facilities.reduce((sum, facility) => sum + facility.occupied, 0);
      const vacant = portfolio.facilities.reduce((sum, facility) => sum + facility.vacant_units, 0);
      const caption = element('div', portfolio.name);
      caption.className = 'topline';
      const summary = hero('h1', 'Organization overview',
        total ? percent(rate(occupied, total)) + ' occupied across ' + portfolio.facilities.length + ' facilities' : 'No units added yet',
        format.format(occupied) + ' occupied · ' + format.format(vacant) + ' vacant · ' + format.format(total) + ' total units');
      const cards = metricCards(null, 'Loading tenant data…');
      const comparison = facilityComparison(portfolio.facilities, true);
      group.append(caption, summary, cards, comparison);
      const facilities = await Promise.all(portfolio.facilities.map(async facility => {
        try {
          const { facility: summary } = await call('get_tenant_lease_summary', { facility_id: facility.facility_id });
          return { ...facility, active_tenants: summary?.active_tenants ?? null };
        } catch {
          return { ...facility, active_tenants: null };
        }
      }));
      if (current !== request) return;
      const complete = facilities.every(facility => facility.active_tenants !== null);
      const sum = complete ? facilities.reduce((total, facility) => total + facility.active_tenants, 0) : null;
      cards.replaceWith(metricCards(sum, complete ? 'Sum of facility counts' : 'Tenant data unavailable'));
      const updated = facilityComparison(facilities, true);
      const tenantValues = updated.querySelectorAll('[data-label="Tenants"]');
      comparison.querySelectorAll('[data-label="Tenants"]').forEach((cell, index) => cell.replaceWith(tenantValues[index]));
    }
  }

  async function show(nextView, nextPage = 1) {
    view = nextView;
    page = nextPage;
    const current = ++request;
    byId('portfolio').hidden = view !== 'portfolio';
    byId('workspace-header').hidden = view === 'portfolio';
    byId('page-title').hidden = view === 'portfolio' || view === 'dashboard';
    byId('identity').hidden = false;
    byId('identity-name').textContent = portfolios.length === 1 ? portfolios[0].name : 'Storage Ops';
    byId('identity-role').textContent = portfolios.length ? 'Organization admin' : 'Facility operator';
    const facilityView = view !== 'portfolio';
    const facilityName = picker.selectedOptions[0]?.textContent ?? '';
    const homeView = defaultView();
    byId('nav-home').disabled = false;
    for (const [id, active] of [
      ['nav-home', view === homeView], ['nav-dashboard', view === 'dashboard'], ['nav-units', view === 'units'],
    ]) {
      if (active) byId(id).setAttribute('aria-current', 'page');
      else byId(id).removeAttribute('aria-current');
    }
    byId('nav-units').hidden = !facilityView;
    byId('facility-label').hidden = !facilityView || picker.options.length < 2;
    byId('facility-name').hidden = !facilityView || picker.options.length !== 1;
    byId('facility-name').textContent = facilityName;
    byId('back').hidden = view === homeView;
    byId('crumb').hidden = view === homeView;
    byId('crumb').textContent = view === 'units' ? '› Manage units' : view === 'dashboard' ? '› Facility dashboard' : '› ' + facilityName;
    byId('page-title').textContent = view === 'portfolio' ? 'Organization overview'
      : view === 'units' ? 'Manage units' : facilityName;
    detail.classList.toggle('panel', view === 'units');
    byId('unit-options').hidden = true;
    retry.hidden = true;
    detail.hidden = true;
    detail.replaceChildren();
    byId('nav-dashboard').hidden = !facilityView || view === homeView;
    status.textContent = '';
    if (view === 'portfolio') {
      await renderPortfolios(current);
      return;
    }
    const args = { facility_id: picker.value };
    status.textContent = 'Loading…';
    try {
      if (view === 'dashboard') {
        const [occupancy, tenants] = await Promise.all([
          call('get_facility_status', args), call('get_tenant_lease_summary', args),
        ]);
        if (current !== request) return;
        if (!occupancy.facility || !tenants.facility) {
          status.textContent = "I can't provide that information.";
          return;
        }
        const facility = occupancy.facility;
        const metrics = document.createElement('dl');
        for (const [label, value] of [
          ['Occupancy', percent(rate(facility.occupied, facility.total_units))],
          ['Total units', facility.total_units],
          ...Object.entries(labels).map(([key, label]) => [label, facility[key]]),
          ['Active tenants', tenants.facility.active_tenants],
          ['Active leases', tenants.facility.active_leases],
        ]) {
          const metric = document.createElement('div');
          metric.append(element('dt', label), element('dd', value));
          metrics.append(metric);
        }
        const context = portfolios.length ? 'Facility overview' : 'Assigned facility';
        const headline = hero('h1', context, facility.name,
          percent(rate(facility.occupied, facility.total_units)) + ' · ' + format.format(facility.vacant) + ' vacant units');
        detail.append(headline, metricCards(tenants.facility.active_tenants, 'At this facility'),
          facilityComparison([{...facility, total: facility.total_units, vacant_units: facility.vacant, active_tenants: tenants.facility.active_tenants}], false),
          metrics);
      } else {
        const result = await call('list_facility_units', { ...args, page, ...(filter.value && { status:filter.value }) });
        if (current !== request) return;
        if (!result.facility) {
          status.textContent = "I can't provide that information.";
          return;
        }
        detail.append(element('h2', result.facility.name + ' units'));
        if (result.units.length) {
          const table = document.createElement('table');
          const header = table.createTHead().insertRow();
          for (const label of ['Unit', 'Type', 'Status']) {
            const cell = element('th', label);
            cell.scope = 'col';
            header.append(cell);
          }
          const body = table.createTBody();
          for (const unit of result.units) {
            const row = body.insertRow();
            for (const value of [unit.unit_number, unit.type_name ?? '—', labels[unit.status]]) {
              row.append(element('td', value));
            }
          }
          detail.append(table);
        } else detail.append(element('p', 'No units match this filter.'));
        byId('previous').disabled = page === 1;
        byId('next').disabled = result.next_page === null;
        byId('unit-options').hidden = false;
      }
      status.textContent = '';
      detail.hidden = false;
    } catch {
      if (current !== request) return;
      status.textContent = 'Could not load the facility report.';
      retry.hidden = false;
      retry.onclick = () => show(nextView, nextPage);
    }
  }

  filter.append(new Option('All statuses', ''), ...Object.entries(labels).map(([key,label]) => new Option(label,key)));
  picker.onchange = () => show(view);
  filter.onchange = () => show('units');
  byId('nav-dashboard').onclick = () => show('dashboard');
  byId('nav-units').onclick = () => show('units');
  byId('nav-home').onclick = byId('back').onclick = () => {
    show(defaultView());
    byId('nav-home').focus();
  };
  byId('previous').onclick = () => show('units', page - 1);
  byId('next').onclick = () => show('units', page + 1);
  loadHome();
</script>
</html>`;
