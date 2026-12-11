const { normalizeChatMessage } = require('../services/chatMessage');

test('keeps legacy text messages compatible', () => {
  expect(normalizeChatMessage({ message: ' hello ' })).toEqual({ message: 'hello' });
});

test('allows an attachment and code link without message text', () => {
  const attachment = { name: 'sample.txt', data: Buffer.from('sample').toString('base64') };
  const codeLink = { line: 7, language: 'cpp', position: 'AA==' };
  expect(normalizeChatMessage({ attachment, codeLink })).toEqual({ message: '', attachment, codeLink });
});

test('rejects oversized and corrupt files and invalid reference lines', () => {
  const data = Buffer.alloc(256 * 1024 + 1).toString('base64');
  expect(normalizeChatMessage({ attachment: { name: 'large.txt', data } })).toBeNull();
  expect(normalizeChatMessage({ attachment: { name: 'bad.txt', data: '!!!' } })).toBeNull();
  expect(normalizeChatMessage({ codeLink: { line: 0, language: 'cpp', position: 'AA==' } })).toBeNull();
});
