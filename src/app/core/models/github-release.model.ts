/** A release as the GitHub REST API lists it, requested with the notes rendered to HTML. */
export interface GitHubRelease {
  /** The notes rendered by GitHub; only present when asked for with the `html` media type. */
  body_html?: string;
  draft: boolean;
  html_url: string;
  id: number;
  name: string | null;
  prerelease: boolean;
  published_at: string | null;
  tag_name: string;
}
