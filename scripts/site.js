// Extensity website: the interactive popup demo, plus copy buttons on the
// support page. Plain JavaScript, no dependencies, nothing leaves the page.

const demo = document.getElementById('demo');
if (demo) initDemo(demo);
initCopyButtons();

function initDemo(root) {
  const popup = root.querySelector('.px');
  const opener = root.querySelector('.tb-extensity');
  const extRows = [...root.querySelectorAll('.px-ext')];
  const profileRows = [...root.querySelectorAll('.px-profile')];
  const toolbarIcons = new Map(
    [...root.querySelectorAll('.tb-icon')].map((el) => [el.dataset.ext, el]),
  );
  const masterSwitch = root.querySelector('.px-switch');
  const search = root.querySelector('#px-q');
  const profilesSection = root.querySelector('.px-profiles');
  const empty = root.querySelector('.px-empty');
  const toast = root.querySelector('.px-toast');
  const message = root.querySelector('#demo-msg');
  const darkButton = root.querySelector('#demo-dark');
  const resetButton = root.querySelector('#demo-reset');

  const names = Object.fromEntries(
    extRows.map((row) => [row.dataset.ext, row.querySelector('.name').textContent]),
  );
  const profiles = {
    movie: { name: 'Movie night', items: ['ad', 'video'] },
    webdev: { name: 'Web dev', items: ['color', 'json', 'local', 'shot'] },
    work: { name: 'Work', items: ['ad', 'grammar', 'translate', 'tabs'] },
  };
  const initiallyEnabled = extRows
    .filter((row) => row.getAttribute('aria-pressed') === 'true')
    .map((row) => row.dataset.ext);
  const hint = message.textContent;

  // Same model as the real popup (js/index.js on master).
  let enabled = new Set(initiallyEnabled);
  let toggled = []; // ids the master switch turned off, restored on the next flip
  let activeProfile = null;

  function render() {
    for (const row of extRows) {
      const on = enabled.has(row.dataset.ext);
      row.setAttribute('aria-pressed', String(on));
      toolbarIcons.get(row.dataset.ext)?.classList.toggle('off', !on);
    }
    for (const row of profileRows) {
      row.setAttribute('aria-pressed', String(row.dataset.profile === activeProfile));
    }
    const switchedOff = toggled.length > 0;
    masterSwitch.setAttribute('aria-pressed', String(switchedOff));
    masterSwitch.title = switchedOff
      ? 'Switch the extensions back on.'
      : 'Switch enabled extensions off. Click again to switch back on.';
  }

  function say(text) {
    const count = document.createElement('strong');
    count.textContent = enabled.size;
    message.replaceChildren(text ? `${text} · ` : '', count, ` of ${extRows.length} extensions on`);
  }

  let toastTimer;
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }

  // Extensions: click to toggle. Picking one by hand clears the active profile.
  for (const row of extRows) {
    row.addEventListener('click', (event) => {
      const id = row.dataset.ext;
      if (event.target.closest('.gear')) {
        showToast(`Opens the options page of ${names[id]}`);
        return;
      }
      if (enabled.has(id)) enabled.delete(id);
      else enabled.add(id);
      activeProfile = null;
      render();
      say(`${names[id]} ${enabled.has(id) ? 'on' : 'off'}`);
    });
  }

  // Profiles: enable exactly the profile's extensions, disable the rest.
  for (const row of profileRows) {
    row.addEventListener('click', () => {
      const profile = profiles[row.dataset.profile];
      activeProfile = row.dataset.profile;
      enabled = new Set(profile.items);
      render();
      say(`Profile “${profile.name}”`);
    });
  }

  // Master switch: everything off, then exactly those back on.
  masterSwitch.addEventListener('click', () => {
    if (toggled.length) {
      for (const id of toggled) enabled.add(id);
      toggled = [];
      render();
      say('Back on, just as before');
    } else {
      toggled = [...enabled];
      enabled.clear();
      render();
      say('All off. Flip the switch again to bring them back');
    }
  });

  // Search filters the list and hides the profiles while typing.
  search.addEventListener('input', () => {
    const q = search.value.trim().toUpperCase();
    let shown = 0;
    for (const row of extRows) {
      const match = !q || names[row.dataset.ext].toUpperCase().includes(q);
      row.parentElement.hidden = !match;
      if (match) shown++;
    }
    profilesSection.hidden = Boolean(q);
    empty.hidden = shown > 0;
  });

  // Header icons that would open other pages in the real extension.
  const headerHints = {
    'Extensity options': 'Opens the options page',
    Profiles: 'Opens the profiles page, where you create profiles',
    'Chrome Extensions': 'Opens Chrome’s extensions page',
  };
  for (const icon of popup.querySelectorAll('.px-header span.px-action')) {
    icon.addEventListener('click', () => showToast(headerHints[icon.title] ?? icon.title));
  }

  // The toolbar button opens and closes the popup.
  opener.addEventListener('click', () => {
    const open = popup.hidden;
    popup.hidden = !open;
    opener.setAttribute('aria-expanded', String(open));
    if (open) say('');
    else message.textContent = 'Popup closed. Click the Extensity icon in the toolbar to open it again.';
  });

  // Dark mode follows the system, like the extension, until you press the button.
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  let userTheme = null;
  function applyTheme() {
    const dark = userTheme ?? systemDark.matches;
    popup.classList.toggle('dark', dark);
    darkButton.setAttribute('aria-pressed', String(dark));
  }
  systemDark.addEventListener('change', applyTheme);
  darkButton.addEventListener('click', () => {
    userTheme = !popup.classList.contains('dark');
    applyTheme();
  });
  applyTheme();

  resetButton.addEventListener('click', () => {
    enabled = new Set(initiallyEnabled);
    toggled = [];
    activeProfile = null;
    search.value = '';
    search.dispatchEvent(new Event('input'));
    popup.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    userTheme = null;
    applyTheme();
    render();
    message.textContent = hint;
  });

  render();
}

function initCopyButtons() {
  for (const button of document.querySelectorAll('[data-copy]')) {
    const source = document.getElementById(button.dataset.copy);
    let timer;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(source.textContent.trim());
      } catch {
        // No clipboard access: select the text so it can be copied by hand.
        getSelection().selectAllChildren(source);
        return;
      }
      button.classList.add('copied');
      clearTimeout(timer);
      timer = setTimeout(() => button.classList.remove('copied'), 2000);
    });
  }
}
