'use strict';

// The reference matches two messages. The admin must still check that
// the requests came directly from two different Telegram accounts.
const byId = id => document.getElementById(id);
const form = byId('join');
const modes = form.elements.mode;
const fragment = /^#(couple|request)=([A-F0-9]{12})$/.exec(location.hash);
const partner = fragment?.[1] === 'couple';
let reference = fragment?.[2];

function showChoice() {
  const couple = modes.value === 'couple';
  byId('individual').hidden = couple;
  byId('couple').hidden = !couple;
  byId('partnerNote').textContent = partner
    ? 'Your partner shared this link. If you choose to join, your requests will have the same reference.'
    : 'Share the link we give you with your partner. An admin will check both requests before inviting you.';
  byId('agree').checked = false;
}

function start() {
  if (location.hash && !reference) {
    form.hidden = true;
    byId('invalid').hidden = false;
    return;
  }
  form.reset();
  if (reference) modes.value = 'couple';
  showChoice();
  byId('review').hidden = false;
  form.hidden = false;
  byId('ready').hidden = true;
  byId('message').value = byId('link').value = '';
  byId('messageStatus').textContent = byId('linkStatus').textContent = '';
}

for (const radio of modes) radio.addEventListener('change', showChoice);

function coupleCode() {
  if (!reference) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    reference = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    // Keep the same pair if Telegram returns to a reloaded browser tab.
    history.replaceState(null, '', '#request=' + reference);
  }
  return reference.slice(0, 6) + '-' + reference.slice(6);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!byId('agree').checked) return;
  const couple = modes.value === 'couple';
  const sharing = couple && !partner;
  const mode = couple
    ? 'as part of a couple. Our reference is ' + coupleCode() + '. I’m confirming for myself from my own Telegram account.'
    : 'as an individual.';
  byId('message').value = 'Hi! I’d like to join The Pineapple Lounge ' + mode + ' I’ve read and agree to the group rules.';
  byId('message').rows = couple ? 6 : 4;
  byId('share').hidden = !sharing;
  if (sharing) {
    const url = new URL('join.html', location.href);
    url.hash = 'couple=' + reference;
    byId('link').value = url.href;
  }
  byId('messageTitle').textContent = (sharing ? '2. ' : '') + 'Send your request to an admin';
  byId('next').textContent = couple
    ? 'Each of you must message the same Pineapple admin from a separate Telegram account. The admin will check both senders.'
    : 'Send this from your own Telegram account. If you don’t know an admin, ask the person who invited you for an introduction.';
  form.hidden = true;
  byId('ready').hidden = false;
  byId('readyTitle').focus();
  byId('readyTitle').scrollIntoView({block: 'start'});
});

for (const button of document.querySelectorAll('[data-copy], [data-share]')) {
  const {copy, share} = button.dataset;
  const field = byId(copy || share);
  const status = byId(field.id + 'Status');
  if (share && !navigator.share) continue;
  const label = button.textContent;
  let reset;
  button.hidden = false;
  button.addEventListener('click', async () => {
    status.textContent = '';
    try {
      if (share) {
        await navigator.share(share === 'link' ? {url: field.value} : {text: field.value});
      } else {
        await navigator.clipboard.writeText(field.value);
        button.textContent = 'Copied ✓';
        clearTimeout(reset);
        reset = setTimeout(() => { button.textContent = label; }, 1800);
        status.textContent = copy === 'link'
          ? 'Link copied. Send it privately to your partner.'
          : 'Request copied. Paste it into your chat with the admin.';
      }
    } catch (error) {
      if (share && error.name === 'AbortError') return;
      field.focus();
      field.select();
      status.textContent = 'Use your device’s Copy option on the selected text.';
    }
  });
}

byId('back').addEventListener('click', () => {
  const choice = modes.value;
  start();
  modes.value = choice;
  showChoice();
  form.querySelector(':checked').focus();
});

// A second link can be opened in the same tab with only the fragment changed.
window.addEventListener('hashchange', () => location.reload());
window.addEventListener('pageshow', event => { if (event.persisted) start(); });
start();
