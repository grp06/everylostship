import { randomUUID } from 'node:crypto'

// Keep the host in control of the assignment, paths, retry keys and visibility.
// A rejected observation may still be an unverified, private bibliographic lead.
export async function saveNotes(post, task, proposals, onReceipt = () => {}) {
  const saved = []
  if (!Array.isArray(proposals) || proposals.length > 12) throw Error('Invalid note batch')
  for (const p of proposals) {
    if (!p || !['fact', 'attempt'].includes(p.kind)) continue
    const { kind, gap, reasoning, url, page, excerpt, craft, event, outcome, anchor } = p
    const base = { assignment: task.assignment, gap, reasoning }
    const lead = { ...base, kind: 'attempt', outcome: 'partial', url, page, excerpt }
    const note =
      kind === 'fact'
        ? { ...base, kind, url, page, excerpt, craft, event, ...(task.anchors ? { anchor } : {}) }
        : { ...base, kind, outcome, url, page, excerpt }
    for (const body of kind === 'fact' && url && page && excerpt ? [note, lead] : [note]) {
      try {
        const receipt = await post('notes', { ...body, retry: randomUUID() })
        saved.push(receipt)
        onReceipt(receipt, body)
        break
      } catch (e) {
        if (e.status !== 400) throw e
        onReceipt({ rejected: true }, body)
      }
    }
  }
  return saved
}

export async function report(post, saved) {
  const best =
    saved.find((r) => r.reportBody.outcome === 'found') ||
    saved.find((r) => r.reportBody.outcome === 'partial') ||
    saved[0]
  if (!best) throw Error('No valid note. Resume the current task and review the evidence.')
  await post('report', best.reportBody)
  return saved
}
