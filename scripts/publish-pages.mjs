// Explicit, manual deployment. Keep the Pages branch fast-forward only.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import './verify-pages.mjs'

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }).trim()
assert.equal(git('branch', '--show-current'), 'main', 'Switch to main before publishing.')
assert.equal(git('status', '--porcelain'), '', 'Commit the source and rebuilt docs/ before publishing.')
git(
  'fetch',
  '--quiet',
  'origin',
  'refs/heads/main:refs/remotes/origin/main',
  'refs/heads/gh-pages:refs/remotes/origin/gh-pages'
)
const source = git('rev-parse', 'HEAD')
assert.equal(source, git('rev-parse', 'origin/main'), 'Push main before publishing.')
const parent = git('rev-parse', 'origin/gh-pages')
const tree = git('rev-parse', 'HEAD:docs')
if (tree === git('rev-parse', parent + '^{tree}')) {
  console.log('The gh-pages branch already contains this build.')
} else {
  const commit = git(
    'commit-tree',
    tree,
    '-p',
    parent,
    '-m',
    'Publish Strata from ' + source.slice(0, 10)
  )
  git('push', 'origin', commit + ':refs/heads/gh-pages')
  console.log(
    'Pushed the static build to gh-pages at ' + commit.slice(0, 10) + '. Check the Pages run on GitHub.'
  )
}
