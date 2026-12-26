// The Home page: the three numbers, and what's due soon.
const dayButtons = document.querySelectorAll('[data-days]');
let daysAhead = 7;

function renderHome() {
  const jobs = loadJobs();
  document.querySelector('#overdue-count').textContent = jobs.filter(isOverdue).length;
  document.querySelector('#open-count').textContent = jobs.filter(isOpen).length;
  document.querySelector('#done-count').textContent = jobs.filter((job) => !isOpen(job)).length;

  const lastDay = dayFromToday(daysAhead);
  const dueSoon = jobs.filter((job) => isOpen(job) && job.needBy <= lastDay).sort(soonestFirst);
  const when = daysAhead === 0 ? 'due today or late' : `due in the next ${daysAhead} days or late`;
  showCards(
    dueSoon.map((job) => makeJobCard(job, afterChange)),
    `${dueSoon.length} ${dueSoon.length === 1 ? 'job' : 'jobs'} ${when}`,
    'Nothing due. Nice work.',
  );
  markChoice(dayButtons, (button) => Number(button.dataset.days) === daysAhead);
}

function afterChange() {
  renderHome();
  document.querySelector('.count').focus();
}

dayButtons.forEach((button) => {
  button.addEventListener('click', () => {
    daysAhead = Number(button.dataset.days);
    renderHome();
  });
});

window.addEventListener('storage', renderHome); // another tab changed something
renderHome();
