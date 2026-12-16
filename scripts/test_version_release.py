"""Exercise the exact embedded tag publisher without network or credentials."""
import copy
import json
from pathlib import Path
import textwrap
import unittest
from urllib.error import HTTPError


WORKFLOW = Path(__file__).resolve().parents[1] / '.github/workflows/version-release.yml'
source = WORKFLOW.read_text(encoding='utf-8')
embedded = textwrap.dedent(source.split('        run: |\n', 1)[1])
publisher = {'__name__': 'version_release_test'}
exec(compile(embedded, str(WORKFLOW), 'exec'), publisher)
release = publisher['release']


class VersionReleaseTests(unittest.TestCase):
    def setUp(self):
        self.repo = 'macorisd/codex-switch'
        self.sha = 'a' * 40
        self.ref = None
        self.writes = []
        metadata = {'schema': 1, 'kind': 'patch', 'version': '0.6.2',
                    'baseVersion': '0.6.1', 'tagPrefix': 'v',
                    'mainBranch': 'main', 'branch': 'fix/example-release'}
        self.pr = {'number': 28, 'merged': True, 'merge_commit_sha': self.sha,
                   'head': {'ref': metadata['branch'], 'repo': {'full_name': self.repo}},
                   'base': {'ref': 'main', 'repo': {'full_name': self.repo}},
                   'body': '<!-- release-metadata ' + json.dumps(metadata) + ' -->'}
        self.actual = copy.deepcopy(self.pr)
        self.event = {'repository': {'full_name': self.repo}, 'pull_request': self.pr}

    def api(self, method, path, payload=None):
        prefix = f'/repos/{self.repo}'
        self.assertTrue(path.startswith(prefix))
        path = path[len(prefix):]
        if method == 'GET':
            if path == '/pulls/28':
                return copy.deepcopy(self.actual)
            if path == f'/compare/{self.sha}...main':
                return {'merge_base_commit': {'sha': self.sha}}
            if path == '/git/ref/tags/v0.6.2':
                if self.ref is None:
                    raise HTTPError(path, 404, 'Not found', {}, None)
                return {'object': {'type': 'tag', 'sha': 'c' * 40}}
            if path == '/git/tags/' + 'c' * 40:
                return {'object': {'type': 'commit', 'sha': self.ref}}
            if path == '/tags?per_page=100&page=1':
                return [{'name': 'v0.6.1'}]
        self.writes.append((method, path, payload))
        if method == 'POST' and path == '/git/tags':
            self.assertEqual(payload['object'], self.sha)
            self.assertEqual(payload['type'], 'commit')
            self.assertEqual(payload['tag'], 'v0.6.2')
            return {'sha': 'c' * 40}
        if method == 'POST' and path == '/git/refs':
            self.assertEqual(payload, {'ref': 'refs/tags/v0.6.2', 'sha': 'c' * 40})
            self.ref = self.sha
            return {}
        raise AssertionError((method, path, payload))

    def test_allowed_trigger_preserves_same_repository_guard_without_checkout(self):
        triggers = source.split('permissions:', 1)[0]
        self.assertRegex(triggers, r'(?m)^  pull_request:\s*\n    types: \[closed\]')
        self.assertNotRegex(triggers, r'(?m)^  pull_request_target:')
        self.assertIn('github.event.pull_request.merged == true', source)
        self.assertIn('github.event.pull_request.head.repo.full_name == github.repository', source)
        self.assertNotIn('actions/checkout', source)

    def test_publishes_annotated_tag_at_verified_merge_and_retries_idempotently(self):
        expected = {'status': 'published', 'tag': 'v0.6.2', 'commit': self.sha}
        self.assertEqual(release(self.event, self.api), expected)
        self.assertEqual(len(self.writes), 2)
        self.assertEqual(release(self.event, self.api), {**expected, 'status': 'existing'})
        self.assertEqual(len(self.writes), 2)

    def test_closed_unmerged_fork_or_unversioned_pr_never_creates_tag(self):
        for change in ('unmerged', 'fork', 'no-marker'):
            with self.subTest(change=change):
                event = copy.deepcopy(self.event)
                if change == 'unmerged':
                    event['pull_request']['merged'] = False
                elif change == 'fork':
                    event['pull_request']['head']['repo']['full_name'] = 'attacker/fork'
                else:
                    event['pull_request']['body'] = 'Maintenance without a product release.'
                self.assertEqual(release(event, self.api)['status'], 'skipped')
                self.assertEqual(self.writes, [])

    def test_metadata_branch_mismatch_and_unconfirmed_merge_cannot_publish(self):
        self.pr['head']['ref'] = 'fix/another-branch'
        with self.assertRaisesRegex(ValueError, 'branch metadata'):
            release(self.event, self.api)
        self.pr['head']['ref'] = 'fix/example-release'
        self.actual['merge_commit_sha'] = 'd' * 40
        with self.assertRaisesRegex(ValueError, 'not been confirmed'):
            release(self.event, self.api)
        self.assertEqual(self.writes, [])

    def test_unreachable_merge_and_stale_version_cannot_publish(self):
        def api(method, path, payload=None):
            if '/compare/' in path:
                return {'merge_base_commit': {'sha': 'd' * 40}}
            return self.api(method, path, payload)
        with self.assertRaisesRegex(ValueError, 'not reachable'):
            release(self.event, api)
        self.pr['body'] = self.pr['body'].replace('"0.6.2"', '"0.6.3"')
        def stale_api(method, path, payload=None):
            if path.endswith('/git/ref/tags/v0.6.3'):
                raise HTTPError(path, 404, 'Not found', {}, None)
            return self.api(method, path, payload)
        with self.assertRaisesRegex(ValueError, 'stale or out of order'):
            release(self.event, stale_api)
        self.assertEqual(self.writes, [])

    def test_existing_tag_on_another_commit_is_never_moved(self):
        self.ref = 'd' * 40
        with self.assertRaisesRegex(ValueError, 'never overwrite'):
            release(self.event, self.api)
        self.assertEqual(self.writes, [])


if __name__ == '__main__':
    unittest.main()
