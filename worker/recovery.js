// Replace a lost grant in place. Rotation, expiry, scope and sharing are
// unchanged. Never return the token hash to either client.
export async function reconnect({ b, person, check, one, run, data, uuid, digest }) {
  check(
    typeof b.run === 'string' && /^[a-f0-9]{32}$/.test(b.run) && Object.keys(b).length === 1,
    'Choose an active expedition.',
  )
  const current = await one(
    `SELECT r.token FROM runs r JOIN expedition_legs l ON l.run=r.id
    WHERE r.id=? AND r.person=? AND r.stopped=0 AND r.expires>?`,
    b.run,
    person.id,
    Date.now(),
  )
  check(current, 'Open the latest active round.', 409)
  const key = 'els_a_' + uuid()
  const result = await run(
    `UPDATE runs SET token=? WHERE id=? AND person=? AND token=? AND stopped=0 AND expires>?`,
    await digest(key),
    b.run,
    person.id,
    current.token,
    Date.now(),
  )
  check(result.meta.changes === 1, 'Expedition changed. Refresh your logbook.', 409)
  return data({ key })
}

export async function pulse({ r, one, data, b, digest, check }) {
  const task = await one('SELECT id FROM coast_tasks WHERE run=? AND finished IS NULL', r.id)
  const status = { assignment: task?.id ?? null, deadline: r.expires }
  if (!b.recovery) return data(status)
  const plan = await one('SELECT root,renewable FROM expedition_legs WHERE run=?', r.id)
  check(plan, 'Use an extended area prompt.', 409)
  const { completed } = await one(
    `SELECT count(t.finished) completed FROM expedition_legs l
    JOIN coast_tasks t ON t.run=l.run WHERE l.root=?`,
    plan.root,
  )
  // Same priority as the CLI. Only standard note receipts are recoverable.
  const best =
    task &&
    (await one(
      `SELECT gap,
    CASE WHEN kind='attempt' THEN outcome WHEN state IN ('matched','proposed','comparison') THEN 'found'
      ELSE 'partial' END AS result
    FROM coast_notes WHERE task=? AND json_extract(private_json,'$.kind') IN ('attempt','fact','link')
    ORDER BY result='found' DESC,result='partial' DESC,created,id LIMIT 1`,
      task.id,
    ))
  return data({
    ...status,
    expedition: await digest('expedition:' + plan.root),
    completed,
    continuous: !!plan.renewable,
    reportBody: best ? { assignment: task.id, outcome: best.result, gap: best.gap } : null,
  })
}
