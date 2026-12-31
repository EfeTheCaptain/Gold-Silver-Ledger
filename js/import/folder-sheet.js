export async function fetchFolderSheet(fetchImpl) {
  const f = fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') return null;
  try {
    const metaResponse = await f('/__sheet', { cache: 'no-store' });
    if (!metaResponse || !metaResponse.ok) return { error: 'endpoint' };
    const meta = await metaResponse.json();
    if (!meta || !meta.name) return null;
    const fileResponse = await f('/__sheet/file', { cache: 'no-store' });
    if (!fileResponse || !fileResponse.ok) return { error: 'endpoint' };
    const buf = await fileResponse.arrayBuffer();
    const name = meta.name;
    const file = typeof File === 'function'
      ? new File([buf], name)
      : { name, size: buf.byteLength, arrayBuffer: async () => buf };
    return { name, file };
  } catch {
    return null;
  }
}

export async function autoImportFolderSheet(opts) {
  const { log, app, fetchSheet, metal } = opts || {};
  const m = (metal != null && (metal === 'silver' || metal === 'gold')) ? metal : 'silver';
  if (m !== 'silver') return 'skipped';
  if (!log || !Array.isArray(log.records) || log.records.length > 0) return 'skipped';
  const found = await (fetchSheet || fetchFolderSheet)();
  if (!found || found.error) return 'none';
  if (!app || typeof app.autoImportIfEmpty !== 'function') return 'failed';
  try {
    const res = await app.autoImportIfEmpty(found.file, m);
    if (res === 'imported') return 'imported';
    if (res === 'skipped' || res === 'guarded') return 'skipped';
    if (res === 'none') return 'none';
    return 'failed';
  } catch {
    return 'failed';
  }
}
