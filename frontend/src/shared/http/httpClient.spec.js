import {
  authorizedFetch,
  authorizedUpload,
  setUnauthorizedHandler,
} from './httpClient';

// A stand-in XMLHttpRequest: each request answers what `answers` says next, reporting progress first.
let answers;
let sent;
class FakeXhr {
  upload = {};
  open(method, url) {
    this.request = { method, url, headers: {} };
  }
  setRequestHeader(name, value) {
    this.request.headers[name] = value;
  }
  send(body) {
    sent.push({ ...this.request, body });
    const answer = answers.shift();
    if (answer === 'unreachable') return this.onerror();
    this.upload.onprogress?.({
      lengthComputable: true,
      loaded: 50,
      total: 100,
    });
    this.upload.onprogress?.({
      lengthComputable: true,
      loaded: 100,
      total: 100,
    });
    this.status = answer.status;
    this.responseText = answer.text;
    this.onload();
  }
}

describe('authorizedUpload', () => {
  const realXhr = global.XMLHttpRequest;
  beforeEach(() => {
    global.XMLHttpRequest = FakeXhr;
    sent = [];
    setUnauthorizedHandler(async () => null);
  });
  afterAll(() => {
    global.XMLHttpRequest = realXhr;
  });

  it('posts with the token, reports progress, resolves the JSON', async () => {
    answers = [{ status: 201, text: '{"id":"att-1"}' }];
    const progress = [];
    const answer = await authorizedUpload('https://x/up', 'tok', 'BODY', (p) =>
      progress.push(p),
    );
    expect(answer).toEqual({ id: 'att-1' });
    expect(progress).toEqual([0.5, 1]);
    expect(sent).toEqual([
      {
        method: 'POST',
        url: 'https://x/up',
        headers: { Authorization: 'Bearer tok' },
        body: 'BODY',
      },
    ]);
  });

  it('an error status is an Error with it and the server’s message', async () => {
    answers = [{ status: 413, text: '{"message":"Too large"}' }];
    await expect(
      authorizedUpload('https://x/up', 'tok', 'B'),
    ).rejects.toMatchObject({
      message: 'Too large',
      status: 413,
    });
  });

  it('no answer at all is a TypeError (unreachable)', async () => {
    answers = ['unreachable'];
    await expect(
      authorizedUpload('https://x/up', 'tok', 'B'),
    ).rejects.toBeInstanceOf(TypeError);
  });

  it('a 401 is tried once more with the renewed token', async () => {
    // Its first call is the expiry check before sending (not renewed); its second, the 401's.
    setUnauthorizedHandler(
      jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('new'),
    );
    answers = [
      { status: 401, text: '' },
      { status: 201, text: '{"id":"att-2"}' },
    ];
    expect(await authorizedUpload('https://x/up', 'old', 'B')).toEqual({
      id: 'att-2',
    });
    expect(sent.map((r) => r.headers.Authorization)).toEqual([
      'Bearer old',
      'Bearer new',
    ]);
  });
});

describe('a service that’s down (Gateway’s 5xx with no body)', () => {
  const realFetch = global.fetch;
  const realXhr = global.XMLHttpRequest;
  afterEach(() => {
    global.fetch = realFetch;
    global.XMLHttpRequest = realXhr;
  });
  const fetched = (body) => {
    global.fetch = async () => new Response(body, { status: 500 });
    return authorizedFetch('https://x/', 'tok');
  };

  it('is a TypeError (unreachable)', async () => {
    await expect(fetched('')).rejects.toBeInstanceOf(TypeError);
    global.XMLHttpRequest = FakeXhr;
    answers = [{ status: 500, text: '' }];
    await expect(
      authorizedUpload('https://x/up', 'tok', 'B'),
    ).rejects.toBeInstanceOf(TypeError);
  });

  it('a service’s own 500 is an error with its message', async () => {
    await expect(
      fetched('{"statusCode":500,"message":"Internal server error"}'),
    ).rejects.toMatchObject({ status: 500, message: 'Internal server error' });
  });
});
