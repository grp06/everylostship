;(function () {
  const $ = (id) => document.getElementById(id)
  function menu(open) {
    $('menu').classList.toggle('open', open)
    $('toggle').setAttribute('aria-expanded', String(open))
    if (open) $('menu').querySelector('a').focus({ preventScroll: true })
  }
  $('toggle').onclick = () => menu(!$('menu').classList.contains('open'))
  document.addEventListener('focusin', (e) => {
    if (!e.target.closest('header') && $('menu').classList.contains('open')) menu(false)
  })
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#toggle')) menu(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('menu').classList.contains('open')) {
      menu(false)
      $('toggle').focus()
    }
  })
})()
