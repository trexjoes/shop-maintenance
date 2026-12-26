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

// The Request page leaves the new job's id here, so it can be pointed out once.
const justSent = Number(sessionStorage.getItem('justSent'));
sessionStorage.removeItem('justSent');

function renderJobs() {
  const jobs = loadJobs();
  const search = searchBox.value.trim();
  const visible = jobs
    .filter(filters[activeFilter])
    .filter((job) => matchesSearch(`${findEquipmentName(job.equipmentId)} ${job.problem}`, search))
    .sort(soonestFirst);

  const kind = activeFilter === 'all' ? '' : `${activeFilter} `;
  showCards(
    visible.map(makeCard),
    `Showing ${visible.length} of ${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}`,
    search ? `No ${kind}jobs match "${search}".` : `No ${kind}jobs.`,
  );
  markChoice(filterButtons, (button) => button.dataset.filter === activeFilter);
}

// The shared job card, plus a "Just sent" mark on a new request
// and a Delete button once the job is done.
function makeCard(job) {
  const card = makeJobCard(job, afterChange);
  if (job.id === justSent && !job.doneOn) {
    card.classList.add('new');
    card.querySelector('h2').after(addPiece(card, 'p', 'Just sent', 'tag'));
  }
  if (job.doneOn) {
    addButton(card.querySelector('.actions'), 'Delete', findEquipmentName(job.equipmentId), () => {
      saveJobs(loadJobs().filter(({ id }) => id !== job.id));
      afterChange();
    }, 'delete');
  }
  return card;
}

// Tells someone their request went in, and where it is in line.
function showSent() {
  const line = loadJobs().filter(isOpen).sort(soonestFirst);
  const place = line.findIndex(({ id }) => id === justSent);
  if (place < 0) return;
  const { equipmentId, problem } = line[place];
  showMessage('Request sent', `${findEquipmentName(equipmentId)}: ${problem}. It's number ${place + 1} in line, out of ${line.length} open jobs. The soonest due goes first.`);
}

function afterChange() {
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
showSent();
