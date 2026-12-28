// The Asset tag page: a tag to print and stick on one asset.
// The link picks which one, like tag.html?asset=1008.
const SITE = 'https://shop-maintenance.vercel.app'; // where the QR code goes

const tagBox = document.querySelector('#tag');
const printButton = document.querySelector('#print');
const assetNumber = Number(new URLSearchParams(location.search).get('asset'));
const item = loadAssets().find(({ asset }) => asset === assetNumber);

showTrouble();
if (item) {
  // The tag carries this list's own code along with the number. A scan only opens the
  // asset on a list with the same code, so the tag can't open somebody else's machine
  // that happens to have the same number. The code is saved the first time it's needed.
  // The QR code only holds 62 letters, so the tag uses the short page t.html, which
  // passes the scan along to the Assets page.
  if (!loadRecords().shop) changeRecords(() => '');
  const { shop } = loadRecords();
  const address = shop ? `${SITE}/t.html?a=${item.asset}&s=${shop}` : `${SITE}/assets.html?asset=${item.asset}`;
  document.title = `Asset ${item.asset} tag | Shop Maintenance`;
  drawQr(tagBox, address, `QR code for asset ${item.asset}`);
  const words = addPiece(tagBox, 'div', '');
  addPiece(words, 'p', item.asset, 'tag-number');
  addPiece(words, 'p', item.name);
  document.querySelector('#back').href = `assets.html?type=${item.type}`;
  printButton.addEventListener('click', () => window.print());
} else {
  tagBox.hidden = true;
  printButton.hidden = true;
  document.querySelector('#tag-note').hidden = true;
  document.querySelector('.empty').hidden = false;
}
