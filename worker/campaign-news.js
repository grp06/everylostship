import rows from './campaign-news.json' with { type: 'json' }

// Research navigation only. Our catalog and its list have the same ancestry.
// Never pass this to a verifier, the blind packet, the timeline or the scorer.
export function listPointer(brief) {
  if (brief.ambiguous || brief.uncertain || !Object.hasOwn(rows, brief.key)) return
  const [edition, revision, name, day, section, row, fingerprint, craft, wording, references] =
    rows[brief.key]
  if (
    brief.slug !== brief.key.slice(4) ||
    brief.vessel !== name ||
    brief.catalogDate !== day ||
    String(brief.year) !== day.slice(0, 4)
  )
    return
  const citation = brief.existing.find(
    (c) =>
      c.collection === 'wiki' &&
      c.basis === 'list' &&
      c.edition === edition &&
      /^https:\/\/en\.wikipedia\.org\/wiki\/List_of_shipwrecks_in_[A-Za-z_%()0-9]+$/.test(c.url),
  )
  if (!citation) return
  const editionLink =
    'https://en.wikipedia.org/w/index.php?title=' + citation.url.split('/wiki/')[1] + '&oldid=' + revision
  const newspapers = references.map(([title, published, page, issue]) => ({
    title,
    published,
    page,
    ...(issue ? { issue } : {}),
  }))
  const stage = wording
    ? 'Look for the words “' +
      wording +
      '” and the vessel type “' +
      craft +
      '”. Check which stage of the incident these words describe.'
    : 'Check the entire description for a route, a rescue, or several different incidents.'
  const inspect = 'Find ' + name + ' in the table headed ' + day + '. ' + stage
  return {
    method: 'list-1',
    status: 'search hint',
    support: 0,
    document: citation.id,
    edition,
    revision,
    section,
    tableRow: row + 1,
    rowDigest: fingerprint,
    source: citation.title,
    url: editionLink + '#' + section,
    attribution:
      'Wikipedia contributors, ' +
      citation.title +
      ' (revision ' +
      revision +
      '). Row labels and citation details extracted by Every Lost Ship.',
    history: citation.url.replace('/wiki/', '/w/index.php?title=') + '&action=history',
    licence: 'https://creativecommons.org/licenses/by-sa/4.0/',
    tableDay: day,
    ...(wording ? { craft, wording } : {}),
    newspapers,
    inspect,
    warning:
      'The catalog draws on this list. Its heading groups entries by day and may cover several stages. We have not checked the newspaper pages cited by this list. Publication dates cannot establish the day of the incident.',
    next: newspapers.length
      ? 'Check the printed page for this ship and event. Look for another account outside the list and its reprints.'
      : 'Open the footnotes and trace the original account. Check the identity and event independently.',
  }
}

export function newsInstructions(hint) {
  const suggestions = hint.newspapers.map(
    (x) => x.title + ' (' + x.published + (x.issue ? ', issue ' + x.issue : '') + ', p. ' + x.page + ')',
  )
  return [
    hint.inspect,
    suggestions.length ? 'The list cites ' + suggestions.join(' and ') + '.' : '',
    hint.warning,
    hint.next,
    'Try public repositories, other-language reporting or a local history using the event terms. If the referenced paper requires a subscription, move on. Leave the item as a lookup pointer until someone reads the original.',
  ]
    .filter(Boolean)
    .join(' ')
}
