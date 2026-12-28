// The Jobs page: search, filter, finish and delete jobs.
const searchBox = document.querySelector('#search');
const filterButtons = document.querySelectorAll('[data-filter]');

const filters = {
  open: isOpen,
  overdue: isOverdue,
  done: (job) => !isOpen(job),
  all: () => true,
};

// The Home page links here with the filter on the end, like jobs.html#overdue.
const fromLink = location.hash.slice(1);
let activeFilter = Object.hasOwn(filters, fromLink) ? fromLink : 'open';

// The Request page sends people here with the new job's id in the address, like
// jobs.html?new=12, so it can be pointed out once. Then the id comes off the address,
// so a reload doesn't point it out again.
const address = new URLSearchParams(location.search);
const justAdded = Number(address.get('new') || address.get('changed'));
const wasChanged = address.has('changed');
if (justAdded) history.replaceState(null, '', `jobs.html${location.hash}`);

function renderJobs() {
  const jobs = loadJobs();
  const search = searchBox.value.trim();
  const visible = jobs
    .filter(filters[activeFilter])
    .filter((job) => matchesSearch(`${describeAsset(job.equipmentId)} ${job.problem}`, search))
    .sort(soonestFirst);

  const kind = activeFilter === 'all' ? '' : `${activeFilter} `;
  showCards(
    visible.map(makeCard),
    `Showing ${visible.length} of ${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}`,
    search ? `No ${kind}jobs match "${search}".` : `No ${kind}jobs.`,
  );
  showDeleted('job', afterChange);
  markChoice(filterButtons, (button) => button.dataset.filter === activeFilter);
}

// The shared job card, plus a mark on a new request and a Delete button once the job is done.
function makeCard(job) {
  const card = makeJobCard(job, afterChange);
  const which = `${describeAsset(job.equipmentId)}: ${job.problem}`;
  if (job.id === justAdded && !job.doneOn) {
    card.classList.add('new');
    card.querySelector('h2').after(addPiece(card, 'p', wasChanged ? 'Just changed' : 'Just added', 'tag'));
  }
  if (job.doneOn) {
    addButton(card.querySelector('.actions'), 'Delete', which, () => {
      const result = deleteJob(job.id);
      afterChange();
      showResult(result, 'Deleted', `${which}. It's in the deleted list at the bottom of this page.`, {
        button: 'Undo',
        onClick: () => {
          const back = putBack('job', job.id);
          afterChange();
          showResult(back, 'Put back', which);
        },
      });
    }, 'delete');
  }
  return card;
}

// Tells someone their request is saved, where it is in line, and that it only went as
// far as this browser. Nobody gets a message about it.
function showAdded() {
  const line = getLine();
  const job = line.find(({ id }) => id === justAdded);
  if (!job) return;
  const place = `${describePlace(job.id)}, out of ${line.length} open jobs.`;
  showMessage(
    wasChanged ? 'Changes saved' : 'Request saved',
    `${describeAsset(job.equipmentId)}: ${job.problem}. ${place} It's saved in this browser only. No one has been notified.`,
  );
}

function afterChange() {
  forgetRecords();
  renderJobs();
  document.querySelector('.count').focus();
}

searchBox.addEventListener('input', renderJobs);
filterButtons.forEach((button) => {
  button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    renderJobs();
  });
});

keepFresh(renderJobs);
showAdded();
