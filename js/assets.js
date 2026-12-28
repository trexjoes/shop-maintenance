// The Assets page. It opens with three choices: buildings, equipment and tools.
// The address says which one is open, like assets.html?type=tool.
const link = new URLSearchParams(window.location.search);
const addBox = document.querySelector('#add-box');
const searchBox = document.querySelector('#search');
const buildingForm = document.querySelector('#building-form');
const assetForm = document.querySelector('#asset-form');
const buildingBox = document.querySelector('#building');
const pictureField = document.querySelector('.picture-field');

// Scanning a tag opens this page with its number, like assets.html?asset=1008&shop=3fa9c2d4.
// The shop part says whose list the tag was printed from. If that isn't this browser's
// list, the same number could be a different machine here. So it shows nothing and says why.
let scanned = Number(link.get('asset'));
const tagShop = link.get('shop');
const isOtherShop = Boolean(scanned && tagShop && tagShop !== loadRecords().shop);
const scannedAsset = isOtherShop ? undefined : loadAssets().find(({ asset }) => asset === scanned);
const type = scannedAsset ? scannedAsset.type : link.get('type');
const words = assetTypes[type]; // empty until one of the three is picked

let editing = null; // the asset being fixed in the form, or null when it's adding a new one

// ---------- Set up the page for the one that's picked ----------
if (words) {
  document.title = `${words.title} | Shop Maintenance`;
  document.querySelector('h1').textContent = words.title;
  document.querySelector(`.tile[data-type="${type}"]`).setAttribute('aria-current', 'page');
  searchBox.placeholder = words.example;
  buildingForm.hidden = type !== 'building';
  assetForm.hidden = type === 'building';
}
addBox.hidden = !words;
document.querySelector('#list').hidden = !words && !scanned;

// The words on the form. They change while it's fixing a saved one.
function nameForm() {
  const title = editing ? `Edit: ${editing.name}, asset ${editing.asset}` : words?.add ?? 'Add one';
  document.querySelector('#add-title').textContent = title;
  buildingForm.querySelector('[type="submit"]').textContent = editing ? 'Save changes' : 'Add a building';
  assetForm.querySelector('[type="submit"]').textContent = editing ? 'Save changes' : words?.add ?? 'Add it';
  document.querySelectorAll('.cancel').forEach((button) => { button.hidden = !editing; });
  pictureField.hidden = Boolean(editing); // a search is for a new one
}

// ---------- The list ----------
function renderAssets() {
  const assets = loadAssets();
  document.querySelectorAll('.tile').forEach((tile) => {
    tile.querySelector('strong').textContent = assets.filter((item) => item.type === tile.dataset.type).length;
  });
  fillBuildings(assets);

  const sameType = assets.filter((item) => item.type === type);
  const search = searchBox.value.trim();
  const visible = sameType
    .filter((item) => (scanned ? item.asset === scanned && !isOtherShop : matchesSearch(getSearchText(item), search)))
    .sort((a, b) => a.name.localeCompare(b.name));

  let emptyText = search ? `Nothing matches "${search}".` : 'Nothing here yet.';
  if (scanned) emptyText = `Asset ${scanned} isn't on the list in this browser.`;
  if (scanned && isOtherShop) {
    emptyText = `That tag was printed from a different list than the one in this browser, so asset ${scanned} can't be shown here. Open it on the device the tag was printed from.`;
  }
  showCards(visible.map(makeCard), `Showing ${visible.length} of ${sameType.length}`, emptyText);
  showDeleted('asset', afterChange);
  flagOldSchedules();
}

function getSearchText({ asset, name, address = '', buildingId, model = '', serial = '' }) {
  const building = buildingId ? findAssetName(buildingId) : '';
  return `${asset} ${name} ${address} ${building} ${model} ${serial}`;
}

// Puts every building in the drop-down, and keeps the one already picked.
function fillBuildings(assets) {
  const current = buildingBox.value;
  buildingBox.length = 1; // leaves only "Choose one"
  assets
    .filter((item) => item.type === 'building')
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach(({ id, name }) => { addPiece(buildingBox, 'option', name).value = id; });
  buildingBox.value = current;
  if (buildingBox.selectedIndex < 0) buildingBox.value = '';
}

// ---------- One card ----------
const wasWords = { name: 'the name', building: 'the building', model: 'the model', serial: 'the serial number', address: 'the address' };

// Says what a change took away, like: the name was "Dril".
function describeChange({ on, was }) {
  const parts = Object.entries(was).map(([key, value]) => `${wasWords[key] ?? key} was ${value ? `"${value}"` : 'blank'}`);
  return `${formatDate(on)}: ${parts.join(', ')}.`;
}

