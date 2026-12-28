// Saving and loading the shop's records: the assets, the jobs, and the deleted ones.
// Every page loads this file right after shared.js.
// Everything is saved together under one name. That way a save either all happens or
// none of it does, and an asset's number can't change because half a save failed.

const SAVE_NAME = 'shopRecords';
const OLD_COPY_NAME = 'shopRecordsBefore'; // the records from before a restore, in case it was a mistake
const DAMAGED_NAME = 'shopRecordsDamaged'; // a copy that couldn't be read, kept so it's never lost
const OLD_NAMES = ['shopEquipment', 'shopJobs', 'shopLastAsset']; // where older versions saved things
const CANT_SAVE = "This browser won't save it. Private browsing or full storage can cause that.";

// What to tell people when the saved records can't be used.
const troubleWords = {
  damaged: "The saved shop records can't be read. Nothing has been changed or thrown away.",
  blocked: "This browser is blocking saved data, so nothing can be saved here. You're looking at the samples.",
};

// ---------- Reading what's saved ----------
// Reads what's saved under a name, and says what shape it's in: 'new' (nothing there yet),
// 'ok', 'damaged' (it can't be read) or 'blocked' (the browser won't allow it).
function readSaved(name) {
  let text;
  try {
    text = localStorage.getItem(name);
  } catch {
    return { state: 'blocked' };
  }
  if (text === null) return { state: 'new' };
  try {
    return { state: 'ok', value: JSON.parse(text), text };
  } catch {
    return { state: 'damaged', text };
  }
}

// ---------- Checking saved rows ----------
const isRow = (row) => Boolean(row) && typeof row === 'object' && !Array.isArray(row);
const isWords = (value) => typeof value === 'string';
const isNumber = (value) => Number.isSafeInteger(value) && value > 0;
const isDay = (value) => isWords(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) && toText(toDate(value)) === value;
const asList = (value) => (Array.isArray(value) ? value : []);

// True if a saved asset has everything an asset needs.
function isGoodAsset(item) {
  if (!isRow(item)) return false;
  const { id, type, name, buildingId, asset, model = '', serial = '', address = '', details } = item;
  if (!isNumber(id) || !isWords(name) || !name.trim() || !Object.hasOwn(assetTypes, type)) return false;
  if (type !== 'building' && !isNumber(buildingId)) return false;
  if (asset !== undefined && !isNumber(asset)) return false;
  return [model, serial, address].every(isWords) && (details === undefined || isRow(details));
}

// True if a saved job has everything a job needs.
function isGoodJob(job) {
  if (!isRow(job)) return false;
  const { id, equipmentId, problem, urgency, needBy, person = '', doneOn = '' } = job;
  return isNumber(id) && isNumber(equipmentId) && [problem, urgency, person].every(isWords)
    && isDay(needBy) && (doneOn === '' || isDay(doneOn));
}

// True if a deleted thing can still be put back.
function isGoodDeleted(entry) {
  if (!isRow(entry) || !isDay(entry.on)) return false;
  return (entry.kind === 'asset' && isGoodAsset(entry.item)) || (entry.kind === 'job' && isGoodJob(entry.item));
}

// Sorts saved rows into the good ones and the ones to set aside. A row is set aside when
// it can't be read, or when it has the same id or asset number as one before it.
function sortRows(rows, isGood) {
  const good = [];
  const bad = [];
  const ids = new Set();
  const numbers = new Set();
  rows.forEach((row) => {
    if (!isGood(row) || ids.has(row.id) || numbers.has(row.asset)) {
      bad.push(row);
      return;
    }
    ids.add(row.id);
    if (row.asset) numbers.add(row.asset);
    good.push(row);
  });
  return { good, bad };
}

