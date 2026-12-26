// Every page loads this file first. It has the data, the saving,
// and the small helpers that more than one page needs.

// ---------- Dates ----------
// Turns a date into text like "2026-12-25", the same format date boxes use.
function toText(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Gives the date this many days from today. Minus numbers are in the past.
function dayFromToday(days) {
  const now = new Date();
  return toText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
}

// Turns "2027-01-08" into a real date.
function toDate(text) {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// Turns "2027-01-08" into "Jan 8, 2027".
function formatDate(text) {
  return toDate(text).toLocaleDateString('en-US', { dateStyle: 'medium' });
}

// Says how long is left, like "Due in 6 days" or "Overdue by 2 days".
function describeDue(needBy) {
  const days = Math.round((toDate(needBy) - toDate(dayFromToday(0))) / 86400000);
  if (days === 0) return 'Due today';
  const amount = `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'}`;
  return days < 0 ? `Overdue by ${amount}` : `Due in ${amount}`;
}

// ---------- Sample data for a small shop ----------
const sampleEquipment = [
  { id: 1, name: 'Air compressor', location: 'Back wall', model: '' },
  { id: 2, name: 'HVAC unit', location: 'Roof', model: '' },
  { id: 3, name: 'Forklift', location: 'Loading dock', model: '' },
  { id: 4, name: 'Table saw', location: 'Wood shop', model: '' },
  { id: 5, name: 'Garage door', location: 'Bay 1', model: '' },
  { id: 6, name: 'Shop vacuum', location: 'Wood shop', model: '' },
  { id: 7, name: 'Fire extinguisher', location: 'Front door', model: '' },
];

const sampleJobs = [
  { id: 1, equipmentId: 1, problem: 'Leaking oil', urgency: 'Urgent', needBy: dayFromToday(-2), person: '', doneOn: '' },
  { id: 2, equipmentId: 2, problem: 'Change the filter', urgency: 'Normal', needBy: dayFromToday(-15), person: '', doneOn: '' },
  { id: 3, equipmentId: 3, problem: 'Battery will not hold a charge', urgency: 'Urgent', needBy: dayFromToday(0), person: '', doneOn: '' },
  { id: 4, equipmentId: 4, problem: 'Blade guard is loose', urgency: 'Urgent', needBy: dayFromToday(1), person: '', doneOn: '' },
  { id: 5, equipmentId: 5, problem: 'Sticks halfway up', urgency: 'Normal', needBy: dayFromToday(6), person: '', doneOn: '' },
  { id: 6, equipmentId: 6, problem: 'Cracked hose', urgency: 'Low', needBy: dayFromToday(20), person: '', doneOn: '' },
  { id: 7, equipmentId: 7, problem: 'Yearly inspection', urgency: 'Normal', needBy: dayFromToday(-5), person: '', doneOn: dayFromToday(-6) },
];

// ---------- Save and load ----------
// Reads a saved list, or gives back the samples if there isn't a usable one.
function loadList(key, samples) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return Array.isArray(saved) ? saved : samples;
  } catch {
    return samples;
  }
}

// Saves a list. Gives back false if the browser won't allow it.
function saveList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

const loadEquipment = () => loadList('shopEquipment', sampleEquipment);
const saveEquipment = (list) => saveList('shopEquipment', list);
const loadJobs = () => loadList('shopJobs', sampleJobs);
const saveJobs = (list) => saveList('shopJobs', list);

// ---------- Jobs ----------
const isOpen = (job) => !job.doneOn;
const isOverdue = (job) => isOpen(job) && job.needBy < dayFromToday(0);
const soonestFirst = (a, b) => a.needBy.localeCompare(b.needBy);

// The open jobs in the order they come up. The first one is next.
const getLine = () => loadJobs().filter(isOpen).sort(soonestFirst);

// Says where a job is, like "Next in line" or "Number 2 in line".
function describePlace(id) {
  const place = getLine().findIndex((job) => job.id === id) + 1;
  return place === 1 ? 'Next in line' : `Number ${place} in line`;
}

function findEquipmentName(id) {
  const match = loadEquipment().find((item) => item.id === id);
  return match ? match.name : 'Equipment not on the list';
}

// Marks a job done today, or opens it again.
function toggleDone(id) {
  saveJobs(loadJobs().map((job) => (
    job.id === id ? { ...job, doneOn: job.doneOn ? '' : dayFromToday(0) } : job
  )));
}

