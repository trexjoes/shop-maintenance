// Every page loads this file first. It has the dates, the sample data,
// and the small helpers that more than one page needs.
// The saving and loading is in records.js, which every page loads next.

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
const sampleAssets = [
  { id: 1, type: 'equipment', name: 'Air compressor', buildingId: 8, model: '' },
  { id: 2, type: 'equipment', name: 'HVAC unit', buildingId: 8, model: '' },
  { id: 3, type: 'equipment', name: 'Forklift', buildingId: 9, model: '' },
  { id: 4, type: 'equipment', name: 'Table saw', buildingId: 8, model: '' },
  { id: 5, type: 'equipment', name: 'Garage door', buildingId: 8, model: '' },
  { id: 6, type: 'equipment', name: 'Shop vacuum', buildingId: 8, model: '' },
  { id: 7, type: 'equipment', name: 'Fire extinguisher', buildingId: 9, model: '' },
  { id: 8, type: 'building', name: 'Main shop', address: '' },
  { id: 9, type: 'building', name: 'Warehouse', address: '' },
  { id: 10, type: 'tool', name: 'Cordless drill', buildingId: 8, model: '' },
];

// In a job, equipmentId is the id of any asset, a building or a tool too.
const sampleJobs = [
  { id: 1, equipmentId: 1, problem: 'Leaking oil', urgency: 'Urgent', needBy: dayFromToday(-2), person: '', doneOn: '' },
  { id: 2, equipmentId: 2, problem: 'Change the filter', urgency: 'Normal', needBy: dayFromToday(-15), person: '', doneOn: '' },
  { id: 3, equipmentId: 3, problem: 'Battery will not hold a charge', urgency: 'Urgent', needBy: dayFromToday(0), person: '', doneOn: '' },
  { id: 4, equipmentId: 4, problem: 'Blade guard is loose', urgency: 'Urgent', needBy: dayFromToday(1), person: '', doneOn: '' },
  { id: 5, equipmentId: 5, problem: 'Sticks halfway up', urgency: 'Normal', needBy: dayFromToday(6), person: '', doneOn: '' },
  { id: 6, equipmentId: 6, problem: 'Cracked hose', urgency: 'Low', needBy: dayFromToday(20), person: '', doneOn: '' },
  { id: 7, equipmentId: 7, problem: 'Yearly inspection', urgency: 'Normal', needBy: dayFromToday(-5), person: '', doneOn: dayFromToday(-6) },
];

// ---------- Assets ----------
// The three kinds of assets, and the words each one uses on the page.
const assetTypes = {
  building: { title: 'Facilities and buildings', add: 'Add a building', example: 'Main shop' },
  equipment: { title: 'Equipment', add: 'Add equipment', example: 'Forklift' },
  tool: { title: 'Tools', add: 'Add a tool', example: 'Cordless drill' },
};

// True if two names match, even if the capitals are different.
const isSame = (a, b) => a.toLowerCase() === b.toLowerCase();

// ---------- Jobs ----------
const isOpen = (job) => !job.doneOn;
const isOverdue = (job) => isOpen(job) && job.needBy < dayFromToday(0);
const soonestFirst = (a, b) => a.needBy.localeCompare(b.needBy);

// The open jobs in the order they come up. The first one is next.
const getLine = () => getLookups().line;

// Says where a job is, like "Next in line" or "Number 2 in line".
function describePlace(id) {
  const place = getLookups().places.get(id);
  return place === 1 ? 'Next in line' : `Number ${place} in line`;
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
  const asset = findAsset(equipmentId);
  const which = describeAsset(equipmentId); // name, number and building, so two alike can't be mixed up
  const card = document.createElement('li');
  if (doneOn) card.className = 'done';
  else if (isOverdue(job)) card.className = 'overdue';

  if (!doneOn) addPiece(card, 'p', describePlace(id), 'place');
  addPiece(card, 'h2', findAssetName(equipmentId));
  if (asset) addPiece(card, 'p', asset.buildingId ? `Asset ${asset.asset} in ${findAssetName(asset.buildingId)}` : `Asset ${asset.asset}`, 'which');
  addPiece(card, 'p', problem);
  addPiece(card, 'p', doneOn ? `Done ${formatDate(doneOn)}` : `${describeDue(needBy)} (${formatDate(needBy)})`, 'when');
  addPiece(card, 'p', `Urgency: ${urgency}`);
  if (person) addPiece(card, 'p', `Asked for by ${person}`);

  const actions = addPiece(card, 'div', '', 'actions');
  addButton(actions, doneOn ? 'Reopen' : 'Mark done', `${which}: ${problem}`, () => {
    const result = setJobDone(id, !doneOn);
    afterChange();
    if (!result.ok) showMessage("It didn't save", result.message, { failed: true });
  });
  if (!doneOn) {
    const edit = addPiece(actions, 'a', 'Edit');
    edit.href = `request.html?job=${id}`;
    edit.setAttribute('aria-label', `Edit: ${which}: ${problem}`);
  }
  return card;
}

