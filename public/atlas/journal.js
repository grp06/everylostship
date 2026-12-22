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
  const count = (n, s) => n + ' ' + s + (n === 1 ? '' : 's')
  const status = {
    waiting: 'Waiting for agent',
    assigned: 'Assignment accepted',
    between: 'Awaiting next assignment',
    complete: 'Completed',
    expired: 'Expired',
    stopped: 'Stopped',
  }
  const active = (t) => t.access === 'open' && t.status !== 'complete'
  const describe = (t) => (t.saved ? count(t.saved, 'finding') + ' saved' : status[t.status])
  const granularity = (t) =>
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
  function watch(setup, modal, api, run) {
    const line = add(setup, 'p', 'Waiting for agent', 'journal-watch')
    line.setAttribute('role', 'status')
    let timer
    async function poll() {
      if (!line.isConnected || !modal.open) return
      if (!document.hidden) {
        try {
          const { trip } = await api('/api/logbook', { run, view: 'pulse' })
          line.textContent = [
            status[trip.status],
            trip.saved ? count(trip.saved, 'finding') + ' saved' : null,
          ]
            .filter(Boolean)
            .join(' · ')
          if (!active(trip)) return
        } catch (e) {
          line.textContent = 'Unable to check progress. Open your logbook to retry.'
          if (e.status === 401) return
        }
      }
      if (line.isConnected && modal.open) timer = setTimeout(poll, 5000)
    }
    timer = setTimeout(poll, 3000)
    modal.addEventListener('close', () => clearTimeout(timer), { once: true })
  }
  function open({ api, owner, focus, revoke, link, refreshBackground, canCopy, copy, view, resume, logout }) {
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
      if (e.status === 401 || e.status === 403 || e.status === 404) {
        close()
        logout()
        return
      }
      alert.textContent = e.message || 'Could not refresh your logbook.'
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
        add(text, 'strong', isActivity ? item.author : item.name)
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
            : [active(item) ? 'Active' : status[item.status], count(item.saved, 'finding')].join(' · '),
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
          return
        }
        trips = append ? [...trips, ...result.trips] : result.trips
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
              'Choose an area on the map and create your first private prompt. Each expedition will have its own page here.',
            )
            if (!input.value) showTrip()
          }
        }
      } catch (e) {
        notice(e)
      }
    }
    async function loadFeed(append = false) {
      const seq = ++feedVersion
      try {
        const result = await read({ view: 'activity', offset: append ? moreActivity : 0 })
        if (seq !== feedVersion || !dlg.open) return
        if (result.alias !== owner.alias) {
          close()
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
        notice(e)
      }
    }
    function schedule() {
      clearTimeout(timer)
      if (!data || !dlg.open || document.hidden || busy) return
      const ms = failures ? Math.min(60000, 5000 * 2 ** failures) : active(data.trip) ? 5000 : 30000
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
        loadFeed()
        await loadTrip(false, false)
        return
      }
      const seq = version
      try {
        const { trip } = await read({ view: 'pulse', run: tripId })
        if (seq !== version || !dlg.open) return
        failures = 0
        alert.replaceChildren()
        if (JSON.stringify(trip) !== JSON.stringify(data.trip)) await loadTrip(false, false)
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
        if (append) result.entries = [...data.entries, ...result.entries]
        const changed = JSON.stringify({ ...result, now: 0 }) !== JSON.stringify({ ...data, now: 0 })
        failures = 0
        alert.replaceChildren()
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
        notice(e)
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
          'Share a finding to let another researcher compare it, challenge it or follow up with a source.',
          'j-hint',
        )
      const chosen = rows.find((r) => r.id === replyId)
      const ordered = chosen ? [chosen, ...rows.filter((r) => r !== chosen)] : rows
      for (const item of ordered) {
        const box = add(parent, 'article', null, 'j-card')
        add(box, 'div', when(item.created), 'j-label')
        add(box, 'h4', item.author + ' · ' + reaction(item))
        const related = [item.name, words(item.event), item.event_date].filter(Boolean).join(' · ')
        if (related) add(box, 'blockquote', related)
        if (item.value) add(box, 'blockquote', [sentence(item.detail), item.value].join(' · '))
        if (item.kind === 'identity' || item.kind === 'review' || item.kind === 'request')
          add(box, 'p', sentence(item.detail))
        if (!related && !item.value && item.kind === 'link') add(box, 'p', item.prompt)
        const original = data.entries.find((e) => e.id === item.original)
        if (original) add(box, 'p', 'Your contribution · ' + headline(original), 'j-note')
        const bar = add(box, 'div', null, 'j-actions')
        const a = add(bar, 'a', 'Read their investigation ↗')
        a.href = '/discover/shared/' + item.handle + '#item-' + item.id
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        if (item.citation) link(bar, item.citation, 'Open source ↗')
      }
      if (next) button(parent, 'Load more follow-ups', olderReplies, 'j-more')
    }

    function headline(item) {
      const v = item.reading
      if (item.kind === 'link') return sentence(item.relation) + ' comparison'
      if (item.kind === 'identity') return sentence(item.relation) + ' ' + words(item.event)
      if (item.kind === 'attempt') return v.vessel || v.anchor || 'Source search'
      if (item.source === 'item')
        return [sentence(item.kind), words(item.event), item.name].filter(Boolean).join(' · ')
      return [
        item.name || v.vessel || sentence(item.craft) || 'Historical record',
        words(item.event),
        item.event_date,
      ]
        .filter(Boolean)
        .join(' · ')
    }
    function assessment(item) {
      const v = item.reading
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
      if (item.kind === 'attempt') return 'This records a search attempt. No incident was established.'
      if (item.source === 'item')
        return item.state === 'private'
          ? 'Source check incomplete. This entry stays private.'
          : 'A research ' + item.kind + ' linked to a shared observation.'
      if (v.kind === 'reference')
        return 'Document lead only. The name appears in the text, but the date is open.'
      if (item.state === 'matched' || item.state === 'text matched')
        return 'Source text matched. The vessel, event and location still need independent review.'
      return sentence(item.state) || 'Review the original source before relying on this finding.'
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
      add(card, 'h4', headline(n))
      const label = [
        v.collection,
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
        add(card, 'p', n.shared ? 'Pause shared anonymously.' : 'Sharing pauses the assigned archive question.')
      if (v.kind === 'archive' && n.shareable) {
        const status = {
          stop: 'No further check requested.',
          reviewed: 'Another reader added a source.',
          repeat: 'Repeated question. Automatic follow-up paused.',
          older: 'Outside the current list of archive checks.',
        }[n.routing]
        add(card, 'p', status || (v.handoff === 'stop'
          ? 'No follow-up requested. Sharing makes this decision visible.'
          : 'Suggested check · ' + words(v.checkFor || n.gap)), 'j-note')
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
          'This entry is hidden because a required record is unavailable or a matching contribution is already public.',
          'j-note',
        )
      if (n.next) {
        const line = add(card, 'p', null, 'j-next')
        add(line, 'strong', 'Still open · ')
        line.append(n.next)
      }
      const links = add(card, 'div', null, 'j-actions')
      link(links, v.scan, 'Page image ↗')
      link(links, v.url || n.citation, 'Open source ↗')
      link(links, v.text, 'Volume text ↗')
      link(links, v.csv, 'Voyage data ↗')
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
            resume(data.trip, data.questionVisible, n.next, n.id)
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
              : n.kind === 'attempt'
                ? v.handoff === 'stop'
                  ? 'Share this anonymous coverage check and pause the assigned question? Your notes stay private.'
                  : 'Share this search method and result? Your private notes stay private.'
                : 'Share this finding under your alias? Its public details, citation and open question may be visible to everyone. Your private excerpt and reasoning stay private.'
            if (
              !confirm(
                v.kind === 'archive' && !n.shared
                  ? 'Share this unverified lead? Your alias, vessel name, archive link, page reference, locality assessment and open question can become public. Your private notes and any discovery article link stay private.'
                  : message,
              )
            )
              return
            mutate(async () => {
              await api('/api/coast/share', { id: n.id, share: !n.shared })
              filter = 'all'
              refreshBackground()
            })
          },
          'outline',
          n.shared ? null : 'link',
        )
      }
    }
    function readingList(parent) {
      const bar = add(parent, 'div', null, 'j-heading')
      add(bar, 'h3', 'Your findings')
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
    function progress(parent, t) {
      const box = add(parent, 'div', null, 'j-progress')
      const top = add(box, 'div', null, 'j-line')
      const statusText = t.saved && active(t) ? 'Findings ready to review' : status[t.status]
      const state = add(top, 'strong', statusText, 'j-status ' + t.status)
      state.prepend(icon(t.status === 'complete' ? 'check' : active(t) ? 'compass' : 'clock'))
      add(top, 'span', count(t.saved, 'finding'), 'j-total')
      const current = data.timeline.at(-1)
      let message
      if (t.status === 'waiting')
        message = canCopy(t.id)
          ? 'Paste the private prompt into your agent. This page updates automatically.'
          : 'No assignment recorded yet. The prompt must be sent to an agent.'
      else if (t.status === 'assigned')
        message =
          (current?.method || 'Research') +
          ' · Assignment accepted at ' +
          clock(current.started) +
          '. Waiting for a report.'
      else if (t.status === 'between')
        message = count(t.finished, 'assignment') + ' finished. Your agent can request another.'
      else if (t.status === 'complete')
        message =
          count(t.finished, 'assignment') +
          ' finished' +
          (current?.finished ? ' · Last report at ' + clock(current.finished) : '')
      else
        message = t.claimed
          ? 'Access ended. Any saved findings remain available.'
          : 'Access ended before an assignment was recorded.'
      if (t.status === 'complete' && t.access !== 'open') message += ' · Access ' + t.access
      add(box, 'p', message)
      if (data.timeline.length) {
        const details = add(box, 'details', null, 'j-timeline')
        add(details, 'summary', 'Activity log')
        const log = add(details, 'ol')
        add(log, 'li', clock(t.started) + ' · Prompt created')
        for (const a of data.timeline) {
          add(log, 'li', clock(a.started) + ' · ' + sentence(a.method) + ' assigned')
          if (a.finished)
            add(
              log,
              'li',
              clock(a.finished) + ' · Report received' + (a.outcome ? ' · ' + words(a.outcome) : ''),
            )
        }
      }
    }
    function render(reset) {
      const { trip: t, handle, questionVisible } = data
      const pos = scroll.scrollTop
      const previouslyOpen = [...scroll.querySelectorAll('details[open]')].map(
        (d) => d.closest('[data-note]')?.dataset.note || 'timeline',
      )
      const last = document.activeElement
      const oldFilter = last?.dataset?.filter
      const oldNote = last?.closest('[data-note]')?.dataset.note
      scroll.replaceChildren()
      bottom.replaceChildren()
      const title = add(scroll, 'div', null, 'j-title')
      const text = add(title, 'div')
      add(text, 'div', when(t.started) + ' · ' + granularity(t), 'j-label')
      add(text, 'h3', t.name)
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
      if (t.prompt) add(scroll, 'p', t.prompt, 'j-question')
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
      if (handle) {
        const a = add(scroll, 'a', 'View public investigation ↗', 'j-public')
        a.href = '/discover/shared/' + handle
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      }
      if (t.access === 'open') {
        button(bottom, 'Stop access', () => mutate(() => revoke(t.id)), 'plain stop')
      }
      if (active(t) && canCopy(t.id)) {
        button(
          bottom,
          'View prompt',
          () => {
            close()
            copy()
          },
          'action',
        )
      } else if (t.scope && t.question) {
        const next = data.timeline.at(-1)?.next || data.entries.find((n) => n.next)?.next
        const go = button(
          bottom,
          'Continue research',
          () => {
            close()
            resume(t, questionVisible, next)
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
        a.href = '/discover/ship/' + encodeURIComponent(t.ship.slice(2))
      }
      if (t.access === 'open') add(bottom, 'span', 'Access until ' + clock(t.expires), 'j-until')
      if (!reset) {
        for (const d of scroll.querySelectorAll('details'))
          if (previouslyOpen.includes(d.closest('[data-note]')?.dataset.note || 'timeline')) d.open = true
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
  return { watch, open }
})()
