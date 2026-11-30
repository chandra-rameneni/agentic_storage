import { getFacility, getLease, pageSize, unitStatuses, type UnitStatus } from './facilities.ts';

export const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

export const facilityLink = (id: string) => '/facilities/' + encodeURIComponent(id);
const statusLabels = new Map<UnitStatus, string>(unitStatuses);
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function pagination(url: URL, label: string, key: string, current: number, hasNext: boolean) {
  const link = (page: number) => {
    const params = new URLSearchParams(url.searchParams);
    params.set(key, String(page));
    return escape(url.pathname + '?' + params);
  };
  if (current === 1 && !hasNext) return '';
  return `<nav class="pagination" aria-label="${label} pages">
${current > 1 ? `<a href="${link(current - 1)}">Previous</a>` : ''}<span>Page ${current}</span>
${hasNext ? `<a href="${link(current + 1)}">Next</a>` : ''}</nav>`;
}

export function facilityPage(data: NonNullable<Awaited<ReturnType<typeof getFacility>>>, url: URL,
  status: UnitStatus | undefined, unitPage: number, leasePage: number, account: string, actions: string) {
  const counts = new Map(data.counts.map(row => [row.status, row.total]));
  const total = data.counts.reduce((sum, row) => sum + row.total, 0);
  const stats = ([['Total units', total], ...unitStatuses.map(([key, label]) => [label, counts.get(key) ?? 0])])
    .map(([label, count]) => `<div><span>${label}</span><strong>${count}</strong></div>`).join('');
  const units = data.units.slice(0, pageSize).map(unit =>
    `<tr data-unit-status="${unit.status}"><th scope="row">${escape(unit.unit_number)}${unit.type_name ? `<small>${escape(unit.type_name)}</small>` : ''}</th><td>${statusLabels.get(unit.status)}</td></tr>`
  ).join('');
  const leases = data.leases.slice(0, pageSize).map(lease =>
    `<tr><th scope="row"><a href="${escape(url.pathname)}/leases/${encodeURIComponent(lease.id)}">${escape(lease.tenant_name)}</a><small>Unit ${escape(lease.unit_number)}</small></th><td>${lease.status === 'active' ? 'Active' : 'Ended'}</td></tr>`
  ).join('');
  const choices = unitStatuses.map(([key, label]) =>
    `<option value="${key}"${key === status ? ' selected' : ''}>${label}</option>`).join('');

  return `<a class="back" href="/">All facilities</a>
<section class="intro"><div><p class="eyebrow">${escape(account)}</p><h1>${escape(data.facility.name)}</h1></div>${actions}</section>
<section class="stats" aria-label="Unit totals">${stats}</section>
<section class="panel"><div class="panel-head"><h2>Units</h2>
<form class="lookup" method="get" action="${escape(url.pathname)}"><label for="status">Unit status</label>
<select name="status" id="status"><option value="">All statuses</option>${choices}</select><button>Apply filter</button></form></div>
${units ? `<table><thead><tr><th scope="col">Unit</th><th scope="col">Status</th></tr></thead><tbody>${units}</tbody></table>`
: '<p class="empty">No units match this filter.</p>'}
${pagination(url, 'Unit', 'unit_page', unitPage, data.units.length > pageSize)}</section>
<section class="panel"><div class="panel-head"><h2>Tenants and leases</h2></div>
${leases ? `<table><thead><tr><th scope="col">Tenant</th><th scope="col">Lease status</th></tr></thead><tbody>${leases}</tbody></table>`
: '<p class="empty">No leases on this page.</p>'}
${pagination(url, 'Lease', 'lease_page', leasePage, data.leases.length > pageSize)}</section>`;
}

export function leasePage(lease: NonNullable<Awaited<ReturnType<typeof getLease>>>, facilityId: string,
  account: string, actions: string) {
  return `<a class="back" href="${facilityLink(facilityId)}">Back to ${escape(lease.facility_name)}</a>
<section class="intro"><div><p class="eyebrow">${escape(account)}</p><h1>${escape(lease.tenant_name)}</h1></div>${actions}</section>
<section class="panel"><div class="panel-head"><h2>Lease details</h2></div>
<dl class="facts"><div><dt>Facility</dt><dd>${escape(lease.facility_name)}</dd></div>
<div><dt>Unit</dt><dd>${escape(lease.unit_number)}</dd></div>
<div><dt>Lease status</dt><dd>${lease.status === 'active' ? 'Active' : 'Ended'}</dd></div>
<div><dt>Starts</dt><dd>${lease.starts_on}</dd></div>
<div><dt>Ends</dt><dd>${lease.ends_on ?? 'No end date recorded'}</dd></div></dl></section>
<section class="panel"><div class="panel-head"><h2>Recorded balance</h2></div>
${lease.balance_cents === null ? '<p class="empty">No balance snapshot available.</p>'
: `<dl class="facts"><div><dt>Balance</dt><dd>${currency.format(lease.balance_cents / 100)}</dd></div>
<div><dt>Source</dt><dd>${escape(lease.balance_source!)}</dd></div>
<div><dt>As of</dt><dd>${lease.balance_as_of}</dd></div></dl>`}</section>`;
}
