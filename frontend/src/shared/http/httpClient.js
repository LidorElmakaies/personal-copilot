import { isTokenExpired } from '../utils/jwt';
import { parseErrorMessage } from './apiError';

// Called with a token that's expired or was refused with a 401; resolves with a token to use
// instead, or null. Set by src/store/index.js so this module stays Redux-free.
let onUnauthorized = async () => null;
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

const unreachable = () => new TypeError('Network request failed');

// Gateway answers for a service that's down or too slow with a 5xx and no body; a service's own errors have one.
const isServiceDown = async (response) =>
  response.status >= 500 && (await response.clone().text()) === '';

// No Redux knowledge — callers (thunks) pass the token in explicitly. An already-expired token is
// renewed before sending; a 401 is retried once, with the renewed token.
export async function authorizedFetch(url, token, options = {}) {
  if (isTokenExpired(token)) token = (await onUnauthorized(token)) ?? token;
  let response = await send(url, token, options);
  if (response.status === 401) {
    const renewed = await onUnauthorized(token);
    if (renewed) response = await send(url, renewed, options);
  }
  if (!response.ok) {
    if (await isServiceDown(response)) throw unreachable();
    const error = new Error(await parseErrorMessage(response));
    error.status = response.status;
    throw error;
  }
  return response;
}

// A multipart upload (FormData) as authorizedFetch, but over XMLHttpRequest, which reports how much is
// sent: `onProgress(0..1)`. Resolves the answer's JSON; errors as authorizedFetch's (a TypeError when the
// server never answered).
export async function authorizedUpload(url, token, body, onProgress) {
  if (isTokenExpired(token)) token = (await onUnauthorized(token)) ?? token;
  let answer = await upload(url, token, body, onProgress);
  if (answer.status === 401) {
    const renewed = await onUnauthorized(token);
    if (renewed) answer = await upload(url, renewed, body, onProgress);
  }
  const response = new Response(answer.text, { status: answer.status });
  if (!response.ok) {
    if (await isServiceDown(response)) throw unreachable();
    const error = new Error(await parseErrorMessage(response));
    error.status = answer.status;
    throw error;
  }
  return answer.text ? JSON.parse(answer.text) : null;
}

function upload(url, token, body, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText });
    xhr.onerror = () => reject(unreachable());
    xhr.ontimeout = xhr.onerror;
    xhr.send(body);
  });
}

// A JSON string body says so; FormData sets its own multipart type.
function send(url, token, options) {
  return fetch(url, {
    ...options,
    headers: {
      ...(typeof options.body === 'string'
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...options.headers,
      Authorization: `Bearer ${token}`,
    },
  });
}
