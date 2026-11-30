// PM2 process file. One process per marketplace, named after SITE, listening only on 127.0.0.1:PORT (nginx in front).
// deploy.sh passes SITE and PORT; both are also recorded in the site's .env.
const site = process.env.SITE || "marketplace";
const port = process.env.PORT || 3100;
module.exports = {
  apps: [{
    name: site,
    cwd: __dirname + "/..",
    script: "node_modules/next/dist/bin/next",
    args: `start -p ${port} -H 127.0.0.1`,
    env: { NODE_ENV: "production", SITE: site, PORT: String(port) },
    max_memory_restart: "800M",
    autorestart: true,
  }],
};
