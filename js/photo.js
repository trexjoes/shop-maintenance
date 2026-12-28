// The label pictures on the Assets page: pick or drop them, make them
// smaller, and show them.
const photoBox = document.querySelector('#photo');
const dropBox = document.querySelector('.drop-box');
const photoStatus = document.querySelector('#photo-status');
const photoError = document.querySelector('#photo-error');
const pictureList = document.querySelector('#pictures');
const mostPictures = 10;
const biggestPicture = 420000;

// The pictures that are ready for the AI to read.
let labelPictures = [];
let timesCleared = 0;

// Loads a picture so it can be drawn. This keeps working while you're in another tab.
function loadPicture(address) {
  return new Promise((done, failed) => {
    const picture = new Image();
    picture.addEventListener('load', () => done(picture));
    picture.addEventListener('error', () => failed(new Error("That picture won't open.")));
    picture.src = address;
  });
}

async function openPicture(file) {
  const address = URL.createObjectURL(file);
  try {
    return await loadPicture(address);
  } finally {
    URL.revokeObjectURL(address);
  }
}

// Chrome can't open iPhone (HEIC) pictures, so this turns one into a JPG.
// The converter is a big file, so it only loads when it's needed.
async function convertPicture(file) {
  const { heicTo } = await import('./vendor/heic-to.js');
  return heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 });
}

// Phone pictures are huge. This makes the longest side 1600 dots,
// which is still sharp enough to read small print.
async function shrinkPicture(file) {
  let picture;
  try {
    picture = await openPicture(file);
  } catch {
    picture = await openPicture(await convertPicture(file));
  }
  const scale = Math.min(1, 1600 / Math.max(picture.naturalWidth, picture.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.naturalWidth * scale);
  canvas.height = Math.round(picture.naturalHeight * scale);
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return squeezePicture(canvas);
}

// Turns a sideways picture so the words are the right way up.
async function turnPicture(data, degrees) {
  const picture = await loadPicture(data);
  const { naturalWidth: width, naturalHeight: height } = picture;
  const isSideways = degrees % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = isSideways ? height : width;
  canvas.height = isSideways ? width : height;
  const pen = canvas.getContext('2d');
  pen.translate(canvas.width / 2, canvas.height / 2);
  pen.rotate(degrees * Math.PI / 180);
  pen.drawImage(picture, -width / 2, -height / 2);
  return squeezePicture(canvas);
}

// All ten have to fit in one trip to the server, so this squeezes a big one more.
// If the lowest quality still isn't small enough, it makes the picture itself smaller.
function squeezePicture(canvas) {
  let quality = 0.8;
  let data = canvas.toDataURL('image/jpeg', quality);
  while (data.length > biggestPicture && quality > 0.3) {
    quality -= 0.1;
    data = canvas.toDataURL('image/jpeg', quality);
  }
  let smaller = canvas;
  while (data.length > biggestPicture && smaller.width > 400 && smaller.height > 400) {
    const next = document.createElement('canvas');
    next.width = Math.round(smaller.width * 0.8);
    next.height = Math.round(smaller.height * 0.8);
    next.getContext('2d').drawImage(smaller, 0, 0, next.width, next.height);
    smaller = next;
    data = smaller.toDataURL('image/jpeg', quality);
  }
  return data;
}

// Shows every picture with its own Remove button.
function renderPictures() {
  pictureList.replaceChildren(...labelPictures.map(({ name, data }, place) => {
    const item = document.createElement('li');
    const picture = addPiece(item, 'img', '');
    picture.src = data;
    picture.alt = `Picture ${place + 1}: ${name}`;
    addButton(item, 'Remove', name, () => {
      labelPictures = labelPictures.filter((other, otherPlace) => otherPlace !== place);
      photoError.textContent = '';
      clearFilledIn(labelPictures.length === 0); // no pictures left, so start over
      renderPictures();
      photoBox.focus();
    });
    return item;
  }));
  picturesChanged();
}

// Adds pictures to the ones already there, and says which ones wouldn't work.
async function addPictures(files) {
  const clearedBefore = timesCleared;
  const unopened = [];
  let tooMany = false;
  photoError.textContent = '';

  for (const [place, file] of files.entries()) {
    let data = '';
    photoStatus.textContent = `Adding picture ${place + 1} of ${files.length}...`;
    try {
      data = await shrinkPicture(file);
    } catch {
      unopened.push(file.name);
    }
    // Stop if the form was cleared while the pictures were loading.
    if (clearedBefore !== timesCleared) return;
    const isNew = data && !labelPictures.some((other) => other.data === data);
    if (isNew && labelPictures.length >= mostPictures) tooMany = true;
    else if (isNew) labelPictures = [...labelPictures, { name: file.name, data }];
    renderPictures();
  }

  photoStatus.textContent = '';
  const problems = [];
  if (unopened.length > 0) problems.push(`Couldn't open ${unopened.join(', ')}. Take it again or pick another one.`);
  if (tooMany) problems.push(`It can only take ${mostPictures} pictures.`);
  photoError.textContent = problems.join(' ');
}

photoBox.addEventListener('change', () => {
  addPictures([...photoBox.files]);
  photoBox.value = ''; // so the same picture can be picked again
});

// Pictures can be dropped anywhere on the page, so a near miss still counts.
const hasFiles = (event) => event.dataTransfer.types.includes('Files');

document.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  if (assetForm.hidden) return; // buildings don't need pictures
  addBox.open = true;
  dropBox.classList.add('ready');
});

document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) dropBox.classList.remove('ready');
});

document.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dropBox.classList.remove('ready');
  if (!assetForm.hidden) addPictures([...event.dataTransfer.files]);
});

// Clearing the form clears the pictures too.
photoBox.form.addEventListener('reset', () => {
  timesCleared += 1;
  labelPictures = [];
  photoStatus.textContent = '';
  photoError.textContent = '';
  renderPictures();
});
