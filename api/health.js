const { createRuntimeContext, handleHealth, setCorsHeaders } = require("../server/runtime");

module.exports = async function handler(request, response) {
  if (request.method === "OPTIONS") {
    setCorsHeaders(response);
    response.statusCode = 204;
    response.end();
    return;
  }

  if (request.method !== "GET") {
    response.statusCode = 405;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ ok: false, error: "Method not allowed." }));
    return;
  }

  await handleHealth(request, response, createRuntimeContext());
};
