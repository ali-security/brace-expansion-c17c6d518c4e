var test = require('tape');
var expand = require('..');
var performance = require('perf_hooks').performance;

// Bash keeps a quirk where a brace group followed by a comma set still expands
// (`{a},b}`). The parser rewrites the string and restarts the scan, absorbing
// one `}` per pass, so `n` trailing braces cost `n` passes over a string that
// itself grows by one `escClose` sentinel each time - quadratic in `n`. 128KB
// of this shape blocked the event loop for 27 seconds to produce 2 results.
test('the {a},b} rewrite does not run in quadratic time', function (t) {
  var build = function (n) { return '{a}' + '}'.repeat(n) + ',z}' }

  var startTime = performance.now()
  expand(build(128000))
  var elapsed = performance.now() - startTime
  t.ok(elapsed < 2000, 'Expected time (' + elapsed + 'ms) to be less than 2000ms')

  // Neither output bound applies: the payload yields a couple of results at any
  // size, so the cost is all in parsing.
  t.doesNotThrow(function () { expand(build(128000), { max: 1, maxLength: 1 }) })

  // A NaN bound is never reached, so it must fall back to the default rather
  // than lifting the bound.
  startTime = performance.now()
  expand(build(128000), { maxRewrites: NaN })
  elapsed = performance.now() - startTime
  t.ok(elapsed < 2000, 'maxRewrites: NaN keeps the default bound (' + elapsed + 'ms)')

  t.end();
})

// A long run of non-expanding `{}` groups ahead of a comma restarts the same
// scan once per group, each pass walking every brace in the string. Unbounded,
// 20,000 groups (~60KB) take 20,000 passes; capped, they take 1,000.
test('a long run of {} groups does not run in quadratic time', function (t) {
  var str = 'a' + '{},'.repeat(20000) + '{}'

  var startTime = performance.now()
  var expanded = expand(str)
  var elapsed = performance.now() - startTime
  t.deepEqual(expanded, [str], 'does not expand')
  t.ok(elapsed < 5000, 'Expected time (' + elapsed + 'ms) to be less than 5000ms')

  t.end();
})

test('maxRewrites option bounds the rescan count', function (t) {
  var build = function (n) { return '{a}' + '}'.repeat(n) + ',z}' }

  // Real `{a},b}` input needs a handful of passes, and is untouched.
  t.deepEqual(expand('{a},b}'), ['a}', 'b'])
  t.deepEqual(expand('a{},b}c'), ['a}c', 'abc'])

  // Below the bound the result matches an unbounded expansion exactly.
  var ns = [1, 10, 100]
  for (var i = 0; i < ns.length; i++) {
    t.deepEqual(
      expand(build(ns[i]), { maxRewrites: 1000 }),
      expand(build(ns[i]), { maxRewrites: 100000 }),
      ns[i] + ' trailing braces are unchanged below the bound'
    )
  }

  // Past it the scan stops restarting and the rest stays literal, rather than
  // throwing - the same way `max` and `maxLength` truncate.
  t.deepEqual(expand('{a},b}', { maxRewrites: 0 }), ['{a},b}'])
  t.ok(
    expand(build(50), { maxRewrites: 10 })[0].indexOf('{a}') === 0,
    'past the bound the group comes back literal'
  )

  t.end();
})
