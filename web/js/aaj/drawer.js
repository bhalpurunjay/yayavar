// A panel on <dialog>: a bottom sheet on phones, a floating panel beside its button on wider screens.
import { h, swipeDown } from '../lok/dom.js';

export function createDrawer(className, reducedMotion) {
  const body = h('div', { class: 'aaj-drawer-body' });
  const handle = h('div', { class: 'aaj-drawer-handle', 'aria-hidden': 'true' });
  const panel = h('div', { class: 'aaj-drawer-panel' }, handle, body);
  const dialog = h('dialog', { class: `aaj-drawer ${className}` }, panel);
  let closing = 0;

  const finish = () => {
    clearTimeout(closing);
    closing = 0;
    dialog.classList.remove('is-closing');
    panel.style.transform = '';
    if (dialog.open) dialog.close();
  };
  function close(immediately) {
    if (!dialog.open) return;
    if (immediately || reducedMotion()) { finish(); return; }
    dialog.classList.add('is-closing');
    closing = setTimeout(finish, 240);
  }

  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  swipeDown(handle, panel, () => close());

  return {
    element: dialog,
    body,
    close,
    open() {
      finish();
      dialog.showModal();
    },
  };
}