// Older lists only had equipment, with the place typed on each one.
// This turns every place into a real building. The old samples go in the main shop.
function upgradeAssets(list) {
  const isOld = (row) => isRow(row) && !row.type;
  if (!list.some(isOld)) return list;
  const buildings = list.filter((row) => isRow(row) && row.type === 'building' && isWords(row.name));
  const added = [];
  // A new building gets an id nothing on the list has, so it can't be taken for something else.
  let lastId = Math.max(0, ...list.map((row) => (isRow(row) && isNumber(row.id) ? row.id : 0)));
  const getBuildingId = (name) => {
    let building = [...buildings, ...added].find((other) => isSame(other.name, name));
    if (!building) {
      lastId += 1;
      building = { id: lastId, type: 'building', name, address: '' };
      added.push(building);
    }
    return building.id;
  };
  const upgraded = list.map((row) => {
    if (!isOld(row)) return row;
    const { location: place, ...item } = row;
    const hasPlace = isWords(place) && place.trim() !== '';
    return { ...item, type: 'equipment', buildingId: getBuildingId(item.id <= 7 || !hasPlace ? 'Main shop' : place.trim()) };
  });
  return [...upgraded, ...added];
}

// Every asset gets its own number, starting at 1001. A number is never used
// again, even after a delete, because an old tag could still have it.
function addAssetNumbers(list, lastUsed) {
  let last = Math.max(lastUsed, ...list.map(({ asset = 0 }) => asset));
  return list.map((item) => {
    if (item.asset) return item;
    last += 1;
    return { ...item, asset: last };
  });
}

// Turns what was read into records the pages can trust. Rows that can't be used are set
// aside, not thrown away, so they're still there in a backup.
function makeRecords({ assets, jobs, trash, setAside, lastAsset, lastId, rev, shop }) {
  const assetRows = sortRows(upgradeAssets(asList(assets)), isGoodAsset);
  const jobRows = sortRows(asList(jobs), isGoodJob);
  const deleted = asList(trash).filter(isGoodDeleted);
  const lastUsed = Math.max(isNumber(lastAsset) ? lastAsset : 1000, ...deleted.map(({ item }) => item.asset ?? 0));
  const numbered = addAssetNumbers(assetRows.good, lastUsed);
  const everyId = [...numbered, ...jobRows.good, ...deleted.map(({ item }) => item)].map(({ id }) => id);
  return {
    version: 2,
    shop: isWords(shop) ? shop : '', // tells this shop's tags from another shop's
    rev: isNumber(rev) ? rev : 0, // goes up by one with every save
    lastAsset: Math.max(lastUsed, ...numbered.map(({ asset }) => asset)),
    lastId: Math.max(isNumber(lastId) ? lastId : 0, ...everyId),
    assets: numbered,
    jobs: jobRows.good,
    trash: deleted,
    setAside: [...asList(setAside), ...assetRows.bad, ...jobRows.bad, ...asList(trash).filter((entry) => !isGoodDeleted(entry))],
  };
}

const sampleRecords = () => makeRecords({ assets: sampleAssets, jobs: sampleJobs });
const emptyRecords = () => makeRecords({});
const hasLists = (value) => isRow(value) && Array.isArray(value.assets) && Array.isArray(value.jobs);

// Reads the records from the browser. The first visit starts with the samples.
// If what's saved can't be read, it says so. It never swaps in the samples and carries on.
function readRecords() {
  const now = readSaved(SAVE_NAME);
  if (now.state === 'blocked') return { ...sampleRecords(), trouble: 'blocked' };
  if (now.state === 'ok' && hasLists(now.value) && now.value.version === 2) return makeRecords(now.value);
  if (now.state !== 'new') return { ...emptyRecords(), trouble: 'damaged' };

  // Nothing is saved the new way. Older versions saved each list under its own name.
  const [oldAssets, oldJobs, oldLast] = OLD_NAMES.map(readSaved);
  const isBad = ({ state, value }) => state === 'damaged' || (state === 'ok' && !Array.isArray(value));
  if (isBad(oldAssets) || isBad(oldJobs)) return { ...emptyRecords(), trouble: 'damaged' };
  return makeRecords({
    assets: oldAssets.state === 'ok' ? oldAssets.value : sampleAssets,
    jobs: oldJobs.state === 'ok' ? oldJobs.value : sampleJobs,
    lastAsset: Number(oldLast.value),
  });
}

// Our copy of the records, so the page doesn't read and unpack them over and over.
let saved = null;

function loadRecords() {
  if (!saved) saved = { records: readRecords() };
  return saved.records;
}

// Forgets our copy. The next look reads what's really saved.
function forgetRecords() {
  saved = null;
}

const loadAssets = () => loadRecords().assets;
const loadJobs = () => loadRecords().jobs;

