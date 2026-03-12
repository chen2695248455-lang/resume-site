const http = require("http");
const { createRuntimeContext, handleHealth, handleRetrieve, handleChat, serveStaticFile, setCorsHeaders, runtimeConfig } = require("./runtime");

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "OPTIONS") {
    setCorsHeaders(response);
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    await handleHealth(request, response, createRuntimeContext());
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/retrieve") {
    await handleRetrieve(request, response, createRuntimeContext());
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    await handleChat(request, response, createRuntimeContext());
    return;
  }

  serveStaticFile(request, response, url.pathname);
});

server.listen(runtimeConfig.port, runtimeConfig.host, () => {
  console.log(
    `resume-site local proxy running at http://${runtimeConfig.host}:${runtimeConfig.port}`
  );
});
