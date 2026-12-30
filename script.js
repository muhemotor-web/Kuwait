/**
 * Kuwait Visa Portal — Frontend UI Demonstration
 * Vanilla JavaScript (ES6+) — No backend, no external API calls, no real data collection.
 */

(function () {
  'use strict';

  /* --------------------------------------------------------------------------
   * 1. Content Data (Non-impersonating demonstration content)
   * -------------------------------------------------------------------------- */
  const HERO_SLIDES = [
    {
      titleEn: 'International Mobility & Workforce Overview',
      titleAm: 'የዓለም አቀፍ የሥራ እንቅስቃሴና የሰው ኃይል አጠቃላይ እይታ',
    },
    {
      titleEn: 'Bilateral Cooperation & Skills Standards',
      titleAm: 'የሁለትዮሽ ትብብር እና የክህሎት ደረጃዎች',
    },
    {
      titleEn: 'Digital Visa Information Framework',
      titleAm: 'ዲጂታል የቪዛ መረጃ ማዕቀፍ',
    },
    {
      titleEn: 'Technical & Vocational Training Network',
      titleAm: 'የቴክኒክ እና ሙያ ስልጠና መረብ',
    },
    {
      titleEn: 'Regional Employment & Advisory Services',
      titleAm: 'ክልላዊ የሥራ እና የምክር አገልግሎቶች',
    },
  ];

  const NEWS_ARTICLES = [
    {
      date: 'June 24, 2026',
      title: 'New National Skills Program Launched',
      image: './assets/news-1.jpg',
      alt: 'Trainees collaborating at engineering workbenches in a modern skills center',
      body: 'This sample announcement illustrates how press releases open inside the portal interface. The program highlights modular technical training, updated vocational equipment, and standardized assessment pathways designed for emerging service and engineering roles.',
    },
    {
      date: 'May 12, 2026',
      title: 'Labor Rights Reform Signed Into Law',
      image: './assets/news-2.jpg',
      alt: 'Policy folders and signing table inside a sunlit civic council chamber',
      body: 'This sample summary demonstrates editorial card interaction. Updated labor guidance focuses on transparent employment contracts, clear onboarding expectations, and accessible dispute-resolution guidance for both employers and employees.',
    },
    {
      date: 'April 3, 2026',
      title: 'Nationwide Youth Employment Drive',
      image: './assets/news-3.jpg',
      alt: 'Young professionals attending a modern career and skills exhibition hall',
      body: 'This demonstration article preview showcases career-fair coverage within the timeline layout. Regional exhibitions connect newly trained graduates with employers across hospitality, logistics, and digital operations.',
    },
  ];

  const RESOURCE_DETAILS = [
    {
      title: 'Making a positive difference',
      body: 'Demonstration overview covering sustainable operational practices, long-term workforce development initiatives, and community-focused skills partnerships highlighted in this layout.',
    },
    {
      title: 'Over 135 years of resources',
      body: 'Demonstration historical summary presenting how structured institutional timelines and archival milestones can be displayed inside the portal modal.',
    },
    {
      title: 'Delivering for shareholders',
      body: 'Demonstration performance overview illustrating how summary reports and stakeholder updates appear when linked from the three-column resource cards.',
    },
  ];


  /* --------------------------------------------------------------------------
   * 2. Mobile Navigation Drawer
   * -------------------------------------------------------------------------- */
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');

  function setMobileMenuOpen(open) {
    if (!mobileMenuBtn || !mobileMenu) return;
    mobileMenuBtn.setAttribute('aria-expanded', String(open));
    mobileMenu.hidden = !open;
  }

  if (mobileMenuBtn && mobileMenu) {
    mobileMenuBtn.addEventListener('click', () => {
      const isExpanded = mobileMenuBtn.getAttribute('aria-expanded') === 'true';
      setMobileMenuOpen(!isExpanded);
    });

    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => setMobileMenuOpen(false));
    });
  }

  /* --------------------------------------------------------------------------
   * 3. Active Navigation Highlighting on Scroll
   * -------------------------------------------------------------------------- */
  const navLinks = Array.from(document.querySelectorAll('.desktop-nav .nav-link'));
  const observedSections = navLinks
    .map((link) => {
      const href = link.getAttribute('href');
      return href && href.startsWith('#') ? document.querySelector(href) : null;
    })
    .filter(Boolean);

  if ('IntersectionObserver' in window && observedSections.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = `#${entry.target.id}`;
          navLinks.forEach((link) => {
            link.classList.toggle('active', link.getAttribute('href') === id);
          });
        });
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: 0.01 }
    );
    observedSections.forEach((sec) => observer.observe(sec));
  }

  /* --------------------------------------------------------------------------
   * 4. Hero Carousel
   * -------------------------------------------------------------------------- */
  const slides = Array.from(document.querySelectorAll('.carousel-slide'));
  const dots = Array.from(document.querySelectorAll('.carousel-dot'));
  const captionEn = document.getElementById('hero-caption-en');
  const captionAm = document.getElementById('hero-caption-am');
  const prevBtn = document.getElementById('btn-prev-slide');
  const nextBtn = document.getElementById('btn-next-slide');
  const carouselTrack = document.getElementById('hero-carousel');

  let currentSlide = 0;
  let slideTimer = null;
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function goToSlide(index) {
    if (!slides.length) return;
    currentSlide = (index + slides.length) % slides.length;

    slides.forEach((slide, i) => {
      const isActive = i === currentSlide;
      slide.classList.toggle('active', isActive);
      slide.setAttribute('aria-hidden', String(!isActive));
    });

    dots.forEach((dot, i) => {
      const isActive = i === currentSlide;
      dot.classList.toggle('active', isActive);
      dot.setAttribute('aria-selected', String(isActive));
    });

    const meta = HERO_SLIDES[currentSlide];
    if (captionEn && meta) captionEn.textContent = meta.titleEn;
    if (captionAm && meta) captionAm.textContent = meta.titleAm;
  }

  function startCarousel() {
    stopCarousel();
    if (prefersReducedMotion || slides.length <= 1) return;
    slideTimer = window.setInterval(() => goToSlide(currentSlide + 1), 5500);
  }

  function stopCarousel() {
    if (slideTimer !== null) {
      window.clearInterval(slideTimer);
      slideTimer = null;
    }
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      goToSlide(currentSlide - 1);
      startCarousel();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      goToSlide(currentSlide + 1);
      startCarousel();
    });
  }

  dots.forEach((dot, idx) => {
    dot.addEventListener('click', () => {
      goToSlide(idx);
      startCarousel();
    });
  });

  if (carouselTrack) {
    carouselTrack.addEventListener('mouseenter', stopCarousel);
    carouselTrack.addEventListener('mouseleave', startCarousel);
    carouselTrack.addEventListener('focusin', stopCarousel);
    carouselTrack.addEventListener('focusout', startCarousel);
  }

  goToSlide(0);
  startCarousel();

  /* --------------------------------------------------------------------------
   * 5. Modal & Toast Helpers (No window.alert)
   * -------------------------------------------------------------------------- */
  const modalOverlay = document.getElementById('portal-modal');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const toastEl = document.getElementById('toast-notice');
  let toastTimer = null;
  let lastFocusedEl = null;

  function openModal(title, contentBuilder) {
    if (!modalOverlay || !modalTitle || !modalBody) return;
    lastFocusedEl = document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = '';
    if (typeof contentBuilder === 'function') {
      contentBuilder(modalBody);
    }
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
    }, 200);
  }

  if (modalCloseBtn) {
    modalCloseBtn.addEventListener('click', closeModal);
  }

  if (modalOverlay) {
    modalOverlay.addEventListener('click', (event) => {
      if (event.target === modalOverlay) closeModal();
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (modalOverlay && !modalOverlay.hidden) closeModal();
      if (mobileMenu && !mobileMenu.hidden) setMobileMenuOpen(false);
    }
  });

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
    }, 3200);
  }

  /* --------------------------------------------------------------------------
   * 6. Six-Digit OTP Demonstration Input & Local Validation
   * -------------------------------------------------------------------------- */
  const otpForm = document.getElementById('otp-form');
  const otpInputs = Array.from(document.querySelectorAll('.otp-digit'));
  const otpFeedback = document.getElementById('otp-feedback');
  const otpSubmitBtn = document.getElementById('otp-submit-btn');
  const otpClearBtn = document.getElementById('otp-clear-btn');

  function getOtpCode() {
    return otpInputs.map((input) => input.value).join('');
  }

  function clearOtpFeedback() {
    if (otpFeedback) {
      otpFeedback.hidden = true;
      otpFeedback.textContent = '';
      otpFeedback.className = 'otp-feedback';
    }
    otpInputs.forEach((input) => input.classList.remove('is-error'));
  }

  function setOtpFeedback(type, message) {
    if (!otpFeedback) return;
    otpFeedback.textContent = message;
    otpFeedback.className = `otp-feedback ${type}`;
    otpFeedback.hidden = false;
    if (type === 'error') {
      otpInputs.forEach((input) => {
        if (!input.value) input.classList.add('is-error');
      });
    }
  }

  function syncFilledState() {
    otpInputs.forEach((input) => {
      input.classList.toggle('is-filled', /^\d$/.test(input.value));
    });
  }

  function clearOtpInputs(focusFirst = true) {
    otpInputs.forEach((input) => {
      input.value = '';
      input.classList.remove('is-filled', 'is-error');
    });
    clearOtpFeedback();
    if (focusFirst && otpInputs[0]) otpInputs[0].focus();
  }

  function fillCode(code) {
    const digits = String(code).replace(/\D/g, '').slice(0, otpInputs.length);
    otpInputs.forEach((input, i) => {
      input.value = digits[i] || '';
    });
    syncFilledState();
    clearOtpFeedback();
  }

  otpInputs.forEach((input, index) => {
    input.addEventListener('input', () => {
      const cleaned = input.value.replace(/\D/g, '');
      input.value = cleaned.slice(-1);
      syncFilledState();
      clearOtpFeedback();
      if (input.value && index < otpInputs.length - 1) {
        otpInputs[index + 1].focus();
      }
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace') {
        if (!input.value && index > 0) {
          otpInputs[index - 1].value = '';
          otpInputs[index - 1].focus();
          syncFilledState();
          event.preventDefault();
        }
      } else if (event.key === 'ArrowLeft' && index > 0) {
        otpInputs[index - 1].focus();
        event.preventDefault();
      } else if (event.key === 'ArrowRight' && index < otpInputs.length - 1) {
        otpInputs[index + 1].focus();
        event.preventDefault();
      }
    });

    input.addEventListener('paste', (event) => {
      event.preventDefault();
      const pasted = (event.clipboardData || window.clipboardData)
        .getData('text')
        .replace(/\D/g, '')
        .slice(0, otpInputs.length);
      if (!pasted) return;
      fillCode(pasted);
      const nextIndex = Math.min(pasted.length, otpInputs.length - 1);
      otpInputs[nextIndex].focus();
    });

    input.addEventListener('focus', () => input.select());
  });

  function isSafeApplicantImageUrl(url) {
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

  function formatApplicantDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }

  function getStatusBadgeClass(status) {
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

  if (otpClearBtn) {
    otpClearBtn.addEventListener('click', () => clearOtpInputs(true));
  }

  if (otpForm) {
    otpForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearOtpFeedback();

      const code = getOtpCode();
      if (!/^\d{6}$/.test(code)) {
        setOtpFeedback(
          'error',
          'Please enter all 6 numeric digits (0–9) to check your applicant record.'
        );
        const firstEmpty = otpInputs.find((input) => !/^\d$/.test(input.value));
        if (firstEmpty) firstEmpty.focus();
        return;
      }

      const btnLabel = otpSubmitBtn ? otpSubmitBtn.querySelector('.btn-label') : null;
      const spinner = otpSubmitBtn ? otpSubmitBtn.querySelector('.spinner') : null;
      if (otpSubmitBtn) otpSubmitBtn.disabled = true;
      if (btnLabel) btnLabel.textContent = 'Checking…';
      if (spinner) spinner.hidden = false;

      try {
        const response = await fetch('/api/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ otp: code }),
        });

        let payload = {};
        try {
          payload = await response.json();
        } catch {
          payload = {};
        }

        if (!response.ok || !payload.found || !payload.applicant) {
          otpInputs.forEach((input) => input.classList.add('is-error'));
          setOtpFeedback(
            'error',
            payload.error || 'No applicant record matches this 6-digit OTP code.'
          );
          return;
        }

        const applicant = payload.applicant;
        setOtpFeedback(
          'success',
          `Applicant record found for ${applicant.fullName}.`
        );

        openModal('Visa Applicant Information', (body) => {
          const card = document.createElement('div');
          card.className = 'applicant-result-card';

          const topBanner = document.createElement('div');
          topBanner.className = 'applicant-result-top';
          const titleWrap = document.createElement('div');
          const nameHeading = document.createElement('p');
          nameHeading.className = 'applicant-result-name';
          nameHeading.textContent = applicant.fullName;
          const otpLine = document.createElement('p');
          otpLine.className = 'applicant-result-sub';
          otpLine.textContent = `OTP Code: ${applicant.otpCode}`;
          titleWrap.append(nameHeading, otpLine);

          const statusBadge = document.createElement('span');
          statusBadge.className = getStatusBadgeClass(applicant.status);
          statusBadge.textContent = applicant.status;
          topBanner.append(titleWrap, statusBadge);
          card.appendChild(topBanner);

          if (applicant.idPictureUrl && isSafeApplicantImageUrl(applicant.idPictureUrl)) {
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
            ['Date Recorded', formatApplicantDate(applicant.createdAt)],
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
      } catch {
        setOtpFeedback(
          'error',
          'Unable to verify your OTP right now. Please check your connection and try again.'
        );
      } finally {
        if (otpSubmitBtn) otpSubmitBtn.disabled = false;
        if (btnLabel) btnLabel.textContent = 'Submit OTP';
        if (spinner) spinner.hidden = true;
      }
    });
  }

  /* --------------------------------------------------------------------------
   * 7. News Cards & Resource Card Modals
   * -------------------------------------------------------------------------- */
  document.querySelectorAll('.news-card').forEach((card) => {
    function showArticle() {
      const idx = Number(card.getAttribute('data-news-id'));
      const item = NEWS_ARTICLES[idx];
      if (!item) return;
      openModal(item.title, (body) => {
        const img = document.createElement('img');
        img.src = item.image;
        img.alt = item.alt;
        img.className = 'modal-news-img';
        img.referrerPolicy = 'no-referrer';

        const meta = document.createElement('p');
        meta.className = 'modal-meta';
        meta.textContent = `${item.date} · Sample Announcement`;

        const text = document.createElement('p');
        text.textContent = item.body;

        body.append(img, meta, text);
      });
    }

    card.addEventListener('click', showArticle);
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showArticle();
      }
    });
  });

  document.querySelectorAll('.feature-card').forEach((card) => {
    card.addEventListener('click', (event) => {
      const idx = Number(card.getAttribute('data-resource-id'));
      const item = RESOURCE_DETAILS[idx];
      if (!item) return;
      event.preventDefault();
      openModal(item.title, (body) => {
        const tag = document.createElement('p');
        tag.className = 'modal-meta';
        tag.textContent = 'Resource Preview · Demonstration Content';
        const p = document.createElement('p');
        p.textContent = item.body;
        body.append(tag, p);
      });
    });
  });

  /* --------------------------------------------------------------------------
   * 8. Contact Us Modal (Replaces alert())
   * -------------------------------------------------------------------------- */
  const contactOpenBtn = document.getElementById('contact-open-btn');
  if (contactOpenBtn) {
    contactOpenBtn.addEventListener('click', () => {
      openModal('Contact Us (Demonstration Form)', (body) => {
        const intro = document.createElement('p');
        intro.className = 'demo-record-note';
        intro.style.marginTop = '0';
        intro.textContent =
          'This sample contact dialog does not send messages or store personal information.';

        const form = document.createElement('form');
        form.className = 'contact-form';

        const nameWrap = document.createElement('div');
        const nameLabel = document.createElement('label');
        nameLabel.className = 'form-label';
        nameLabel.setAttribute('for', 'demo-contact-name');
        nameLabel.textContent = 'Full Name (sample)';
        const nameInput = document.createElement('input');
        nameInput.id = 'demo-contact-name';
        nameInput.type = 'text';
        nameInput.className = 'form-control';
        nameInput.placeholder = 'e.g., Alex Morgan';
        nameInput.required = true;
        nameWrap.append(nameLabel, nameInput);

        const msgWrap = document.createElement('div');
        const msgLabel = document.createElement('label');
        msgLabel.className = 'form-label';
        msgLabel.setAttribute('for', 'demo-contact-msg');
        msgLabel.textContent = 'Message';
        const msgInput = document.createElement('textarea');
        msgInput.id = 'demo-contact-msg';
        msgInput.rows = 3;
        msgInput.className = 'form-control';
        msgInput.placeholder = 'Write a brief sample message…';
        msgInput.required = true;
        msgWrap.append(msgLabel, msgInput);

        const submit = document.createElement('button');
        submit.type = 'submit';
        submit.className = 'btn-primary';
        submit.textContent = 'Preview Submit';

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          closeModal();
          showToast('Demo form preview submitted — no data was transmitted.');
        });

        form.append(nameWrap, msgWrap, submit);
        body.append(intro, form);
      });
    });
  }

  /* --------------------------------------------------------------------------
   * 9. Footer Social Demo Buttons
   * -------------------------------------------------------------------------- */
  document.querySelectorAll('.social-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-social') || 'Social';
      showToast(`${name} link is disabled in this frontend demonstration.`);
    });
  });
})();