// ---------- Saving ----------
// Saves the records. True only if they're really there afterward.
function writeRecords({ trouble, ...records }) {
  const text = JSON.stringify(records);
  try {
    localStorage.setItem(SAVE_NAME, text);
    return localStorage.getItem(SAVE_NAME) === text;
  } catch {
    return false;
  }
}

// A short code that's different for every shop. It goes in the tags.
function makeShopId() {
  return [...crypto.getRandomValues(new Uint8Array(4))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// A new id that nothing has used before, not even something deleted.
function newId(records) {
  records.lastId += 1;
  return records.lastId;
}

// Every change to the records goes through here, one at a time.
// It reads the newest saved copy first, so it never writes over a change made in another
// tab. Then change(records) makes the change, or gives back a message when it can't be done.
// The answer is { ok: true }, or { ok: false, message } with why not. A change that
// doesn't save leaves everything the way it was.
function changeRecords(change) {
  forgetRecords();
  const current = loadRecords();
  if (current.trouble) return { ok: false, message: troubleWords[current.trouble] };
  const records = structuredClone(current);
  const message = change(records);
  if (message) return { ok: false, message };
  if (!records.shop) records.shop = makeShopId();
  records.rev += 1;
  if (!writeRecords(records)) return { ok: false, message: CANT_SAVE };
  saved = { records };
  return { ok: true };
}

// ---------- Looking things up ----------
// Sorts rows into groups, like the jobs for each asset.
function groupBy(rows, getKey) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = getKey(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  });
  return groups;
}

// Works these out once and remembers them until the records change. Drawing a long list
// would be slow if every card went through the whole list again.
function getLookups() {
  const { assets, jobs } = loadRecords();
  if (!saved.lookups) {
    const line = jobs.filter(isOpen).sort(soonestFirst);
    saved.lookups = {
      byId: new Map(assets.map((item) => [item.id, item])),
      line, // the open jobs in the order they come up
      places: new Map(line.map((job, place) => [job.id, place + 1])),
      jobsFor: groupBy(jobs, ({ equipmentId }) => equipmentId),
      inside: groupBy(assets.filter(({ buildingId }) => buildingId), ({ buildingId }) => buildingId),
    };
  }
  return saved.lookups;
}

const findAsset = (id) => getLookups().byId.get(id);
const getJobsFor = (id) => getLookups().jobsFor.get(id) ?? [];
const getInside = (id) => getLookups().inside.get(id) ?? [];

function findAssetName(id) {
  const match = findAsset(id);
  return match ? match.name : 'Not on the list anymore';
}

// Says which asset it is so it can't be taken for another one: its name, its number and
// its building. Two drills in the same shop still read differently.
function describeAsset(id) {
  const item = findAsset(id);
  if (!item) return 'Not on the list anymore';
  const building = item.buildingId ? `, ${findAssetName(item.buildingId)}` : '';
  return `${item.name}, asset ${item.asset}${building}`;
}

// ---------- Changing assets ----------
// Checks an asset against the records as they are right now. Gives back a message for
// each thing that's wrong. skipId is the asset being fixed, so it isn't compared with itself.
function checkAsset(records, { type, name, buildingId, serial = '' }, skipId = 0) {
  const errors = {};
  const others = records.assets.filter((other) => other.id !== skipId);
  const isBuilding = type === 'building';
  const isTwin = (other) => (
    isSame(other.name, name) && other.buildingId === buildingId && isSame(other.serial ?? '', serial)
  );
  if (!name) errors.name = isBuilding ? 'Type the name of the building.' : 'Type what it is.';
  else if (isBuilding && others.some((other) => other.type === 'building' && isSame(other.name, name))) {
    errors.name = 'That building is already on the list.';
  } else if (!isBuilding && others.some(isTwin)) {
    errors.name = `That one is already on the list. If this is another one, call it "${name} 2".`;
  }
  if (!isBuilding && !buildingId) errors.building = 'Choose the building.';
  else if (!isBuilding && !others.some((other) => other.id === buildingId && other.type === 'building')) {
    errors.building = "That building isn't on the list anymore. Choose another one.";
  }
  return errors;
}

// Runs a change that has to pass checkAsset first. The answer also has the errors,
// so the form can mark the right box.
function changeChecked(change) {
  let errors = {};
  const result = changeRecords((records) => {
    errors = change(records) ?? {};
    return Object.values(errors)[0];
  });
  return { ...result, errors };
}

