const API_BASE = window.API_BASE || '';
const STORAGE_KEY = 'ehf-admin-token';

const centersTableBody = document.querySelector('#centers-table tbody');
const addCenterForm = document.getElementById('add-center-form');
const refreshButton = document.getElementById('refresh-centers');
const tokenInput = document.getElementById('admin-token');
const saveTokenButton = document.getElementById('save-token');

const ENTITY_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ENTITY_MAP[char]);
}

init();

function init() {
  tokenInput.value = localStorage.getItem(STORAGE_KEY) || '';
  saveTokenButton.addEventListener('click', saveToken);
  refreshButton.addEventListener('click', loadCenters);
  addCenterForm.addEventListener('submit', handleAddCenter);
  centersTableBody.addEventListener('click', handleRowAction);
  loadCenters();
}

function saveToken() {
  localStorage.setItem(STORAGE_KEY, tokenInput.value.trim());
  showBanner('Admin token saved for this browser session.', 'success');
}

function getToken() {
  return tokenInput.value.trim() || localStorage.getItem(STORAGE_KEY) || '';
}

async function loadCenters() {
  centersTableBody.innerHTML = `
    <tr>
      <td colspan="5" class="text-center text-muted">Loading…</td>
    </tr>
  `;
  try {
    const response = await fetch(`${API_BASE}/api/centers`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to load centers');
    }
    renderCenters(data.results || []);
  } catch (error) {
    centersTableBody.innerHTML = `
      <tr>
        <td colspan="5" class="text-danger text-center">${error.message}</td>
      </tr>
    `;
  }
}

function renderCenters(centers) {
  if (!centers.length) {
    centersTableBody.innerHTML = `
      <tr>
        <td colspan="5" class="text-center text-muted">No centers yet.</td>
      </tr>`;
    return;
  }

  centersTableBody.innerHTML = '';
  centers.forEach((center) => {
    const row = document.createElement('tr');
    row.dataset.centerId = center.id;
    const normalizedStatus = (center.status || '').toLowerCase();
    const safeName = escapeHtml(center.name);
    const safeAddress = escapeHtml(center.address);
    const safeType = escapeHtml(center.type);
    const safeContact = escapeHtml(center.contact);
    row.innerHTML = `
      <td>
        <div class="fw-semibold">${safeName}</div>
        <div class="small text-muted">${safeAddress}</div>
      </td>
      <td class="text-capitalize">${safeType}</td>
      <td>
        <select class="form-select form-select-sm status-select">
          ${['open', 'busy', 'closed']
            .map((status) => `<option value="${status}" ${normalizedStatus === status ? 'selected' : ''}>${status}</option>`)
            .join('')}
        </select>
      </td>
      <td>
        <input class="form-control form-control-sm contact-input" value="${safeContact}" />
      </td>
      <td class="text-end">
        <button class="btn btn-sm btn-outline-secondary" data-action="save">Save</button>
      </td>
    `;
    centersTableBody.appendChild(row);
  });
}

async function handleAddCenter(event) {
  event.preventDefault();
  const token = getToken();
  if (!token) {
    showBanner('Admin token required to add centers.', 'warning');
    return;
  }

  const formData = new FormData(addCenterForm);
  const payload = Object.fromEntries(formData.entries());
  payload.is_24h = formData.get('is_24h') === 'on';

  try {
    const response = await fetch(`${API_BASE}/api/centers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': token,
      },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to add center');
    }
    addCenterForm.reset();
    showBanner('Center added successfully.', 'success');
    loadCenters();
  } catch (error) {
    showBanner(error.message, 'danger');
  }
}

function handleRowAction(event) {
  if (event.target.matches('button[data-action="save"]')) {
    const row = event.target.closest('tr');
    updateCenter(row);
  }
}

async function updateCenter(row) {
  const token = getToken();
  if (!token) {
    showBanner('Admin token required to update centers.', 'warning');
    return;
  }

  const centerId = row.dataset.centerId;
  const payload = {
    status: row.querySelector('.status-select').value,
    contact: row.querySelector('.contact-input').value,
  };

  try {
    const response = await fetch(`${API_BASE}/api/centers/${centerId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': token,
      },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Unable to update center');
    }
    showBanner('Center updated.', 'success');
  } catch (error) {
    showBanner(error.message, 'danger');
  }
}

function showBanner(message, variant = 'info') {
  const alert = document.createElement('div');
  alert.className = `alert alert-${variant}`;
  alert.textContent = message;
  addCenterForm.parentElement.prepend(alert);
  setTimeout(() => alert.remove(), 4000);
}
