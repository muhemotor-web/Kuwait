/**
 * Kuwait Visa Portal — Admin Dashboard Controller
 * Stores session bearer token in memory only (never localStorage/sessionStorage).
 */

(function () {
  'use strict';

  const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
  const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

  let authToken = null;
  let applicantsCache = [];
  let selectedPhotoDataUrl = null;
  let searchTimer = null;
  let lastCreatedOtp = '';

  /* --------------------------------------------------------------------------
   * DOM References
   * -------------------------------------------------------------------------- */
  const loginView = document.getElementById('admin-login-view');
  const dashboardView = document.getElementById('admin-dashboard-view');
  const logoutBtn = document.getElementById('admin-logout-btn');

  // Login form
  const loginForm = document.getElementById('admin-login-form');
  const loginPasswordInput = document.getElementById('login-password');
  const togglePasswordBtn = document.getElementById('toggle-password-btn');
  const loginFeedback = document.getElementById('login-feedback');
  const loginSubmitBtn = document.getElementById('login-submit-btn');

  // Dashboard elements
  const applicantCountEl = document.getElementById('applicant-count');
  const createdBanner = document.getElementById('created-otp-banner');
  const createdMeta = document.getElementById('created-otp-meta');
  const createdOtpCode = document.getElementById('created-otp-code');
  const copyCreatedOtpBtn = document.getElementById('copy-created-otp-btn');

  // Applicant form
  const applicantForm = document.getElementById('applicant-form');
  const nameInput = document.getElementById('applicant-name');
  const ageInput = document.getElementById('applicant-age');
  const passportInput = document.getElementById('applicant-passport');
  const statusSelect = document.getElementById('applicant-status');
  const photoInput = document.getElementById('applicant-photo');
  const photoDropzone = document.getElementById('photo-dropzone');
  const photoDropzoneText = document.getElementById('photo-dropzone-text');
  const photoPreviewWrap = document.getElementById('photo-preview-wrap');
  const photoPreviewImg = document.getElementById('photo-preview-img');
  const photoRemoveBtn = document.getElementById('photo-remove-btn');
  const applicantFeedback = document.getElementById('applicant-feedback');
  const applicantSubmitBtn = document.getElementById('applicant-submit-btn');
  const applicantResetBtn = document.getElementById('applicant-reset-btn');

  // Table & Search
  const searchInput = document.getElementById('applicant-search');
  const tbody = document.getElementById('applicants-tbody');
  const emptyState = document.getElementById('applicants-empty');

  // Modal & Toast
  const modalOverlay = document.getElementById('portal-modal');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const toastEl = document.getElementById('toast-notice');
  let toastTimer = null;
  let lastFocusedEl = null;

  /* --------------------------------------------------------------------------
   * View & Feedback Helpers
   * -------------------------------------------------------------------------- */
  function showView(viewName) {
    if (loginView) loginView.hidden = viewName !== 'login';
    if (dashboardView) dashboardView.hidden = viewName !== 'dashboard';
    if (logoutBtn) logoutBtn.hidden = viewName !== 'dashboard';
  }

  function setFeedback(el, type, message) {
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'otp-feedback';
      return;
    }
    el.textContent = message;
    el.className = `otp-feedback ${type}`;
    el.hidden = false;
  }

  function setButtonLoading(button, loading, idleText, loadingText) {
    if (!button) return;
    button.disabled = loading;
    const label = button.querySelector('.btn-label');
    const spinner = button.querySelector('.spinner');
    if (label) label.textContent = loading ? loadingText : idleText;
    if (spinner) spinner.hidden = !loading;
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    requestAnimationFrame(() => toastEl.classList.add('show'));
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('show');
      window.setTimeout(() => {
        toastEl.hidden = true;
      }, 220);
    }, 3000);
  }

  function isSafeImageUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return false;
    const trimmed = url.trim();
    if (trimmed.startsWith('/api/')) return true;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  function statusBadgeClass(status) {
    switch (status) {
      case 'Approved':
        return 'status-badge status-approved';
      case 'Rejected':
        return 'status-badge status-rejected';
      case 'Under Review':
        return 'status-badge status-review';
      case 'Pending':
        return 'status-badge status-pending';
      default:
        return 'status-badge status-processing';
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(`OTP ${text} copied to clipboard.`);
        return;
      }
    } catch {
      // Fallback below
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(`OTP ${text} copied to clipboard.`);
    } catch {
      showToast(`OTP code: ${text}`);
    }
    document.body.removeChild(ta);
  }

  /* --------------------------------------------------------------------------
   * Modal Helpers
   * -------------------------------------------------------------------------- */
  function openModal(title, builder) {
    if (!modalOverlay || !modalTitle || !modalBody) return;
    lastFocusedEl = document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = '';
    if (typeof builder === 'function') builder(modalBody);
    modalOverlay.hidden = false;
    requestAnimationFrame(() => modalOverlay.classList.add('active'));
    document.body.style.overflow = 'hidden';
    if (modalCloseBtn) modalCloseBtn.focus();
  }

  function closeModal() {
    if (!modalOverlay) return;
    modalOverlay.classList.remove('active');
    document.body.style.overflow = '';
    window.setTimeout(() => {
      modalOverlay.hidden = true;
      if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
        lastFocusedEl.focus();
      }
    }, 180);
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (event) => {
      if (event.target === modalOverlay) closeModal();
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modalOverlay && !modalOverlay.hidden) {
      closeModal();
    }
  });

  /* --------------------------------------------------------------------------
   * Authenticated Fetch Helper
   * -------------------------------------------------------------------------- */
  async function apiFetch(url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, Object.assign({}, options, { headers }));
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401 && url.startsWith('/api/admin/applicants')) {
      authToken = null;
      showView('login');
      setFeedback(loginFeedback, 'error', 'Your session expired. Please sign in again.');
      throw new Error('Unauthorized');
    }

    if (!res.ok) {
      throw new Error(data.error || 'Request failed. Please try again.');
    }

    return data;
  }

  /* --------------------------------------------------------------------------
   * Initial Status Check (Always lands on Login view first)
   * -------------------------------------------------------------------------- */
  async function bootstrap() {
    showView('login');
    if (loginPasswordInput) loginPasswordInput.focus();
    try {
      const data = await fetch('/api/admin/status').then((r) => r.json());
      if (!data.configured) {
        setFeedback(
          loginFeedback,
          'error',
          'ADMIN_PASSWORD is not configured in server secrets yet.'
        );
      }
    } catch {
      setFeedback(loginFeedback, 'error', 'Unable to reach server. Please refresh.');
    }
  }

  /* --------------------------------------------------------------------------
   * Login Handlers
   * -------------------------------------------------------------------------- */

  if (togglePasswordBtn && loginPasswordInput) {
    togglePasswordBtn.addEventListener('click', () => {
      const isPassword = loginPasswordInput.type === 'password';
      loginPasswordInput.type = isPassword ? 'text' : 'password';
      togglePasswordBtn.textContent = isPassword ? 'Hide' : 'Show';
      togglePasswordBtn.setAttribute('aria-pressed', String(isPassword));
      togglePasswordBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFeedback(loginFeedback, '', '');

      const password = loginPasswordInput ? loginPasswordInput.value : '';
      if (!password) {
        setFeedback(loginFeedback, 'error', 'Please enter the admin password.');
        return;
      }

      setButtonLoading(loginSubmitBtn, true, 'Sign In', 'Signing In…');
      try {
        const data = await apiFetch('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({ password }),
        });
        authToken = data.token;
        loginForm.reset();
        showView('dashboard');
        await loadApplicants('');
      } catch (err) {
        setFeedback(loginFeedback, 'error', err.message);
      } finally {
        setButtonLoading(loginSubmitBtn, false, 'Sign In', 'Signing In…');
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await apiFetch('/api/admin/logout', { method: 'POST' });
      } catch {
        // Ignore network errors during logout
      }
      authToken = null;
      applicantsCache = [];
      selectedPhotoDataUrl = null;
      if (createdBanner) createdBanner.hidden = true;
      showView('login');
      showToast('Signed out.');
    });
  }

  /* --------------------------------------------------------------------------
   * ID Picture File Handling & Preview
   * -------------------------------------------------------------------------- */
  function clearPhotoSelection() {
    selectedPhotoDataUrl = null;
    if (photoInput) photoInput.value = '';
    if (photoPreviewWrap) photoPreviewWrap.hidden = true;
    if (photoPreviewImg) photoPreviewImg.removeAttribute('src');
    if (photoDropzoneText) {
      photoDropzoneText.textContent = 'Click to choose an ID picture, or drag and drop';
    }
  }

  function handleSelectedFile(file) {
    if (!file) return;
    setFeedback(applicantFeedback, '', '');

    if (!ALLOWED_MIMES.has(file.type)) {
      setFeedback(applicantFeedback, 'error', 'Please choose a JPEG, PNG, or WebP image file.');
      clearPhotoSelection();
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFeedback(applicantFeedback, 'error', 'ID picture must be smaller than 4 MB.');
      clearPhotoSelection();
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        setFeedback(applicantFeedback, 'error', 'Could not read image file.');
        return;
      }
      selectedPhotoDataUrl = result;
      if (photoPreviewImg) photoPreviewImg.src = result;
      if (photoPreviewWrap) photoPreviewWrap.hidden = false;
      if (photoDropzoneText) photoDropzoneText.textContent = file.name;
    };
    reader.onerror = () => {
      setFeedback(applicantFeedback, 'error', 'Could not read the selected image.');
    };
    reader.readAsDataURL(file);
  }

  if (photoInput) {
    photoInput.addEventListener('change', () => {
      const file = photoInput.files && photoInput.files[0];
      handleSelectedFile(file);
    });
  }

  if (photoRemoveBtn) {
    photoRemoveBtn.addEventListener('click', clearPhotoSelection);
  }

  if (photoDropzone) {
    ['dragenter', 'dragover'].forEach((evtName) => {
      photoDropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        photoDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evtName) => {
      photoDropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        photoDropzone.classList.remove('is-dragover');
      });
    });
    photoDropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      handleSelectedFile(file);
    });
  }

  if (passportInput) {
    passportInput.addEventListener('input', () => {
      passportInput.value = passportInput.value.toUpperCase();
    });
  }

  /* --------------------------------------------------------------------------
   * Create Applicant Form
   * -------------------------------------------------------------------------- */
  if (applicantResetBtn && applicantForm) {
    applicantResetBtn.addEventListener('click', () => {
      applicantForm.reset();
      clearPhotoSelection();
      setFeedback(applicantFeedback, '', '');
    });
  }

  if (copyCreatedOtpBtn) {
    copyCreatedOtpBtn.addEventListener('click', () => {
      if (lastCreatedOtp) copyText(lastCreatedOtp);
    });
  }

  if (applicantForm) {
    applicantForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFeedback(applicantFeedback, '', '');

      const fullName = nameInput ? nameInput.value.trim() : '';
      const age = ageInput ? Number(ageInput.value) : NaN;
      const passportNumber = passportInput ? passportInput.value.trim().toUpperCase() : '';
      const status = statusSelect ? statusSelect.value : 'Approved';

      if (fullName.length < 2) {
        setFeedback(applicantFeedback, 'error', 'Please enter the applicant full name.');
        if (nameInput) nameInput.focus();
        return;
      }
      if (!Number.isInteger(age) || age < 1 || age > 120) {
        setFeedback(applicantFeedback, 'error', 'Please enter a valid whole-number age (1–120).');
        if (ageInput) ageInput.focus();
        return;
      }
      if (!/^[A-Z0-9-]{3,30}$/.test(passportNumber)) {
        setFeedback(
          applicantFeedback,
          'error',
          'Passport number must be 3–30 letters, numbers, or hyphens.'
        );
        if (passportInput) passportInput.focus();
        return;
      }

      setButtonLoading(
        applicantSubmitBtn,
        true,
        'Save Applicant & Generate OTP',
        'Saving…'
      );

      try {
        const data = await apiFetch('/api/admin/applicants', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            age,
            passportNumber,
            status,
            idPictureDataUrl: selectedPhotoDataUrl,
          }),
        });

        const created = data.applicant;
        lastCreatedOtp = created.otpCode;

        if (createdBanner && createdMeta && createdOtpCode) {
          createdOtpCode.textContent = created.otpCode;
          createdMeta.textContent = `${created.fullName} · Passport ${created.passportNumber} · Share this code so the applicant can view their record on the home page.`;
          createdBanner.hidden = false;
        }

        applicantForm.reset();
        clearPhotoSelection();
        setFeedback(
          applicantFeedback,
          'success',
          `Applicant saved with OTP code ${created.otpCode}.`
        );
        showToast(`Applicant saved. OTP: ${created.otpCode}`);
        await loadApplicants(searchInput ? searchInput.value.trim() : '');
      } catch (err) {
        if (err.message !== 'Unauthorized') {
          setFeedback(applicantFeedback, 'error', err.message);
        }
      } finally {
        setButtonLoading(
          applicantSubmitBtn,
          false,
          'Save Applicant & Generate OTP',
          'Saving…'
        );
      }
    });
  }

  /* --------------------------------------------------------------------------
   * Applicants Directory Table & Actions
   * -------------------------------------------------------------------------- */
  async function loadApplicants(query) {
    try {
      const qs = query ? `?q=${encodeURIComponent(query)}` : '';
      const data = await apiFetch(`/api/admin/applicants${qs}`);
      applicantsCache = Array.isArray(data.applicants) ? data.applicants : [];
      renderApplicants(applicantsCache);
    } catch (err) {
      if (err.message !== 'Unauthorized') {
        showToast(err.message || 'Could not load applicants.');
      }
    }
  }

  function renderApplicants(list) {
    if (!tbody || !emptyState) return;
    tbody.innerHTML = '';

    if (applicantCountEl && !(searchInput && searchInput.value.trim())) {
      applicantCountEl.textContent = String(list.length);
    }

    if (!list.length) {
      emptyState.hidden = false;
      emptyState.textContent =
        searchInput && searchInput.value.trim()
          ? 'No applicants match your search.'
          : 'No visa applicants saved yet. Fill out the form above to register your first applicant and generate an OTP code.';
      return;
    }

    emptyState.hidden = true;

    list.forEach((applicant) => {
      const tr = document.createElement('tr');

      // Applicant cell (thumbnail + name + created date)
      const tdName = document.createElement('td');
      const cellWrap = document.createElement('div');
      cellWrap.className = 'table-applicant-cell';

      if (applicant.idPictureUrl && isSafeImageUrl(applicant.idPictureUrl)) {
        const img = document.createElement('img');
        img.src = applicant.idPictureUrl;
        img.alt = `${applicant.fullName} ID photo`;
        img.className = 'table-avatar';
        cellWrap.appendChild(img);
      } else {
        const placeholder = document.createElement('span');
        placeholder.className = 'table-avatar table-avatar-placeholder';
        placeholder.textContent = (applicant.fullName || '?').trim().charAt(0).toUpperCase();
        cellWrap.appendChild(placeholder);
      }

      const nameMeta = document.createElement('div');
      const nameEl = document.createElement('div');
      nameEl.className = 'table-applicant-name';
      nameEl.textContent = applicant.fullName;
      const dateEl = document.createElement('div');
      dateEl.className = 'table-applicant-date';
      dateEl.textContent = `Added ${formatDate(applicant.createdAt)}`;
      nameMeta.append(nameEl, dateEl);
      cellWrap.appendChild(nameMeta);
      tdName.appendChild(cellWrap);

      // Age cell
      const tdAge = document.createElement('td');
      tdAge.textContent = String(applicant.age);

      // Passport cell
      const tdPassport = document.createElement('td');
      tdPassport.className = 'table-mono';
      tdPassport.textContent = applicant.passportNumber;

      // Status cell
      const tdStatus = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = statusBadgeClass(applicant.status);
      badge.textContent = applicant.status;
      tdStatus.appendChild(badge);

      // OTP cell
      const tdOtp = document.createElement('td');
      const otpWrap = document.createElement('div');
      otpWrap.className = 'table-otp-wrap';
      const otpBadge = document.createElement('span');
      otpBadge.className = 'table-otp-code';
      otpBadge.textContent = applicant.otpCode;
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'table-icon-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => copyText(applicant.otpCode));
      otpWrap.append(otpBadge, copyBtn);
      tdOtp.appendChild(otpWrap);

      // Actions cell
      const tdActions = document.createElement('td');
      tdActions.className = 'text-right';
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'table-actions';

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'table-action-btn';
      viewBtn.textContent = 'View';
      viewBtn.addEventListener('click', () => openApplicantModal(applicant));

      const regenBtn = document.createElement('button');
      regenBtn.type = 'button';
      regenBtn.className = 'table-action-btn';
      regenBtn.textContent = 'New OTP';
      regenBtn.addEventListener('click', () => handleRegenerateOtp(applicant));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'table-action-btn table-action-danger';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => confirmDeleteApplicant(applicant));

      actionsWrap.append(viewBtn, regenBtn, deleteBtn);
      tdActions.appendChild(actionsWrap);

      tr.append(tdName, tdAge, tdPassport, tdStatus, tdOtp, tdActions);
      tbody.appendChild(tr);
    });
  }

  function openApplicantModal(applicant) {
    openModal('Visa Applicant Record', (body) => {
      const card = document.createElement('div');
      card.className = 'applicant-result-card';

      if (applicant.idPictureUrl && isSafeImageUrl(applicant.idPictureUrl)) {
        const photoWrap = document.createElement('div');
        photoWrap.className = 'applicant-result-photo-wrap';
        const img = document.createElement('img');
        img.src = applicant.idPictureUrl;
        img.alt = `${applicant.fullName} ID picture`;
        img.className = 'applicant-result-photo';
        photoWrap.appendChild(img);
        card.appendChild(photoWrap);
      }

      const grid = document.createElement('div');
      grid.className = 'demo-record-grid';
      const fields = [
        ['Full Name', applicant.fullName],
        ['Age', String(applicant.age)],
        ['Passport Number', applicant.passportNumber],
        ['Status', applicant.status],
        ['OTP Code', applicant.otpCode],
        ['Submitted', formatDate(applicant.createdAt)],
      ];
      fields.forEach(([label, val]) => {
        const cell = document.createElement('div');
        cell.className = 'demo-record-field';
        const s = document.createElement('span');
        s.textContent = label;
        const st = document.createElement('strong');
        st.textContent = val;
        if (label === 'OTP Code' || label === 'Passport Number') {
          st.className = 'table-mono';
        }
        cell.append(s, st);
        grid.appendChild(cell);
      });

      card.appendChild(grid);
      body.appendChild(card);
    });
  }

  async function handleRegenerateOtp(applicant) {
    try {
      const data = await apiFetch(
        `/api/admin/applicants/${encodeURIComponent(applicant.id)}/regenerate-otp`,
        { method: 'POST' }
      );
      const updated = data.applicant;
      lastCreatedOtp = updated.otpCode;
      if (createdBanner && createdMeta && createdOtpCode) {
        createdOtpCode.textContent = updated.otpCode;
        createdMeta.textContent = `New OTP generated for ${updated.fullName} (${updated.passportNumber}).`;
        createdBanner.hidden = false;
      }
      showToast(`New OTP for ${updated.fullName}: ${updated.otpCode}`);
      await loadApplicants(searchInput ? searchInput.value.trim() : '');
    } catch (err) {
      if (err.message !== 'Unauthorized') showToast(err.message);
    }
  }

  function confirmDeleteApplicant(applicant) {
    openModal('Delete Applicant Record', (body) => {
      const msg = document.createElement('p');
      msg.textContent = `Are you sure you want to permanently remove ${applicant.fullName} (Passport ${applicant.passportNumber}) and their ID picture?`;

      const row = document.createElement('div');
      row.className = 'modal-confirm-actions';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn-secondary';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', closeModal);

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'btn-danger';
      confirmBtn.textContent = 'Delete Record';
      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Deleting…';
        try {
          await apiFetch(`/api/admin/applicants/${encodeURIComponent(applicant.id)}`, {
            method: 'DELETE',
          });
          closeModal();
          showToast('Applicant record deleted.');
          await loadApplicants(searchInput ? searchInput.value.trim() : '');
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Delete Record';
          if (err.message !== 'Unauthorized') showToast(err.message);
        }
      });

      row.append(cancelBtn, confirmBtn);
      body.append(msg, row);
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      if (searchTimer !== null) window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        loadApplicants(searchInput.value.trim());
      }, 220);
    });
  }

  bootstrap();
})();
