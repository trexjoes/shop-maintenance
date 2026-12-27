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

// The add form only says it found the manual, to keep that screen simple.
// The saved card has the links to open it and download it.
function showManual(parent, { title, pdf, page, seal, fromMaker, note }, model, isSaved) {
  addPiece(parent, 'h3', 'Manual');
  const line = addPiece(parent, 'p', '');
  if (!isSaved) {
    line.textContent = `Found it: ${title || model}`;
  } else {
    addLink(line, title || 'Open the manual', pdf);
    if (page) {
      line.append(' from ');
      addLink(line, new URL(page).hostname.replace('www.', ''), page);
    }
  }
  if (note) addPiece(parent, 'p', note);
  else if (!fromMaker) addPiece(parent, 'p', "This one isn't from the maker's own site.");

  if (isSaved) {
    const download = addLink(parent, 'Download the manual', `/api/download?${new URLSearchParams({ pdf, seal })}`);
    download.className = 'download';
    download.download = `${model} manual.pdf`.replace(/[\\/:*?"<>|]/g, '-');
  }
}

function showCare(parent, { covers, tasks, safety, parts, warranty }, noModel) {
  if (!covers && !noModel) addPiece(parent, 'p', "This manual doesn't name your exact model, so check it first.", 'error');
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

// Shows whatever we have. A piece that wasn't found is left out.
function showDetails(parent, { label, manual, care, model, noModel }, isSaved) {
  if (noModel) {
    const next = manual ? ' This is the closest manual it could find, so check it first.' : '';
    addPiece(parent, 'p', `The label has no model number on it.${next}`, 'heads-up');
  }
  if (label) showLabel(parent, label);
  if (manual) showManual(parent, manual, model, isSaved);
  if (care) showCare(parent, care, noModel);
}
