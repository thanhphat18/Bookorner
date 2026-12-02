export function bookAuthorField(authorNames: readonly string[] = []) {
  const multiline = authorNames.some((name) => name.includes(","));
  return {
    multiline,
    value: authorNames.join(multiline ? "\n" : ", "),
  };
}

export function readBookAuthorField(value: string, multiline: boolean): string[] {
  return value.split(multiline ? /\r?\n/ : ",").map((name) => name.trim()).filter(Boolean);
}
