const MAX_ATTACHMENT_BYTES = 256 * 1024;

function normalizeChatMessage(payload) {
  const { message, attachment, codeLink } = payload || {};
  const text = typeof message === 'string' ? message.trim().slice(0, 500) : '';
  const result = { message: text };

  if (attachment !== undefined) {
    const { name, data, type } = attachment || {};
    if (typeof name !== 'string' || typeof data !== 'string' || !data ||
        data.length > Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4) return null;
    const filename = name.replace(/[\x00-\x1f\x7f/\\]/g, '').trim().slice(0, 120);
    const bytes = Buffer.from(data, 'base64');
    if (!filename || !bytes.length || bytes.length > MAX_ATTACHMENT_BYTES || bytes.toString('base64') !== data) return null;
    result.attachment = { name: filename, data };
    if (typeof type === 'string' && /^image\/[a-z0-9][a-z0-9.+-]{0,63}$/i.test(type)) {
      result.attachment.type = type.toLowerCase();
    }
  }

  if (codeLink !== undefined) {
    const { line, language, position } = codeLink || {};
    if (!Number.isSafeInteger(line) || line < 1 || typeof language !== 'string' ||
        !/^[a-z0-9]{1,32}$/.test(language) || typeof position !== 'string' ||
        !/^[a-zA-Z0-9+/]{1,96}={0,2}$/.test(position)) return null;
    result.codeLink = { line, language, position };
  }

  return text || result.attachment || result.codeLink ? result : null;
}

module.exports = { normalizeChatMessage };
