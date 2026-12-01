/** Client-side guard only; the server enforces the same 2 MB cap and the extension list. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export function isAcceptedImportFile(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".md") || lower.endsWith(".zip");
}
