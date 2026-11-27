/**
 * Google Sheets ID from a link or a bare ID. Kept free of server imports so the
 * settings form can validate the field in the browser.
 */
export function extractSpreadsheetIdLoose(input: string | null | undefined): string | null {
  const value = input?.trim();
  if (!value) return null;
  const fromUrl = value.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (fromUrl) return fromUrl[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(value) ? value : null;
}
