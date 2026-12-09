/**
 * Copy text, also where the Clipboard API is missing: browsers only offer it on https and
 * localhost, and the hub is usually opened by its plain http LAN address (Firefox then has no
 * `navigator.clipboard` at all). The fallback copies from a hidden field, which they still allow.
 * Says whether it worked.
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Refused (permissions, focus): try the old way below.
    }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
}
