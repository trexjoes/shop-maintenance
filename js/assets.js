// The Assets page. It opens with three choices: buildings, equipment and tools.
// The address says which one is open, like assets.html?type=tool.
const link = new URLSearchParams(window.location.search);
const addBox = document.querySelector('#add-box');
const searchBox = document.querySelector('#search');
const buildingForm = document.querySelector('#building-form');
const assetForm = document.querySelector('#asset-form');
const buildingBox = document.querySelector('#building');

// Scanning a tag opens this page with its number, like assets.html?asset=1008.
let scanned = Number(link.get('asset'));
const scannedAsset = loadAssets().find(({ asset }) => asset === scanned);
const type = scannedAsset ? scannedAsset.type : link.get('type');
const words = assetTypes[type]; // empty until one of the three is picked

// ---------- Set up the page for the one that's picked ----------
if (words) {
  document.title = `${words.title} | Shop Maintenance`;
  document.querySelector('h1').textContent = words.title;
  document.querySelector(`.tile[data-type="${type}"]`).setAttribute('aria-current', 'page');
  document.querySelector('#add-title').textContent = words.add;
  document.querySelector('#asset-form [type="submit"]').textContent = words.add;
  searchBox.placeholder = words.example;
  buildingForm.hidden = type !== 'building';
  assetForm.hidden = type === 'building';
}
addBox.hidden = !words;
document.querySelector('#list').hidden = !words && !scanned;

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
    .filter((item) => (scanned ? item.asset === scanned : matchesSearch(getSearchText(item), search)))
    .sort((a, b) => a.name.localeCompare(b.name));

  let emptyText = search ? `Nothing matches "${search}".` : 'Nothing here yet.';
  if (scanned) emptyText = `Asset ${scanned} isn't on the list in this browser.`;
  showCards(visible.map(makeCard), `Showing ${visible.length} of ${sameType.length}`, emptyText);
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
function makeCard(item) {
  const { id, asset, name, address, buildingId, model, serial, details } = item;
  const jobs = loadJobs().filter((job) => job.equipmentId === id).sort(soonestFirst);
  const inside = loadAssets().filter((other) => other.buildingId === id);
  const card = document.createElement('li');
  if (jobs.some(isOverdue)) card.className = 'overdue';

  addPiece(card, 'h2', name);
  addPiece(card, 'p', `Asset number: ${asset}`);
  if (address) addPiece(card, 'p', `Address: ${address}`);
  if (buildingId) addPiece(card, 'p', `Building: ${findAssetName(buildingId)}`);
  if (model) addPiece(card, 'p', `Model: ${model}`);
  if (serial) addPiece(card, 'p', `Serial: ${serial}`);

  if (inside.length > 0) {
    const list = addFold(card, `Inside: ${inside.length} ${inside.length === 1 ? 'asset' : 'assets'}`);
    inside.sort((a, b) => a.name.localeCompare(b.name)).forEach((other) => {
      addPiece(addPiece(list, 'li', ''), 'a', other.name).href = `assets.html?asset=${other.asset}`;
    });
  }

  const label = details?.label;
  if (details?.manual || details?.general || details?.forSale || details?.makerNote || label?.made || label?.power || label?.specs?.length > 0) {
    const box = addPiece(card, 'details', '', 'found');
    const title = details.manual ? 'Manual and maintenance' : details.general?.law ? 'Checks the law may require' : details.general ? 'General maintenance' : 'More from the label';
    addPiece(box, 'summary', title);
    box.open = asset === scanned;
    showDetails(box, details, true);
  }

  if (jobs.length > 0) {
    const list = addFold(card, `Jobs: ${jobs.filter(isOpen).length} open, ${jobs.length} total`);
    jobs.forEach(({ problem, needBy, doneOn }) => {
      addPiece(list, 'li', `${problem}. ${doneOn ? `Done ${formatDate(doneOn)}` : describeDue(needBy)}.`);
    });
  }

  const actions = addPiece(card, 'div', '', 'actions');
  addAction(actions, 'Report a problem', name, `request.html?asset=${asset}`);
  addAction(actions, 'Asset tag', name, `tag.html?asset=${asset}`);

  // Anything with jobs stays, so its history is never lost.
  // A building stays while something is still in it.
  if (jobs.length === 0 && inside.length === 0) {
    addButton(actions, 'Delete', name, () => {
      saveAssets(loadAssets().filter((other) => other.id !== id));
      afterChange();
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
  renderAssets();
  document.querySelector('.count').focus();
}

// ---------- Adding one ----------
function addAsset(newAsset, form, names) {
  if (!saveAssets([...loadAssets(), { id: Date.now(), type, ...newAsset }])) {
    markField(names[0], "This browser won't save it. Private browsing or full storage can cause that.");
    return;
  }
  clearForm(form, names);
  addBox.open = false;
  searchBox.value = '';
  scanned = 0;
  afterChange();
}

const buildingFields = ['buildingName', 'address'];
runForm(buildingForm, buildingFields, ({ buildingName }) => {
  const errors = {};
  if (!buildingName) errors.buildingName = 'Type the name of the building.';
  else if (loadAssets().some((other) => other.type === 'building' && isSame(other.name, buildingName))) {
    errors.buildingName = 'That building is already on the list.';
  }
  return errors;
}, ({ buildingName, address }) => {
  addAsset({ name: buildingName, address }, buildingForm, buildingFields);
});

// Equipment and tools use the same form, and both have to belong to a building.
const assetFields = ['item', 'building', 'model', 'serial'];
runForm(assetForm, assetFields, ({ item, building, serial }) => {
  const errors = {};
  const isTwin = (other) => (
    isSame(other.name, item) && other.buildingId === Number(building) && isSame(other.serial ?? '', serial)
  );
  if (!item) errors.item = 'Type what it is.';
  else if (loadAssets().some(isTwin)) {
    errors.item = `That one is already on the list. If this is another one, call it "${item} 2".`;
  }
  if (!building) errors.building = 'Choose the building.';
  return errors;
}, ({ item, building, model, serial }) => {
  const newAsset = { name: item, buildingId: Number(building), model, serial };
  if (found) newAsset.details = found; // from the Search button
  addAsset(newAsset, assetForm, assetFields);
});

searchBox.addEventListener('input', () => {
  scanned = 0; // typing a search shows the whole list again
  renderAssets();
});
if (scanned) searchBox.value = scanned;

// Other pages link here with #add on the end, to open the form.
if (window.location.hash === '#add') addBox.open = true;
keepFresh(renderAssets);
