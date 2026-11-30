/**
 * Always-On-Reload Skippable Field Guide Overlay (Milestone 6):
 *  - Zero persistence: NEVER reads or writes localStorage, sessionStorage, or cookies.
 *    Every fresh page load or hard reload opens cleanly with the guide floating over
 *    the live, gently breathing Gen 1 3D vista.
 *  - Smooth 0.35s fade-out via CSS class toggle (`is-hidden`).
 *  - Keyboard skip (Space, Enter, Esc) is handled in capture phase by `main.js` so
 *    pressing Space to dismiss never fires an accidental frame-1 sonar pulse.
 */

export class GuideOverlay {
  constructor() {
    this.el = document.getElementById('field-guide');
    this.skipBtn = document.getElementById('btn-guide-skip');
    this.isOpen = true;
    this.onStateChange = null;

    if (this.el) {
      this.el.classList.remove('is-hidden');
      this.el.setAttribute('aria-hidden', 'false');
    }

    if (this.skipBtn) {
      this.skipBtn.addEventListener('click', () => {
        this.dismiss();
        this.skipBtn.blur();
      });
    }
  }

  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    if (this.el) {
      this.el.classList.remove('is-hidden');
      this.el.setAttribute('aria-hidden', 'false');
    }
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(true);
    }
  }

  dismiss() {
    if (!this.isOpen) return;
    this.isOpen = false;
    if (this.el) {
      this.el.classList.add('is-hidden');
      this.el.setAttribute('aria-hidden', 'true');
    }
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(false);
    }
  }

  toggle() {
    if (this.isOpen) {
      this.dismiss();
    } else {
      this.open();
    }
  }
}
