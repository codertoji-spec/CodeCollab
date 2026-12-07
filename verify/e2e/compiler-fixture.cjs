// Preloaded only in the disposable server. Model the provider's HTTP boundary.
const https = require('node:https')
const { Writable, Readable } = require('node:stream')
const original = https.request
https.request = function (options, callback) {
  if (options.hostname !== 'api.jdoodle.com') return original.apply(this, arguments)
  let payload = ''
  return new Writable({
    write(chunk, _, done) { payload += chunk; done() },
    final(done) {
      const request = JSON.parse(payload)
      const expected = request.language === 'nodejs' && request.stdin === '' &&
        request.script === 'const price = 7;\nconsole.log(price * 6);'
      const result = expected ? { output: '42\n', statusCode: 200, exitCode: 0 }
        : { error: 'Unexpected compiler fixture request' }
      const response = Readable.from([JSON.stringify(result)])
      response.statusCode = expected ? 200 : 400
      callback(response)
      done()
    },
  })
}
