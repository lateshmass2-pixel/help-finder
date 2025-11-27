// API_BASE and GOOGLE_MAPS_API_KEY can be overridden in frontend/config.js.
const API_BASE = window.API_BASE || '';
const DEFAULT_LOCATION = { lat: 40.7128, lng: -74.006 }; // NYC fallback

const state = {
  coords: null,
  map: null,
  markersLayer: null,
  userMarker: null,
  isFetching: false,
};

const locationStatusEl = document.getElementById('location-status');
const resultsListEl = document.getElementById('results-list');
const resultsCountEl = document.getElementById('results-count');
const searchFormEl = document.getElementById('search-form');
const reportFormEl = document.getElementById('report-form');
const categorySelectEl = document.getElementById('category-select');
const searchInputEl = document.getElementById('search-input');
const locateButtonEl = document.getElementById('locate-me');
const yearEl = document.getElementById('year');

const ENTITY_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function init() {
  yearEl.textContent = new Date().getFullYear();
  initMap();
  locateButtonEl.addEventListener('click', locateUser);
  searchFormEl.addEventListener('submit', handleSearchSubmit);
  reportFormEl.addEventListener('submit', handleReportSubmit);
  locateUser();
}

function initMap() {
  state.map = L.map('map').setView([DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(state.map);

  state.markersLayer = L.layerGroup().addTo(state.map);
  state.userMarker = L.circleMarker([DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng], {
    radius: 10,
    weight: 2,
    color: '#c1121f',
    fillColor: '#ff5f5f',
    fillOpacity: 0.6,
  }).addTo(state.map);
  state.userMarker.bindPopup('Your approximate location');
}

function locateUser() {
  if (!navigator.geolocation) {
    updateLocationStatus('Geolocation is not supported, using fallback city.', 'warning');
    setUserLocation(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng, { pan: true });
    return;
  }

  updateLocationStatus('Detecting your location…', 'info');
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      setUserLocation(latitude, longitude, { pan: true });
      updateLocationStatus('Location locked. Ready to search.', 'success');
      fetchResults();
    },
    () => {
      updateLocationStatus('Could not access GPS. Using default city.', 'warning');
      setUserLocation(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng, { pan: true });
      fetchResults();
    },
    { enableHighAccuracy: true, timeout: 7000 }
  );
}

function setUserLocation(lat, lng, options = { pan: false }) {
  state.coords = { lat, lng };
  state.userMarker.setLatLng([lat, lng]);
  if (options.pan) {
    state.map.setView([lat, lng], 14);
  }
}

async function handleSearchSubmit(event) {
  event.preventDefault();
  await fetchResults();
}

