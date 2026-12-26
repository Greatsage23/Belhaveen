export function origin(request: Request) {
  const expected = process.env.APP_ORIGIN;
  const source = request.headers.get('origin');
  if (expected) {
    const school = new URL(expected).origin;
    if (source === school) return;
    // The public site proxies /portal and /api to the assessment deployment.
    if (school === 'https://belhaveen.vercel.app' &&
        source === 'https://belhaveen-assessment.vercel.app' &&
        request.headers.get('host') === 'belhaveen-assessment.vercel.app') return;
  }
  throw new Error('Invalid request origin');
}
