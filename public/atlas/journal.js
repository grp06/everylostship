// State is local to a single open dialog. Never persist prompts, notes or grant keys.
window.atlasJournal = (() => {
  const icons = {
    close: 'M5 5l14 14M19 5 5 19',
    map: 'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2ZM9 3v15m6-12v15',
    refresh: 'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
    history: 'M5 4h14v17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 4v17M11 9h5m-5 4h4',
    link: 'M10 14l4-4m-6 0L5 13a4 4 0 1 0 6 6l3-3m2-2 3-3a4 4 0 0 0-6-6l-3 3',
    anchor: 'M12 8v13M8 11h8M5 15H2l1 4m16-4h3l-1 4M2 15q10 12 20 0M15 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    wave: 'M2 8q3-4 7 0t7 0q3-3 6 0M2 14q3-4 7 0t7 0q3-3 6 0M2 20q3-4 7 0t7 0q3-3 6 0',
    check: 'M4 13l5 5L20 6',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    back: 'M20 12H4m6-6-6 6 6 6',
    lock: 'M6 11h12v10H6ZM8 11V7a4 4 0 0 1 8 0v4M12 15v2',
    compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-2 6-6 2 2-6Z',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  }
  function icon(name) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    n.setAttribute('viewBox', '0 0 24 24')
    n.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(n.namespaceURI, 'path')
    path.setAttribute('d', icons[name])
    n.append(path)
    return n
  }
  function add(parent, tag, label, cls) {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (label) n.textContent = label
    parent.append(n)
    return n
  }
  function button(parent, text, fn, cls = 'plain', glyph) {
    const n = add(parent, 'button', text, cls)
    n.type = 'button'
    n.onclick = fn
    if (glyph) n.prepend(icon(glyph))
    return n
  }
  function glyphButton(parent, label, glyph, fn) {
    const btn = button(parent, '', fn, 'glyph', glyph)
    btn.setAttribute('aria-label', label)
    btn.title = label
    return btn
  }
  const when = (t, opts = { month: 'short', day: 'numeric', year: 'numeric' }) =>
    new Date(t).toLocaleString('en-US', opts)
  const clock = (t) => when(t, { hour: 'numeric', minute: '2-digit' })
  const words = (x) => String(x || '').replaceAll('_', ' ')
  const sentence = (x) => words(x).replace(/^./, (c) => c.toUpperCase())
  const count = (n, s, plural = s + 's') => n + ' ' + (n === 1 ? s : plural)
  const status = {
    waiting: 'Waiting for agent',
    assigned: 'Assignment accepted',
    between: 'Awaiting next assignment',
    complete: 'Completed',
    expired: 'Expired',
    stopped: 'Stopped',
  }
  const active = (t) => t.access === 'open' && t.status !== 'complete'
  const describe = (t) => (t.saved ? count(t.saved, 'entry', 'entries') + ' saved' : status[t.status])
  const granularity = (t) =>
    t.mode === 'campaign' ? 'Ship research' :
      t.scope ? t.scope.radiusKm + ' km radius' : t.question ? 'Area research' : 'Catalog expedition'
  const coordinate = (t) =>
    t.scope && t.grid
      ? Math.abs(t.scope.lat).toFixed(2) +
        '°' +
        (t.scope.lat >= 0 ? 'N' : 'S') +
        ' ' +
        Math.abs(t.scope.lon).toFixed(2) +
        '°' +
        (t.scope.lon >= 0 ? 'E' : 'W')
      : ''
  function open({
    api,
    owner,
    focus,
    revoke,
    forgetKey,
    link,
    refreshBackground,
    canCopy,
    copy,
    view,
    resume,
    logout,
    signIn,
    selectedName,
  }) {
    const dlg = add(document.body, 'dialog', null, 'journal')
    dlg.setAttribute('aria-labelledby', 'journal-heading')
    const bar = add(dlg, 'div', null, 'j-bar')
    const mark = add(bar, 'img')
    mark.src = '/atlas/boat.webp'
    mark.alt = ''
    const heading = add(bar, 'h2', 'My logbook')
    heading.id = 'journal-heading'
    heading.tabIndex = -1
    heading.autofocus = true
    const hub = add(bar, 'div', null, 'j-hub')
    hub.setAttribute('role', 'navigation')
    hub.setAttribute('aria-label', 'Manage contributions')
    for (const [title, path] of [
      ['Contributions', '/community.html?view=me'],
      ['Archive log', '/archive.html#log'],
    ]) add(hub, 'a', title).href = path
    let review
    const reviewButton = button(hub, 'Review evidence', openReview, 'plain')
    const controls = add(bar, 'div', null, 'j-tools')
    add(controls, 'span', owner.alias, 'j-alias')
    button(controls, 'Sign out', () =>
      mutate(async () => {
        await api('/api/auth/logout', {})
        logout()
        close()
      }),
    )
    glyphButton(controls, 'Refresh', 'refresh', () => refresh(true))
    const closeButton = glyphButton(controls, 'Back to atlas', 'close', () => close())
    closeButton.id = 'journal-close'
    const alert = add(dlg, 'div', null, 'j-error')
    alert.setAttribute('role', 'alert')
    const columns = add(dlg, 'div', null, 'j-columns')
    const rail = add(columns, 'div', null, 'j-rail')
    const nav = add(rail, 'div', null, 'j-nav')
    const tripsBtn = button(nav, 'Expeditions', () => switchTab(false), 'tab', 'history')
    const activityBtn = button(nav, 'Follow-ups', () => switchTab(true), 'tab', 'link')
    const search = add(rail, 'label', null, 'j-search')
    search.append(icon('search'))
    const input = add(search, 'input')
    input.type = 'search'
    input.maxLength = 80
    input.placeholder = 'Search places or ships'
    input.setAttribute('aria-label', input.placeholder)
    const list = add(rail, 'div', null, 'j-list')
    const sheet = add(columns, 'section', null, 'j-sheet')
    const back = button(
      sheet,
      'Expeditions',
      () => {
        showList()
        list.querySelector('[aria-current=true]')?.focus()
      },
      'j-back',
      'back',
    )
    const scroll = add(sheet, 'div', null, 'j-scroll')
    const bottom = add(sheet, 'div', null, 'j-foot')
    const live = add(dlg, 'div', null, 'j-live')
    live.setAttribute('role', 'status')
    let tripId = focus,
      data,
      replyId,
      trips = [],
      next,
      isActivity = false,
      activity = [],
      moreActivity,
      filter = 'all'
    let version = 0,
      historyVersion = 0,
      feedVersion = 0,
      timer,
      delay,
      busy = false,
      failures = 0
    const events = new AbortController()
    function openReview() {
      if (review || busy) return
      clearTimeout(timer)
      const panel = add(dlg, 'section', null, 'j-review')
      review = panel
      columns.hidden = true
      const bar = add(panel, 'div', null, 'j-review-bar')
      button(bar, 'Logbook', () => leave(), 'plain', 'back')
      const title = add(bar, 'h3', 'Evidence review')
      title.tabIndex = -1
      title.focus()
      const tools = add(panel, 'div', null, 'j-review-tools')
      const groups = add(tools, 'div', null, 'j-filters')
      const field = add(tools, 'input')
      field.type = 'search'
      field.placeholder = 'Ship, place or source'
      field.setAttribute('aria-label', 'Search private evidence')
      field.maxLength = 80
      const select = add(tools, 'select')
      select.setAttribute('aria-label', 'Evidence type')
      for (const [key, label] of Object.entries({
        all: 'All evidence',
        ready: 'Can share',
        lead: 'Needs checking',
        blocked: 'Unread sources',
      }))
        select.add(new Option(label, key))
      const pages = add(panel, 'div', null, 'j-review-pages')
      add(
        pages,
        'p',
        'Only you can see this queue. Check the original before sharing. Setting a lead aside keeps it in your logbook.',
        'j-note',
      )
      const cards = add(pages, 'div')
      const status = add(panel, 'div', null, 'j-review-status')
      status.setAttribute('role', 'status')
      let group = 'inbox',
        offset = 0,
        seq = 0,
        debounce
      const tabs = {}
      const labels = { inbox: 'Inbox', saved: 'Saved', dismissed: 'Set aside' }
      for (const [k, label] of Object.entries(labels)) {
        tabs[k] = button(
          groups,
          label,
          () => {
            group = k
            load(0)
          },
          'tab',
        )
      }
      function leave(id) {
        if (busy) return
        clearTimeout(debounce)
        review = null
        panel.remove()
        columns.hidden = false
        reviewButton.focus()
        if (id) {
          input.value = ''
          switchTab(false)
          choose(id)
        } else refresh(true)
      }
      async function change(fn, message) {
        if (busy) return
        busy = true
        status.textContent = 'Updating…'
        try {
          const result = await fn()
          if (panel.isConnected) await load(offset, typeof result === 'string' ? result : message)
        } catch (e) {
          fail(e)
        } finally {
          busy = false
        }
      }
      function fail(e) {
        if (e.status === 401 || e.status === 403) return notice(e)
        status.textContent =
          e.status === 409 ? e.message : 'Could not confirm the latest evidence. Check again before retrying.'
        button(status, 'Refresh queue', () => load(offset))
      }
      async function load(start, message = '') {
        const current = ++seq
        status.textContent = 'Checking your logbook…'
        try {
          const resultGroup = group
          const result = await read({
            view: 'review',
            group,
            search: field.value.trim(),
            category: select.value,
            offset: start,
          })
          if (current !== seq || !panel.isConnected) return
          if (result.alias !== owner.alias) return close()
          if (start && !result.entries.length) return load(message ? start - 12 : 0, message)
          offset = start
          for (const [key, tab] of Object.entries(tabs)) {
            tab.setAttribute('aria-pressed', String(group === key))
            tab.textContent = labels[key] + ' ' + result.counts[key]
          }
          cards.replaceChildren()
          const pos = pages.scrollTop
          if (!result.entries.length)
            add(
              cards,
              'p',
              field.value || select.value !== 'all'
                ? 'No matches. Try another source or filter.'
                : group === 'inbox'
                  ? 'Your inbox is clear. New private sources will appear here.'
                  : 'No evidence here yet.',
              'j-hint',
            )
          for (const item of result.entries) {
            const card = finding(cards, item)
            for (const note of item.relatedNotes || []) {
              const line = add(card, 'p', 'Field notes citing this source · ', 'j-meta')
              const a = add(line, 'a', note.name + ' ↗')
              a.href = '/field-notes#' + note.slug
              a.target = '_blank'
              a.rel = 'noreferrer'
            }
            if (item.recheckStatus) {
              const state = {
                active: 'Recheck in progress',
                ended: 'Recheck ended without a report',
                reported: 'Recheck reported',
              }
              const check = add(card, 'details', null, 'j-related')
              add(
                check,
                'summary',
                state[item.recheckStatus] +
                  ' · ' +
                  count(item.readings.length, 'source entry', 'source entries'),
              )
              add(
                check,
                'p',
                'Match the vessel and date with your original passage. Check whether the second source repeats the first or describes a later salvage.',
              )
              for (const row of item.readings) {
                const line = add(check, 'p', null, 'j-meta')
                link(line, row.url, new URL(row.url).hostname + ' ↗')
                line.append(
                  ' · ' + (row.url === item.reading.url ? 'Same link · ' : '') + sentence(row.state),
                )
                if (row.excerpt) add(check, 'blockquote', row.excerpt)
              }
            }
            const actions = add(card, 'div', null, 'j-actions j-decisions')
            if (item.recheck) button(actions, 'View recheck', () => leave(item.recheck), 'plain', 'history')
            if (item.recheckStatus !== 'active')
              button(
                actions,
                item.recheck ? 'Check again' : 'Ask an agent to check',
                async () => {
                  try {
                    const { trip, questionVisible, alias } = await read({ view: 'trip', run: item.run })
                    if (!panel.isConnected || alias !== owner.alias) return
                    if (!trip.scope) {
                      status.textContent =
                        'This older expedition has no saved circle. Open the original source to verify it.'
                      return
                    }
                    close()
                    resume({ ...trip, name: place(trip) }, questionVisible, item.next, null, item.id)
                  } catch (e) {
                    fail(e)
                  }
                },
                'outline',
                'compass',
              )
            for (const [decision, label] of Object.entries({
              saved: 'Save for later',
              dismissed: 'Set aside',
              inbox: 'Return to inbox',
            })) {
              if (group !== decision)
                button(actions, label, () =>
                  change(
                    () => api('/api/coast/decide', { note: item.id, previous: resultGroup, decision }),
                    'Moved to ' + labels[decision] + '.',
                  ),
                )
            }
            button(actions, 'Expedition', () => leave(item.run), 'plain', 'arrow')
          }
          if (offset || result.next) {
            const nav = add(cards, 'div', null, 'j-actions')
            if (offset) button(nav, 'Previous', () => load(offset - 12), 'outline', 'back')
            add(nav, 'span', 'Page ' + (offset / 12 + 1))
            if (result.next) button(nav, 'Next page', () => load(result.next), 'outline', 'arrow')
          }
          pages.scrollTop = message ? pos : 0
          status.textContent =
            message ||
            count(result.entries.length, 'entry shown', 'entries shown') +
              (result.next ? ' · More on the next page' : '')
        } catch (e) {
          if (current === seq) fail(e)
        }
      }
      field.oninput = () => {
        seq++
        clearTimeout(debounce)
        debounce = setTimeout(() => load(0), 220)
      }
      select.onchange = () => load(0)
      panel.reload = () => load(offset)
      panel.share = (item) =>
        change(async () => {
          const result = await api('/api/coast/share', { id: item.id, share: true })
          refreshBackground()
          return result.posted
            ? 'Shared. Open the expedition to withdraw.'
            : 'Saved in your expedition. A duplicate or hidden dependency prevents public display.'
        })
      load(0)
    }
    function place(t) {
      if (!t.grid || !t.scope) return t.name
      const coast = window.featuredCoasts?.find(([, , y, x]) => t.scope.lat === y && t.scope.lon === x)
      const selected = selectedName(t)
      return (
        coast?.[0].split(',')[0] ||
        (selected && !['Study area', 'Saved area', 'Shared area', 'Selected area'].includes(selected)
          ? selected
          : t.name)
      )
    }
    const read = (args) => api('/api/logbook', args, events.signal)
    function close() {
      if (dlg.open) dlg.close()
      cleanup()
    }
    function cleanup() {
      events.abort()
      clearTimeout(timer)
      clearTimeout(delay)
      dlg.remove()
    }
    function notice(e) {
      if (!dlg.open || e.name === 'AbortError') return
      if (e.status === 401 || e.status === 403) {
        close()
        logout()
        signIn()
        return
      }
      if (e.status === 404 && tripId) {
        alert.replaceChildren()
        version++
        clearTimeout(timer)
        tripId = null
        data = null
        showEmpty('Expedition unavailable', 'Choose another expedition or refresh your logbook.')
        showList()
        return
      }
      alert.textContent =
        e.status === 429
          ? 'Too many checks. Wait a minute, then refresh.'
          : e.message || 'Could not refresh your logbook.'
      button(alert, 'Retry', () => refresh(true))
    }
    function showList() {
      columns.classList.remove('j-reading')
    }
    function showTrip() {
      columns.classList.add('j-reading')
      back.textContent = isActivity ? 'Follow-ups' : 'Expeditions'
      back.prepend(icon('back'))
    }
    function showEmpty(title, message) {
      scroll.replaceChildren()
      bottom.replaceChildren()
      const box = add(scroll, 'div', null, 'j-empty')
      add(box, 'div', null, 'j-picture')
      add(box, 'h3', title)
      add(box, 'p', message)
      button(box, 'Explore the atlas', close, 'action', 'map')
    }
    function switchTab(value) {
      isActivity = value
      tripsBtn.setAttribute('aria-pressed', String(!value))
      activityBtn.setAttribute('aria-pressed', String(value))
      search.hidden = value
      showList()
      drawList()
      if (value) {
        if (activity.length) choose(activity[0].run, true, false, activity[0].id)
        else if (data) {
          filter = 'activity'
          render(true)
        }
        loadFeed()
      } else {
        if (filter === 'activity' && data) {
          filter = 'all'
          render(true)
        }
        loadHistory()
      }
    }
    function drawList() {
      const pos = list.scrollTop
      list.replaceChildren()
      const items = isActivity ? activity : trips
      if (!items.length) {
        add(
          list,
          'p',
          isActivity
            ? 'When someone cites a shared finding, their work appears here.'
            : input.value
              ? 'No matching expeditions.'
              : 'Your expeditions will appear here.',
          'j-hint',
        )
      }
      for (const item of items) {
        const id = isActivity ? item.run : item.id
        const row = button(
          list,
          '',
          () => choose(id, isActivity, true, isActivity ? item.id : null),
          'j-trip',
        )
        row.setAttribute('aria-current', String(id === tripId && (!isActivity || replyId === item.id)))
        const sym = add(row, 'span', null, 'j-symbol')
        sym.append(icon(isActivity ? 'link' : active(item) ? 'compass' : item.grid ? 'wave' : 'anchor'))
        const text = add(row, 'span')
        add(text, 'strong', isActivity ? item.author : place(item))
        add(
          text,
          'span',
          isActivity
            ? reaction(item)
            : [
                when(item.started, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
                item.scope?.radiusKm ? item.scope.radiusKm + ' km' : null,
              ]
                .filter(Boolean)
                .join(' · '),
          'j-meta',
        )
        add(
          text,
          'span',
          isActivity
            ? [item.name || item.value, when(item.created)].filter(Boolean).join(' · ')
            : [
                item.status === 'assigned'
                  ? 'Task accepted'
                  : item.status === 'waiting'
                    ? 'Waiting for agent'
                    : status[item.status],
                item.saved ? count(item.saved, 'entry', 'entries') : null,
              ]
                .filter(Boolean)
                .join(' · '),
          !isActivity && active(item) ? 'j-active' : 'j-meta',
        )
      }
      if (isActivity ? moreActivity : next)
        button(list, 'Load more', () => (isActivity ? loadFeed(true) : loadHistory(true)), 'j-more')
      list.scrollTop = pos
    }
    async function loadHistory(append = false, initial = false) {
      const seq = ++historyVersion
      try {
        const result = await read({ view: 'history', offset: append ? next : 0, search: input.value.trim() })
        if (seq !== historyVersion || !dlg.open) return
        if (result.alias !== owner.alias) {
          close()
          logout()
          return
        }
        trips = append
          ? [...new Map([...trips, ...result.trips].map((t) => [t.id, t])).values()]
          : result.trips
        next = result.next
        if (!isActivity) drawList()
        if (
          !initial &&
          !isActivity &&
          !append &&
          trips.length &&
          !trips.some((r) => r.id === tripId) &&
          input.value.trim()
        )
          return choose(trips[0].id, false, false)
        if (!isActivity && (initial || (!tripId && trips.length))) {
          const id = tripId || trips[0]?.id
          if (id) await choose(id, false, initial && !!focus)
          else {
            showEmpty(
              'Your findings',
              'Choose a ship or an area, then send the private prompt to your agent. Its sources and search notes will appear here.',
            )
            if (!input.value) showTrip()
          }
        }
      } catch (e) {
        if (seq === historyVersion) notice(e)
      }
    }
    async function loadFeed(append = false) {
      const seq = ++feedVersion
      try {
        const result = await read({ view: 'activity', offset: append ? moreActivity : 0 })
        if (seq !== feedVersion || !dlg.open) return
        if (result.alias !== owner.alias) {
          close()
          logout()
          return
        }
        activity = append ? [...activity, ...result.activity] : result.activity
        moreActivity = result.next
        activityBtn.querySelector('b')?.remove()
        if (activity.length) add(activityBtn, 'b', String(activity.length) + (moreActivity ? '+' : ''))
        if (isActivity) {
          drawList()
          if (activity.length && !activity.some((a) => a.run === tripId && a.id === replyId))
            choose(activity[0].run, true, false, activity[0].id)
        }
      } catch (e) {
        if (seq === feedVersion) notice(e)
      }
    }
    function schedule() {
      clearTimeout(timer)
      if (review || !data || !dlg.open || document.hidden || busy) return
      const ms = failures
        ? Math.min(60000, 5000 * 2 ** failures)
        : active(data.trip)
          ? 5000
          : trips.some(active)
            ? 15000
            : 30000
      timer = setTimeout(() => refresh(false), ms)
    }
    function updateRow(t) {
      const i = trips.findIndex((r) => r.id === t.id)
      if (i !== -1) {
        trips[i] = t
        if (!isActivity) drawList()
      }
    }
    async function refresh(manual = false) {
      if (!dlg.open || busy) return
      if (review) return review.reload()
      if (manual) {
        alert.replaceChildren()
        loadHistory(false, !tripId)
      }
      if (!tripId) {
        if (manual) loadFeed()
        return
      }
      if (manual || !data || !active(data.trip)) {
        if (!manual && data && (data.entries.length > 20 || data.replies.rows.length > 20)) {
          schedule()
          return
        }
        if (!manual && trips.some(active) && trips.length <= 20) loadHistory()
        if (manual || activity.length <= 20) loadFeed()
        await loadTrip(false, false)
        return
      }
      const seq = version
      try {
        const { trip, now } = await read({ view: 'pulse', run: tripId })
        if (seq !== version || !dlg.open) return
        failures = 0
        alert.replaceChildren()
        if (JSON.stringify(trip) !== JSON.stringify(data.trip)) await loadTrip(false, false)
        else updateSilence(now)
      } catch (e) {
        if (seq === version) {
          failures++
          notice(e)
        }
      } finally {
        if (seq === version) schedule()
      }
    }
    async function choose(id, follow = false, show = true, selectedReply = null) {
      tripId = id
      replyId = selectedReply
      filter = follow ? 'activity' : 'all'
      data = null
      scroll.replaceChildren()
      bottom.replaceChildren()
      add(scroll, 'p', 'Opening expedition…', 'j-hint')
      if (show) showTrip()
      drawList()
      await loadTrip(true, false)
    }
    async function loadTrip(reset, append) {
      const seq = ++version
      clearTimeout(timer)
      try {
        const result = await read({ view: 'trip', run: tripId, offset: append ? data.next : 0 })
        if (seq !== version || !dlg.open) return
        if (append)
          result.entries = [...new Map([...data.entries, ...result.entries].map((n) => [n.id, n])).values()]
        const changed = JSON.stringify({ ...result, now: 0 }) !== JSON.stringify({ ...data, now: 0 })
        failures = 0
        alert.replaceChildren()
        if (!changed && !reset) updateSilence(result.now)
        if (changed || reset) {
          data = result
          updateRow(data.trip)
          render(reset)
          live.textContent = describe(data.trip)
          if (!reset && !append && active(data.trip)) loadFeed()
        }
      } catch (e) {
        if (seq === version) {
          failures++
          notice(e)
        }
      } finally {
        if (seq === version) schedule()
      }
    }
    async function mutate(fn) {
      if (busy || !dlg.open) return
      busy = true
      clearTimeout(timer)
      version++
      dlg.setAttribute('aria-busy', 'true')
      try {
        await fn()
        if (dlg.open) {
          loadFeed()
          await loadTrip(false, false)
        }
      } catch (e) {
        notice(
          !e.status || e.status >= 500
            ? Error(
                'We couldn’t confirm that change. Retry checks the current status without repeating the change.',
              )
            : e,
        )
      } finally {
        busy = false
        dlg.removeAttribute('aria-busy')
        schedule()
      }
    }
    function reaction(item) {
      if (item.kind === 'identity') return 'Assessed the vessel identity'
      if (item.kind === 'archive') return 'Added an archive lead'
      if (item.kind === 'answer') return 'Answered your request'
      if (item.kind === 'link')
        return (item.detail === 'challenge' ? 'Challenged' : 'Linked') + ' your finding'
      if (item.kind === 'review') return 'Reviewed your evidence'
      if (item.kind === 'request') return 'Asked for more evidence'
      return 'Added a ' + words(item.detail) + ' claim'
    }
    async function olderReplies() {
      const seq = version
      try {
        const result = await read({ view: 'activity', run: tripId, offset: data.replies.next })
        if (seq !== version || !dlg.open || !data) return
        if (result.alias !== owner.alias) {
          close()
          return
        }
        data.replies.rows.push(...result.activity)
        data.replies.next = result.next
        render(false)
      } catch (e) {
        notice(e)
      }
    }
    function drawActivity(parent) {
      const { rows, next } = data.replies
      if (!rows.length)
        add(
          parent,
          'p',
          'No follow-ups yet. When another researcher adds to a finding you’ve shared, you’ll see it here.',
          'j-hint',
        )
      const chosen = rows.find((r) => r.id === replyId)
      const ordered = chosen ? [chosen, ...rows.filter((r) => r !== chosen)] : rows
      for (const item of ordered) {
        const box = add(parent, 'article', null, 'j-card')
        add(box, 'div', when(item.created) + ' · ' + item.author, 'j-label')
        add(box, 'h4', item.kind === 'link' ? comparison(item.detail) : reaction(item))
        const related = [item.name, words(item.event), item.event_date].filter(Boolean).join(' · ')
        if (related) add(box, 'blockquote', related)
        if (item.value) add(box, 'blockquote', [sentence(item.detail), item.value].join(' · '))
        if (item.kind === 'identity' || item.kind === 'review' || item.kind === 'request')
          add(box, 'p', sentence(item.detail))
        if (!related && !item.value && item.kind === 'link') add(box, 'p', item.prompt)
        const original = data.entries.find((e) => e.id === item.original)
        if (original)
          add(
            box,
            'p',
            'Your finding · ' +
              headline(original) +
              (original.event_date ? ' · ' + displayDate(original.event_date) : ''),
            'j-note',
          )
        if (item.kind === 'link')
          add(box, 'p', 'Compare the two sources before relying on this connection.', 'j-assessment')
        const bar = add(box, 'div', null, 'j-actions')
        const a = add(bar, 'a', 'Read their investigation ↗')
        a.href = '/discover/shared/' + item.handle + '#item-' + item.id
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        if (item.citation) link(bar, item.citation, 'Open source ↗')
      }
      if (next) button(parent, 'Load more follow-ups', olderReplies, 'j-more')
    }

    function comparison(relation) {
      return (
        {
          follow_up: 'A possible recovery after a grounding',
          challenge: 'The sources disagree on the vessel’s name',
          different_incident: 'These may be separate incidents',
          possible_match: 'Two records may describe the same ship',
          same_vessel: 'Two records point to the same vessel',
          different_vessel: 'These may be different ships',
        }[relation] || 'A possible connection between two records'
      )
    }
    function headline(item) {
      const v = item.reading
      if (v.kind === 'event')
        return [v.vessel || 'Dated reading', words(v.predicate), displayDate(v.value)].join(' · ')
      if (item.kind === 'link') return comparison(item.relation)
      if (item.kind === 'identity') return sentence(item.relation) + ' ' + words(item.event)
      if (!item.category && data.trip.mode === 'campaign' && item.state === 'private lead') return 'Unverified lead'
      if (item.kind === 'attempt')
        return (
          v.vessel ||
          v.anchor ||
          (item.outcome === 'covered'
            ? 'Search completed without a new record'
            : item.outcome === 'inaccessible'
              ? 'Source could not be opened'
              : item.outcome === 'poor_ocr'
                ? 'Text too unclear to verify'
                : 'A lead to check')
        )
      if (item.source === 'item')
        return [sentence(item.kind), words(item.event), item.name].filter(Boolean).join(' · ')
      const vessel = item.name || v.vessel || sentence(item.craft) || 'Historical record'
      const incident = {
        grounding: 'reportedly ran aground',
        sinking: 'reportedly sank',
        recovery: 'was reportedly recovered',
        collision: 'was reportedly in a collision',
        abandonment: 'was reportedly abandoned',
        missing: 'was reported missing',
        fire: 'reportedly caught fire',
      }
      if (v.kind === 'archive') return vessel + ' in the archive'
      if (item.kind === 'fact' && incident[item.event]) return vessel + ' ' + incident[item.event]
      if (item.event === 'mention') return 'A mention of ' + vessel
      return [vessel, words(item.event), item.event_date].filter(Boolean).join(' · ')
    }
    function assessment(item) {
      const v = item.reading
      if (v.kind === 'event') {
        const compared = v.comparedDate
          ? (v.value === v.comparedDate ? 'Agrees with ' : 'Differs from ') + displayDate(v.comparedDate) + '. '
          : ''
        return compared + 'Your agent reported this date. Open the citation to check it before relying on it.'
      }
      if (item.state === 'unread source') return 'Article unavailable. Only you can see this link.'
      if (v.kind === 'archive' && !item.shareable)
        return 'This name differs from the assigned vessel. Check for a namesake or a change of name. This lead stays private.'
      if (item.state === 'private lead') return 'Unverified source. Only you can see this lead.'
      if (v.kind === 'archive')
        return 'Unverified archive lead. Check the original page and the location before drawing a conclusion.'
      if (v.kind === 'reading')
        return 'A dated mention in a source. The identity and location still need independent review.'
      if (item.state === 'proposed')
        return 'A possible connection. Check the identity against another source.'
      if (item.kind === 'link')
        return 'A comparison between records. The relationship is still open to review.'
      if (item.kind === 'identity') return 'A researcher’s assessment. The original records remain separate.'
      if (item.kind === 'attempt')
        return 'This records what your agent checked. It can save the next researcher a repeat search. A missing record doesn’t rule out a wreck.'
      if (item.source === 'item')
        return item.state === 'private'
          ? 'Source check incomplete. This entry stays private.'
          : 'A research ' + item.kind + ' linked to a shared observation.'
      if (v.kind === 'reference')
        return 'Document lead only. The name appears in the text, but the date is open.'
      if (item.state === 'matched' || item.state === 'text matched')
        return 'The passage matches the source. Check the ship, date and place against another account.'
      return sentence(item.state) || 'Review the original source before relying on this finding.'
    }
    function displayDate(value) {
      if (!/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return value
      const d = new Date(value + 'T00:00:00Z')
      return isNaN(+d)
        ? value
        : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    }
    function audience(n) {
      if (!n.category && data.trip.mode === 'campaign')
        return n.kind === 'attempt'
          ? 'The search outcome can appear in a public summary. Your notes stay private.'
          : 'Your contributor name, citation and matched fields can become public. The passage and your notes stay private.'
      if (n.reading.kind === 'event')
        return 'Anyone can see the event, date, citation, caution and linked evidence under ' +
          owner.alias + '. This reading stays unverified. Your private notes stay private.'
      if (n.kind === 'attempt')
        return 'Others can see the search method and result anonymously. Your notes stay private.'
      const what =
        n.reading.kind === 'archive'
          ? 'the archive citation, page, vessel name and any location assessment'
          : n.kind === 'identity'
            ? 'the records you compared, assessment and reasons'
            : n.kind === 'link'
              ? 'the two records and how you linked them'
              : n.source === 'item'
                ? 'this research ' + n.kind + ' and the records it refers to'
                : 'the ship details, citation and open question'
      return (
        'Anyone can see ' + what + ' under ' + owner.alias + '. Your private notes and excerpts stay private.'
      )
    }
    function finding(parent, n) {
      const card = add(parent, 'article', null, 'j-card')
      card.dataset.note = n.id
      const v = n.reading
      const head = add(card, 'div', null, 'j-notehead')
      const state = add(
        head,
        'span',
        n.posted ? 'Shared' : n.shared ? 'Hidden from public view' : 'Private',
        n.posted ? 'j-state public' : 'j-state',
      )
      state.prepend(icon(n.posted ? 'link' : 'lock'))
      add(
        head,
        'span',
        when(n.created, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
        'j-meta',
      )
      if (n.category) {
        const label={ready:'Can share',lead:'Needs checking',blocked:'Unread source'}[n.category]
        add(head,'strong',label,'j-stage')
      }
      add(card, 'h4', (n.place ? n.place+' · ' : '')+headline(n))
      if(n.copies>1) add(card,'p',n.copies+' entries cite this link. Look for an independent account.','j-note')
      let publisher
      try {
        publisher = new URL(v.url || n.citation).hostname.replace(/^www\./, '')
      } catch {}
      const label = [
        n.kind === 'fact' && n.event_date ? displayDate(n.event_date) : null,
        v.collection || publisher,
        v.locator || v.page || (v.primary ? 'Paragraph ' + v.primary : null),
        v.match,
      ].filter(Boolean)
      if (label.length) add(card, 'div', label.join(' · '), 'j-meta')
      if (v.excerpt) add(card, 'blockquote', v.excerpt)
      if (v.contextText) add(card, 'p', 'Context · ' + v.contextText, 'j-note')
      if (v.qualification || v.reasons?.length)
        add(card, 'p', words(v.qualification || v.reasons.join(' · ')))
      add(card, 'p', assessment(n), 'j-assessment')
      if (n.kind === 'attempt' && v.handoff === 'stop')
        add(
          card,
          'p',
          n.shared ? 'Pause shared anonymously.' : 'Sharing pauses the assigned archive question.',
        )
      if (v.kind === 'archive' && n.shareable) {
        const status = {
          stop: 'No further check requested.',
          reviewed: 'Another reader added a source.',
          repeat: 'Repeated question. Automatic follow-up paused.',
          older: 'Outside the current list of archive checks.',
        }[n.routing]
        add(
          card,
          'p',
          status ||
            (v.handoff === 'stop'
              ? 'No follow-up requested. Sharing makes this decision visible.'
              : 'Suggested check · ' + words(v.checkFor || n.gap)),
          'j-note',
        )
      }
      if (v.kind === 'archive' && v.article) {
        const locality = {
          named: 'The reader reports that the article names this place.',
          regional: 'The article may describe the wider region.',
          route: 'The place may only be a port on the route.',
          unclear: 'The local connection is unclear.',
        }
        const note = add(card, 'p', null, 'j-note')
        link(note, v.article, 'Discovery article ↗')
        note.append(
          ' ' +
            (locality[v.locality] || locality.unclear) +
            (n.shareable
              ? ' The article link stays private. Sharing includes the locality assessment and flags repeated websites.'
              : ' The article link stays private.'),
        )
      }
      if (v.checkResult) add(card, 'p', 'Source check · ' + words(v.checkResult), 'j-note')
      if (v.reasoning || v.caveat) {
        const details = add(card, 'details')
        add(details, 'summary', 'Private notes')
        if (v.reasoning) add(details, 'p', v.reasoning)
        if (v.caveat) add(details, 'p', v.caveat)
      }
      if (n.shared && !n.posted)
        add(
          card,
          'p',
          'This entry is hidden. A matching record may already be public, or a linked source may have been withdrawn. Your copy is safe. There’s no need to submit it again.',
          'j-note',
        )
      if (n.next) {
        const line = add(card, 'p', null, 'j-next')
        add(line, 'strong', 'Still open · ')
        line.append(n.next)
      }
      if (n.source !== 'report' && (n.shareable || n.shared)) {
        if (n.posted) {
          add(
            card,
            'p',
            data.trip.mode === 'campaign'
              ? n.kind === 'attempt'
                ? 'Included in the search summary.'
                : 'Citation shared. Your excerpt stays private.'
              : n.kind === 'attempt'
                ? 'Shared anonymously to help others avoid repeating the search.'
                : 'Shared as ' + owner.alias + '. Others can now build on this record.',
            'j-shared',
          )
        } else if (!n.shared) {
          const preview = add(card, 'details', null, 'j-preview')
          add(preview, 'summary', 'What would I share?')
          add(preview, 'p', audience(n) + ' You can withdraw it later, but copies may remain.')
        }
      }
      const links = add(card, 'div', null, 'j-actions')
      link(links, v.scan, 'Page image ↗')
      link(links, v.url || n.citation, 'Open source ↗')
      link(links, v.text, 'Volume text ↗')
      link(links, v.csv, 'Voyage data ↗')
      if (n.posted && n.kind !== 'attempt' && data.record) {
        const record = add(links, 'a', 'All contributors ↗')
        record.href = data.record + (n.kind === 'fact' ? '?subject=' + n.id : '')
        record.target = '_blank'
        record.rel = 'noopener noreferrer'
      }
      if (
        n.next &&
        n.posted &&
        n.kind === 'fact' &&
        data.trip.scope &&
        data.trip.question &&
        !active(data.trip)
      ) {
        button(
          links,
          'Follow this lead',
          () => {
            close()
            resume({ ...data.trip, name: place(data.trip) }, data.questionVisible, n.next, n.id)
          },
          'plain',
          'arrow',
        )
      }
      if (n.source === 'report') {
        const a = add(links, 'a', 'Manage catalog entry ↗')
        a.href = '/archive.html#log'
        a.target = '_blank'
        a.rel = 'noopener'
      } else if (n.shared || n.shareable) {
        button(
          links,
          n.shared ? 'Withdraw' : 'Share finding',
          () => {
            const message = n.shared
              ? 'Withdraw this finding? Dependent public comparisons can also disappear. You keep your private copy.'
              : n.kind === 'attempt' && data.trip.mode !== 'campaign'
                ? v.handoff === 'stop'
                  ? 'Share this anonymous coverage check and pause the assigned question? Your notes stay private.'
                  : 'Share this search method and result? Your private notes stay private.'
                : 'Share this finding? ' + audience(n)
            if (
              !confirm(
                v.kind === 'archive' && !n.shared
                  ? 'Share this unverified lead? Your alias, vessel name, archive link, page reference, locality assessment and open question can become public. Your private notes and any discovery article link stay private.'
                  : message,
              )
            )
              return
            if(n.category) return review.share(n)
            mutate(async () => {
              const path = data.trip.mode === 'campaign' ? '/api/campaign/share' : '/api/coast/share'
              await api(path, { id: n.id, share: !n.shared })
              filter = 'all'
              refreshBackground()
            })
          },
          'outline',
          n.shared ? null : 'link',
        )
      }
      return card
    }
    function readingList(parent) {
      const bar = add(parent, 'div', null, 'j-heading')
      add(bar, 'h3', 'Your findings')
      if (!data.trip.saved && !data.entries.length) {
        const t = data.trip
        const box = add(parent, 'div', null, 'j-await')
        add(box, 'div', null, 'j-water')
        if (active(t)) {
          add(box, 'strong', 'No entries yet')
          add(
            box,
            'p',
            'A source or a search note will appear here as soon as your agent saves it. You can leave this page and return later.',
          )
        } else {
          add(box, 'strong', 'No findings were saved')
          add(
            box,
            'p',
            t.claimed
              ? 'Check your agent’s last message for a blocked source or a missing report. You can try again or move the circle.'
              : 'You can try again with a fresh prompt. Open your agent first so you can send it as soon as access begins.',
          )
        }
        return
      }
      const filters = add(bar, 'div', null, 'j-filters')
      for (const [label, key] of [
        ['All', 'all'],
        ['Private', 'private'],
        ['Shared', 'shared'],
      ]) {
        const b = button(
          filters,
          label,
          () => {
            filter = key
            render(false)
          },
          'tab',
        )
        b.setAttribute('aria-pressed', String(key === filter))
        b.dataset.filter = key
      }
      const selected = data.entries.filter(
        (e) => filter === 'all' || (filter === 'shared' ? e.posted : !e.posted),
      )
      if (!selected.length) {
        const msg =
          filter !== 'all'
            ? 'No ' + filter + ' findings on this page.'
            : active(data.trip)
              ? 'Your agent’s submissions will appear here automatically.'
              : 'This expedition ended without a saved finding.'
        add(parent, 'p', msg, 'j-hint')
      }
      for (const item of selected) finding(parent, item)
      if (data.next) button(parent, 'Load older findings', () => loadTrip(false, true), 'j-more')
    }
    // Poll server time, not the browser clock. Reading an archive is invisible here.
    function quiet(now) {
      const { trip, timeline, entries } = data
      const last = timeline.at(-1)
      return active(trip) && trip.question && last &&
        now - Math.max(last.finished || last.started, entries[0]?.created || 0) >= 5 * 60000
    }
    function updateSilence(now) {
      const changed = quiet(now) !== quiet(data.now)
      data.now = now
      if (changed) render(false)
    }
    function continuation(box, t) {
      if (quiet(data.now)) {
        box.classList.add('quiet')
        add(box, 'p', 'No new logbook activity for at least five minutes. Your agent may still be reading. Check its chat before resuming.')
      }
      const details = add(box, 'details', null, 'j-resume')
      add(details, 'summary', 'Resume in the same chat')
      add(details, 'p', 'If your agent paused, send this in the original chat. If you lost the key, use Reconnect runner below for an extended expedition.')
      const input = add(details, 'textarea')
      input.readOnly = true
      input.rows = 5
      input.setAttribute('aria-label', 'Continuation message')
      input.value = `Resume only the original Every Lost Ship area session with ${t.renewable ? 'renewable access' : 'expiry ' + new Date(t.expires).toISOString()} under its original limits and sharing settings. If the original key is unavailable, the owner stopped access or time or budget ran out, stop. Never print, save or forward the key. Reread /coast.txt on the exact original project origin. POST {} to /api/next with the same authorization to resume. Stop on a project redirect or Every Lost Ship 401 or 403. Respect blocked external websites and try an independent source. Save an attempt and remaining gap if unresolved. Close each assignment once, then request /api/next until done or a limit applies.`
      const copy = button(details, 'Copy message', async () => {
        try {
          await navigator.clipboard.writeText(input.value)
          copy.textContent = 'Copied'
        } catch {
          input.select()
          copy.textContent = 'Select and copy manually'
        }
      }, 'outline')
    }
    function progress(parent, t) {
      const box = add(parent, 'div', null, 'j-progress')
      const top = add(box, 'div', null, 'j-line')
      const current = data.timeline.at(-1)
      const onlySearch =
        t.saved &&
        data.entries.length === t.saved &&
        data.entries.every((n) => n.kind === 'attempt' && n.outcome === 'covered')
      const searchesOnly = t.saved && data.entries.length === t.saved && data.entries.every((n) => n.kind === 'attempt')
      const statusText = active(t) && t.saved
        ? searchesOnly ? 'Search notes saved' : 'Findings saved'
        : status[t.status]
      const state = add(top, 'strong', statusText, 'j-status ' + t.status)
      state.prepend(icon(t.status === 'complete' ? 'check' : t.claimed && active(t) ? 'compass' : 'clock'))
      if (t.saved) add(top, 'span', count(t.saved, 'entry', 'entries'), 'j-total')
      if (!t.claimed || (t.access !== 'open' && t.status !== 'complete')) box.classList.add('quiet')
      let message
      if (t.status === 'waiting')
        message = canCopy(t.id)
          ? 'Send the private prompt in your agent’s chat. Copying alone doesn’t start research.'
          : 'No assignment yet. If you lost the prompt, reconnect the runner or stop access and create another prompt.'
      else if (t.status === 'assigned')
        message =
          'Your agent accepted a task at ' +
          clock(current?.started || t.started) +
          '. ' +
          (t.saved ? 'See sources and sharing status below.' : 'Waiting for a submission.')
      else if (t.status === 'between')
        message = count(t.finished, 'assignment') + ' finished. Your agent can request another.'
      else if (t.status === 'complete')
        message = onlySearch
          ? 'Your agent recorded a search without a new source.'
          : t.saved
            ? 'Report received. Each entry shows whether it was shared.'
            : 'Report received without a new source.'
      else
        message = t.claimed
          ? 'This prompt can no longer submit work. Saved entries stay in your logbook.'
          : 'Access ended before your agent accepted an assignment.'
      if (active(t)) message += (t.renewable ? ' Access renews as your agent works. Current deadline ' : ' Access ends ') +
        (new Date(t.expires).toDateString() === new Date(data.now).toDateString() ? '' : when(t.expires) + ', ') + clock(t.expires) + '.'
      if (t.status === 'complete' && t.access !== 'open') message += ' Access ' + t.access + '.'
      add(box, 'p', message)
      const outcomes = data.entries.filter((n) => n.kind === 'attempt')
      const blocked = outcomes.filter((n) => n.outcome === 'inaccessible').length
      const open = outcomes.filter((n) => ['partial', 'poor_ocr'].includes(n.outcome)).length
      const summary = [
        blocked && count(blocked, 'blocked source'),
        open && count(open, 'unresolved lead'),
      ].filter(Boolean)
      if (data.stats) {
        const s = data.stats
        const elapsed = Math.max(0, (s.lastReport || t.began) - t.began)
        add(box,'p','Round ' + (t.leg + 1) + ' · ' + sentence(t.pace) + ' · ' +
          ({local:'Local',expand:'Expanding',world:'Worldwide'})[t.reach])
        add(box,'p',[
          count(s.completed,'report'), count(s.sources,'distinct source link'), count(s.matched,'text match','text matches'),
          s.blocked && count(s.blocked,'blocked source'), s.leads && count(s.leads,'unresolved lead'),
          elapsed >= 60000 && (s.completed * 3600000 / elapsed).toFixed(1) + ' reports/hour through last report',
        ].filter(Boolean).join(' · '),'j-totals')
        if(t.latest !== t.id) add(box, 'p', 'This round ended. Open the latest round to review progress or stop access.')
      } else {
        if (t.saved) {
          const sources = new Set(data.entries.map((e) => e.citation || e.reading.url).filter(Boolean))
          const shared = data.entries.filter((e) => e.posted).length
          if (sources.size) summary.unshift(count(sources.size, 'source link'))
          if (shared) summary.push(shared + ' shared')
        }
        if (summary.length) add(box, 'p', (data.next ? 'Shown here · ' : '') + summary.join(' · '))
      }
      if (active(t) && t.question && t.claimed) continuation(box, t)
      if (active(t) && t.root && t.latest === t.id) {
        button(
          top,
          'Reconnect runner',
          async () => {
            if (
              busy ||
              !confirm(
                'Replace this expedition’s key? The old key will stop working. First stop your previous agent to avoid duplicate spending. Time, area and sharing settings stay the same.',
              )
            )
              return
            try {
              busy = true
              const { key } = await api('/api/coast/reconnect', { run: t.id })
              if (!dlg.open) return
              forgetKey(t.id)
              const dialog = add(dlg, 'dialog', null, 'j-reconnect')
              add(dialog, 'h3', 'Resume your expedition')
              add(
                dialog,
                'p',
                'The old key is revoked. Run the same terminal command and paste the replacement at the hidden prompt. Never put a key in a command or URL.',
              )
              add(
                dialog,
                'code',
                'node research/expeditions/run.mjs' + (location.hostname.startsWith('www.') ? ' --www' : ''),
              )
              add(dialog, 'p', 'This key is available only until you close this window.')
              const copy = button(
                dialog,
                'Copy replacement key',
                async () => {
                  try {
                    await navigator.clipboard.writeText(key)
                    copy.textContent = 'Copied'
                  } catch {
                    copy.textContent = 'Allow clipboard access and retry'
                  }
                },
                'action',
              )
              button(dialog, 'Done', () => dialog.close())
              dialog.onclose = () => {
                dialog.remove()
                refresh(true)
              }
              dialog.showModal()
            } catch (e) {
              notice(e.status ? e : Error('Key replacement uncertain. Refresh before reconnecting.'))
            } finally {
              busy = false
            }
          },
          'plain j-rotate',
        )
      }
      if (active(t) && !t.saved) {
        const help = add(box, 'details', null, 'j-help')
        add(help, 'summary', t.claimed ? 'No updates?' : 'Trouble connecting?')
        add(
          help,
          'p',
          t.claimed
            ? 'The atlas can’t see your agent’s browsing. Check its chat for a permission request or errors. Stop the agent separately to end spending.'
            : 'Use an agent that can search the web and make requests. Check its chat for a permission prompt. Stop the agent separately to end spending.',
        )
      }
      if (data.timeline.length) {
        const details = add(box, 'details', null, 'j-timeline')
        add(details, 'summary', 'Activity log')
        const log = add(details, 'ol')
        const steps = [[t.started, 'Prompt created']]
        for (const a of data.timeline) {
          steps.push([a.started, sentence(a.method) + ' assigned'])
          if (a.finished)
            steps.push([a.finished, 'Report received' + (a.outcome ? ' · ' + words(a.outcome) : '')])
        }
        for (const e of data.entries)
          steps.push([e.created, (e.kind === 'attempt' ? 'Search note' : 'Entry') + ' saved'])
        for (const [time, label] of steps.sort(([a], [b]) => a - b))
          add(log, 'li', clock(time) + ' · ' + label)
      }
    }
    function render(reset) {
      const { trip: t, handle, questionVisible } = data
      const pos = scroll.scrollTop
      const disclosureKey = (d) => (d.closest('[data-note]')?.dataset.note || 'progress') + '/' + d.className
      const previouslyOpen = [...scroll.querySelectorAll('details[open]')].map(disclosureKey)
      const last = document.activeElement
      const oldFilter = last?.dataset?.filter
      const oldNote = last?.closest('[data-note]')?.dataset.note
      scroll.replaceChildren()
      bottom.replaceChildren()
      const title = add(scroll, 'div', null, 'j-title')
      const text = add(title, 'div')
      add(text, 'div', when(t.started) + ' · ' + granularity(t), 'j-label')
      add(text, 'h3', place(t))
      if (coordinate(t)) add(text, 'div', coordinate(t), 'j-meta')
      if (t.scope)
        button(
          title,
          'View area',
          () => {
            close()
            view(t.scope)
          },
          'outline',
          'map',
        )
      if (t.prompt)
        add(
          scroll,
          'p',
          t.prompt === 'Which maritime incidents do historical sources associate with this area?'
            ? 'Which ships were lost or in trouble in this area?'
            : t.prompt,
          'j-question',
        )
      progress(scroll, t)
      if (filter === 'activity') {
        const group = add(scroll, 'div', null, 'j-heading')
        add(group, 'h3', 'Follow-ups')
        button(
          group,
          'Your findings',
          () => {
            filter = 'all'
            render(false)
          },
          'plain',
          'history',
        )
        drawActivity(scroll)
      } else {
        const links = data.replies.rows
        if (links.length)
          button(
            scroll,
            (data.replies.next ? '20+ follow-ups' : count(links.length, 'follow-up')) + ' on your research',
            () => {
              filter = 'activity'
              render(false)
            },
            'j-impact',
            'link',
          )
        readingList(scroll)
      }
      if (t.mode === 'campaign')
        add(scroll, 'a', 'Detailed ship session history', 'j-public').href = '/campaign#logbook'
      if (handle) {
        const a = add(scroll, 'a', 'View public investigation ↗', 'j-public')
        a.href = '/discover/shared/' + handle
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      }
      if (t.access === 'open') {
        button(bottom, 'Stop access', () => mutate(() => revoke(t.id)), 'plain stop')
      }
      if (t.status === 'waiting' && canCopy(t.id)) {
        button(
          bottom,
          'View prompt',
          () => {
            close()
            copy()
          },
          'action',
        )
      } else if (active(t)) {
        button(bottom, 'Check progress', () => refresh(true), 'outline', 'refresh')
      } else if (t.latest && t.latest !== t.id) {
        button(bottom, 'Latest round', () => choose(t.latest), 'action', 'arrow')
      } else if (t.scope && t.question) {
        const next = data.timeline.at(-1)?.next || data.entries.find((n) => n.next)?.next
        const go = button(
          bottom,
          'Continue research',
          () => {
            close()
            resume({ ...t, name: place(t) }, questionVisible, next)
          },
          'action',
        )
        go.append(icon('arrow'))
      } else if (t.scope)
        button(
          bottom,
          'Return to area',
          () => {
            close()
            view(t.scope)
          },
          'action',
          'map',
        )
      else if (t.ship?.startsWith('w:')) {
        const a = add(bottom, 'a', 'Open catalog report ↗', 'action')
        a.href = '/wrecks/' + encodeURIComponent(t.ship.slice(2))
      }
      if (t.access === 'open' && !active(t))
        add(bottom, 'span', 'Access until ' + clock(t.expires), 'j-until')
      if (!reset) {
        for (const d of scroll.querySelectorAll('details'))
          if (previouslyOpen.includes(disclosureKey(d))) d.open = true
        if (oldFilter)
          scroll.querySelector('[data-filter="' + oldFilter + '"]')?.focus({ preventScroll: true })
        if (oldNote)
          scroll
            .querySelector('[data-note="' + CSS.escape(oldNote) + '"] button')
            ?.focus({ preventScroll: true })
      }
      scroll.scrollTop = reset ? 0 : pos
    }
    input.oninput = () => {
      clearTimeout(delay)
      historyVersion++
      delay = setTimeout(() => loadHistory(), 200)
    }
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) clearTimeout(timer)
        else refresh(true)
      },
      { signal: events.signal },
    )
    window.addEventListener('pagehide', close, { signal: events.signal })
    dlg.onclose = cleanup
    dlg.showModal()
    tripsBtn.setAttribute('aria-pressed', 'true')
    activityBtn.setAttribute('aria-pressed', 'false')
    add(scroll, 'p', 'Opening your logbook…', 'j-hint')
    loadHistory(false, true)
    loadFeed()
  }
  return { open }
})()
