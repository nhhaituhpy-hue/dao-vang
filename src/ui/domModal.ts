export interface TextModalOptions {
  title: string;
  subtitle?: string;
  placeholder?: string;
  initialValue?: string;
  maxLength?: number;
  uppercase?: boolean;
  confirmLabel: string;
  cancelLabel: string;
  validate?: (value: string) => string | null;
  onConfirm: (value: string) => void | Promise<string | null | void>;
  onClose?: () => void;
}

/**
 * Accessible DOM text-input modal rendered above the PixiJS canvas so native virtual
 * keyboards, paste, IME Vietnamese input and autofill work seamlessly on iPad/mobile.
 */
export function openTextModal(options: TextModalOptions): () => void {
  const backdrop = document.createElement('div');
  backdrop.className = 'dao-modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const panel = document.createElement('form');
  panel.className = 'dao-modal';
  panel.noValidate = true;

  const heading = document.createElement('h2');
  heading.className = 'dao-modal-title';
  heading.textContent = options.title;
  panel.appendChild(heading);

  if (options.subtitle) {
    const sub = document.createElement('p');
    sub.className = 'dao-modal-subtitle';
    sub.textContent = options.subtitle;
    panel.appendChild(sub);
  }

  const input = document.createElement('input');
  input.className = 'dao-modal-input';
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = options.initialValue ?? '';
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.maxLength) input.maxLength = options.maxLength;
  if (options.uppercase) input.style.textTransform = 'uppercase';
  panel.appendChild(input);

  const errorEl = document.createElement('p');
  errorEl.className = 'dao-modal-error';
  errorEl.setAttribute('role', 'alert');
  panel.appendChild(errorEl);

  const actions = document.createElement('div');
  actions.className = 'dao-modal-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'dao-modal-btn dao-modal-btn--secondary';
  cancelBtn.textContent = options.cancelLabel;

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'submit';
  confirmBtn.className = 'dao-modal-btn dao-modal-btn--primary';
  confirmBtn.textContent = options.confirmLabel;

  actions.append(cancelBtn, confirmBtn);
  panel.appendChild(actions);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  let closed = false;
  let busy = false;
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    backdrop.remove();
    options.onClose?.();
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
    }
  };
  window.addEventListener('keydown', onKey, true);

  backdrop.addEventListener('pointerdown', (ev) => {
    if (ev.target === backdrop && !busy) close();
  });
  cancelBtn.addEventListener('click', () => {
    if (!busy) close();
  });

  panel.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const raw = options.uppercase ? input.value.toUpperCase() : input.value;
    const msg = options.validate?.(raw) ?? null;
    if (msg) {
      errorEl.textContent = msg;
      input.focus();
      return;
    }
    busy = true;
    confirmBtn.disabled = true;
    cancelBtn.disabled = true;
    errorEl.textContent = '';
    try {
      const result = await options.onConfirm(raw);
      if (typeof result === 'string' && result.length > 0) {
        errorEl.textContent = result;
        busy = false;
        confirmBtn.disabled = false;
        cancelBtn.disabled = false;
        input.focus();
        return;
      }
      close();
    } catch {
      errorEl.textContent = 'Có lỗi xảy ra, vui lòng thử lại.';
      busy = false;
      confirmBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });

  window.setTimeout(() => {
    if (!closed) {
      input.focus();
      input.select();
    }
  }, 40);

  return close;
}
