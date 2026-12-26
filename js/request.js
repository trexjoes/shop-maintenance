// The Request page: check the form, then save it as a new job.
const form = document.querySelector('#request-form');
const equipmentBox = document.querySelector('#equipment');
const confirmation = document.querySelector('#confirmation');
const fieldNames = ['person', 'equipment', 'problem', 'urgency', 'needBy'];

// Puts every piece of equipment in the drop-down.
[...loadEquipment()] // a copy, because sort changes the list it's used on
  .sort((a, b) => a.name.localeCompare(b.name))
  .forEach(({ id, name, location }) => {
    addPiece(equipmentBox, 'option', `${name} (${location})`).value = id;
  });

// The Equipment page links here with the item picked, like request.html?equipment=3.
const picked = new URLSearchParams(location.search).get('equipment');
if ([...equipmentBox.options].some(({ value }) => value === picked)) equipmentBox.value = picked;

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

function showMessage(title, text, failed) {
  confirmation.replaceChildren();
  confirmation.classList.toggle('failed', failed);
  addPiece(confirmation, 'h2', title);
  addPiece(confirmation, 'p', text);
  if (!failed) addPiece(addPiece(confirmation, 'p', ''), 'a', 'See it on the Jobs page').href = 'jobs.html';
  confirmation.hidden = false;
  confirmation.focus();
}

runForm(form, fieldNames, findErrors, ({ equipment, ...answers }) => {
  const job = { ...answers, equipmentId: Number(equipment), id: Date.now(), doneOn: '' };
  if (!saveJobs([...loadJobs(), job])) {
    showMessage("It didn't save", "This browser won't save it. Private browsing or full storage can cause that.", true);
    return;
  }
  clearForm(form, fieldNames);
  showMessage('Request sent', `${findEquipmentName(job.equipmentId)}: ${job.problem}. Needed by ${formatDate(job.needBy)}.`, false);
});

// Take the old message down once someone starts a new request.
form.addEventListener('input', () => { confirmation.hidden = true; });
