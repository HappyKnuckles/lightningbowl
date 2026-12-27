import { GitHubRelease } from '../../models/github-release.model';

/**
 * The published releases a user has not seen yet, newest first: every release after `lastSeenTag`,
 * or only the newest one when they have never seen one (or `lastSeenTag` is older than the list).
 */
export function releasesSince(releases: GitHubRelease[], lastSeenTag: string | null): GitHubRelease[] {
  const published = releases
    .filter((release) => !release.draft && !release.prerelease && release.published_at)
    .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''));
  if (!lastSeenTag) {
    return published.slice(0, 1);
  }
  const seen = published.findIndex((release) => release.tag_name === lastSeenTag);
  return seen === -1 ? published.slice(0, 1) : published.slice(0, seen);
}

/**
 * The notes of `releases` as one block of HTML for the update alert: GitHub's rendering, without the
 * "Full changelog" line and with links reduced to their text, since they would leave the app. More than
 * one release with notes gets a heading per version; empty when none has any.
 */
export function releaseNotesHtml(releases: GitHubRelease[]): string {
  const parser = new DOMParser();
  const notes = releases
    .map((release) => {
      const doc = parser.parseFromString(release.body_html ?? '', 'text/html');
      doc.querySelectorAll('p').forEach((p) => {
        if (/^full changelog/i.test(p.textContent?.trim() ?? '')) p.remove();
      });
      doc.querySelectorAll('a').forEach((a) => a.replaceWith(doc.createTextNode(a.textContent ?? '')));
      return { tag: release.tag_name, html: doc.body.innerHTML.trim() };
    })
    .filter((note) => note.html);
  if (!notes.length) {
    return '';
  }
  const heading = (tag: string) => (notes.length > 1 ? `<h4>${tag}</h4>` : '');
  return `<div class="release-notes">${notes.map((note) => heading(note.tag) + note.html).join('')}</div>`;
}
