// Short-lived duplicate suppression for the streaming and internal adapters.
// The public webhook also records event IDs in the shared Connect inbox.
export class RecentEvents {
  private readonly ids = new Set<string>();
  has(key: string) {
    return this.ids.has(key);
  }
  add(key: string) {
    if (this.ids.size >= 4096) this.ids.delete(this.ids.values().next().value!);
    this.ids.add(key);
  }
}
