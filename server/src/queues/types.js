/** Errors that will not go away on retry (bad file, refusal, missing configuration). */
export class PermanentJobError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PermanentJobError';
  }
}