// Fills in the count line, the "nothing here" message and the cards.
function showCards(cards, countText, emptyText) {
  document.querySelector('.cards').replaceChildren(...cards);
  document.querySelector('.count').textContent = countText;
  const empty = document.querySelector('.empty');
  const isDamaged = loadRecords().trouble === 'damaged';
  empty.textContent = isDamaged ? "Nothing can be shown until the saved records are sorted out. See the top of this page." : emptyText;
  empty.hidden = cards.length > 0;
}

// Shows a message at the top of the page, like "Request saved". It can have one button,
// like Undo. A failed one is marked, so bad news doesn't look like good news.
function showMessage(title, text, { failed = false, button = '', onClick = null } = {}) {
  const message = document.querySelector('#message');
  message.replaceChildren();
  message.classList.toggle('failed', failed);
  addPiece(message, 'h2', title);
  addPiece(message, 'p', text);
  if (button) addButton(message, button, text, onClick);
  message.hidden = false;
  message.focus();
}

// Says how a change went. If it didn't save, it says why, and nothing on the page changed.
function showResult(result, title, text, extras) {
  if (result.ok) showMessage(title, text, extras);
  else showMessage("It didn't save", result.message, { failed: true });
}

// Hands the browser a file to download.
function saveFile(name, text, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// Tells people, on every page, when the saved records can't be used, and what they can do.
let gotDamagedCopy = false; // true once they've downloaded the copy that couldn't be read

function showTrouble() {
  const { trouble, setAside } = loadRecords();
  document.querySelector('#trouble')?.remove();
  if (!trouble && setAside.length === 0) return;
  const box = document.createElement('div');
  box.id = 'trouble';
  box.setAttribute('role', 'alert');
  box.tabIndex = -1;
  document.querySelector('main').prepend(box);

  if (!trouble) {
    const count = setAside.length === 1 ? '1 saved record' : `${setAside.length} saved records`;
    addPiece(box, 'p', `${count} couldn't be read and got set aside. Nothing was thrown away. A backup from the Home page still has everything.`);
    return;
  }
  addPiece(box, 'h2', trouble === 'damaged' ? "The saved records can't be read" : "This browser won't save anything");
  addPiece(box, 'p', trouble === 'damaged' ? 'Nothing has been changed or thrown away.' : troubleWords[trouble]);
  if (trouble !== 'damaged') return;

  addPiece(box, 'p', 'Download the damaged copy first, so it can be rescued. Then restore a backup, or start over with the samples.');
  const row = addPiece(box, 'div', '', 'actions');
  addButton(row, 'Download the damaged copy', 'the records that could not be read', () => {
    saveFile('shop-maintenance-damaged-copy.txt', getDamagedText(), 'text/plain');
    gotDamagedCopy = true;
    showTrouble();
    document.querySelector('#trouble').focus();
  });
  addPiece(row, 'a', 'Restore a backup').href = 'index.html#backup';
  if (!gotDamagedCopy) return;
  addButton(row, 'Start over with the samples', 'the damaged copy stays in the file you downloaded', () => {
    const result = replaceRecords(sampleRecords());
    if (result.ok) location.reload();
    else addPiece(box, 'p', result.message, 'error');
  }, 'delete');
}

// Shows what was deleted, with a way to put each one back. kind is 'asset' or 'job'.
// Nothing leaves for good until someone says so twice.
function showDeleted(kind, afterChange) {
  const box = document.querySelector('#deleted');
  const entries = loadRecords().trash.filter((entry) => entry.kind === kind);
  box.hidden = entries.length === 0;
  box.replaceChildren();
  addPiece(box, 'summary', `Deleted: ${entries.length}`);
  const list = addPiece(box, 'ul', '', 'history');
  entries.forEach(({ item, on }) => {
    const name = kind === 'asset' ? `${item.name}, asset ${item.asset}` : `${findAssetName(item.equipmentId)}: ${item.problem}`;
    const line = addPiece(list, 'li', `${name}. Deleted ${formatDate(on)}. `);
    const finish = (result, title) => {
      afterChange();
      showResult(result, title, name);
    };
    addButton(line, 'Put it back', name, () => finish(putBack(kind, item.id), 'Put back'));
    addButton(line, 'Delete for good', name, ({ target }) => {
      target.remove();
      addPiece(line, 'span', " This can't be undone. ");
      addButton(line, 'Yes, delete it for good', name, () => finish(deleteForGood(kind, item.id), 'Deleted for good'), 'delete');
    });
  });
}

// Draws the page now. Draws it again when another tab changes something, when someone
// comes back to this page, and just after midnight, so "Overdue" is right on a page left open.
function keepFresh(draw) {
  const fresh = () => {
    forgetRecords(); // read what's really saved, not our copy
    showTrouble();
    draw();
  };
  fresh();
  window.addEventListener('storage', fresh);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) fresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) fresh();
  });
  const waitForMidnight = () => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
    setTimeout(() => {
      fresh();
      waitForMidnight();
    }, midnight - now);
  };
  waitForMidnight();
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
    document.getElementById(`${name}-error`).textContent = '';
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

