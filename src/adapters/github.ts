import { Invalid } from "../core/contract.js";
import { digest, getTicket, validKey, type Ticket } from "./tickets.js";

export function issueRef(input: string) {
  const m =
    /^(?:https:\/\/github\.com\/)?([a-z\d][a-z\d-]*)\/([a-z\d._-]+)(?:#|\/issues\/)([1-9]\d*)$/i.exec(
      input,
    );
  if (!m || [".", ".."].includes(m[2]) || !Number.isSafeInteger(Number(m[3])))
    throw new Invalid(
      "WIS009",
      "Expected owner/repository#number or a github.com issue URL",
    );
  const repo = (m[1] + "/" + m[2]).toLowerCase();
  return { repo, number: Number(m[3]), reference: repo + "#" + m[3] };
}
export async function github(input: string, alias?: string): Promise<Ticket> {
  const { repo, number, reference } = issueRef(input);
  const key = validKey(alias ?? "GH-" + number);
  const token = process.env.WIS_GITHUB_TOKEN;
  const url = new URL(
    "https://api.github.com/repos/" + repo + "/issues/" + number,
  );
  const issue = await getTicket(url, {
    Accept: "application/vnd.github+json",
    "User-Agent": "wis-cli",
    ...(token ? { Authorization: "Bearer " + token } : {}),
  });
  if ("pull_request" in issue)
    throw new Invalid("WIS009", "Pull requests are not supported as tickets");
  if (
    issue.number !== number ||
    typeof issue.title !== "string" ||
    !issue.title.trim() ||
    !(issue.body === null || typeof issue.body === "string") ||
    typeof issue.html_url !== "string" ||
    issue.html_url.toLowerCase() !==
      "https://github.com/" + repo + "/issues/" + number
  )
    throw new Error("Incomplete or mismatched GitHub issue");
  const snapshot = {
    githubIssue: reference,
    title: issue.title,
    body: issue.body,
  };
  return {
    key,
    title: issue.title,
    description: issue.body ?? "",
    metadata: { githubIssue: reference, githubDigest: digest(snapshot) },
    snapshot,
    questions: issue.body?.trim()
      ? []
      : ["Issue has no description. Confirm expected behaviour."],
  };
}
