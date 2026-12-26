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

// The shared job card, plus a Delete button once the job is done.
function makeCard(job) {
  const card = makeJobCard(job, afterChange);
  if (job.doneOn) {
    addButton(card.querySelector('.actions'), 'Delete', findEquipmentName(job.equipmentId), () => {
      saveJobs(loadJobs().filter(({ id }) => id !== job.id));
      afterChange();
    }, 'delete');
  }
  return card;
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

window.addEventListener('storage', renderJobs); // another tab changed something
renderJobs();