// Adds an asset. It's checked again as it saves, because another tab may have changed the list.
function addAsset(newAsset) {
  return changeChecked((records) => {
    const errors = checkAsset(records, newAsset);
    if (Object.keys(errors).length > 0) return errors;
    records.lastAsset += 1;
    records.assets.push({ ...newAsset, id: newId(records), asset: records.lastAsset });
    return {};
  });
}

// Fixes a saved asset: its name, building, model, serial or address. Its id and its asset
// number never change, so its tag and its jobs still point to it. It keeps a note of what it was.
function changeAsset(id, fields) {
  return changeChecked((records) => {
    const item = records.assets.find((other) => other.id === id);
    if (!item) return { name: "That one isn't on the list anymore." };
    const errors = checkAsset(records, { ...item, ...fields }, id);
    if (Object.keys(errors).length > 0) return errors;
    const was = {};
    Object.keys(fields).forEach((key) => {
      if ((item[key] ?? '') === fields[key]) return;
      if (key === 'buildingId') was.building = records.assets.find((other) => other.id === item.buildingId)?.name ?? '';
      else was[key] = item[key] ?? '';
    });
    if (Object.keys(was).length > 0) item.changes = [...(item.changes ?? []), { on: dayFromToday(0), was }];
    Object.assign(item, fields);
    return {};
  });
}

// Swaps in newer details for a saved asset, like a general schedule that was corrected.
function changeDetails(id, details) {
  return changeRecords((records) => {
    const item = records.assets.find((other) => other.id === id);
    if (!item) return "That one isn't on the list anymore.";
    item.details = details;
    return '';
  });
}

// Deletes an asset. It goes to the deleted list, where it can be put back.
// Anything with jobs stays, so its history is never lost. A building stays while something
// is still in it. Both are checked again here, right as it saves.
function deleteAsset(id) {
  return changeRecords((records) => {
    const item = records.assets.find((other) => other.id === id);
    if (!item) return 'That one is already gone.';
    if (records.jobs.some((job) => job.equipmentId === id)) return 'It has jobs now, so it stays on the list.';
    if (records.assets.some((other) => other.buildingId === id)) return 'Something is in that building now, so it stays on the list.';
    records.assets = records.assets.filter((other) => other !== item);
    records.trash.push({ kind: 'asset', item, on: dayFromToday(0) });
    return '';
  });
}

// ---------- Changing jobs ----------
// Adds a job. The answer has the new job in it.
function addJob(answers) {
  let job;
  const result = changeRecords((records) => {
    if (!records.assets.some(({ id }) => id === answers.equipmentId)) return "That one isn't on the list anymore. Choose it again.";
    job = { ...answers, id: newId(records), doneOn: '' };
    records.jobs.push(job);
    return '';
  });
  return { ...result, job };
}

// Fixes a job that's still open. It keeps a note of what it was.
function changeJob(id, fields) {
  return changeRecords((records) => {
    const job = records.jobs.find((other) => other.id === id);
    if (!job) return "That job isn't on the list anymore.";
    if (job.doneOn) return "That job is done. Reopen it first if it needs to change.";
    if (!records.assets.some((item) => item.id === fields.equipmentId)) return "That one isn't on the list anymore. Choose it again.";
    const was = {};
    Object.keys(fields).forEach((key) => {
      if (job[key] === fields[key]) return;
      if (key === 'equipmentId') was.asset = records.assets.find((item) => item.id === job.equipmentId)?.name ?? '';
      else was[key] = job[key];
    });
    if (Object.keys(was).length > 0) job.changes = [...(job.changes ?? []), { on: dayFromToday(0), was }];
    Object.assign(job, fields);
    return '';
  });
}

// Marks a job done today, or opens it again. It sets what was asked for. So doing it
// twice, or from two tabs, can't flip it back, and the day it was done doesn't move.
function setJobDone(id, done) {
  return changeRecords((records) => {
    const job = records.jobs.find((other) => other.id === id);
    if (!job) return "That job isn't on the list anymore.";
    if (Boolean(job.doneOn) !== done) job.doneOn = done ? dayFromToday(0) : '';
    return '';
  });
}

