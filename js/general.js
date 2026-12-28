// General maintenance schedules, one for each kind of machine. They come from public
// government maintenance guides. Some are the checks a federal or state rule sets. The search falls back on one when no manual gives any maintenance.
let generalSchedules = null; // loaded the first time one is needed

async function loadGeneral() {
  if (generalSchedules) return generalSchedules;
  // no-cache makes the browser check for a newer copy every time
  const answer = await fetch('data/general-schedules.json', { cache: 'no-cache' });
  if (!answer.ok) throw new Error('The general schedules did not load.');
  generalSchedules = await answer.json();
  return generalSchedules;
}

// Plain words with a space on each side, so "pump" can't match inside "pumpkin".
// Drops the s off the end of a word, so "Air compressors" still matches.
function plainWords(text) {
  const words = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  const single = (word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);
  return ` ${words.map(single).join(' ')} `;
}

// What the page needs from one schedule, with the guides it came from.
function toGeneral({ type, covers, law = false, timing = [], safety, tasks, guides: codes }) {
  const sources = codes.map((code) => generalSchedules.guides[code]);
  return { type, covers, law, timing, safety, tasks, sources };
}

// Finds the schedule that fits what the machine is. The longest name wins, so "Sump pump"
// beats "pump". A name at the end counts most, so a "Motor driven pump" is a pump.
// Some names fit more than one schedule, like "Water heater". Then it hands back a
// question to ask, because it should never guess.
async function findGeneral(kind) {
  const words = plainWords(kind);
  if (words.trim() === '') return null;
  const { schedules, questions = [] } = await loadGeneral();
  let best = null;
  let bestScore = 0;
  const tryName = (name, answer, tieBreak) => {
    const nameWords = plainWords(name);
    if (!words.includes(nameWords)) return;
    const score = nameWords.length + (words.endsWith(nameWords) ? 1000 : 0) + tieBreak;
    if (score <= bestScore) return;
    best = answer;
    bestScore = score;
  };
  schedules.forEach((schedule) => schedule.names.forEach((name) => tryName(name, { schedule }, 0)));
  questions.forEach((question) => question.names.forEach((name) => tryName(name, { question }, 0.5)));
  if (!best) return null;
  return best.question ?? toGeneral(best.schedule);
}

// The schedule the person picked when they answered the question.
async function getGeneral(type) {
  const { schedules } = await loadGeneral();
  const schedule = schedules.find((other) => other.type === type);
  return schedule ? toGeneral(schedule) : null;
}
