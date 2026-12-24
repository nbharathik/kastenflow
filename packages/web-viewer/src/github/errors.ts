// What can go wrong between the page and GitHub, and how it is said. The
// words never hold the token, an address with one, or a note's text.

export type Trouble =
  /** No connection, or GitHub could not be reached. */
  | "offline"
  /** The token is wrong, has run out or was taken back. */
  | "token"
  /** The token may not do this. */
  | "forbidden"
  | "missing"
  /** GitHub's hourly limit is used up, or it asked to slow down. */
  | "wait"
  /** The branch moved while a file was being saved. */
  | "conflict"
  /** A file of that name is already there. */
  | "exists"
  /** The repository's own rules do not let this file in. */
  | "refused"
  /** GitHub itself had a fault. */
  | "server"
  | "odd";

export class GitHubError extends Error {
  constructor(
    readonly trouble: Trouble,
    /** For "wait": the moment to try again, in milliseconds. */
    readonly until = 0,
  ) {
    super(`GitHub: ${trouble}`);
    this.name = "GitHubError";
  }
}

export const troubleOf = (error: unknown): Trouble => (error instanceof GitHubError ? error.trouble : "odd");

const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** What to tell the person, in a sentence or two. */
export function sayTrouble(error: unknown): string {
  switch (troubleOf(error)) {
    case "offline":
      return "No connection to GitHub right now.";
    case "token":
      return "GitHub no longer accepts your token. It may have run out. Make a new one and paste it here.";
    case "forbidden":
      return "Your token may not do this. Give it Contents: Read and write for this repository on GitHub, or make a new one.";
    case "missing":
      return "GitHub does not find this, or your token may not see it.";
    case "wait": {
      const until = error instanceof GitHubError ? error.until : 0;
      return `GitHub asks to wait a while. Try again${until > 0 ? ` at ${clock(until)}` : " later"}.`;
    }
    case "conflict":
      return "The notes changed on GitHub at the same moment. Trying again.";
    case "exists":
      return "This is already on GitHub.";
    case "refused":
      return "The rules of your repository on GitHub do not let this in.";
    case "server":
      return "GitHub has a fault right now. Try again in a while.";
    default:
      return "Something went wrong. Try again.";
  }
}
