export function json(data, init = {}) {
  return new Response(JSON.stringify(data), {
    status: init.status || 200,
    headers: { "Content-Type": "application/json", ...(init.headers || {}) },
  });
}

export function errorResponse(message, status = 400, extra = {}) {
  return json({ error: message, ...extra }, { status });
}
