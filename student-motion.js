(() => {
  function addPointerMotion(page) {
    const view = page.defaultView;
    const motion = view.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const resetters = [];
    const targets = page.querySelectorAll('.skill-card, .practice-hero .primary, .round-arrow, .bottom-nav .nav-item');
    for (const target of targets) {
      const isCard = target.classList.contains('skill-card');
      target.dataset.motion = isCard ? 'tilt' : 'magnetic';
      let bounds;
      let frame = 0;
      function reset() {
        view.cancelAnimationFrame(frame);
        frame = 0;
        bounds = undefined;
        target.removeAttribute('data-tracking');
        for (const property of ['--pull-x', '--pull-y', '--tilt-x', '--tilt-y', '--light-x', '--light-y']) {
          target.style.removeProperty(property);
        }
      }
      target.addEventListener('pointermove', event => {
        if (!motion.matches || event.pointerType !== 'mouse') return;
        bounds ??= target.getBoundingClientRect();
        const clamp = value => Math.max(-1, Math.min(1, value));
        const x = clamp(2 * (event.clientX - bounds.left) / bounds.width - 1);
        const y = clamp(2 * (event.clientY - bounds.top) / bounds.height - 1);
        view.cancelAnimationFrame(frame);
        frame = view.requestAnimationFrame(() => {
          target.setAttribute('data-tracking', '');
          if (isCard) {
            target.style.setProperty('--tilt-x', `${y * 9}deg`);
            target.style.setProperty('--tilt-y', `${-x * 11}deg`);
            target.style.setProperty('--light-x', `${(x + 1) * 50}%`);
            target.style.setProperty('--light-y', `${(y + 1) * 50}%`);
          } else {
            target.style.setProperty('--pull-x', `${x * 5}px`);
            target.style.setProperty('--pull-y', `${y * 4}px`);
          }
        });
      }, {passive: true});
      for (const event of ['pointerleave', 'pointercancel', 'click', 'blur']) {
        target.addEventListener(event, reset);
      }
      resetters.push(reset);
    }
    function resetMotion() {
      for (const reset of resetters) reset();
    }
    page.querySelector('.shell-scroll').addEventListener('scroll', resetMotion, {passive: true});
    motion.addEventListener('change', resetMotion);
  }
  addPointerMotion(document);
})();
