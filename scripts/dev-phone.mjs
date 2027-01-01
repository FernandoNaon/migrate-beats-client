// Runs the client so a phone on the same Wi-Fi can open it, camera included.
//
//   npm run dev:phone
//
// A phone's browser only gives a page the camera over https, so this serves https with a
// certificate made on the spot (kept in .cert/, which git ignores). The phone will warn
// that it does not know the certificate: that is expected, accept it once.
// The API stays where it is (http://127.0.0.1:5000); the phone reaches it through this
// server under /api, so nothing else has to be exposed or reconfigured.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { createServer } from "vite";

const API = process.env.PHONE_API_TARGET || "http://127.0.0.1:5000";
const PORT = Number(process.env.PHONE_PORT || 5174);

const address = Object.values(networkInterfaces())
  .flat()
  .find((a) => a && a.family === "IPv4" && !a.internal)?.address;
if (!address) {
  console.error("No network found. Connect this computer to the same Wi-Fi as the phone and try again.");
  process.exit(1);
}

// One certificate per address: when the Wi-Fi hands out a new one, a new one is made.
const key = `.cert/${address}.key`;
const cert = `.cert/${address}.crt`;
if (!existsSync(key) || !existsSync(cert)) {
  mkdirSync(".cert", { recursive: true });
  try {
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365",
      "-keyout", key, "-out", cert,
      "-subj", "/CN=Audiora local dev",
      "-addext", `subjectAltName=IP:${address},IP:127.0.0.1,DNS:localhost`,
    ], { stdio: "ignore" });
  } catch {
    console.error("Could not create a certificate. This needs `openssl` (it ships with macOS).");
    process.exit(1);
  }
}

// An environment value wins over the .env file: the client calls /api on this server.
process.env.VITE_API_URL = "/api";

const server = await createServer({
  server: {
    host: true,
    port: PORT,
    strictPort: true,
    https: { key: readFileSync(key), cert: readFileSync(cert) },
    proxy: {
      "/api": {
        target: API,
        rewrite: (path) => path.replace(/^\/api/, ""),
        // The API sees these as its own local calls, not as another website's.
        configure: (proxy) => proxy.on("proxyReq", (request) => request.removeHeader("origin")),
      },
    },
  },
});
await server.listen();

console.log(`
  Open this on the phone (same Wi-Fi as this computer):

      https://${address}:${PORT}/

  The phone will say the connection is not private. That is this computer's own
  certificate: choose "Show Details", then "visit this website".
  Sign in with Tidal once on the phone; it is a separate browser.

  Stop with Ctrl+C.
`);
