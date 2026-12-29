const heathfield = 'heathfield-1910-e840d1e83880'
const inquiry = 'https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/19915.pdf'

// Only change new briefs. Issued questions and the general deck retain their receipt text.
export function refine(task) {
  if (task.id === 'ship/' + heathfield + '/lead')
    return {
      ...task,
      question: 'Which launch date can an original shipyard record or newspaper confirm for the 2,140-gross-ton Heathfield?',
      source: inquiry,
      context:
        'The catalog gives 1875. The 1910 inquiry No. 7403 (annex, PDF page 1) identifies steamer 94332 and says Edward Withy & Co. built her at West Hartlepool in 1887. It gives no launch day. The later study The Loss of the Heathfield gives a day on PDF page 4 that still needs independent confirmation.',
      method:
        'Look for the yard’s launch register. If unavailable, try “Launch at Hartlepool” in the Northern Echo, 20 September 1887, issue 5482, or local shipping columns that week. Read the original entry and match the ship by builder and tonnage or official number. Distinguish launch from completion, arrival and publication. Cite the page and what establishes the date. If you only find the known accounts, file unresolved and say where you looked.',
    }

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
