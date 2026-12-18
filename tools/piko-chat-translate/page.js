const languages = document.querySelector('.languages');
const text = Array.from(document.querySelectorAll('[data-en]'), node => ({
  node, zh: Array.from(node.childNodes), en: node.dataset.en
}));
const labels = Array.from(document.querySelectorAll('[data-label]'), node => ({
  node, zh: node.getAttribute('aria-label'), en: node.dataset.label
}));
const metas = Array.from(document.querySelectorAll('meta[data-en-content]'), node => ({
  node, zh: node.getAttribute('content'), en: node.dataset.enContent
}));
// The English title needs a real space between its two nowrap words (for copy/paste, screen readers and line wrapping); it is empty in Chinese.
const titleSpace = document.createTextNode('');
document.querySelector('.tool-name-accent').before(titleSpace);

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
  for (const { node, zh, en } of metas) {
    node.setAttribute('content', english ? en : zh);
  }
  titleSpace.data = english ? ' ' : '';
  for (const button of languages.children) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
}

for (const button of languages.children) {
  button.addEventListener('click', () => setLanguage(button.dataset.language));
}
languages.hidden = false;

const chat = document.querySelector('.chat');
const replay = document.querySelector('#replay');
const messages = Array.from(chat.querySelectorAll('[data-msg]'));
let timers = [];

function later(callback, delay) {
  timers.push(setTimeout(callback, delay));
}

replay.addEventListener('click', () => {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  for (const message of messages) message.classList.remove('is-shown');
  chat.classList.add('is-replaying');
  replay.disabled = true;
  void chat.offsetWidth;
  messages.forEach((message, index) => {
    later(() => message.classList.add('is-shown'), 450 + index * 950);
  });
  later(() => {
    chat.classList.remove('is-replaying');
    for (const message of messages) message.classList.remove('is-shown');
    replay.disabled = false;
  }, 450 + messages.length * 950);
});
replay.hidden = false;