// ---------- Asking our server ----------
// The live site needs the shop's code to search past the free tries. The code itself is
// never kept in this browser. The server trades it for a sign-in that runs out, and the
// browser keeps only that.
function loadSignIn() {
  try {
    return localStorage.getItem('shopSignIn') || '';
  } catch {
    return '';
  }
}

// Keeps the sign-in, or forgets it when there isn't one. Older versions kept the code
// itself, so this takes that out too.
function saveSignIn(signIn) {
  try {
    localStorage.removeItem('shopCode');
    if (signIn) localStorage.setItem('shopSignIn', signIn);
    else localStorage.removeItem('shopSignIn');
  } catch {
    // The search still works. They just have to type the code again next time.
  }
}

// The longest the page waits for the server. The server gives up a little sooner than
// this, so the page never asks twice for something the server is still working on.
const LONGEST_WAIT = 215000;

// Sends a question to our server. A phone can drop the connection, so if it doesn't get
// through, this waits a second and tries one more time. Both tries carry the same askId,
// so the server does the work once and hands the second try the same answer.
// stop is a signal that calls it off, when the search is cleared.
async function sendQuestion(address, question, stop) {
  const body = JSON.stringify({ ...question, askId: crypto.randomUUID(), signIn: loadSignIn() });
  const timeLimit = AbortSignal.timeout(LONGEST_WAIT);
  const signal = stop && AbortSignal.any ? AbortSignal.any([stop, timeLimit]) : timeLimit;
  const send = () => fetch(address, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal,
  });
  try {
    return await send();
  } catch (error) {
    if (error.name === 'TimeoutError' || stop?.aborted) throw error; // it waited long enough, or it was called off
    await new Promise((done) => setTimeout(done, 1000));
    return send();
  }
}

// Asks our own server for help. The server is what talks to the AI.
// isGood checks the answer has what the page needs, so a broken answer can't pass for an empty one.
async function askServer(address, question, { stop, isGood = () => true } = {}) {
  let response;
  try {
    response = await sendQuestion(address, question, stop);
  } catch {
    throw new Error("Couldn't reach the server. Check the internet and try again.");
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = new Error(answer?.error || "That isn't working right now. Try again.");
    problem.needsCode = response.status === 401 || answer?.offerCode === true; // then the page shows the box for the shop code
    problem.pass = answer?.pass;
    problem.left = answer?.left;
    throw problem;
  }
  if (!answer || typeof answer !== 'object' || !isGood(answer)) {
    throw new Error("The server's answer didn't come through right. Try again.");
  }
  return answer;
}
