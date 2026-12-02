/**
 * Operational metrics view (#/metrics?range=24h|7d|14d&city=<id>&municipality=<id>):
 * one tab per city group that has a read Lambda URL in settings, and under it
 * one tab per municipality when the group has several. Only the selected
 * municipality is fetched: by default the first municipality of the first group.
 */

import { setQueryParam } from '../router.js';
import { escapeHtml, formatTime, isoOf } from '../utils.js';
import { loadMetricsSettings } from '../metrics/client.js';
import { loadMetrics, peekMetrics } from '../metrics/cache.js';
import { RANGES, parseRange } from '../metrics/series.js';
import { renderMetricCharts } from './metrics-charts.js';
import { renderInvalidToken } from './city-metrics.js';
import { municipalitiesOf } from '../metrics/municipalities.js';

const POLL_INTERVAL = 60_000;
let pollTimer = null;

function renderData(data, range) {
  if (data.slots.length === 0) {
    return '<p class="metrics-note">Valitulta aikaväliltä ei ole tietoja.</p>';
  }
  return renderMetricCharts(data, range);
}

function renderBody(municipality, range) {
  const { url, token } = loadMetricsSettings(municipality.id);
  const state = peekMetrics(municipality.id, range);
  let stateName;
  let content;

  if (!url) {
    stateName = 'no-url';
    content =
      '<p class="metrics-note">Lisää kunnan funktion osoite ja tunniste <a href="#/settings">asetuksissa</a>.</p>';
  } else if (!token) {
    stateName = 'no-token';
    content = '<p class="metrics-note">Lisää kunnan tunniste <a href="#/settings">asetuksissa</a>.</p>';
  } else if (!state) {
    stateName = 'loading';
    content = '<div class="loading">Ladataan mittareita...</div>';
  } else if (state.error?.kind === 'unauthorized') {
    stateName = 'unauthorized';
    content = renderInvalidToken('metrics-error');
  } else if (state.error) {
    stateName = 'error';
    const last = state.lastSuccessAt
      ? `Viimeisin onnistunut haku ${formatTime(isoOf(state.lastSuccessAt))}.`
      : 'Yhtään hakua ei ole vielä onnistunut.';
    content = `<p class="metrics-error">Mittaritiedot eivät ole saatavilla (${escapeHtml(state.error.detail || state.error.message)}). ${last}</p>`;
    if (state.data) content += renderData(state.data, range);
  } else {
    stateName = 'ok';
    content = `<p class="metrics-fetched">Haettu ${formatTime(isoOf(state.lastSuccessAt))}</p>${renderData(state.data, range)}`;
  }

  return `<div class="metrics-body" data-state="${stateName}">${content}</div>`;
}

function configuredCities(cityGroups) {
  return cityGroups.filter((c) => municipalitiesOf(c).some((m) => loadMetricsSettings(m.id).url));
}

/** The selected city group and municipality, or nulls when no city group has a URL. */
function selection(cityGroups, cityId, municipalityId) {
  const configured = configuredCities(cityGroups);
  const city = configured.find((c) => c.id === cityId) ?? configured[0] ?? null;
  const municipalities = city ? municipalitiesOf(city) : [];
  const municipality = municipalities.find((m) => m.id === municipalityId) ?? municipalities[0] ?? null;
  return { configured, city, municipalities, municipality };
}

function renderTab(className, href, id, name, current) {
  return `<a class="${className}${current ? ' active' : ''}" href="${escapeHtml(href)}" data-city-id="${escapeHtml(id)}"${current ? ' aria-current="page"' : ''}>${escapeHtml(name)}</a>`;
}

export function renderMetricsView(cityGroups, rangeKey, cityId, municipalityId) {
  const range = parseRange(rangeKey);
  const { configured, city, municipalities, municipality } = selection(cityGroups, cityId, municipalityId);
  const unconfigured = cityGroups.filter((c) => !configured.includes(c));

  const rangeButtons = Object.values(RANGES)
    .map(
      (r) =>
        `<button type="button" class="feature-filter-btn metrics-range-btn${r.key === range.key ? ' active' : ''}" data-range="${r.key}">${r.label}</button>`
    )
    .join('');

  const cityHref = (c) => `#/metrics?range=${range.key}&city=${encodeURIComponent(c.id)}`;
  const cityTabs = configured.map((c) => renderTab('metrics-city-tab', cityHref(c), c.id, c.name, c === city)).join('');

  const municipalityTabs =
    municipalities.length > 1
      ? `<nav class="metrics-municipality-tabs" aria-label="${escapeHtml(city.name)}">${municipalities
          .map((m) =>
            renderTab(
              'metrics-municipality-tab',
              `${cityHref(city)}&municipality=${encodeURIComponent(m.id)}`,
              m.id,
              m.name,
              m === municipality
            )
          )
          .join('')}</nav>`
      : '';

  const section = municipality
    ? `<section class="metrics-section" data-city-id="${escapeHtml(municipality.id)}" aria-label="${escapeHtml(municipality.name)}">
         ${renderBody(municipality, range)}
       </section>`
    : `<div class="empty-state metrics-no-url">
         Mittareiden osoitteita ei ole asetettu. Lisää kunnan funktion osoite ja tunniste
         <a href="#/settings">asetuksissa</a>.
       </div>`;

  const notConfigured =
    configured.length && unconfigured.length
      ? `<p class="metrics-note">Ei asetettu: ${unconfigured.map((c) => escapeHtml(c.name)).join(', ')}.</p>`
      : '';

  return `
    <div class="metrics-view" data-range="${range.key}">
      <h2>Operatiiviset mittarit</h2>
      ${city ? `<nav class="metrics-city-tabs" aria-label="Kunta">${cityTabs}</nav>` : ''}
      ${municipalityTabs}
      <div class="feature-toolbar" role="group" aria-label="Aikaväli">${rangeButtons}</div>
      ${section}
      ${notConfigured}
    </div>
  `;
}

function refreshSection(municipality, range) {
  const section = document.querySelector(
    `.metrics-view[data-range="${range.key}"] .metrics-section[data-city-id="${CSS.escape(municipality.id)}"]`
  );
  if (!section) return;
  section.querySelector('.metrics-body').outerHTML = renderBody(municipality, range);
}

function load(municipality, range) {
  const { url, token } = loadMetricsSettings(municipality.id);
  if (!url || !token) return;
  const before = peekMetrics(municipality.id, range);
  loadMetrics(municipality.id, range).then((state) => {
    if (state !== before) refreshSection(municipality, range);
  });
}

export function bindMetricsViewEvents(cityGroups, rangeKey, cityId, municipalityId) {
  const view = document.querySelector('.metrics-view');
  if (!view) return;
  const range = parseRange(rangeKey);
  const { municipality } = selection(cityGroups, cityId, municipalityId);

  view.querySelectorAll('.metrics-range-btn').forEach((button) => {
    button.addEventListener('click', () => setQueryParam('range', button.dataset.range));
  });

  if (pollTimer !== null) clearInterval(pollTimer);
  pollTimer = null;
  if (!municipality) return;
  load(municipality, range);
  pollTimer = setInterval(() => {
    if (!document.querySelector('.metrics-view')) {
      clearInterval(pollTimer);
      pollTimer = null;
      return;
    }
    load(municipality, range);
  }, POLL_INTERVAL);
}