function makeCard(item) {
  const { id, asset, name, address, buildingId, model, serial, details, changes = [] } = item;
  const jobs = [...getJobsFor(id)].sort(soonestFirst);
  const inside = getInside(id);
  const which = `${name}, asset ${asset}`; // so two with the same name read differently
  const card = document.createElement('li');
  card.dataset.id = id;
  if (jobs.some(isOverdue)) card.className = 'overdue';

  addPiece(card, 'h2', name);
  addPiece(card, 'p', `Asset number: ${asset}`);
  if (address) addPiece(card, 'p', `Address: ${address}`);
  if (buildingId) addPiece(card, 'p', `Building: ${findAssetName(buildingId)}`);
  if (model) addPiece(card, 'p', `Model: ${model}`);
  if (serial) addPiece(card, 'p', `Serial: ${serial}`);

  if (inside.length > 0) {
    const list = addFold(card, `Inside: ${inside.length} ${inside.length === 1 ? 'asset' : 'assets'}`);
    [...inside].sort((a, b) => a.name.localeCompare(b.name)).forEach((other) => {
      addPiece(addPiece(list, 'li', ''), 'a', `${other.name}, asset ${other.asset}`).href = `assets.html?asset=${other.asset}`;
    });
  }

  if (hasDetails(details)) {
    const box = addPiece(card, 'details', '', 'found');
    addPiece(box, 'summary', nameDetails(details));
    box.open = asset === scanned;
    try {
      showDetails(box, details, true, (pickedType, label) => pickForSaved(item, pickedType, label));
    } catch { // one card with damaged details shouldn't take the whole list down
      box.replaceChildren();
      addPiece(box, 'summary', "Saved details that can't be shown");
      addPiece(box, 'p', "What was saved with this one can't be read. Nothing was thrown away, and a backup still has it.");
    }
  }

  if (jobs.length > 0) {
    const list = addFold(card, `Jobs: ${jobs.filter(isOpen).length} open, ${jobs.length} total`);
    jobs.forEach(({ problem, needBy, doneOn }) => {
      addPiece(list, 'li', `${problem}. ${doneOn ? `Done ${formatDate(doneOn)}` : describeDue(needBy)}.`);
    });
  }

  if (changes.length > 0) {
    const list = addFold(card, `Changes: ${changes.length}`);
    changes.forEach((change) => addPiece(list, 'li', describeChange(change)));
  }

  const actions = addPiece(card, 'div', '', 'actions');
  addAction(actions, 'Report a problem', which, `request.html?asset=${asset}`);
  addAction(actions, 'Asset tag', which, `tag.html?asset=${asset}`);
  addButton(actions, 'Edit', which, () => startEdit(item), 'quiet');

  // Anything with jobs stays, so its history is never lost. A building stays while
  // something is still in it. Both are checked again when it really deletes.
  if (jobs.length === 0 && inside.length === 0) {
    addButton(actions, 'Delete', which, () => {
      const result = deleteAsset(id);
      afterChange();
      showResult(result, 'Deleted', `${which}. It's in the deleted list at the bottom of this page.`, {
        button: 'Undo',
        onClick: () => {
          const back = putBack('asset', id);
          afterChange();
          showResult(back, 'Put back', which);
        },
      });
    }, 'delete');
  }
  return card;
}

// A list that stays folded up until someone opens it.
function addFold(card, title) {
  const fold = addPiece(card, 'details', '');
  addPiece(fold, 'summary', title);
  return addPiece(fold, 'ul', '', 'history');
}

function addAction(actions, text, name, address) {
  const action = addPiece(actions, 'a', text);
  action.href = address;
  action.setAttribute('aria-label', `${text}: ${name}`);
}

function afterChange() {
  forgetRecords();
  renderAssets();
  document.querySelector('.count').focus();
}

// ---------- The general schedule on a saved card ----------
// Answers the general schedule question for an asset that's already saved.
async function pickForSaved(item, pickedType, label) {
  let general = null;
  try {
    if (pickedType) general = await getGeneral(pickedType);
  } catch {
    general = null;
  }
  if (pickedType && !general) {
    showMessage("It didn't load", "The general schedules didn't load. Check the internet and pick again.", { failed: true });
    return;
  }
  const details = { ...item.details, question: { ...item.details.question, answer: label }, savedOn: dayFromToday(0) };
  if (general) details.general = general;
  else delete details.general;
  const result = changeDetails(item.id, details);
  afterChange();
  showResult(result, general ? 'General schedule added' : 'No general schedule', `${item.name}, asset ${item.asset}`);
}

