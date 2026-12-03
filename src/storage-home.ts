export const storageHomeUri = 'ui://storage-ops/home.html';

export const storageHomeHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Ops</title>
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
    font: 15px/1.5 system-ui, sans-serif;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; color: var(--ink); background: var(--canvas); }
  .shell { display: grid; grid-template-columns: 184px minmax(0, 1fr); min-height: 100vh; }
  aside { background: var(--surface); border-right: 1px solid var(--line); padding: 20px 12px; }
  .brand { display: flex; gap: 9px; align-items: center; margin: 0 0 17px; font-weight: 700; }
  .mark { background: #34506e; color: white; border-radius: 8px; padding: 4px 8px; }
  .workspace { min-width: 0; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; min-height: 61px; padding: 12px clamp(14px, 4vw, 36px); border-bottom: 1px solid var(--line); }
  main { max-width: 1040px; margin: auto; padding: 22px clamp(14px, 4vw, 36px) 32px; }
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
  nav button[aria-current="page"] { color: var(--blue); background: var(--tint); }
  dl { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(150px,100%),1fr)); gap: 12px; margin: 16px 0; }
  .panel, dl div { padding: 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
  .panel + .panel { margin-top: 12px; }
  dd { margin: 0; font-size: 1.6em; font-weight: 700; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 8px 5px; text-align: left; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
  .portfolio-title { color: var(--muted); margin-bottom: 4px; }
  .comparison { display: grid; gap: 0; padding: 0; overflow: hidden; }
  .comparison h2 { margin: 0; padding: 14px 16px; }
  .facility-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) repeat(2, minmax(0, .7fr)); gap: 14px; align-items: center; border: 0; border-top: 1px solid var(--line); border-radius: 0; text-align: left; padding: 14px 16px; }
  .facility-row:hover { background: var(--tint); }
  .facility-row span { min-width: 0; overflow-wrap: anywhere; }
  .facility-row > strong { color: var(--blue); }
  .facility-row meter { display: block; width: 100%; accent-color: var(--blue); }
  @media (max-width: 640px) {
    .facility-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  #unit-options { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  #back { color: var(--blue); }
  @media (max-width: 640px) {
    .shell { grid-template-columns: 1fr; }
    aside { border-right: 0; border-bottom: 1px solid var(--line); padding: 10px 14px; }
    .brand { margin-bottom: 6px; }
    nav { display: flex; flex-wrap: wrap; }
  }
</style>
<div class="shell">
  <aside>
    <div class="brand"><span class="mark" aria-hidden="true">▥</span> Storage Ops</div>
    <nav aria-label="Workspace">
      <button id="nav-home" disabled><span aria-hidden="true">⌂</span> Home</button>
      <button id="nav-dashboard" hidden>Facility dashboard</button>
      <button id="nav-units" hidden>Manage units</button>
    </nav>
  </aside>
  <div class="workspace">
    <header>
      <button id="back" hidden><span aria-hidden="true">⌂</span> Home</button>
      <span id="crumb" hidden></span>
      <label id="facility-label" hidden>Facility <select id="facility"></select></label>
      <strong id="facility-name" hidden></strong>
    </header>
    <main>
      <h1 id="page-title" tabindex="-1">Storage Ops</h1>
      <p id="status" role="status">Loading your facilities…</p>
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

  function renderPortfolios() {
    const section = byId('portfolio');
    section.replaceChildren();
    for (const portfolio of portfolios) {
      const total = portfolio.facilities.reduce((sum, facility) => sum + facility.total, 0);
      const occupied = portfolio.facilities.reduce((sum, facility) => sum + facility.occupied, 0);
      const vacant = portfolio.facilities.reduce((sum, facility) => sum + facility.vacant_units, 0);
      const hero = element('div', '');
      hero.className = 'panel';
      const organization = element('p', portfolio.name + ' · Organization admin');
      organization.className = 'portfolio-title';
      const occupancyRate = rate(occupied, total);
      hero.append(organization, element('h2', occupancyRate === null ? 'No units added yet' : percent(occupancyRate) + ' occupied'),
        element('p', format.format(occupied) + ' occupied · ' + format.format(vacant) + ' vacant · ' + format.format(total) + ' total units'));
      const comparison = element('div', '');
      comparison.className = 'panel comparison';
      comparison.append(element('h2', 'Facility comparison'));
      for (const facility of portfolio.facilities) {
        const open = element('button', '');
        open.className = 'facility-row';
        open.type = 'button';
        const occupancy = element('span', percent(rate(facility.occupied, facility.total)) + ' occupancy');
        if (facility.total) {
          const meter = document.createElement('meter');
          meter.max = facility.total;
          meter.value = facility.occupied;
          meter.setAttribute('aria-label', 'Occupied units');
          occupancy.append(meter);
        } else {
          occupancy.textContent = 'No units';
        }
        open.append(element('strong', facility.name + ' ↗'), occupancy,
          element('span', format.format(facility.vacant_units) + ' vacant'),
          element('span', format.format(facility.total) + ' units'));
        open.onclick = () => {
          picker.value = facility.facility_id;
          show('dashboard');
          byId('page-title').focus();
        };
        comparison.append(open);
      }
      section.append(hero, comparison);
    }
  }

  async function show(nextView, nextPage = 1) {
    view = nextView;
    page = nextPage;
    const current = ++request;
    byId('portfolio').hidden = view !== 'portfolio';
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
      renderPortfolios();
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
        const context = element('p', portfolios.length ? 'Organization admin' : 'Facility workspace');
        detail.append(context, element('h2', facility.name), metrics);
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
