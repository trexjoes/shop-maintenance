// The Equipment page: the list, each item's job history, and adding more.
const form = document.querySelector('#equipment-form');
const addBox = document.querySelector('#add-box');
const searchBox = document.querySelector('#search');
const fieldNames = ['item', 'location', 'model'];

function renderEquipment() {
  const equipment = loadEquipment();
  const search = searchBox.value.trim();
  const visible = equipment
    .filter(({ name, location, model }) => matchesSearch(`${name} ${location} ${model}`, search))
    .sort((a, b) => a.name.localeCompare(b.name));

  showCards(
    visible.map(makeCard),
    `Showing ${visible.length} of ${equipment.length}`,
    search ? `Nothing matches "${search}".` : 'No equipment yet.',
  );
}

function makeCard({ id, name, location, model }) {
  const jobs = loadJobs().filter((job) => job.equipmentId === id).sort(soonestFirst);
  const card = document.createElement('li');
  if (jobs.some(isOverdue)) card.className = 'overdue';

  addPiece(card, 'h2', name);
  addPiece(card, 'p', `Where: ${location}`);
  if (model) addPiece(card, 'p', `Model: ${model}`);

  if (jobs.length > 0) {
    const history = addPiece(card, 'details', '');
    addPiece(history, 'summary', `Jobs: ${jobs.filter(isOpen).length} open, ${jobs.length} total`);
    const list = addPiece(history, 'ul', '', 'history');
    jobs.forEach(({ problem, needBy, doneOn }) => {
      addPiece(list, 'li', `${problem}. ${doneOn ? `Done ${formatDate(doneOn)}` : describeDue(needBy)}.`);
    });
  }

  const actions = addPiece(card, 'div', '', 'actions');
  const report = addPiece(actions, 'a', 'Report a problem');
  report.href = `request.html?equipment=${id}`;
  report.setAttribute('aria-label', `Report a problem: ${name}`);

  // Equipment with jobs stays, so its history is never lost.
  if (jobs.length === 0) {
    addButton(actions, 'Delete', name, () => {
      saveEquipment(loadEquipment().filter((item) => item.id !== id));
      afterChange();
    }, 'delete');
  }
  return card;
}

function afterChange() {
  renderEquipment();
  document.querySelector('.count').focus();
}

// The same thing in the same place is a duplicate, even if the capitals differ.
function findErrors({ item, location }) {
  const errors = {};
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  if (!item) errors.item = 'Type what it is.';
  else if (loadEquipment().some((other) => same(other.name, item) && same(other.location, location))) {
    errors.item = 'That one is already on the list.';
  }
  if (!location) errors.location = 'Type where it is.';
  return errors;
}

runForm(form, fieldNames, findErrors, ({ item, location, model }) => {
  const saved = saveEquipment([...loadEquipment(), { id: Date.now(), name: item, location, model }]);
  if (!saved) {
    markField('item', "This browser won't save it. Private browsing or full storage can cause that.");
    return;
  }
  clearForm(form, fieldNames);
  addBox.open = false;
  searchBox.value = '';
  afterChange();
});

searchBox.addEventListener('input', renderEquipment);

// The request page links here as equipment.html#add, to open the form.
if (location.hash === '#add') addBox.open = true;
keepFresh(renderEquipment);
