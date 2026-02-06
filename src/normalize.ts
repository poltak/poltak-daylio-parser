export function defaultNormalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function defaultCleanValue(value: string, trimExtraWhitespace: boolean): string {
  const trimmed = value.trim();
  if (!trimExtraWhitespace) {
    return trimmed;
  }

  return trimmed.replace(/\s+/g, " ");
}
