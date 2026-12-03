export const storageHomeUri = 'ui://storage-ops/home.html';

export const storageHomeHtml = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Ops</title>
<style>
  :root { color-scheme: light dark; font: 16px/1.55 system-ui; }
  body { margin: 0; color: light-dark(#172b24,#e5f2eb); background: light-dark(#f2f6f3,#17211d); }
  main { max-width: 900px; margin: auto; padding: clamp(16px,4vw,40px); }
  h1, h2, p { margin: 0 0 12px; }
  button, select { font: inherit; color: inherit; padding: 9px 12px; border-radius: 8px; border: 1px solid light-dark(#a7bdb0,#526b5e); background: light-dark(white,#24332b); }
  #tiles, dl { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(210px,100%),1fr)); gap: 12px; margin: 16px 0; }
  #tiles button { text-align: left; padding: 18px; }
  #tiles small { display: block; }
  dl div { padding: 12px; border-radius: 8px; background: light-dark(white,#24332b); }
  dd { margin: 0; font-size: 1.5em; font-weight: 650; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  td, th { padding: 8px; text-align: left; border-bottom: 1px solid light-dark(#d6e2da,#46574e); overflow-wrap: anywhere; }
  #portfolio table button { text-align: left; }
  #back { margin: 12px 0; }
  select { max-width: 100%; }
</style>
<main>
  <h1>Storage Ops</h1>
  <label id="facility-label" hidden>Facility <select id="facility"></select></label>
  <p id="status" role="status">Loading your facilities…</p>
  <button id="retry" hidden>Try again</button>
  <section id="portfolio" aria-label="Organization overview" hidden></section>
  <div id="home" hidden>
    <div id="tiles">
      <button id="dashboard"><strong>Open facility dashboard</strong><small>See occupancy, tenants and lease totals</small></button>
      <button id="units"><strong>Manage units</strong><small>View and filter unit inventory</small></button>
    </div>
  </div>
  <button id="back" hidden>Back to Storage Ops Home</button>
  <section id="detail" aria-label="Facility details" hidden></section>
  <div id="unit-options" hidden>
    <label>Status <select id="filter"></select></label>
    <button id="previous">Previous page</button>
    <button id="next">Next page</button>
  </div>
</main>
<script type="module">
  const byId = id => document.getElementById(id);
  const picker = byId('facility');
  const filter = byId('filter');
  const detail = byId('detail');
  const status = byId('status');
  const retry = byId('retry');
  const labels = { vacant:'Vacant', occupied:'Occupied', reserved:'Reserved', out_of_service:'Out of service' };
  let view = 'home';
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
      if (facilities.length) show(portfolios.length ? 'portfolio' : 'home');
      else status.textContent = 'No facilities are assigned to this account.';
    } catch {
      if (current !== request) return;
      status.textContent = 'Could not load your facilities.';
      retry.hidden = false;
      retry.onclick = loadHome;
    }
  }

  function renderPortfolios() {
    const section = byId('portfolio');
    section.replaceChildren();
    for (const portfolio of portfolios) {
      const table = document.createElement('table');
      const header = table.createTHead().insertRow();
      for (const label of ['Facility', 'Total units', 'Vacant', 'Occupied']) {
        const cell = element('th', label);
        cell.scope = 'col';
        header.append(cell);
      }
      const body = table.createTBody();
      for (const facility of portfolio.facilities) {
        const row = body.insertRow();
        const open = element('button', facility.name);
        open.onclick = () => {
          picker.value = facility.facility_id;
          show('home');
          byId('dashboard').focus();
        };
        row.insertCell().append(open);
        for (const value of [facility.total, facility.vacant_units, facility.occupied]) {
          row.append(element('td', value));
        }
      }
      section.append(element('h2', portfolio.name), table);
    }
  }

  async function show(nextView, nextPage = 1) {
    view = nextView;
    page = nextPage;
    const current = ++request;
    byId('home').hidden = view !== 'home';
    byId('portfolio').hidden = view !== 'portfolio';
    byId('facility-label').hidden = view === 'portfolio';
    byId('back').hidden = view === 'portfolio' || (view === 'home' && !portfolios.length);
    byId('back').textContent = portfolios.length ? '⌂ Home' : 'Back to Storage Ops Home';
    byId('unit-options').hidden = true;
    retry.hidden = true;
    detail.hidden = true;
    detail.replaceChildren();
    status.textContent = '';
    if (view === 'portfolio') {
      renderPortfolios();
      return;
    }
    if (view === 'home') return;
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
          ['Total units', facility.total_units],
          ...Object.entries(labels).map(([key, label]) => [label, facility[key]]),
          ['Active tenants', tenants.facility.active_tenants],
          ['Active leases', tenants.facility.active_leases],
        ]) {
          const metric = document.createElement('div');
          metric.append(element('dt', label), element('dd', value));
          metrics.append(metric);
        }
        detail.append(element('h2', facility.name), metrics);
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
  byId('dashboard').onclick = () => show('dashboard');
  byId('units').onclick = () => show('units');
  byId('back').onclick = () => show(portfolios.length ? 'portfolio' : 'home');
  byId('previous').onclick = () => show('units', page - 1);
  byId('next').onclick = () => show('units', page + 1);
  loadHome();
</script>
</html>`;
