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
const codeBox = document.querySelector('#code-box');
const shopCode = document.querySelector('#shop-code');

let found = null; // what the last search found
let filledIn = {}; // what the AI put in each box
let lastRead = null; // so the same pictures aren't read (and paid for) twice
let searchNumber = 0; // so an old search can't show up on a new machine
let generalQuestion = null; // asked when the machine's name fits more than one general schedule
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

function showFound() {
  resultBox.replaceChildren();
  addPiece(resultBox, 'h2', 'What it found');
  showDetails(resultBox, found, false);
  if (generalQuestion) showGeneralQuestion(resultBox, generalQuestion, pickGeneral);
  const skipped = found.label?.skipped ?? [];
  if (skipped.length > 0) addPiece(resultBox, 'p', `Didn't use picture ${skipped.join(', ')}.`);
  resultBox.hidden = resultBox.children.length === 1; // only the heading
}

// While it's searching, the T-Rex shows up and both buttons wait, so nothing gets added half done.
function setBusy(busy) {
  searchButton.disabled = busy;
  addAssetButton.disabled = busy;
  busyRex.hidden = !busy;
}

// Stops any search that's running and clears what it showed.
function clearSearch() {
  searchNumber += 1;
  found = null;
  generalQuestion = null;
  setBusy(false);
  searchStatus.textContent = '';
  searchError.textContent = '';
  resultBox.hidden = true;
  resultBox.replaceChildren();
}

// Shows the box for the shop code. It only comes up when the server asks for it.
function askForCode() {
  codeBox.hidden = false;
  shopCode.value = loadShopCode();
  shopCode.focus();
}

const mustStop = (error) => error.message === 'changed' || error.needsCode;

// Reads the labels. If any picture is sideways, it turns it and reads them all again,
// because the AI gets a lot more letters right that way.
async function readLabels(pictures, ask) {
  const label = await ask('Reading the labels...', '/api/labels', { pictures });
  if (!label.turns?.some(Boolean)) return label;
  try {
    const upright = await Promise.all(pictures.map((data, place) => (
      label.turns[place] ? turnPicture(data, label.turns[place]) : data
    )));
    return await ask('Turning the sideways ones to read them better...', '/api/labels', { pictures: upright });
  } catch (error) {
    if (mustStop(error)) throw error;
    return label; // the first try is still good
  }
}

const isStandIn = ({ fit }) => fit === 'similar'; // for similar equipment, not this one

// Tries the manuals in order, best one first. True once one works.
// Along the way it keeps the best one that opened, and the best one that didn't.
async function tryManuals(manuals, specs, ask) {
  for (const manual of manuals) {
    const { pdf, page } = manual;
    try {
      const question = { model: found.model, pdf, page: pdf ? '' : page, specs };
      const care = await ask('Reading a manual...', '/api/maintenance', question);
      const works = care.sameKind && care.tasks.length > 0;
      if (works && found.manual) found.closer = { ...found.manual, opened: true };
      if (works || (care.sameKind && !found.manual)) Object.assign(found, { manual, care });
      if (works) return true;
    } catch (error) {
      if (mustStop(error)) throw error;
      const better = !found.closer || (manual.fit === 'exact' && found.closer.fit !== 'exact');
      if (better) Object.assign(found, { closer: manual, trouble: error });
    }
  }
  return false;
}

