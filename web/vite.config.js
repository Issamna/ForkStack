import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// The deployed site is on CloudFront at '/', built with `npm run build:cloudfront`,
// which passes --base=/ . The '/ForkStack/' base here is only what a plain
// `npm run build` produces. Local dev serves at root.
export default defineConfig(({ mode }) => ({
    base: mode === "production" ? "/ForkStack/" : "/",
    plugins: [react()],
    server: { port: 5173 },
}));
