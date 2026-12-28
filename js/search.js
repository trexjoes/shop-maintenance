// The Search button. One click does it all: reads the labels in the pictures,
// fills in the boxes, finds the manual online, and lists the maintenance in it.
const searchButton = document.querySelector('#find');
const searchStatus = document.querySelector('#find-status');
const busyRex = document.querySelector('#rex');
const searchError = document.querySelector('#find-error');
const resultBox = document.querySelector('#found');
const addAssetButton = document.querySelector('#asset-form [type="submit"]');
const kindBox = document.querySelector('#item');
const modelBox = document.querySelector('#model');
const serialBox = document.querySelector('#serial');
const codeBox = document.querySelector('#code-box');
const shopCode = document.querySelector('#shop-code');
const signedInNote = document.querySelector('#signed-in');

const MOST_TO_SEND = 4200000; // all the pictures together have to fit in one trip to the server

let found = null; // what the last search found
let filledIn = {}; // what the AI put in each box
let lastRead = null; // so the same pictures aren't read (and paid for) twice
let searchNumber = 0; // so an old search can't show up on a new machine
let stopper = null; // calls off what a search already sent, when the search is cleared
let searchedFor = null; // what the boxes said when the search ran
let needsLook = ''; // what a person changed after the search, when the results need a second look
let tried = new Set(); // the manuals this search already read, so none is read (and paid for) twice
let generalTimer = 0;
let leftNote = ''; // how many free searches are left, to keep in the status line

// Fills in a box, but never writes over what a person typed.
function fillBox(name, text) {
  const box = document.getElementById(name);
  const typedByPerson = box.value.trim() && box.value !== filledIn[name];
  if (!text || typedByPerson) return;
  box.value = text.slice(0, box.maxLength);
  filledIn[name] = box.value;
  box.dispatchEvent(new Event('input', { bubbles: true })); // checks the box again
}

// Empties the boxes the AI filled in, so one machine's info can't end up on the next one.
// Anything a person typed or fixed stays, unless it's starting over.
function clearFilledIn(startingOver = false) {
  for (const [name, text] of Object.entries(filledIn)) {
    const box = document.getElementById(name);
    if (box.value !== text && !startingOver) continue;
    box.value = '';
    delete filledIn[name];
  }
}

const readBoxes = () => ({ kind: kindBox.value.trim(), serial: serialBox.value.trim() });

// A manual is found for what the boxes said at the time. If a person changes what it is,
// or its serial number, after that, they have to say the manual still fits before adding it.
function checkStillFits() {
  const now = readBoxes();
  const hasManual = Boolean(found && searchedFor && (found.manual || found.closer || found.care));
  const changed = [];
  if (hasManual && now.kind !== searchedFor.kind) changed.push('what it is');
  if (hasManual && now.serial !== searchedFor.serial) changed.push('the serial number');
  needsLook = changed.join(' and ');
}

function showSecondLook() {
  const box = addPiece(resultBox, 'div', '', 'second-look');
  addPiece(box, 'p', `You changed ${needsLook} after the search. The manual below was found for what the boxes said before. Does it still fit?`, 'heads-up');
  const row = addPiece(box, 'div', '', 'choices');
  addButton(row, 'Yes, it still fits', 'keep what the search found', () => {
    searchedFor = readBoxes();
    checkStillFits();
    showFound();
    resultBox.querySelector('h2').focus();
  });
  addButton(row, 'No, clear it', 'clear what the search found', () => {
    clearSearch();
    searchStatus.textContent = 'Cleared. Click Search to look again.';
    searchButton.focus();
  });
}

function showFound() {
  resultBox.replaceChildren();
  addPiece(resultBox, 'h2', 'What it found').tabIndex = -1;
  if (needsLook) showSecondLook();
  showDetails(resultBox, found, false, pickGeneral);
  const skipped = found.label?.skipped ?? [];
  if (skipped.length > 0) addPiece(resultBox, 'p', `Didn't use picture ${skipped.join(', ')}.`);
  resultBox.hidden = resultBox.children.length === 1; // only the heading
  addAssetButton.disabled = searchButton.disabled || Boolean(needsLook);
}

