// Empty starter pack: settings + admin user + core pages only. Use it for real launches.
import type { StarterPack } from "../types";

const pack: StarterPack = {
  name: "empty",
  description: "No demo data: admin account, core pages and shipping rates only. Set the brand in Admin → Settings.",
  settings: {},
  async run() {
    return "no demo data";
  },
};
export default pack;
