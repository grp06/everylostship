const heathfield = 'heathfield-1910-e840d1e83880'
const inquiry = 'https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19915.pdf'

// Only change new briefs. Issued questions and the general deck retain their receipt text.
export function refine(task) {
  if (task.id === heathfield)
    return {
      ...task,
      source: inquiry,
      context: 'Look for the steel steamer with official number 94332, lost in October 1910. She measured 2,140 gross tons and 1,371 net tons.',
      method:
        'Read the annex to inquiry No. 7403 on PDF page 1. Compare the builder and town with a yard list or a contemporary launch notice. Distinguish the shipbuilder from the engine maker. Cite the record you read and say if you could not confirm a yard number.',
    }

  return task
}
