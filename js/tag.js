// The Asset tag page: a tag to print and stick on one asset.
// The link picks which one, like tag.html?asset=1008.
const SITE = 'https://shop-maintenance.vercel.app'; // where the QR code goes

const tagBox = document.querySelector('#tag');
const printButton = document.querySelector('#print');
const assetNumber = Number(new URLSearchParams(location.search).get('asset'));
const item = loadAssets().find(({ asset }) => asset === assetNumber);

if (item) {
  document.title = `Asset ${item.asset} tag | Shop Maintenance`;
  drawQr(tagBox, `${SITE}/assets.html?asset=${item.asset}`, `QR code for asset ${item.asset}`);
  const words = addPiece(tagBox, 'div', '');
  addPiece(words, 'p', item.asset, 'tag-number');
  addPiece(words, 'p', item.name);
  document.querySelector('#back').href = `assets.html?type=${item.type}`;
  printButton.addEventListener('click', () => window.print());
} else {
  tagBox.hidden = true;
  printButton.hidden = true;
  document.querySelector('.empty').hidden = false;
}