async function fetchResults() {
  if (!state.coords) {
    updateLocationStatus('Location unknown. Click "Use my location" first.', 'warning');
    return;
  }

  if (state.isFetching) {
    return;
  }

  state.isFetching = true;
  resultsListEl.innerHTML = '<p class="text-muted">Loading nearby services…</p>';

  const params = new URLSearchParams({
    lat: state.coords.lat,
    lng: state.coords.lng,
  });

  const category = categorySelectEl.value;
  const query = searchInputEl.value.trim();
  if (category) params.append('type', category);
  if (query) params.append('q', query);

  try {
    const response = await fetch(`${API_BASE}/api/search?${params.toString()}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to fetch results');
    }
    renderResults(data.results ?? []);
  } catch (error) {
    resultsListEl.innerHTML = `<p class="text-danger">${error.message}</p>`;
  } finally {
    state.isFetching = false;
  }
}

function renderResults(results) {
  resultsCountEl.textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;
  state.markersLayer.clearLayers();

  if (!results.length) {
    resultsListEl.innerHTML = '<p class="text-muted">No services match your filters yet.</p>';
    return;
  }

  const fragment = document.createDocumentFragment();
  const bounds = [];

  results.forEach((result, index) => {
    const item = document.createElement('div');
    item.className = 'list-group-item';

    const title = document.createElement('div');
    title.className = 'd-flex justify-content-between align-items-start gap-3';

    const titleBlock = document.createElement('div');
    const nameEl = document.createElement('h6');
    nameEl.className = 'mb-1';
    nameEl.textContent = result.name || 'Unknown center';
    const typeEl = document.createElement('span');
    typeEl.className = 'text-muted small text-uppercase';
    typeEl.textContent = result.type || 'unknown';
    titleBlock.append(nameEl, typeEl);

    const badgeEl = buildStatusBadge(result.status);
    title.append(titleBlock, badgeEl);

    const details = document.createElement('p');
    details.className = 'mb-2 small text-muted';
    details.textContent = result.address ?? 'Address unavailable';

    const contact = result.contact || 'N/A';
    const score = typeof result.score === 'number' ? result.score : '—';
    const distance = typeof result.distance_km === 'number' ? `${result.distance_km} km` : '—';

    const metrics = document.createElement('div');
    metrics.className = 'd-flex flex-wrap gap-3 align-items-center small mb-3';
    const distanceSpan = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = distance;
    distanceSpan.append(strong, document.createTextNode(' away'));
    const contactSpan = document.createElement('span');
    contactSpan.textContent = `Contact: ${contact}`;
    const scoreSpan = document.createElement('span');
    scoreSpan.textContent = `Rank score: ${score}`;
    metrics.append(distanceSpan, contactSpan, scoreSpan);

    const buttons = document.createElement('div');
    buttons.className = 'contact-buttons d-flex gap-2';

    const callBtn = document.createElement('a');
    callBtn.className = 'btn btn-sm btn-danger';
    callBtn.href = (result.contact_links && result.contact_links.call) || (result.contact ? `tel:${result.contact}` : '#');
    callBtn.textContent = 'Call';

    const smsBtn = document.createElement('a');
    smsBtn.className = 'btn btn-sm btn-outline-danger';
    smsBtn.href = (result.contact_links && result.contact_links.sms) || (result.contact ? `sms:${result.contact}` : '#');
    smsBtn.textContent = 'SMS';

    if (!result.contact) {
      callBtn.classList.add('disabled');
      callBtn.setAttribute('aria-disabled', 'true');
      callBtn.tabIndex = -1;
      callBtn.addEventListener('click', (event) => event.preventDefault());
      smsBtn.classList.add('disabled');
      smsBtn.setAttribute('aria-disabled', 'true');
      smsBtn.tabIndex = -1;
      smsBtn.addEventListener('click', (event) => event.preventDefault());
    }

    buttons.append(callBtn, smsBtn);

    item.append(title, details, metrics, buttons);
    fragment.appendChild(item);

    addMarker(result, index);
    bounds.push([result.latitude, result.longitude]);
  });

  if (state.coords) {
    bounds.push([state.coords.lat, state.coords.lng]);
  }

  if (bounds.length) {
    const mapBounds = L.latLngBounds(bounds);
    state.map.fitBounds(mapBounds.pad(0.2));
  }

  resultsListEl.innerHTML = '';
  resultsListEl.appendChild(fragment);
}

function addMarker(result, index) {
  const marker = L.marker([result.latitude, result.longitude], {
    title: result.name,
  });
  const popupContent = `
    <strong>${escapeHtml(result.name || 'Unknown center')}</strong><br />
    ${escapeHtml(result.address || 'Address unavailable')}<br />
    Distance: ${typeof result.distance_km === 'number' ? result.distance_km : '—'} km<br />
    Status: ${escapeHtml(result.status || 'unknown')}
  `;
  marker.bindPopup(popupContent);
  marker.addTo(state.markersLayer);
}

function buildStatusBadge(status) {
  const badge = document.createElement('span');
  const normalized = (status || 'unknown').toLowerCase();
  let badgeClass = 'badge-open';
  if (normalized === 'closed') badgeClass = 'badge-closed';
  if (normalized === 'busy') badgeClass = 'badge-busy';
  let className = `badge ${badgeClass}`;
  if (normalized === 'unknown') {
    className = 'badge bg-secondary-subtle text-secondary';
  }
  badge.className = className;
  badge.textContent = status || 'unknown';
  return badge;
}

async function handleReportSubmit(event) {
  event.preventDefault();
  const formData = new FormData(reportFormEl);
  const payload = Object.fromEntries(formData.entries());
  payload.lat = state.coords?.lat;
  payload.lng = state.coords?.lng;

  try {
    const response = await fetch(`${API_BASE}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Could not submit report');
    }
    reportFormEl.reset();
    showToast('Report sent to dispatch center.', 'success');
  } catch (error) {
    showToast(error.message, 'danger');
  }
}

function updateLocationStatus(message, variant = 'muted') {
  if (!locationStatusEl) return;
  locationStatusEl.textContent = message;
  locationStatusEl.className = `small text-${variant}`;
}

function showToast(message, variant = 'info') {
  const toast = document.createElement('div');
  toast.className = `alert alert-${variant}`;
  toast.textContent = message;
  const host = resultsListEl?.parentElement || document.querySelector('#results-list');
  if (!host) return;
  host.prepend(toast);
  setTimeout(() => toast.remove(), 5000);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ENTITY_MAP[char]);
}

init();
