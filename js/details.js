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

function showCare(parent, { covers, tasks, safety, parts, warranty, partial }, fit) {
  if (!covers && !fitWords[fit]) addPiece(parent, 'p', "This manual doesn't name your exact model, so check it first.", 'error');
  if (partial) addPiece(parent, 'p', "The manual has more than fits here, so this isn't all of it. Open the manual for the rest.", 'heads-up');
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

// Shown on every general schedule, so nobody takes it for the maker's own instructions.
const generalNote = "This did not come from the maker's manual. It's a general schedule for this kind of machine, "
  + 'from public government maintenance guides. Treat it as a recommendation, not an instruction from us. '
  + "If you have the maker's manual, follow that first. You decide what gets done, and your equipment is your responsibility.";

// Shown when the checks come from a rule, so nobody takes them for our advice.
const lawNote = 'These checks come from a federal safety rule. If the rule covers your shop, they are required. '
  + 'Make sure it applies to you. Your state, your fire code or your insurer may ask for more.';

// Shown over the checks a rule sets, when they sit on a schedule that is mostly a guide's advice.
const ruleNote = 'The checks in this part come from a safety rule or a law, not from a guide. If it covers your shop, '
  + 'they are required. Make sure it applies to you. Your state, your fire code or your insurer may ask for more.';

// The tasks, each with a link to the page it came from.
function showTasks(parent, heading, tasks) {
  addPiece(parent, 'h3', heading);
  const list = addPiece(parent, 'ul', '', 'tasks');
  tasks.forEach(({ task, every, how, only, from: source, link }) => {
    const item = addPiece(list, 'li', '');
    addPiece(item, 'h4', only ? `${task} (${only})` : task);
    addPiece(item, 'p', `How often: ${every}`);
    if (how) addPiece(item, 'p', how);
    const where = addPiece(item, 'p', 'Source: ', 'hint');
    if (link) addLink(where, source, link);
    else where.append(source);
  });
}

// A general schedule, for when no manual gave any maintenance. It always says where it came
// from. Some are the checks a rule sets, and those say so. savedOn is the day it was put on
// a saved asset.
function showGeneral(parent, { type, covers, law = false, timing = [], safety, tasks, sources, library }, savedOn) {
  addPiece(parent, 'h3', law ? `May be required by law: ${type}` : `General schedule: ${type}`, 'general-title').tabIndex = -1;
  addPiece(parent, 'p', covers);
  timing.forEach((line) => addPiece(parent, 'p', line));
  addPiece(parent, 'p', law ? lawNote : generalNote, 'heads-up');
  const from = addPiece(parent, 'p', 'It comes from: ');
  sources.forEach(({ name, url }, place) => {
    if (place > 0) from.append(', ');
    addLink(from, name, url);
  });
  from.append('. No government agency endorses this app.');
  if (library) {
    const saved = savedOn ? ` It was put on this asset ${formatDate(savedOn)}.` : '';
    addPiece(parent, 'p', `This is the ${formatDate(library)} draft of the schedule. Nobody has reviewed it for your shop.${saved}`, 'hint');
  }
  addList(parent, law ? 'Also in the rule' : 'General safety', safety);

  // Some schedules mix a guide's advice with checks a rule sets. Those go in two parts,
  // so a rule is never taken for advice, and advice is never taken for a rule.
  const fromRule = tasks.filter(({ rule }) => rule);
  if (law || fromRule.length === 0) {
    showTasks(parent, law ? 'What the rule calls for' : 'General maintenance', tasks);
    return;
  }
  showTasks(parent, 'General maintenance', tasks.filter(({ rule }) => !rule));
  addPiece(parent, 'h3', 'Set by a rule or a law');
  addPiece(parent, 'p', ruleNote, 'heads-up');
  showTasks(parent, 'What the rule calls for', fromRule);
}

// The buttons for a question about the general schedule. "Something else" and "Not sure"
// are always there, because the choices can't cover every machine.
function showChoices(parent, { ask, about, choices }, onPick) {
  if (about) addPiece(parent, 'p', about);
  addPiece(parent, 'p', ask);
  const row = addPiece(parent, 'div', '', 'choices');
  choices.forEach(({ label, type }) => addButton(row, label, 'show the general schedule', () => onPick(type, label)));
  ['Something else', 'Not sure'].forEach((label) => {
    addButton(row, label, 'leave the general schedule off', () => onPick('', label));
  });
}

// Asks which general schedule fits. The question stays with the machine, so it can be
// answered later, or answered again if the first answer was wrong.
function showGeneralQuestion(parent, question, hasGeneral, isSaved, onPick) {
  if (!onPick) return;
  if (hasGeneral) {
    const line = addPiece(parent, 'p', 'Not the right kind? ');
    addButton(line, 'Pick again', 'choose a different general schedule', () => {
      line.replaceChildren();
      showChoices(line, question, onPick);
    });
    return;
  }
  addPiece(parent, 'h3', 'General schedule', 'general-title').tabIndex = -1;
  if (question.answer) addPiece(parent, 'p', `There's no general schedule on this one. The answer was "${question.answer}".`);
  showChoices(parent, question, onPick);
  if (!isSaved) addPiece(parent, 'p', 'You can add it without answering. The question stays on its card.', 'hint');
}

// This machine's own manual, when the search couldn't use it. A person can still open it.
function showCloser(parent, { title, pdf, page, opened, linkOnly }, isSaved) {
  let why = opened ? "Its own manual doesn't list any maintenance" : "A better match wouldn't open for the search";
  if (linkOnly) why = 'A manual the search can link to but not read';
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

// Says how the search went, so one that ran into trouble doesn't look like one that finished.
function showWent(parent, { wouldNotOpen = 0, otherKind = 0, noTasks = 0, linkOnly = 0, deepFailed = false } = {}) {
  const count = (number, one, many) => `${number} ${number === 1 ? one : many}`;
  const lines = [];
  if (deepFailed) lines.push("The deeper search didn't finish, so this is only what the quick search turned up. Click Search to try again.");
  if (wouldNotOpen) lines.push(`${count(wouldNotOpen, "manual wouldn't open", "manuals wouldn't open")} for the search.`);
  if (linkOnly) lines.push(`${count(linkOnly, 'manual', 'manuals')} can only be linked to, not read. The link is on the card after you add it.`);
  if (otherKind) lines.push(`${count(otherKind, 'manual was', 'manuals were')} for a different kind of machine.`);
  if (noTasks) lines.push(`${count(noTasks, 'manual opened but lists', 'manuals opened but list')} no regular maintenance.`);
  addList(parent, 'How the search went', lines);
}

// True if a search left anything worth showing. The add form and the saved cards both go by
// this, so whatever one saves, the other shows.
function hasDetails(details) {
  if (!details) return false;
  const { label, manual, closer, care, general, question, noModel, forSale, makerNote, askPage } = details;
  return Boolean(manual || closer || care || general || question || noModel || forSale || makerNote || askPage
    || label?.made || label?.power || label?.specs?.length > 0 || (label?.maker && !label?.model));
}

// The heading for a saved card's details. It always says where the maintenance came from,
// so a general schedule or a rule is never hidden behind the word "Manual".
function nameDetails({ manual, care, general }) {
  const parts = [];
  if (manual) parts.push(care?.tasks?.length > 0 ? 'manual and maintenance' : 'manual');
  if (general) parts.push(general.law ? 'checks the law may require' : 'general maintenance');
  if (parts.length === 0) return 'More from the label';
  const title = parts.join(', and ');
  return title[0].toUpperCase() + title.slice(1);
}

// Shows whatever we have. A piece that wasn't found is left out.
// onPick is what to do when someone answers the general schedule question.
function showDetails(parent, details, isSaved, onPick) {
  const { label, manual, closer, care, general, question, went, model, noModel, forSale, makerNote, askPage, savedOn } = details;
  if (noModel) addPiece(parent, 'p', 'The label has no model number on it.', 'heads-up');
  if (label) showLabel(parent, label);
  if (makerNote) addPiece(parent, 'p', makerNote);
  if (manual) showManual(parent, manual, model, isSaved);
  if (closer) showCloser(parent, closer, isSaved);
  if (forSale) showForSale(parent, forSale, isSaved);
  const hasItsOwn = manual && manual.fit !== 'similar';
  if (askPage && isSaved && !hasItsOwn) addLink(addPiece(parent, 'p', ''), 'Ask the maker for the manual', askPage);
  if (care) showCare(parent, care, manual?.fit);
  if (!isSaved) showWent(parent, went);
  if (general) showGeneral(parent, general, savedOn);
  if (question) showGeneralQuestion(parent, question, Boolean(general), isSaved, onPick);
}
