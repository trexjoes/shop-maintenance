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

// Fills in a box, but never writes over what a person typed.
function fillBox(name, text) {
  const box = document.getElementById(name);
  const typedByPerson = box.value.trim() && box.value !== filledIn[name];
  if (!text || typedByPerson) return;
  box.value = text.slice(0, box.maxLength);
  filledIn[name] = box.value;
  box.dispatchEvent(new Event('input', { bubbles: true })); // checks the box again
}

function showFound() {
  resultBox.replaceChildren();
  addPiece(resultBox, 'h2', 'What it found');
  showDetails(resultBox, found, false);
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

// Tries the manuals in order, best one first, and stops at the first one that works.
// If none of them lists any maintenance, it keeps the best one it could open.
async function readBestManual(manuals, specs, ask) {
  let closed = null; // the best one that wouldn't open
  for (const [index, manual] of manuals.entries()) {
    const status = index === 0 ? 'Reading the manual...' : 'That one was no good. Trying another manual...';
    try {
      const care = await ask(status, '/api/maintenance', { model: found.model, pdf: manual.pdf, specs });
      const works = care.sameKind && care.tasks.length > 0;
      if (works || (care.sameKind && !found.manual)) Object.assign(found, { manual, care });
      if (works) break;
    } catch (error) {
      if (error.message === 'changed' || error.needsCode) throw error;
      closed ??= { manual, error };
    }
  }
  if (closed && !found.manual) { // keep the link, so a person can still open it
    found.manual = closed.manual;
    showFound();
    throw closed.error;
  }
  if (closed && closed.manual.fit !== 'similar' && found.manual.fit === 'similar') found.closer = closed.manual;
}

async function runSearch() {
  clearSearch();
  const thisSearch = searchNumber;
  const pictures = labelPictures;

  // Asks the server, and stops here if something changed while we waited.
  const ask = async (status, address, question) => {
    searchStatus.textContent = status;
    const answer = await askServer(address, question);
    if (thisSearch !== searchNumber) throw new Error('changed');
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
      const answer = await ask('Reading the labels...', '/api/labels', { pictures: pictures.map(({ data }) => data) });
      lastRead = { pictures, label: answer };
    }
    const label = pictures.length > 0 ? lastRead.label : null;
    found = { label };
    if (label) {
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
    const { manuals, forSale } = await ask('Looking for the manual. This can take a minute...', '/api/manual', clues);

    Object.assign(found, {
      model: typedModel || `${maker} ${kind}`.trim(),
      noModel: !typedModel && Boolean(modelBlank),
      forSale,
    });
    await readBestManual(manuals, [...names, ...facts], ask);
    showFound();
    if (!found.manual) {
      throw new Error("Couldn't find a manual for this one. You can still add it, and it keeps what's on the label.");
    }
    searchStatus.textContent = 'Done. Check everything before you add it.';
  } catch (error) {
    if (thisSearch !== searchNumber) return;
    searchStatus.textContent = '';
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
