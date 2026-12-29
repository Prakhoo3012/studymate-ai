export class ApiError extends Error {
  status;
  code;
  details;

  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.name = 'ApiError';
  }
}

/** Call the StudyMate API through the same-origin /api proxy. */
export async function api(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach StudyMate. Check your connection and try again.');
  }

  if (response.status === 204) return undefined;

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = data?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN_ERROR',
      error?.message ??
        (response.status >= 500
          ? 'The StudyMate server is unavailable right now. Please try again shortly.'
          : 'The request could not be completed.'),
      error?.details,
    );
  }

  return data;
}

/** Field → message map from an API validation error, for inline form errors. */
export function fieldErrorsFromApi(error) {
  if (!(error instanceof ApiError) || !error.details) return {};
  const result = {};
  for (const detail of error.details) {
    if (detail.path && !result[detail.path]) result[detail.path] = detail.message;
  }
  return result;
}

export function errorMessage(error) {
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}
