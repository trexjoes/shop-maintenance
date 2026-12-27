// Shows what a search found: the label facts, the manual, and how to take care of it.
// The add form and the saved cards both use this.

function addLink(parent, text, address) {
  const link = addPiece(parent, 'a', text);
  link.href = address;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function addList(parent, heading, lines) {
  if (lines.length === 0) return;
  addPiece(parent, 'h3', heading);
  const list = addPiece(parent, 'ul', '', 'plain');
  lines.forEach((line) => addPiece(list, 'li', line));
}

const withPage = (text, page) => (page ? `${text} (Page ${page})` : text);

function showLabel(parent, { maker, model, made, power, specs = [] }) {
  const lines = [];
  if (maker && !model) lines.push(`Maker: ${maker}`);
  if (made) lines.push(`Made: ${made}`);
  if (power) lines.push(`Power: ${power}`);
  addList(parent, 'Also on the label', [...lines, ...specs]);
}

const fitWords = {
  series: 'This manual covers the whole series, so check that it fits yours.',
  similar: "It couldn't use a manual for this exact one. This is for similar equipment, so check it before you go by it.",
};

// The add form only says it found the manual, to keep that screen simple.
// The saved card has the links to open it and download it.
function showManual(parent, { title, pdf, page, seal, fit, fromMaker, note }, model, isSaved) {
  addPiece(parent, 'h3', 'Manual');
  const line = addPiece(parent, 'p', '');
  if (!isSaved) {
    line.textContent = `Found it: ${title || model}`;
  } else {
    addLink(line, title || 'Open the manual', pdf || page);
    if (pdf && page) {
      line.append(' from ');
      addLink(line, new URL(page).hostname.replace('www.', ''), page);
    }
  }
  if (fitWords[fit]) addPiece(parent, 'p', fitWords[fit], 'heads-up');
  if (note) addPiece(parent, 'p', note);
  else if (!fromMaker) addPiece(parent, 'p', "This one isn't from the maker's own site.");

  if (!pdf) addPiece(parent, 'p', "It's a web page, so there's no file to download.");
  else if (isSaved) {
    const download = addLink(parent, 'Download the manual', `/api/download?${new URLSearchParams({ pdf, seal })}`);
    download.className = 'download';
    download.download = `${model} manual.pdf`.replace(/[\\/:*?"<>|]/g, '-');
  }
}

function showCare(parent, { covers, tasks, safety, parts, warranty }, fit) {
  if (!covers && !fitWords[fit]) addPiece(parent, 'p', "This manual doesn't name your exact model, so check it first.", 'error');
  addList(parent, 'Before you work on it', safety);

  addPiece(parent, 'h3', 'Maintenance');
  if (tasks.length === 0) addPiece(parent, 'p', "The manual doesn't list any regular maintenance.");
  const list = addPiece(parent, 'ul', '', 'tasks');
  tasks.forEach(({ task, every, how, page }) => {
    const item = addPiece(list, 'li', '');
    addPiece(item, 'h4', task);
    addPiece(item, 'p', `How often: ${every}`);
    addPiece(item, 'p', withPage(how, page));
  });

  addList(parent, 'Parts and supplies', parts.map(({ part, number, page }) => (
    withPage(number ? `${part}: ${number}` : part, page)
  )));
  if (warranty) addList(parent, 'Warranty', [warranty]);
}

// This machine's own manual, when the search couldn't use it. A person can still open it.
function showCloser(parent, { title, pdf, page, opened }, isSaved) {
  const why = opened ? "Its own manual doesn't list any maintenance" : "A better match wouldn't open for the search";
  const line = addPiece(parent, 'p', `${why}: ${isSaved ? '' : title}`);
  if (isSaved) addLink(line, title || 'Open it', pdf || page);
}

// Some makers only sell the manual. The saved card has the link.
function showForSale(parent, forSale, isSaved) {
  const line = addPiece(parent, 'p', 'The maker sells the manual for this one.');
  if (!isSaved) return;
  line.append(' ');
  addLink(line, 'See it on their site', forSale);
}

// Shows whatever we have. A piece that wasn't found is left out.
function showDetails(parent, { label, manual, closer, care, model, noModel, forSale, makerNote, askPage }, isSaved) {
  if (noModel) addPiece(parent, 'p', 'The label has no model number on it.', 'heads-up');
  if (label) showLabel(parent, label);
  if (makerNote) addPiece(parent, 'p', makerNote);
  if (manual) showManual(parent, manual, model, isSaved);
  if (closer) showCloser(parent, closer, isSaved);
  if (forSale) showForSale(parent, forSale, isSaved);
  const hasItsOwn = manual && manual.fit !== 'similar';
  if (askPage && isSaved && !hasItsOwn) addLink(addPiece(parent, 'p', ''), 'Ask the maker for the manual', askPage);
  if (care) showCare(parent, care, manual?.fit);
}
