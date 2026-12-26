// The Request page: check the form, save it as a new job, then go to the Jobs page.
const form = document.querySelector('#request-form');
const assetBox = document.querySelector('#asset');
const fieldNames = ['person', 'asset', 'problem', 'urgency', 'needBy'];

// Puts every asset in the drop-down, sorted by kind, and keeps the one already picked.
function fillAssets() {
  const current = assetBox.value;
  assetBox.querySelectorAll('optgroup').forEach((group) => group.remove());
  Object.entries(assetTypes).forEach(([type, { title }]) => {
    const group = addPiece(assetBox, 'optgroup', '');
    group.label = title;
    loadAssets()
      .filter((item) => item.type === type)
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach(({ id, name, buildingId }) => {
        const text = buildingId ? `${name} (${findAssetName(buildingId)})` : name;
        addPiece(group, 'option', text).value = id;
      });
  });
  assetBox.value = current;
  if (assetBox.selectedIndex < 0) assetBox.value = '';
}

keepFresh(fillAssets);

// The Assets page links here with one picked, like request.html?asset=1003.
const fromLink = Number(new URLSearchParams(location.search).get('asset'));
const picked = loadAssets().find(({ asset }) => asset === fromLink);
if (picked) assetBox.value = picked.id;

// Gives back a message for each field that has a problem.
function findErrors({ person, asset, problem, urgency, needBy }) {
  const errors = {};
  if (!person) errors.person = 'Type your name.';
  if (!asset) errors.asset = 'Choose what needs fixing.';
  if (!problem) errors.problem = "Say what's wrong.";
  if (!urgency) errors.urgency = 'Choose how urgent it is.';
  if (!needBy) errors.needBy = 'Pick a date.';
  else if (needBy < dayFromToday(0)) errors.needBy = 'Pick today or a later date.';
  else if (parseInt(needBy) > new Date().getFullYear() + 5) errors.needBy = 'Check the year.';
  return errors;
}

runForm(form, fieldNames, findErrors, ({ asset, ...answers }) => {
  const job = { ...answers, equipmentId: Number(asset), id: Date.now(), doneOn: '' };
  if (!saveJobs([...loadJobs(), job])) {
    showMessage("It didn't save", "This browser won't save it. Private browsing or full storage can cause that.");
    return;
  }
  // Go to the Jobs page, so they can see it in line. That page shows the message.
  clearForm(form, fieldNames);
  sessionStorage.setItem('justSent', job.id);
  location.href = 'jobs.html';
});
