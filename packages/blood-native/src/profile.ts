export interface StepSample {
  step: number
  engineMs: number
  hostMs: number
  commits: number
  operations: number
  counts: Record<string, number>
}

export function checkedLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 0 || limit > 1024) throw new RangeError('Profile length must be an integer from 0 to 1024.')
  return limit
}

export class StepHistory {
  private samples: StepSample[] = []
  private next = 0

  constructor(private readonly limit: number) {}

  record(sample: StepSample): void {
    this.samples[this.next] = sample
    this.next = (this.next + 1) % this.limit
  }

  read(): StepSample[] {
    const steps = this.samples.slice(this.next).concat(this.samples.slice(0, this.next))
    return steps.map((sample) => ({ ...sample, counts: { ...sample.counts } }))
  }
}
