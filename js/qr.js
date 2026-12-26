// Turns a web address into a QR code, right here in the browser.
// It always makes the same size: 33 by 33 squares, for up to 62 letters.
// The QR standard calls that "version 4, level M". It still scans with some damage.
const QR_SIZE = 33;
const QR_LONGEST = 62;

// ---------- The repair numbers ----------
// They let a phone fill in squares that are scratched or dirty (Reed-Solomon).
function multiply(a, b) {
  let result = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    result = (result << 1) ^ ((result >> 7) * 0x11d);
    if ((b >> bit) & 1) result ^= a;
  }
  return result;
}

function getRepairNumbers(data, count) {
  // Build the divisor, then the repair numbers are what's left after dividing.
  const divisor = Array(count).fill(0);
  divisor[count - 1] = 1;
  let root = 1;
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      divisor[j] = multiply(divisor[j], root) ^ (divisor[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  const left = Array(count).fill(0);
  data.forEach((number) => {
    const factor = number ^ left.shift();
    left.push(0);
    divisor.forEach((part, i) => { left[i] ^= multiply(part, factor); });
  });
  return left;
}

// ---------- The message, as a list of numbers ----------
function getNumbers(text) {
  const letters = [...new TextEncoder().encode(text)];
  if (letters.length > QR_LONGEST) throw new Error('That address is too long for the QR code.');

  // It starts with "this is text" (0100) and the length, then the letters.
  const toBits = (number, size) => number.toString(2).padStart(size, '0');
  const bits = `0100${toBits(letters.length, 8)}${letters.map((letter) => toBits(letter, 8)).join('')}0000`;
  const data = bits.match(/.{8}/g).map((byte) => parseInt(byte, 2));
  for (let filler = 236; data.length < 64; filler = filler === 236 ? 17 : 236) data.push(filler);

  // Split it in two halves, and take turns so one scratch can't ruin a whole half.
  const halves = [data.slice(0, 32), data.slice(32)];
  const repairs = halves.map((half) => getRepairNumbers(half, 18));
  const takeTurns = ([first, second]) => first.flatMap((number, i) => [number, second[i]]);
  return [...takeTurns(halves), ...takeTurns(repairs)];
}

// ---------- The squares ----------
// Gives back rows of true (dark) and false (light).
function makeQr(text) {
  const rows = Array.from({ length: QR_SIZE }, () => Array(QR_SIZE).fill(null)); // null is still empty
  const set = (x, y, dark) => {
    if (rows[y]?.[x] !== undefined) rows[y][x] = dark;
  };

  // The dotted lines that help the phone count squares.
  for (let i = 0; i < QR_SIZE; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  // The three big corner squares, and the small one near the fourth corner.
  const drawTarget = (centerX, centerY, reach, lightRings) => {
    for (let y = -reach; y <= reach; y += 1) {
      for (let x = -reach; x <= reach; x += 1) {
        const ring = Math.max(Math.abs(x), Math.abs(y));
        set(centerX + x, centerY + y, !lightRings.includes(ring));
      }
    }
  };
  drawTarget(3, 3, 4, [2, 4]);
  drawTarget(QR_SIZE - 4, 3, 4, [2, 4]);
  drawTarget(3, QR_SIZE - 4, 4, [2, 4]);
  drawTarget(QR_SIZE - 7, QR_SIZE - 7, 2, [1]);

  // Two copies of a code that tells the phone the repair level and the pattern used.
  const format = [...'101010000010010'].reverse().map((bit) => bit === '1');
  format.forEach((dark, i) => {
    if (i < 6) set(8, i, dark);
    else if (i < 8) set(8, i + 1, dark);
    else if (i === 8) set(7, 8, dark);
    else set(14 - i, 8, dark);
    if (i < 8) set(QR_SIZE - 1 - i, 8, dark);
    else set(8, QR_SIZE - 15 + i, dark);
  });
  set(8, QR_SIZE - 8, true);

  // The message snakes up and down the empty squares, two columns at a time.
  // Every other square is flipped, so there are no big blank spots.
  const bits = getNumbers(text).flatMap((number) => [7, 6, 5, 4, 3, 2, 1, 0].map((bit) => (number >> bit) & 1));
  let next = 0;
  let goingUp = true;
  for (let right = QR_SIZE - 1; right > 0; right -= 2) {
    if (right === 6) right = 5; // skips the dotted line
    for (let step = 0; step < QR_SIZE; step += 1) {
      const y = goingUp ? QR_SIZE - 1 - step : step;
      [right, right - 1].forEach((x) => {
        if (rows[y][x] !== null) return;
        const dark = bits[next] === 1;
        next += 1;
        rows[y][x] = (x + y) % 2 === 0 ? !dark : dark;
      });
    }
    goingUp = !goingUp;
  }
  return rows;
}

// Draws the QR code as a picture that stays sharp at any size.
function drawQr(parent, text, label) {
  const makeShape = (tag, details) => {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(details).forEach(([name, value]) => shape.setAttribute(name, value));
    return shape;
  };
  const border = 4; // phones need a white edge around it
  const squares = makeQr(text).flatMap((row, y) => (
    row.flatMap((dark, x) => (dark ? [`M${x + border} ${y + border}h1v1h-1z`] : []))
  ));
  const full = QR_SIZE + border * 2;
  const picture = makeShape('svg', {
    viewBox: `0 0 ${full} ${full}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges',
  });
  picture.append(
    makeShape('rect', { width: full, height: full, fill: '#ffffff' }),
    makeShape('path', { d: squares.join(''), fill: '#000000' }),
  );
  parent.append(picture);
}
