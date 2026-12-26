// The Request page: check the form, save it as a new job, then go to the Jobs page.
const form = document.querySelector('#request-form');
const equipmentBox = document.querySelector('#equipment');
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

runForm(form, fieldNames, findErrors, ({ equipment, ...answers }) => {
  const job = { ...answers, equipmentId: Number(equipment), id: Date.now(), doneOn: '' };
  if (!saveJobs([...loadJobs(), job])) {
    showMessage("It didn't save", "This browser won't save it. Private browsing or full storage can cause that.");
    return;
  }
  // Go to the Jobs page, so they can see it in line. That page shows the message.
  clearForm(form, fieldNames);
  sessionStorage.setItem('justSent', job.id);
  location.href = 'jobs.html';
});