// While it's searching, the T-Rex shows up and both buttons wait, so nothing gets added half done.
// The Add button also waits while the results need a second look.
function setBusy(busy) {
  searchButton.disabled = busy;
  addAssetButton.disabled = busy || Boolean(needsLook);
  busyRex.hidden = !busy;
}

// Stops any search that's running and clears what it showed.
function clearSearch() {
  searchNumber += 1;
  stopper?.abort(); // the page stops waiting for answers it already asked for
  stopper = null;
  clearTimeout(generalTimer);
  found = null;
  searchedFor = null;
  needsLook = '';
  tried = new Set();
  setBusy(false);
  searchStatus.textContent = '';
  searchError.textContent = '';
  resultBox.hidden = true;
  resultBox.replaceChildren();
}

// ---------- The shop code ----------
// Shows the box for the shop code. It only comes up when the server asks for it.
// The box is always empty, and what's typed shows as dots.
function askForCode() {
  codeBox.hidden = false;
  shopCode.value = '';
  shopCode.focus();
}

function showSignedIn() {
  signedInNote.hidden = !loadSignIn();
}

// Older versions kept the shop code in this browser. This reads it one last time.
function takeOldCode() {
  try {
    return localStorage.getItem('shopCode') || '';
  } catch {
    return '';
  }
}

// Trades the shop code for a sign-in that runs out. The code is never kept here.
async function useShopCode(stop) {
  const typed = shopCode.value.trim() || takeOldCode();
  if (!typed) return;
  try {
    const isGood = ({ signIn }) => typeof signIn === 'string' && signIn !== '';
    const { signIn } = await askServer('/api/signin', { shopCode: typed }, { stop, isGood });
    saveSignIn(signIn);
    shopCode.value = '';
    codeBox.hidden = true;
  } catch (error) {
    if (error.needsCode) { // the server said it's the wrong code, so don't hold on to it
      saveSignIn('');
      shopCode.value = '';
    }
    throw error;
  } finally {
    showSignedIn();
  }
}

const mustStop = (error) => error.message === 'changed' || error.needsCode;

// What each answer from the server has to have, so a broken one can't pass for an empty one.
const isLabel = (answer) => typeof answer.kind === 'string' && Array.isArray(answer.names);
const isManualList = (answer) => Array.isArray(answer.manuals);
const isCare = (answer) => [answer.tasks, answer.safety, answer.parts].every(Array.isArray);

// Reads the labels. If any picture is sideways, it turns it and reads them all again,
// because the AI gets a lot more letters right that way.
async function readLabels(pictures, ask) {
  const label = await ask('Reading the labels...', '/api/labels', { pictures }, isLabel);
  if (!label.turns?.some(Boolean)) return label;
  try {
    const upright = await Promise.all(pictures.map((data, place) => (
      label.turns[place] ? turnPicture(data, label.turns[place]) : data
    )));
    return await ask('Turning the sideways ones to read them better...', '/api/labels', { pictures: upright }, isLabel);
  } catch (error) {
    if (mustStop(error)) throw error;
    return label; // the first try is still good
  }
}

const isStandIn = ({ fit }) => fit === 'similar'; // for similar equipment, not this one

