// General maintenance schedules, one for each kind of machine. They come from public
// government maintenance guides. Some are the checks a federal or state rule sets.
// The search falls back on one when no manual gives any maintenance.
// It never puts one on by itself. It says what it thinks the machine is, and asks.
let generalSchedules = null; // loaded the first time one is needed

async function loadGeneral() {
  if (generalSchedules) return generalSchedules;
  // no-cache makes the browser check for a newer copy every time the page loads it
  const answer = await fetch('data/general-schedules.json', { cache: 'no-cache' });
  if (!answer.ok) throw new Error('The general schedules did not load.');
  const library = await answer.json();
  if (!Array.isArray(library?.schedules)) throw new Error('The general schedules did not load.');
  generalSchedules = library;
  return generalSchedules;
}

// When someone comes back to the page, it lets go of its copy, so the next search
// checks for a newer one.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) generalSchedules = null;
});

// Plain words with a space on each side, so "pump" can't match inside "pumpkin".
// Each word is made singular, so "Air compressors" and "Power presses" still match.
function plainWords(text) {
  const single = (word) => {
    if (word.length <= 3) return word;
    if (/(ss|ch|sh|x|z)es$/.test(word)) return word.slice(0, -2); // presses, switches, boxes
    if (word.endsWith('ies')) return `${word.slice(0, -3)}y`; // batteries
    if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1);
    return word;
  };
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  return ` ${words.map(single).join(' ')} `;
}

// What the page needs from one schedule, with the guides it came from and the date of
// the library, so a saved card can tell when the library has changed since.
function toGeneral({ type, covers, law = false, timing = [], safety, tasks, guides: codes }) {
  const sources = codes.map((code) => generalSchedules.guides[code]);
  return { type, covers, law, timing, safety, tasks, sources, library: generalSchedules.made };
}

// Every place one of the names shows up in the words, with where it starts and ends.
function findNames(words, owners) {
  const matches = [];
  owners.forEach((owner) => owner.names.forEach((name) => {
    const nameWords = plainWords(name);
    let start = words.indexOf(nameWords);
    while (start >= 0) {
      matches.push({ owner, start, end: start + nameWords.length - 1 });
      start = words.indexOf(nameWords, start + 1);
    }
  }));
  // A short name inside a longer one doesn't count. "Sump pump" is not also a "pump".
  const isInside = (small, big) => big.start <= small.start && big.end >= small.end && big.end - big.start > small.end - small.start;
  return matches.filter((match) => !matches.some((other) => isInside(match, other)));
}

// The name the words end with is what the thing is. A "motor driven pump" is a pump, and a
// "pump motor" is a motor. If two fit the same words, the one that asks a question wins.
function findHead(words, owners) {
  let head = null;
  findNames(words, owners).forEach((match) => {
    const isLater = !head || match.end > head.end;
    const isTie = head && match.end === head.end && match.start === head.start && match.owner.ask;
    if (isLater || isTie) head = match;
  });
  return head;
}

// Works out what general schedule could fit what the machine is, and hands back a
// question to ask. It never hands back a schedule without asking. It gives back nothing
// when the name doesn't fit one, when a word in it rules the schedule out (a hydraulic
// press is not a mechanical press), or when every choice is ruled out.
async function findGeneral(kind) {
  const all = plainWords(kind);
  if (all.trim() === '') return null;
  const { schedules, questions = [], partWords = [] } = await loadGeneral();
  const owners = [...schedules, ...questions];
  const isRuledOut = ({ not = [] }) => not.some((word) => all.includes(plainWords(word)));
  const findSchedule = (type) => schedules.find((schedule) => schedule.type === type);
  // The choices that are still possible for this one, as { label, type }.
  const getChoices = (owner, label) => (owner.ask
    ? owner.choices.filter(({ type }) => !isRuledOut(findSchedule(type)))
    : [{ label, type: owner.type }].filter(() => !isRuledOut(owner)));

  // The whole thing is a name we know, like "Belts, pulleys and shafts".
  const exact = owners.filter((owner) => owner.names.some((name) => plainWords(name) === all));
  let heads = exact.length > 0 ? [{ owner: exact.find((owner) => owner.ask) ?? exact[0], isAll: true }] : [];
  let endsWithPart = false;
  if (heads.length === 0) {
    // What comes after "with" or "for" describes it. It isn't what it is.
    const what = ` ${all.split(/ (?:with|w|for) /)[0].trim()} `;
    // "A pump and a compressor" names two things, so each one gets looked at.
    const pieces = what.split(' and ').map((piece) => ` ${piece.trim()} `);
    heads = pieces.map((piece) => findHead(piece, owners)).filter(Boolean);
    // A word like "charger" or "filter" at the end means it may be a part, not the machine.
    const last = pieces.at(-1);
    const lastWord = last.trim().split(' ').at(-1);
    endsWithPart = heads.length === 1 && partWords.includes(lastWord) && heads[0].end < last.length - 1;
  }
  if (heads.length === 0) return null;

  if (heads.length > 1) {
    const choices = heads.flatMap(({ owner }) => getChoices(owner, owner.type));
    const seen = new Set();
    const different = choices.filter(({ type }) => !seen.has(type) && seen.add(type));
    if (different.length === 0) return null;
    return { ask: 'That names more than one thing. Which one is this?', choices: different.map(({ type }) => ({ label: type, type })) };
  }

  const [{ owner }] = heads;
  if (endsWithPart) {
    const choices = getChoices(owner, 'The whole machine');
    if (choices.length === 0) return null;
    return { ask: 'That reads like a part or an add-on, not a whole machine. Which is it?', choices };
  }
  if (owner.ask) {
    const choices = getChoices(owner);
    return choices.length > 0 ? { ask: owner.ask, choices } : null;
  }
  if (isRuledOut(owner)) return null;
  const rule = owner.law ? ' The checks come from a safety rule, so make sure the rule covers yours.' : '';
  return {
    about: `It looks like this: ${owner.type}. ${owner.covers}${rule}`,
    ask: 'Is that what this is?',
    choices: [{ label: 'Yes, show the schedule', type: owner.type }],
  };
}

// The schedule the person picked when they answered the question.
async function getGeneral(type) {
  const { schedules } = await loadGeneral();
  const schedule = schedules.find((other) => other.type === type);
  return schedule ? toGeneral(schedule) : null;
}
