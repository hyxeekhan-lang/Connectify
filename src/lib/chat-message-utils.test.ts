import { describe, expect, it } from "vitest";
import { mergeMessagesById } from "./chat-message-utils";

describe("mergeMessagesById", () => {
  it("keeps live messages received during a history request and orders them", () => {
    const history = [{ id: "older", createdAt: "2025-01-01T10:00:00.000Z" }];
    const live = [{ id: "newer", createdAt: "2025-01-01T10:01:00.000Z" }];

    expect(mergeMessagesById(history, live)).toEqual([...history, ...live]);
  });

  it("deduplicates message IDs and preserves the preferred version", () => {
    const current = [{ id: "same", createdAt: "2025-01-01T10:00:00.000Z", body: "live" }];
    const response = [{ id: "same", createdAt: "2025-01-01T10:00:00.000Z", body: "history" }];

    expect(mergeMessagesById(current, response)).toEqual(current);
  });
});
