const TOP = 2, REST = 300

export function reel({ film, stage, phone, solo, changed }) {
  let long = !phone || !!solo || film.classList.contains('long'), waiting = false, loose = false, touching = false, timer = 0
  if (long) film.classList.add('long')
  const extend = () => {
    waiting = false
    if (long) return
    long = true; film.classList.add('long'); changed()
  }
  const tidy = () => {
    if (!loose) return
    const y = scrollY
    if (y > TOP && (touching || film.getBoundingClientRect().bottom > 0)) return
    const before = film.offsetHeight
    loose = false; film.style.height = ''
    if (y > TOP) scrollTo({ top: y - (before - film.offsetHeight), behavior: 'instant' })
    changed()
  }
  const rested = () => { clearTimeout(timer); timer = setTimeout(tidy, REST) }
  addEventListener('scroll', () => {
    if (waiting && scrollY <= TOP) extend()
    if (loose) rested()
  }, { passive: true })
  for (const n of ['touchstart', 'touchend', 'touchcancel']) addEventListener(n, (e) => { touching = e.touches.length > 0; if (loose) rested() }, { passive: true })
  addEventListener('pagehide', () => { if (!solo) try { sessionStorage.setItem('reel', long && film.getBoundingClientRect().bottom < 0 ? '1' : '') } catch {} })
  return {
    long: () => long,
    atTop: () => scrollY <= TOP && !touching,
    extend,
    ready() { if (long) return; if (scrollY <= TOP) extend(); else waiting = true },
    hold() {
      waiting = false
      if (solo) return
      const y = Math.min(Math.max(0, scrollY), film.offsetHeight - stage.offsetHeight)
      if (y <= TOP) return
      film.style.height = `calc(${y}px + 100svh)`; loose = true; rested()
    },
  }
}
