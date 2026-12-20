import fs from "node:fs";
import path from "node:path";
import { safe } from "../core/contract.js";

// Only install the two shared profiles and command templates. No example ticket or code.
export function init(root: string) {
  const sources = new Map<string, URL>();
  for (const name of ["repository.yaml", "team.yaml"]) {
    sources.set(
      ".engineering/" + name,
      new URL(
        "../../examples/order-service/.engineering/" + name,
        import.meta.url,
      ),
    );
  }
  for (const name of ["refine", "spec", "challenge", "implement", "verify"]) {
    sources.set(
      ".opencode/commands/" + name + ".md",
      new URL("../../templates/opencode/" + name + ".md", import.meta.url),
    );
  }
  const created: string[] = [],
    preserved: string[] = [],
    conflicts: string[] = [];
  for (const [name, src] of sources) {
    const dest = safe(root, name);
    const data = fs.readFileSync(src);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    try {
      fs.writeFileSync(dest, data, { flag: "wx" });
      created.push(name);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      if (fs.statSync(dest).isFile() && fs.readFileSync(dest).equals(data))
        preserved.push(name);
      else conflicts.push(name);
    }
  }
  return { ok: !conflicts.length, created, preserved, conflicts };
}
