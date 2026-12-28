// The Request page: check the form, save it as a new job, then go to the Jobs page.
// It also fixes a job that's already saved, when the address has the job in it,
// like request.html?job=12.
const form = document.querySelector('#request-form');
const assetBox = document.querySelector('#asset');
const fieldNames = ['person', 'asset', 'problem', 'urgency', 'needBy'];
const address = new URLSearchParams(location.search);
const editing = loadJobs().find((job) => job.id === Number(address.get('job')) && !job.doneOn);

// Puts every asset in the drop-down, sorted by kind, and keeps the one already picked.
// Each one shows its number and its building, so two with the same name can be told apart.
function fillAssets() {
  const current = assetBox.value;
  assetBox.querySelectorAll('optgroup').forEach((group) => group.remove());
  Object.entries(assetTypes).forEach(([type, { title }]) => {
    const group = addPiece(assetBox, 'optgroup', '');
    group.label = title;
    loadAssets()
      .filter((item) => item.type === type)
      .sort((a, b) => a.name.localeCompare(b.name) || a.asset - b.asset)
      .forEach(({ id }) => { addPiece(group, 'option', describeAsset(id)).value = id; });
  });
  assetBox.value = current;
  if (assetBox.selectedIndex < 0) assetBox.value = '';
}

keepFresh(fillAssets);

// The Assets page links here with one picked, like request.html?asset=1003.
const fromLink = Number(address.get('asset'));
const picked = loadAssets().find(({ asset }) => asset === fromLink);
if (picked) assetBox.value = picked.id;

if (editing) {
  document.title = 'Change a request | Shop Maintenance';
  document.querySelector('h1').textContent = 'Change a request';
  document.querySelector('.intro').textContent = 'Fix what needs fixing, then save it.';
  form.querySelector('[type="submit"]').textContent = 'Save changes';
  fieldNames.forEach((name) => {
    document.getElementById(name).value = name === 'asset' ? editing.equipmentId : editing[name];
  });
}

// Gives back a message for each field that has a problem.
function findErrors({ person, asset, problem, urgency, needBy }) {
  const errors = {};
  const isOldDate = editing && needBy === editing.needBy; // a late job keeps its date
  if (!person) errors.person = 'Type your name.';
  if (!asset) errors.asset = 'Choose what needs fixing.';
  else if (!findAsset(Number(asset))) errors.asset = "That one isn't on the list anymore. Choose it again.";
  if (!problem) errors.problem = "Say what's wrong.";
  if (!urgency) errors.urgency = 'Choose how urgent it is.';
  if (!needBy) errors.needBy = 'Pick a date.';
  else if (needBy < dayFromToday(0) && !isOldDate) errors.needBy = 'Pick today or a later date.';
  else if (parseInt(needBy) > new Date().getFullYear() + 5) errors.needBy = 'Check the year.';
  return errors;
}

runForm(form, fieldNames, findErrors, ({ asset, ...answers }) => {
  const fields = { ...answers, equipmentId: Number(asset) };
  const result = editing ? changeJob(editing.id, fields) : addJob(fields);
  if (!result.ok) {
    showMessage("It didn't save", result.message, { failed: true });
    return;
  }
  // Go to the Jobs page, so they can see it in line. That page shows the message.
  clearForm(form, fieldNames);
  location.href = editing ? `jobs.html?changed=${editing.id}` : `jobs.html?new=${result.job.id}`;
});
