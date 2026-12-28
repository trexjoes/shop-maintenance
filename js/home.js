// The Home page: the three numbers, what's due soon, and the backup.
const dayButtons = document.querySelectorAll('[data-days]');
const backupBox = document.querySelector('#backup');
const restoreFile = document.querySelector('#restore-file');
const restoreNote = document.querySelector('#restore-note');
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
  document.querySelector('#download-backup').disabled = Boolean(loadRecords().trouble);
  document.querySelector('#undo-restore').hidden = !canUndoRestore();
}

function afterChange() {
  forgetRecords();
  renderHome();
  document.querySelector('.count').focus();
}

dayButtons.forEach((button) => {
  button.addEventListener('click', () => {
    daysAhead = Number(button.dataset.days);
    renderHome();
  });
});

// ---------- Backup and restore ----------
// The records only live in this browser. A backup is a file with all of them in it,
// to keep somewhere safe. The shop code is never in it.
const countWords = ({ assets, jobs, trash }) => (
  `${assets.length} assets, ${jobs.length} jobs and ${trash.length} deleted ones`
);

document.querySelector('#download-backup').addEventListener('click', () => {
  saveFile(`shop-maintenance-backup-${dayFromToday(0)}.json`, makeBackup(), 'application/json');
  restoreNote.textContent = `Downloaded a backup with ${countWords(loadRecords())}. Keep it somewhere safe.`;
});

// Shows what's in a backup before anything changes. Nothing is replaced until they say so.
function previewBackup(text) {
  restoreNote.replaceChildren();
  const backup = readBackup(text);
  if (!backup.ok) {
    addPiece(restoreNote, 'p', backup.message, 'error');
    return;
  }
  const made = backup.made ? ` from ${formatDate(backup.made)}` : '';
  const now = loadRecords();
  const here = now.trouble === 'damaged' ? "the records in this browser that can't be read" : `what's in this browser now: ${countWords(now)}`;
  addPiece(restoreNote, 'p', `That backup${made} has ${countWords(backup.records)}. Restoring it replaces ${here}.`);
  const row = addPiece(restoreNote, 'div', '', 'actions');
  addButton(row, 'Restore it', 'replace what is in this browser with the backup', () => {
    const result = replaceRecords(backup.records);
    restoreFile.value = '';
    restoreNote.replaceChildren();
    forgetRecords();
    showTrouble();
    renderHome();
    showResult(result, 'Backup restored', `This browser now has ${countWords(backup.records)}. If that was a mistake, open "Back up or restore" and undo it.`);
  });
  addButton(row, 'Leave things as they are', 'do not restore', () => {
    restoreFile.value = '';
    restoreNote.textContent = 'Nothing was changed.';
  });
}

restoreFile.addEventListener('change', async () => {
  const [file] = restoreFile.files;
  if (!file) return;
  if (file.size > 20000000) {
    restoreNote.textContent = "That file is too big to be a Shop Maintenance backup.";
    return;
  }
  previewBackup(await file.text());
});

document.querySelector('#undo-restore').addEventListener('click', () => {
  const result = undoRestore();
  forgetRecords();
  showTrouble();
  renderHome();
  showResult(result, 'Restore undone', `This browser is back to ${countWords(loadRecords())}.`);
});

// The message about damaged records links here with #backup on the end.
if (location.hash === '#backup') backupBox.open = true;

keepFresh(renderHome);
