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

    // Some labels have no model number at all. Then it searches with everything else on the label.
    const kind = kindBox.value.trim();
    const typedModel = modelBox.value.trim();
    const noModel = !typedModel && Boolean(label.modelBlank);
    if (!typedModel && !noModel) {
      throw new Error(label.help || "Couldn't find a model number. Try a picture of another label.");
    }
    if (label?.help) searchError.textContent = label.help;
    const model = typedModel || `${label.maker} ${kind}`.trim();
    const extra = noModel ? { maker: label.maker, specs: [label.power, ...label.specs].filter(Boolean) } : {};
    if (noModel) {
      found.noModel = true;
      showFound();
    }

    const manual = await ask('Looking for the manual...', '/api/manual', { kind, model: typedModel, ...extra });
    if (!manual.pdf) {
      throw new Error(noModel
        ? "Couldn't find a manual that fits. You can still add it, and it keeps what's on the label."
        : manual.note || "Couldn't find a manual for that model. Check the number and try again.");
    }
    Object.assign(found, { manual, model });
    showFound();

    found.care = await ask('Reading the manual...', '/api/maintenance', { model, pdf: manual.pdf, specs: extra.specs });
    showFound();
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
