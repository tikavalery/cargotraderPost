/** Display name for the auto-generated "{owner}'s Business" label. Custom names are left as entered. */
export function displayBusinessName(name, t) {
  const raw = String(name || '').trim();
  const match = raw.match(/^(.*)'s Business$/);
  if (!match) return raw;
  const owner = match[1].trim();
  if (!owner) return t('Business');
  return t("{name}'s Business", { name: owner });
}
