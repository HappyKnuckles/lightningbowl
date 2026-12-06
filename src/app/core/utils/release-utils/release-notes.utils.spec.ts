import { GitHubRelease } from '../../models/github-release.model';
import { releaseNotesHtml, releasesSince } from './release-notes.utils';

function release(tag: string, publishedAt: string | null, overrides: Partial<GitHubRelease> = {}): GitHubRelease {
  return {
    id: 1,
    tag_name: tag,
    name: tag,
    body_html: `<p>${tag} notes</p>`,
    draft: false,
    prerelease: false,
    published_at: publishedAt,
    html_url: '',
    ...overrides,
  };
}

const tags = (releases: GitHubRelease[]) => releases.map((r) => r.tag_name);

describe('releasesSince', () => {
  const list = [release('v1.1.0', '2026-12-01T00:00:00Z'), release('v1.3.0', '2026-12-20T00:00:00Z'), release('v1.2.0', '2026-12-10T00:00:00Z')];

  it('lists every release after the one last seen, newest first', () => {
    expect(tags(releasesSince(list, 'v1.1.0'))).toEqual(['v1.3.0', 'v1.2.0']);
  });

  it('shows only the newest one to someone who never saw a release', () => {
    expect(tags(releasesSince(list, null))).toEqual(['v1.3.0']);
  });

  it('shows only the newest one when the last seen release is no longer listed', () => {
    expect(tags(releasesSince(list, 'v0.9.0'))).toEqual(['v1.3.0']);
  });

  it('is empty when nothing came after the one last seen', () => {
    expect(releasesSince(list, 'v1.3.0')).toEqual([]);
  });

  it('skips drafts and prereleases', () => {
    const withUnpublished = [...list, release('v1.4.0', null, { draft: true }), release('v1.4.0-rc.1', '2026-12-21T00:00:00Z', { prerelease: true })];

    expect(tags(releasesSince(withUnpublished, 'v1.2.0'))).toEqual(['v1.3.0']);
  });
});

describe('releaseNotesHtml', () => {
  const rendered = [
    '<h3 dir="auto">Features</h3>',
    '<ul dir="auto"><li><strong>pin-input</strong>: draw the pin deck as pin silhouettes <a class="issue-link" href="https://github.com/x/y/issues/649">#649</a></li></ul>',
    '<p dir="auto"><strong>Full changelog</strong>: <a href="https://github.com/x/y/compare/v1.0.0...v1.1.0">v1.0.0...v1.1.0</a> (18 commits)</p>',
  ].join('\n');

  it('keeps the sections and their items', () => {
    const html = releaseNotesHtml([release('v1.1.0', '2026-12-01T00:00:00Z', { body_html: rendered })]);

    expect(html).toContain('<h3 dir="auto">Features</h3>');
    expect(html).toContain('<strong>pin-input</strong>: draw the pin deck as pin silhouettes #649');
    expect(html.startsWith('<div class="release-notes">')).toBe(true);
  });

  it('drops the full changelog line and the links, which would leave the app', () => {
    const html = releaseNotesHtml([release('v1.1.0', '2026-12-01T00:00:00Z', { body_html: rendered })]);

    expect(html).not.toContain('Full changelog');
    expect(html).not.toContain('<a');
  });

  it('heads each version when there is more than one', () => {
    const html = releaseNotesHtml([release('v1.2.0', '2026-12-10T00:00:00Z'), release('v1.1.0', '2026-12-01T00:00:00Z')]);

    expect(html).toBe('<div class="release-notes"><h4>v1.2.0</h4><p>v1.2.0 notes</p><h4>v1.1.0</h4><p>v1.1.0 notes</p></div>');
  });

  it('adds no heading to a single release', () => {
    expect(releaseNotesHtml([release('v1.1.0', '2026-12-01T00:00:00Z')])).toBe('<div class="release-notes"><p>v1.1.0 notes</p></div>');
  });

  it('is empty when no release has notes beyond the changelog line', () => {
    const changelogOnly = '<p><strong>Full Changelog</strong>: <a href="https://github.com/x/y/commits/v1.0.0">v1.0.0</a></p>';

    expect(
      releaseNotesHtml([
        release('v1.1.0', '2026-12-01T00:00:00Z', { body_html: changelogOnly }),
        release('v1.0.0', '2026-11-01T00:00:00Z', { body_html: '' }),
      ]),
    ).toBe('');
  });
});