// Tries the manuals in order, best one first, and never reads the same one twice.
// One that names this machine and lists maintenance ends the search. One for the same
// kind of machine that doesn't name it is kept, and it keeps looking for one that does.
// For stand-ins the first one that works is enough. True if any of them worked.
async function tryManuals(manuals, specs, ask, firstIsEnough = false) {
  let worked = false;
  for (const manual of manuals) {
    const { pdf, page } = manual;
    const address = (pdf || page).replace(/#.*$/, '');
    if (tried.has(address)) continue;
    tried.add(address);
    if (manual.linkOnly) { // we may link to this one, but not read it. A person can still open it.
      found.went.linkOnly += 1;
      const trouble = new Error('The search can link to this manual, but it can\'t read it. Add it, and open the manual from its card.');
      if (!found.closer) Object.assign(found, { closer: manual, trouble });
      continue;
    }
    try {
      const question = { model: found.model, pdf, page: pdf ? '' : page, seal: manual.seal, specs };
      const care = await ask('Reading a manual...', '/api/maintenance', question, isCare);
      const works = care.sameKind && care.tasks.length > 0;
      const hadOne = found.care?.tasks.length > 0;
      if (!care.sameKind) found.went.otherKind += 1;
      else if (!works) found.went.noTasks += 1;
      if ((works && (care.covers || !hadOne)) || (care.sameKind && !found.manual)) {
        if (works && found.manual && !hadOne) found.closer = { ...found.manual, opened: true };
        Object.assign(found, { manual, care });
      }
      worked = worked || works;
      if (works && (care.covers || firstIsEnough)) return true;
    } catch (error) {
      if (mustStop(error)) throw error;
      found.went.wouldNotOpen += 1;
      const better = !found.closer || (manual.fit === 'exact' && found.closer.fit !== 'exact');
      if (better) Object.assign(found, { closer: manual, trouble: error });
    }
  }
  return worked;
}

// Does a quick search first. If that doesn't turn up this machine's own manual, it digs
// deeper. A manual for similar equipment is only the last resort.
async function findBestManual(clues, specs, ask) {
  const quick = await ask('Looking for the manual...', '/api/manual', clues, isManualList);
  const { forSale, makerNote, askPage } = quick;
  Object.assign(found, { forSale, makerNote, askPage });
  const ownManuals = quick.manuals.filter((manual) => !isStandIn(manual));
  if (await tryManuals(ownManuals, specs, ask)) return;

  let deep = { manuals: [] };
  try {
    const status = "Haven't found its own manual yet. Digging deeper, so give it a couple of minutes...";
    deep = await ask(status, '/api/manual', { ...clues, deep: true }, isManualList);
  } catch (error) {
    if (mustStop(error)) throw error;
    found.went.deepFailed = true; // carry on with what the quick search found, and say so
  }
  found.forSale = deep.forSale || forSale;
  found.makerNote = deep.makerNote || makerNote;
  found.askPage = deep.askPage || askPage;
  if (await tryManuals(deep.manuals.filter((manual) => !isStandIn(manual)), specs, ask)) return;
  await tryManuals([...quick.manuals, ...deep.manuals].filter(isStandIn), specs, ask, true);
}

// Works out which manual to keep, and whether a better one is worth telling them about.
function pickManual() {
  const { manual, closer, trouble } = found;
  delete found.trouble;
  if (!closer) return;
  if (!manual) { // nothing opened, so keep the link. A person can still try it.
    found.manual = closer;
    delete found.closer;
    throw trouble;
  }
  if (isStandIn(closer) || !isStandIn(manual)) delete found.closer;
}

// ---------- The general schedule ----------
const generalNotes = {
  shown: "No maintenance came from a manual, so it's showing a general schedule for this kind of machine.",
  asked: 'No maintenance came from a manual. Answer the question below to see a general schedule.',
  law: "No maintenance came from a manual, so it's showing the checks a federal rule sets for this kind of equipment.",
  failed: "No maintenance came from a manual, and the general schedules didn't load. Check the internet and click Search again.",
};
// For when there's no picture and no model, only what it is.
const kindOnlyNotes = {
  shown: "With no picture or model there's no manual to look for, so here's a general schedule for this kind of machine.",
  asked: "With no picture or model there's no manual to look for. Answer the question below to see a general schedule.",
  law: "With no picture or model there's no manual to look for, so here are the checks a federal rule sets for this kind of equipment.",
  failed: "The general schedules didn't load. Check the internet and click Search again.",
  none: "There's no general schedule for that yet. Add a picture of the label, or type the make and model, to look for its manual.",
};
const noteFor = (general) => (general.law ? 'law' : 'shown');

// When no manual gave any maintenance, falls back on the general schedule for this kind
// of machine. If the name could mean more than one, it asks. Says which it did.
async function addGeneral(kind, thisSearch) {
  if (!found || found.care?.tasks.length > 0) return '';
  let general = null;
  try {
    general = await findGeneral(kind);
  } catch {
    return thisSearch === searchNumber ? 'failed' : '';
  }
  if (!general || !found || thisSearch !== searchNumber) return '';
  if (general.ask) found.question = general;
  else found.general = general;
  showFound();
  return general.ask ? 'asked' : noteFor(general);
}

// The general schedule goes by the name in "What is it?". When a person changes the name,
// the old one comes off and it looks again. That's free, because nothing is sent anywhere.
function lookAgainForGeneral() {
  delete found.general;
  delete found.question;
  showFound();
  clearTimeout(generalTimer);
  if (searchButton.disabled) return; // a search is running, and it looks for one at the end
  const thisSearch = searchNumber;
  generalTimer = setTimeout(async () => {
    const general = await addGeneral(kindBox.value.trim(), thisSearch);
    if (general && thisSearch === searchNumber) searchStatus.textContent = `${generalNotes[general]} ${leftNote}`.trim();
  }, 500);
}

// Shows the general schedule the person picked. "Something else" and "Not sure" leave it
// off. Either way the question stays with the machine, so it can be answered again later.
async function pickGeneral(type, label) {
  const thisSearch = searchNumber;
  let general = null;
  try {
    if (type) general = await getGeneral(type);
  } catch {
    general = null;
  }
  if (!found?.question || thisSearch !== searchNumber) return;
  if (type && !general) {
    searchError.textContent = "The general schedules didn't load. Check the internet and pick again.";
    return;
  }
  found.question = { ...found.question, answer: label };
  if (general) found.general = general;
  else delete found.general;
  showFound();
  resultBox.querySelector('.general-title').focus(); // so a keyboard isn't left on a button that's gone
  const note = general
    ? `${generalNotes[noteFor(general)]} Check everything before you add it.`
    : 'No general schedule was added. You can pick one later from its card.';
  searchStatus.textContent = `${note} ${leftNote}`.trim();
}

// Tells people without the shop code how many free searches they have left.
function sayLeft(left) {
  if (left === undefined) return '';
  if (left === 0) return 'That was your last free search.';
  return `You have ${left} free search${left === 1 ? '' : 'es'} left.`;
}

// ---------- The search ----------
async function runSearch() {
  clearSearch();
  const thisSearch = searchNumber;
  const pictures = labelPictures;
  stopper = new AbortController();
  const stop = stopper.signal;

  // Asks the server, and stops here if something changed while we waited.
  const stopIfChanged = () => {
    if (thisSearch !== searchNumber) throw new Error('changed');
  };
  let pass; // carries a free search from one step to the next
  let left; // how many free searches they have after this one
  const ask = async (status, address, question, isGood) => {
    stopIfChanged();
    searchStatus.textContent = status;
    let trouble = null;
    const answer = await askServer(address, { ...question, pass }, { stop, isGood }).catch((error) => { trouble = error; });
    stopIfChanged();
    ({ pass = pass, left = left } = answer ?? trouble);
    if (trouble) throw trouble;
    codeBox.hidden = true; // it let us in
    return answer;
  };

  const kindOnly = pictures.length === 0 && !modelBox.value.trim();
  if (kindOnly && !kindBox.value.trim()) {
    searchError.textContent = 'Add a picture of the label, or type the make and model.';
    return;
  }

  setBusy(true);
  try {
    if (kindOnly) { // nothing to find a manual with, so only the general schedule. Nothing is sent.
      found = {};
      searchedFor = readBoxes();
      const general = await addGeneral(searchedFor.kind, thisSearch);
      stopIfChanged();
      searchStatus.textContent = kindOnlyNotes[general || 'none'];
      return;
    }
    if (pictures.reduce((total, { data }) => total + data.length, 0) > MOST_TO_SEND) {
      throw new Error('Those pictures are too big all together. Take one or two out and click Search again.');
    }
    await useShopCode(stop);
    stopIfChanged();

    if (pictures.length > 0 && lastRead?.pictures !== pictures) {
      lastRead = { pictures, label: await readLabels(pictures.map(({ data }) => data), ask) };
    }
    const label = pictures.length > 0 ? lastRead.label : null;
    found = { label, went: { wouldNotOpen: 0, otherKind: 0, noTasks: 0, linkOnly: 0, deepFailed: false } };
    if (label) {
      clearFilledIn();
      fillBox('item', label.kind);
      if (label.model) fillBox('model', `${label.maker} ${label.model}`.trim());
      fillBox('serial', label.serial);
      showFound();
    }

    // Searches with every clue there is. Old equipment may only have a few.
    // The serial number isn't one of them. A manual search doesn't need it.
    searchedFor = readBoxes();
    const { kind } = searchedFor;
    const typedModel = modelBox.value.trim();
    const typedOver = typedModel && typedModel !== filledIn.model; // then the label doesn't count
    const { maker = '', names = [], power, specs = [], made, modelBlank, help } = typedOver ? {} : label ?? {};
    if (!typedModel && names.length === 0 && !modelBlank) {
      throw new Error(help || "Couldn't find anything to search with. Try a picture of another label.");
    }
    const facts = [power, ...specs].filter(Boolean);
    const clues = { kind, model: typedModel, maker, names, specs: facts, made };
    found.model = typedModel || `${maker} ${kind}`.trim();
    found.noModel = !typedModel && Boolean(modelBlank);
    await findBestManual(clues, [...names, ...facts], ask);
    try {
      pickManual();
    } finally {
      checkStillFits();
      showFound();
    }
    if (!found.manual) {
      throw new Error("Couldn't find a manual for this one. You can still add it, and it keeps what's on the label.");
    }
    const general = await addGeneral(kindBox.value.trim(), thisSearch);
    stopIfChanged();
    leftNote = sayLeft(left);
    searchStatus.textContent = `Done. ${generalNotes[general] ?? ''} Check everything before you add it. ${leftNote}`.replace(/ +/g, ' ').trim();
  } catch (error) {
    if (thisSearch !== searchNumber) return;
    const general = mustStop(error) ? '' : await addGeneral(kindBox.value.trim(), thisSearch);
    if (thisSearch !== searchNumber) return;
    leftNote = sayLeft(left);
    searchStatus.textContent = `${general ? `${generalNotes[general]} Check everything before you add it.` : ''} ${leftNote}`.trim();
    searchError.textContent = error.message;
    if (error.needsCode) {
      saveSignIn(''); // a sign-in that ran out is no use anymore
      showSignedIn();
      askForCode();
    }
  } finally {
    if (thisSearch === searchNumber) setBusy(false);
  }
}

searchButton.addEventListener('click', runSearch);

shopCode.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault(); // Enter searches here, it doesn't add the equipment
  runSearch();
});

document.querySelector('#sign-out').addEventListener('click', () => {
  saveSignIn('');
  showSignedIn();
  searchStatus.textContent = 'Signed out. This browser no longer has the shop code.';
  searchButton.focus();
});

// New pictures or a different model need a new search.
const picturesChanged = clearSearch;
modelBox.addEventListener('input', ({ isTrusted }) => {
  if (isTrusted) clearSearch(); // a person typed it, not fillBox
});

// A new name or serial number doesn't need a new search, but the results need a second look.
[kindBox, serialBox].forEach((box) => {
  box.addEventListener('input', ({ isTrusted }) => {
    if (!isTrusted || !found) return; // fillBox did it, or there's nothing found yet
    checkStillFits();
    if (box === kindBox) lookAgainForGeneral();
    else showFound();
  });
});

modelBox.form.addEventListener('reset', () => {
  filledIn = {};
  lastRead = null;
  clearSearch();
});

showSignedIn();
