/* The pictures in the text: some steps of one version, drawn by the lab's own machine and played in place.
   components/live/Look.astro makes the markup and finds the steps. A picture is drawn when it comes near the window. */
export const ICON = { play: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 2l12 7-12 7z"/></svg>', pause: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 2h4v14H3zM11 2h4v14h-4z"/></svg>' };

export function looks(lab, calm) {
  const eye = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { eye.unobserve(e.target); begin(e.target); } }), { rootMargin: '300px' });
  document.querySelectorAll('.look').forEach((box) => eye.observe(box));

  function begin(box) {
    const [v, from, to] = ['v', 'from', 'to'].map((k) => +box.dataset[k]), { steps } = lab.stories[v](), says = box.querySelectorAll('.look-say p'), canvas = box.querySelector('canvas'), button = box.querySelector('button'), stage = lab.stage(canvas, { calm });
    let at = to, playing = false, wait = 0;
    const show = (i, instant) => { at = i; stage.set(steps[i].view, { instant }); says.forEach((p, k) => p.classList.toggle('on', k === i - from)); canvas.setAttribute('aria-label', says[i - from].textContent); wait = 1300 + steps[i].say.length * 33; };
    const play = (yes) => { playing = yes; button.innerHTML = yes ? ICON.pause + 'Pause' : ICON.play + (at === to ? 'Play' : 'Go on'); };
    show(to, true); stage.start(); if (!button) return; play(false);
    button.addEventListener('click', () => { if (playing) return play(false); if (at === to) show(from, true); play(true); });
    stage.each((dt) => { if (!playing || !stage.still || (wait -= dt * 1000) > 0) return; if (at < to) show(at + 1); else play(false); });
  }
}
