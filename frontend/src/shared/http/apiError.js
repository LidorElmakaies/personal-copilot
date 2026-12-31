// The server never answered (React Native's fetch rejects with a TypeError), as opposed to an error
// status, which authorizedFetch throws as an Error with `status`.
export const isUnreachable = (error) => error instanceof TypeError;

// The backend's error body: { message }, a string or a list of problems (docs/plans/go-backend/contract.md);
// { error: { message } } is read too.
export async function parseErrorMessage(response) {
  try {
    const body = await response.json();
    if (body?.error?.message) return body.error.message;
    if (Array.isArray(body?.message)) return body.message.join(' ');
    if (typeof body?.message === 'string') return body.message;
  } catch {
    // response wasn't JSON — fall through to the generic message below
  }
  return `HTTP ${response.status}`;
}
