export const TEXT_SIZES = ['small', 'medium', 'large', 'xl'];
export const TEXT_SIZE_KEY = 'silver:textSize';

export function readTextSize(storage) {
  if (!storage || typeof storage.getItem !== 'function') return 'medium';
  let value;
  try {
    value = storage.getItem(TEXT_SIZE_KEY);
  } catch (err) {
    return 'medium';
  }
  if (typeof value !== 'string' || TEXT_SIZES.indexOf(value) === -1) return 'medium';
  return value;
}

export function writeTextSize(storage, value) {
  if (typeof value !== 'string' || TEXT_SIZES.indexOf(value) === -1) return false;
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(TEXT_SIZE_KEY, value);
  } catch (err) {
    return false;
  }
  return true;
}

export function applyTextSize(doc, value) {
  const v = typeof value === 'string' && TEXT_SIZES.indexOf(value) !== -1 ? value : 'medium';
  if (doc && doc.documentElement) {
    doc.documentElement.dataset.textSize = v;
  }
  return v;
}
