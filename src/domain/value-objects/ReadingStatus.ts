import { ValidationError } from "../errors/ValidationError";

export const readingStatuses = ["want_to_read", "reading", "finished", "abandoned"] as const;
export type ReadingStatusValue = (typeof readingStatuses)[number];

export class ReadingStatus {
  private constructor(readonly value: ReadingStatusValue) {
    Object.freeze(this);
  }

  static of(value: string): ReadingStatus {
    const status = readingStatuses.find((option) => option === value);
    if (status === undefined) throw new ValidationError("Choose a valid reading status.");
    return new ReadingStatus(status);
  }
}
