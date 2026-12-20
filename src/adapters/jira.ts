import { digest, getTicket, record, validKey, type Ticket } from "./tickets.js";
import { Invalid } from "../core/contract.js";

function render(doc: unknown, questions: Set<string>): string {
  if (doc === null) return "";
  if (typeof doc === "string") return doc;
  const node = record(doc);
  if (node.type === "text" && typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  const children = Array.isArray(node.content) ? node.content : [];
  const parts = children.map((c) => render(c, questions));
  switch (node.type) {
    case "doc":
    case "listItem":
      return parts.join("\n");
    case "bulletList":
    case "orderedList":
      return parts
        .map(
          (s, i) =>
            (node.type === "bulletList" ? "- " : String(i + 1) + ". ") + s,
        )
        .join("\n");
    case "paragraph":
    case "heading":
      return parts.join("");
    default: {
      const label = "Unsupported Jira node: " + String(node.type);
      questions.add(label);
      return "[" + label + "]" + parts.join("");
    }
  }
}
export async function jira(key: string): Promise<Ticket> {
  validKey(key);
  const {
    WIS_JIRA_SITE: site,
    WIS_JIRA_EMAIL: email,
    WIS_JIRA_TOKEN: token,
    WIS_JIRA_CRITERIA_FIELD: field,
  } = process.env;
  if (
    !site ||
    !/^https:\/\/[a-z0-9-]+\.atlassian\.net\/?$/i.test(site) ||
    !email ||
    !token ||
    (field !== undefined && !/^customfield_[0-9]+$/.test(field))
  )
    throw new Invalid(
      "WIS009",
      "Check WIS_JIRA_SITE, WIS_JIRA_EMAIL, WIS_JIRA_TOKEN and optional WIS_JIRA_CRITERIA_FIELD",
    );
  const url = new URL("/rest/api/3/issue/" + key, site);
  url.searchParams.set(
    "fields",
    ["summary", "description", "parent", ...(field ? [field] : [])].join(","),
  );
  const issue = await getTicket(url, {
    Accept: "application/json",
    Authorization:
      "Basic " + Buffer.from(email + ":" + token).toString("base64"),
  });
  const f = record(issue.fields);
  if (
    issue.key !== key ||
    typeof f.summary !== "string" ||
    !f.summary.trim() ||
    !Object.hasOwn(f, "description") ||
    (field && !Object.hasOwn(f, field))
  )
    throw new Error("Incomplete or mismatched Jira response");
  const parent = f.parent == null ? null : record(f.parent).key;
  if (parent !== null && typeof parent !== "string")
    throw new Error("Missing Jira parent key");
  const snapshot = {
    key,
    summary: f.summary,
    description: f.description,
    parent,
    ...(field ? { [field]: f[field] } : {}),
  };
  const questions = new Set<string>();
  const description = render(f.description, questions);
  const criteria = field ? render(f[field], questions) : "";
  return {
    key,
    title: f.summary,
    description,
    metadata: {
      jiraDigest: digest(snapshot),
      ...(parent ? { parent: validKey(parent) } : {}),
    },
    snapshot: { ...snapshot, rendered: { description, criteria } },
    questions: [...questions],
  };
}