// Deletes a finished job. It goes to the deleted list, where it can be put back.
function deleteJob(id) {
  return changeRecords((records) => {
    const job = records.jobs.find((other) => other.id === id);
    if (!job) return 'That one is already gone.';
    if (!job.doneOn) return "That job is open again, so it stays on the list.";
    records.jobs = records.jobs.filter((other) => other !== job);
    records.trash.push({ kind: 'job', item: job, on: dayFromToday(0) });
    return '';
  });
}

// ---------- Deleted things ----------
const findDeleted = (records, kind, id) => records.trash.find((entry) => entry.kind === kind && entry.item.id === id);

// Puts a deleted asset or job back on the list.
function putBack(kind, id) {
  return changeRecords((records) => {
    const entry = findDeleted(records, kind, id);
    if (!entry) return "That one isn't in the deleted list anymore.";
    if (kind === 'asset') {
      const errors = checkAsset(records, entry.item);
      if (errors.building) return 'Its building is gone. Put the building back first.';
      if (errors.name) return 'One just like it is on the list now, so it stays deleted.';
      records.assets.push(entry.item);
    } else {
      if (!records.assets.some((item) => item.id === entry.item.equipmentId)) return 'Its asset is gone. Put the asset back first.';
      records.jobs.push(entry.item);
    }
    records.trash = records.trash.filter((other) => other !== entry);
    return '';
  });
}

// Takes a deleted thing away for good. The page asks twice before it calls this.
function deleteForGood(kind, id) {
  return changeRecords((records) => {
    const entry = findDeleted(records, kind, id);
    if (!entry) return 'That one is already gone.';
    records.trash = records.trash.filter((other) => other !== entry);
    return '';
  });
}

// ---------- Backup and restore ----------
// The records as a file someone can keep. The shop code is never in it.
function makeBackup() {
  const { trouble, ...records } = loadRecords();
  return JSON.stringify({ app: 'Shop Maintenance', backup: 1, made: dayFromToday(0), records }, null, 1);
}

// Reads a backup file and checks all of it before anything is changed.
function readBackup(text) {
  const notOurs = { ok: false, message: "That file isn't a Shop Maintenance backup." };
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return notOurs;
  }
  if (!isRow(file) || file.app !== 'Shop Maintenance' || !hasLists(file.records)) return notOurs;
  const records = makeRecords(file.records);
  const unreadable = records.setAside.length - asList(file.records.setAside).length;
  if (unreadable > 0) {
    return { ok: false, message: `${unreadable} of the records in that backup can't be read, or share a number, so it wasn't used.` };
  }
  return { ok: true, records, made: isDay(file.made) ? file.made : '' };
}

// The saved text that couldn't be read, word for word, so someone can try to rescue it.
function getDamagedText() {
  return [SAVE_NAME, ...OLD_NAMES]
    .map((name) => ({ name, text: readSaved(name).text }))
    .filter(({ text }) => text !== undefined)
    .map(({ name, text }) => `${name}:\n${text}\n`)
    .join('\n');
}

// Puts new records in place of what's saved now. What was there is kept on the side
// first, so nothing is lost if it was a mistake.
function replaceRecords(incoming) {
  forgetRecords();
  const current = loadRecords();
  if (current.trouble === 'blocked') return { ok: false, message: troubleWords.blocked };
  const { trouble, ...keep } = current;
  if (trouble) {
    try {
      localStorage.setItem(DAMAGED_NAME, getDamagedText());
    } catch {
      // No room for a second copy. The page already said to download the damaged one first.
    }
  } else {
    try {
      localStorage.setItem(OLD_COPY_NAME, JSON.stringify(keep));
    } catch {
      return { ok: false, message: "There isn't room in this browser to keep a copy of what's here now, so nothing was changed." };
    }
  }
  const records = { ...incoming, shop: incoming.shop || makeShopId(), rev: Math.max(incoming.rev, current.rev) + 1 };
  if (!writeRecords(records)) return { ok: false, message: CANT_SAVE };
  saved = { records };
  return { ok: true };
}

// True if there's a copy from before the last restore to go back to.
const canUndoRestore = () => hasLists(readSaved(OLD_COPY_NAME).value);

// Goes back to the records from before the last restore.
function undoRestore() {
  const old = readSaved(OLD_COPY_NAME);
  if (!hasLists(old.value)) return { ok: false, message: "There's no earlier copy to go back to." };
  return replaceRecords(makeRecords(old.value));
}
