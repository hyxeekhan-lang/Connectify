export type OrderedMessage = {
  id: string;
  createdAt: string;
};

export function mergeMessagesById<T extends OrderedMessage>(
  preferred: readonly T[],
  additional: readonly T[],
): T[] {
  const messages = new Map(preferred.map((message) => [message.id, message]));
  for (const message of additional) {
    if (!messages.has(message.id)) messages.set(message.id, message);
  }
  return [...messages.values()].sort(
    (left, right) =>
      Date.parse(left.createdAt) - Date.parse(right.createdAt),
  );
}