// Does a quick search first. If that doesn't turn up this machine's own manual, it digs
// deeper. A manual for similar equipment is only the last resort.
async function findBestManual(clues, specs, ask) {
  const quick = await ask('Looking for the manual...', '/api/manual', clues);
  const { forSale, makerNote, askPage } = quick;
  Object.assign(found, { forSale, makerNote, askPage });
  const ownManuals = quick.manuals.filter((manual) => !isStandIn(manual));
  if (await tryManuals(ownManuals, specs, ask)) return;

  let deep = { manuals: [] };
  try {
    const status = "Haven't found its own manual yet. Digging deeper, so give it a couple of minutes...";
    deep = await ask(status, '/api/manual', { ...clues, deep: true });
  } catch (error) {
    if (mustStop(error)) throw error; // anything else, use what the quick search found
  }
  found.forSale = deep.forSale || forSale;
  found.makerNote = deep.makerNote || makerNote;
  found.askPage = deep.askPage || askPage;
  const alreadyTried = ownManuals.map(({ pdf, page }) => pdf || page);
  const newOnes = deep.manuals.filter((manual) => !isStandIn(manual) && !alreadyTried.includes(manual.pdf || manual.page));
  if (await tryManuals(newOnes, specs, ask)) return;
  await tryManuals([...quick.manuals, ...deep.manuals].filter(isStandIn), specs, ask);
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

const generalNotes = {
  shown: "No maintenance came from a manual, so it's showing a general schedule for this kind of machine.",
  asked: 'No maintenance came from a manual. Answer the question below to see a general schedule.',
  law: "No maintenance came from a manual, so it's showing the checks a federal rule sets for this kind of equipment.",
};
const noteFor = (general) => (general.law ? 'law' : 'shown');

// When no manual gave any maintenance, falls back on the general schedule for this kind
// of machine. If the name fits more than one, it asks which. Says which it did.
async function addGeneral(kind, thisSearch) {
  if (!found || found.care?.tasks.length > 0) return '';
  const general = await findGeneral(kind).catch(() => null);
  if (!general || thisSearch !== searchNumber) return '';
  if (general.ask) generalQuestion = general;
  else found.general = general;
  showFound();
  return general.ask ? 'asked' : noteFor(general);
}

// Shows the general schedule the person picked.
async function pickGeneral(type) {
  const thisSearch = searchNumber;
  const general = await getGeneral(type).catch(() => null);
  if (!general || !found || thisSearch !== searchNumber) return;
  generalQuestion = null;
  found.general = general;
  showFound();
  searchStatus.textContent = `${generalNotes[noteFor(general)]} Check everything before you add it. ${leftNote}`.trim();
}

// Tells people without the shop code how many free searches they have left.
function sayLeft(left) {
  if (left === undefined) return '';
  if (left === 0) return 'That was your last free search.';
  return `You have ${left} free search${left === 1 ? '' : 'es'} left.`;
}

async function runSearch() {
  clearSearch();
  const thisSearch = searchNumber;
  const pictures = labelPictures;

  // Asks the server, and stops here if something changed while we waited.
  const stopIfChanged = () => {
    if (thisSearch !== searchNumber) throw new Error('changed');
  };
  let pass; // carries a free search from one step to the next
  let left; // how many free searches they have after this one
  const ask = async (status, address, question) => {
    stopIfChanged();
    searchStatus.textContent = status;
    let trouble = null;
    const answer = await askServer(address, { ...question, pass }).catch((error) => { trouble = error; });
    stopIfChanged();
    ({ pass = pass, left = left } = answer ?? trouble);
    if (trouble) throw trouble;
    codeBox.hidden = true; // it let us in
    return answer;
  };

  if (pictures.length === 0 && !modelBox.value.trim()) {
    searchError.textContent = 'Add a picture of the label, or type the make and model.';
    return;
  }

  setBusy(true);
  try {
    if (pictures.length > 0 && lastRead?.pictures !== pictures) {
      lastRead = { pictures, label: await readLabels(pictures.map(({ data }) => data), ask) };
    }
    const label = pictures.length > 0 ? lastRead.label : null;
    found = { label };
    if (label) {
      clearFilledIn();
      fillBox('item', label.kind);
      if (label.model) fillBox('model', `${label.maker} ${label.model}`.trim());
      fillBox('serial', label.serial);
      showFound();
    }

    // Searches with every clue there is. Old equipment may only have a few.
    const kind = kindBox.value.trim();
    const typedModel = modelBox.value.trim();
    const typedOver = typedModel && typedModel !== filledIn.model; // then the label doesn't count
    const { maker = '', names = [], power, specs = [], made, serial, modelBlank, help } = typedOver ? {} : label ?? {};
    if (!typedModel && names.length === 0 && !modelBlank) {
      throw new Error(help || "Couldn't find anything to search with. Try a picture of another label.");
    }
    const facts = [power, ...specs].filter(Boolean);
    const clues = { kind, model: typedModel, maker, names, specs: facts, made, serial };
    found.model = typedModel || `${maker} ${kind}`.trim();
    found.noModel = !typedModel && Boolean(modelBlank);
    await findBestManual(clues, [...names, ...facts], ask);
    try {
      pickManual();
    } finally {
      showFound();
    }
    if (!found.manual) {
      throw new Error("Couldn't find a manual for this one. You can still add it, and it keeps what's on the label.");
    }
    const general = await addGeneral(kind, thisSearch);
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
    if (error.needsCode) askForCode();
  }
  setBusy(false);
}

searchButton.addEventListener('click', runSearch);

shopCode.addEventListener('input', () => {
  try {
    localStorage.setItem('shopCode', shopCode.value.trim());
  } catch {
    searchError.textContent = "This browser won't let us remember the code.";
  }
});
shopCode.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault(); // Enter searches here, it doesn't add the equipment
  runSearch();
});

// New pictures or a different model need a new search.
const picturesChanged = clearSearch;
modelBox.addEventListener('input', ({ isTrusted }) => {
  if (isTrusted) clearSearch(); // a person typed it, not fillBox
});
modelBox.form.addEventListener('reset', () => {
  filledIn = {};
  lastRead = null;
  clearSearch();
});
