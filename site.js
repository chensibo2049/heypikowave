const languages = document.querySelector('.languages');
const copy = document.querySelector('#copy');
const account = document.querySelector('#account');
const feedback = document.querySelector('#feedback');
const photo = document.querySelector('.scene img');
const chineseAlt = photo.alt;
const text = Array.from(document.querySelectorAll('[data-en]'), node => ({
  node, zh: Array.from(node.childNodes), en: node.dataset.en
}));
const labels = Array.from(document.querySelectorAll('[data-label]'), node => ({
  node, zh: node.getAttribute('aria-label'), en: node.dataset.label
}));

function setLanguage(language) {
  const english = language === 'en';
  if (document.documentElement.lang === language) return;
  document.documentElement.lang = language;
  for (const { node, zh, en } of text) {
    if (english) node.textContent = en;
    else node.replaceChildren(...zh);
  }
  for (const { node, zh, en } of labels) {
    node.setAttribute('aria-label', english ? en : zh);
  }
  photo.alt = english ? photo.dataset.alt : chineseAlt;
  for (const button of languages.children) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
  feedback.textContent = '';
}

for (const button of languages.children) {
  button.addEventListener('click', () => setLanguage(button.dataset.language));
}
languages.hidden = false;

let dismiss;
copy.addEventListener('click', async () => {
  let copied = false;
  try {
    await navigator.clipboard.writeText(account.textContent);
    copied = true;
  } catch {
    // Some file viewers only allow copying an active text selection.
    const range = document.createRange();
    range.selectNodeContents(account);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    try { copied = document.execCommand('copy'); } catch { /* Leave the handle selected. */ }
    if (copied) selection.removeAllRanges();
  }
  const english = document.documentElement.lang === 'en';
  feedback.textContent = copied
    ? (english ? 'Handle copied' : '已复制 X 用户名')
    : (english ? 'Select the handle and copy it manually' : '请选中用户名手动复制');
  clearTimeout(dismiss);
  dismiss = setTimeout(() => { feedback.textContent = ''; }, copied ? 2500 : 6000);
});
copy.hidden = false;
