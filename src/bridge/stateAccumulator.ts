export class StateAccumulator {
  private readonly state: Record<string, unknown> = {};

  apply(delta: Record<string, unknown>): { changed: Record<string, unknown>; state: Record<string, unknown> } {
    const changed: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(delta)) {
      if (value === null || value === undefined || value === "") continue;
      if (this.state[key] === value) continue;

      this.state[key] = value;
      changed[key] = value;
    }

    return {
      changed,
      state: this.snapshot()
    };
  }

  snapshot(): Record<string, unknown> {
    return { ...this.state };
  }
}
