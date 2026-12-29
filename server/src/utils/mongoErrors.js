/** True when a write failed because it violated a unique index. */
export function isDuplicateKeyError(error) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
