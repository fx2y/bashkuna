import { createSandboxdServer } from "./server.js";

const PORT = Number(process.env.PORT ?? 8787);
const server = createSandboxdServer();

server.listen(PORT, () => {
  console.log(`sandboxd listening on :${PORT}`);
});
