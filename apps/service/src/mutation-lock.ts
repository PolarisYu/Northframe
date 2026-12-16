/**
 * In-process serialisation for content mutations. Drafts, article edits,
 * promotions, unpublishing and removal all share these keys so a draft and an
 * article with the same public slug can never race each other.
 */
const queues = new Map<string, Promise<unknown>>()

export function contentMutationKey(root: string, slug: string) {
  return `${root}:${slug}`
}

export function serializedContentMutation<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve()
  const result = previous.catch(() => undefined).then(operation)
  const tracked = result.catch(() => undefined)
  queues.set(key, tracked)
  void tracked.finally(() => {
    if (queues.get(key) === tracked) queues.delete(key)
  })
  return result
}