// ---------- Build pieces of the page ----------
function addPiece(parent, tag, text, className = '') {
  const piece = document.createElement(tag);
  piece.textContent = text;
  piece.className = className;
  parent.append(piece);
  return piece;
}

function addButton(parent, text, label, onClick, className = '') {
  const button = addPiece(parent, 'button', text, className);
  button.type = 'button';
  button.setAttribute('aria-label', `${text}: ${label}`);
  button.addEventListener('click', onClick);
  return button;
}

// Makes the card for one job. The Home page and the Jobs page both use it.
// afterChange is what the page should do once the job changes.
function makeJobCard(job, afterChange) {
  const { id, equipmentId, problem, urgency, needBy, person, doneOn } = job;
  const name = findEquipmentName(equipmentId);
  const card = document.createElement('li');
  if (doneOn) card.className = 'done';
  else if (isOverdue(job)) card.className = 'overdue';

  if (!doneOn) addPiece(card, 'p', describePlace(id), 'place');
  addPiece(card, 'h2', name);
  addPiece(card, 'p', problem);
  addPiece(card, 'p', doneOn ? `Done ${formatDate(doneOn)}` : `${describeDue(needBy)} (${formatDate(needBy)})`, 'when');
  addPiece(card, 'p', `Urgency: ${urgency}`);
  if (person) addPiece(card, 'p', `Asked for by ${person}`);

  const actions = addPiece(card, 'div', '', 'actions');
  addButton(actions, doneOn ? 'Reopen' : 'Mark done', name, () => {
    toggleDone(id);
    afterChange();
  });
  return card;
}

// Fills in the count line, the "nothing here" message and the cards.
function showCards(cards, countText, emptyText) {
  document.querySelector('.cards').replaceChildren(...cards);
  document.querySelector('.count').textContent = countText;
  const empty = document.querySelector('.empty');
  empty.textContent = emptyText;
  empty.hidden = cards.length > 0;
}

// Shows a message at the top of the page, like "Request sent".
function showMessage(title, text) {
  const message = document.querySelector('#message');
  message.replaceChildren();
  addPiece(message, 'h2', title);
  addPiece(message, 'p', text);
  message.hidden = false;
  message.focus();
}

// Draws the page now. Draws it again if another tab changes something,
// or if someone comes back to this page with the Back button.
function keepFresh(draw) {
  draw();
  window.addEventListener('storage', draw);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) draw();
  });
}

// Highlights the choice button that's on.
function markChoice(buttons, isOn) {
  buttons.forEach((button) => button.setAttribute('aria-pressed', isOn(button)));
}

// True if every word typed in the search is somewhere in the text.
function matchesSearch(text, search) {
  const words = search.trim().toLowerCase().split(/\s+/);
  return words.every((word) => text.toLowerCase().includes(word));
}

// ---------- Forms ----------
// Collects what was typed, with extra spaces trimmed off.
function readFields(names) {
  return Object.fromEntries(names.map((name) => [name, document.getElementById(name).value.trim()]));
}

// Marks one field green or red and puts its message under it.
function markField(name, message) {
  const box = document.getElementById(name);
  box.setAttribute('aria-invalid', Boolean(message));
  box.parentElement.classList.toggle('bad', Boolean(message));
  box.parentElement.classList.toggle('good', !message);
  document.getElementById(`${name}-error`).textContent = message || '';
}

// Empties a form and takes off the green and red.
function clearForm(form, names) {
  form.reset();
  names.forEach((name) => {
    const box = document.getElementById(name);
    box.removeAttribute('aria-invalid');
    box.parentElement.classList.remove('good', 'bad');
  });
}

// Runs a form: stops the page reload, checks every field, then either
// shows what's wrong or hands the answers to onGood.
function runForm(form, names, findErrors, onGood) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const answers = readFields(names);
    const errors = findErrors(answers);
    names.forEach((name) => markField(name, errors[name]));
    const firstBad = names.find((name) => errors[name]);
    if (firstBad) document.getElementById(firstBad).focus();
    else onGood(answers);
  });

  // Once a field is marked, check it again as it gets fixed.
  form.addEventListener('input', ({ target }) => {
    if (target.hasAttribute('aria-invalid')) markField(target.id, findErrors(readFields(names))[target.id]);
  });
}
