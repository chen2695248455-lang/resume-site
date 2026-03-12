const { createRuntimeContext, handleRetrieve, setCorsHeaders, sendJson } = require("../server/runtime");

module.exports = async function handler(request, response) {
  if (request.method === "OPTIONS") {
    setCorsHeaders(response);
    response.statusCode = 204;
    response.end();
    return;
  }

  if (request.method !== "POST") {
    sendJson(response, 405, {
      ok: false,
      error: "Method not allowed.",
    });
    return;
  }

  await handleRetrieve(request, response, createRuntimeContext());
};
