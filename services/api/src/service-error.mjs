export function serviceError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}