// A general schedule is copied onto the asset the day it's added. If the library has been
// corrected since, this says so on the card and offers the newer one. It never swaps it in
// by itself, because someone should look at what changed.
async function flagOldSchedules() {
  const withGeneral = loadAssets().filter(({ details }) => details?.general);
  if (withGeneral.length === 0) return;
  let library;
  try {
    library = await loadGeneral();
  } catch {
    return;
  }
  for (const item of withGeneral) {
    const { general } = item.details;
    const box = document.querySelector(`.cards li[data-id="${item.id}"] .found`);
    const newer = general.library === library.made ? null : await getGeneral(general.type);
    const unchanged = !newer || JSON.stringify([newer.tasks, newer.safety, newer.timing]) === JSON.stringify([general.tasks, general.safety, general.timing]);
    if (!box || unchanged || box.querySelector('.newer')) continue;
    const note = addPiece(box, 'p', 'This general schedule has been corrected since it was put on this asset. ', 'heads-up newer');
    box.querySelector('summary').after(note);
    addButton(note, 'Use the corrected one', `${item.name}, asset ${item.asset}`, () => {
      const result = changeDetails(item.id, { ...item.details, general: newer, savedOn: dayFromToday(0) });
      afterChange();
      showResult(result, 'Schedule updated', `${item.name}, asset ${item.asset}. Look it over before you go by it.`);
    });
  }
}

// ---------- Adding one, or fixing one that's saved ----------
const buildingFields = ['buildingName', 'address'];
const assetFields = ['item', 'building', 'model', 'serial'];

// Opens the form with a saved asset's own words in it. Its number and its jobs don't change.
function startEdit(item) {
  const isBuilding = item.type === 'building';
  clearForm(isBuilding ? buildingForm : assetForm, isBuilding ? buildingFields : assetFields);
  editing = item;
  nameForm();
  if (isBuilding) {
    document.querySelector('#buildingName').value = item.name;
    document.querySelector('#address').value = item.address ?? '';
  } else {
    document.querySelector('#item').value = item.name;
    buildingBox.value = item.buildingId;
    document.querySelector('#model').value = item.model ?? '';
    document.querySelector('#serial').value = item.serial ?? '';
  }
  addBox.open = true;
  addBox.scrollIntoView();
  document.querySelector(isBuilding ? '#buildingName' : '#item').focus();
}

function stopEdit() {
  editing = null;
  nameForm();
}

// Both forms hand their answers here. It adds a new asset, or saves the changes to the one
// being fixed. boxFor says which box each kind of problem belongs to.
function saveAsset(fields, form, names, boxFor) {
  const wasEditing = editing;
  const result = editing ? changeAsset(editing.id, fields) : addAsset({ type, ...fields });
  if (!result.ok) {
    const box = boxFor[Object.keys(result.errors)[0]] ?? names[0];
    markField(box, result.message);
    document.getElementById(box).focus();
    return;
  }
  stopEdit();
  clearForm(form, names);
  addBox.open = false;
  searchBox.value = '';
  scanned = 0;
  afterChange();
  if (wasEditing) showMessage('Changes saved', `${fields.name}, asset ${wasEditing.asset}`);
}

runForm(buildingForm, buildingFields, ({ buildingName }) => {
  const problems = checkAsset(loadRecords(), { type: 'building', name: buildingName }, editing?.id);
  return problems.name ? { buildingName: problems.name } : {};
}, ({ buildingName, address }) => {
  saveAsset({ name: buildingName, address }, buildingForm, buildingFields, { name: 'buildingName' });
});

// Equipment and tools use the same form, and both have to belong to a building.
runForm(assetForm, assetFields, ({ item, building, serial }) => {
  const problems = checkAsset(loadRecords(), { type, name: item, buildingId: Number(building), serial }, editing?.id);
  const errors = {};
  if (problems.name) errors.item = problems.name;
  if (problems.building) errors.building = problems.building;
  return errors;
}, ({ item, building, model, serial }) => {
  const fields = { name: item, buildingId: Number(building), model, serial };
  if (!editing && found && hasDetails(found)) fields.details = { ...found, savedOn: dayFromToday(0) }; // from the Search button
  saveAsset(fields, assetForm, assetFields, { name: 'item', building: 'building' });
});

document.querySelectorAll('.cancel').forEach((button) => {
  button.addEventListener('click', () => {
    const isBuilding = editing?.type === 'building';
    stopEdit();
    clearForm(isBuilding ? buildingForm : assetForm, isBuilding ? buildingFields : assetFields);
    addBox.open = false;
    document.querySelector('.count').focus();
  });
});

searchBox.addEventListener('input', () => {
  scanned = 0; // typing a search shows the whole list again
  renderAssets();
});
if (scanned) searchBox.value = scanned;

// Other pages link here with #add on the end, to open the form.
if (window.location.hash === '#add') addBox.open = true;
nameForm();
keepFresh(renderAssets);
