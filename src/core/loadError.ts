import { getLang, t } from './i18n';

/** Also works if the renderer, manifest or menu artwork did not load. */
export function showLoadError(): void {
  const host = document.getElementById('splash') ?? document.body.appendChild(document.createElement('div'));
  host.id = 'splash';
  host.className = 'load-error';
  host.setAttribute('role', 'alert');
  const retry = document.createElement('button');
  retry.textContent = getLang() === 'vi' ? 'Tải lại' : 'Reload';
  retry.onclick = () => location.reload();
  host.replaceChildren(t('boot.error'), retry);
  retry.focus();
}
