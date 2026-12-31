import { TEXT_SIZES, TEXT_SIZE_KEY, readTextSize, writeTextSize, applyTextSize } from '../js/ui/settings.js';

const results = [];
const failures = [];

function group(name, fn) {
  try {
    fn();
    results.push({ group: name, passed: 1, failed: 0 });
  } catch (err) {
    failures.push({ group: name, message: err && err.message ? err.message : String(err) });
    results.push({ group: name, passed: 0, failed: 1 });
  }
}

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

function makeStorage(initial) {
  const data = initial || {};
  return {
    data,
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { data[k] = v; }
  };
}

group('settings readTextSize invalid and default', () => {
  check(readTextSize(null) === 'medium', 'null storage');
  check(readTextSize({}) === 'medium', 'storage without getItem');
  check(readTextSize({ getItem() { return null; } }) === 'medium', 'null value');
  check(readTextSize({ getItem() { return 'huge'; } }) === 'medium', 'huge value');
  check(readTextSize({ getItem() { throw new Error('boom'); } }) === 'medium', 'getItem throws');
  check(readTextSize(makeStorage()) === 'medium', 'empty storage -> medium');
  check(readTextSize(makeStorage({ [TEXT_SIZE_KEY]: 'xl' })) === 'xl', 'stored xl read back');
});

group('settings writeTextSize round-trip', () => {
  check(TEXT_SIZES.join(',') === 'small,medium,large,xl', 'TEXT_SIZES');
  check(TEXT_SIZE_KEY === 'silver:textSize', 'TEXT_SIZE_KEY');
  for (const v of TEXT_SIZES) {
    const storage = makeStorage();
    check(writeTextSize(storage, v) === true, 'write ' + v);
    check(readTextSize(storage) === v, 'read back ' + v);
    check(storage.data[TEXT_SIZE_KEY] === v, 'stored ' + v);
  }
  const storage = makeStorage();
  check(writeTextSize(storage, 'bogus') === false, 'bogus ignored (false)');
  check(!Object.prototype.hasOwnProperty.call(storage.data, TEXT_SIZE_KEY), 'bogus not written');
  check(readTextSize(storage) === 'medium', 'bogus not stored');
});

group('settings applyTextSize', () => {
  const doc = { documentElement: { dataset: {} } };
  for (const v of TEXT_SIZES) {
    check(applyTextSize(doc, v) === v, 'returns ' + v);
    check(doc.documentElement.dataset.textSize === v, 'dataset ' + v);
  }
  check(applyTextSize(doc, 'bogus') === 'medium', 'bogus -> medium');
  check(doc.documentElement.dataset.textSize === 'medium', 'dataset medium after bogus');
});

export { results, failures };
