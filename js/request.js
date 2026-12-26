// The Request page: check the form, then save it as a new job.
const form = document.querySelector('#request-form');
const equipmentBox = document.querySelector('#equipment');
const confirmation = document.querySelector('#confirmation');
const fieldNames = ['person', 'equipment', 'problem', 'urgency', 'needBy'];

// Puts every piece of equipment in the drop-down, and keeps the one already picked.
function fillEquipment() {
  const current = equipmentBox.value;
  equipmentBox.length = 1; // leaves only "Choose one"
  [...loadEquipment()] // a copy, because sort changes the list it's used on
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach(({ id, name, location }) => {
      addPiece(equipmentBox, 'option', `${name} (${location})`).value = id;
    });
  pickEquipment(current);
}

// Picks one, but only if it's really on the list.
function pickEquipment(id) {
  const isThere = [...equipmentBox.options].some(({ value }) => value === id);
  equipmentBox.value = isThere ? id : '';
}

keepFresh(fillEquipment);

// The Equipment page links here with the item picked, like request.html?equipment=3.
const fromLink = new URLSearchParams(location.search).get('equipment');
if (fromLink) pickEquipment(fromLink);

// Gives back a message for each field that has a problem.
function findErrors({ person, equipment, problem, urgency, needBy }) {
  const errors = {};
  if (!person) errors.person = 'Type your name.';
  if (!equipment) errors.equipment = 'Choose the equipment.';
  if (!problem) errors.problem = "Say what's wrong.";
  if (!urgency) errors.urgency = 'Choose how urgent it is.';
  if (!needBy) errors.needBy = 'Pick a date.';
  else if (needBy < dayFromToday(0)) errors.needBy = 'Pick today or a later date.';
  else if (parseInt(needBy) > new Date().getFullYear() + 5) errors.needBy = 'Check the year.';
  return errors;
}

function showMessage(title, text) {
  confirmation.replaceChildren();
  addPiece(confirmation, 'h2', title);
  addPiece(confirmation, 'p', text);
  confirmation.hidden = false;
  confirmation.focus();
}

// Puts the form away and says the request went in. A new blank form
// only opens if they ask for one.
function showSent(job) {
  clearForm(form, fieldNames);
  form.hidden = true;
  confirmation.classList.remove('failed');
  showMessage('Request sent', `${findEquipmentName(job.equipmentId)}: ${job.problem}. Needed by ${formatDate(job.needBy)}.`);

  const actions = addPiece(confirmation, 'div', '', 'actions');
  addPiece(actions, 'a', 'See it on the Jobs page').href = 'jobs.html';
  const another = addPiece(actions, 'button', 'Report another problem');
  another.type = 'button';
  another.addEventListener('click', () => {
    confirmation.hidden = true;
    form.hidden = false;
    document.querySelector('#person').focus();
  });
}

runForm(form, fieldNames, findErrors, ({ equipment, ...answers }) => {
  const job = { ...answers, equipmentId: Number(equipment), id: Date.now(), doneOn: '' };
  if (!saveJobs([...loadJobs(), job])) {
    confirmation.classList.add('failed');
    showMessage("It didn't save", "This browser won't save it. Private browsing or full storage can cause that.");
    return;
  }
  showSent(job);
});
