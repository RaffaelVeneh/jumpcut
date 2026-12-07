type ToastKind = 'info' | 'error' | 'success';

const roots = new Map<HTMLElement, HTMLElement[]>();

export function toast(message: string, kind: ToastKind = 'info', timeout = 3200): void {
  let root = document.getElementById('toasts');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toasts';
    root.className = 'toasts';
    document.body.append(root);
  }

  const stack = roots.get(root) ?? [];
  roots.set(root, stack);

  for (const existing of [...stack]) {
    if (existing.dataset.text === message) {
      existing.remove();
      stack.splice(stack.indexOf(existing), 1);
    }
  }

  while (stack.length >= 3) {
    stack.shift()?.remove();
  }

  const el = document.createElement('div');
  el.dataset.text = message;
  el.className = `toast${kind === 'error' ? ' is-error' : kind === 'success' ? ' is-success' : ''}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');

  const dot = document.createElement('span');
  dot.className = 'toast-dot';
  const text = document.createElement('span');
  text.textContent = message;

  el.append(dot, text);
  root.append(el);
  stack.push(el);

  const remove = (): void => {
    el.classList.add('is-leaving');
    window.setTimeout(() => {
      el.remove();
      const index = stack.indexOf(el);
      if (index >= 0) stack.splice(index, 1);
    }, 220);
  };

  const timer = window.setTimeout(remove, timeout);
  el.addEventListener('click', () => {
    window.clearTimeout(timer);
    remove();
  });
}
