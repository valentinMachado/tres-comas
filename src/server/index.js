import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const publicDir = fileURLToPath(new URL("../../public/", import.meta.url));

createServer(createApp({ publicDir })).listen(port, () => {
  console.log(`http://localhost:${port}/`);
});
