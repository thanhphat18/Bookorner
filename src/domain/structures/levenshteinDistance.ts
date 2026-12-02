// O(mn) time and O(min(m, n)) space for the rolling rows, plus O(m + n) for the code points.
export function levenshteinDistance(left: string, right: string): number {
  const first = [...left];
  const second = [...right];
  const [shorter, longer] = first.length <= second.length ? [first, second] : [second, first];
  let previous = Array.from({ length: shorter.length + 1 }, (_, index) => index);
  let current = new Array<number>(shorter.length + 1);

  for (let row = 1; row <= longer.length; row++) {
    current[0] = row;
    for (let column = 1; column <= shorter.length; column++) {
      const substitution = longer[row - 1] === shorter[column - 1] ? 0 : 1;
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + substitution,
      );
    }
    [previous, current] = [current, previous];
  }
  return previous[shorter.length];
}
