/**
 * MobileManager detects mobile/touch devices, tracks viewport orientation
 * (portrait vs. landscape), manages the "Rotate Your Device" portrait guard,
 * and computes an optimal mobile pixel ratio for crisp visuals at smooth FPS.
 */
export class MobileManager {
  constructor({ onStateChange = null } = {}) {
    this.onStateChange = onStateChange;

    this.isMobile = false;
    this.isPortrait = false;
    this.viewportWidth = window.innerWidth;
    this.viewportHeight = window.innerHeight;

    this.rotateOverlayEl = null;
    this.fullscreenBtnEl = null;

    this._buildRotateOverlay();
    this.refresh(false);
    this._bindEvents();

    if (typeof window !== 'undefined') {
      window.__rocMobile = this;
    }
  }

  static detectMobileDevice() {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return false;
    }

    // Optional URL query override (?mobile=1 or ?mobile=0) for desktop testing
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mobile') === '1' || params.get('mobile') === 'true') return true;
      if (params.get('mobile') === '0' || params.get('mobile') === 'false') return false;
    } catch (e) { }

    if (navigator.userAgentData && navigator.userAgentData.mobile === true) {
      return true;
    }

    const ua = navigator.userAgent || navigator.vendor || '';
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
      return true;
    }

    // iPadOS 13+ reports MacIntel desktop UA with multi-touch support
    if (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1) {
      return true;
    }

    // Coarse pointer + no hover (matches touch phones/tablets and Chrome DevTools mobile emulation)
    if (typeof window.matchMedia === 'function') {
      const coarseNoHover = window.matchMedia('(pointer: coarse) and (hover: none)').matches;
      if (coarseNoHover) return true;

      const coarseSmallScreen =
        window.matchMedia('(pointer: coarse)').matches &&
        Math.min(window.innerWidth, window.innerHeight) <= 920;
      if (coarseSmallScreen) return true;
    }

    return false;
  }

  _getViewportDimensions() {
    const vv = window.visualViewport;
    const w = Math.round(vv ? vv.width : window.innerWidth) || window.innerWidth || 1;
    const h = Math.round(vv ? vv.height : window.innerHeight) || window.innerHeight || 1;
    return { width: w, height: h };
  }

  /**
   * Computes pixel ratio:
   * - Desktop: locked at 1.0 (matches original high-FPS 1080p/1440p pipeline).
   * - Mobile: scales up from blurry 360p CSS px using devicePixelRatio (up to 2.0),
   *   bounded to a ~1.35M pixel budget (~1560x860 max) for crisp visuals + 60 FPS.
   */
  getOptimalPixelRatio(width = this.viewportWidth, height = this.viewportHeight) {
    if (!this.isMobile) {
      return 1.0;
    }
    const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1.0;
    const cappedDpr = Math.min(rawDpr, 2.0);
    const area = Math.max(1, width * height);
    const MAX_MOBILE_PIXELS = 1380000; // ~1600x860 ceiling balances sharpness & GPU fill-rate
    const budgetDpr = Math.sqrt(MAX_MOBILE_PIXELS / area);
    return Math.max(1.0, Math.min(cappedDpr, budgetDpr));
  }

  _buildRotateOverlay() {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('mobile-rotate-overlay');
    if (el) {
      this.rotateOverlayEl = el;
      return;
    }

    el = document.createElement('div');
    el.id = 'mobile-rotate-overlay';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="rotate-card">
        <div class="rotate-icon-stage" aria-hidden="true">
          <svg class="rotate-phone-svg" viewBox="0 0 80 120" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="14" y="8" width="52" height="104" rx="9" stroke="currentColor" stroke-width="4" fill="rgba(15, 23, 42, 0.85)"/>
            <line x1="33" y1="16" x2="47" y2="16" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity="0.65"/>
            <circle cx="40" cy="101" r="3.5" fill="#fbbf24"/>
            <path d="M28 56 L40 44 L52 56 M40 45 L40 74" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="rotate-badge">ROC AND LOAD! · MOBILE</div>
        <h2 class="rotate-title">GIRE SEU CELULAR</h2>
        <p class="rotate-desc">Vire o dispositivo para a posição <strong>horizontal (paisagem)</strong> para jogar.</p>
      </div>
    `;

    document.body.appendChild(el);
    this.rotateOverlayEl = el;
  }

  _bindEvents() {
    const handleUpdate = () => this.refresh(true);
    window.addEventListener('resize', handleUpdate, { passive: true });
    window.addEventListener('orientationchange', () => {
      handleUpdate();
      // Mobile browsers often settle visualViewport dimensions ~120-250ms after orientationchange
      setTimeout(handleUpdate, 120);
      setTimeout(handleUpdate, 300);
    }, { passive: true });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleUpdate, { passive: true });
    }
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.addEventListener === 'function') {
      window.screen.orientation.addEventListener('change', handleUpdate);
    }

    // Enter fullscreen as soon as the mobile user touches preloader, rotate guard, or menu
    // so the browser is ALREADY in fullscreen before they tap JOGAR!
    const onEarlyMobileGesture = (e) => {
      if (!this.isMobile || this.isFullscreenActive()) return;
      const target = e.target;
      if (target && target.closest && target.closest('#fs-toggle-btn')) return;
      if (
        target &&
        target.closest &&
        (target.closest('#loading-screen') ||
          target.closest('#mobile-rotate-overlay') ||
          target.closest('#start-modal'))
      ) {
        this.tryEnterLandscapeFullscreen();
      }
    };
    window.addEventListener('touchend', onEarlyMobileGesture, { capture: true, passive: true });
    window.addEventListener('click', onEarlyMobileGesture, { capture: true, passive: true });
  }

  refresh(emitCallback = true) {
    const prevMobile = this.isMobile;
    const prevPortrait = this.isPortrait;

    const { width, height } = this._getViewportDimensions();
    this.viewportWidth = width;
    this.viewportHeight = height;

    this.isMobile = MobileManager.detectMobileDevice();
    this.isPortrait = this.isMobile && height > width;

    if (typeof window !== 'undefined') {
      window.isMobileTouchMode = this.isMobile;
      window.isPortraitBlocked = this.isPortrait;
    }

    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.toggle('is-mobile', this.isMobile);
      root.classList.toggle('can-fullscreen', this.isMobile && this.isFullscreenSupported());
      root.classList.toggle('is-portrait', this.isPortrait);
      root.classList.toggle('is-landscape', this.isMobile && !this.isPortrait);
      root.style.setProperty('--app-vw', `${width}px`);
      root.style.setProperty('--app-vh', `${height}px`);
    }

    if (this.rotateOverlayEl) {
      const showRotate = this.isMobile && this.isPortrait;
      this.rotateOverlayEl.classList.toggle('is-visible', showRotate);
      this.rotateOverlayEl.setAttribute('aria-hidden', showRotate ? 'false' : 'true');
    }

    if (emitCallback && (prevMobile !== this.isMobile || prevPortrait !== this.isPortrait)) {
      if (typeof this.onStateChange === 'function') {
        this.onStateChange({
          isMobile: this.isMobile,
          isPortrait: this.isPortrait,
          prevMobile,
          prevPortrait,
        });
      }
    }
  }

  isFullscreenSupported() {
    if (typeof document === 'undefined') return false;
    const docEl = document.documentElement;
    return Boolean(
      docEl &&
      (docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.msRequestFullscreen)
    );
  }

  isFullscreenActive() {
    if (typeof document === 'undefined') return false;
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  /**
   * Enters immersive landscape fullscreen if not already active.
   * Entering early (on first touch in preloader/rotate/menu) lets the OS toast clear
   * BEFORE the player presses JOGAR, while keeping JOGAR as a guaranteed fallback.
   */
  tryEnterLandscapeFullscreen() {
    if (!this.isMobile || typeof document === 'undefined') return;
    if (this.isFullscreenActive()) {
      if (window.screen?.orientation?.lock) {
        try { window.screen.orientation.lock('landscape').catch(() => { }); } catch (e) { }
      }
      return;
    }

    const docEl = document.documentElement;
    const requestFs =
      docEl.requestFullscreen ||
      docEl.webkitRequestFullscreen ||
      docEl.msRequestFullscreen;

    if (requestFs) {
      try {
        const res = requestFs.call(docEl, { navigationUI: 'hide' });
        if (res && typeof res.then === 'function') {
          res
            .then(() => {
              if (window.screen?.orientation?.lock) {
                window.screen.orientation.lock('landscape').catch(() => { });
              }
            })
            .catch(() => { });
        }
      } catch (e) { }
    }
  }

  toggleFullscreen() {
    if (typeof document === 'undefined') return;
    if (this.isFullscreenActive()) {
      const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFs) {
        try { exitFs.call(document).catch?.(() => { }); } catch (e) { }
      }
    } else {
      this.tryEnterLandscapeFullscreen();
    }
  }
}
