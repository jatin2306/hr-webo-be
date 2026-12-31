const net = require('net');
const tls = require('tls');
const env = require('../config/env');

const SMTP_TIMEOUT_MS = 15000;

const encodeBase64 = (value) => Buffer.from(String(value), 'utf8').toString('base64');

const encodeHeader = (value) => {
  const text = String(value || '');
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  return `=?UTF-8?B?${encodeBase64(text)}?=`;
};

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const dotStuff = (body) =>
  String(body || '')
    .replace(/\r?\n/g, '\r\n')
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');

const extractEmailAddress = (value) => {
  const text = String(value || '').trim();
  const match = text.match(/<([^>]+)>/);
  return (match ? match[1] : text).trim();
};

const isSmtpConfigured = () =>
  Boolean(
    env.smtpHost &&
      env.smtpUser &&
      env.smtpPass &&
      extractEmailAddress(env.smtpFrom)
  );

const readSmtpResponse = (socket) =>
  new Promise((resolve, reject) => {
    let buffer = '';

    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] || '';
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve({
          code: Number(last.slice(0, 3)),
          text: buffer.trim(),
        });
      }
    };

    const onError = (error) => {
      cleanup();
      reject(error);
    };

    const onTimeout = () => {
      cleanup();
      reject(new Error('SMTP connection timed out'));
    };

    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('timeout', onTimeout);
    };

    socket.on('data', onData);
    socket.on('error', onError);
    socket.setTimeout(SMTP_TIMEOUT_MS, onTimeout);
  });

const sendCommand = async (socket, command, expectedCodes) => {
  socket.write(`${command}\r\n`);
  const response = await readSmtpResponse(socket);
  if (!expectedCodes.includes(response.code)) {
    throw new Error(`SMTP command failed (${response.code}): ${response.text}`);
  }
  return response;
};

const connectPlain = (host, port) =>
  new Promise((resolve, reject) => {
    const socket = net.connect({ host, port }, () => resolve(socket));
    socket.once('error', reject);
  });

const connectTls = (host, port, socket) =>
  new Promise((resolve, reject) => {
    const secure = tls.connect(
      {
        host,
        port,
        socket,
        servername: host,
      },
      () => resolve(secure)
    );
    secure.once('error', reject);
  });

const buildMimeMessage = ({ from, to, replyTo, subject, text, html }) => {
  const boundary = `webo_${Date.now().toString(16)}`;
  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    replyTo ? `Reply-To: ${replyTo}` : null,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);

  const body = [
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    text,
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    html,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  return `${headers.join('\r\n')}\r\n\r\n${body}`;
};

/**
 * Send an email through SMTP. Uses Node net/tls so no extra mail package is required.
 */
const sendMail = async ({ to, subject, text, html, replyTo }) => {
  if (!isSmtpConfigured()) {
    return {
      sent: false,
      error: 'SMTP is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM.',
    };
  }

  const host = env.smtpHost;
  const port = env.smtpPort;
  const secure = env.smtpSecure || port === 465;
  let socket;

  try {
    socket = secure ? await connectTls(host, port) : await connectPlain(host, port);
    socket.setEncoding('utf8');

    const greeting = await readSmtpResponse(socket);
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed: ${greeting.text}`);
    }

    await sendCommand(socket, `EHLO ${env.smtpHeloHost}`, [250]);

    if (!secure) {
      await sendCommand(socket, 'STARTTLS', [220]);
      socket = await connectTls(host, port, socket);
      socket.setEncoding('utf8');
      await sendCommand(socket, `EHLO ${env.smtpHeloHost}`, [250]);
    }

    await sendCommand(socket, 'AUTH LOGIN', [334]);
    await sendCommand(socket, encodeBase64(env.smtpUser), [334]);
    await sendCommand(socket, encodeBase64(env.smtpPass), [235]);
    const fromAddress = extractEmailAddress(env.smtpFrom);
    await sendCommand(socket, `MAIL FROM:<${fromAddress}>`, [250]);
    await sendCommand(socket, `RCPT TO:<${extractEmailAddress(to)}>`, [250, 251]);
    await sendCommand(socket, 'DATA', [354]);

    const mime = buildMimeMessage({
      from: env.smtpFrom,
      to,
      replyTo,
      subject,
      text,
      html,
    });

    socket.write(`${dotStuff(mime)}\r\n.\r\n`);
    const dataResponse = await readSmtpResponse(socket);
    if (dataResponse.code !== 250) {
      throw new Error(`SMTP DATA failed: ${dataResponse.text}`);
    }

    await sendCommand(socket, 'QUIT', [221]).catch(() => null);
    return { sent: true, error: '' };
  } catch (error) {
    return {
      sent: false,
      error: error.message || 'Failed to send email',
    };
  } finally {
    if (socket && !socket.destroyed) {
      socket.end();
      socket.destroy();
    }
  }
};

module.exports = {
  isSmtpConfigured,
  sendMail,
  escapeHtml,
};
