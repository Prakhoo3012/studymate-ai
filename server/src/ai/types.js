/** One piece of a message: text, an image, or a PDF (for vision / scanned pages). */

/** Identifies the kind of request. Used for logging and by the test provider. */

/** Provider-independent interface the rest of the app uses. */

export class AINotConfiguredError extends Error {
  constructor(what = 'AI features') {
    super(`${what} are not configured on this server.`);
    this.name = 'AINotConfiguredError';
  }
}

/** The model declined to answer (safety classifier). */
export class AIRefusalError extends Error {
  constructor(message = 'The AI declined to answer this request.') {
    super(message);
    this.name = 'AIRefusalError';
  }
}

/** The provider's usage limit was reached (for example Gemini's free-tier quota). */
export class AIRateLimitError extends Error {
  constructor(message = 'The AI usage limit has been reached for now. Please try again later.') {
    super(message);
    this.name = 'AIRateLimitError';
  }
}

/** The model's output was unusable (wrong shape, cut off). */
export class AIOutputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AIOutputError';
  }
}
