import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
const db = new DatabaseSync(process.argv[2] || process.env.RESEARCH_FILE || 'research.sqlite', {
  readOnly: true,
})
const rows = db.prepare(readFileSync('worker/welcome-report.sql', 'utf8')).all()
const days = {}
for (const { day, event, total } of rows) (days[day] ??= {})[event] = total
console.table(days)
db.close()
